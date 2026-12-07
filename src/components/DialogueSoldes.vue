<template>
  <!-- Actualisation des soldes reportés : les écarts sont montrés avant d'être appliqués -->
  <div class="modal-backdrop" style="z-index: 110;" @mousedown.self="$emit('fermer')">
    <div class="modal-box">
      <header class="modal-header">
        <h3>Actualiser les soldes depuis {{ annee }}</h3>
        <button type="button" class="btn-close" @click="$emit('fermer')">✕</button>
      </header>

      <div class="dialogue-corps">
        <p class="dialogue-note">Source : {{ nomSource }}, la référence {{ annee }}.</p>
        <p v-if="!lignes.length">✅ Tout est à jour : aucun écart.</p>
        <template v-else>
          <p>Décochez ce que vous ne voulez pas appliquer.</p>
          <label v-for="(l, i) in lignes" :key="i" class="dialogue-ligne">
            <input v-model="l.coche" type="checkbox" />
            <span class="dialogue-nom">{{ nomDe(l) }}</span>
            <span v-if="l.cible">{{ euros(l.ancien) }} → <strong>{{ euros(l.solde) }}</strong></span>
            <span v-else>fiche à ajouter, solde <strong>{{ euros(l.solde) }}</strong></span>
          </label>
        </template>
      </div>

      <footer class="modal-footer">
        <button type="button" class="btn-secondary-action" @click="$emit('fermer')">
          {{ lignes.length ? 'Annuler' : 'Fermer' }}
        </button>
        <button v-if="lignes.length" type="button" class="btn-primary" :disabled="enCours" @click="valider">
          Appliquer
        </button>
      </footer>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'

const props = defineProps({
  nomSource: { type: String, required: true },
  annee: { type: Number, required: true },
  ecarts: { type: Object, required: true }, // { modifications, ajouts }
  enCours: { type: Boolean, default: false }
})
const emit = defineEmits(['fermer', 'appliquer'])

const lignes = ref([...props.ecarts.modifications, ...props.ecarts.ajouts].map(l => ({ ...l, coche: true })))

const nomDe = (l) => `${(l.source.nom || '').toUpperCase()} ${l.source.prenom || ''}`.trim() || 'Nouveau Patient'
// Négatif = dû, positif = avance
const euros = (n) => `${n > 0 ? '+' : ''}${n.toFixed(2)} €`

const valider = () => {
  const choisies = lignes.value.filter(l => l.coche).map(({ coche, ...l }) => l)
  emit('appliquer', {
    modifications: choisies.filter(l => l.cible),
    ajouts: choisies.filter(l => !l.cible)
  })
}
</script>
