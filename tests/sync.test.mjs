// Lancer avec : npm test
import 'fake-indexeddb/auto'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createDb } from '../src/db.js'
import { createSyncDb } from '../src/sync/syncDb.js'
import { createEngine } from '../src/sync/engine.js'
import { makeTableAdapter, makeProjectsAdapter, makeSettingsAdapter } from '../src/sync/adapters.js'
import {
  createVaultMeta, openVaultMeta, rewrapVaultMeta, encryptJson, decryptJson, generateDataKey
} from '../src/sync/crypto.js'

// ---------- Faux cloud en mémoire (mêmes règles que Firestore : s serveur croissant) ----------
const makeCloud = () => {
  const docs = new Map()
  const listeners = new Set()
  let clock = 1000
  return {
    docs,
    transportFor() {
      return {
        async push(batch) {
          const written = batch.map(d => {
            const stored = { ...d, s: ++clock }
            docs.set(d.id, stored)
            return stored
          })
          for (const l of listeners) l(written.map(w => ({ ...w })))
        },
        subscribe(since, cb) {
          const initial = [...docs.values()].filter(d => d.s >= since)
          if (initial.length) cb(initial.map(d => ({ ...d })))
          listeners.add(cb)
          return () => listeners.delete(cb)
        }
      }
    }
  }
}

const makeStorage = () => {
  const m = new Map()
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k)
  }
}

let counter = 0
const makeDevice = async (cloud, dataKey) => {
  const n = ++counter
  const db = createDb(`db-${n}`)
  const syncDb = createSyncDb(`sync-${n}`)
  const storage = makeStorage()
  let applied = 0
  const engine = createEngine({
    syncDb,
    adapters: [
      makeProjectsAdapter(storage),
      makeTableAdapter(db, 'patients', { order: 1 }),
      makeTableAdapter(db, 'seances', { order: 2, refsPatient: true }),
      makeTableAdapter(db, 'factures', { order: 2, refsPatient: true }),
      makeTableAdapter(db, 'declarations', { order: 2 }),
      makeSettingsAdapter(storage)
    ],
    transport: cloud.transportFor(),
    getKey: () => dataKey,
    onRemoteApplied: () => { applied++ }
  })
  db.onLocalChange(engine.notify)
  await engine.start()
  return { db, syncDb, storage, engine, applied: () => applied }
}

const settle = async (...devices) => {
  for (let i = 0; i < 3; i++) for (const d of devices) await d.engine.syncNow({ forceFull: true })
}

// ============================================================
test('crypto : aller-retour, mauvaise phrase refusée, changement de phrase', async () => {
  const { meta, dataKey } = await createVaultMeta('correct horse battery', 'un indice')
  assert.equal(meta.hint, 'un indice')
  assert.ok(!JSON.stringify(meta).includes('correct horse'))

  const enc = await encryptJson(dataKey, { nom: 'Dupont' }, 'doc-1')
  assert.ok(!JSON.stringify(enc).includes('Dupont'))

  const reopened = await openVaultMeta(meta, 'correct horse battery')
  assert.deepEqual(await decryptJson(reopened, enc, 'doc-1'), { nom: 'Dupont' })

  await assert.rejects(() => openVaultMeta(meta, 'mauvaise phrase'))
  // lié à son document : impossible de déplacer un chiffré vers un autre id
  await assert.rejects(() => decryptJson(reopened, enc, 'doc-2'))

  const meta2 = await rewrapVaultMeta(meta, 'correct horse battery', 'nouvelle phrase', 'autre indice')
  assert.equal(meta2.hint, 'autre indice')
  await assert.rejects(() => openVaultMeta(meta2, 'correct horse battery'))
  const key2 = await openVaultMeta(meta2, 'nouvelle phrase')
  assert.deepEqual(await decryptJson(key2, enc, 'doc-1'), { nom: 'Dupont' }) // fiches toujours lisibles
})

test('sync : patient + séance de A vers B, avec identifiants locaux différents', async () => {
  const cloud = makeCloud()
  const key = await generateDataKey()
  const A = await makeDevice(cloud, key)
  const B = await makeDevice(cloud, key)

  // B a déjà un patient local : ses ids locaux seront décalés par rapport à A
  await B.db.patients.add({ projectId: 1, nom: 'LOCAL-B', prenom: 'x' })
  await settle(A, B)

  // A consomme deux identifiants locaux (créés puis supprimés) : ses ids seront décalés
  for (let i = 0; i < 2; i++) await A.db.patients.delete(await A.db.patients.add({ projectId: 1, nom: 'tmp', prenom: 'tmp' }))
  const pid = await A.db.patients.add({ projectId: 1, nom: 'Martin', prenom: 'Léa', email: 'lea@exemple.fr' })
  await A.db.seances.add({ projectId: 1, patientId: pid, date: '2026-01-02', montant: 60, tarif: 60 })
  await settle(A, B)

  const bPatient = await B.db.patients.where('nom').equals('Martin').first()
  assert.ok(bPatient, 'le patient est arrivé sur B')
  assert.equal(bPatient.email, 'lea@exemple.fr')
  assert.notEqual(bPatient.id, pid, 'les ids locaux diffèrent bien')
  const bSeance = (await B.db.seances.toArray())[0]
  assert.equal(bSeance.patientId, bPatient.id, 'la séance pointe vers le bon patient sur B')

  // et A a reçu le patient créé par B
  assert.ok(await A.db.patients.where('nom').equals('LOCAL-B').first())
  A.engine.stop(); B.engine.stop()
})

test('sync : le cloud ne contient aucune donnée lisible', async () => {
  const cloud = makeCloud()
  const key = await generateDataKey()
  const A = await makeDevice(cloud, key)
  await A.db.patients.add({ projectId: 1, nom: 'SECRETNOM', prenom: 'SECRETPRENOM', telephone: '0601020304' })
  A.storage.setItem('proSiret', 'SIRET-123456')
  await settle(A)
  const dump = JSON.stringify([...cloud.docs.values()])
  for (const mot of ['SECRETNOM', 'SECRETPRENOM', '0601020304', 'SIRET-123456', 'patients']) {
    assert.ok(!dump.includes(mot), `${mot} ne doit pas apparaître en clair`)
  }
  assert.ok(cloud.docs.size >= 2)
  A.engine.stop()
})

test('sync : la modification la plus récente gagne, la suppression se propage', async () => {
  const cloud = makeCloud()
  const key = await generateDataKey()
  const A = await makeDevice(cloud, key)
  const B = await makeDevice(cloud, key)

  const id = await A.db.patients.add({ projectId: 1, nom: 'V1', prenom: 'p' })
  await settle(A, B)

  await new Promise(r => setTimeout(r, 5))
  await A.db.patients.update(id, { nom: 'V2-depuis-A' })
  await settle(A, B)
  const bId = (await B.db.patients.toArray())[0].id
  assert.equal((await B.db.patients.get(bId)).nom, 'V2-depuis-A')

  await new Promise(r => setTimeout(r, 5))
  await B.db.patients.update(bId, { nom: 'V3-depuis-B' })
  await settle(A, B)
  assert.equal((await A.db.patients.get(id)).nom, 'V3-depuis-B')

  await B.db.patients.delete(bId)
  await settle(A, B)
  assert.equal(await A.db.patients.count(), 0, 'supprimé aussi sur A')
  A.engine.stop(); B.engine.stop()
})

test("sync : une séance reçue avant son patient est mise en attente puis appliquée", async () => {
  const cloud = makeCloud()
  const key = await generateDataKey()
  const A = await makeDevice(cloud, key)
  const pid = await A.db.patients.add({ projectId: 1, nom: 'Durand', prenom: 'Jo' })
  await A.db.seances.add({ projectId: 1, patientId: pid, date: '2026-02-01', montant: 50 })
  await settle(A)

  const all = [...cloud.docs.values()]
  const isPatient = async (d) => (await decryptJson(key, d, d.id)).k === 'patients'
  const patientDoc = all.find(d => !d.del && d.id !== 'settings' && !d.id.startsWith('prj-'))
  const docs = []
  for (const d of all) docs.push({ d, p: await isPatient(d) })
  const seanceDoc = docs.find(x => !x.p).d
  const patDoc = docs.find(x => x.p).d
  assert.ok(patientDoc)

  // appareil neuf qui n'est PAS abonné : on lui livre la séance, puis le patient
  const emptyCloud = makeCloud()
  const C = await makeDevice(emptyCloud, key)
  const deliver = (doc) => new Promise(res => {
    // on passe par un transport sur mesure
    res(doc)
  })
  await deliver(seanceDoc)
  // livraison manuelle via un second abonné branché sur emptyCloud
  await emptyCloud.transportFor().push([ { ...seanceDoc } ])
  await C.engine.syncNow()
  assert.equal(await C.db.seances.count(), 0, 'séance en attente, patient absent')
  assert.equal(await C.syncDb.pending.count(), 1)
  await emptyCloud.transportFor().push([ { ...patDoc } ])
  await C.engine.syncNow()
  assert.equal(await C.db.patients.count(), 1)
  assert.equal(await C.db.seances.count(), 1, 'séance appliquée une fois le patient arrivé')
  assert.equal(await C.syncDb.pending.count(), 0)
  A.engine.stop(); C.engine.stop()
})

test('sync : un document falsifié (échangé) est rejeté', async () => {
  const cloud = makeCloud()
  const key = await generateDataKey()
  const A = await makeDevice(cloud, key)
  await A.db.patients.add({ projectId: 1, nom: 'Un', prenom: 'a' })
  await A.db.patients.add({ projectId: 1, nom: 'Deux', prenom: 'b' })
  await settle(A)

  const patientDocs = [...cloud.docs.values()].filter(d => !d.id.startsWith('prj-') && d.id !== 'settings')
  assert.equal(patientDocs.length, 2)
  // un attaquant ayant accès au cloud échange les contenus chiffrés
  const [d1, d2] = patientDocs
  const swapped = [
    { ...d1, iv: d2.iv, ct: d2.ct, u: d1.u + 1000, s: 99999 },
  ]
  const B = await makeDevice(makeCloud(), key)
  await B.engine.syncNow()
  const c = makeCloud(); c.docs.set(d1.id, swapped[0])
  const B2 = await makeDevice(c, key)
  await B2.engine.syncNow()
  assert.equal(await B2.db.patients.count(), 0, 'le contenu échangé n\'est pas appliqué')
  A.engine.stop(); B.engine.stop(); B2.engine.stop()
})

test('sync : projets et réglages passent d\'un appareil à l\'autre', async () => {
  const cloud = makeCloud()
  const key = await generateDataKey()
  const A = await makeDevice(cloud, key)
  const B = await makeDevice(cloud, key)

  A.storage.setItem('appli_projects', JSON.stringify([{ id: 111, nom: 'Cabinet' }]))
  A.storage.setItem('proNom', 'Nom Praticien')
  await settle(A, B)
  assert.deepEqual(JSON.parse(B.storage.getItem('appli_projects')), [{ id: 111, nom: 'Cabinet' }])
  assert.equal(B.storage.getItem('proNom'), 'Nom Praticien')
  assert.ok(B.applied() > 0, 'l\'interface est prévenue')

  // renommage sur B → A
  await new Promise(r => setTimeout(r, 5))
  B.storage.setItem('appli_projects', JSON.stringify([{ id: 111, nom: 'Cabinet renommé' }]))
  await settle(A, B)
  assert.equal(JSON.parse(A.storage.getItem('appli_projects'))[0].nom, 'Cabinet renommé')

  // suppression du projet sur A → B
  A.storage.setItem('appli_projects', JSON.stringify([]))
  await settle(A, B)
  assert.deepEqual(JSON.parse(B.storage.getItem('appli_projects')), [])
  A.engine.stop(); B.engine.stop()
})

test('sync : base locale vidée par accident → suppression massive suspendue', async () => {
  const cloud = makeCloud()
  const key = await generateDataKey()
  const A = await makeDevice(cloud, key)
  for (let i = 0; i < 25; i++) await A.db.patients.add({ projectId: 1, nom: `P${i}`, prenom: 'x' })
  await settle(A)
  const avant = [...cloud.docs.values()].filter(d => !d.del).length

  await A.db.patients.clear() // simule un navigateur vidé (clear ne déclenche pas de hook delete)
  await A.engine.syncNow({ forceFull: true })
  assert.equal(A.engine.getStatus().state, 'attention')
  assert.equal([...cloud.docs.values()].filter(d => !d.del).length, avant, 'le cloud est intact')

  await A.engine.resolveWipe('restore')
  await A.engine.syncNow({ forceFull: true })
  assert.equal(await A.db.patients.count(), 25, 'données restaurées depuis le cloud')
  A.engine.stop()
})

test('sync : un appareil rejoignant un cloud existant récupère tout', async () => {
  const cloud = makeCloud()
  const key = await generateDataKey()
  const A = await makeDevice(cloud, key)
  const pid = await A.db.patients.add({ projectId: 7, nom: 'Petit', prenom: 'Al' })
  await A.db.seances.add({ projectId: 7, patientId: pid, date: '2026-03-03', montant: 70 })
  await settle(A)

  const B = await makeDevice(cloud, key)
  await settle(B)
  assert.equal(await B.db.patients.count(), 1)
  assert.equal(await B.db.seances.count(), 1)
  A.engine.stop(); B.engine.stop()
})

test('migration : une base existante (v2) reçoit uuid + updatedAt sans perdre de données', async () => {
  const Dexie = (await import('dexie')).default
  const old = new Dexie('db-migration')
  old.version(2).stores({
    patients: '++id, numero, nom, prenom, email, telephone',
    seances: '++id, patientId, date, montant, moyenPaiement, numeroFacture',
    factures: '++id, patientId, date, montant, payee'
  })
  const pid = await old.patients.add({ projectId: 5, nom: 'Ancien', prenom: 'Patient', notes: 'à conserver' })
  await old.seances.add({ projectId: 5, patientId: pid, date: '2025-05-05', montant: 55 })
  old.close()

  const migrated = createDb('db-migration')
  const patients = await migrated.patients.toArray()
  const seances = await migrated.seances.toArray()
  assert.equal(patients.length, 1)
  assert.equal(patients[0].nom, 'Ancien')
  assert.equal(patients[0].notes, 'à conserver')
  assert.equal(patients[0].id, pid, 'les identifiants locaux sont inchangés')
  assert.match(patients[0].uuid, /^[0-9a-f-]{36}$/)
  assert.ok(patients[0].updatedAt > 0)
  assert.equal(seances[0].patientId, pid)
  assert.match(seances[0].uuid, /^[0-9a-f-]{36}$/)
})

test('sync : déclaration URSSAF créée, modifiée puis supprimée de A vers B', async () => {
  const cloud = makeCloud()
  const key = await generateDataKey()
  const A = await makeDevice(cloud, key)
  const B = await makeDevice(cloud, key)

  const id = await A.db.declarations.add({ projectId: 1, annee: 2026, trimestre: 1, montant: 1200, date: '2026-04-10' })
  await settle(A, B)
  assert.equal((await B.db.declarations.toArray())[0]?.montant, 1200)

  await new Promise(r => setTimeout(r, 5))
  await A.db.declarations.update(id, { paye: true })
  await settle(A, B)
  assert.equal((await B.db.declarations.toArray())[0].paye, true)

  await A.db.declarations.delete(id)
  await settle(A, B)
  assert.equal(await B.db.declarations.count(), 0)
  A.engine.stop(); B.engine.stop()
})
