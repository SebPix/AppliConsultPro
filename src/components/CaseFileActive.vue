<template>
  <!-- Case commune à Patients et Récap patients : cochée = seuls les patients de la file active sont listés.
       Le choix est partagé (voir listePatients.js) : il reste le même en changeant d'onglet. -->
  <label class="case-filtre-file-active">
    <input v-model="fileActiveSeule" type="checkbox" />
    File active
  </label>
</template>

<script setup>
import { fileActiveSeule } from '../listePatients.js'
</script>

<style scoped>
.case-filtre-file-active {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--c-success-2); /* vert « file active » */
  cursor: pointer;
  user-select: none;
  align-self: flex-start;
}

.case-filtre-file-active input[type="checkbox"] {
  width: 20px;
  height: 20px;
  accent-color: var(--c-success-2);
  cursor: pointer;
}
</style>
