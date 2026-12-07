// Fonctions pures de la page Séances (testables sans interface).

const majuscule = (s) => (s || '').trim().toUpperCase()

// Vue compacte : « DUPONT M. » (prénom réduit à son initiale)
export const nomAbrege = (nom, prenom) => {
  const initiale = (prenom || '').trim().charAt(0).toUpperCase()
  return [majuscule(nom), initiale && `${initiale}.`].filter(Boolean).join(' ') || 'Nouveau Patient'
}

// Même chose pour le nom conservé d'une fiche détruite (« DUPONT Marie » : le nom est en majuscules)
export const abregerNomComplet = (complet) => {
  const mots = String(complet || '').trim().split(/\s+/).filter(Boolean)
  const noms = mots.filter(m => m === m.toUpperCase())
  const prenoms = mots.filter(m => m !== m.toUpperCase())
  if (!noms.length || !prenoms.length) return mots.join(' ')
  return nomAbrege(noms.join(' '), prenoms[0])
}

// Situation d'une séance : payée moins que le tarif, plus, ou exactement
export const situation = (montant, tarif) => {
  if (montant < tarif - 0.001) return 'du'
  if (montant > tarif + 0.001) return 'avance'
  return 'equilibre'
}

// Choix dans le calendrier : 1er toucher = une date ; 2e toucher = fin (ou début) de plage ; 3e = on recommence.
// Les dates sont des textes « AAAA-MM-JJ », comparables tels quels.
export const choisirJour = ({ debut, fin }, jour) => {
  if (!debut || fin) return { debut: jour, fin: '' }
  if (jour === debut) return { debut, fin: '' }
  return jour < debut ? { debut: jour, fin: debut } : { debut, fin: jour }
}

export const dansLaPlage = (date, debut, fin) => {
  const jour = String(date || '').slice(0, 10)
  return jour >= debut && jour <= (fin || debut)
}

// Minuscules et sans accents : « eleonore » trouve « Éléonore »
const normaliser = (txt) =>
  String(txt ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// Recherche par nom : plusieurs patients possibles en les séparant par « ; ».
// Pour chacun, tous les mots saisis doivent figurer dans le nom (dans n'importe quel ordre).
export const correspondRecherche = (nomComplet, saisie) => {
  const demandes = String(saisie || '').split(';').map(d => normaliser(d).split(/\s+/).filter(Boolean)).filter(m => m.length)
  if (!demandes.length) return true
  const cible = normaliser(nomComplet)
  return demandes.some(mots => mots.every(m => cible.includes(m)))
}

// « Récentes » : les 2 dernières semaines, aujourd'hui compris (14 jours)
export const plageRecente = (maintenant = new Date()) => {
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const debut = new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - 13)
  return { debut: iso(debut), fin: iso(maintenant) }
}
