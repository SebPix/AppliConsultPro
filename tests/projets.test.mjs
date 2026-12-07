// Lancer avec : npm test
import 'fake-indexeddb/auto'
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { createDb } from '../src/db.js'
import {
  normaliserProjet, anneeDeduite, referenceDe, estReference, definirReference, retirerReference,
  harmoniserNoms, mentionArchivee, references, soldeAvecReport, fichesAReprendre, libelleReport, rappelAnneeSuivante, apresMiDecembre, exportAFaire
} from '../src/projets.js'
import { creerAnneeSuivante, preparerActualisation, appliquerActualisation } from '../src/report.js'
import { makeProjectsAdapter } from '../src/sync/adapters.js'

test('projet : année, référence et archivage survivent au chargement', () => {
  assert.deepEqual(normaliserProjet({ id: '5', nom: 'ANNEE 2026', annee: 2026, refDepuis: 9, archive: true }),
    { id: 5, nom: 'ANNEE 2026', annee: 2026, refDepuis: 9, archive: true })
  assert.deepEqual(normaliserProjet({ id: 5, name: 'Ancien' }), { id: 5, nom: 'Ancien' })
})

test('année déduite : nom, sinon majorité des séances, sinon année en cours', () => {
  assert.equal(anneeDeduite('Patients 2025 (Importé)', [{ date: '2026-01-01' }], 2027), 2025)
  assert.equal(anneeDeduite('Cabinet', [{ date: '2024-01-01' }, { date: '2025-01-01' }, { date: '2025-02-01' }], 2027), 2025)
  assert.equal(anneeDeduite('Cabinet', [], 2027), 2027)
})

test('référence : une seule par année, les autres années ne bougent pas', () => {
  const projets = [
    { id: 1, annee: 2025 }, { id: 2, annee: 2026, anneeAuto: true }, { id: 3, annee: 2026 }
  ]
  definirReference(projets, 1, 10)
  definirReference(projets, 2, 20)
  assert.equal(projets[1].anneeAuto, undefined)
  definirReference(projets, 3, 30)
  assert.equal(referenceDe(projets, 2026).id, 3)
  assert.equal(estReference(projets, projets[1]), false)
  assert.equal(projets[1].refDepuis, undefined)
  assert.deepEqual(references(projets).map(p => p.id), [3, 1])

  retirerReference(projets, 2026)
  assert.equal(referenceDe(projets, 2026), null)
  assert.equal(referenceDe(projets, 2025).id, 1)

  // deux appareils en désaccord : le choix le plus récent l'emporte
  assert.equal(referenceDe([{ id: 1, annee: 2026, refDepuis: 5 }, { id: 2, annee: 2026, refDepuis: 8 }], 2026).id, 2)
})

test('référence : nom imposé « ANNEE AAAA », nom d’origine rendu ensuite', () => {
  const projets = [{ id: 1, nom: 'ok 2026', annee: 2026 }, { id: 2, nom: '2026 V1', annee: 2026 }]
  definirReference(projets, 1, 10)
  assert.deepEqual(projets[0], { id: 1, nom: 'ANNEE 2026', annee: 2026, nomOrigine: 'ok 2026', refDepuis: 10 })
  definirReference(projets, 1, 11) // redésigner ne perd pas le nom d'origine
  assert.equal(projets[0].nomOrigine, 'ok 2026')

  definirReference(projets, 2, 20)
  assert.deepEqual(projets[0], { id: 1, nom: 'ok 2026', annee: 2026 })
  assert.equal(projets[1].nom, 'ANNEE 2026')
  assert.equal(projets[1].nomOrigine, '2026 V1')

  retirerReference(projets, 2026)
  assert.deepEqual(projets[1], { id: 2, nom: '2026 V1', annee: 2026 })

  // référence désignée avant cette règle : renommée au chargement
  const ancien = [{ id: 3, nom: 'Cabinet', annee: 2025, refDepuis: 1 }]
  harmoniserNoms(ancien)
  assert.equal(ancien[0].nom, 'ANNEE 2025')
  assert.equal(normaliserProjet(ancien[0]).nomOrigine, 'Cabinet')
})

test('référence archivée : date d’archivage au format JJ/MM/AAAA', () => {
  assert.equal(mentionArchivee({ archiveLe: new Date(2026, 0, 5, 12).getTime() }), 'ref. archivée le 05/01/2026')
  assert.equal(mentionArchivee({}), 'ref. archivée')
  assert.equal(normaliserProjet({ id: 1, nom: 'x', archive: true, archiveLe: 42 }).archiveLe, 42)
  assert.equal(normaliserProjet({ id: 1, nom: 'x', archiveLe: 42 }).archiveLe, undefined)
})

test('solde et fiches à reprendre : file active + soldes non nuls', () => {
  const patients = [
    { id: 1, nom: 'A', tarifParDefaut: 60 },                                   // active, à l'équilibre
    { id: 2, nom: 'B', tarifParDefaut: 60, fileActive: false },                // sortie, doit 60
    { id: 3, nom: 'C', tarifParDefaut: 60, fileActive: false },                // sortie, à l'équilibre
    { id: 4, nom: 'D', tarifParDefaut: 60, fileActive: false, soldeReporte: 30 } // reste une avance
  ]
  const seances = [{ patientId: 2, montant: 0, tarif: 60 }, { patientId: 3, montant: 60 }]
  assert.deepEqual(fichesAReprendre(patients, seances).map(f => [f.patient.id, f.solde]), [[1, 0], [2, -60], [4, 30]])
  assert.equal(soldeAvecReport({ id: 9, tarifParDefaut: 50, soldeReporte: -20 }, [{ patientId: 9, montant: 70 }]), 0)
  assert.equal(libelleReport({ soldeReporte: -60, reportDe: 2026 }), 'Dont reporté de 2026 : 60.00 € (dû)')
  assert.equal(libelleReport({ soldeReporte: 0 }), '')
})

test('année suivante puis actualisation : soldes reportés, source intacte', async () => {
  const db = createDb('db-report')
  const alice = await db.patients.add({ projectId: 1, numero: 1, nom: 'ALICE', prenom: 'a', tarifParDefaut: 60 })
  await db.patients.add({ projectId: 1, numero: 2, nom: 'PARTI', prenom: 'p', fileActive: false })
  const seance = await db.seances.add({ projectId: 1, patientId: alice, date: '2026-12-01', montant: 20, tarif: 60 })
  await db.declarations.add({ projectId: 1, annee: 2026, trimestre: 0, taux1: 21, taux2: 0.3 })
  await db.declarations.add({ projectId: 1, annee: 2026, trimestre: 1, montant: 500 })
  const avant = await db.patients.toArray()

  assert.equal(await creerAnneeSuivante(db, { sourceId: 1, anneeSource: 2026, nouvelId: 2 }), 1)

  const nouvelles = (await db.patients.toArray()).filter(p => p.projectId === 2)
  assert.equal(nouvelles.length, 1)
  assert.equal(nouvelles[0].soldeReporte, -40)
  assert.equal(nouvelles[0].reportDe, 2026)
  assert.equal(nouvelles[0].lignee, avant[0].uuid)
  assert.notEqual(nouvelles[0].uuid, avant[0].uuid)
  assert.deepEqual((await db.patients.toArray()).filter(p => p.projectId === 1), avant)
  assert.equal(await db.seances.count(), 1)
  const decl = (await db.declarations.toArray()).filter(d => d.projectId === 2)
  assert.deepEqual(decl.map(d => [d.annee, d.trimestre, d.taux1]), [[2027, 0, 21]])

  // rien à faire tant que la source n'a pas changé
  assert.deepEqual(await preparerActualisation(db, 1, 2), { modifications: [], ajouts: [] })

  // correction tardive + nouveau patient de décembre
  await db.seances.update(seance, { montant: 60 })
  await db.patients.add({ projectId: 1, nom: 'NOUVEAU', prenom: 'n' })
  const ecarts = await preparerActualisation(db, 1, 2)
  assert.deepEqual(ecarts.modifications.map(m => [m.ancien, m.solde]), [[-40, 0]])
  assert.deepEqual(ecarts.ajouts.map(a => a.source.nom), ['NOUVEAU'])
  await appliquerActualisation(db, ecarts, { cibleId: 2, anneeSource: 2026 })
  assert.deepEqual(await preparerActualisation(db, 1, 2), { modifications: [], ajouts: [] })
})

test('actualisation : une fiche sans lignée est reconnue par son nom, pas ajoutée en double', async () => {
  const db = createDb('db-report-noms')
  const id = await db.patients.add({ projectId: 1, nom: 'Éloïse', prenom: 'Ma', tarifParDefaut: 60 })
  await db.seances.add({ projectId: 1, patientId: id, date: '2026-05-05', montant: 0, tarif: 60 })
  await db.patients.add({ projectId: 2, nom: 'ELOISE', prenom: 'ma' })
  const ecarts = await preparerActualisation(db, 1, 2)
  assert.equal(ecarts.ajouts.length, 0)
  assert.deepEqual(ecarts.modifications.map(m => m.solde), [-60])
})

test('rappel année suivante : décembre, puis tant qu’elle n’est pas créée', () => {
  const ref = { id: 1, annee: 2026, refDepuis: 1 }
  assert.equal(rappelAnneeSuivante([ref], ref, new Date(2026, 10, 30)), null)
  assert.equal(rappelAnneeSuivante([ref], ref, new Date(2026, 11, 1)), 'bientot')
  assert.equal(rappelAnneeSuivante([ref], ref, new Date(2027, 0, 5)), 'terminee')
  assert.equal(rappelAnneeSuivante([ref, { id: 2, annee: 2027, refDepuis: 2 }], ref, new Date(2027, 0, 5)), null)
  assert.equal(rappelAnneeSuivante([{ id: 1, annee: 2026 }], { id: 1, annee: 2026 }, new Date(2026, 11, 1)), null)
})

test('« Créer l’année suivante » clignote au-delà du 15 décembre', () => {
  assert.equal(apresMiDecembre(2026, new Date(2026, 11, 15, 23, 59)), false)
  assert.equal(apresMiDecembre(2026, new Date(2026, 11, 16)), true)
  assert.equal(apresMiDecembre(2026, new Date(2027, 1, 1)), true)
  assert.equal(apresMiDecembre(2027, new Date(2026, 11, 20)), false)
})

test('rappel d’export : dernière semaine de chaque trimestre, jusqu’à l’export', () => {
  const le = (a, m, j) => new Date(a, m - 1, j, 12)
  assert.equal(exportAFaire(2026, 0, le(2026, 3, 24)), null)
  assert.deepEqual(exportAFaire(2026, 0, le(2026, 3, 25)), { trimestre: 1, annee: 2026 })
  assert.equal(exportAFaire(2026, le(2026, 3, 26).getTime(), le(2026, 5, 1)), null)
  assert.equal(exportAFaire(2026, le(2026, 3, 26).getTime(), le(2026, 6, 25)).trimestre, 2)
  assert.equal(exportAFaire(2026, 0, le(2026, 12, 25)).trimestre, 4)
  assert.equal(exportAFaire(2026, le(2026, 10, 1).getTime(), le(2027, 2, 1)).trimestre, 4)
  assert.equal(exportAFaire(2027, 0, le(2026, 12, 25)), null)
})

const memoire = () => {
  const m = new Map()
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }
}
const lire = (storage) => JSON.parse(storage.getItem('appli_projects'))
const envoyer = async (de, vers) => {
  for (const item of await de.listLocal()) await vers.applyRemote(item.id, item.build(), item.u)
}

test('synchro des projets : référence et archivage passent, une année devinée n’écrase rien', async () => {
  const sa = memoire(), sb = memoire()
  const A = makeProjectsAdapter(sa), B = makeProjectsAdapter(sb)
  sa.setItem('appli_projects', JSON.stringify([{ id: 1, nom: 'Cabinet', annee: 2025, refDepuis: 50, archive: true }]))
  await envoyer(A, B)
  assert.deepEqual(lire(sb), [{ id: 1, nom: 'Cabinet', annee: 2025, refDepuis: 50, archive: true }])

  // le nom d'origine d'une référence suit aussi
  sa.setItem('appli_projects', JSON.stringify([{ id: 1, nom: 'ANNEE 2025', annee: 2025, refDepuis: 60, nomOrigine: 'Cabinet' }]))
  await envoyer(A, B)
  assert.equal(lire(sb)[0].nomOrigine, 'Cabinet')

  // retrait de la référence et désarchivage
  sa.setItem('appli_projects', JSON.stringify([{ id: 1, nom: 'Cabinet', annee: 2025 }]))
  await envoyer(A, B)
  assert.deepEqual(lire(sb), [{ id: 1, nom: 'Cabinet', annee: 2025 }])

  // appareil mis à jour plus tard : son année devinée ne le fait pas passer pour « modifié »
  const sc = memoire()
  const C = makeProjectsAdapter(sc)
  sc.setItem('appli_projects', JSON.stringify([{ id: 1, nom: 'Cabinet' }]))
  sc.setItem('sync_projects_meta', JSON.stringify({ 1: { nom: 'Cabinet', u: 123 } }))
  sc.setItem('appli_projects', JSON.stringify([{ id: 1, nom: 'Cabinet', annee: 2026, anneeAuto: true }]))
  assert.equal((await C.listLocal())[0].u, 123)

  // un envoi d'une ancienne version (nom seul) ne fait rien perdre
  sb.setItem('appli_projects', JSON.stringify([{ id: 1, nom: 'Cabinet', annee: 2025, refDepuis: 50 }]))
  await B.applyRemote('prj-1', { k: 'projects', r: { id: 1, nom: 'Renommé' } }, 999)
  assert.deepEqual(lire(sb), [{ id: 1, nom: 'Renommé', annee: 2025, refDepuis: 50 }])
})
