<template>
  <div class="urssaf-container card">
    <h3>URSSAF - Récapitulatif des recettes</h3>

    <!-- Section Trimestres -->
    <div class="urssaf-section">
      <h4>Récapitulatif par trimestre ({{ anneeCourante }})</h4>
      <div class="table-rows">
        <div class="urssaf-row">
          <span>Trimestre 1 (Janvier - Mars)</span>
          <strong>{{ totalTrimestre1.toFixed(2) }} €</strong>
        </div>
        <div class="urssaf-row">
          <span>Trimestre 2 (Avril - Juin)</span>
          <strong>{{ totalTrimestre2.toFixed(2) }} €</strong>
        </div>
        <div class="urssaf-row">
          <span>Trimestre 3 (Juillet - Septembre)</span>
          <strong>{{ totalTrimestre3.toFixed(2) }} €</strong>
        </div>
        <div class="urssaf-row">
          <span>Trimestre 4 (Octobre - Décembre)</span>
          <strong>{{ totalTrimestre4.toFixed(2) }} €</strong>
        </div>
      </div>
    </div>

    <!-- Section Total Annuel -->
    <div class="urssaf-section total-section">
      <h4>Total Annuel</h4>
      <div class="urssaf-row total-row">
        <span>Chiffre d'affaires brut</span>
        <strong class="total-amount">{{ totalAnnuel.toFixed(2) }} €</strong>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { db } from '../db.js'

// 1. Récupération du projet actif transmis par App.vue
const props = defineProps({
  projectId: {
    type: [Number, String],
    required: true
  }
})

const seances = ref([])
const anneeCourante = new Date().getFullYear()

// 2. Chargement des séances uniquement rattachées au projet actif
const chargerDonnees = async () => {
  const toutesLesSeances = await db.seances.toArray()
  seances.value = toutesLesSeances.filter(s => s.projectId === props.projectId)
}

const seancesAnnee = computed(() => {
  return seances.value.filter(s => {
    if (!s.date) return false
    return new Date(s.date).getFullYear() === anneeCourante
  })
})

const totalPourTrimestre = (tMinMois, tMaxMois) => {
  return seancesAnnee.value
    .filter(s => {
      const mois = new Date(s.date).getMonth() + 1
      return mois >= tMinMois && mois <= tMaxMois
    })
    .reduce((sum, s) => sum + (Number(s.montant) || 0), 0)
}

const totalTrimestre1 = computed(() => totalPourTrimestre(1, 3))
const totalTrimestre2 = computed(() => totalPourTrimestre(4, 6))
const totalTrimestre3 = computed(() => totalPourTrimestre(7, 9))
const totalTrimestre4 = computed(() => totalPourTrimestre(10, 12))

const totalAnnuel = computed(() => {
  return seancesAnnee.value.reduce((sum, s) => sum + (Number(s.montant) || 0), 0)
})

// 3. Recalcul automatique des totaux lors d'un changement de projet
watch(() => props.projectId, () => {
  chargerDonnees()
})

onMounted(() => {
  chargerDonnees()
})
</script>

<style scoped>
.urssaf-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.urssaf-section {
  border: 1px solid var(--c-border);
  border-radius: 10px;
  padding: 18px;
  background-color: var(--c-page);
}

.urssaf-section h4 {
  font-size: 14px;
  font-weight: 700;
  color: var(--c-text-2);
  margin-bottom: 12px;
}

.table-rows {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.urssaf-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 14px;
  color: var(--c-text);
  padding-bottom: 8px;
  border-bottom: 1px solid var(--c-border);
}

.urssaf-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.total-section {
  background-color: var(--c-tint-blue);
  border-color: var(--c-bd-blue);
}

.total-row {
  border-bottom: none;
  font-size: 16px;
}

.total-amount {
  font-size: 20px;
  color: var(--c-success);
}
</style>