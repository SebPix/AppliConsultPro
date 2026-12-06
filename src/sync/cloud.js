// ============================================================
// COUCHE FIREBASE (Authentification Google + Firestore)
// Chargée à la demande : l'appli démarre sans attendre Firebase.
// Structure dans Firestore :
//   vaults/main/meta/vault      : métadonnées du coffre (sel, clé enveloppée, indice)
//   vaults/main/docs/{id}       : fiches chiffrées {u, s, iv, ct, del}
//   vaults/main/members/{uid}   : comptes approuvés
//   vaults/main/requests/{uid}  : demandes d'accès en attente
// ============================================================
import { firebaseConfig } from './firebaseConfig.js'

const ROOT = 'vaults/main'
let fb = null

export const isConfigured = () => !!firebaseConfig

const load = async () => {
  if (!firebaseConfig) throw new Error('Firebase non configuré')
  if (fb) return fb
  const [appMod, authMod, fsMod] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
    import('firebase/firestore')
  ])
  const app = appMod.initializeApp(firebaseConfig)
  fb = { app, authMod, fsMod, auth: authMod.getAuth(app), fs: fsMod.getFirestore(app) }
  return fb
}

const userInfo = (u) => (u ? { uid: u.uid, email: (u.email || '').toLowerCase(), name: u.displayName || '' } : null)

// ---------- Authentification ----------
export const onAuthChanged = async (cb) => {
  const { auth, authMod } = await load()
  // résultat d'une éventuelle connexion par redirection (repli iOS)
  authMod.getRedirectResult(auth).catch(() => {})
  return authMod.onAuthStateChanged(auth, (u) => cb(userInfo(u)))
}

export const signIn = async () => {
  const { auth, authMod } = await load()
  const provider = new authMod.GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  try {
    await authMod.signInWithPopup(auth, provider)
  } catch (e) {
    // Fenêtre bloquée / non supportée (certains modes iPad) : repli par redirection
    if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') {
      await authMod.signInWithRedirect(auth, provider)
      return
    }
    if (e?.code === 'auth/popup-closed-by-user' || e?.code === 'auth/cancelled-popup-request') return
    throw e
  }
}

export const signOutUser = async () => {
  const { auth, authMod } = await load()
  await authMod.signOut(auth)
}

// ---------- Coffre ----------
const refOf = async (path) => {
  const { fs, fsMod } = await load()
  return fsMod.doc(fs, `${ROOT}/${path}`)
}

// 'exists' | 'absent' (lecture autorisée mais rien : réservé au propriétaire) | 'denied'
export const fetchVaultMeta = async () => {
  const { fsMod } = await load()
  try {
    const snap = await fsMod.getDoc(await refOf('meta/vault'))
    return snap.exists() ? { status: 'exists', meta: snap.data() } : { status: 'absent' }
  } catch (e) {
    if (e?.code === 'permission-denied') return { status: 'denied' }
    throw e
  }
}

export const publishVaultMeta = async (meta) => {
  const { fsMod } = await load()
  await fsMod.setDoc(await refOf('meta/vault'), meta)
}

// ---------- Demandes d'accès et membres ----------
export const getMyRequest = async (uid) => {
  const { fsMod } = await load()
  const snap = await fsMod.getDoc(await refOf(`requests/${uid}`))
  return snap.exists() ? snap.data() : null
}

export const sendRequest = async (user) => {
  const { fsMod } = await load()
  await fsMod.setDoc(await refOf(`requests/${user.uid}`), {
    email: user.email,
    name: user.name || '',
    at: fsMod.serverTimestamp()
  })
}

const listColl = async (name) => {
  const { fs, fsMod } = await load()
  const snap = await fsMod.getDocs(fsMod.collection(fs, `${ROOT}/${name}`))
  return snap.docs.map(d => ({ uid: d.id, ...d.data() }))
}
export const listRequests = () => listColl('requests')
export const listMembers = () => listColl('members')

export const approveRequest = async (uid, email) => {
  const { fs, fsMod } = await load()
  const batch = fsMod.writeBatch(fs)
  batch.set(await refOf(`members/${uid}`), { email, role: 'guest', at: fsMod.serverTimestamp() })
  batch.delete(await refOf(`requests/${uid}`))
  await batch.commit()
}

export const refuseRequest = async (uid) => {
  const { fsMod } = await load()
  await fsMod.deleteDoc(await refOf(`requests/${uid}`))
}

export const revokeMember = async (uid) => {
  const { fsMod } = await load()
  await fsMod.deleteDoc(await refOf(`members/${uid}`))
}

// ---------- Transport du moteur de synchronisation ----------
export const createTransport = async () => {
  const { fs, fsMod } = await load()
  const col = fsMod.collection(fs, `${ROOT}/docs`)
  return {
    async push(batch) {
      const wb = fsMod.writeBatch(fs)
      for (const d of batch) {
        const data = d.del
          ? { u: d.u, del: true, s: fsMod.serverTimestamp() }
          : { u: d.u, del: false, iv: d.iv, ct: d.ct, s: fsMod.serverTimestamp() }
        wb.set(fsMod.doc(col, d.id), data)
      }
      await wb.commit()
    },
    subscribe(sinceMs, onDocs, onError) {
      const q = fsMod.query(col, fsMod.where('s', '>=', fsMod.Timestamp.fromMillis(sinceMs)))
      return fsMod.onSnapshot(q, (snap) => {
        const docs = []
        snap.docChanges().forEach((ch) => {
          if (ch.type === 'removed') return
          if (ch.doc.metadata.hasPendingWrites) return // nos propres écritures en cours
          const d = ch.doc.data()
          if (!d.s) return
          docs.push({ id: ch.doc.id, u: d.u, del: !!d.del, iv: d.iv, ct: d.ct, s: d.s.toMillis() })
        })
        if (docs.length) onDocs(docs)
      }, onError)
    }
  }
}
