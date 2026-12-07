// ============================================================
// ADAPTATEURS : expliquent au moteur comment lire / écrire chaque
// type de donnée (tables IndexedDB, liste des projets, réglages).
// Interface commune :
//   kind, order, deletable
//   listLocal()            -> [{ id, u, build() }]   (build = contenu à chiffrer)
//   getLocalU(id)          -> date de modification locale ou null
//   applyRemote(id, payload, u)   (peut lever MissingRef)
//   removeLocal(id)
//   ownsId(id)             -> pour les suppressions (pas de contenu)
// ============================================================

export class MissingRef extends Error {
  constructor(msg = 'Référence manquante') {
    super(msg)
    this.name = 'MissingRef'
  }
}

// ---------- Tables IndexedDB (patients, séances, factures) ----------
export const makeTableAdapter = (db, name, { order, refsPatient = false }) => ({
  kind: name,
  order,
  deletable: true,

  async listLocal() {
    const table = db[name]
    let rows = await table.toArray()

    // Filet de sécurité : toute fiche sans uuid en reçoit un
    const sansUuid = rows.filter(r => !r.uuid)
    if (sansUuid.length) {
      for (const r of sansUuid) {
        await table.update(r.id, { uuid: crypto.randomUUID(), updatedAt: r.updatedAt || Date.now() })
      }
      rows = await table.toArray()
    }

    let patientUuidById = null
    if (refsPatient) {
      const patients = await db.patients.toArray()
      patientUuidById = new Map(patients.map(p => [p.id, p.uuid]))
    }

    return rows.map(r => ({
      id: r.uuid,
      u: r.updatedAt || 0,
      build: () => {
        const { id, uuid, updatedAt, ...rest } = r
        if (refsPatient) {
          rest.patientRef = rest.patientId != null ? (patientUuidById.get(rest.patientId) ?? null) : null
          delete rest.patientId
        }
        return { k: name, r: rest }
      }
    }))
  },

  async getLocalU(id) {
    const r = await db[name].where('uuid').equals(id).first()
    return r ? (r.updatedAt || 0) : null
  },

  async applyRemote(id, payload, u) {
    const rec = { ...payload.r }
    if (refsPatient) {
      if (rec.patientRef) {
        const p = await db.patients.where('uuid').equals(rec.patientRef).first()
        if (!p) throw new MissingRef(`Patient ${rec.patientRef} introuvable`)
        rec.patientId = p.id
      } else {
        rec.patientId = null
      }
      delete rec.patientRef
    }
    rec.uuid = id
    rec.updatedAt = u
    const existing = await db[name].where('uuid').equals(id).first()
    if (existing) await db[name].put({ ...rec, id: existing.id })
    else await db[name].add(rec)
  },

  async removeLocal(id) {
    const existing = await db[name].where('uuid').equals(id).first()
    if (existing) await db[name].delete(existing.id)
  },

  ownsId() { return false } // déterminé via getLocalU
})

// ---------- Projets (liste stockée dans localStorage) ----------
export const makeProjectsAdapter = (storage) => {
  const LIST = 'appli_projects'
  const META = 'sync_projects_meta' // { [id]: { nom, sig, u } }

  const readList = () => {
    try { return JSON.parse(storage.getItem(LIST) || '[]') } catch { return [] }
  }
  const readMeta = () => {
    try { return JSON.parse(storage.getItem(META) || '{}') } catch { return {} }
  }
  const idOf = (p) => `prj-${p.id}`
  // Ce qui, en changeant, doit être renvoyé aux autres appareils. Une année seulement devinée
  // (anneeAuto) n'en fait pas partie : elle ne doit pas écraser un choix fait ailleurs.
  const signature = (p) => JSON.stringify([
    p.nom || p.name || 'Nom du projet', p.anneeAuto ? null : (p.annee ?? null), p.refDepuis || 0, !!p.archive,
    ...(p.nomOrigine ? [p.nomOrigine] : []), ...(p.archiveLe ? [p.archiveLe] : [])
  ])

  return {
    kind: 'projects',
    order: 0,
    deletable: true,

    async listLocal() {
      const list = readList()
      const meta = readMeta()
      let changed = false
      const out = list.map(p => {
        const nom = p.nom || p.name || 'Nom du projet'
        const m = meta[p.id]
        const sig = signature(p)
        if (!m || (m.sig ?? signature({ nom: m.nom })) !== sig) {
          meta[p.id] = { nom, sig, u: Date.now() }
          changed = true
        }
        const u = meta[p.id].u
        const r = {
          id: Number(p.id), nom,
          annee: p.annee ?? null, anneeAuto: !!p.anneeAuto, refDepuis: p.refDepuis || 0, archive: !!p.archive,
          nomOrigine: p.nomOrigine || '', archiveLe: p.archiveLe || 0
        }
        return { id: idOf(p), u, build: () => ({ k: 'projects', r }) }
      })
      // nettoyage des métadonnées de projets supprimés
      for (const pid of Object.keys(meta)) {
        if (!list.some(p => String(p.id) === pid)) { delete meta[pid]; changed = true }
      }
      if (changed) storage.setItem(META, JSON.stringify(meta))
      return out
    },

    async getLocalU(id) {
      await this.listLocal() // rafraîchit les dates avant de comparer
      const pid = id.replace(/^prj-/, '')
      const list = readList()
      if (!list.some(p => String(p.id) === pid)) return null
      return readMeta()[pid]?.u ?? 0
    },

    async applyRemote(id, payload, u) {
      const { id: pid, nom, annee, anneeAuto, refDepuis, archive, nomOrigine, archiveLe } = payload.r
      const list = readList()
      const i = list.findIndex(p => Number(p.id) === Number(pid))
      const projet = { ...(i >= 0 ? list[i] : {}), id: Number(pid), nom }
      // Une version plus ancienne de l'appli n'envoie que le nom : on garde alors les valeurs locales
      const anneeConfirmeeIci = projet.annee && !projet.anneeAuto
      if (annee != null && !(anneeAuto && anneeConfirmeeIci)) {
        projet.annee = annee
        if (anneeAuto) projet.anneeAuto = true
        else delete projet.anneeAuto
      }
      if (refDepuis !== undefined) {
        if (refDepuis) projet.refDepuis = refDepuis
        else delete projet.refDepuis
      }
      if (nomOrigine !== undefined) {
        if (nomOrigine) projet.nomOrigine = nomOrigine
        else delete projet.nomOrigine
      }
      if (archiveLe !== undefined) {
        if (archiveLe) projet.archiveLe = archiveLe
        else delete projet.archiveLe
      }
      if (archive !== undefined) {
        if (archive) projet.archive = true
        else delete projet.archive
      }
      if (i >= 0) list[i] = projet
      else list.push(projet)
      storage.setItem(LIST, JSON.stringify(list))
      const meta = readMeta()
      meta[pid] = { nom, sig: signature(projet), u }
      storage.setItem(META, JSON.stringify(meta))
    },

    async removeLocal(id) {
      const pid = id.replace(/^prj-/, '')
      const list = readList().filter(p => String(p.id) !== pid)
      storage.setItem(LIST, JSON.stringify(list))
      const meta = readMeta()
      delete meta[pid]
      storage.setItem(META, JSON.stringify(meta))
    },

    ownsId(id) { return id.startsWith('prj-') }
  }
}

// ---------- Réglages (identité du praticien, descriptions de facture) ----------
export const SETTINGS_KEYS = [
  'proNom', 'proFonction', 'proAdresse', 'proTelephone', 'proEmail',
  'proSiret', 'proAdeli', 'proRpps', 'customDescriptionsList'
]

const hashString = (s) => {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return String(h)
}

export const makeSettingsAdapter = (storage) => {
  const META = 'sync_settings_meta' // { hash, u }
  const SETTINGS_ID = 'settings'

  const readValues = () => {
    const values = {}
    for (const k of SETTINGS_KEYS) {
      const v = storage.getItem(k)
      if (v !== null) values[k] = v
    }
    return values
  }
  const readMeta = () => {
    try { return JSON.parse(storage.getItem(META) || 'null') } catch { return null }
  }

  return {
    kind: 'settings',
    order: 3,
    deletable: false,

    async listLocal() {
      const values = readValues()
      if (Object.keys(values).length === 0) return []
      const hash = hashString(JSON.stringify(values))
      let meta = readMeta()
      if (!meta || meta.hash !== hash) {
        meta = { hash, u: Date.now() }
        storage.setItem(META, JSON.stringify(meta))
      }
      return [{ id: SETTINGS_ID, u: meta.u, build: () => ({ k: 'settings', r: values }) }]
    },

    async getLocalU(id) {
      if (id !== SETTINGS_ID) return null
      await this.listLocal() // rafraîchit la date si des réglages ont changé
      const meta = readMeta()
      return meta ? meta.u : null
    },

    async applyRemote(id, payload, u) {
      for (const k of SETTINGS_KEYS) {
        if (Object.prototype.hasOwnProperty.call(payload.r, k)) storage.setItem(k, payload.r[k])
      }
      storage.setItem(META, JSON.stringify({ hash: hashString(JSON.stringify(readValues())), u }))
    },

    async removeLocal() { /* jamais supprimé */ },

    ownsId(id) { return id === SETTINGS_ID }
  }
}
