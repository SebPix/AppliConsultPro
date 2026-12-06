// Clavier tactile (iPad, iPhone, Android) : garde les fenêtres et le champ actif visibles.
//
// Sur iPad, le clavier se pose PAR-DESSUS la page sans la rétrécir : une fenêtre centrée dans tout
// l'écran voit donc sa moitié basse passer dessous. On mesure la zone réellement visible
// (window.visualViewport) et on la publie en variables CSS (voir clavier.css) ; les fenêtres s'y
// calent. Sans clavier (ordinateur, clavier physique), rien n'est modifié.

const SEUIL_CLAVIER = 150 // px : écart minimal entre l'écran et la zone visible pour parler de « clavier »
const CLASSE = 'clavier-ouvert'

// Champs qui font apparaître le clavier (hors cases, boutons, listes déroulantes, etc.)
const TYPES_SANS_CLAVIER = ['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'file', 'color', 'image', 'hidden']
const champActifAvecClavier = () => {
  const el = document.activeElement
  if (!el || el === document.body) return false
  if (el.tagName === 'TEXTAREA') return !el.readOnly
  if (el.tagName === 'INPUT') return !el.readOnly && !TYPES_SANS_CLAVIER.includes(el.type)
  return el.isContentEditable
}

export const initClavier = () => {
  const vv = window.visualViewport
  if (!vv) return // navigateur ancien : comportement inchangé

  const racine = document.documentElement
  let ouvert = false
  let minuteurCentrage = null

  const centrerChampActif = () => {
    clearTimeout(minuteurCentrage)
    // Petit délai : laisse le clavier finir son animation avant de mesurer
    minuteurCentrage = setTimeout(() => {
      if (ouvert && champActifAvecClavier()) {
        document.activeElement.scrollIntoView({ block: 'center', behavior: 'smooth' })
      }
    }, 300)
  }

  const mettreAJour = () => {
    // Un pincement (zoom) réduit aussi la zone visible : on l'ignore.
    const zoome = vv.scale > 1.01
    const ecart = window.innerHeight - vv.height
    const doitEtreOuvert = !zoome && ecart > SEUIL_CLAVIER && champActifAvecClavier()

    if (doitEtreOuvert) {
      racine.style.setProperty('--vv-h', `${Math.round(vv.height)}px`)
      racine.style.setProperty('--vv-top', `${Math.round(vv.offsetTop)}px`)
    }
    if (doitEtreOuvert !== ouvert) {
      ouvert = doitEtreOuvert
      racine.classList.toggle(CLASSE, ouvert)
      if (ouvert) centrerChampActif()
      else {
        racine.style.removeProperty('--vv-h')
        racine.style.removeProperty('--vv-top')
      }
    }
  }

  vv.addEventListener('resize', mettreAJour)
  vv.addEventListener('scroll', mettreAJour)
  document.addEventListener('focusin', () => {
    mettreAJour()
    if (ouvert) centrerChampActif() // passage d'un champ à un autre, clavier déjà ouvert
  })
  // Après focusout, document.activeElement n'est pas encore le champ suivant : on attend un instant.
  document.addEventListener('focusout', () => setTimeout(mettreAJour, 50))
}
