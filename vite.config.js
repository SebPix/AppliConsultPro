import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

// Numéro de version affiché dans l'appli (Préférences).
// Règle : il doit toujours correspondre au numéro du dossier de travail (ex. « AppliDodo-PWA.1.4.1 » -> 1.4.1).
// On le lit donc dans le nom du dossier ; à défaut, dans package.json. Un avertissement signale tout écart.
const versionPackage = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')).version
const versionDossier = basename(dirname(fileURLToPath(import.meta.url))).match(/(\d+\.\d+\.\d+)\s*$/)?.[1]
const version = versionDossier || versionPackage
if (versionDossier && versionDossier !== versionPackage) {
  console.warn(`\n⚠️  Version du dossier (${versionDossier}) différente de package.json (${versionPackage}) : corrigez package.json.\n`)
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version)
  },
  base: '/AppliConsultPro/', // Assure-toi que c'est bien le nom exact de ton dépôt GitHub
  // Lecture locale : ports fixes (échec plutôt que changement silencieux de port).
  // `npm run dev`     -> http://localhost:5173/AppliConsultPro/
  // `npm run preview` -> http://localhost:4173/AppliConsultPro/ (lit le dossier dist après `npm run build`)
  server: {
    host: 'localhost',
    port: 5173,
    strictPort: true,
    open: '/AppliConsultPro/'
  },
  preview: {
    host: 'localhost',
    port: 4173,
    strictPort: true,
    open: '/AppliConsultPro/'
  },
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'masked-icon.svg'],
      manifest: {
        name: 'AppliConsultPro',
        short_name: 'AppliConsultPro',
        description: 'Application de gestion et suivi patient',
        theme_color: '#3b82f6',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'any',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ]
})