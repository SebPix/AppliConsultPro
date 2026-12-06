<template>
  <p class="compteur-discret">
    <CompteurFileActive :actifs="nombreFileActive(patients)" :total="patients.length" />
    patient{{ patients.length > 1 ? 's' : '' }}
  </p>
  <div class="patients-main-container">
    <!-- Barre d'actions (Recherche + Bouton Nouveau) -->
    <div class="patients-top-bar">
      <CaseFileActive />
      <div class="patients-top-row">
        <input 
          v-model="texteRecherche" 
          type="search" 
          placeholder="Rechercher un patient..." 
          class="search-input"
        />
        <button type="button" @click="ajouterPatient" class="btn-add-patient">
          <span>+</span> Nouveau Patient
        </button>
      </div>
    </div>

    <BarreClassement
      v-model:critere="critereTri"
      v-model:sens="sensTri"
      v-model:mode="modeAffichage"
      v-model:colonnes="nombreColonnes"
    />

    <!-- Grille ou liste des patients -->
    <div
      class="patients-grid"
      :class="{ 'mode-liste': modeAffichage === 'liste' }"
      :style="{ '--nb-colonnes': nombreColonnes }"
    >
      <div 
        v-for="p in patientsFiltres" 
        :key="p.id" 
        class="patient-card-item"
        :class="{ 'item-liste': modeAffichage === 'liste', 'hors-file-active': !estDansFileActive(p) }"
        @click="selectionnerPatient(p)"
      >
        <div class="patient-card-info">
          <span class="patient-name" :style="{ color: calculerCouleurSolde(p.solde) }">
            {{ formerNomComplet(p) }}
          </span>
          <span v-if="modeAffichage !== 'liste'" class="patient-tarif">
            Tarif : {{ (p.tarifParDefaut ?? 60).toFixed(2) }} € / séance
          </span>
        </div>
        <button 
          v-if="modeAffichage !== 'liste'"
          type="button"
          @click.stop="demanderSuppression(p)" 
          class="btn-trash" 
          title="Supprimer"
        >
          🗑️
        </button>
      </div>

      <p v-if="patientsFiltres.length === 0" class="empty-list-text">
        {{ texteRecherche ? 'Aucun résultat' : (patients.length > 0 && fileActiveSeule ? 'Aucun patient dans la file active' : 'Aucun patient enregistré') }}
      </p>
    </div>

    <!-- PETITE FENÊTRE MODALE D'ÉDITION -->
    <div v-if="patientSelectionne" class="modal-backdrop" @mousedown.self="fermerDetail">
      <div class="patient-modal-box" :class="{ 'modal-expanded': modeGrandesNotes }">
        
        <!-- VUE AGRANDIE : NOTES & SUIVI UNIQUEMENT -->
        <template v-if="modeGrandesNotes">
          <header class="modal-header">
            <div class="header-with-back">
              <button type="button" @click.stop="modeGrandesNotes = false" class="btn-back">
                ← Retour à la fiche
              </button>
              <h3>Notes & Suivi : {{ formerNomComplet(form) }}</h3>
            </div>
            <button type="button" @click="fermerDetail" class="btn-close" title="Fermer">✕</button>
          </header>

          <div class="modal-body-expanded">
            <textarea 
              v-model="form.notes" 
              placeholder="Saisissez ici les notes de suivi détaillées..." 
              class="form-textarea textarea-expanded"
            ></textarea>
          </div>

          <footer class="modal-footer">
            <button type="button" @click="fermerDetail" class="btn-primary">
              Fermer
            </button>
          </footer>
        </template>

        <!-- VUE STANDARD : FICHE PATIENT COMPLÈTE -->
        <template v-else>
          <header class="modal-header">
            <h3>Fiche : {{ formerNomComplet(form) }}</h3>
            <button type="button" @click="fermerDetail" class="btn-close" title="Fermer">✕</button>
          </header>

          <div class="modal-body-scroll">
            <form @submit.prevent class="detail-form">
              <!-- Section 1: Informations Personnelles -->
              <fieldset class="form-section">
                <legend>Informations Personnelles</legend>
                <div class="form-row">
                  <label>Nom</label>
                  <input v-model="form.nom" type="text" placeholder="Nom" class="form-input" />
                </div>
                <div class="form-row">
                  <label>Prénom</label>
                  <input v-model="form.prenom" type="text" placeholder="Prénom" class="form-input" />
                </div>

                <!-- Date de naissance avec 3 menus déroulants -->
                <div class="form-row">
                  <label>Date de naissance</label>
                  <div class="date-selects-container">
                    <div class="date-selects">
                      <select v-model="jourNaissance" class="form-input select-field">
                        <option value="" disabled>Jour</option>
                        <option v-for="j in jours" :key="j" :value="j">{{ j }}</option>
                      </select>

                      <select v-model="moisNaissance" class="form-input select-field">
                        <option value="" disabled>Mois</option>
                        <option v-for="m in mois" :key="m.value" :value="m.value">{{ m.label }}</option>
                      </select>

                      <select v-model="anneeNaissance" class="form-input select-field">
                        <option value="" disabled>Année</option>
                        <option v-for="a in annees" :key="a" :value="a">{{ a }}</option>
                      </select>
                    </div>
                    <p v-if="dateErreur" class="error-msg">⚠️ Date impossible</p>
                  </div>
                </div>
              </fieldset>

              <!-- Section 2: Tarification & Rendez-vous -->
              <fieldset class="form-section">
                <legend>Tarification & Rendez-vous</legend>

                <!-- Tarif avec flèches -10 / +10 -->
                <div class="form-row">
                  <label>Tarif par séance (€)</label>
                  
                  <div class="montant-stepper-container">
                    <!-- Bouton Moins (décrémenter de 10) à gauche -->
                    <button type="button" class="btn-step-side" @click="ajusterTarif(-10)" title="-10">-</button>

                    <!-- Input centré au milieu -->
                    <input 
                      v-model.number="form.tarifParDefaut" 
                      type="number" 
                      step="0.5" 
                      min="0"
                      required 
                      class="form-input text-center number-input-centered" 
                    />

                    <!-- Bouton Plus (incrémenter de 10) à droite -->
                    <button type="button" class="btn-step-side" @click="ajusterTarif(10)" title="+10">+</button>
                  </div>
                </div>

                <div class="form-row">
                  <label>Date du 1er RDV</label>
                  <input v-model="form.datePremierRdv" type="date" class="form-input" />
                </div>

                <!-- File active : décocher pour sortir ce patient de la file active (fiche conservée) -->
                <div class="form-row">
                  <label for="case-file-active" class="label-file-active">File active</label>
                  <div class="case-file-active">
                    <input id="case-file-active" v-model="form.fileActive" type="checkbox" />
                    <span :class="{ 'etat-actif': form.fileActive }" @click="form.fileActive = !form.fileActive">
                      {{ form.fileActive ? 'Patient dans la file active' : 'Hors de la file active' }}
                    </span>
                  </div>
                </div>
              </fieldset>

              <!-- Section 3: Coordonnées -->
              <fieldset class="form-section">
                <legend>Coordonnées (Note d'honoraires)</legend>
                <div class="form-row">
                  <label>Numéro et rue</label>
                  <input v-model="form.adresseLigne1" type="text" placeholder="Adresse" class="form-input" />
                </div>
                <div class="form-row">
                  <label>Complément, CP, ville</label>
                  <input v-model="form.adresseLigne2" type="text" placeholder="Code postal & ville" class="form-input" />
                </div>

                <!-- E-mail avec bouton mailto et validation -->
                <div class="form-row">
                  <label>E-mail</label>
                  <div class="input-with-action-container">
                    <div class="input-with-action">
                      <input 
                        v-model.trim="form.email" 
                        type="email" 
                        placeholder="exemple@domaine.fr" 
                        class="form-input"
                        :class="{ 'input-error': emailErreur }" 
                      />
                      <a 
                        v-if="form.email && !emailErreur" 
                        :href="'mailto:' + form.email" 
                        class="btn-action btn-mail" 
                        title="Envoyer un e-mail"
                      >
                        ✉️ Écrire
                      </a>
                    </div>
                    <p v-if="emailErreur" class="error-msg">⚠ Adresse e-mail invalide</p>
                  </div>
                </div>

                <!-- Téléphone avec formatage, bouton d'appel et validation -->
                <div class="form-row">
                  <label>Téléphone</label>
                  <div class="input-with-action-container">
                    <div class="input-with-action">
                      <input 
                        :value="form.telephone" 
                        @input="formatTelephone" 
                        type="tel" 
                        placeholder="06 12 34 56 78 ou +33 6 12 34 56 78" 
                        class="form-input" 
                        :class="{ 'input-error': telErreur }"
                      />
                      <a 
                        v-if="form.telephone && !telErreur" 
                        :href="telCleanUrl" 
                        class="btn-action btn-call" 
                        title="Appeler ce numéro"
                      >
                        📞 Appeler
                      </a>
                    </div>
                    <p v-if="telErreur" class="error-msg">⚠️ Numéro invalide</p>
                  </div>
                </div>
              </fieldset>

              <!-- Section 4: Notes & Suivi (Clic sur la légende pour agrandir) -->
              <fieldset class="form-section">
                <legend 
                  @click.stop="modeGrandesNotes = true" 
                  class="legend-clickable" 
                  title="Cliquer pour agrandir les notes"
                >
                  Notes & Suivi
                </legend>
                <textarea v-model="form.notes" placeholder="Notes de suivi..." rows="3" class="form-textarea"></textarea>
              </fieldset>

              <!-- Section 5: Situation Financière (Identique à RecapPatients) -->
              <fieldset class="form-section financial-section">
                <legend>Situation Financière</legend>
                <div class="financial-row">
                  <span>Différence (Payé - Dû) :</span>
                  <strong :style="{ color: couleurSoldeForm }">
                    {{ texteSoldeForm }}
                  </strong>
                </div>
              </fieldset>
            </form>
          </div>

          <footer class="modal-footer modal-footer-split">
            <button v-if="form.id" type="button" @click="demanderSuppressionFiche" class="btn-supprimer-fiche">
              🗑️ Supprimer cette fiche
            </button>
            <button type="button" @click="fermerDetail" class="btn-primary">Fermer</button>
          </footer>
        </template>

      </div>
    </div>

    <!-- Modal de confirmation de suppression -->
    <div v-if="patientASupprimer" class="modal-backdrop" @mousedown.self="patientASupprimer = null">
      <div class="modal-box-delete">
        <h3>Supprimer le patient ?</h3>
        <p>Êtes-vous sûr de vouloir supprimer <strong>{{ formerNomComplet(patientASupprimer) }}</strong> ? Cette action est irréversible.</p>
        <p class="note-suppression">
          ℹ️ Seule la fiche du patient sera détruite : les données saisies au cours de l'année pour ce patient
          (séances, montants réglés) ne sont pas supprimées. Dans la liste des séances, elles resteront
          visibles et le patient apparaîtra en rayé.
        </p>
        <div class="modal-actions">
          <button type="button" @click="patientASupprimer = null" class="btn-cancel">Annuler</button>
          <button type="button" @click="confirmerSuppression" class="btn-confirm-delete">Supprimer</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, nextTick } from 'vue'
import { db } from '../db.js'
import BarreClassement from './BarreClassement.vue'
import CaseFileActive from './CaseFileActive.vue'
import CompteurFileActive from './CompteurFileActive.vue'
import { usePrefsListe, trierPatients, estDansFileActive, fileActiveSeule, nombreFileActive } from '../listePatients.js'

const props = defineProps({
  projectId: {
    type: [Number, String],
    required: true
  }
})

const patients = ref([])
const seances = ref([])
const texteRecherche = ref('')
const patientSelectionne = ref(null)
const patientASupprimer = ref(null)

const modeGrandesNotes = ref(false)

// Menus déroulants date de naissance
const jourNaissance = ref('')
const moisNaissance = ref('')
const anneeNaissance = ref('')

const jours = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'))
const mois = [
  { value: '01', label: 'Janvier' },
  { value: '02', label: 'Février' },
  { value: '03', label: 'Mars' },
  { value: '04', label: 'Avril' },
  { value: '05', label: 'Mai' },
  { value: '06', label: 'Juin' },
  { value: '07', label: 'Juillet' },
  { value: '08', label: 'Août' },
  { value: '09', label: 'Septembre' },
  { value: '10', label: 'Octobre' },
  { value: '11', label: 'Novembre' },
  { value: '12', label: 'Décembre' }
]
const anneeActuelle = new Date().getFullYear()
const annees = Array.from({ length: 110 }, (_, i) => String(anneeActuelle - i))

const form = reactive({
  id: null,
  nom: '',
  prenom: '',
  dateNaissance: '',
  tarifParDefaut: 60.0,
  fileActive: true,
  datePremierRdv: '',
  adresseLigne1: '',
  adresseLigne2: '',
  email: '',
  telephone: '',
  notes: ''
})

let verrouillageMaj = false

// Validation date de naissance
const dateErreur = computed(() => {
  if (!jourNaissance.value || !moisNaissance.value || !anneeNaissance.value) return false
  const j = parseInt(jourNaissance.value, 10)
  const m = parseInt(moisNaissance.value, 10) - 1
  const a = parseInt(anneeNaissance.value, 10)
  const dateObj = new Date(a, m, j)
  return !(dateObj.getFullYear() === a && dateObj.getMonth() === m && dateObj.getDate() === j)
})

watch([jourNaissance, moisNaissance, anneeNaissance], () => {
  if (verrouillageMaj) return
  if (jourNaissance.value && moisNaissance.value && anneeNaissance.value && !dateErreur.value) {
    form.dateNaissance = `${anneeNaissance.value}-${moisNaissance.value}-${jourNaissance.value}`
  } else {
    form.dateNaissance = ''
  }
})

// Ajustement tarif (+10 / -10)
const ajusterTarif = (delta) => {
  const val = Number(form.tarifParDefaut) || 0
  form.tarifParDefaut = Math.max(0, val + delta)
}

// Téléphone
const formatTelephone = (event) => {
  let raw = event.target.value.replace(/[^\d+]/g, '')
  if (raw.startsWith('+33')) {
    let rest = raw.slice(3).replace(/\D/g, '').slice(0, 9)
    let formatted = '+33'
    if (rest.length > 0) formatted += ' ' + rest[0]
    let pairs = rest.slice(1).match(/.{1,2}/g) || []
    if (pairs.length > 0) formatted += ' ' + pairs.join(' ')
    form.telephone = formatted
  } else {
    let digits = raw.replace(/\D/g, '').slice(0, 10)
    let pairs = digits.match(/.{1,2}/g) || []
    form.telephone = pairs.join(' ')
  }
}

const telErreur = computed(() => {
  if (!form.telephone) return false
  const clean = form.telephone.replace(/\s/g, '')
  const regex = /^(?:0[1-9]\d{8}|\+33[1-9]\d{8})$/
  return !regex.test(clean)
})

const telCleanUrl = computed(() => {
  if (!form.telephone) return '#'
  return 'tel:' + form.telephone.replace(/\s/g, '')
})

// Validation email
const emailErreur = computed(() => {
  if (!form.email) return false
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  return !regex.test(form.email)
})

// --- CALCUL DU SOLDE IDENTIQUE À RECAPPATIENTS ---
const calculerSoldePatient = (patientId, tarifParDefaut) => {
  const seancesPatient = seances.value.filter(s => String(s.patientId) === String(patientId))

  // Total dû : prend le tarif spécifique de la séance s'il existe, sinon le tarif par défaut
  const totalDu = seancesPatient.reduce((acc, s) => {
    const tarifSeance = s.tarif ?? s.prix ?? s.montantDu ?? tarifParDefaut ?? 60.0
    return acc + (Number(tarifSeance) || 0)
  }, 0)

  // Total payé : somme des montants réglés
  const totalPaye = seancesPatient.reduce((acc, s) => {
    const paye = s.montantPaye ?? s.paye ?? (s.tarif !== undefined ? s.montant : s.montant) ?? 0
    return acc + (Number(paye) || 0)
  }, 0)

  return totalPaye - totalDu
}

// Chargement des données
const chargerDonnees = async () => {
  const tousLesPatients = await db.patients.toArray()
  const toutesLesSeances = await db.seances.toArray()

  seances.value = toutesLesSeances.filter(s => String(s.projectId) === String(props.projectId))

  const patientsFiltresProjet = tousLesPatients.filter(p => String(p.projectId) === String(props.projectId))
  
  patients.value = patientsFiltresProjet.map(p => ({
    ...p,
    solde: calculerSoldePatient(p.id, p.tarifParDefaut)
  }))
}

const formerNomComplet = (p) => {
  if (!p) return 'Nouveau Patient'
  const nom = (p.nom || '').trim().toUpperCase()
  const prenom = (p.prenom || '').trim()
  const prenomCap = prenom ? prenom.charAt(0).toUpperCase() + prenom.slice(1).toLowerCase() : ''
  const complet = `${nom} ${prenomCap}`.trim()
  return complet || 'Nouveau Patient'
}

const calculerCouleurSolde = (solde = 0) => {
  if (solde > 0.001) return 'var(--c-success)'
  if (solde < -0.001) return 'var(--c-danger)'
  return 'var(--c-text)'
}

// --- CLASSEMENT ET MODE D'AFFICHAGE (mémorisés sur l'appareil) ---
const { critere: critereTri, sens: sensTri, mode: modeAffichage, colonnes: nombreColonnes } = usePrefsListe('patients')

const patientsTries = computed(() => trierPatients(patients.value, critereTri.value, sensTri.value, formerNomComplet))

const patientsFiltres = computed(() => {
  let liste = patientsTries.value
  if (fileActiveSeule.value) liste = liste.filter(estDansFileActive)
  if (!texteRecherche.value.trim()) return liste
  const query = texteRecherche.value.toLowerCase()
  return liste.filter(p => formerNomComplet(p).toLowerCase().includes(query))
})



const selectionnerPatient = (p) => {
  instantaneBrouillon = null
  verrouillageMaj = true
  modeGrandesNotes.value = false
  patientSelectionne.value = p

  if (p.dateNaissance && p.dateNaissance.includes('-')) {
    const [a, m, j] = p.dateNaissance.split('-')
    jourNaissance.value = j ? j.padStart(2, '0') : ''
    moisNaissance.value = m ? m.padStart(2, '0') : ''
    anneeNaissance.value = a || ''
  } else if (p.dateNaissance && p.dateNaissance.includes('/')) {
    const [j, m, a] = p.dateNaissance.split('/')
    jourNaissance.value = j ? j.padStart(2, '0') : ''
    moisNaissance.value = m ? m.padStart(2, '0') : ''
    anneeNaissance.value = a || ''
  } else {
    jourNaissance.value = ''
    moisNaissance.value = ''
    anneeNaissance.value = ''
  }

  Object.assign(form, {
    id: p.id,
    nom: p.nom || '',
    prenom: p.prenom || '',
    dateNaissance: p.dateNaissance || '',
    tarifParDefaut: p.tarifParDefaut ?? 60.0,
    fileActive: estDansFileActive(p),
    datePremierRdv: p.datePremierRdv || new Date().toISOString().slice(0, 10),
    adresseLigne1: p.adresseLigne1 || '',
    adresseLigne2: p.adresseLigne2 || '',
    email: p.email || '',
    telephone: p.telephone || '',
    notes: p.notes || ''
  })

  nextTick(() => {
    verrouillageMaj = false
  })
}

const fermerDetail = () => {
  instantaneBrouillon = null
  patientSelectionne.value = null
  modeGrandesNotes.value = false
}

// Nouvelle fiche « brouillon » : elle n'existe pas en base tant que rien n'a été modifié.
let instantaneBrouillon = null // état du formulaire à l'ouverture, pour détecter la première modification
let creationEnCours = false

const etatFormulaire = () => JSON.stringify(form)

// Mise à jour automatique en base de données
watch(form, async (nouveauForm) => {
  if (verrouillageMaj) return

  // Fiche brouillon : première modification => la fiche est réellement créée
  if (!nouveauForm.id) {
    if (!instantaneBrouillon || creationEnCours) return
    if (etatFormulaire() === instantaneBrouillon) return
    creationEnCours = true
    try {
      const newId = await db.patients.add({
        projectId: props.projectId,
        numero: patients.value.length + 1,
        dateCreation: Date.now(),
        ...payloadDepuisFormulaire(nouveauForm)
      })
      instantaneBrouillon = null
      await chargerDonnees()
      const cree = patients.value.find(p => p.id === newId)
      // L'identifiant fait passer au mode « mise à jour » (le watch se redéclenche et enregistre
      // aussi ce qui a été saisi pendant la création)
      // (sauf si la fenêtre a été fermée entre-temps : on ne la rouvre pas)
      if (cree && patientSelectionne.value?.brouillon) patientSelectionne.value = cree
      form.id = newId
    } finally {
      creationEnCours = false
    }
    return
  }

  const payload = payloadDepuisFormulaire(nouveauForm)

  await db.patients.update(nouveauForm.id, payload)

  const idx = patients.value.findIndex(p => p.id === nouveauForm.id)
  if (idx !== -1) {
    const updated = { ...patients.value[idx], ...payload, updatedAt: Date.now() }
    updated.solde = calculerSoldePatient(updated.id, updated.tarifParDefaut)
    patients.value[idx] = updated
  }
}, { deep: true })

const payloadDepuisFormulaire = (nouveauForm) => ({
  nom: nouveauForm.nom,
  prenom: nouveauForm.prenom,
  dateNaissance: nouveauForm.dateNaissance,
  tarifParDefaut: Number(nouveauForm.tarifParDefaut) || 0,
  fileActive: !!nouveauForm.fileActive,
  datePremierRdv: nouveauForm.datePremierRdv,
  adresseLigne1: nouveauForm.adresseLigne1,
  adresseLigne2: nouveauForm.adresseLigne2,
  email: nouveauForm.email,
  telephone: nouveauForm.telephone,
  notes: nouveauForm.notes
})

// « Nouveau Patient » ouvre une fiche vierge SANS l'enregistrer : elle n'est créée qu'à la première modification.
// Fermée sans rien changer, elle ne laisse aucune trace.
const ajouterPatient = () => {
  verrouillageMaj = true
  modeGrandesNotes.value = false
  jourNaissance.value = ''
  moisNaissance.value = ''
  anneeNaissance.value = ''

  Object.assign(form, {
    id: null,
    nom: '',
    prenom: '',
    dateNaissance: '',
    tarifParDefaut: 60.0,
    fileActive: true, // cochée par défaut à la création
    datePremierRdv: new Date().toISOString().slice(0, 10),
    adresseLigne1: '',
    adresseLigne2: '',
    email: '',
    telephone: '',
    notes: ''
  })
  instantaneBrouillon = etatFormulaire()
  patientSelectionne.value = { id: null, brouillon: true }

  nextTick(() => {
    verrouillageMaj = false
  })
}

const demanderSuppression = (p) => {
  patientASupprimer.value = p
}

// Depuis la fiche ouverte : même fenêtre de confirmation que la corbeille de la liste
const demanderSuppressionFiche = () => {
  if (!form.id) return
  patientASupprimer.value = { id: form.id, nom: form.nom, prenom: form.prenom }
}

const confirmerSuppression = async () => {
  if (!patientASupprimer.value) return
  const id = patientASupprimer.value.id
  if (patientSelectionne.value?.id === id) {
    fermerDetail()
  }
  if (form.id === id) form.id = null // plus de sauvegarde automatique vers une fiche supprimée

  // Les séances du patient sont conservées. On y garde son nom pour que la liste des séances
  // puisse l'afficher en rayé une fois la fiche détruite.
  const nomArchive = formerNomComplet(patientASupprimer.value)
  const seancesDuPatient = (await db.seances.toArray()).filter(s => String(s.patientId) === String(id))
  for (const s of seancesDuPatient) {
    await db.seances.update(s.id, { patientNomArchive: nomArchive })
  }

  await db.patients.delete(id)
  patientASupprimer.value = null
  await chargerDonnees()
}

// --- CALCUL DE L'AFFICHAGE FINANCIER DANS LE FORMULAIRE ---
const soldeForm = computed(() => {
  return calculerSoldePatient(form.id, form.tarifParDefaut)
})

const couleurSoldeForm = computed(() => calculerCouleurSolde(soldeForm.value))

const formaterMontant = (valeur) => {
  return valeur.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
}

const texteSoldeForm = computed(() => {
  const s = soldeForm.value
  if (s > 0.001) return `${formaterMontant(s)} (avance)`
  if (s < -0.001) return `${formaterMontant(Math.abs(s))} (dû)`
  return '0,00 € (Équilibre)'
})

watch(() => props.projectId, () => {
  fermerDetail()
  chargerDonnees()
})

onMounted(() => {
  chargerDonnees()
})
</script>

<style scoped>
/* Compteur discret, sous la barre supérieure */
.compteur-discret {
  margin: -6px 4px 6px;
  height: 18px;
  line-height: 18px;
  font-size: 12px;
  color: var(--c-faint);
  text-align: right;
}

.patients-main-container {
  display: flex;
  flex-direction: column;
  height: calc(100vh - 110px - 24px); /* 24 px = compteur */
  background: var(--c-surface);
  border-radius: 12px;
  border: 1px solid var(--c-border);
  overflow: hidden;
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
}

.patients-top-bar {
  padding: 12px 16px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-bottom: 1px solid var(--c-border);
  background: var(--c-page);
  flex-shrink: 0;
}

.patients-top-row {
  display: flex;
  gap: 12px;
}

.search-input {
  flex: 1;
  padding: 10px 14px;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  font-size: 15px;
  outline: none;
  background: var(--c-surface);
}

.search-input:focus {
  border-color: #2563eb;
}

.btn-add-patient {
  padding: 10px 20px;
  background-color: #2563eb;
  color: white;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  font-size: 15px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: background 0.15s;
  flex-shrink: 0;
}

.btn-add-patient:hover {
  background-color: #1d4ed8;
}

.patients-grid.mode-liste {
  grid-template-columns: 1fr;
  gap: 6px;
  padding: 12px 20px;
}

/* Nombre de colonnes forcé (1 à 3), en cartes comme en liste (placé après .mode-liste pour l'emporter) */
.patients-grid.patients-grid {
  grid-template-columns: repeat(var(--nb-colonnes, 1), minmax(0, 1fr));
}

.patients-grid .patient-card-info {
  min-width: 0;
}

.patients-grid .patient-name,
.patients-grid .patient-tarif {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.patient-card-item.item-liste {
  padding: 8px 14px;
  border-radius: 8px;
  box-shadow: none;
}

.patient-card-item.item-liste:hover {
  transform: none;
}

.patient-card-item.item-liste .patient-name {
  font-size: 15px;
  font-weight: 600;
}

.patients-grid {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
  align-content: start;
}

.patient-card-item {
  padding: 16px;
  border: 1px solid var(--c-border);
  border-radius: 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  cursor: pointer;
  background: var(--c-surface);
  transition: all 0.15s ease;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
}

.patient-card-item:hover {
  border-color: #2563eb;
  background-color: var(--c-page);
  transform: translateY(-2px);
  box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);
}

.patient-card-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.patient-name {
  font-size: 16px;
  font-weight: 700;
}

.patient-tarif {
  font-size: 13px;
  color: var(--c-muted);
}

.btn-trash {
  background: none;
  border: none;
  cursor: pointer;
  opacity: 0.5;
  padding: 8px;
  font-size: 16px;
  transition: opacity 0.15s;
}

.btn-trash:hover {
  opacity: 1;
}

.empty-list-text {
  grid-column: 1 / -1;
  padding: 40px;
  text-align: center;
  color: var(--c-faint);
  font-size: 15px;
}

/* Modal */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
  backdrop-filter: blur(2px);
}

.patient-modal-box {
  background: var(--c-surface);
  width: 90%;
  max-width: 600px;
  max-height: 85vh;
  border-radius: 12px;
  box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.15);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  transition: max-width 0.2s ease, height 0.2s ease;
}

.patient-modal-box.modal-expanded {
  max-width: 850px;
  height: 80vh;
}

.modal-header {
  padding: 16px 20px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid var(--c-border);
  background: var(--c-page);
}

.modal-header h3 {
  font-size: 18px;
  color: var(--c-text-strong);
  margin: 0;
}

.header-with-back {
  display: flex;
  align-items: center;
  gap: 12px;
}

.btn-back {
  background: var(--c-surface);
  border: 1px solid var(--c-border-strong);
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-2);
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s;
}

.btn-back:hover {
  background: var(--c-hover);
  border-color: #94a3b8;
  color: var(--c-text-strong);
}

.btn-close {
  background: none;
  border: none;
  font-size: 18px;
  cursor: pointer;
  color: var(--c-muted);
  padding: 4px;
}

.btn-close:hover {
  color: var(--c-text-strong);
}

.modal-body-scroll {
  padding: 20px;
  overflow-y: auto;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.modal-body-expanded {
  padding: 20px;
  flex: 1;
  display: flex;
  flex-direction: column;
}

.textarea-expanded {
  flex: 1;
  width: 100%;
  height: 100%;
  min-height: 300px;
  font-size: 15px;
  line-height: 1.6;
  padding: 14px;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  resize: vertical;
}

.form-section {
  border: 1px solid var(--c-border);
  border-radius: 8px;
  padding: 14px;
  margin-bottom: 14px;
  background: var(--c-page-2);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.form-section legend {
  font-weight: 700;
  font-size: 13px;
  color: var(--c-text-2);
  padding: 0 6px;
  background: var(--c-page-2);
}

.legend-clickable {
  cursor: pointer;
  user-select: none;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  transition: color 0.15s, transform 0.1s;
}

.legend-clickable:hover {
  color: var(--c-link);
  text-decoration: underline;
}

.legend-clickable:active {
  transform: scale(0.97);
}

.form-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.form-row label {
  font-size: 14px;
  font-weight: 500;
  color: var(--c-text-3);
  width: 160px;
  flex-shrink: 0;
  padding-top: 8px;
}

.form-input {
  flex: 1;
  padding: 8px 12px;
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  font-size: 14px;
  background: var(--c-surface);
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
}

.form-input:focus {
  border-color: #2563eb;
}

.date-selects-container {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.date-selects {
  display: flex;
  gap: 8px;
  width: 100%;
}
.select-field {
  flex: 1;
  padding: 8px 6px;
  cursor: pointer;
}

.montant-stepper-container {
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 150px; /* Réduit pour ne pas déborder de la fenêtre */
  width: 100%;
}

/* Boutons tactiles compacts mais confortables */
.btn-step-side {
  background: var(--c-hover);
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  width: 34px;
  height: 34px;
  font-size: 15px;
  font-weight: bold;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--c-text-2);
  transition: background 0.15s, border-color 0.15s;
  flex-shrink: 0;
}

.btn-step-side:hover {
  background: var(--c-track);
  border-color: #94a3b8;
  color: var(--c-text-strong);
}

.btn-step-side:active {
  background: #cbd5e1;
}

/* Input réduit et centré */
.number-input-centered {
  text-align: center;
  font-weight: 600;
  width: 60px; /* Force une taille compacte au milieu */
  padding: 6px 4px;
  -webkit-appearance: none;
  appearance: none;
  -moz-appearance: textfield;
}

.number-input-centered::-webkit-outer-spin-button,
.number-input-centered::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.number-input-centered::-webkit-outer-spin-button,
.number-input-centered::-webkit-inner-spin-button {
  -webkit-appearance: none;
  margin: 0;
}

.btn-step {
  background: var(--c-hover);
  border: 1px solid var(--c-border-strong);
  border-radius: 3px;
  width: 20px;
  height: 13px;
  font-size: 7px;
  line-height: 1;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--c-text-3);
  padding: 0;
}

.btn-step:hover {
  background: var(--c-track);
  color: var(--c-text-strong);
}

.input-with-action-container {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.input-with-action {
  display: flex;
  gap: 8px;
  width: 100%;
}

.btn-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 0.15s, border-color 0.15s;
}

.btn-mail {
  background-color: var(--c-tint-sky-2);
  color: var(--c-sky-text);
  border: 1px solid var(--c-bd-sky);
}

.btn-mail:hover {
  background-color: var(--c-bd-sky);
}

.btn-call {
  background-color: var(--c-tint-green-2);
  color: var(--c-success-2);
  border: 1px solid var(--c-bd-green);
}

.btn-call:hover {
  background-color: var(--c-bd-green);
}

.input-error {
  border-color: #ef4444 !important;
  background-color: var(--c-tint-red);
}

.error-msg {
  font-size: 12px;
  color: var(--c-danger-2);
  margin: 2px 0 0 0;
  font-weight: 500;
}

.form-textarea {
  width: 100%;
  padding: 10px;
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  font-size: 14px;
  background: var(--c-surface);
  resize: vertical;
  outline: none;
}

.form-textarea:focus {
  border-color: #2563eb;
}

/* SECTION FINANCIÈRE SIMPLIFIÉE */
.financial-section {
  background: var(--c-tint-green);
  border-color: var(--c-bd-green);
}

.financial-section legend {
  background: var(--c-tint-green);
  color: var(--c-tx-green);
}

.financial-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 14px;
  color: var(--c-text-2);
  font-weight: 500;
}

.modal-footer {
  padding: 14px 20px;
  border-top: 1px solid var(--c-border);
  background: var(--c-page);
  display: flex;
  justify-content: flex-end;
}

/* Patient sorti de la file active : légèrement estompé dans les listes */
.patient-card-item.hors-file-active {
  opacity: 0.3;
}

.case-file-active {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  padding-top: 6px;
  font-size: 14px;
  color: var(--c-text);
}

.case-file-active input[type="checkbox"] {
  width: 22px;
  height: 22px;
  accent-color: var(--c-success-2);
  cursor: pointer;
}

.case-file-active span {
  cursor: pointer;
}

/* Vert « file active » : intitulé, case et état « dans la file active » */
.form-row label.label-file-active {
  color: var(--c-success-2);
  font-weight: 600;
}

.case-file-active span.etat-actif {
  color: var(--c-success-2);
}

.modal-footer-split {
  justify-content: space-between;
  align-items: center;
}

.btn-supprimer-fiche {
  padding: 8px 14px;
  background: transparent;
  color: var(--c-danger);
  border: 1px solid var(--c-danger);
  border-radius: 6px;
  font-size: 14px;
  cursor: pointer;
}

.btn-supprimer-fiche:hover {
  background: var(--c-danger);
  color: white;
}

.btn-primary {
  padding: 8px 18px;
  background-color: #2563eb;
  color: white;
  border: none;
  border-radius: 6px;
  font-weight: 600;
  cursor: pointer;
  font-size: 14px;
}

.btn-primary:hover {
  background-color: #1d4ed8;
}

/* Delete Modal */
.modal-box-delete {
  background: var(--c-surface);
  padding: 24px;
  border-radius: 12px;
  max-width: 400px;
  width: 90%;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.15);
}

.modal-box-delete h3 {
  margin-bottom: 10px;
}

.modal-box-delete p {
  font-size: 14px;
  color: var(--c-text-3);
  margin-bottom: 20px;
}

.modal-box-delete p.note-suppression {
  font-size: 13px;
  line-height: 1.45;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--c-page);
  border: 1px solid var(--c-border);
  color: var(--c-text-2);
}

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.btn-cancel {
  padding: 8px 16px;
  border: 1px solid var(--c-border-strong);
  background: var(--c-surface);
  border-radius: 6px;
  cursor: pointer;
}

.btn-confirm-delete {
  padding: 8px 16px;
  background: #ef4444;
  color: white;
  border: none;
  border-radius: 6px;
  cursor: pointer;
}
</style>