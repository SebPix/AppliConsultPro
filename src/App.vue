<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { db } from './db.js' // Importation de la base Dexie / IndexedDB

import LockScreen from './components/LockScreen.vue'
import SecureLock from './components/SecureLock.vue'
import SyncSettings from './components/SyncSettings.vue'
import { session, initSession, notifyChange, setAskEveryLaunch } from './sync/session.js'
import { getTheme, setTheme } from './theme.js'
import AccueilView from './components/AccueilView.vue'
import PatientsView from './components/PatientsView.vue'
import RecapPatientsView from './components/RecapPatientsView.vue'
import SeancesView from './components/SeancesView.vue'
import FacturesView from './components/FacturesView.vue'
import UrssafView from './components/UrssafView.vue'
import IconeRubrique from './components/IconeRubrique.vue'
import NomProjet from './components/NomProjet.vue'
import BulleSurvol from './components/BulleSurvol.vue'
import DialogueAnneeSuivante from './components/DialogueAnneeSuivante.vue'
import DialogueSoldes from './components/DialogueSoldes.vue'
import {
  normaliserProjet, anneeDeduite, referenceDe, estReference, definirReference, retirerReference,
  references, rappelAnneeSuivante, apresMiDecembre, exportAFaire, cleLignee, nomDeReference, harmoniserNoms, mentionArchivee
} from './projets.js'
import { preparerAnneeSuivante, creerAnneeSuivante, preparerActualisation, appliquerActualisation } from './report.js'

// ==========================================
// 1. ÉTAT D'AUTHENTIFICATION ET SÉCURITÉ
// ==========================================
const isAuthenticated = ref(false)
const requirePasswordOnLaunch = ref(localStorage.getItem('app_require_password_on_launch') === 'true')

const showPasswordModal = ref(false)
const isOldPasswordVerified = ref(false)
const oldPasswordInput = ref('')
const newPasswordInput = ref('')
const passwordError = ref('')
const passwordSuccess = ref('')

const showOldPassword = ref(false)
const showNewPassword = ref(false)

const getCurrentPassword = () => {
  return localStorage.getItem('app_password') || 'dodo'
}

const openChangePasswordModal = () => {
  oldPasswordInput.value = ''
  newPasswordInput.value = ''
  isOldPasswordVerified.value = false
  passwordError.value = ''
  passwordSuccess.value = ''
  showOldPassword.value = false
  showNewPassword.value = false
  showPasswordModal.value = true
}

const verifyOldPassword = () => {
  passwordError.value = ''

  if (!oldPasswordInput.value) {
    passwordError.value = "Veuillez saisir votre mot de passe actuel."
    return
  }

  if (oldPasswordInput.value !== getCurrentPassword()) {
    passwordError.value = "L'ancien mot de passe est incorrect."
    isOldPasswordVerified.value = false
    return
  }

  passwordError.value = ''
  isOldPasswordVerified.value = true
}

const handlePasswordChange = () => {
  passwordError.value = ''
  passwordSuccess.value = ''

  if (!newPasswordInput.value.trim()) {
    passwordError.value = "Veuillez saisir un nouveau mot de passe."
    return
  }

  localStorage.setItem('app_password', newPasswordInput.value.trim())
  passwordSuccess.value = "Mot de passe modifié avec succès !"

  setTimeout(() => {
    showPasswordModal.value = false
  }, 2300)
}

const handleAuthenticated = () => {
  isAuthenticated.value = true
  localStorage.setItem('app_authenticated', 'true')
}

watch(requirePasswordOnLaunch, (newVal) => {
  localStorage.setItem('app_require_password_on_launch', newVal.toString())
  setAskEveryLaunch(newVal) // coffre chiffré : oublie ou mémorise la clé sur cet appareil
})

// Apparence : automatique (selon l'appareil), clair ou sombre — propre à chaque appareil
const optionsApparence = [
  { id: 'auto', label: "Automatique (selon l'appareil)" },
  { id: 'light', label: 'Clair' },
  { id: 'dark', label: 'Sombre' }
]
const apparence = ref(getTheme())
watch(apparence, (choix) => setTheme(choix))

// Numéro de version (défini dans package.json, injecté à la compilation par vite.config.js)
const versionApp = __APP_VERSION__

// Vide le cache de l'application (service worker + caches) puis recharge la dernière version.
// Les données (IndexedDB, localStorage) ne sont pas touchées.
const forcerMiseAJour = async () => {
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations()
      for (const registration of registrations) {
        await registration.unregister()
      }
    }
    if ('caches' in window) {
      const cacheNames = await caches.keys()
      await Promise.all(cacheNames.map(name => caches.delete(name)))
    }
  } catch (e) {
    console.error('Erreur lors de la mise à jour forcée :', e)
  }
  window.location.reload()
}

// ==========================================
// 2. ÉTAT GLOBAL DE L'INTERFACE ET NAVIGATION
// ==========================================
const currentTab = ref('accueil')
const afficherPreferences = ref(false)
const sidebarReduite = ref(false)
const appKey = ref(0)
const fileInputRef = ref(null)

// Icônes identiques à celles des cartes de la page d'accueil ; fonds et cerclages dans IconeRubrique.vue
const sections = [
  { id: 'accueil', nom: 'Accueil', icone: '🏠', description: "Vue d'ensemble et accès rapide" },
  { id: 'patients', nom: 'Patients', icone: '👥', description: 'Gestion du répertoire patientèle' },
  { id: 'recapPatients', nom: 'Récap Patients', icone: '📊', description: 'Synthèse et statistiques par patient' },
  { id: 'seances', nom: 'Séances', icone: '📅', description: 'Journal des rendez-vous et règlements' },
  { id: 'factures', nom: 'Factures', icone: '📄', description: 'Moteur de facturation' },
  { id: 'urssaf', nom: 'URSSAF', icone: '📈', description: 'Calcul des cotisations par trimestre' }
]

const sectionActuelle = computed(() => {
  return sections.find(s => s.id === currentTab.value)
})

const changerTab = (id) => {
  currentTab.value = id
}

// ==========================================
// 3. GESTION DES DONNÉES DU PROJET ACTIF (DEXIE)
// ==========================================
const patients = ref([])
const seances = ref([])

// Recharge les patients et séances du projet actif depuis IndexedDB
const chargerDonneesProjetActif = async () => {
  if (!activeProjectId.value) {
    patients.value = []
    seances.value = []
    return
  }

  try {
    const targetIdStr = String(activeProjectId.value)

    if (db.patients) {
      const allPatients = await db.patients.toArray()
      patients.value = allPatients.filter(p => p && String(p.projectId) === targetIdStr)
    } else {
      patients.value = []
    }

    if (db.seances) {
      const allSeances = await db.seances.toArray()
      seances.value = allSeances.filter(s => s && String(s.projectId) === targetIdStr)
    } else {
      seances.value = []
    }
  } catch (err) {
    console.error("Erreur lors de la lecture IndexedDB :", err)
    patients.value = []
    seances.value = []
  }
}

// ==========================================
// 4. GESTION DES PROJETS ET ÉTAT DU STOCKAGE
// ==========================================
const projects = ref([])
const activeProjectId = ref(null)
const showProjectModal = ref(false)
const showProjectListDropdown = ref(false)
const showSavesModal = ref(false)

const currentProjectSaves = ref([])
const selectedSaveIds = ref([])

const isSavingBriefly = ref(false)
const savedFeedbackName = ref('')
let saveTimeout = null

const getActiveProjectId = () => {
  return activeProjectId.value
}

const anneeDuJour = new Date().getFullYear()

const projetActif = computed(() => projects.value.find(p => p.id === activeProjectId.value) || null)
const currentProjectName = computed(() => projetActif.value?.nom || 'Nom du projet')

// Année du projet actif : toutes les pages (Accueil, Récap, Séances, URSSAF) s'appuient sur elle
const anneeActive = computed(() => projetActif.value?.annee || anneeDuJour)
const estRef = (id) => estReference(projects.value, projects.value.find(p => p.id === id))
const actifEstRef = computed(() => estReference(projects.value, projetActif.value))
// Alerte (barre latérale grise, message sur l'accueil) : le projet chargé n'est pas une référence
const horsReference = computed(() => !!projetActif.value && !actifEstRef.value)

const refPrecedente = computed(() => referenceDe(projects.value, anneeActive.value - 1))
const refSuivante = computed(() => referenceDe(projects.value, anneeActive.value + 1))
// Fonction (et non computed) : la date est relue à chaque ouverture de la fenêtre
const anneeSuivanteUrgente = () => apresMiDecembre(anneeActive.value)

// Références par année, l'année en cours toujours en tête de liste (même sans référence)
const listeReferences = computed(() => {
  const liste = references(projects.value).map(p => ({ annee: p.annee, projet: p }))
  if (!liste.some(r => r.annee === anneeDuJour)) liste.push({ annee: anneeDuJour, projet: null })
  return liste.sort((a, b) => b.annee - a.annee)
})

const triParAnnee = (a, b) =>
  (b.annee || 0) - (a.annee || 0) || (estRef(b.id) ? 1 : 0) - (estRef(a.id) ? 1 : 0) || a.id - b.id
const projetsVisibles = computed(() => projects.value.filter(p => !p.archive).sort(triParAnnee))
const projetsArchives = computed(() => projects.value.filter(p => p.archive).sort(triParAnnee))
const showArchives = ref(false)
const groupesProjets = computed(() => [
  { id: 'visibles', titre: '📋 Liste des projets', liste: projetsVisibles.value, ouvert: showProjectListDropdown.value },
  { id: 'archives', titre: `🗄️ Projets archivés (${projetsArchives.value.length})`, liste: projetsArchives.value, ouvert: showArchives.value }
])
const basculerGroupe = (id) => {
  if (id === 'visibles') showProjectListDropdown.value = !showProjectListDropdown.value
  else showArchives.value = !showArchives.value
}

// Donne une année aux projets qui n'en ont pas encore
const completerAnnees = async () => {
  if (!projects.value.some(p => !p.annee)) return
  const toutes = await db.seances.toArray()
  for (const p of projects.value) {
    if (p.annee) continue
    p.annee = anneeDeduite(p.nom, toutes.filter(s => String(s.projectId) === String(p.id)))
    p.anneeAuto = true
  }
}

// ---------- Rappels d'export JSON (date du dernier export, propre à l'appareil) ----------
const cleExport = (id) => `appli_export_${id}`
const versionExports = ref(0) // l'écriture dans localStorage n'est pas observée par Vue
const rappelExport = computed(() => {
  versionExports.value
  if (!actifEstRef.value || !seances.value.length) return null
  return exportAFaire(anneeActive.value, Number(localStorage.getItem(cleExport(activeProjectId.value))) || 0)
})
const rappelAnnee = computed(() => rappelAnneeSuivante(projects.value, projetActif.value))

const projetsFormatted = computed(() => {
  return projects.value.map(p => ({
    id: p.id,
    nom: p.nom || 'Nom du projet'
  }))
})

// ---------- Année et référence ----------
const modifierAnnee = () => {
  const proj = projetActif.value
  if (!proj) return
  const saisie = prompt("Année de ce projet (les pages et les totaux ne portent que sur elle) :", String(proj.annee || anneeDuJour))
  if (saisie === null) return
  const annee = Number(saisie.trim())
  if (!/^20\d{2}$/.test(saisie.trim())) return alert("Indiquez une année sur 4 chiffres, par exemple 2026.")
  if (annee !== proj.annee) {
    if (actifEstRef.value) {
      const retour = proj.nomOrigine ? ` et reprend son nom « ${proj.nomOrigine} »` : ''
      if (!confirm(`« ${proj.nom} » est la référence ${proj.annee}. En changeant son année, il perd ce statut${retour}. Continuer ?`)) return
      retirerReference(projects.value, proj.annee)
    }
    delete proj.refDepuis
  }
  proj.annee = annee
  delete proj.anneeAuto
}

const definirCommeReference = () => {
  const proj = projetActif.value
  if (!proj) return
  const actuelle = referenceDe(projects.value, proj.annee)
  const impose = nomDeReference(proj.annee)
  const lignes = [`Définir « ${proj.nom} » comme référence ${proj.annee} ?`]
  if (proj.nom !== impose) {
    lignes.push(`Il sera renommé « ${impose} ». Son nom d'origine est gardé en mémoire et lui sera rendu s'il n'est plus la référence.`)
  }
  if (actuelle) {
    lignes.push(actuelle.nomOrigine
      ? `La référence actuelle perdra ce statut et reprendra son nom « ${actuelle.nomOrigine} ».`
      : `La référence actuelle « ${actuelle.nom} » perdra ce statut.`)
  }
  if (confirm(lignes.join('\n\n'))) definirReference(projects.value, proj.id)
}

const retirerStatutReference = () => {
  const proj = projetActif.value
  if (!proj) return
  const retour = proj.nomOrigine ? ` Il reprendra son nom « ${proj.nomOrigine} ».` : ''
  if (confirm(`Retirer à « ${proj.nom} » son statut de référence ${proj.annee} ? L'année ${proj.annee} n'aura plus de référence.${retour}`)) {
    retirerReference(projects.value, proj.annee)
  }
}

const basculerArchive = (id) => {
  const proj = projects.value.find(p => p.id === id)
  if (!proj) return
  if (proj.archive) {
    delete proj.archive
    delete proj.archiveLe
  } else {
    proj.archive = true
    proj.archiveLe = Date.now()
  }
}

// Infobulle d'une référence qui a été renommée « ANNEE AAAA »
const bulleOrigine = (proj) => (proj.nomOrigine ? `projet d'origine : ${proj.nomOrigine}` : '')

// ---------- Année suivante et actualisation des soldes ----------
const dialogueAnnee = ref(null) // { sourceId, nomSource, annee, fiches, exporte }
const dialogueSoldes = ref(null) // { sourceId, cibleId, nomSource, annee, ecarts }
const reportEnCours = ref(false)

const ouvrirAnneeSuivante = async () => {
  const source = projetActif.value
  if (!source || !actifEstRef.value || refSuivante.value) return
  const fiches = await preparerAnneeSuivante(db, source.id)
  showProjectModal.value = false
  dialogueAnnee.value = { sourceId: source.id, nomSource: source.nom, annee: source.annee, fiches, exporte: false }
}

const exporterAvantAnneeSuivante = async () => {
  if (await exporterProjetJSON(dialogueAnnee.value.sourceId)) dialogueAnnee.value.exporte = true
}

const validerAnneeSuivante = async () => {
  if (reportEnCours.value) return
  reportEnCours.value = true
  try {
    const { sourceId, annee } = dialogueAnnee.value
    const nouvelId = Date.now()
    await creerAnneeSuivante(db, { sourceId, anneeSource: annee, nouvelId })
    projects.value.push({ id: nouvelId, nom: nomDeReference(annee + 1), annee: annee + 1 })
    definirReference(projects.value, nouvelId)
    dialogueAnnee.value = null
    selectProject(nouvelId)
  } catch (err) {
    console.error("Création de l'année suivante :", err)
    alert("La création de l'année suivante a échoué. Rien n'a été modifié dans l'année source.")
  } finally {
    reportEnCours.value = false
  }
}

const ouvrirActualisation = async () => {
  const source = refPrecedente.value
  const cible = projetActif.value
  if (!source || !cible) return
  const ecarts = await preparerActualisation(db, source.id, cible.id)
  showProjectModal.value = false
  dialogueSoldes.value = { sourceId: source.id, cibleId: cible.id, nomSource: source.nom, annee: source.annee, ecarts }
}

const validerActualisation = async (choix) => {
  if (reportEnCours.value) return
  reportEnCours.value = true
  try {
    const { cibleId, annee } = dialogueSoldes.value
    await appliquerActualisation(db, choix, { cibleId, anneeSource: annee })
    dialogueSoldes.value = null
    appKey.value++
  } catch (err) {
    console.error('Actualisation des soldes :', err)
    alert("L'actualisation des soldes a échoué : rien n'a été modifié.")
  } finally {
    reportEnCours.value = false
  }
}

const lastSaveText = computed(() => {
  if (currentProjectSaves.value.length === 0) {
    return 'Aucune sauvegarde effectuée pour ce projet'
  }
  const latest = currentProjectSaves.value[0]
  if (latest.dateStr) {
    return `Dernière sauvegarde effectuée le ${latest.dateStr}`
  }
  const d = new Date(latest.id)
  const pad = (n) => n.toString().padStart(2, '0')
  const formatted = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} à ${pad(d.getHours())}h${pad(d.getMinutes())}`
  return `Dernière sauvegarde effectuée le ${formatted}`
})

// ==========================================
// 5. MOTEUR D'EXTRACTION INDEXEDDB (DEXIE)
// ==========================================

// Extrait toutes les entités rattachées au projectId depuis la base Dexie
const extraireDonneesProjet = async (targetId) => {
  if (!targetId) return {}
  const targetIdStr = String(targetId)
  const data = {}

  for (const table of db.tables) {
    const allRecords = await table.toArray()
    data[table.name] = allRecords.filter(item => item && String(item.projectId) === targetIdStr)
  }

  return data
}

// ==========================================
// 6. HISTORIQUE DE SAUVEGARDES INTERNES
// ==========================================
const loadProjectSaves = () => {
  if (!activeProjectId.value) return
  const savesStr = localStorage.getItem(`appli_saves_${activeProjectId.value}`)
  if (savesStr) {
    try {
      currentProjectSaves.value = JSON.parse(savesStr).sort((a, b) => b.id - a.id)
    } catch (e) {
      currentProjectSaves.value = []
    }
  } else {
    currentProjectSaves.value = []
  }
  selectedSaveIds.value = []
}

const effectuerSauvegarde = async () => {
  if (!activeProjectId.value) return

  const id = activeProjectId.value
  const projName = currentProjectName.value
  const timestamp = Date.now()

  const now = new Date()
  const pad = (n) => n.toString().padStart(2, '0')
  const dateFormatted = `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()} à ${pad(now.getHours())}h${pad(now.getMinutes())}`
  const saveName = `Copie de ${projName}-${dateFormatted}`

  const dataToSave = await extraireDonneesProjet(id)

  const newSave = {
    id: timestamp,
    name: saveName,
    dateStr: dateFormatted,
    data: dataToSave
  }

  try {
    localStorage.setItem(`appli_saves_${id}`, JSON.stringify([newSave, ...currentProjectSaves.value]))
  } catch (err) {
    console.error('Sauvegarde impossible :', err)
    alert("⚠️ La sauvegarde a échoué : elle n'a PAS été enregistrée.\n\nL'espace réservé aux sauvegardes sur cet appareil est probablement plein. Supprimez d'anciennes sauvegardes (bouton 👁️), ou faites un export JSON.")
    return
  }
  currentProjectSaves.value.unshift(newSave)

  savedFeedbackName.value = saveName
  isSavingBriefly.value = true

  if (saveTimeout) clearTimeout(saveTimeout)
  saveTimeout = setTimeout(() => {
    isSavingBriefly.value = false
    savedFeedbackName.value = ''
  }, 2000)
}

const rechargerSave = async (save) => {
  if (confirm(`Voulez-vous recharger « ${save.name} » ? Toutes les modifications non sauvegardées seront perdues.`)) {
    const targetId = activeProjectId.value

    // Supprimer les entités actuelles du projet dans IndexedDB
    for (const table of db.tables) {
      // Sauvegarde antérieure aux déclarations URSSAF : on garde celles saisies depuis
      if (table.name === 'declarations' && !Array.isArray(save.data?.declarations)) continue
      const all = await table.toArray()
      const idsToDelete = all.filter(item => String(item.projectId) === String(targetId)).map(item => item.id)
      if (idsToDelete.length > 0) {
        await table.bulkDelete(idsToDelete)
      }
    }

    // Ré-insérer depuis la sauvegarde
    await restaurerDonneesEnBase(save.data, targetId)

    appKey.value++
    await chargerDonneesProjetActif()
    showSavesModal.value = false
  }
}

const isAllSavesSelected = computed(() => {
  return currentProjectSaves.value.length > 0 && selectedSaveIds.value.length === currentProjectSaves.value.length
})

const toggleSelectAllSaves = () => {
  if (isAllSavesSelected.value) {
    selectedSaveIds.value = []
  } else {
    selectedSaveIds.value = currentProjectSaves.value.map(s => s.id)
  }
}

const deleteSelectedSaves = () => {
  if (selectedSaveIds.value.length === 0) return
  const count = selectedSaveIds.value.length
  const msg = count === 1
    ? "Voulez-vous vraiment supprimer la sauvegarde sélectionnée ?"
    : `Voulez-vous vraiment supprimer les ${count} sauvegardes sélectionnées ?`

  if (confirm(msg)) {
    currentProjectSaves.value = currentProjectSaves.value.filter(s => !selectedSaveIds.value.includes(s.id))
    localStorage.setItem(`appli_saves_${activeProjectId.value}`, JSON.stringify(currentProjectSaves.value))
    selectedSaveIds.value = []
  }
}

// ==========================================
// 7. LIFECYCLE ET WATCHERS
// ==========================================
onMounted(async () => {
  initSession() // verrouillage chiffré + synchronisation (n'empêche pas le chargement local)

  const requirePassword = localStorage.getItem('app_require_password_on_launch') === 'true'
  const auth = localStorage.getItem('app_authenticated')

  if (requirePassword) {
    isAuthenticated.value = false
    localStorage.removeItem('app_authenticated')
  } else if (auth === 'true') {
    isAuthenticated.value = true
  }

  const savedProjects = localStorage.getItem('appli_projects')
  const savedActiveId = localStorage.getItem('appli_active_project_id')

  if (savedProjects) {
    try {
      const parsed = JSON.parse(savedProjects)
      projects.value = parsed.map(normaliserProjet)
    } catch (e) {
      projects.value = [{ id: Date.now(), nom: 'Nom du projet' }]
    }
  } else {
    projects.value = [{ id: Date.now(), nom: 'Nom du projet' }]
  }

  if (savedActiveId && projects.value.some(p => p.id === Number(savedActiveId))) {
    activeProjectId.value = Number(savedActiveId)
  } else if (projects.value.length > 0) {
    activeProjectId.value = projects.value[0].id
  }

  loadProjectSaves()
  await completerAnnees()
  harmoniserNoms(projects.value)
  await chargerDonneesProjetActif()
})

watch(projects, (newVal) => {
  localStorage.setItem('appli_projects', JSON.stringify(newVal))
  notifyChange()
}, { deep: true })

// Des données venant d'un autre appareil viennent d'être appliquées : on recharge l'affichage
watch(() => session.remoteVersion, async () => {
  try {
    const parsed = JSON.parse(localStorage.getItem('appli_projects') || '[]')
    projects.value = parsed.map(normaliserProjet)
  } catch (e) { /* on garde la liste en mémoire */ }
  if (projects.value.length === 0) projects.value = [{ id: Date.now(), nom: 'Nom du projet' }]
  if (!projects.value.some(p => p.id === activeProjectId.value)) activeProjectId.value = projects.value[0].id
  await completerAnnees()
  harmoniserNoms(projects.value)
  appKey.value++
  await chargerDonneesProjetActif()
})

watch(activeProjectId, async (newVal) => {
  if (newVal) {
    localStorage.setItem('appli_active_project_id', newVal.toString())
    loadProjectSaves()
    appKey.value++
    await chargerDonneesProjetActif()
  }
})

// Recharger les données dès que l'utilisateur revient sur l'accueil
watch(currentTab, async (newTab) => {
  if (newTab === 'accueil') {
    await chargerDonneesProjetActif()
  }
})

// Recharger les données si la clé de l'application est réinitialisée
watch(appKey, async () => {
  await chargerDonneesProjetActif()
})

// ==========================================
// 8. ACTIONS SUR LES PROJETS ET DUPLICATION
// ==========================================
const openProjectModal = () => {
  showProjectListDropdown.value = false
  showProjectModal.value = true
}

const openSavesModal = () => {
  loadProjectSaves()
  showSavesModal.value = true
  showProjectModal.value = false
}

const selectProject = (id) => {
  activeProjectId.value = Number(id)
  showProjectModal.value = false
}

const createProject = () => {
  const name = prompt("Nom du nouveau projet :", "Nouveau projet")
  if (name && name.trim()) {
    const newId = Date.now()
    const annee = anneeDeduite(name)
    projects.value.push({ id: newId, nom: name.trim(), annee })
    selectProject(newId)
  }
}

const renameSpecificProject = (id) => {
  const proj = projects.value.find(p => p.id === Number(id))
  if (!proj) return
  if (estRef(proj.id)) {
    alert(`La référence ${proj.annee} se nomme obligatoirement « ${nomDeReference(proj.annee)} ».`)
    return
  }
  const currentName = proj.nom || "Nom du projet"
  const newName = prompt("Modifier le nom du projet :", currentName)
  if (newName && newName.trim()) {
    proj.nom = newName.trim()
  }
}

const removeSpecificProject = async (id) => {
  const targetId = Number(id)
  if (projects.value.length <= 1) {
    alert("Vous devez conserver au moins un projet.")
    return
  }
  if (estRef(targetId)) {
    const proj = projects.value.find(p => p.id === targetId)
    alert(`« ${proj.nom} » est la référence ${proj.annee} : il ne peut pas être supprimé.\n\nDésignez d'abord un autre projet comme référence, ou ouvrez-le et retirez-lui ce statut.`)
    return
  }

  if (confirm("Attention cette action est irréversible, toutes les données du projet seront supprimées.")) {
    projects.value = projects.value.filter(p => p.id !== targetId)
    localStorage.removeItem(`appli_saves_${targetId}`)
    localStorage.removeItem(cleExport(targetId))

    // Suppression dans IndexedDB
    for (const table of db.tables) {
      const all = await table.toArray()
      const idsToDelete = all.filter(item => String(item.projectId) === String(targetId)).map(item => item.id)
      if (idsToDelete.length > 0) {
        await table.bulkDelete(idsToDelete)
      }
    }

    if (activeProjectId.value === targetId && projects.value.length > 0) {
      selectProject(projects.value[0].id)
    } else {
      await chargerDonneesProjetActif()
    }
  }
}

// ==========================================
// 9. RESTAURATION ET MAPPING D'IDENTIFIANTS
// ==========================================
const restaurerDonneesEnBase = async (dataMap, targetProjectId) => {
  const patientIdMap = {}

  // 1. Ré-insérer les patients et faire la correspondance des anciens ID -> nouveaux ID
  if (Array.isArray(dataMap.patients)) {
    for (const p of dataMap.patients) {
      const oldId = p.id
      const { id, uuid, updatedAt, ...patientData } = p // nouvel identifiant de synchro
      patientData.projectId = targetProjectId
      // mais on garde de quoi reconnaître le même patient d'une année à l'autre
      if (cleLignee(p)) patientData.lignee = cleLignee(p)
      const newPatientId = await db.patients.add(patientData)
      if (oldId) {
        patientIdMap[oldId] = newPatientId
      }
    }
  }

  // 2. Ré-insérer les séances avec l'ID patient ré-attribué
  if (Array.isArray(dataMap.seances)) {
    for (const s of dataMap.seances) {
      const { id, uuid, updatedAt, ...seanceData } = s
      seanceData.projectId = targetProjectId
      if (seanceData.patientId && patientIdMap[seanceData.patientId]) {
        seanceData.patientId = patientIdMap[seanceData.patientId]
      }
      await db.seances.add(seanceData)
    }
  }

  // 3. Ré-insérer les factures (si existantes)
  if (db.factures && Array.isArray(dataMap.factures)) {
    for (const f of dataMap.factures) {
      const { id, uuid, updatedAt, ...factureData } = f
      factureData.projectId = targetProjectId
      if (factureData.patientId && patientIdMap[factureData.patientId]) {
        factureData.patientId = patientIdMap[factureData.patientId]
      }
      await db.factures.add(factureData)
    }
  }

  // 4. Ré-insérer les déclarations URSSAF et les taux (si existants)
  if (Array.isArray(dataMap.declarations)) {
    for (const d of dataMap.declarations) {
      const { id, uuid, updatedAt, ...declarationData } = d
      declarationData.projectId = targetProjectId
      await db.declarations.add(declarationData)
    }
  }
}

// ==========================================
// HELPER : GESTION DU RENOMMAGE
// ==========================================
const demanderOptionRenommage = (nomParDefaut, actionLibelle) => {
  const nomSaisi = prompt(`Nom du projet à ${actionLibelle} :`, nomParDefaut)

  if (nomSaisi === null) return null
  return nomSaisi.trim() || nomParDefaut
}

// ==========================================
// DUPLICATION DU PROJET
// ==========================================
const duplicateProject = async (id) => {
  const targetId = Number(id || activeProjectId.value)
  if (!targetId) return alert("Aucun projet sélectionné à dupliquer.")

  const projOriginal = projects.value.find(p => p.id === targetId)
  if (!projOriginal) return alert("Projet introuvable.")

  const nomPropose = `Copie de ${projOriginal.nom || 'Projet'}`

  const nomFinal = demanderOptionRenommage(nomPropose, "dupliqué")
  if (nomFinal === null) return

  const newId = Date.now()
  const dataMap = await extraireDonneesProjet(targetId)
  await restaurerDonneesEnBase(dataMap, newId)

  projects.value.push({ id: newId, nom: nomFinal, annee: projOriginal.annee }) // jamais référence
  selectProject(newId)
}

const dupliquerProjet = duplicateProject

// ==========================================
// 10. EXPORTATION ET IMPORTATION SUR MESURE
// ==========================================

// États de la modale d'importation
const showImportModal = ref(false)
const importData = ref(null) // Contenu complet extrait du fichier
const importProjectName = ref('Projet Importé')
const importAnnee = ref(null)
const importOption = ref('full') // 'full' ou 'patients'
const selectedPatientIds = ref([])

// Extrait la liste des patients disponibles dans le fichier chargé
const patientsImportables = computed(() => {
  if (!importData.value) return []
  return importData.value.patients || []
})

// Gestion du "Tout sélectionner / Tout décocher" pour les patients
const isAllPatientsSelected = computed({
  get: () => patientsImportables.value.length > 0 && selectedPatientIds.value.length === patientsImportables.value.length,
  set: (val) => {
    if (val) {
      selectedPatientIds.value = patientsImportables.value.map(p => p.id)
    } else {
      selectedPatientIds.value = []
    }
  }
})

const escapeCsvValue = (val) => {
  if (val === null || val === undefined) return '""'
  const str = String(val)
  if (str.includes(';') || str.includes('\n') || str.includes('\r') || str.includes('"')) {
    return `"${str.replace(/"/g, '""')}"`
  }
  return str
}

const parseCSVLine = (line) => {
  const values = []
  let currentVal = ''
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const char = line[i]
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        currentVal += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (char === ';' && !inQuotes) {
      values.push(currentVal)
      currentVal = ''
    } else {
      currentVal += char
    }
  }
  values.push(currentVal)
  return values
}

const sauvegarderFichier = async (blob, nomParDefaut, typesFichier) => {
  if ('showSaveFilePicker' in window) {
    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: nomParDefaut,
        types: typesFichier
      })
      const writable = await handle.createWritable()
      await writable.write(blob)
      await writable.close()
      return true
    } catch (err) {
      if (err.name === 'AbortError') return false
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = nomParDefaut
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
  return true
}

// Retourne true si le fichier a été produit
const exporterProjetJSON = async (id = activeProjectId.value) => {
  if (!id) return alert("Aucun projet actif sélectionné.")

  const proj = projects.value.find(p => p.id === Number(id))
  const projNameOriginal = proj?.nom || 'Projet'

  const projNameExport = demanderOptionRenommage(projNameOriginal, "exporté")
  if (projNameExport === null) return false

  const data = await extraireDonneesProjet(id)

  const exportPayload = {
    version: 1,
    id: id,
    nom: projNameExport,
    annee: proj?.annee,
    exportedAt: new Date().toISOString(),
    data: data
  }

  const jsonStr = JSON.stringify(exportPayload, null, 2)
  const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' })

  const nomFichier = `${projNameExport.replace(/[/\\?%*:|"<>]/g, '_')}_export.json`

  const fait = await sauvegarderFichier(blob, nomFichier, [{
    description: 'Fichier JSON',
    accept: { 'application/json': ['.json'] }
  }])
  if (fait) {
    try { localStorage.setItem(cleExport(id), String(Date.now())) } catch { /* le rappel restera affiché */ }
    versionExports.value++
  }
  return fait
}

const exporterProjetCSV = async () => {
  const id = activeProjectId.value
  if (!id) return alert("Aucun projet actif sélectionné.")

  const proj = projects.value.find(p => p.id === Number(id))
  const projNameOriginal = proj?.nom || 'Projet'

  const projNameExport = demanderOptionRenommage(projNameOriginal, "exporté")
  if (projNameExport === null) return

  const data = await extraireDonneesProjet(id)

  const csvLines = []
  csvLines.push(`__PROJECT_ID__;${id}`)
  csvLines.push(`__PROJECT_NAME__;${escapeCsvValue(projNameExport)}`)
  if (proj?.annee) csvLines.push(`__PROJECT_YEAR__;${proj.annee}`)

  for (const tableName of Object.keys(data)) {
    csvLines.push(`---TABLE:${tableName}---`)
    const rows = data[tableName]
    if (rows && rows.length > 0) {
      // toutes les colonnes présentes : certaines fiches seulement ont un solde reporté
      const keys = [...new Set(rows.flatMap(row => Object.keys(row)))]
      csvLines.push(keys.join(';'))
      rows.forEach(row => {
        csvLines.push(keys.map(k => escapeCsvValue(row[k])).join(';'))
      })
    }
  }

  const csvContent = csvLines.join('\n')
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' })

  const nomFichier = `${projNameExport.replace(/[/\\?%*:|"<>]/g, '_')}_export.csv`

  await sauvegarderFichier(blob, nomFichier, [{
    description: 'Fichier CSV (Excel)',
    accept: { 'text/csv': ['.csv'] }
  }])
}

const declencherImport = () => {
  const inputEl = fileInputRef.value || document.getElementById('projectFileInput')
  if (inputEl) {
    inputEl.value = ''
    inputEl.click()
  } else {
    alert("Erreur : Champ de sélection de fichier introuvable.")
  }
}

const importerFichierProjet = (event) => {
  const file = event.target.files?.[0]
  if (!file) return

  const reader = new FileReader()
  reader.onload = async (e) => {
    const content = e.target.result
    try {
      if (file.name.endsWith('.json')) {
        await préchaufferImportJSON(content)
      } else if (file.name.endsWith('.csv')) {
        await préchaufferImportCSV(content)
      } else {
        alert("Format non supporté. Veuillez choisir un fichier .csv ou .json")
      }
    } catch (err) {
      console.error("Erreur d'importation :", err)
      alert("Erreur lors de la lecture du fichier. Format invalide ou corrompu.")
    } finally {
      event.target.value = ''
    }
  }
  reader.readAsText(file, 'UTF-8')
}

// Prépare les données JSON et ouvre la modale
const préchaufferImportJSON = async (jsonStr) => {
  const payload = JSON.parse(jsonStr)
  const dataMap = payload.data || payload

  if (!dataMap || typeof dataMap !== 'object') {
    alert("Fichier JSON invalide : structure incomplète.")
    return
  }

  importProjectName.value = payload.nom || 'Projet Importé'
  importAnnee.value = Number(payload.annee) || null
  importData.value = dataMap
  importOption.value = 'full'

  const patientsList = dataMap.patients || []
  selectedPatientIds.value = patientsList.map(p => p.id)

  showImportModal.value = true
}

// Prépare les données CSV et ouvre la modale
const préchaufferImportCSV = async (csvStr) => {
  const cleanCsv = csvStr.replace(/^\uFEFF/, '')
  const lines = cleanCsv.split(/\r?\n/)

  let importedName = "Projet Importé"
  let importedYear = null
  const data = {}
  let currentTable = null
  let tableHeaders = []

  for (let line of lines) {
    line = line.trim()
    if (!line) continue

    if (line.startsWith('__PROJECT_NAME__;')) {
      importedName = line.split(';')[1]?.replace(/^"|"$/g, '') || "Projet Importé"
      continue
    }

    if (line.startsWith('__PROJECT_YEAR__;')) {
      importedYear = Number(line.split(';')[1]) || null
      continue
    }

    if (line.startsWith('---TABLE:')) {
      currentTable = line.replace('---TABLE:', '').replace('---', '').trim()
      data[currentTable] = []
      tableHeaders = []
      continue
    }

    if (currentTable) {
      const parts = parseCSVLine(line)
      if (tableHeaders.length === 0) {
        tableHeaders = parts
      } else {
        const row = {}
        tableHeaders.forEach((h, idx) => {
          let val = parts[idx] ?? ''
          if (val !== '' && !isNaN(val)) val = Number(val)
          if (val === '' && ['lignee', 'soldeReporte', 'reportDe'].includes(h)) return
          row[h] = val
        })
        data[currentTable].push(row)
      }
    }
  }

  importProjectName.value = importedName
  importAnnee.value = importedYear
  importData.value = data
  importOption.value = 'full'

  const patientsList = data.patients || []
  selectedPatientIds.value = patientsList.map(p => p.id)

  showImportModal.value = true
}

// Valide le choix d'import depuis la modale
const validerImportation = async () => {
  if (!importData.value) return

  if (importOption.value === 'full') {
    await restaurerProjetImporte(importProjectName.value, importData.value)
  } else {
    if (!activeProjectId.value) {
      return alert("Aucun projet actif sélectionné pour recevoir les fiches.")
    }

    if (selectedPatientIds.value.length === 0) {
      return alert("Veuillez sélectionner au moins une fiche patient à importer.")
    }

    const patientsFiltrés = patientsImportables.value.filter(p =>
      selectedPatientIds.value.includes(p.id)
    )

    await ajouterPatientsAuProjet(activeProjectId.value, patientsFiltrés)
    alert(`${patientsFiltrés.length} fiche(s) patient(s) importée(s) avec succès dans le projet actuel !`)
    appKey.value++
  }

  await chargerDonneesProjetActif()
  fermerModalImport()
}

// Ajoute uniquement une liste de patients dans le projet cible
const ajouterPatientsAuProjet = async (targetProjectId, patientsList) => {
  for (const p of patientsList) {
    // fiches seules, sans leurs séances : un solde reporté n'aurait pas de sens ici
    const { id, uuid, updatedAt, soldeReporte, reportDe, ...patientData } = p
    patientData.projectId = targetProjectId
    if (cleLignee(p)) patientData.lignee = cleLignee(p)
    await db.patients.add(patientData)
  }
}

// Restaure un projet entier comme nouveau projet
const restaurerProjetImporte = async (nomProjet, dataMap) => {
  const newId = Date.now()
  const nomFinal = `${nomProjet} (Importé)`

  await restaurerDonneesEnBase(dataMap, newId)

  const annee = importAnnee.value || anneeDeduite(nomProjet, dataMap.seances || [])
  projects.value.push({ id: newId, nom: nomFinal, annee }) // jamais référence
  selectProject(newId)

  alert(`Le projet « ${nomFinal} » a été importé avec succès avec toutes ses données !`)
}

const fermerModalImport = () => {
  showImportModal.value = false
  importData.value = null
  selectedPatientIds.value = []
}

// ==========================================
// 11. GESTION DU SWIPE SUR MOBILE
// ==========================================
let touchStartX = 0
let touchStartY = 0
let touchEndX = 0
let touchEndY = 0

const handleTouchStart = (e) => {
  touchStartX = e.changedTouches[0].screenX
  touchStartY = e.changedTouches[0].screenY
}

const handleTouchEnd = (e) => {
  touchEndX = e.changedTouches[0].screenX
  touchEndY = e.changedTouches[0].screenY
  gererSwipe()
}

const gererSwipe = () => {
  const seuilX = 50
  const toleranceY = 80
  const deltaX = touchEndX - touchStartX
  const deltaY = Math.abs(touchEndY - touchStartY)

  if (deltaY < toleranceY) {
    if (deltaX < -seuilX) sidebarReduite.value = true
    else if (deltaX > seuilX) sidebarReduite.value = false
  }
}
</script>

<template>
  <!-- Coffre chiffré présent : verrouillage par phrase secrète. Sinon : ancien mot de passe. -->
  <SecureLock v-if="session.vaultLocal && session.ready && !session.unlocked" />
  <div v-else-if="session.vaultLocal && !session.ready"></div>
  <LockScreen v-else-if="!session.vaultLocal && !isAuthenticated" @authenticated="handleAuthenticated" />

  <div v-else class="app-container" :class="{ 'sidebar-collapsed': sidebarReduite, 'hors-reference': horsReference }">
    <!-- Navigation latérale -->
    <aside 
      class="sidebar"
      @touchstart="handleTouchStart"
      @touchend="handleTouchEnd"
    >
      <div class="sidebar-header">
        <div v-if="!sidebarReduite" class="sidebar-title-container" @click="openProjectModal" title="Gérer le projet actif">
          <h2 class="sidebar-title"><NomProjet :nom="currentProjectName" :reference="actifEstRef" /></h2>
        </div>

        <div class="sidebar-actions">
          <button 
            @click="afficherPreferences = true" 
            class="btn-icon" 
            title="Préférences"
            style="width: 32px; height: 32px; display: flex; align-items: center; justify-content: center; font-size: 2rem; line-height: 1; padding: 0;"
          >
            <span style="display: inline-block; transform: translateY(-2px);">⚙</span>
          </button>
        </div>
      </div>

      <nav class="sidebar-nav">
        <button 
          v-for="section in sections" 
          :key="section.id" 
          :class="['nav-btn', { active: currentTab === section.id }]"
          @click="changerTab(section.id)"
          :title="section.nom"
        >
          <span class="nav-icon" aria-hidden="true">
            <IconeRubrique :id="section.id" :emoji="section.icone" />
          </span>
          <div v-if="!sidebarReduite" class="nav-btn-text">
            <span class="nav-label">{{ section.nom }}</span>
            <span class="nav-desc">{{ section.description }}</span>
          </div>
        </button>
      </nav>

      <div class="sidebar-empty-space" @click="sidebarReduite = !sidebarReduite" title="Réduire/Agrandir le menu">
        <span class="nom-appli"><span>AppliConsultPro.{{ versionApp }}</span></span>
      </div>
    </aside>

    <!-- Zone de travail principale -->
    <main class="main-content">
      <header class="top-bar">
        <div class="top-bar-left" :class="{ 'avec-icone': currentTab !== 'accueil' }">
          <h1 
            :style="{ 
              color: currentTab === 'accueil' ? 'var(--c-brand)' : 'var(--c-text-strong)',
              cursor: currentTab === 'accueil' ? 'pointer' : 'default'
            }"
            @click="currentTab === 'accueil' ? openProjectModal() : null"
            :title="currentTab === 'accueil' ? 'Gérer le projet actif' : ''"
          >
            <span class="titre-texte">
              <span v-if="currentTab !== 'accueil' && sectionActuelle" class="titre-icone" aria-hidden="true">
                <IconeRubrique :id="sectionActuelle.id" :emoji="sectionActuelle.icone" />
              </span>
              <NomProjet v-if="currentTab === 'accueil'" :nom="currentProjectName" :reference="actifEstRef" />
              <template v-else>{{ sectionActuelle?.nom }}</template>
            </span>
          </h1>
          <div v-if="currentTab === 'accueil' && horsReference" class="alerte-reference">
            <span class="clignote"><span aria-hidden="true">⚠️</span> Attention ce projet ne fait pas référence</span>
            <button type="button" class="btn-definir-ref" @click="openProjectModal">Définir référence</button>
          </div>
          <p v-if="currentTab !== 'accueil'" class="top-bar-sub">{{ sectionActuelle?.description }}</p>
        </div>
        <div v-if="currentTab !== 'accueil'" class="projet-actif" :title="horsReference ? 'Attention ce projet ne fait pas référence' : 'Projet actif'">
          <span v-if="horsReference" role="img" aria-label="Attention : ce projet ne fait pas référence">⚠️</span>
          <NomProjet :nom="currentProjectName" :reference="actifEstRef" />
        </div>
      </header>

      <section class="content-body">
       <div class="content-inner" :class="{ 'pleine-hauteur': ['patients', 'recapPatients', 'seances'].includes(currentTab) }">
        <AccueilView 
          v-if="currentTab === 'accueil'" 
          :project-id="activeProjectId" 
          :projets="projetsFormatted"
          :date-derniere-sauvegarde="lastSaveText"
          :patients="patients" 
          :seances="seances"
          :annee="anneeActive"
          :rappel-annee="rappelAnnee"
          :rappel-export="rappelExport"
          :key="'accueil-' + activeProjectId + '-' + anneeActive + '-' + appKey"
          @naviguer="changerTab" 
          @gerer-projets="openProjectModal"
          @exporter="exporterProjetJSON()"
        />
        <PatientsView v-if="currentTab === 'patients'" :project-id="activeProjectId" :key="'patients-' + activeProjectId + '-' + appKey" />
        <RecapPatientsView v-if="currentTab === 'recapPatients'" :project-id="activeProjectId" :annee="anneeActive" :key="'recap-' + activeProjectId + '-' + anneeActive + '-' + appKey" />
        <SeancesView v-if="currentTab === 'seances'" :project-id="activeProjectId" :annee="anneeActive" :key="'seances-' + activeProjectId + '-' + anneeActive + '-' + appKey" />
        <FacturesView v-if="currentTab === 'factures'" :project-id="activeProjectId" :key="'factures-' + activeProjectId + '-' + appKey" />
        <UrssafView v-if="currentTab === 'urssaf'" :project-id="activeProjectId" :annee="anneeActive" :key="'urssaf-' + activeProjectId + '-' + anneeActive + '-' + appKey" />
       </div>
      </section>
    </main>

    <!-- FENÊTRE DE GESTION DU PROJET -->
    <div v-if="showProjectModal" class="modal-backdrop" @mousedown.self="showProjectModal = false">
      <div class="modal-box project-modal">
        <header class="modal-header">
          <h3>📂 Gestion du Projet</h3>
          <button @click="showProjectModal = false" class="btn-close">✕</button>
        </header>

        <div class="current-project-view">
          <div class="project-active-header-box">
            <span class="project-large-name" :title="currentProjectName"><NomProjet :nom="currentProjectName" :reference="actifEstRef" /></span>
            <div class="project-actions-group">
              <button v-if="!actifEstRef" @click="renameSpecificProject(activeProjectId)" class="action-ico" title="Renommer">✏️</button>
            </div>
          </div>

          <div class="ligne-reference">
            <button type="button" class="lien-annee" title="Changer l'année du projet" @click="modifierAnnee">
              Ce projet appartient à {{ anneeActive }}
            </button>
            <span v-if="actifEstRef" class="groupe-statut">
              <strong class="statut-reference">✅ Référence {{ anneeActive }}</strong>
              <span class="separateur-discret" aria-hidden="true">/</span>
              <button type="button" class="lien-discret" @click="retirerStatutReference">Retirer</button>
            </span>
            <button v-else type="button" class="btn-primary btn-ajuste" @click="definirCommeReference">
              Définir comme référence {{ anneeActive }}
            </button>
          </div>

          <div class="project-saves-actions">
            <button 
              v-if="!isSavingBriefly" 
              @click="effectuerSauvegarde" 
              class="btn-secondary-action btn-ajuste"
            >
              💾 Effectuer une sauvegarde
            </button>

            <div v-else class="save-feedback-box" :title="savedFeedbackName">
              ✅ {{ savedFeedbackName }}
            </div>

            <button @click="openSavesModal" class="btn-secondary-action icon-only" title="Voir les sauvegardes">👁️</button>
          </div>
          <p class="note-discrete">
            Une sauvegarde est un point de retour pour ce projet, gardé sur cet appareil. Elle ne remplace pas
            un export JSON (fichier à conserver ailleurs), ni un archivage complet du projet (qui reste d'année en année).
          </p>

          <div class="rangee-references">
            <div class="bloc-references">
              <span class="titre-bloc">Projets de référence</span>
              <div
                v-for="r in listeReferences"
                :key="r.annee"
                :class="['ligne-annee-ref', { 'en-cours': r.annee === anneeDuJour, vide: !r.projet, charge: r.projet?.id === activeProjectId }]"
              >
                <!-- flèche bleue : le projet chargé (la place est réservée pour aligner les années) -->
                <span class="fleche-charge">
                  <span v-if="r.projet?.id === activeProjectId" role="img" aria-label="Projet chargé">▶</span>
                </span>
                <span class="annee-ref">{{ r.annee }}</span>
                <BulleSurvol
                  v-if="r.projet"
                  class="zone-ref"
                  :message="bulleOrigine(r.projet)"
                >
                  <button type="button" class="nom-ref" @click="selectProject(r.projet.id)">
                    <NomProjet :nom="r.projet.nom" :reference="true" />
                  </button>
                </BulleSurvol>
                <span v-else class="nom-ref">aucune référence désignée</span>
                <span v-if="r.annee === anneeDuJour" class="etiquette">année en cours</span>
                <span v-if="r.projet?.archive" class="etiquette">archivé</span>
              </div>
            </div>

            <button
              type="button"
              class="btn-secondary-action btn-annee-suivante"
              :disabled="!actifEstRef || !!refSuivante"
              @click="ouvrirAnneeSuivante"
            >
              <span :class="{ clignote: actifEstRef && !refSuivante && anneeSuivanteUrgente() }">
                Créer l'année suivante ({{ anneeActive + 1 }})
              </span>
            </button>
          </div>
          <p v-if="refSuivante" class="note-discrete">
            {{ anneeActive + 1 }} existe déjà : ouvrez « {{ refSuivante.nom }} » pour actualiser ses soldes.
          </p>
          <p v-else-if="!actifEstRef" class="note-discrete">
            « Créer l'année suivante » est disponible depuis la référence {{ anneeActive }}.
          </p>
          <button v-if="refPrecedente" type="button" class="btn-secondary-action btn-ajuste centre" @click="ouvrirActualisation">
            ↻ Actualiser les soldes depuis {{ anneeActive - 1 }}
          </button>

          <div class="bloc-projets">
            <button type="button" @click="createProject" class="btn-primary btn-ajuste">+ Nouveau Projet</button>

            <div v-for="groupe in groupesProjets" :key="groupe.id" class="groupe-projets">
              <button type="button" class="titre-groupe" :aria-expanded="groupe.ouvert" @click="basculerGroupe(groupe.id)">
                {{ groupe.titre }} {{ groupe.ouvert ? '▲' : '▼' }}
              </button>

              <template v-if="groupe.ouvert">
                <p v-if="!groupe.liste.length" class="note-discrete liste-vide">
                  {{ groupe.id === 'archives' ? 'Aucun projet archivé.' : 'Tous les projets sont archivés.' }}
                </p>
                <ul v-else class="liste-puces">
                  <li
                    v-for="proj in groupe.liste"
                    :key="proj.id"
                    :class="['project-list-item', { active: proj.id === activeProjectId, reference: estRef(proj.id) }]"
                  >
                    <span class="puce" aria-hidden="true">•</span>
                    <BulleSurvol class="zone-item" :message="estRef(proj.id) ? bulleOrigine(proj) : ''">
                      <div class="project-item-name" @click="selectProject(proj.id)">
                        <NomProjet
                          :nom="proj.nom"
                          :reference="estRef(proj.id)"
                          :mention="proj.archive ? mentionArchivee(proj) : 'ref'"
                        />
                        <span class="annee-item">{{ proj.annee }}</span>
                        <span v-if="proj.id === activeProjectId" class="active-tag-small">(Actif)</span>
                      </div>
                    </BulleSurvol>
                    <div class="project-item-actions">
                      <button
                        @click="renameSpecificProject(proj.id)"
                        :class="['action-ico', { protege: estRef(proj.id) }]"
                        :title="estRef(proj.id) ? 'Référence : nom imposé' : 'Renommer'"
                      >✏️</button>
                      <button @click="duplicateProject(proj.id)" class="action-ico" title="Dupliquer">📋</button>
                      <button @click="basculerArchive(proj.id)" class="action-ico" :title="proj.archive ? 'Désarchiver' : 'Archiver'">{{ proj.archive ? '📤' : '🗄️' }}</button>
                      <button
                        v-if="projects.length > 1"
                        @click="removeSpecificProject(proj.id)"
                        :class="['action-ico', 'trash', { protege: estRef(proj.id) }]"
                        :title="estRef(proj.id) ? 'Référence : suppression protégée' : 'Supprimer'"
                      >{{ estRef(proj.id) ? '🔒' : '🗑️' }}</button>
                    </div>
                  </li>
                </ul>
              </template>
            </div>
          </div>

          <!-- === SECTION EXPORT / IMPORT === -->
          <hr style="margin: 20px 0; border: none; border-top: 1px solid var(--c-border);" />

          <div class="export-import-section">
            <label style="font-weight: 600; display: block; margin-bottom: 8px;">
              📦 Export & import (fichiers)
            </label>

            <!-- Input invisible pour sélectionner le fichier -->
            <input 
              id="projectFileInput"
              type="file" 
              ref="fileInputRef" 
              accept=".csv,.json" 
              @change="importerFichierProjet" 
              style="display: none;" 
            />

            <!-- Boutons d'exportation et d'importation -->
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button 
                type="button" 
                @click.prevent="exporterProjetCSV" 
                class="btn-secondary-action" 
                title="Exporter vers Excel / CSV"
              >
                📥 Exporter CSV (Excel)
              </button>

              <button 
                type="button" 
                @click.prevent="exporterProjetJSON()" 
                class="btn-secondary-action" 
                title="Exporter en fichier JSON complet"
              >
                📦 Exporter JSON
              </button>

              <button 
                type="button" 
                @click.prevent="declencherImport" 
                class="btn-primary" 
                title="Importer un fichier .csv ou .json"
              >
                📤 Importer un projet
              </button>
            </div>
          </div>

        </div>
      </div>
    </div>

    <DialogueAnneeSuivante
      v-if="dialogueAnnee"
      :nom-source="dialogueAnnee.nomSource"
      :annee="dialogueAnnee.annee"
      :fiches="dialogueAnnee.fiches"
      :exporte="dialogueAnnee.exporte"
      :en-cours="reportEnCours"
      @exporter="exporterAvantAnneeSuivante"
      @creer="validerAnneeSuivante"
      @fermer="dialogueAnnee = null"
    />
    <DialogueSoldes
      v-if="dialogueSoldes"
      :nom-source="dialogueSoldes.nomSource"
      :annee="dialogueSoldes.annee"
      :ecarts="dialogueSoldes.ecarts"
      :en-cours="reportEnCours"
      @appliquer="validerActualisation"
      @fermer="dialogueSoldes = null"
    />

    <!-- MODALE SUR MESURE : OPTION D'IMPORTATION -->
    <div v-if="showImportModal" class="modal-backdrop" style="z-index: 120;" @mousedown.self="fermerModalImport">
      <div class="modal-box import-modal" style="max-width: 520px; width: 90%;">
        <header class="modal-header">
          <h3>📤 Choix de l'importation</h3>
          <button @click="fermerModalImport" class="btn-close">✕</button>
        </header>

        <div class="modal-body" style="padding: 16px 0;">
          <p style="margin-bottom: 16px; font-size: 14px; color: var(--c-text-3);">
            Fichier détecté : <strong>{{ importProjectName }}</strong>
          </p>

          <div class="import-options-group" style="display: flex; flex-direction: column; gap: 12px;">
            <!-- Option 1 : Projet complet -->
            <label 
              class="import-option-card"
              :style="{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
                padding: '12px',
                border: '1px solid',
                borderColor: importOption === 'full' ? '#2563eb' : 'var(--c-border-strong)',
                borderRadius: '8px',
                backgroundColor: importOption === 'full' ? 'var(--c-tint-blue)' : 'var(--c-surface)',
                cursor: 'pointer'
              }"
            >
              <input type="radio" v-model="importOption" value="full" style="margin-top: 3px;" />
              <div>
                <strong style="display: block; font-size: 14px; color: var(--c-text-strong);">Importer tout le projet</strong>
                <span style="font-size: 12px; color: var(--c-muted);">
                  Crée un nouveau projet indépendant contenant les patients, séances et factures.
                </span>
              </div>
            </label>

            <!-- Option 2 : Fiches patients sectorielles -->
            <label 
              class="import-option-card"
              :style="{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
                padding: '12px',
                border: '1px solid',
                borderColor: importOption === 'patients' ? '#2563eb' : 'var(--c-border-strong)',
                borderRadius: '8px',
                backgroundColor: importOption === 'patients' ? 'var(--c-tint-blue)' : 'var(--c-surface)',
                cursor: 'pointer'
              }"
            >
              <input type="radio" v-model="importOption" value="patients" style="margin-top: 3px;" />
              <div>
                <strong style="display: block; font-size: 14px; color: var(--c-text-strong);">Sélection sur mesure des fiches patients</strong>
                <span style="font-size: 12px; color: var(--c-muted);">
                  Fusionne uniquement les patients sélectionnés dans le projet actif actuel (« {{ currentProjectName }} »).
                </span>
              </div>
            </label>
          </div>

          <!-- LISTE DES PATIENTS AVEC SÉLECTION MULTIPLE (Affichée uniquement si option "patients" active) -->
          <div v-if="importOption === 'patients'" class="patients-selector-box" style="margin-top: 16px; border-top: 1px solid var(--c-border); padding-top: 12px;">
            <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
              <span style="font-weight: 600; font-size: 13px; color: var(--c-text-2);">
                Patients à importer ({{ selectedPatientIds.length }} / {{ patientsImportables.length }})
              </span>
              <label style="font-size: 12px; color: var(--c-link); cursor: pointer; display: flex; align-items: center; gap: 4px;">
                <input type="checkbox" v-model="isAllPatientsSelected" />
                Tout sélectionner / décocher
              </label>
            </div>

            <div 
              v-if="patientsImportables.length > 0" 
              class="patients-scroll-list"
              style="max-height: 180px; overflow-y: auto; border: 1px solid var(--c-border-strong); border-radius: 6px; padding: 6px; background-color: var(--c-page);"
            >
              <div 
                v-for="patient in patientsImportables" 
                :key="patient.id"
                style="display: flex; align-items: center; gap: 8px; padding: 6px 4px; border-bottom: 1px solid var(--c-border-soft);"
              >
                <input 
                  type="checkbox" 
                  :value="patient.id" 
                  v-model="selectedPatientIds" 
                  :id="'p-imp-' + patient.id"
                />
                <label :for="'p-imp-' + patient.id" style="font-size: 13px; cursor: pointer; flex: 1;">
                  {{ patient.nom || '' }} {{ patient.prenom || '' }}
                  <span v-if="patient.telephone" style="color: var(--c-faint); font-size: 11px;">({{ patient.telephone }})</span>
                </label>
              </div>
            </div>

            <p v-else style="font-size: 12px; color: var(--c-danger-2); margin-top: 6px;">
              Aucune fiche patient n'a été trouvée dans le fichier d'importation.
            </p>
          </div>
        </div>

        <footer class="modal-footer" style="margin-top: 16px; display: flex; justify-content: flex-end; gap: 8px;">
          <button @click="fermerModalImport" class="btn-secondary-action">Annuler</button>
          <button @click="validerImportation" class="btn-primary">Valider l'importation</button>
        </footer>
      </div>
    </div>

    <!-- FENÊTRE VISUALISATION ET SUPPRESSION DES SAUVEGARDES -->
    <div v-if="showSavesModal" class="modal-backdrop" @mousedown.self="showSavesModal = false; showProjectModal = true">
      <div class="modal-box saves-modal">
        <header class="modal-header">
          <div class="header-title-with-trash">
            <h3>👁️ Sauvegardes du projet</h3>
            <button 
              @click="deleteSelectedSaves" 
              class="btn-trash-icon" 
              :disabled="selectedSaveIds.length === 0"
              :title="selectedSaveIds.length > 0 ? 'Supprimer les fichiers sélectionnés' : 'Sélectionnez au moins une sauvegarde à supprimer'"
            >
              🗑️
            </button>
          </div>
          <button @click="showSavesModal = false; showProjectModal = true" class="btn-close">✕</button>
        </header>

        <div class="saves-list-container">
          <div v-if="currentProjectSaves.length === 0" class="empty-state">
            Aucune sauvegarde pour ce projet.
          </div>

          <table v-else class="saves-table">
            <thead>
              <tr>
                <th class="th-checkbox">
                  <input 
                    type="checkbox" 
                    :checked="isAllSavesSelected" 
                    @change="toggleSelectAllSaves" 
                    title="Tout sélectionner / Tout désélectionner"
                  />
                </th>
                <th class="th-name">Fichier / Date</th>
                <th class="th-action">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="save in currentProjectSaves" :key="save.id" class="save-row">
                <td class="td-checkbox">
                  <input 
                    type="checkbox" 
                    :value="save.id" 
                    v-model="selectedSaveIds" 
                  />
                </td>
                <td class="td-name">
                  <span class="save-name-text">{{ save.name }}</span>
                </td>
                <td class="td-action">
                  <button @click="rechargerSave(save)" class="btn-reload-save" title="Recharger cette sauvegarde">Recharger</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <footer class="modal-footer" style="margin-top: 16px;">
          <button @click="showSavesModal = false; showProjectModal = true" class="btn-primary" style="width: 100%;">Fermer</button>
        </footer>
      </div>
    </div>

    <!-- FENÊTRE DES PRÉFÉRENCES SYSTÈME -->
    <div v-if="afficherPreferences" class="modal-backdrop" @mousedown.self="afficherPreferences = false">
      <div class="modal-box">
        <header class="modal-header">
          <h3><span style="font-size: 1.2em; vertical-align: middle; margin-right: 10px;">⚙️</span> Préférences</h3>
          <button @click="afficherPreferences = false" class="btn-close">✕</button>
        </header>

        <div class="preferences-body">
          <div class="pref-group">
            <label>Stockage local</label>
            <p class="pref-desc">Vos données et sauvegardes manuelles sont enregistrées dans la mémoire de votre navigateur sur cet appareil.</p>
          </div>

          <div class="pref-group">
            <label>Apparence</label>
            <div class="theme-choices" role="radiogroup" aria-label="Apparence">
              <label
                v-for="o in optionsApparence"
                :key="o.id"
                :class="['theme-option', { active: apparence === o.id }]"
              >
                <input type="radio" name="apparence" :value="o.id" v-model="apparence" />
                <span>{{ o.label }}</span>
              </label>
            </div>
            <p class="pref-desc">« Automatique » suit le réglage clair ou sombre de l'appareil. Ce choix s'applique uniquement à cet appareil.</p>
          </div>

          <SyncSettings />

          <div class="pref-group pref-checkbox-group">
            <label class="checkbox-label">
              <input type="checkbox" v-model="requirePasswordOnLaunch" />
              <span>{{ session.vaultLocal ? "Demander ma phrase secrète à l'ouverture" : "Demander mon mot de passe à l'ouverture" }}</span>
            </label>
            <p class="pref-desc">Si cette option est activée, {{ session.vaultLocal ? 'la phrase secrète vous sera demandée' : 'le mot de passe vous sera demandé' }} à chaque ouverture de l'application. Sinon, cet appareil s'en souvient jusqu'au verrouillage manuel.</p>
          </div>

          <div v-if="!session.vaultLocal" class="pref-group pref-password-group">
            <button @click="openChangePasswordModal" class="btn-secondary-action">
              🔑 Modifier le mot de passe
            </button>
          </div>

          <div class="pref-group pref-update-group">
            <p class="pref-version">version en cours : {{ versionApp }}</p>
            <button @click="forcerMiseAJour" class="btn-secondary-action">
              🔄 Forcer la mise à jour de l'application
            </button>
            <p class="pref-desc">Vide le cache de l'application puis recharge la dernière version. Vos données et vos projets ne sont pas supprimés.</p>
          </div>
        </div>

        <footer class="modal-footer">
          <button @click="afficherPreferences = false" class="btn-primary" style="width: 100%;">Fermer</button>
        </footer>
      </div>
    </div>

    <!-- FENÊTRE DE MODIFICATION DU MOT DE PASSE -->
    <div v-if="showPasswordModal" class="modal-backdrop" style="z-index: 110;" @mousedown.self="showPasswordModal = false">
      <div class="modal-box password-modal">
        <header class="modal-header">
          <h3>🔑 Modifier le mot de passe</h3>
          <button type="button" @click="showPasswordModal = false" class="btn-close">✕</button>
        </header>

        <form @submit.prevent="handlePasswordChange" class="password-body" style="padding: 16px 0;">
          <div class="input-group">
            <label>Mot de passe actuel</label>
            <div style="display: flex; gap: 8px; align-items: center; margin-top: 4px;">
              <input 
                :type="showOldPassword ? 'text' : 'password'" 
                v-model="oldPasswordInput" 
                placeholder="Mot de passe actuel"
                :disabled="isOldPasswordVerified"
                @keyup.enter.prevent="verifyOldPassword"
                style="flex: 1;"
              />

              <button 
                type="button" 
                @click.prevent="showOldPassword = !showOldPassword" 
                style="width: 36px; height: 36px; min-width: 36px; background-color: var(--c-hover); color: var(--c-text-3); border: 1px solid var(--c-border-strong); border-radius: 6px; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 14px;"
                :title="showOldPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
              >
                {{ showOldPassword ? '🙈' : '👁️' }}
              </button>

              <button 
                type="button" 
                @click.prevent="verifyOldPassword" 
                :disabled="isOldPasswordVerified"
                style="width: 36px; height: 36px; min-width: 36px; background-color: #16a34a; color: white; border: none; border-radius: 6px; display: flex; align-items: center; justify-content: center; font-size: 14px;"
                :style="{ opacity: isOldPasswordVerified ? 0.6 : 1, cursor: isOldPasswordVerified ? 'not-allowed' : 'pointer' }"
                title="Vérifier le mot de passe actuel"
              >
                ✔
              </button>
            </div>
          </div>

          <div class="input-group" style="margin-top: 14px;">
            <label>Nouveau mot de passe</label>
            <div style="display: flex; gap: 8px; align-items: center; margin-top: 4px;">
              <input 
                :type="showNewPassword ? 'text' : 'password'" 
                v-model="newPasswordInput" 
                placeholder="Entrez le nouveau mot de passe"
                required 
                style="flex: 1;"
              />

              <button 
                type="button" 
                @click.prevent="showNewPassword = !showNewPassword" 
                style="width: 36px; height: 36px; min-width: 36px; background-color: var(--c-hover); color: var(--c-text-3); border: 1px solid var(--c-border-strong); border-radius: 6px; cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 14px;"
                :title="showNewPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'"
              >
                {{ showNewPassword ? '🙈' : '👁️' }}
              </button>
            </div>
          </div>

          <p v-if="passwordError" class="password-msg error" style="color: var(--c-danger); margin-top: 8px; font-size: 13px;">
            {{ passwordError }}
          </p>
          <p v-if="passwordSuccess" class="password-msg success" style="color: var(--c-success); margin-top: 8px; font-size: 13px;">
            {{ passwordSuccess }}
          </p>

          <footer class="modal-footer" style="margin-top: 20px; display: flex; justify-content: flex-end; gap: 8px;">
            <button type="button" @click="showPasswordModal = false" class="btn-secondary-action">Annuler</button>
            <button type="submit" class="btn-primary">Valider</button>
          </footer>
        </form>
      </div>
    </div>

  </div>
</template>

<style>

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}

html, body, #app {
  height: 100%;
  background-color: var(--c-page);
  color: var(--c-text);
}

.app-container {
  display: flex;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
  transition: all 0.2s ease;
}

/* ==========================================
   Sidebar
   ========================================== */
.sidebar {
  width: 290px;
  background-color: var(--c-surface);
  border-right: 1px solid var(--c-border);
  display: flex;
  flex-direction: column;
  transition: width 0.2s ease;
  flex-shrink: 0;
  user-select: none;
}

.app-container.sidebar-collapsed .sidebar {
  width: 76px;
}

.sidebar-header {
  padding: 20px 16px;
  border-bottom: 1px solid var(--c-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 73px;
  gap: 8px;
}

.sidebar-title-container {
  display: flex;
  align-items: center;
  cursor: pointer;
  padding: 6px 8px;
  border-radius: 8px;
  transition: background 0.15s;
  flex: 1;
  overflow: hidden;
}

.sidebar-title-container:hover {
  background-color: var(--c-hover);
}

.sidebar-title {
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--c-text-strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sidebar-actions {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-left: auto;
}

.btn-icon {
  background: none;
  border: 1px solid var(--c-border);
  border-radius: 6px;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 14px;
  cursor: pointer;
  background-color: var(--c-page);
  transition: background 0.15s;
  flex-shrink: 0;
}

.btn-icon:hover { 
  background-color: var(--c-hover); 
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  padding: 12px 8px 4px;
  gap: 6px;
  overflow-y: auto;
  /* hauteur des boutons seulement (défile si l'écran est trop bas) : toute la place restante,
     juste sous le dernier icône, sert à déployer / réduire la barre */
  flex: 0 1 auto;
  min-height: 0;
}

.sidebar-empty-space {
  flex: 1;
  min-height: 40px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: flex-start;
  overflow: hidden;
}

/* Nom et version, à la verticale (de bas en haut), comme creusés dans la barre.
   La boîte fait la largeur de la barre réduite : le texte ne bouge pas quand elle se déploie.
   Effet « creux » : les lettres sont découpées dans un fond gris (le creux), puis un reflet clair
   décalé vers le bas recouvre leur partie basse ; il reste un liseré sombre en haut, comme une ombre
   intérieure. Le texte étant tourné de 180°, le décalage négatif va vers le BAS à l'écran. */
.nom-appli {
  width: 75px; /* 76 px moins la bordure */
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 500ms ease; /* fondu à l'ouverture / fermeture de la barre */
}

.nom-appli > span {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
  white-space: nowrap;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 0.1em;
  color: transparent;
  background-color: var(--c-creux);
  -webkit-background-clip: text;
  background-clip: text;
  text-shadow: -0.7px -1px 0.5px var(--c-creux-reflet);
}

/* Visible uniquement quand la barre est réduite */
.app-container:not(.sidebar-collapsed) .nom-appli {
  opacity: 0;
}

.nav-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 8px;
  border: none;
  background: transparent;
  border-radius: 10px;
  text-align: left;
  cursor: pointer;
  min-height: 52px;
  transition: background 0.15s ease;
  width: 100%;
}

.app-container.sidebar-collapsed .nav-btn {
  justify-content: center;
  padding: 10px;
}

.nav-btn:hover { background-color: var(--c-hover); }
.nav-btn.active { background-color: var(--c-tint-blue); }

/* 30 px : tient dans la barre réduite (76 px) comme déployée, sans l'élargir */
.nav-icon {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  line-height: 1;
  flex-shrink: 0;
}

.nav-btn-text {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.nav-label {
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.nav-btn.active .nav-label { color: var(--c-link); }

.nav-desc {
  font-size: 11px;
  color: var(--c-muted);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* ==========================================
   Zone principale (Main Content)
   ========================================== */
.main-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
}

.top-bar {
  padding: 20px 30px;
  background-color: var(--c-surface);
  border-bottom: 1px solid var(--c-border);
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.top-bar-left {
  flex: 1;
}

.top-bar-left h1 {
  font-size: 50px;
  font-weight: 800;
}

/* Pages hors accueil : l'icône est accrochée à gauche du texte du titre, sans le déplacer.
   Le titre et le sous-texte restent centrés l'un sous l'autre. */
.top-bar-left.avec-icone h1 {
  margin: 0;          /* annule les grandes marges par défaut des titres */
  line-height: 52px;
}

.titre-texte {
  position: relative;
  display: inline-block;
}

.titre-icone {
  position: absolute;
  right: calc(100% + 14px);
  top: 50%;
  transform: translateY(-50%);
  width: 44px;  /* hauteur des lettres du titre */
  height: 44px;
  font-size: 24px;
  line-height: 1;
  letter-spacing: normal;
}

/* Projet actif, en petit dans le coin haut droit. Hors du flux : il ne décale pas le titre de la page ;
   s'il est très long, il passe par-dessous celui-ci. */
.top-bar {
  position: relative;
}

.top-bar-left {
  position: relative;
  z-index: 1; /* le titre reste au-dessus du nom du projet */
}

.projet-actif {
  display: flex;
  align-items: baseline;
  gap: 5px;
  position: absolute;
  top: 10px;
  right: 16px;
  max-width: calc(100% - 32px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-muted);
}

.top-bar-sub {
  font-size: 13px;
  color: var(--c-muted);
  margin-top: 2px;
}

.top-bar-right {
  display: flex;
  align-items: center;
  margin-left: 20px;
}

.last-save-info {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-3);
  background-color: var(--c-hover);
  padding: 8px 14px;
  border-radius: 8px;
  border: 1px solid var(--c-border);
}

.content-body {
  flex: 1;
  padding: 24px;
  overflow-y: auto;
  overflow-x: auto;
}

/* Barre latérale déployée : la place restante peut être trop étroite (iPad en portrait).
   Le contenu garde alors une largeur minimale et la fenêtre principale défile horizontalement. */
/* Pages à liste (Patients, Récap, Séances) : le cadre occupe exactement la place restante,
   son pied (compteurs, total) reste donc visible sans faire défiler la page */
.content-inner.pleine-hauteur {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.app-container:not(.sidebar-collapsed) .content-inner {
  min-width: 720px;
}

/* ==========================================
   Modales & Overlays
   ========================================== */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.modal-box {
  background: var(--c-surface);
  padding: 24px;
  border-radius: 12px;
  max-width: 520px;
  width: 90%;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.15);
  max-height: 85vh;
  display: flex;
  flex-direction: column;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
  flex-shrink: 0;
}

.header-title-with-trash {
  display: flex;
  align-items: center;
  gap: 12px;
}

.btn-trash-icon {
  background: none;
  border: 1px solid var(--c-bd-red-2);
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 16px;
  cursor: pointer;
  transition: all 0.15s;
  background-color: var(--c-tint-red);
}

.btn-trash-icon:hover:not(:disabled) {
  background-color: var(--c-tint-red-2);
  border-color: #ef4444;
}

.btn-trash-icon:disabled {
  opacity: 0.4;
  cursor: not-allowed;
  border-color: var(--c-border-strong);
  background-color: var(--c-hover);
}

.btn-close {
  background: none;
  border: none;
  font-size: 18px;
  cursor: pointer;
  color: var(--c-muted);
}

/* Modale Projet */
.current-project-view {
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
  padding-right: 4px;
}

.project-active-header-box {
  display: flex;
  justify-content: space-between;
  align-items: center;
  background: var(--c-page);
  border: 1px solid var(--c-border-strong);
  padding: 12px 16px;
  border-radius: 8px;
}

.project-large-name {
  font-size: 18px;
  font-weight: 700;
  color: var(--c-text-strong);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 280px;
}

.project-actions-group {
  display: flex;
  gap: 4px;
}

.action-ico {
  background: none;
  border: none;
  font-size: 16px;
  cursor: pointer;
  padding: 6px;
  border-radius: 6px;
  transition: background 0.15s;
}

.action-ico:hover { background: var(--c-track); }
.action-ico.trash:hover { background: var(--c-tint-red-2); }

/* Boutons secondaires (Sauvegardes) */
.project-saves-actions {
  display: flex;
  gap: 8px;
  margin-bottom: 4px;
}

.btn-secondary-action {
  flex: 1;
  padding: 10px;
  background-color: var(--c-hover);
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text-2);
  cursor: pointer;
  transition: all 0.15s;
}

.btn-secondary-action:hover {
  background-color: var(--c-track);
}

.save-feedback-box {
  flex: 1;
  padding: 10px;
  background-color: var(--c-tint-green-2);
  border: 1px solid #86efac;
  color: var(--c-tx-green);
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  display: flex;
  align-items: center;
  justify-content: center;
}

.btn-secondary-action.icon-only {
  flex: none;
  width: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
}

.project-item-name {
  flex: 1;
  min-width: 0;
  font-weight: 600;
  color: var(--c-text);
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
}

.active-tag-small {
  font-size: 11px;
  color: var(--c-link);
  font-weight: 500;
}

.project-item-actions {
  display: flex;
  gap: 2px;
}

/* Modale Sauvegardes & Tableau */
.saves-list-container {
  display: flex;
  flex-direction: column;
  max-height: 380px;
  overflow-y: auto;
  border: 1px solid var(--c-border);
  border-radius: 8px;
}

.empty-state {
  text-align: center;
  padding: 24px;
  color: var(--c-muted);
  font-style: italic;
}

.saves-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
  text-align: left;
}

.saves-table th {
  background-color: var(--c-page);
  padding: 10px 12px;
  border-bottom: 1px solid var(--c-border);
  font-weight: 600;
  color: var(--c-text-3);
}

.saves-table td {
  padding: 10px 12px;
  border-bottom: 1px solid var(--c-border-soft);
}

.saves-table tr:last-child td {
  border-bottom: none;
}

.th-checkbox, .td-checkbox {
  width: 40px;
  text-align: center;
}

.th-checkbox input, .td-checkbox input {
  cursor: pointer;
  width: 16px;
  height: 16px;
}

.save-name-text {
  font-weight: 600;
  color: var(--c-text);
  word-break: break-all;
}

.th-action, .td-action {
  width: 100px;
  text-align: right;
}

.btn-reload-save {
  background-color: var(--c-tint-blue);
  color: var(--c-link);
  border: 1px solid var(--c-bd-blue);
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-reload-save:hover {
  background-color: var(--c-tint-blue-2);
}

/* Modale Préférences */
.preferences-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-bottom: 24px;
  /* La fenêtre défile quand son contenu dépasse la hauteur de l'écran */
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  padding-right: 6px;
  -webkit-overflow-scrolling: touch;
}

.pref-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pref-group label {
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text-2);
}

.theme-choices {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.pref-group label.theme-option {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  background: var(--c-surface);
  color: var(--c-text);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
}

.pref-group label.theme-option.active {
  border-color: #2563eb;
  background: var(--c-tint-blue);
  font-weight: 600;
}

.theme-option input {
  accent-color: #2563eb;
}

.pref-update-group {
  margin-top: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--c-border); /* barre de séparation au-dessus de « Forcer la mise à jour » */
}

.pref-version {
  font-size: 13px;
  color: var(--c-muted);
  margin: 0 0 8px;
}

.pref-desc {
  font-size: 13px;
  color: var(--c-muted);
  line-height: 1.4;
}

.pref-checkbox-group {
  margin-top: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--c-border);
}

.pref-password-group {
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px solid var(--c-border);
}

.checkbox-label {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  font-weight: 600;
  color: var(--c-text-2);
  font-size: 14px;
}

.checkbox-label input[type="checkbox"] {
  width: 18px;
  height: 18px;
  cursor: pointer;
}

/* Modale Mot de Passe */
.password-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.input-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.input-group label {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-2);
}

.input-group input {
  padding: 10px 12px;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  font-size: 14px;
  outline: none;
  transition: border-color 0.15s;
}

.input-group input:focus {
  border-color: #2563eb;
}

.password-msg {
  font-size: 13px;
  font-weight: 600;
}

.password-msg.error {
  color: var(--c-danger);
}

.password-msg.success {
  color: var(--c-success);
}

.modal-footer {
  display: flex;
  justify-content: space-between;
  gap: 8px;
}

.btn-primary {
  padding: 10px 16px;
  background-color: #2563eb;
  color: white;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
  transition: background 0.15s;
  text-align: center;
  flex: 1;
}

.btn-primary:hover { 
  background-color: #1d4ed8; 
}

/* ==========================================
   Projet qui n'est pas une référence : barre latérale grise et message,
   qui clignotent très légèrement (100 % → 70 %, cycle de 1500 ms)
   ========================================== */
@keyframes clignotement-doux {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.7; }
}

.app-container.hors-reference .sidebar {
  /* gris soutenu, avec des textes secondaires assombris pour rester lisibles */
  --c-surface: #b8bec8;
  --c-border: #98a1ae;
  --c-hover: #aab1bd;
  --c-page: #d3d7de;
  --c-muted: #333d4c;
  --c-tint-blue: #d9e3f3;
  background-color: var(--c-surface);
  animation: clignotement-doux 1500ms ease-in-out infinite;
}

:root[data-theme='dark'] .app-container.hors-reference .sidebar {
  --c-surface: #565d68;
  --c-border: #737b87;
  --c-hover: #666e7a;
  --c-page: #444a54;
  --c-muted: #e2e8f0;
  --c-tint-blue: #34476b;
}

.alerte-reference {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 12px;
  margin-top: 6px;
}

.alerte-reference .clignote {
  font-size: 15px;
  font-weight: 700;
  color: var(--c-danger);
  animation: clignotement-doux 1500ms ease-in-out infinite;
}

.btn-definir-ref {
  padding: 6px 14px;
  border: 1px solid var(--c-danger);
  border-radius: 8px;
  background: var(--c-tint-red);
  color: var(--c-danger);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.sidebar-title {
  display: flex;
  min-width: 0;
}

/* ---------- Fenêtre des projets : année, références ---------- */
/* La fenêtre défile : ses éléments gardent leur hauteur au lieu de s'écraser */
.current-project-view > * {
  flex-shrink: 0;
}

.ligne-reference {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

/* Boutons à la taille de leur texte */
.current-project-view .btn-ajuste {
  flex: none;
  align-self: flex-start;
  padding: 7px 12px;
  font-size: 13px;
}

.current-project-view .btn-ajuste.centre {
  align-self: center;
}

.lien-annee,
.lien-discret {
  background: none;
  border: none;
  padding: 6px 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-2);
  text-decoration: underline;
  text-underline-offset: 0.2em;
  cursor: pointer;
}

.lien-discret {
  font-weight: 500;
  color: var(--c-muted);
}

.groupe-statut {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.separateur-discret {
  color: var(--c-faint);
}

.statut-reference {
  color: var(--c-success);
  font-size: 14px;
}

.project-saves-actions {
  justify-content: center;
}

.project-saves-actions .save-feedback-box {
  flex: 0 1 auto;
  min-width: 0;
  font-size: 12px;
}

.project-saves-actions .btn-secondary-action.icon-only {
  width: 36px;
  padding: 5px;
}

.note-discrete {
  font-size: 12px;
  line-height: 1.4;
  color: var(--c-muted);
}

/* Références à gauche, « Créer l'année suivante » à droite */
.rangee-references {
  display: flex;
  flex-wrap: wrap;
  align-items: stretch;
  gap: 10px;
}

.bloc-references {
  flex: 1 1 260px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  border: 2px solid var(--c-success);
  background: var(--c-tint-green);
  border-radius: 8px;
  padding: 10px 8px;
}

.rangee-references .btn-annee-suivante {
  flex: 0 1 130px;
  margin: 0 auto;
  align-self: center;
  padding: 10px;
  font-size: 13px;
  line-height: 1.35;
  color: var(--c-danger);
}

.btn-annee-suivante .clignote {
  display: inline-block;
  animation: clignotement-doux 1500ms ease-in-out infinite;
}

.titre-bloc {
  font-size: 13px;
  font-weight: 700;
  color: var(--c-tx-green);
}

.ligne-annee-ref {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--c-text-2);
}

.ligne-annee-ref.en-cours {
  font-size: 14px;
  font-weight: 700;
  color: var(--c-text-strong);
}

.ligne-annee-ref.vide .nom-ref {
  font-style: italic;
  color: var(--c-muted);
}

.annee-ref {
  font-variant-numeric: tabular-nums;
}

.zone-ref,
.nom-ref {
  flex: 1 1 auto; /* à la largeur du nom ; s'il manque de place, les étiquettes passent à la ligne */
  min-width: 0;
}

.ligne-annee-ref.charge {
  background: var(--c-tint-blue-2);
  border-radius: 6px;
}

.fleche-charge {
  flex: none;
  width: 12px;
  margin-right: -3px;
  font-size: 10px;
  color: var(--c-link);
}

.nom-ref {
  display: flex;
  background: none;
  border: none;
  padding: 3px 0;
  font: inherit;
  color: inherit;
  text-align: left;
}

button.nom-ref {
  cursor: pointer;
}

.etiquette {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--c-muted);
  border: 1px solid var(--c-border-strong);
  border-radius: 10px;
  padding: 0 7px;
}

.btn-secondary-action:disabled,
.btn-primary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

/* Un seul encadré : nouveau projet, liste et archives (projets en puces) */
.bloc-projets {
  display: flex;
  flex-direction: column;
  gap: 6px;
  border: 1px solid var(--c-border-strong);
  background: var(--c-page);
  border-radius: 8px;
  padding: 12px;
}

.titre-groupe {
  display: block;
  width: 100%;
  background: none;
  border: none;
  padding: 6px 0;
  font-size: 14px;
  font-weight: 700;
  color: var(--c-text-2);
  text-align: left;
  cursor: pointer;
}

.liste-puces {
  list-style: none;
  padding-left: 18px; /* léger retrait sous le titre */
}

.liste-vide {
  padding-left: 18px;
}

.project-list-item {
  display: flex;
  flex-wrap: wrap; /* écran étroit : les icônes passent sous le nom */
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  padding: 1px 4px;
  border-radius: 6px;
}

.project-list-item:hover { background: var(--c-hover); }
.project-list-item.active { background: var(--c-tint-blue); }

.project-list-item .zone-item {
  flex: 1 1 170px;
  min-width: 0;
  text-align: left;
}

.puce {
  color: var(--c-muted);
  font-size: 16px;
}

/* Les projets de référence en vert */
.project-list-item.reference .puce,
.project-list-item.reference .project-item-name {
  color: var(--c-success);
}

.annee-item {
  font-size: 11px;
  color: var(--c-muted);
}

.action-ico.protege {
  opacity: 0.6;
}

/* ---------- Dialogues « année suivante » et « actualiser les soldes » ---------- */
.dialogue-corps {
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow-y: auto;
  min-height: 0;
  margin-bottom: 16px;
  font-size: 14px;
  line-height: 1.4;
}

.dialogue-corps > * {
  flex-shrink: 0;
}

.dialogue-encart {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--c-bd-yellow);
  background: var(--c-tint-yellow);
  color: var(--c-tx-yellow);
  border-radius: 8px;
}

.dialogue-ok {
  color: var(--c-success);
  font-weight: 600;
}

.dialogue-liste {
  padding-left: 20px;
}

.dialogue-note {
  font-size: 13px;
  color: var(--c-muted);
}

.dialogue-ligne {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px 0;
  border-bottom: 1px solid var(--c-border-soft);
}

.dialogue-nom {
  flex: 1;
  font-weight: 600;
}
</style>
