<template>
  <!-- Affiche le nom complet ; ne l'abrège que s'il ne tient pas dans la place disponible -->
  <span ref="boite" class="nom-ajuste" :title="complet">
    <span ref="mesure" class="mesure" aria-hidden="true">{{ complet }}</span>
    <span class="visible">{{ tropLong ? court : complet }}</span>
  </span>
</template>

<script>
// Un seul observateur de taille, partagé par toutes les lignes
const rappels = new WeakMap()
const observateur = typeof ResizeObserver === 'undefined'
  ? null
  : new ResizeObserver(entrees => { for (const e of entrees) rappels.get(e.target)?.() })
</script>

<script setup>
import { ref, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'

const props = defineProps({
  complet: { type: String, required: true },
  court: { type: String, required: true }
})

const boite = ref(null)
const mesure = ref(null)
const tropLong = ref(false)

const verifier = () => {
  if (boite.value && mesure.value) tropLong.value = mesure.value.offsetWidth > boite.value.clientWidth
}

onMounted(() => {
  rappels.set(boite.value, verifier)
  observateur?.observe(boite.value)
  verifier()
})
onBeforeUnmount(() => observateur?.unobserve(boite.value))
watch(() => props.complet, () => nextTick(verifier))
</script>

<style scoped>
/* La largeur vient de la ligne (et non du texte) : la mesure ne peut donc pas boucler */
.nom-ajuste {
  position: relative;
  flex: 1;
  min-width: 0;
  overflow: hidden;
}

.mesure {
  position: absolute;
  visibility: hidden;
  white-space: nowrap;
}

.visible {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
