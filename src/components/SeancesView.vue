<template>
  <LigneContexte>
    {{ seancesAffichees.length }} séance{{ seancesAffichees.length > 1 ? 's' : '' }}
  </LigneContexte>
  <div class="seances-container">
    <!-- EN-TÊTE : recherche, bascule de vue et colonnes à gauche ; nom de la vue à droite -->
    <div class="seances-header-bar">
        <button
          type="button"
          :class="['btn-outil', { actif: rechercheOuverte }]"
          :aria-pressed="rechercheOuverte"
          @click="basculerRecherche"
        >🔍 Recherche patient</button>
        <!-- Le bouton annonce la vue vers laquelle il mène -->
        <button
          type="button"
          class="btn-outil"
          @click="modeAffichage = compact ? 'detail' : 'compact'"
        >{{ compact ? '☰ Vue détaillée' : '▤ Vue compacte' }}</button>
        <button
          type="button"
          class="btn-outil"
          :disabled="!compact"
          @click="nombreColonnes = nombreColonnes % 3 + 1"
          :title="compact ? 'Changer le nombre de colonnes (1, 2 ou 3)' : 'Disponible en vue compacte'"
        >⫴ {{ nombreColonnes }} colonne{{ nombreColonnes > 1 ? 's' : '' }}</button>
      <strong class="titre-vue">{{ compact ? 'Vue compacte' : 'Vue détaillée' }}</strong>
    </div>

    <!-- RECHERCHE PAR NOM (plusieurs patients : les séparer par « ; ») -->
    <div v-if="rechercheOuverte" class="recherche-bar">
      <input
        ref="champRecherche"
        v-model="texteRecherche"
        type="search"
        class="champ-recherche"
        placeholder="Nom du patient — plusieurs noms : séparez-les par ;"
        aria-label="Rechercher un ou plusieurs patients"
      />
    </div>

    <BoutonAjouter libelle="Nouvelle séance" @click="ouvrirModalAjout" />

    <!-- BANDEAU DES FILTRES TEMPORELS -->
    <div class="period-filters-bar">
      <button
        type="button"
        :class="['btn-filter-period', { active: plageActive }]"
        @click="calendrierOuvert = true"
        title="Choisir une date ou une plage de dates"
      >{{ plageActive ? libellePlage : '📅 Dates' }}</button>
      <button v-if="plageActive" type="button" class="btn-effacer-plage" @click="effacerPlage" title="Effacer les dates">✕</button>

      <span class="separateur" aria-hidden="true"></span>

      <button 
        v-for="f in filtresTemporels" 
        :key="f.id"
        :class="['btn-filter-period', { active: !plageActive && filtreTemporelActuel === f.id }]"
        :title="f.id === obtenirTrimestreActuelId() ? 'Trimestre en cours' : ''"
        @click="changerFiltreTemporel(f.id)"
      >
        {{ f.label }}<span v-if="f.id === obtenirTrimestreActuelId()" class="point-en-cours"></span>
      </button>

      <span class="separateur" aria-hidden="true"></span>

      <select
        :value="!plageActive && filtreTemporelActuel === 'mois' ? moisChoisi : ''"
        :class="['btn-filter-period', { active: !plageActive && filtreTemporelActuel === 'mois' }]"
        :aria-label="`Choisir un mois de ${annee}`"
        @change="choisirMois($event.target.value)"
      >
        <option value="" disabled>Mois</option>
        <option v-for="(nom, i) in NOMS_MOIS" :key="nom" :value="i + 1">{{ nom }}</option>
      </select>
      <button
        type="button"
        :class="['btn-filter-period', { active: !plageActive && filtreTemporelActuel === 'recentes' }]"
        title="Les 2 dernières semaines"
        @click="changerFiltreTemporel('recentes')"
      >Récentes</button>

      <!-- Déploie / replie le bandeau de tri (de la vue en cours) -->
      <button
        type="button"
        class="btn-deployer-tri"
        :class="{ 'filtre-cache': filtreCache }"
        :aria-expanded="triDeploye"
        :title="triDeploye ? 'Masquer le bandeau de tri' : (filtreCache ? 'Un filtre est actif : afficher le bandeau de tri' : 'Afficher le bandeau de tri')"
        @click="triDeploye = !triDeploye"
      >{{ triDeploye ? '−' : '+' }}</button>
    </div>

    <!-- TRI ET FILTRE DE LA VUE COMPACTE -->
    <div v-if="compact && triDeploye" class="compact-bar">
      <label class="groupe-tri">
        <span>Trier par</span>
        <select v-model="triCompact" class="btn-outil">
          <option value="date">Date</option>
          <option value="patient">Patient</option>
        </select>
      </label>
      <button
        type="button"
        class="btn-outil btn-sens"
        :title="sensCompact === 'asc' ? 'Ordre croissant (cliquer pour inverser)' : 'Ordre décroissant (cliquer pour inverser)'"
        :aria-label="sensCompact === 'asc' ? 'Ordre croissant' : 'Ordre décroissant'"
        @click="sensCompact = sensCompact === 'asc' ? 'desc' : 'asc'"
      >
        {{ sensCompact === 'asc' ? '▲' : '▼' }}
      </button>
      <div class="groupe-affichage filtres-situation" role="group" aria-label="Situation de la séance">
        <button
          v-for="f in FILTRES_SITUATION"
          :key="f.id"
          type="button"
          :class="['btn-outil', f.id, { actif: filtreSituation === f.id }]"
          @click="filtreSituation = f.id"
        >{{ f.label }}</button>
      </div>
    </div>

    <!-- TABLEAU DES SÉANCES -->
    <div class="table-wrapper">
      <div v-if="seancesAffichees.length === 0" class="empty-state">
        <div class="empty-icon">📅</div>
        <h3>{{ texteRecherche.trim() ? 'Aucune séance pour cette recherche sur la période' : 'Aucune séance pour cette période' }}</h3>
      </div>

      <!-- Vue compacte : nom (prénom abrégé) et date -->
      <div v-else-if="compact" class="grille-compacte" :style="{ '--nb-colonnes': nombreColonnes }">
        <button
          v-for="s in seancesAffichees"
          :key="s.id"
          type="button"
          class="ligne-compacte"
          @click="ouvrirModalEditer(s)"
        >
          <NomAjuste
            class="nom-compact"
            :class="[s.situation, { 'patient-supprime': s.patientSupprime }]"
            :complet="s.patientNom"
            :court="s.nomCourt"
          />
          <span class="date-compacte">{{ formerDate(s.date) }}</span>
        </button>
      </div>

      <table v-else class="seances-table">
        <thead v-show="triDeploye">
          <tr>
            <th @click="basculerTri('patient')" class="th-sortable col-patient">
              Patient <span class="sort-arrow" v-if="colonneTriActuelle === 'patient'">{{ triAscendant ? '▲' : '▼' }}</span>
            </th>
            <th @click="basculerTri('date')" class="th-sortable col-date">
              Date <span class="sort-arrow" v-if="colonneTriActuelle === 'date'">{{ triAscendant ? '▲' : '▼' }}</span>
            </th>
            <th @click="basculerTri('moyenPaiement')" class="th-sortable col-payement">
              Paiement <span class="sort-arrow" v-if="colonneTriActuelle === 'moyenPaiement'">{{ triAscendant ? '▲' : '▼' }}</span>
            </th>
            <th @click="basculerTri('tarifConvenu')" class="th-sortable text-right col-tarif">
              Tarif <span class="sort-arrow" v-if="colonneTriActuelle === 'tarifConvenu'">{{ triAscendant ? '▲' : '▼' }}</span>
            </th>
            <th @click="basculerTri('montant')" class="th-sortable text-right col-montant">
              Montant <span class="sort-arrow" v-if="colonneTriActuelle === 'montant'">{{ triAscendant ? '▲' : '▼' }}</span>
            </th>
            <th @click="basculerTri('voyantCouleur')" class="th-sortable text-center col-voyant">
              ● <span class="sort-arrow" v-if="colonneTriActuelle === 'voyantCouleur'">{{ triAscendant ? '▲' : '▼' }}</span>
            </th>
            <th class="col-actions"></th>
          </tr>
        </thead>
        <tbody>
          <tr 
            v-for="s in seancesAffichees" 
            :key="s.id" 
            class="tr-seance"
          >
            <td class="td-patient" @click="ouvrirModalEditer(s)">
              <strong :class="{ 'unassigned-patient': !s.patientId, 'patient-supprime': s.patientSupprime }">{{ s.patientNom }}</strong>
            </td>
            <td class="td-date" @click="ouvrirModalEditer(s)">{{ formerDate(s.date) }}</td>
            <td class="td-payement" @click="ouvrirModalEditer(s)">
              <div class="pay-info">
                <span class="pay-moyen">{{ s.moyenPaiement || 'CB' }}</span>
                <span class="pay-trimestre">{{ s.chaineTrimestre }}</span>
              </div>
            </td>
            <td class="td-tarif text-right" @click="ouvrirModalEditer(s)">{{ s.tarifConvenu.toFixed(2) }} €</td>
            <td class="td-montant text-right" @click="ouvrirModalEditer(s)"><strong>{{ s.montant.toFixed(2) }} €</strong></td>
            <td class="td-voyant text-center" @click="ouvrirModalEditer(s)">
              <span class="status-dot" :style="{ backgroundColor: s.couleurVoyant }"></span>
            </td>
            <td class="td-actions" @click.stop>
              <button @click="ouvrirModalEditer(s)" class="btn-edit-row" title="Modifier">✏️</button>
              <button @click="demanderSuppression(s)" class="btn-trash-row" title="Supprimer">🗑️</button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- PIED DE PAGE : STATISTIQUES -->
    <footer class="stats-footer">
      <div class="stat-item">Séances : <strong>{{ seancesAffichees.length }}</strong></div>
      <div class="stat-separator">•</div>
      <div class="stat-item">Patients : <strong>{{ nombrePatientsDifferents }}</strong></div>
      <div class="stat-spacer"></div>
      <label v-if="projetDeLAnnee" class="case-trimestre">
        <input type="checkbox" v-model="trimestreEnCoursActif" @change="basculerTrimestreEnCours" />
        Trimestre en cours
      </label>
      <div class="stat-total">Total : <strong>{{ totalMontantFiltre.toFixed(2) }} €</strong></div>
    </footer>

    <CalendrierPlage
      v-if="calendrierOuvert"
      :debut="dateDebut"
      :fin="dateFin"
      :dates-marquees="joursAvecSeance"
      :repere="projetDeLAnnee ? '' : dateParDefaut()"
      @appliquer="appliquerPlage"
      @fermer="calendrierOuvert = false"
    />

    <!-- MODAL : FEUILLE AJOUT / ÉDITION -->
    <div v-if="afficherModal" class="modal-backdrop" @mousedown.self="fermerModal">
      <div class="modal-box">
        <h3>{{ seanceEnEdition ? 'Éditer la Séance' : 'Nouvelle Séance' }}</h3>

        <form @submit.prevent="soumettreFormulaire" class="modal-form">
          <div class="form-group">
            <label>Patient associé</label>
            <select v-model="form.patientId" class="form-input" @change="surChangementPatient">
              <option :value="null">— Aucun patient attribué —</option>
              <option v-for="p in patients" :key="p.id" :value="p.id">
                {{ formerNomPatient(p) }}
              </option>
            </select>
          </div>

          <div class="form-group">
            <label>Date de la séance</label>
            <input v-model="form.date" type="date" required class="form-input" />
            <p v-if="dateHorsAnnee" class="avertissement-annee" role="alert">
              ⚠️ Ce projet porte sur {{ annee }} : à cette date, la séance ne comptera pas dans ses totaux de l'année.
            </p>
          </div>

          <div class="form-group">
            <label>Moyen de paiement</label>
            <select v-model="form.moyenPaiement" class="form-input">
              <option v-for="moyen in moyensPaiement" :key="moyen" :value="moyen">
                {{ moyen }}
              </option>
            </select>
          </div>

          <!-- Tarif de la séance avec flèches tactiles -10 / +10 -->
          <div class="form-group">
            <label>Tarif de la séance (€)</label>
            <div class="montant-stepper-container">
              <button type="button" class="btn-step-side" @click="ajusterTarifSeance(-10)" title="-10">-</button>
              <input 
                v-model.number="form.tarif" 
                type="number" 
                step="1" 
                min="0"
                required 
                class="form-input text-center number-input-centered" 
              />
              <button type="button" class="btn-step-side" @click="ajusterTarifSeance(10)" title="+10">+</button>
            </div>
          </div>

          <!-- Montant payé avec flèches tactiles -10 / +10 -->
          <div class="form-group">
            <label>Montant payé (€)</label>
            <div class="montant-stepper-container">
              <button type="button" class="btn-step-side" @click="ajusterMontant(-10)" title="-10">-</button>
              <input 
                v-model.number="form.montant" 
                type="number" 
                step="1" 
                min="0"
                required 
                class="form-input text-center number-input-centered" 
              />
              <button type="button" class="btn-step-side" @click="ajusterMontant(10)" title="+10">+</button>
            </div>
          </div>

          <!-- Notes : la zone grandit avec le texte saisi -->
          <div class="form-group">
            <label>Notes</label>
            <textarea
              ref="notesRef"
              v-model="form.notes"
              rows="2"
              placeholder="Notes sur la séance…"
              class="form-input notes-textarea"
              @input="ajusterHauteurNotes"
            ></textarea>
          </div>

          <div class="modal-actions">
            <button type="button" @click="fermerModal" class="btn-cancel">Annuler</button>
            <button type="submit" class="btn-save">
              {{ seanceEnEdition ? 'Modifier' : 'Enregistrer' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- DIALOGUE CONFIRMATION MODIFICATION -->
    <div v-if="afficherConfirmationModification" class="modal-backdrop" @mousedown.self="afficherConfirmationModification = false">
      <div class="modal-box">
        <h3>Modifier la séance ?</h3>
        <p>Voulez-vous enregistrer les modifications apportées à cette séance ?</p>
        <div class="modal-actions">
          <button @click="afficherConfirmationModification = false" class="btn-cancel">Annuler</button>
          <button @click="confirmerModification" class="btn-save">Valider la modification</button>
        </div>
      </div>
    </div>

    <!-- DIALOGUE CONFIRMATION SUPPRESSION -->
    <div v-if="seanceASupprimer" class="modal-backdrop" @mousedown.self="seanceASupprimer = null">
      <div class="modal-box">
        <h3>Supprimer la séance ?</h3>
        <p>Êtes-vous sûr de vouloir supprimer cette séance du <strong>{{ formerDate(seanceASupprimer.date) }}</strong> ?</p>
        <div class="modal-actions">
          <button @click="seanceASupprimer = null" class="btn-cancel">Annuler</button>
          <button @click="confirmerSuppression" class="btn-confirm-delete">Supprimer</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, computed, watch, onMounted, nextTick } from 'vue'
import { db } from '../db.js'
import LigneContexte from './LigneContexte.vue'
import BoutonAjouter from './BoutonAjouter.vue'
import CalendrierPlage from './CalendrierPlage.vue'
import NomAjuste from './NomAjuste.vue'
import { fileActiveSeule, estDansFileActive } from '../listePatients.js'
import { nomAbrege, abregerNomComplet, situation, dansLaPlage, correspondRecherche, plageRecente } from '../seances.js'

// 1. Déclaration de la prop projectId transmise par le composant parent
const props = defineProps({
  projectId: {
    type: [Number, String],
    required: true
  },
  annee: { // année du projet actif
    type: Number,
    default: () => new Date().getFullYear()
  }
})

const patients = ref([])
const seances = ref([])

// Année du projet : s'il s'agit d'une autre année que celle en cours, la notion de
// « trimestre en cours » n'a pas de sens, on affiche toute l'année
const anneeDuJour = new Date().getFullYear()
const projetDeLAnnee = props.annee === anneeDuJour

// Par défaut, coché donc positionné sur le trimestre en cours
const trimestreEnCoursActif = ref(projetDeLAnnee)

// Fonction utilitaire pour déterminer l'ID du trimestre actuel (ex: 'trimestre2')
const obtenirTrimestreActuelId = () => {
  if (!projetDeLAnnee) return null
  const mois = new Date().getMonth() + 1
  if (mois <= 3) return 'trimestre1'
  if (mois <= 6) return 'trimestre2'
  if (mois <= 9) return 'trimestre3'
  return 'trimestre4'
}

const filtreTemporelActuel = ref(obtenirTrimestreActuelId() || 'annee')

// --- Mode d'affichage, colonnes et tri de la vue compacte (mémorisés sur l'appareil) ---
const lirePref = (cle, valides, defaut) => {
  try {
    const v = localStorage.getItem(cle)
    return valides.includes(v) ? v : defaut
  } catch { return defaut }
}
const modeAffichage = ref(lirePref('seances_affichage', ['detail', 'compact'], 'compact'))
const nombreColonnes = ref(Number(lirePref('seances_nb_colonnes', ['1', '2', '3'], '1')))
const triCompact = ref(lirePref('seances_tri', ['date', 'patient'], 'date'))
const sensCompact = ref(lirePref('seances_sens', ['asc', 'desc'], 'desc'))
const compact = computed(() => modeAffichage.value === 'compact')
watch([modeAffichage, nombreColonnes, triCompact, sensCompact], () => {
  try {
    localStorage.setItem('seances_affichage', modeAffichage.value)
    localStorage.setItem('seances_nb_colonnes', String(nombreColonnes.value))
    localStorage.setItem('seances_tri', triCompact.value)
    localStorage.setItem('seances_sens', sensCompact.value)
  } catch { /* stockage indisponible */ }
})

const FILTRES_SITUATION = [
  { id: 'tous', label: 'Tous' },
  { id: 'du', label: 'Montant dû' },
  { id: 'avance', label: 'En avance' },
  { id: 'equilibre', label: "À l'équilibre" }
]
const filtreSituation = ref('tous')

// Bandeau de tri : replié par défaut. Replié, un point signale qu'un filtre masque des séances.
const triDeploye = ref(false)
const filtreCache = computed(() => !triDeploye.value && compact.value && filtreSituation.value !== 'tous')

// --- Recherche par nom : refermer le champ annule le filtre ---
const rechercheOuverte = ref(false)
const texteRecherche = ref('')
const champRecherche = ref(null)
const basculerRecherche = async () => {
  rechercheOuverte.value = !rechercheOuverte.value
  if (!rechercheOuverte.value) {
    texteRecherche.value = ''
    return
  }
  await nextTick()
  champRecherche.value?.focus()
}

// --- Date ou plage de dates choisie au calendrier (remplace alors Année / Trim.) ---
const calendrierOuvert = ref(false)
const dateDebut = ref('')
const dateFin = ref('')
const plageActive = computed(() => !!dateDebut.value)
// « 04/12 » pour l'année du projet, « 04/12/25 » sinon (la ligne des périodes doit rester courte)
const dateCourte = (iso) => {
  const [annee, mois, jour] = iso.split('-')
  return Number(annee) === props.annee ? `${jour}/${mois}` : `${jour}/${mois}/${annee.slice(2)}`
}
const libellePlage = computed(() => {
  if (!plageActive.value) return ''
  return dateFin.value ? `${dateCourte(dateDebut.value)}–${dateCourte(dateFin.value)}` : dateCourte(dateDebut.value)
})
const appliquerPlage = ({ debut, fin }) => {
  calendrierOuvert.value = false
  if (!debut) return effacerPlage()
  dateDebut.value = debut
  dateFin.value = fin
  trimestreEnCoursActif.value = false
}
const effacerPlage = () => {
  dateDebut.value = ''
  dateFin.value = ''
  trimestreEnCoursActif.value = filtreTemporelActuel.value === obtenirTrimestreActuelId()
}
const colonneTriActuelle = ref('date')
const triAscendant = ref(false)

const afficherModal = ref(false)
const afficherConfirmationModification = ref(false)
const seanceEnEdition = ref(null)
const seanceASupprimer = ref(null)

const moyensPaiement = ['CB', 'Espèces', 'Chèque', 'Virement']

const form = reactive({
  patientId: null,
  date: new Date().toISOString().slice(0, 10),
  tarif: 60.0,
  montant: 60.0,
  moyenPaiement: 'CB',
  notes: ''
})

// Zone de notes à hauteur automatique
const notesRef = ref(null)
const ajusterHauteurNotes = () => {
  const el = notesRef.value
  if (!el) return
  el.style.height = 'auto'
  el.style.height = el.scrollHeight + 2 + 'px'
}
// À chaque ouverture de la fenêtre (ou changement de séance), on recalcule la hauteur
watch(afficherModal, async (ouvert) => {
  if (!ouvert) return
  await nextTick()
  ajusterHauteurNotes()
})

const filtresTemporels = [
  { id: 'annee', label: 'Année' },
  { id: 'trimestre1', label: 'Trim 1' },
  { id: 'trimestre2', label: 'Trim 2' },
  { id: 'trimestre3', label: 'Trim 3' },
  { id: 'trimestre4', label: 'Trim 4' }
]

const NOMS_MOIS = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
]
const moisChoisi = ref(projetDeLAnnee ? new Date().getMonth() + 1 : (props.annee < anneeDuJour ? 12 : 1))

// 2. Chargement des données filtrées selon le projet actif
const chargerDonnees = async () => {
  const tousLesPatients = await db.patients.toArray()
  const toutesLesSeances = await db.seances.toArray()

  patients.value = tousLesPatients.filter(p => p.projectId === props.projectId)
  seances.value = toutesLesSeances.filter(s => s.projectId === props.projectId)
}

const formerNomPatient = (p) => {
  if (!p) return '— Aucun patient attribué —'
  const nom = (p.nom || '').trim().toUpperCase()
  const prenom = (p.prenom || '').trim()
  const prenomCap = prenom ? prenom.charAt(0).toUpperCase() + prenom.slice(1).toLowerCase() : ''
  const complet = `${nom} ${prenomCap}`.trim()
  return complet || 'Nouveau Patient'
}

const calculerTrimestre = (dateStr) => {
  if (!dateStr) return 'Trimestre 1'
  const mois = new Date(dateStr).getMonth() + 1
  if (mois <= 3) return 'Trimestre 1'
  if (mois <= 6) return 'Trimestre 2'
  if (mois <= 9) return 'Trimestre 3'
  return 'Trimestre 4'
}

// Gestion de la case à cocher "Trimestre en cours"
const basculerTrimestreEnCours = () => {
  dateDebut.value = ''
  dateFin.value = ''
  if (trimestreEnCoursActif.value) {
    filtreTemporelActuel.value = obtenirTrimestreActuelId()
  } else {
    filtreTemporelActuel.value = 'annee'
  }
}

// Clic manuel sur un bouton de filtre temporel
const changerFiltreTemporel = (id) => {
  dateDebut.value = ''
  dateFin.value = ''
  filtreTemporelActuel.value = id
  // Si l'utilisateur clique sur "Année", on décoche la case "Trimestre en cours"
  if (id === 'annee') {
    trimestreEnCoursActif.value = false
  } else {
    // Si l'utilisateur clique sur un trimestre spécifique, on vérifie si c'est le trimestre en cours
    trimestreEnCoursActif.value = (id === obtenirTrimestreActuelId())
  }
}

const joursAvecSeance = computed(() => new Set(seances.value.map(s => String(s.date || '').slice(0, 10))))

const choisirMois = (valeur) => {
  moisChoisi.value = Number(valeur)
  changerFiltreTemporel('mois')
}

const seancesFiltrees = computed(() => {
  const parId = new Map(patients.value.map(p => [p.id, p]))
  
  return seances.value.filter(s => {
    if (!s.date) return false

    // « File active » cochée : on masque les séances des patients sortis de la file active
    // (les séances sans patient ou d'une fiche détruite restent visibles)
    const patient = parId.get(s.patientId)
    if (fileActiveSeule.value && patient && !estDansFileActive(patient)) return false

    // Date ou plage choisie au calendrier : elle remplace le filtre Année / Trim.
    if (plageActive.value) return dansLaPlage(s.date, dateDebut.value, dateFin.value)

    // « Récentes » : les 2 dernières semaines (y compris à cheval sur deux années)
    if (filtreTemporelActuel.value === 'recentes') {
      const { debut, fin } = plageRecente()
      return dansLaPlage(s.date, debut, fin)
    }

    const d = new Date(s.date)
    const annee = d.getFullYear()
    const mois = d.getMonth() + 1

    if (annee !== props.annee) return false

    switch (filtreTemporelActuel.value) {
      case 'mois': return mois === moisChoisi.value
      case 'trimestre1': return mois >= 1 && mois <= 3
      case 'trimestre2': return mois >= 4 && mois <= 6
      case 'trimestre3': return mois >= 7 && mois <= 9
      case 'trimestre4': return mois >= 10 && mois <= 12
      default: return true
    }
  })
})

const ajusterTarifSeance = (valeur) => {
  let actuel = Number(form.tarif) || 0
  form.tarif = Math.max(0, Number((actuel + valeur).toFixed(2)))
}

const ajusterMontant = (valeur) => {
  let actuel = Number(form.montant) || 0
  form.montant = Math.max(0, Number((actuel + valeur).toFixed(2)))
}

const seancesTriees = computed(() => {
  const enrichies = seancesFiltrees.value.map(s => {
    const patient = patients.value.find(p => p.id === s.patientId)
    const tarifConvenu = Number(s.tarif ?? s.tarifConvenu ?? patient?.tarifParDefaut ?? 0.0)
    const montantPaye = Number(s.montant ?? 0)

    let couleurVoyant = 'var(--c-text)'
    let poidsVoyant = 1
    if (montantPaye < tarifConvenu) {
      couleurVoyant = '#ef4444'
      poidsVoyant = 0
    } else if (montantPaye > tarifConvenu) {
      couleurVoyant = '#22c55e'
      poidsVoyant = 2
    }

    return {
      ...s,
      // Fiche patient détruite : on affiche le nom conservé dans la séance, en rayé
      patientSupprime: !!s.patientId && !patient,
      patientNom: !s.patientId
        ? 'Patient non attribué'
        : (patient ? formerNomPatient(patient) : (s.patientNomArchive || 'Patient supprimé')),
      tarifConvenu,
      couleurVoyant,
      poidsVoyant,
      situation: situation(montantPaye, tarifConvenu),
      nomCourt: !s.patientId
        ? 'Non attribué'
        : (patient ? nomAbrege(patient.nom, patient.prenom) : abregerNomComplet(s.patientNomArchive || 'Patient supprimé')),
      chaineTrimestre: calculerTrimestre(s.date)
    }
  })

  return enrichies.sort((a, b) => {
    let res = 0
    switch (colonneTriActuelle.value) {
      case 'patient':
        res = a.patientNom.localeCompare(b.patientNom)
        break
      case 'date':
        res = new Date(a.date) - new Date(b.date)
        break
      case 'moyenPaiement':
        res = (a.moyenPaiement || '').localeCompare(b.moyenPaiement || '')
        break
      case 'tarifConvenu':
        res = a.tarifConvenu - b.tarifConvenu
        break
      case 'montant':
        res = a.montant - b.montant
        break
      case 'voyantCouleur':
        res = a.poidsVoyant - b.poidsVoyant
        break
    }
    return triAscendant.value ? res : -res
  })
})

// Liste réellement affichée : le tableau détaillé, ou la vue compacte avec son tri et son filtre
const seancesAffichees = computed(() => {
  const trouvees = seancesTriees.value.filter(s => correspondRecherche(s.patientNom, texteRecherche.value))
  if (!compact.value) return trouvees
  const signe = sensCompact.value === 'asc' ? 1 : -1
  const parNom = (a, b) => a.patientNom.localeCompare(b.patientNom, 'fr', { sensitivity: 'base' })
  const parDate = (a, b) => String(a.date).localeCompare(String(b.date))
  return trouvees
    .filter(s => filtreSituation.value === 'tous' || s.situation === filtreSituation.value)
    .sort((a, b) => triCompact.value === 'patient'
      ? signe * parNom(a, b) || parDate(b, a)   // même patient : les plus récentes d'abord
      : signe * parDate(a, b) || parNom(a, b))
})

const basculerTri = (colonne) => {
  if (colonneTriActuelle.value === colonne) {
    triAscendant.value = !triAscendant.value
  } else {
    colonneTriActuelle.value = colonne
    triAscendant.value = true
  }
}

const totalMontantFiltre = computed(() => {
  return seancesAffichees.value.reduce((sum, s) => sum + (Number(s.montant) || 0), 0)
})

const nombrePatientsDifferents = computed(() => {
  const setP = new Set(seancesAffichees.value.filter(s => s.patientId).map(s => s.patientId))
  return setP.size
})

const formerDate = (dateStr) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString('fr-FR')
}

// Date proposée : aujourd'hui, ou la borne de l'année du projet la plus proche
const dateParDefaut = () => {
  if (projetDeLAnnee) return new Date().toISOString().slice(0, 10)
  return props.annee < anneeDuJour ? `${props.annee}-12-31` : `${props.annee}-01-01`
}
const dateHorsAnnee = computed(() => !!form.date && Number(String(form.date).slice(0, 4)) !== props.annee)

const ouvrirModalAjout = () => {
  seanceEnEdition.value = null
  const premierPatient = patients.value[0] || null
  const tarifInitial = premierPatient ? Number(premierPatient.tarifParDefaut ?? 60.0) : 60.0
  Object.assign(form, {
    patientId: premierPatient ? premierPatient.id : null,
    date: dateParDefaut(),
    tarif: tarifInitial,
    montant: tarifInitial,
    moyenPaiement: 'CB',
    notes: ''
  })
  afficherModal.value = true
}

const surChangementPatient = () => {
  if (!seanceEnEdition.value && form.patientId) {
    const patient = patients.value.find(p => p.id === form.patientId)
    if (patient) {
      const pTarif = Number(patient.tarifParDefaut ?? 60.0)
      form.tarif = pTarif
      form.montant = pTarif
    }
  }
}

const ouvrirModalEditer = (seance) => {
  seanceEnEdition.value = seance
  const patient = patients.value.find(p => p.id === seance.patientId)
  Object.assign(form, {
    patientId: seance.patientId || null,
    date: seance.date,
    tarif: Number(seance.tarif ?? seance.tarifConvenu ?? patient?.tarifParDefaut ?? 60.0),
    montant: seance.montant,
    moyenPaiement: seance.moyenPaiement || 'CB',
    notes: seance.notes || ''
  })
  afficherModal.value = true
}

const fermerModal = () => {
  afficherModal.value = false
}

const soumettreFormulaire = () => {
  if (seanceEnEdition.value) {
    afficherConfirmationModification.value = true
  } else {
    sauvegarder()
  }
}

const confirmerModification = async () => {
  afficherConfirmationModification.value = false
  await sauvegarder()
}

// 3. Rattachement explicite au projectId lors de l'enregistrement
const sauvegarder = async () => {
  const payload = {
    projectId: props.projectId,
    patientId: form.patientId ? Number(form.patientId) : null,
    date: form.date,
    tarif: Number(form.tarif),
    montant: Number(form.montant),
    moyenPaiement: form.moyenPaiement,
    notes: (form.notes || '').trim()
  }

  if (seanceEnEdition.value) {
    await db.seances.update(seanceEnEdition.value.id, payload)
  } else {
    await db.seances.add(payload)
  }

  fermerModal()
  await chargerDonnees()
}

const demanderSuppression = (s) => {
  seanceASupprimer.value = s
}

const confirmerSuppression = async () => {
  if (seanceASupprimer.value) {
    await db.seances.delete(seanceASupprimer.value.id)
    seanceASupprimer.value = null
    await chargerDonnees()
  }
}

// 4. Watcher pour réinitialiser l'état et recharger les données lors du changement de projet
watch(() => props.projectId, () => {
  afficherModal.value = false
  afficherConfirmationModification.value = false
  seanceEnEdition.value = null
  seanceASupprimer.value = null
  chargerDonnees()
})

onMounted(() => {
  chargerDonnees()
})
</script>

<style scoped>
.avertissement-annee {
  margin-top: 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-danger);
}


.seances-container {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 360px;
  background: var(--c-surface);
  border-radius: 12px;
  border: 1px solid var(--c-border);
  overflow: hidden;
}

.seances-header-bar h2 {
  font-size: 18px;
  font-weight: 700;
  color: var(--c-text-strong);
  margin: 0;
}

.period-filters-bar {
  display: flex;
  align-items: center;
  flex-wrap: nowrap;
  gap: 4px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--c-border);
  background-color: var(--c-page);
  overflow-x: auto; /* écran très étroit : la ligne défile au lieu de passer à la ligne */
}

.btn-filter-period {
  flex-shrink: 0;
  white-space: nowrap;
  padding: 7px 8px;
  border: 1px solid var(--c-border-strong);
  background: var(--c-surface);
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--c-text-2);
  cursor: pointer;
  transition: all 0.15s;
}

.btn-filter-period.active {
  background-color: var(--c-tint-sky);
  border-color: var(--c-bd-blue-2);
  color: var(--c-text-strong);
  font-weight: 700;
}

/* Petit point sur le bouton du trimestre en cours */
.point-en-cours {
  display: inline-block;
  width: 5px;
  height: 5px;
  margin-left: 4px;
  border-radius: 50%;
  background: #2563eb;
  vertical-align: middle;
}

/* Barre de séparation entre les groupes de filtres */
.separateur {
  flex-shrink: 0;
  width: 1px;
  height: 24px;
  margin: 0 2px;
  background: var(--c-border-strong);
}

select.btn-filter-period {
  height: 34px;
  width: 80px;
}

.btn-effacer-plage {
  flex-shrink: 0;
  background: none;
  border: none;
  color: var(--c-muted);
  cursor: pointer;
  padding: 4px;
}

/* « Trimestre en cours » : discret, dans le pied de page */
.case-trimestre {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-right: 16px;
  font-size: 12px;
  color: var(--c-muted);
  cursor: pointer;
  user-select: none;
}

.case-trimestre input {
  accent-color: #2563eb;
}

.groupe-affichage {
  display: flex;
  gap: 6px;
}

.btn-outil {
  padding: 6px 10px;
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  background: var(--c-surface);
  color: var(--c-text);
  font-size: 13px;
  white-space: nowrap;
  cursor: pointer;
}

.btn-outil.actif {
  border-color: #2563eb;
  color: #2563eb;
  font-weight: 600;
}

.btn-outil:disabled {
  opacity: 0.4;
  cursor: default;
}

.btn-sens {
  min-width: 40px;
}

.seances-header-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--c-border);
  background-color: var(--c-surface);
}

/* Nom de la vue en cours, à droite de la ligne des boutons */
.titre-vue {
  margin-left: auto;
  font-size: 18px;
  font-weight: 800;
  color: var(--c-text-strong);
  white-space: nowrap;
}

.recherche-bar {
  padding: 8px 16px;
  border-bottom: 1px solid var(--c-border);
}

.champ-recherche {
  width: 100%;
  padding: 8px 12px;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  font-size: 16px; /* 16 px : évite le zoom automatique sur iPad / iPhone */
  background: var(--c-surface);
  color: var(--c-text);
  outline: none;
}

.champ-recherche:focus {
  border-color: #2563eb;
}

.btn-deployer-tri {
  position: relative;
  flex-shrink: 0;
  margin-left: auto; /* aligné à droite */
  width: 32px;
  height: 32px;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  background: var(--c-bandeau);
  color: var(--c-text);
  font-size: 18px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
}

.btn-deployer-tri.filtre-cache::after {
  content: '';
  position: absolute;
  top: 3px;
  right: 3px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #2563eb;
}

.compact-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--c-border-strong);
  background: var(--c-bandeau); /* même fond que l'en-tête de la vue détaillée */
}

.groupe-tri {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-2);
}

.filtres-situation {
  margin-left: auto;
  flex-wrap: wrap;
}

.grille-compacte {
  display: grid;
  grid-template-columns: repeat(var(--nb-colonnes, 1), minmax(0, 1fr));
  gap: 6px;
  padding: 12px 16px;
  align-content: start;
}

.ligne-compacte {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
  padding: 8px 12px;
  border: 1px solid var(--c-border);
  border-radius: 8px;
  background: var(--c-surface);
  cursor: pointer;
  text-align: left;
}

.ligne-compacte:hover {
  background: var(--c-page);
}

.nom-compact {
  font-size: 14px;
  font-weight: 600;
  color: var(--c-text);
}

/* Même code couleur que Récap : rouge = dû, vert = en avance */
.nom-compact.du { color: var(--c-danger); }
.nom-compact.avance { color: var(--c-success); }

.date-compacte {
  flex-shrink: 0;
  font-size: 13px;
  color: var(--c-muted);
}


.table-wrapper {
  flex: 1;
  overflow-y: auto;
  padding-bottom: 32px; /* la dernière ligne peut remonter au-dessus du bouton « + » */
}

.seances-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
}

.seances-table th {
  position: sticky;
  top: 0;
  background: var(--c-bandeau);
  padding: 12px 16px;
  font-size: 12px;
  font-weight: 700;
  color: var(--c-text-3);
  border-bottom: 1px solid var(--c-border);
  user-select: none;
}

.th-sortable { cursor: pointer; }
.seances-table th.th-sortable:hover { background: var(--c-border-strong); }

.sort-arrow {
  font-size: 10px;
  color: var(--c-link);
}

.tr-seance {
  border-bottom: 1px solid var(--c-border-soft);
  transition: background 0.15s;
}

.tr-seance td {
  cursor: pointer;
}

.tr-seance:hover td:not(.td-actions) { 
  background-color: var(--c-page); 
}

.seances-table td { padding: 12px 16px; }

.patient-supprime {
  text-decoration: line-through;
  color: var(--c-muted);
}

.unassigned-patient {
  color: var(--c-faint);
  font-weight: 400;
  font-style: italic;
}

.pay-info {
  display: flex;
  flex-direction: column;
}

.pay-moyen { font-size: 14px; }
.pay-trimestre { font-size: 11px; color: var(--c-muted); }

.text-right { text-align: right; }
.text-center { text-align: center; }

.status-dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.td-actions {
  cursor: default !important;
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-edit-row {
  background: none;
  border: none;
  cursor: pointer;
  font-size: 14px;
  opacity: 0.6;
  transition: opacity 0.15s;
}

.btn-edit-row:hover { opacity: 1; }

.btn-trash-row {
  background: none;
  border: none;
  cursor: pointer;
  opacity: 0.5;
  font-size: 14px;
}

.btn-trash-row:hover { opacity: 1; }

.stats-footer {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 16px 20px;
  background-color: var(--c-page);
  border-top: 1px solid var(--c-border);
  font-size: 14px;
  color: var(--c-text-2);
  padding-right: 96px; /* place du bouton « + » : le total reste visible */
}

.stat-spacer { flex: 1; }
.stat-separator { color: var(--c-border-strong); }

.empty-state {
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--c-faint);
  gap: 10px;
  padding: 40px;
}

.empty-icon { font-size: 48px; }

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
  max-width: 450px;
  width: 90%;
  box-shadow: 0 10px 25px rgba(0,0,0,0.15);
  max-height: 92vh;
  overflow-y: auto;
}

.modal-box h3 {
  margin-bottom: 16px;
  color: var(--c-text-strong);
}

.modal-box p {
  font-size: 14px;
  color: var(--c-text-3);
  margin-bottom: 20px;
}

/* Centrage global des groupes du formulaire dans la modale */
.modal-form {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  width: 100%;
}

.form-group label {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-3);
  text-align: center;
}

.form-input {
  padding: 10px 12px;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  font-size: 14px;
  width: 100%;
}

/* Centrage et dimensionnement du stepper tactile */
.montant-stepper-container {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  max-width: 160px;
  width: 100%;
  margin: 0 auto;
}

.btn-step-side {
  background: var(--c-hover);
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  width: 34px;
  height: 34px;
  font-size: 16px;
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

.number-input-centered {
  text-align: center;
  font-weight: 600;
  width: 60px;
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

.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 10px;
  width: 100%;
}

.btn-cancel {
  padding: 8px 16px;
  border: 1px solid var(--c-border-strong);
  background: var(--c-surface);
  border-radius: 6px;
  cursor: pointer;
}

.btn-save {
  padding: 8px 16px;
  background: #2563eb;
  color: white;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-weight: 600;
}

.btn-confirm-delete {
  padding: 8px 16px;
  background: #ef4444;
  color: white;
  border: none;
  border-radius: 6px;
  cursor: pointer;
}

/* Zone de notes : s'agrandit avec le contenu (la hauteur est ajustée par le script) */
.notes-textarea {
  resize: none;
  overflow-y: auto;
  min-height: 56px;
  max-height: 55vh;
  line-height: 1.4;
  font-family: inherit;
  box-sizing: border-box;
}
</style>