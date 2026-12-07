// ============================================================
// SESSION : état réactif partagé par l'interface (verrouillage, compte Google,
// coffre chiffré, synchronisation). Un seul exemplaire pour toute l'appli.
// ============================================================
import { reactive } from 'vue'
import { db } from '../db.js'
import { createSyncDb } from './syncDb.js'
import { createEngine } from './engine.js'
import { makeTableAdapter, makeProjectsAdapter, makeSettingsAdapter } from './adapters.js'
import { createVaultMeta, openVaultMeta, rewrapVaultMeta } from './crypto.js'
import { rememberKey, recallKey, forgetKey } from './keystore.js'
import * as cloud from './cloud.js'

const META_KEY = 'vault_meta'
const REQUIRE_PASSWORD_KEY = 'app_require_password_on_launch'

export const MIN_PASSPHRASE = 10

const loadLocalMeta = () => {
  try { return JSON.parse(localStorage.getItem(META_KEY) || 'null') } catch { return null }
}
const saveLocalMeta = (meta) => localStorage.setItem(META_KEY, JSON.stringify(meta))

const initialMeta = loadLocalMeta()

export const session = reactive({
  configured: cloud.isConfigured(),
  ready: !initialMeta,          // prêt à afficher (sinon on vérifie la clé mémorisée)
  vaultLocal: !!initialMeta,    // un coffre existe sur cet appareil
  hint: initialMeta?.hint || '',
  unlocked: false,
  user: null,
  authChecked: false,
  access: 'signedOut',          // signedOut | checking | owner-setup | ok | needs-passphrase | none | pending | mismatch | error
  isOwner: false,
  cloudMeta: null,
  busy: false,
  error: '',
  status: { state: 'idle', lastSyncAt: null, message: '', wipe: null, unreadable: 0 },
  members: [],
  requests: [],
  remoteVersion: 0              // s'incrémente quand des données distantes ont été appliquées
})

let dataKey = null
let engine = null
let unsubAuth = null

// ---------- Moteur ----------
const ensureEngine = async () => {
  if (engine) return engine
  const syncDb = createSyncDb()
  const transport = await cloud.createTransport()
  engine = createEngine({
    syncDb,
    adapters: [
      makeProjectsAdapter(localStorage),
      makeTableAdapter(db, 'patients', { order: 1 }),
      makeTableAdapter(db, 'seances', { order: 2, refsPatient: true }),
      makeTableAdapter(db, 'factures', { order: 2, refsPatient: true }),
      makeTableAdapter(db, 'declarations', { order: 2 }),
      makeSettingsAdapter(localStorage)
    ],
    transport,
    getKey: () => dataKey,
    onRemoteApplied: () => { session.remoteVersion++ },
    onStatus: (s) => { session.status = s }
  })
  return engine
}

db.onLocalChange(() => engine && engine.notify())

// Appelé par l'interface après un changement hors base (projets, réglages)
export const notifyChange = () => { if (engine) engine.notify() }

const startSyncIfPossible = async () => {
  if (!session.configured || !session.unlocked || !session.user) return
  if (session.access !== 'ok') return
  try {
    const e = await ensureEngine()
    await e.start()
  } catch (err) {
    session.error = err?.message || String(err)
  }
}

// ---------- Droits d'accès ----------
const evaluateAccess = async () => {
  if (!session.user) { session.access = 'signedOut'; return }
  session.access = 'checking'
  session.error = ''
  try {
    const r = await cloud.fetchVaultMeta()
    if (r.status === 'absent') {
      session.isOwner = true
      session.cloudMeta = null
      session.access = session.vaultLocal ? 'ok' : 'owner-setup'
      if (session.vaultLocal) {
        // coffre local mais pas de coffre cloud (cas rare) : republier
        const local = loadLocalMeta()
        if (local && local.ownerUid === session.user.uid) await cloud.publishVaultMeta(local)
      }
    } else if (r.status === 'exists') {
      session.cloudMeta = r.meta
      session.isOwner = r.meta.ownerUid === session.user.uid
      const local = loadLocalMeta()
      if (local && local.vid && r.meta.vid && local.vid !== r.meta.vid) {
        session.access = 'mismatch' // le coffre du cloud n'est pas celui de cet appareil
      } else if (session.vaultLocal) {
        // phrase secrète éventuellement changée ailleurs : on met à jour la copie locale
        if (local && (local.salt !== r.meta.salt || local.hint !== r.meta.hint)) {
          saveLocalMeta(r.meta)
          session.hint = r.meta.hint || ''
        }
        session.access = 'ok'
      } else {
        session.access = 'needs-passphrase'
      }
    } else {
      // pas membre : demande déjà envoyée ?
      session.isOwner = false
      const req = await cloud.getMyRequest(session.user.uid).catch(() => null)
      session.access = req ? 'pending' : 'none'
    }
  } catch (e) {
    // hors ligne ou erreur réseau : si le coffre est déjà sur l'appareil, on continue en local
    session.access = session.vaultLocal ? 'ok' : 'error'
    session.error = session.vaultLocal ? '' : (e?.message || String(e))
  }
  if (session.access === 'ok') await startSyncIfPossible()
}

const onUser = async (user) => {
  session.user = user
  session.authChecked = true
  if (!user) {
    if (engine) engine.stop()
    session.access = 'signedOut'
    session.members = []
    session.requests = []
    return
  }
  await evaluateAccess()
}

// ---------- Démarrage ----------
export const initSession = async () => {
  // Clé mémorisée sur l'appareil (si l'utilisateur ne demande pas la phrase à chaque ouverture)
  if (session.vaultLocal) {
    const askEveryTime = localStorage.getItem(REQUIRE_PASSWORD_KEY) === 'true'
    if (!askEveryTime) {
      try {
        const k = await recallKey()
        if (k) { dataKey = k; session.unlocked = true }
      } catch { /* pas de clé mémorisée */ }
    } else {
      await forgetKey().catch(() => {})
    }
    session.ready = true
  }

  if (session.configured) {
    try {
      unsubAuth = await cloud.onAuthChanged(onUser)
    } catch (e) {
      session.error = e?.message || String(e)
      session.authChecked = true
    }
  } else {
    session.authChecked = true
  }
}

// ---------- Verrouillage ----------
export const unlockWithPassphrase = async (passphrase) => {
  const meta = loadLocalMeta()
  if (!meta) throw new Error('Aucun coffre sur cet appareil')
  let key
  try {
    key = await openVaultMeta(meta, passphrase)
  } catch {
    const err = new Error('Phrase secrète incorrecte.')
    err.code = 'wrong-passphrase'
    throw err
  }
  dataKey = key
  session.unlocked = true
  if (localStorage.getItem(REQUIRE_PASSWORD_KEY) !== 'true') await rememberKey(key).catch(() => {})
  await startSyncIfPossible()
}

export const lockApp = async () => {
  if (engine) engine.stop()
  dataKey = null
  session.unlocked = false
  await forgetKey().catch(() => {})
}

// Option « demander la phrase à chaque ouverture » (préférences)
export const setAskEveryLaunch = async (ask) => {
  if (!session.vaultLocal) return
  if (ask) await forgetKey().catch(() => {})
  else if (dataKey) await rememberKey(dataKey).catch(() => {})
}

// ---------- Compte Google ----------
export const signInWithGoogle = async () => {
  session.error = ''
  session.busy = true
  try {
    await cloud.signIn()
  } catch (e) {
    session.error = e?.message || String(e)
  } finally {
    session.busy = false
  }
}

export const signOutOfSync = async () => {
  if (engine) engine.stop()
  await cloud.signOutUser()
}

export const refreshAccess = () => evaluateAccess()

// ---------- Création du coffre (propriétaire) ----------
const clearLegacyPassword = () => {
  localStorage.removeItem('app_password')
  localStorage.removeItem('app_authenticated')
  sessionStorage.removeItem('app_authenticated')
}

export const createVault = async (passphrase, hint) => {
  if (session.access !== 'owner-setup' || !session.user) throw new Error('Création du coffre non autorisée')
  if (passphrase.length < MIN_PASSPHRASE) throw new Error(`La phrase secrète doit contenir au moins ${MIN_PASSPHRASE} caractères.`)
  if (hint && hint.toLowerCase().includes(passphrase.toLowerCase())) throw new Error("L'indice ne doit pas contenir la phrase secrète.")
  session.busy = true
  try {
    const { meta } = await createVaultMeta(passphrase, hint || '')
    meta.ownerUid = session.user.uid
    await cloud.publishVaultMeta(meta)
    saveLocalMeta(meta)
    dataKey = await openVaultMeta(meta, passphrase)
    if (localStorage.getItem(REQUIRE_PASSWORD_KEY) !== 'true') await rememberKey(dataKey).catch(() => {})
    clearLegacyPassword()
    session.hint = meta.hint
    session.vaultLocal = true
    session.cloudMeta = meta
    session.unlocked = true
    session.access = 'ok'
    await startSyncIfPossible()
  } finally {
    session.busy = false
  }
}

// ---------- Rattachement d'un appareil à un coffre existant ----------
export const hasLocalData = async () => {
  const [p, s] = await Promise.all([db.patients.count(), db.seances.count()])
  return p + s > 0
}

const wipeLocalData = async () => {
  await Promise.all([db.patients.clear(), db.seances.clear(), db.factures.clear()])
  const toRemove = []
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && (k.startsWith('appli_saves_') || k.startsWith('appli_export_') || ['appli_projects', 'appli_active_project_id', 'sync_projects_meta', 'sync_settings_meta'].includes(k))) toRemove.push(k)
  }
  toRemove.forEach(k => localStorage.removeItem(k))
}

export const joinVault = async (passphrase, { replaceLocal }) => {
  if (session.access !== 'needs-passphrase' || !session.cloudMeta) throw new Error('Rattachement non autorisé')
  session.busy = true
  try {
    let key
    try {
      key = await openVaultMeta(session.cloudMeta, passphrase)
    } catch {
      const err = new Error('Phrase secrète incorrecte.')
      err.code = 'wrong-passphrase'
      throw err
    }
    const e = await ensureEngine()
    await e.reset()
    if (replaceLocal) await wipeLocalData()
    saveLocalMeta(session.cloudMeta)
    dataKey = key
    if (localStorage.getItem(REQUIRE_PASSWORD_KEY) !== 'true') await rememberKey(key).catch(() => {})
    clearLegacyPassword()
    session.hint = session.cloudMeta.hint || ''
    session.vaultLocal = true
    session.unlocked = true
    session.access = 'ok'
    await startSyncIfPossible()
  } finally {
    session.busy = false
  }
}

// ---------- Invité : demande d'accès ----------
export const requestAccess = async () => {
  session.busy = true
  session.error = ''
  try {
    await cloud.sendRequest(session.user)
    session.access = 'pending'
  } catch (e) {
    session.error = e?.message || String(e)
  } finally {
    session.busy = false
  }
}

// ---------- Propriétaire : gestion des invités ----------
export const loadMembers = async () => {
  if (!session.isOwner) return
  try {
    const [m, r] = await Promise.all([cloud.listMembers(), cloud.listRequests()])
    session.members = m
    session.requests = r
  } catch (e) {
    session.error = e?.message || String(e)
  }
}
export const approve = async (req) => { await cloud.approveRequest(req.uid, req.email); await loadMembers() }
export const refuse = async (req) => { await cloud.refuseRequest(req.uid); await loadMembers() }
export const revoke = async (member) => { await cloud.revokeMember(member.uid); await loadMembers() }

// ---------- Phrase secrète et indice (propriétaire) ----------
export const changePassphrase = async (oldPassphrase, newPassphrase, hint) => {
  if (!session.isOwner) throw new Error('Seul le propriétaire peut changer la phrase secrète.')
  if (newPassphrase.length < MIN_PASSPHRASE) throw new Error(`La nouvelle phrase doit contenir au moins ${MIN_PASSPHRASE} caractères.`)
  if (hint && hint.toLowerCase().includes(newPassphrase.toLowerCase())) throw new Error("L'indice ne doit pas contenir la phrase secrète.")
  const meta = loadLocalMeta()
  let meta2
  try {
    meta2 = await rewrapVaultMeta(meta, oldPassphrase, newPassphrase, hint)
  } catch {
    const err = new Error('Phrase secrète actuelle incorrecte.')
    err.code = 'wrong-passphrase'
    throw err
  }
  await cloud.publishVaultMeta(meta2) // exige le réseau : sinon exception, rien n'est modifié
  saveLocalMeta(meta2)
  session.hint = meta2.hint
  session.cloudMeta = meta2
}

export const updateHint = async (hint) => {
  if (!session.isOwner) throw new Error("Seul le propriétaire peut modifier l'indice.")
  const meta = { ...loadLocalMeta(), hint: (hint || '').trim() }
  await cloud.publishVaultMeta(meta)
  saveLocalMeta(meta)
  session.hint = meta.hint
}

// ---------- Actions de synchronisation ----------
export const syncNow = async () => { if (engine) await engine.syncNow({ forceFull: true }) }
export const resolveWipe = async (action) => { if (engine) await engine.resolveWipe(action) }
