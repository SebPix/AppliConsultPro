// Choix d'apparence : 'auto' (selon l'appareil), 'light' (clair) ou 'dark' (sombre).
// Le choix est propre à chaque appareil (non synchronisé) : un iPad peut rester sombre et un Mac clair.
const KEY = 'app_theme'
export const THEMES = ['auto', 'light', 'dark']

const media = window.matchMedia('(prefers-color-scheme: dark)')

export const getTheme = () => {
  const t = localStorage.getItem(KEY)
  return THEMES.includes(t) ? t : 'auto'
}

const effectif = (choix) => (choix === 'auto' ? (media.matches ? 'dark' : 'light') : choix)

export const applyTheme = (choix = getTheme()) => {
  document.documentElement.setAttribute('data-theme', effectif(choix))
}

export const setTheme = (choix) => {
  localStorage.setItem(KEY, THEMES.includes(choix) ? choix : 'auto')
  applyTheme()
}

// À appeler une fois au démarrage : applique le thème et suit les changements de l'appareil en mode « auto »
export const initTheme = () => {
  applyTheme()
  media.addEventListener('change', () => {
    if (getTheme() === 'auto') applyTheme()
  })
}
