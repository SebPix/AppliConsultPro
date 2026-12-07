<template>
  <!-- Bandeau de tri, commun aux onglets Patients et Récap patients (replié par défaut) -->
  <div class="barre-classement">
    <label class="toolbar-group">
      <span class="toolbar-label">Trier par</span>
      <select v-model="critere" class="toolbar-select">
        <option v-for="c in CRITERES_TRI" :key="c.id" :value="c.id">{{ c.label }}</option>
      </select>
    </label>
    <button
      type="button"
      class="toolbar-btn btn-sens"
      :aria-label="sens === 'asc' ? 'Ordre croissant' : 'Ordre décroissant'"
      :title="sens === 'asc' ? 'Ordre croissant (cliquer pour inverser)' : 'Ordre décroissant (cliquer pour inverser)'"
      @click="sens = sens === 'asc' ? 'desc' : 'asc'"
    >
      {{ sens === 'asc' ? '▲' : '▼' }}
    </button>
    <slot />
  </div>
</template>

<script setup>
import { CRITERES_TRI } from '../listePatients.js'

const critere = defineModel('critere', { required: true })
const sens = defineModel('sens', { required: true })
</script>

<style scoped>
.barre-classement {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--c-border-strong);
  background: var(--c-bandeau); /* même fond que les bandeaux de la page Séances */
  flex-shrink: 0;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.toolbar-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--c-text-2);
}

.toolbar-select,
.toolbar-btn {
  padding: 6px 10px;
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  background: var(--c-surface);
  color: var(--c-text);
  font-size: 13px;
  cursor: pointer;
}

/* Flèche seule : un bouton assez large pour être touché facilement */
.btn-sens {
  min-width: 40px;
}

.toolbar-btn:hover {
  background: var(--c-hover);
}
</style>
