<template>
  <!-- Barre de classement et d'affichage, commune aux onglets Patients et Récap patients -->
  <div class="barre-classement">
    <label class="toolbar-group">
      <span class="toolbar-label">Trier par</span>
      <select v-model="critere" class="toolbar-select">
        <option v-for="c in CRITERES_TRI" :key="c.id" :value="c.id">{{ c.label }}</option>
      </select>
    </label>
    <button
      type="button"
      class="toolbar-btn"
      @click="sens = sens === 'asc' ? 'desc' : 'asc'"
      :title="sens === 'asc' ? 'Ordre croissant (cliquer pour inverser)' : 'Ordre décroissant (cliquer pour inverser)'"
    >
      {{ sens === 'asc' ? '▲ Croissant' : '▼ Décroissant' }}
    </button>

    <div class="toolbar-spacer"></div>

    <div class="toolbar-group" role="group" aria-label="Mode d'affichage">
      <button
        type="button"
        :class="['toolbar-btn', { actif: mode === 'icones' }]"
        @click="mode = 'icones'"
        title="Affichage détaillé"
      >▦ Icônes</button>
      <button
        type="button"
        :class="['toolbar-btn', { actif: mode === 'liste' }]"
        @click="mode = 'liste'"
        title="Affichage en liste compacte"
      >☰ Liste</button>
      <button
        type="button"
        class="toolbar-btn"
        @click="colonnes = colonnes % 3 + 1"
        title="Changer le nombre de colonnes (1, 2 ou 3), en icônes comme en liste"
      >⫴ {{ colonnes }} colonne{{ colonnes > 1 ? 's' : '' }}</button>
    </div>
  </div>
</template>

<script setup>
import { CRITERES_TRI } from '../listePatients.js'

const critere = defineModel('critere', { required: true })
const sens = defineModel('sens', { required: true })
const mode = defineModel('mode', { required: true })
const colonnes = defineModel('colonnes', { required: true })
</script>

<style scoped>
.barre-classement {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--c-border);
  background: var(--c-surface);
  flex-shrink: 0;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 6px;
}

.toolbar-spacer {
  flex: 1;
}

.toolbar-label {
  font-size: 13px;
  color: var(--c-muted);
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

.toolbar-btn:hover {
  background: var(--c-hover);
}

.toolbar-btn.actif {
  border-color: #2563eb;
  color: #2563eb;
  font-weight: 600;
}
</style>
