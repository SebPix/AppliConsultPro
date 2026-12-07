// ============================================================
// MOTEUR DE SYNCHRONISATION
// - Les données restent d'abord en local (IndexedDB) : l'appli marche hors ligne.
// - Chaque fiche est chiffrée (AES-GCM) avant d'être envoyée ; le cloud ne
//   stocke que du chiffré + la date de modification.
// - Conflit : la modification la plus récente d'une fiche l'emporte.
// - Suppression : détectée par comparaison avec ce qui était connu du cloud.
// Le transport (Firestore) est injecté : le moteur est testable sans réseau.
// ============================================================
import { decryptJson, encryptJson } from './crypto.js'
import { MissingRef } from './adapters.js'

const BATCH_SIZE = 200
const TABLE_KINDS = ['patients', 'seances', 'factures', 'declarations']
const WIPE_THRESHOLD = 20
const FULL_SCAN_EVERY_MS = 10 * 60 * 1000

export const createEngine = ({
  syncDb,
  adapters,
  transport,
  getKey,
  onRemoteApplied = () => {},
  onStatus = () => {},
  now = () => Date.now()
}) => {
  const byKind = Object.fromEntries(adapters.map(a => [a.kind, a]))
  const ordered = [...adapters].sort((a, b) => a.order - b.order)

  let unsubscribe = null
  let timer = null
  let interval = null
  let queue = Promise.resolve()
  let tablesDirty = true
  let lastFullScan = 0
  let applying = false
  let allowWipeOnce = false
  let started = false

  const status = {
    state: 'idle', // idle | syncing | offline | error | quota | attention
    lastSyncAt: null,
    message: '',
    wipe: null, // { count } quand une suppression massive est suspendue
    unreadable: 0
  }
  const setStatus = (patch) => {
    Object.assign(status, patch)
    onStatus({ ...status })
  }

  const serialize = (fn) => {
    const run = queue.then(fn, fn)
    queue = run.catch(() => {})
    return run
  }

  // ---------- Réception ----------
  const handleDoc = async (doc, key) => {
    const k = await syncDb.known.get(doc.id)
    if (k && k.u >= doc.u) return false

    if (doc.del) {
      let kind = '?'
      let changed = false
      for (const a of ordered) {
        const lu = await a.getLocalU(doc.id)
        if (lu !== null) {
          kind = a.kind
          if (lu <= doc.u) {
            applying = true
            try { await a.removeLocal(doc.id) } finally { applying = false }
            changed = true
          } // sinon : modifié localement après la suppression → on garde (sera renvoyé)
          break
        }
      }
      await syncDb.known.put({ id: doc.id, kind, u: doc.u, del: true })
      return changed
    }

    const payload = await decryptJson(key, doc, doc.id)
    const a = byKind[payload.k]
    if (!a) return false // type inconnu (version plus récente de l'appli) : ignoré

    const lu = await a.getLocalU(doc.id)
    if (lu !== null && lu >= doc.u) {
      await syncDb.known.put({ id: doc.id, kind: a.kind, u: doc.u })
      return false
    }

    applying = true
    try { await a.applyRemote(doc.id, payload, doc.u) } finally { applying = false }
    await syncDb.known.put({ id: doc.id, kind: a.kind, u: doc.u })
    return true
  }

  const processIncoming = async (docs) => {
    const key = getKey()
    if (!key) return
    const pending = await syncDb.pending.toArray()
    const all = [...pending.map(p => p.doc), ...docs]
    if (!all.length) return
    setStatus({ state: 'syncing' })

    // ordre d'application : projets, patients, séances/factures, réglages
    // (les suppressions n'ont pas de type : appliquées en dernier)
    const rank = (d) => d.del ? 9 : (d.id.startsWith('prj-') ? 0 : d.id === 'settings' ? 3 : (d._k === 'patients' ? 1 : 2))
    // pour trier sans déchiffrer deux fois, on déchiffre une fois pour connaître le type
    for (const d of all) {
      if (!d.del && d._k === undefined) {
        try { d._k = (await decryptJson(key, d, d.id)).k } catch { d._k = '?' }
      }
    }
    all.sort((x, y) => rank(x) - rank(y))

    let changed = false
    let maxS = 0
    for (const doc of all) {
      if (doc.s && doc.s > maxS) maxS = doc.s
      try {
        if (await handleDoc(doc, key)) changed = true
        await syncDb.pending.delete(doc.id)
      } catch (e) {
        if (e instanceof MissingRef) {
          const { _k, ...clean } = doc
          await syncDb.pending.put({ id: doc.id, doc: clean })
        } else {
          console.warn('[sync] document illisible ou refusé :', doc.id, e?.message)
          status.unreadable++
          await syncDb.pending.delete(doc.id)
        }
      }
    }

    if (maxS) {
      const prev = (await syncDb.meta.get('lastS'))?.v || 0
      if (maxS > prev) await syncDb.meta.put({ k: 'lastS', v: maxS })
    }
    if (changed) onRemoteApplied()
  }

  // ---------- Envoi ----------
  const pushLocal = async ({ forceFull = false } = {}) => {
    const key = getKey()
    if (!key) return

    const full = forceFull || tablesDirty || (now() - lastFullScan > FULL_SCAN_EVERY_MS)
    // Scan complet : on charge tout ce qui est connu ; sinon (projets/réglages seuls) lecture ciblée
    const knownAll = full ? new Map((await syncDb.known.toArray()).map(k => [k.id, k])) : new Map()
    const docs = []
    const updates = []
    const deletions = []
    let localTableCount = 0

    for (const a of ordered) {
      const isTable = TABLE_KINDS.includes(a.kind)
      if (isTable && !full) continue

      const locals = await a.listLocal()
      if (isTable) localTableCount += locals.length
      if (!full) {
        const found = await syncDb.known.bulkGet(locals.map(l => l.id))
        found.forEach(k => { if (k) knownAll.set(k.id, k) })
        // les suppressions de projets sont détectées même hors scan complet
        for (const k of await syncDb.known.where('kind').equals(a.kind).toArray()) knownAll.set(k.id, k)
      }
      const ids = new Set()
      for (const l of locals) {
        ids.add(l.id)
        const k = knownAll.get(l.id)
        if (!k || k.u < l.u) {
          const enc = await encryptJson(key, l.build(), l.id)
          docs.push({ id: l.id, u: l.u, del: false, ...enc })
          updates.push({ id: l.id, kind: a.kind, u: l.u })
        }
      }
      if (a.deletable) {
        for (const k of knownAll.values()) {
          if (k.kind === a.kind && !k.del && !ids.has(k.id)) deletions.push({ id: k.id, kind: a.kind })
        }
      }
    }

    // Garde-fou : base locale vide alors que le cloud en contient beaucoup
    // (navigateur réinitialisé ?) → on ne supprime rien sans confirmation.
    if (full && deletions.length >= WIPE_THRESHOLD && localTableCount === 0 && !allowWipeOnce) {
      setStatus({ state: 'attention', wipe: { count: deletions.length }, message: 'Suppression massive suspendue' })
      deletions.length = 0
    } else if (deletions.length) {
      allowWipeOnce = false
      setStatus({ wipe: null })
    }

    for (const d of deletions) {
      const u = now()
      docs.push({ id: d.id, u, del: true })
      updates.push({ id: d.id, kind: d.kind, u, del: true })
    }

    for (let i = 0; i < docs.length; i += BATCH_SIZE) {
      const batch = docs.slice(i, i + BATCH_SIZE)
      await transport.push(batch)
      await syncDb.known.bulkPut(updates.slice(i, i + BATCH_SIZE))
    }

    if (full) {
      tablesDirty = false
      lastFullScan = now()
    }
  }

  const explain = (e) => {
    const code = e?.code || ''
    if (code.includes('resource-exhausted')) return { state: 'quota', message: 'Quota gratuit du jour atteint : la synchronisation reprendra demain.' }
    if (code.includes('unavailable') || code.includes('network') || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
      return { state: 'offline', message: 'Hors ligne : les modifications seront envoyées au retour du réseau.' }
    }
    if (code.includes('permission-denied')) return { state: 'error', message: "Accès refusé par le serveur (compte non approuvé ?)." }
    return { state: 'error', message: e?.message || 'Erreur de synchronisation' }
  }

  const syncNow = (opts = {}) => serialize(async () => {
    if (!getKey()) return
    setStatus({ state: 'syncing', message: '' })
    try {
      await processIncoming([]) // réessaie les fiches en attente
      await pushLocal(opts)
      if (status.state === 'syncing') setStatus({ state: 'idle', lastSyncAt: now(), message: '' })
    } catch (e) {
      setStatus(explain(e))
    }
  })

  // ---------- Abonnement au cloud ----------
  const subscribe = async () => {
    if (unsubscribe) { unsubscribe(); unsubscribe = null }
    const since = (await syncDb.meta.get('lastS'))?.v || 0
    unsubscribe = transport.subscribe(
      since,
      (docs) => {
        serialize(async () => {
          try {
            await processIncoming(docs)
            await pushLocal()
            if (status.state === 'syncing') setStatus({ state: 'idle', lastSyncAt: now(), message: '' })
          } catch (e) {
            setStatus(explain(e))
          }
        })
      },
      (err) => setStatus(explain(err))
    )
  }

  // ---------- API ----------
  const notify = () => {
    if (applying) return
    tablesDirty = true
    if (!started) return
    clearTimeout(timer)
    timer = setTimeout(() => syncNow(), 1500)
  }

  const start = async () => {
    if (started || !getKey()) return
    started = true
    await subscribe()
    interval = setInterval(() => syncNow(), 30_000)
    syncNow()
  }

  const stop = () => {
    started = false
    clearTimeout(timer)
    clearInterval(interval)
    if (unsubscribe) { unsubscribe(); unsubscribe = null }
    setStatus({ state: 'idle', message: '' })
  }

  // Suppression massive suspendue : l'utilisateur tranche
  const resolveWipe = async (action) => serialize(async () => {
    if (action === 'delete') {
      allowWipeOnce = true
      setStatus({ wipe: null, state: 'syncing' })
      try { await pushLocal({ forceFull: true }); setStatus({ state: 'idle', lastSyncAt: now() }) } catch (e) { setStatus(explain(e)) }
    } else if (action === 'restore') {
      // On oublie ce qu'on sait du cloud et on relit tout depuis le début
      await syncDb.known.clear()
      await syncDb.pending.clear()
      await syncDb.meta.put({ k: 'lastS', v: 0 })
      setStatus({ wipe: null, state: 'syncing' })
      await subscribe()
    }
  })

  // Remise à zéro de l'état de synchronisation (utilisé lors du rattachement d'un appareil)
  const reset = async () => {
    await syncDb.known.clear()
    await syncDb.pending.clear()
    await syncDb.meta.clear()
    tablesDirty = true
  }

  return { start, stop, notify, syncNow, resolveWipe, reset, getStatus: () => ({ ...status }) }
}
