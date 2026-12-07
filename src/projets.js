// Années des projets, projet de référence, report des soldes et rappels.
// Fonctions pures (sans base ni interface) pour pouvoir les tester.
import { estDansFileActive } from './listePatients.js'
import { arrondir } from './urssaf.js'

// ---------- Fiche d'un projet (liste « appli_projects ») ----------
// { id, nom, annee, anneeAuto, refDepuis, nomOrigine, archive, archiveLe } — les champs vides sont omis.
// anneeAuto : année devinée par l'appli, pas encore confirmée par l'utilisateur.
// refDepuis : date à laquelle le projet a été désigné référence de son année.
// nomOrigine : nom qu'avait la référence avant d'être renommée « ANNEE AAAA ».
export const normaliserProjet = (p) => {
  const q = { id: Number(p.id), nom: p.nom || p.name || 'Nom du projet' }
  if (Number(p.annee)) q.annee = Number(p.annee)
  if (p.anneeAuto) q.anneeAuto = true
  if (Number(p.refDepuis)) q.refDepuis = Number(p.refDepuis)
  if (p.nomOrigine) q.nomOrigine = p.nomOrigine
  if (p.archive) q.archive = true
  if (p.archive && Number(p.archiveLe)) q.archiveLe = Number(p.archiveLe)
  return q
}

// Année d'un projet qui n'en a pas : celle écrite dans son nom, sinon celle de la majorité
// de ses séances, sinon l'année en cours
export const anneeDeduite = (nom, seances = [], anneeDuJour = new Date().getFullYear()) => {
  const dansLeNom = String(nom || '').match(/(?<!\d)20\d{2}(?!\d)/)
  if (dansLeNom) return Number(dansLeNom[0])

  const compte = new Map()
  for (const s of seances) {
    const annee = Number(String(s?.date || '').slice(0, 4))
    if (annee) compte.set(annee, (compte.get(annee) || 0) + 1)
  }
  const [majoritaire] = [...compte].sort((a, b) => b[1] - a[1] || b[0] - a[0])
  return majoritaire ? majoritaire[0] : anneeDuJour
}

// ---------- Référence : une seule par année ----------
// Si deux appareils en ont désigné une différente, le choix le plus récent l'emporte.
export const referenceDe = (projets, annee) =>
  projets.filter(p => p.annee === annee && p.refDepuis).sort((a, b) => b.refDepuis - a.refDepuis)[0] || null

export const estReference = (projets, projet) =>
  !!projet && referenceDe(projets, projet.annee)?.id === projet.id

export const nomDeReference = (annee) => `ANNEE ${annee}`

// Une référence se nomme obligatoirement « ANNEE AAAA » ; un projet qui ne l'est plus
// retrouve son nom d'origine.
export const harmoniserNoms = (projets) => {
  for (const p of projets) {
    if (estReference(projets, p)) {
      const impose = nomDeReference(p.annee)
      if (p.nom !== impose) {
        p.nomOrigine = p.nomOrigine || p.nom
        p.nom = impose
      }
    } else if (p.nomOrigine) {
      p.nom = p.nomOrigine
      delete p.nomOrigine
    }
  }
}

export const retirerReference = (projets, annee) => {
  for (const p of projets) if (p.annee === annee) delete p.refDepuis
  harmoniserNoms(projets)
}

export const definirReference = (projets, id, maintenant = Date.now()) => {
  const cible = projets.find(p => p.id === id)
  if (!cible) return
  retirerReference(projets, cible.annee)
  cible.refDepuis = maintenant
  delete cible.anneeAuto // désigner une référence confirme son année
  harmoniserNoms(projets)
}

// Mention d'une référence dans les projets archivés : « ref. archivée le JJ/MM/AAAA »
export const mentionArchivee = (projet) => {
  if (!projet.archiveLe) return 'ref. archivée' // archivée avant que la date soit notée
  return `ref. archivée le ${new Date(projet.archiveLe).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}`
}

// Les références existantes, de l'année la plus récente à la plus ancienne
export const references = (projets) =>
  [...new Set(projets.filter(p => p.refDepuis).map(p => p.annee))]
    .sort((a, b) => b - a)
    .map(annee => referenceDe(projets, annee))

// ---------- Soldes et report d'une année sur la suivante ----------
export const soldeReporte = (patient) => Number(patient?.soldeReporte) || 0

// « Dont reporté de 2026 : 60.00 € (dû) » ; vide s'il n'y a rien de reporté
export const libelleReport = (patient) => {
  const montant = soldeReporte(patient)
  if (Math.abs(montant) <= 0.001) return ''
  const origine = patient.reportDe ? ` de ${patient.reportDe}` : ''
  return `Dont reporté${origine} : ${Math.abs(montant).toFixed(2)} € (${montant < 0 ? 'dû' : 'avance'})`
}

// Solde (payé - dû) d'un patient : solde reporté de l'année précédente + ses séances
export const soldeAvecReport = (patient, seances) => {
  const tarifFiche = Number(patient.tarifParDefaut ?? 60)
  const total = seances
    .filter(s => String(s.patientId) === String(patient.id))
    .reduce((somme, s) => {
      const tarif = (s.tarif !== undefined && s.tarif !== null && s.tarif !== '') ? Number(s.tarif) : tarifFiche
      return somme + (Number(s.montant) || 0) - (Number(tarif) || 0)
    }, soldeReporte(patient))
  return arrondir(total)
}

const nonNul = (solde) => Math.abs(solde) > 0.001

// Fiches à reprendre : la file active, plus tous les soldes non nuls
export const fichesAReprendre = (patients, seances) =>
  patients
    .map(patient => ({ patient, solde: soldeAvecReport(patient, seances) }))
    .filter(f => estDansFileActive(f.patient) || nonNul(f.solde))

// Identifiant d'un même patient d'une année à l'autre (conservé aussi par les copies et imports)
export const cleLignee = (p) => p.lignee || p.uuid

// Copie d'une fiche pour l'année suivante (sans séances : seul le solde est reporté)
export const fichePourAnnee = (patient, solde, anneeSource, projectId) => {
  const { id, uuid, updatedAt, solde: _calcule, ...fiche } = patient
  return { ...fiche, projectId, lignee: cleLignee(patient), soldeReporte: solde, reportDe: anneeSource }
}

const cleNom = (p) => {
  const cle = [p.nom, p.prenom, p.dateNaissance]
    .map(v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim())
  return cle[0] || cle[1] ? cle.join('|') : ''
}

// Ce qu'une actualisation changerait dans l'année suivante, sans rien écrire.
// Une fiche est reconnue par sa lignée ; à défaut, par nom + prénom + date de naissance (si unique).
export const ecartsReport = (patientsSource, seancesSource, patientsCible) => {
  const libres = new Set(patientsCible)
  const paires = new Map()

  for (const source of patientsSource) {
    const lignee = cleLignee(source)
    const cible = lignee && [...libres].find(c => c.lignee === lignee)
    if (cible) { paires.set(source, cible); libres.delete(cible) }
  }
  for (const source of patientsSource) {
    const cle = cleNom(source)
    if (paires.has(source) || !cle) continue
    if (patientsSource.filter(p => cleNom(p) === cle).length !== 1) continue
    const candidates = [...libres].filter(c => cleNom(c) === cle)
    if (candidates.length === 1) { paires.set(source, candidates[0]); libres.delete(candidates[0]) }
  }

  const modifications = []
  const ajouts = []
  for (const source of patientsSource) {
    const solde = soldeAvecReport(source, seancesSource)
    const cible = paires.get(source)
    if (cible) {
      if (nonNul(solde - soldeReporte(cible))) modifications.push({ source, cible, ancien: soldeReporte(cible), solde })
    } else if (estDansFileActive(source) || nonNul(solde)) {
      ajouts.push({ source, solde })
    }
  }
  return { modifications, ajouts }
}

// ---------- Rappels de la page d'accueil ----------
// 'bientot' en décembre, 'terminee' une fois l'année passée ; seulement sur la dernière référence
export const rappelAnneeSuivante = (projets, projet, aujourdhui = new Date()) => {
  if (!estReference(projets, projet)) return null
  if (projets.some(p => p.refDepuis && p.annee > projet.annee)) return null
  const annee = aujourdhui.getFullYear()
  if (annee > projet.annee) return 'terminee'
  return annee === projet.annee && aujourdhui.getMonth() === 11 ? 'bientot' : null
}

// « Créer l'année suivante » clignote au-delà du 15 décembre de l'année du projet
export const apresMiDecembre = (annee, aujourdhui = new Date()) => aujourdhui >= new Date(annee, 11, 16)

// Export JSON à faire : à partir de la dernière semaine de chaque trimestre, tant qu'aucun export
// n'a été fait depuis. dernierExport est une date en millisecondes (0 = jamais).
export const exportAFaire = (annee, dernierExport, aujourdhui = new Date()) => {
  for (let trimestre = 4; trimestre >= 1; trimestre--) {
    const dernierJour = new Date(annee, trimestre * 3, 0).getDate()
    const ouverture = new Date(annee, trimestre * 3 - 1, dernierJour - 6)
    if (aujourdhui >= ouverture) return dernierExport >= ouverture.getTime() ? null : { trimestre, annee }
  }
  return null
}
