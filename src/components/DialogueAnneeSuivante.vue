<template>
  <!-- Création de l'année suivante : export proposé d'abord, puis résumé de ce qui sera repris -->
  <div class="modal-backdrop" style="z-index: 110;" @mousedown.self="$emit('fermer')">
    <div class="modal-box">
      <header class="modal-header">
        <h3>Créer l'année {{ annee + 1 }}</h3>
        <button type="button" class="btn-close" @click="$emit('fermer')">✕</button>
      </header>

      <div class="dialogue-corps">
        <div class="dialogue-encart">
          <p>
            <strong>D'abord, exportez {{ nomSource }}.</strong>
            Le fichier JSON est une copie complète de {{ annee }}, à ranger hors du navigateur
            (ordinateur, clé, disque) : il permet de la reconstruire en cas de perte.
          </p>
          <button type="button" class="btn-secondary-action" @click="$emit('exporter')">
            📦 Exporter {{ annee }} en JSON
          </button>
          <p v-if="exporte" class="dialogue-ok">✅ Export effectué.</p>
        </div>

        <p>Le projet <strong>« {{ nomDeReference(annee + 1) }} »</strong>, référence {{ annee + 1 }}, recevra :</p>
        <ul class="dialogue-liste">
          <li><strong>{{ fiches.length }}</strong> fiche(s) patient : la file active et les soldes non nuls ;</li>
          <li>les soldes reportés : <strong>{{ euros(totalDu) }}</strong> dus, <strong>{{ euros(totalAvance) }}</strong> d'avance ;</li>
          <li>les taux URSSAF ;</li>
          <li>aucune séance ni déclaration.</li>
        </ul>
        <p class="dialogue-note">
          {{ nomSource }} reste intact. Si vous le corrigez ensuite, ouvrez {{ annee + 1 }} et utilisez
          « Actualiser les soldes ».
        </p>
      </div>

      <footer class="modal-footer">
        <button type="button" class="btn-secondary-action" @click="$emit('fermer')">Annuler</button>
        <button type="button" class="btn-primary" :disabled="enCours" @click="$emit('creer')">
          Créer {{ annee + 1 }}
        </button>
      </footer>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { nomDeReference } from '../projets.js'

const props = defineProps({
  nomSource: { type: String, required: true },
  annee: { type: Number, required: true },
  fiches: { type: Array, required: true }, // [{ patient, solde }]
  exporte: { type: Boolean, default: false },
  enCours: { type: Boolean, default: false }
})
defineEmits(['fermer', 'exporter', 'creer'])

const euros = (n) => `${n.toFixed(2)} €`
const totalDu = computed(() => props.fiches.reduce((t, f) => t + Math.max(0, -f.solde), 0))
const totalAvance = computed(() => props.fiches.reduce((t, f) => t + Math.max(0, f.solde), 0))
</script>
