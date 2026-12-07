<template>
  <!-- Ligne placée sous la barre supérieure (Patients, Récap patients, Séances) :
       « File active » à gauche, compteurs à droite (facultatifs) -->
  <div class="ligne-contexte">
    <CaseFileActive />
    <div class="droite"><slot /></div>
  </div>
</template>

<script setup>
import CaseFileActive from './CaseFileActive.vue'
</script>

<style scoped>
.ligne-contexte {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  height: 26px;
  margin: -8px 4px 6px; /* au total 24 px, retirés de la hauteur des cadres */
}

.ligne-contexte .case-filtre-file-active {
  align-self: center;
}

.droite {
  font-size: 12px;
  color: var(--c-faint);
}
</style>
