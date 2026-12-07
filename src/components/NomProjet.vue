<template>
  <!-- Nom d'un projet ; « (ref) » souligné s'il est la référence de son année -->
  <span class="nom-projet" :class="{ 'mention-longue': mention !== 'ref' }">
    <span class="nom-projet-texte">{{ nom }}</span>
    <span v-if="reference" class="mention-ref">({{ mention }})</span>
  </span>
</template>

<script setup>
defineProps({
  nom: { type: String, default: '' },
  reference: { type: Boolean, default: false },
  mention: { type: String, default: 'ref' }
})
</script>

<style scoped>
.nom-projet {
  display: inline-flex;
  align-items: baseline;
  gap: 0.3em;
  max-width: 100%;
  min-width: 0;
  vertical-align: bottom;
}

/* Mention longue (référence archivée) : elle passe à la ligne au lieu d'écraser le nom */
.nom-projet.mention-longue {
  flex-wrap: wrap;
}

/* Un nom trop long est coupé, jamais la mention « (ref) » */
.nom-projet-texte {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  line-height: 1.25; /* sinon le bas des grandes lettres est rogné */
}

.mention-ref {
  flex-shrink: 0;
  text-decoration: underline;
  text-underline-offset: 0.15em;
  text-decoration-skip-ink: none; /* soulignement continu */
  line-height: 1.25;
}
</style>
