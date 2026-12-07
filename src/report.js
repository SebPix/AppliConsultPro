// Écritures en base pour passer d'une année à la suivante.
// La base est passée en paramètre pour pouvoir tester sans interface.
import { fichePourAnnee, fichesAReprendre, ecartsReport, cleLignee } from './projets.js'
import { laPlusRecente } from './urssaf.js'

const duProjet = async (table, projectId) =>
  (await table.toArray()).filter(r => String(r.projectId) === String(projectId))

export const preparerAnneeSuivante = async (db, sourceId) =>
  fichesAReprendre(await duProjet(db.patients, sourceId), await duProjet(db.seances, sourceId))

// Fiches + soldes reportés + taux URSSAF. Aucune séance, aucune déclaration, et la source n'est pas modifiée.
export const creerAnneeSuivante = async (db, { sourceId, anneeSource, nouvelId }) => {
  const fiches = await preparerAnneeSuivante(db, sourceId)
  const declarations = (await duProjet(db.declarations, sourceId)).filter(d => d.annee === anneeSource)
  const taux = laPlusRecente(declarations, 0)

  await db.transaction('rw', db.patients, db.declarations, async () => {
    for (const { patient, solde } of fiches) {
      await db.patients.add(fichePourAnnee(patient, solde, anneeSource, nouvelId))
    }
    if (taux) {
      await db.declarations.add({
        projectId: nouvelId, annee: anneeSource + 1, trimestre: 0, taux1: taux.taux1, taux2: taux.taux2
      })
    }
  })
  return fiches.length
}

export const preparerActualisation = async (db, sourceId, cibleId) =>
  ecartsReport(
    await duProjet(db.patients, sourceId),
    await duProjet(db.seances, sourceId),
    await duProjet(db.patients, cibleId)
  )

export const appliquerActualisation = async (db, { modifications, ajouts }, { cibleId, anneeSource }) => {
  await db.transaction('rw', db.patients, async () => {
    for (const { source, cible, solde } of modifications) {
      await db.patients.update(cible.id, { soldeReporte: solde, reportDe: anneeSource, lignee: cleLignee(source) })
    }
    for (const { source, solde } of ajouts) {
      await db.patients.add(fichePourAnnee(source, solde, anneeSource, cibleId))
    }
  })
}
