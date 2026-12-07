import { test } from 'node:test'
import assert from 'node:assert/strict'
import { TAUX_DEFAUT, recettesParTrimestre, bilanUrssaf, lireNombre } from '../src/urssaf.js'

const seances = [
  { date: '2026-01-10', montant: 60 },
  { date: '2026-03-31', montant: 40 },
  { date: '2026-04-01', montant: 200 },
  { date: '2026-12-04', montant: 80 },
  { date: '2025-12-31', montant: 999 }
]

test('recettes par trimestre : seule l’année demandée compte', () => {
  assert.deepEqual(recettesParTrimestre(seances, 2026), [100, 200, 0, 80])
})

test('bilan : écarts, charges, statuts et totaux', () => {
  const b = bilanUrssaf(recettesParTrimestre(seances, 2026), [
    { trimestre: 1, montant: 100, paye: true, updatedAt: 1 },
    { trimestre: 2, montant: 150, updatedAt: 1 }
  ], TAUX_DEFAUT)

  assert.equal(b.tauxTotal, 23.4)
  assert.deepEqual(b.lignes.map(l => l.statut), ['paye', 'apayer', 'avenir', 'avenir'])
  assert.deepEqual(b.lignes.map(l => l.charges), [23.4, 35.1, null, null])
  assert.equal(b.totaux.declare, 250)
  assert.equal(b.totaux.charges, 58.5)
  assert.equal(b.totaux.chargesPayees, 23.4)
  assert.equal(b.totaux.chargesAPayer, 35.1)
  assert.equal(b.totaux.manque, 50)
  assert.equal(b.totaux.trop, 0)
  assert.equal(b.totaux.resteARegler, 80)
  assert.equal(b.nbNonDeclares, 2)
})

test('bilan : trop payé, et la ligne la plus récente l’emporte', () => {
  const b = bilanUrssaf([100, 0, 0, 0], [
    { trimestre: 1, montant: 90, updatedAt: 1 },
    { trimestre: 1, montant: 130, updatedAt: 2 }
  ], TAUX_DEFAUT)
  assert.equal(b.lignes[0].declare, 130)
  assert.equal(b.totaux.trop, 30)
})

test('saisie des montants à la française', () => {
  assert.equal(lireNombre('1 234,50'), 1234.5)
  assert.equal(lireNombre('0,20 %'), 0.2)
  assert.equal(lireNombre(''), null)
  assert.equal(lireNombre('abc'), null)
  assert.equal(lireNombre('-5'), null)
})
