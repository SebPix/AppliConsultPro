// Classement et mode d'affichage des listes de patients (onglets Patients et Récap patients).
// Les choix sont mémorisés sur l'appareil, séparément pour chaque onglet (préfixe de clé).
import { ref, watch } from 'vue'

export const CRITERES_TRI = [
  { id: 'alpha', label: 'Ordre alphabétique' },
  { id: 'creation', label: "Date d'enregistrement" },
  { id: 'modification', label: 'Date de modification' },
  { id: 'tarif', label: 'Tarif à la séance' }
]

// Une fiche est dans la file active, sauf si la case a été décochée (les fiches anciennes y sont donc).
export const estDansFileActive = (p) => p.fileActive !== false

// Case « File active » des onglets Patients et Récap patients. Cochée par défaut ; l'état est partagé
// entre les onglets (il survit au changement d'onglet) mais pas mémorisé d'une session à l'autre.
export const fileActiveSeule = ref(true)

export const nombreFileActive = (liste) => liste.filter(estDansFileActive).length

const lirePref = (cle, valides, defaut) => {
  try {
    const v = localStorage.getItem(cle)
    return valides.includes(v) ? v : defaut
  } catch { return defaut }
}

// prefixe : 'patients' ou 'recap' (clés localStorage : <prefixe>_tri, _sens, _affichage, _nb_colonnes)
export const usePrefsListe = (prefixe) => {
  const critere = ref(lirePref(`${prefixe}_tri`, CRITERES_TRI.map(c => c.id), 'alpha'))
  const sens = ref(lirePref(`${prefixe}_sens`, ['asc', 'desc'], 'asc'))
  const mode = ref(lirePref(`${prefixe}_affichage`, ['icones', 'liste'], 'icones'))
  // Nombre de colonnes forcé : 1, 2 ou 3
  const colonnes = ref(Number(lirePref(`${prefixe}_nb_colonnes`, ['1', '2', '3'], '1')))

  watch([critere, sens, mode, colonnes], () => {
    try {
      localStorage.setItem(`${prefixe}_tri`, critere.value)
      localStorage.setItem(`${prefixe}_sens`, sens.value)
      localStorage.setItem(`${prefixe}_affichage`, mode.value)
      localStorage.setItem(`${prefixe}_nb_colonnes`, String(colonnes.value))
    } catch { /* stockage indisponible : le choix vaut pour la session */ }
  })

  return { critere, sens, mode, colonnes }
}

// Retourne une copie triée. nomComplet(p) donne le texte utilisé pour l'ordre alphabétique.
export const trierPatients = (liste, critere, sens, nomComplet) => {
  const signe = sens === 'asc' ? 1 : -1
  const alpha = (a, b) => nomComplet(a).localeCompare(nomComplet(b), 'fr', { sensitivity: 'base' })
  const valeur = (p) => {
    switch (critere) {
      // Les fiches antérieures à cette fonction n'ont pas de date d'enregistrement : 0 = « plus anciennes »
      case 'creation': return Number(p.dateCreation) || 0
      case 'modification': return Number(p.updatedAt) || 0
      case 'tarif': return Number(p.tarifParDefaut ?? 60)
      default: return 0
    }
  }
  return [...liste].sort((a, b) => {
    if (critere === 'alpha') return signe * alpha(a, b)
    const diff = valeur(a) - valeur(b)
    if (diff !== 0) return signe * diff
    // égalité (ex. fiches sans date d'enregistrement) : ordre alphabétique, puis ordre de création
    return alpha(a, b) || (Number(a.id) - Number(b.id))
  })
}
