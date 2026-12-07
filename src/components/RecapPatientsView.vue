<template>
  <LigneContexte>
    <CompteurFileActive :actifs="nombreFileActive(patients)" :total="patients.length" />
    patient{{ patients.length > 1 ? 's' : '' }}
    <span class="point-compteurs">•</span>
    <span :title="`Séances de l'année ${anneeCourante}`">
      <CompteurFileActive :actifs="seancesAnnee.actives" :total="seancesAnnee.total" />
      séance{{ seancesAnnee.total > 1 ? 's' : '' }}
    </span>
  </LigneContexte>
  <div class="recap-container">
    <!-- En-tête : recherche, vue, colonnes, « + » du bandeau de tri | nom de la vue -->
    <EnteteListe
      v-model:recherche="texteRecherche"
      v-model:colonnes="nombreColonnes"
      :compact="modeAffichage === 'liste'"
      @basculer-vue="modeAffichage = modeAffichage === 'liste' ? 'icones' : 'liste'"
    >
      <BoutonTri
        :deploye="triDeploye"
        :signale="!triDeploye && filtreActuel !== 'tous'"
        @click="triDeploye = !triDeploye"
      />
    </EnteteListe>

    <!-- Bandeau de tri (replié par défaut) : classement, séparation, filtres financiers -->
    <BarreClassement v-if="triDeploye" v-model:critere="critereTri" v-model:sens="sensTri">
      <span class="separateur" aria-hidden="true"></span>
      <button 
        v-for="f in filtres" 
        :key="f.id"
        type="button"
        :class="['btn-filter', { active: filtreActuel === f.id }]"
        :aria-pressed="filtreActuel === f.id"
        @click="filtreActuel = f.id"
      >
        {{ f.label }}
      </button>
    </BarreClassement>

    <!-- 2. LISTE DES PATIENTS -->
    <div class="recap-list-wrapper">
      <div v-if="patientsFiltres.length === 0" class="empty-state">
        <p>{{ texteRecherche.trim() ? `Aucun patient ne correspond à « ${texteRecherche.trim()} ».` : 'Aucun patient correspondant.' }}</p>
      </div>

      <div
        v-else
        class="recap-list"
        :class="{ 'mode-liste': modeAffichage === 'liste', 'multi-colonnes': nombreColonnes > 1 }"
        :style="{ '--nb-colonnes': nombreColonnes }"
      >
        <div 
          v-for="p in patientsFiltres" 
          :key="p.id" 
          class="recap-card"
          :class="{ 'item-liste': modeAffichage === 'liste', 'hors-file-active': !estDansFileActive(p) }"
          @click="ouvrirDetailPatient(p)"
        >
          <!-- Liste : nom et prénom seulement, colorés selon la situation financière
               (rouge = doit, vert = en avance, couleur normale = à l'équilibre) -->
          <span
            v-if="modeAffichage === 'liste'"
            class="patient-name nom-liste"
            :style="{ color: p.couleurSolde }"
            :title="p.texteSolde"
          >{{ p.nomComplet }}</span>

          <template v-else>
          <div class="recap-card-header">
            <span class="patient-name">{{ p.nomComplet }}</span>
            <span class="patient-solde" :style="{ color: p.couleurSolde }">
              {{ p.texteSolde }}
            </span>
          </div>

          <div class="recap-card-sub">
            <span>Séances en {{ anneeCourante }} : <strong>{{ p.seancesAnneeCount }}</strong></span>
            <span>
              Dernière séance : 
              <strong>{{ p.dateDerniereSeance ? formerDate(p.dateDerniereSeance) : 'Aucune' }}</strong>
            </span>
          </div>
          </template>
        </div>
      </div>
    </div>

    <!-- 3. STATISTIQUES PIED DE PAGE -->
    <footer class="stats-footer">
      <div class="stat-item">
        Nombre de patients :
        <strong><CompteurFileActive :actifs="nombreFileActive(patients)" :total="patients.length" /></strong>
      </div>
      <div class="stat-spacer"></div>
      <div class="stat-total">
        Total : 
        <strong :style="{ color: couleurTotalFiltre }">
          {{ totalMontantFiltre.toFixed(2) }} €
        </strong>
      </div>
    </footer>

    <!-- MODAL : DÉTAIL DU PATIENT -->
    <div v-if="patientDetail" class="modal-backdrop" @mousedown.self="fermerDetailPatient">
      <div class="modal-box modal-large">
        <header class="modal-header">
          <h2>{{ patientDetail.nomComplet }}</h2>
          <button @click="fermerDetailPatient" class="btn-close">✕</button>
        </header>

        <div class="modal-content-scroll">
          <!-- Informations Générales -->
          <section class="detail-section">
            <h4>Informations Générales</h4>
            <div class="info-grid">
              <div class="info-box">
                <span class="info-label">Tarif de base convenu</span>
                <span class="info-value">{{ Number(patientDetail.tarifParDefaut ?? 60).toFixed(2) }} €</span>
              </div>
              <div class="info-box">
                <span class="info-label">Date du 1er RDV</span>
                <span class="info-value">
                  {{ patientDetail.datePremierRdv ? formerDate(patientDetail.datePremierRdv) : 'Non renseignée' }}
                </span>
              </div>
            </div>
          </section>

          <!-- Situation Financière -->
          <section class="detail-section">
            <h4>Situation Financière</h4>
            <div class="financial-row">
              <span class="info-label">Différence (Payé - Dû) :</span>
              <strong :style="{ color: patientDetail.couleurSolde }" class="financial-value">
                {{ patientDetail.texteSoldeDetail }}
              </strong>
            </div>
            <p v-if="libelleReport(patientDetail)" class="note-report">{{ libelleReport(patientDetail) }}</p>
          </section>

          <!-- Bilan par Trimestre -->
          <section class="detail-section">
            <h4>Bilan par Trimestre</h4>
            <div class="trimestre-list">
              <div v-for="t in bilanTrimestres" :key="t.label" class="trimestre-row">
                <span class="trimestre-label">{{ t.label }}</span>
                <span class="trimestre-count">{{ t.count }} séance(s)</span>
                <span class="trimestre-du">Dû : {{ t.totalDu.toFixed(2) }} €</span>
                <strong class="trimestre-total">Encaissements : {{ t.totalPaye.toFixed(2) }} €</strong>
              </div>
            </div>
          </section>

          <!-- Historique Détaillé des Séances -->
          <section class="detail-section">
            <h4>Historique détaillé des séances</h4>
            
            <div v-if="seancesPatientDetail.length === 0" class="empty-history">
              Aucune séance enregistrée pour ce patient.
            </div>

            <div v-else class="history-table">
              <!-- En-tête -->
              <div class="history-header">
                <span class="col-header date-col">Date de la séance</span>
                <span class="col-header tarif-col">Tarif de la séance</span>
                <span class="col-header paye-col">Montant payé</span>
              </div>

              <!-- Liste des séances -->
              <div class="history-list">
                <div v-for="s in seancesPatientDetail" :key="s.id" class="history-row">
                  <!-- Col 1 : Date & Trimestre -->
                  <div class="history-col date-col">
                    <span class="history-date">{{ formerDate(s.date) }}</span>
                    <span class="history-trimestre">{{ s.chaineTrimestre }}</span>
                  </div>

                  <!-- Col 2 : Tarif de la séance (Éditable par remplissage + Bouton ✔ / Stylo) -->
                  <div class="history-col tarif-col">
                    <div class="tarif-display-wrapper">
                      <template v-if="!s.isEditing">
                        <span class="tarif-text">{{ s.tarifEffectif.toFixed(2) }} €</span>
                        <button type="button" class="btn-icon-edit" @click="activerEditionTarif(s)" title="Modifier le tarif">
                          ✏️
                        </button>
                      </template>
                      <template v-else>
                        <div class="edit-input-group">
                          <input 
                            type="number" 
                            step="0.01"
                            class="input-tarif is-editable" 
                            v-model.number="s.tempTarif"
                            @keyup.enter="validerEditionTarif(s)"
                            autofocus
                          />
                          <span class="currency-symbol">€</span>
                          <button type="button" class="btn-icon-validate" @click="validerEditionTarif(s)" title="Valider">
                            ✔
                          </button>
                        </div>
                      </template>
                    </div>
                  </div>

                  <!-- Col 3 : Montant Payé & Mode de Paiement -->
                  <div class="history-col paye-col">
                    <span class="history-montant">{{ Number(s.montant || 0).toFixed(2) }} €</span>
                    <span class="history-pay">{{ s.moyenPaiement || 'CB' }}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>

        <!-- Pied du modal -->
        <footer class="modal-footer">
          <button @click="fermerDetailPatient" class="btn-cancel">Fermer</button>
          <div class="modal-footer-total">
            Total des encaissement :
            <strong class="total-paye-blue">{{ totalPayePatientDetail.toFixed(2) }} €</strong>
          </div>
        </footer>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import BarreClassement from './BarreClassement.vue'
import EnteteListe from './EnteteListe.vue'
import BoutonTri from './BoutonTri.vue'
import { correspondRecherche } from '../seances.js'
import { soldeReporte, libelleReport } from '../projets.js'
import LigneContexte from './LigneContexte.vue'
import CompteurFileActive from './CompteurFileActive.vue'
import { usePrefsListe, trierPatients, estDansFileActive, fileActiveSeule, nombreFileActive } from '../listePatients.js'
import { db } from '../db.js'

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
const filtreActuel = ref('tous')
const texteRecherche = ref('')
const triDeploye = ref(false) // bandeau de tri replié par défaut
const patientDetail = ref(null)

const seancesEditions = ref({})

const anneeCourante = props.annee // année du projet (le composant est recréé si elle change)

const filtres = [
  { id: 'dues', label: 'Dû' },
  { id: 'avance', label: 'En avance' },
  { id: 'aJour', label: 'À jour' },
  { id: 'tous', label: 'Tous' }
]

const chargerDonnees = async () => {
  const tousLesPatients = await db.patients.toArray()
  const toutesLesSeances = await db.seances.toArray()

  patients.value = tousLesPatients.filter(p => p.projectId === props.projectId)
  seances.value = toutesLesSeances.filter(s => s.projectId === props.projectId)

  if (patientDetail.value) {
    const pAjour = patientsEnrichis.value.find(p => p.id === patientDetail.value.id)
    if (pAjour) patientDetail.value = pAjour
  }
}

const formerNomComplet = (p) => {
  if (!p) return 'Patient inconnu'
  const nom = (p.nom || '').trim().toUpperCase()
  const prenom = (p.prenom || '').trim()
  const prenomCap = prenom ? prenom.charAt(0).toUpperCase() + prenom.slice(1).toLowerCase() : ''
  const complet = `${nom} ${prenomCap}`.trim()
  return complet || 'Nouveau Patient'
}

const formerDate = (dateStr) => {
  if (!dateStr) return ''
  return new Date(dateStr).toLocaleDateString('fr-FR')
}

const calculerTrimestre = (dateStr) => {
  if (!dateStr) return 'Trimestre 1'
  const mois = new Date(dateStr).getMonth() + 1
  if (mois <= 3) return 'Trimestre 1'
  if (mois <= 6) return 'Trimestre 2'
  if (mois <= 9) return 'Trimestre 3'
  return 'Trimestre 4'
}

const patientsEnrichis = computed(() => {
  return patients.value.map(p => {
    const seancesP = seances.value.filter(s => s.patientId === p.id)
    const tarifParDefaut = Number(p.tarifParDefaut ?? 60.0)

    const totalPaye = seancesP.reduce((sum, s) => sum + (Number(s.montant) || 0), 0)
    
    const totalDu = seancesP.reduce((sum, s) => {
      const tarifSeance = (s.tarif !== undefined && s.tarif !== null && s.tarif !== '') 
        ? Number(s.tarif) 
        : tarifParDefaut
      return sum + tarifSeance
    }, 0)

    const solde = soldeReporte(p) + totalPaye - totalDu

    let texteSolde = '0,00 €'
    let texteSoldeDetail = '0,00 € (Équilibre)'
    let couleurSolde = 'var(--c-text)'

    if (solde > 0.001) {
      texteSolde = `${solde.toFixed(2)} € (avance)`
      texteSoldeDetail = `${solde.toFixed(2)} € (avance)`
      couleurSolde = 'var(--c-success)'
    } else if (solde < -0.001) {
      texteSolde = `${Math.abs(solde).toFixed(2)} € (due)`
      texteSoldeDetail = `${Math.abs(solde).toFixed(2)} € (due)`
      couleurSolde = 'var(--c-danger)'
    }

    const seancesAnneeCount = seancesP.filter(s => {
      if (!s.date) return false
      return new Date(s.date).getFullYear() === anneeCourante
    }).length

    const seancesTriees = [...seancesP].sort((a, b) => new Date(b.date) - new Date(a.date))
    const dateDerniereSeance = seancesTriees[0]?.date || null

    return {
      ...p,
      nomComplet: formerNomComplet(p),
      solde,
      texteSolde,
      texteSoldeDetail,
      couleurSolde,
      seancesAnneeCount,
      dateDerniereSeance,
      seancesP
    }
  })
})

// Séances de l'année : celles des patients de la file active / toutes (même principe que les patients)
const seancesAnnee = computed(() => {
  const actifs = new Set(patients.value.filter(estDansFileActive).map(p => p.id))
  const deLAnnee = seances.value.filter(s => s.date && new Date(s.date).getFullYear() === anneeCourante)
  return { actives: deLAnnee.filter(s => actifs.has(s.patientId)).length, total: deLAnnee.length }
})

// --- CLASSEMENT ET MODE D'AFFICHAGE (mémorisés sur l'appareil) ---
const { critere: critereTri, sens: sensTri, mode: modeAffichage, colonnes: nombreColonnes } = usePrefsListe('recap')

const patientsTries = computed(() =>
  trierPatients(patientsEnrichis.value, critereTri.value, sensTri.value, p => p.nomComplet)
)

const patientsFiltres = computed(() => {
  return patientsTries.value.filter(p => {
    if (fileActiveSeule.value && !estDansFileActive(p)) return false
    if (!correspondRecherche(p.nomComplet, texteRecherche.value)) return false
    switch (filtreActuel.value) {
      case 'dues': return p.solde < -0.001
      case 'avance': return p.solde > 0.001
      case 'aJour': return Math.abs(p.solde) <= 0.001
      case 'tous':
      default:
        return true
    }
  })
})

const totalMontantFiltre = computed(() => {
  return patientsFiltres.value.reduce((sum, p) => sum + p.solde, 0)
})

const couleurTotalFiltre = computed(() => {
  const t = totalMontantFiltre.value
  if (t > 0.001) return 'var(--c-success)'
  if (t < -0.001) return 'var(--c-danger)'
  return 'var(--c-text)'
})

const ouvrirDetailPatient = (p) => {
  patientDetail.value = p
  seancesEditions.value = {}
}

const fermerDetailPatient = () => {
  patientDetail.value = null
  seancesEditions.value = {}
}

const seancesPatientDetail = computed(() => {
  if (!patientDetail.value) return []
  const seancesP = seances.value.filter(s => s.patientId === patientDetail.value.id)
  const tarifParDefaut = Number(patientDetail.value.tarifParDefaut ?? 60.0)

  return seancesP.map(s => {
    const tarifEff = (s.tarif !== undefined && s.tarif !== null && s.tarif !== '') ? Number(s.tarif) : tarifParDefaut
    
    if (!seancesEditions.value[s.id]) {
      seancesEditions.value[s.id] = { isEditing: false, tempTarif: tarifEff }
    }

    return {
      ...s,
      chaineTrimestre: calculerTrimestre(s.date),
      tarifEffectif: tarifEff,
      isEditing: seancesEditions.value[s.id].isEditing,
      get tempTarif() {
        return seancesEditions.value[s.id].tempTarif
      },
      set tempTarif(val) {
        seancesEditions.value[s.id].tempTarif = val
      }
    }
  }).sort((a, b) => new Date(b.date) - new Date(a.date))
})

const totalPayePatientDetail = computed(() => {
  return seancesPatientDetail.value.reduce((sum, s) => sum + (Number(s.montant) || 0), 0)
})

const bilanTrimestres = computed(() => {
  const tLabels = ['Trimestre 1', 'Trimestre 2', 'Trimestre 3', 'Trimestre 4']
  return tLabels.map(label => {
    const sTrim = seancesPatientDetail.value.filter(s => s.chaineTrimestre === label)
    const count = sTrim.length
    const totalPaye = sTrim.reduce((sum, s) => sum + (Number(s.montant) || 0), 0)
    const totalDu = sTrim.reduce((sum, s) => sum + Number(s.tarifEffectif), 0)

    return { label, count, totalDu, totalPaye }
  })
})

const activerEditionTarif = async (s) => {
  if (seancesEditions.value[s.id]) {
    seancesEditions.value[s.id].isEditing = true
    seancesEditions.value[s.id].tempTarif = s.tarifEffectif
    await nextTick()
  }
}

const validerEditionTarif = async (s) => {
  if (!seancesEditions.value[s.id]?.isEditing) return
  
  const valNum = parseFloat(seancesEditions.value[s.id].tempTarif)
  if (!isNaN(valNum)) {
    await db.seances.update(s.id, { tarif: valNum })
    await chargerDonnees()
  }
  
  if (seancesEditions.value[s.id]) {
    seancesEditions.value[s.id].isEditing = false
  }
}

watch(() => props.projectId, () => {
  patientDetail.value = null
  chargerDonnees()
})

onMounted(() => {
  chargerDonnees()
})
</script>

<style scoped>
.note-report {
  margin-top: 6px;
  font-size: 13px;
  color: var(--c-muted);
}

.point-compteurs {
  margin: 0 8px;
}

.recap-container {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 360px;
  background: var(--c-surface);
  border-radius: 12px;
  border: 1px solid var(--c-border);
  overflow: hidden;
}

.empty-state {
  padding: 40px;
  text-align: center;
  color: var(--c-faint);
  font-size: 14px;
}

/* Barre de séparation entre le classement et les filtres financiers */
.separateur {
  width: 1px;
  height: 24px;
  margin: 0 4px;
  background: var(--c-muted);
  opacity: 0.5;
}

.btn-filter {
  padding: 6px 9px;
  border: 1px solid var(--c-border-strong);
  background: var(--c-surface);
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  color: var(--c-text-2);
  cursor: pointer;
}

.btn-filter.active {
  background-color: var(--c-tint-sky);
  border-color: var(--c-bd-blue-2);
  color: var(--c-text-strong);
  font-weight: 700;
}

.recap-list-wrapper {
  flex: 1;
  overflow-y: auto;
}

.recap-list {
  display: grid;
  grid-template-columns: repeat(var(--nb-colonnes, 1), minmax(0, 1fr));
  align-content: start;
}

/* 2 ou 3 colonnes : chaque patient devient une carte */
.recap-list.multi-colonnes {
  gap: 10px;
  padding: 12px 16px;
}

.recap-list.multi-colonnes .recap-card {
  border: 1px solid var(--c-border);
  border-radius: 10px;
  min-width: 0;
}

.recap-list.multi-colonnes .recap-card-header,
.recap-list.multi-colonnes .recap-card-sub {
  flex-wrap: wrap;
  gap: 4px 12px;
}

/* Mode liste : une ligne par patient, nom et prénom seulement */
.recap-card.item-liste {
  padding: 9px 20px;
}

.recap-list.multi-colonnes .recap-card.item-liste {
  padding: 9px 14px;
}

/* Patient sorti de la file active : légèrement estompé */
.recap-card.hors-file-active {
  opacity: 0.3;
}

.nom-liste {
  display: block;
  font-size: 15px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.recap-card {
  padding: 16px 20px;
  border-bottom: 1px solid var(--c-border-soft);
  cursor: pointer;
  transition: background 0.15s;
}

.recap-card:hover {
  background-color: var(--c-page);
}

.recap-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.patient-name {
  font-size: 16px;
  font-weight: 700;
  color: var(--c-link);
}

.patient-solde {
  font-size: 15px;
  font-weight: 700;
}

.recap-card-sub {
  display: flex;
  gap: 24px;
  font-size: 13px;
  color: var(--c-muted);
}

.stats-footer {
  display: flex;
  align-items: center;
  padding: 16px 20px;
  background-color: var(--c-page);
  border-top: 1px solid var(--c-border);
  font-size: 14px;
  color: var(--c-text-2);
}

.stat-spacer { flex: 1; }
.stat-total { font-size: 16px; }

.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.modal-box.modal-large {
  background: var(--c-surface);
  border-radius: 12px;
  max-width: 680px;
  width: 92%;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 10px 25px rgba(0,0,0,0.15);
  overflow: hidden;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid var(--c-border);
  background: var(--c-page);
}

.modal-header h2 {
  font-size: 18px;
  color: var(--c-text-strong);
}

.btn-close {
  background: none;
  border: none;
  font-size: 18px;
  cursor: pointer;
  color: var(--c-muted);
}

.modal-content-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.modal-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-top: 1px solid var(--c-border);
  background: var(--c-page);
}

.modal-footer-total {
  font-size: 14px;
  color: var(--c-text-2);
}

.total-paye-blue {
  font-size: 16px;
  color: var(--c-link);
  margin-left: 6px;
}

.btn-cancel {
  padding: 8px 16px;
  border: 1px solid var(--c-border-strong);
  background: var(--c-surface);
  border-radius: 6px;
  cursor: pointer;
}

.detail-section {
  background: var(--c-page);
  border: 1px solid var(--c-border);
  border-radius: 10px;
  padding: 16px;
}

.detail-section h4 {
  font-size: 14px;
  font-weight: 700;
  color: var(--c-text);
  margin-bottom: 12px;
}

.info-grid {
  display: flex;
  gap: 30px;
}

.info-box {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.info-label {
  font-size: 12px;
  color: var(--c-muted);
}

.info-value {
  font-size: 14px;
  font-weight: 700;
  color: var(--c-text-strong);
}

.financial-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.financial-value { font-size: 16px; }

.trimestre-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.trimestre-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
}

.trimestre-count, 
.trimestre-du { color: var(--c-muted); }

.trimestre-total {
  font-size: 13px;
  color: var(--c-text-strong);
}

.history-table {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.history-header {
  display: flex;
  justify-content: space-between;
  padding: 8px 10px;
  background: var(--c-track);
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  color: var(--c-text-2);
}

.col-header { display: flex; align-items: center; }
.date-col { flex: 1.2; }
.tarif-col { flex: 1; justify-content: center; text-align: center; }
.paye-col { flex: 1; text-align: right; justify-content: flex-end; }

.history-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.history-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  padding: 8px 10px;
  background: var(--c-surface);
  border-radius: 6px;
  border: 1px solid var(--c-border-strong);
}

.history-col { display: flex; flex-direction: column; }
.history-date, .history-montant { font-weight: 700; color: var(--c-text-strong); }
.history-trimestre, .history-pay { font-size: 11px; color: var(--c-muted); }

.empty-history {
  font-size: 13px;
  color: var(--c-faint);
  font-style: italic;
}

.tarif-display-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}

.tarif-text {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-strong);
}

.btn-icon-edit {
  background: none;
  border: none;
  cursor: pointer;
  font-size: 12px;
  padding: 2px;
  opacity: 0.6;
  transition: opacity 0.15s, transform 0.15s;
}

.btn-icon-edit:hover {
  opacity: 1;
  transform: scale(1.1);
}

.edit-input-group {
  display: flex;
  align-items: center;
  gap: 4px;
}

.btn-icon-validate {
  background: #22c55e;
  color: white;
  border: none;
  border-radius: 4px;
  cursor: pointer;
  font-size: 11px;
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s;
}

.btn-icon-validate:hover {
  background: #16a34a;
}

/* Masquage des flèches des inputs numériques tout en conservant le comportement clavier */
.input-tarif {
  -webkit-appearance: none;
  appearance: textfield;
  -moz-appearance: textfield;
  width: 55px;
  padding: 4px 6px;
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  text-align: right;
  font-weight: 600;
  font-size: 13px;
  color: var(--c-text-strong);
}

.input-tarif.is-editable {
  border-color: #2563eb;
  background-color: var(--c-surface);
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.1);
}

.input-tarif::-webkit-inner-spin-button, 
.input-tarif::-webkit-outer-spin-button { 
  -webkit-appearance: none; 
  margin: 0; 
}

.currency-symbol {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-3);
}
</style>