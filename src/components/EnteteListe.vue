<template>
  <!-- En-tête commun (Patients, Récap patients, Séances) :
       recherche, bascule de vue et colonnes à gauche ; nom de la vue à droite -->
  <div class="entete-liste">
    <button
      type="button"
      :class="['btn-outil', { actif: ouverte }]"
      :aria-pressed="ouverte"
      @click="basculerRecherche"
    >🔍 Recherche patient</button>
    <!-- Le bouton annonce la vue vers laquelle il mène -->
    <button type="button" class="btn-outil" @click="$emit('basculer-vue')">
      {{ compact ? '☰ Vue détaillée' : '▤ Vue compacte' }}
    </button>
    <button
      type="button"
      class="btn-outil"
      :disabled="colonnesDesactivees"
      :title="colonnesDesactivees ? 'Disponible en vue compacte' : 'Changer le nombre de colonnes (1, 2 ou 3)'"
      @click="colonnes = colonnes % 3 + 1"
    >⫴ {{ colonnes }} colonne{{ colonnes > 1 ? 's' : '' }}</button>
    <slot />
    <strong class="titre-vue">{{ compact ? 'Vue compacte' : 'Vue détaillée' }}</strong>
  </div>

  <!-- Champ de recherche (plusieurs patients : les séparer par « ; ») -->
  <div v-if="ouverte" class="recherche-bar">
    <input
      ref="champ"
      v-model="recherche"
      type="search"
      class="champ-recherche"
      placeholder="Nom du patient — plusieurs noms : séparez-les par ;"
      aria-label="Rechercher un ou plusieurs patients"
    />
  </div>
</template>

<script setup>
import { ref, nextTick } from 'vue'

defineProps({
  compact: { type: Boolean, required: true },
  colonnesDesactivees: { type: Boolean, default: false }
})
defineEmits(['basculer-vue'])
const colonnes = defineModel('colonnes', { type: Number, required: true })
const recherche = defineModel('recherche', { type: String, required: true })

const ouverte = ref(false)
const champ = ref(null)

// Refermer le champ annule la recherche
const basculerRecherche = async () => {
  ouverte.value = !ouverte.value
  if (!ouverte.value) {
    recherche.value = ''
    return
  }
  await nextTick()
  champ.value?.focus()
}
</script>

<style scoped>
.entete-liste {
  display: flex;
  flex-wrap: wrap;
  flex-shrink: 0;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--c-border);
  background: var(--c-surface);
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

.titre-vue {
  margin-left: auto;
  font-size: 18px;
  font-weight: 800;
  color: var(--c-text-strong);
  white-space: nowrap;
}

.recherche-bar {
  flex-shrink: 0;
  padding: 8px 16px;
  border-bottom: 1px solid var(--c-border);
}

.champ-recherche {
  width: 100%;
  box-sizing: border-box;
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
</style>
