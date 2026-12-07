import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nomAbrege, abregerNomComplet, situation, choisirJour, dansLaPlage, correspondRecherche, plageRecente } from '../src/seances.js'

test('nom abrégé : prénom réduit à son initiale', () => {
  assert.equal(nomAbrege('dupont', 'marie'), 'DUPONT M.')
  assert.equal(nomAbrege('Dupont BIS', 'Jean-Pierre'), 'DUPONT BIS J.')
  assert.equal(nomAbrege('Dupont', ''), 'DUPONT')
  assert.equal(abregerNomComplet('DE LA FONTAINE Éloïse'), 'DE LA FONTAINE É.')
  assert.equal(abregerNomComplet('Patient supprimé'), 'Patient supprimé')
})

test('situation d’une séance', () => {
  assert.equal(situation(0, 60), 'du')
  assert.equal(situation(80, 60), 'avance')
  assert.equal(situation(60, 60), 'equilibre')
})

test('calendrier : une date, puis une plage (dans les deux sens), puis on recommence', () => {
  let s = choisirJour({ debut: '', fin: '' }, '2026-03-10')
  assert.deepEqual(s, { debut: '2026-03-10', fin: '' })
  s = choisirJour(s, '2026-03-02')
  assert.deepEqual(s, { debut: '2026-03-02', fin: '2026-03-10' })
  assert.deepEqual(choisirJour(s, '2026-04-01'), { debut: '2026-04-01', fin: '' })
})

test('filtre par dates : bornes comprises, une seule date possible', () => {
  assert.ok(dansLaPlage('2026-03-02', '2026-03-02', '2026-03-10'))
  assert.ok(dansLaPlage('2026-03-10', '2026-03-02', '2026-03-10'))
  assert.ok(!dansLaPlage('2026-03-11', '2026-03-02', '2026-03-10'))
  assert.ok(dansLaPlage('2026-03-02', '2026-03-02', ''))
  assert.ok(!dansLaPlage('2026-03-03', '2026-03-02', ''))
})

test('recherche : sans accents, mots dans le désordre, plusieurs noms séparés par « ; »', () => {
  const nom = 'DURAND Éléonore'
  assert.ok(correspondRecherche(nom, ''))
  assert.ok(correspondRecherche(nom, ' ; '))
  assert.ok(correspondRecherche(nom, 'eleo dur'))
  assert.ok(correspondRecherche(nom, 'martin; durand'))
  assert.ok(correspondRecherche(nom, 'durand;'))
  assert.ok(!correspondRecherche(nom, 'martin; leroy'))
  assert.ok(!correspondRecherche(nom, 'durand paul'))
})

test('récentes : 14 jours, aujourd’hui compris, à cheval sur deux années', () => {
  assert.deepEqual(plageRecente(new Date(2026, 11, 7)), { debut: '2026-11-24', fin: '2026-12-07' })
  assert.deepEqual(plageRecente(new Date(2027, 0, 5)), { debut: '2026-12-23', fin: '2027-01-05' })
})
