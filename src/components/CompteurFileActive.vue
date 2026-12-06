<template>
  <!-- « 32/98 » : patients en file active (vert foncé) / fiches enregistrées (gris) -->
  <span class="compteur-fa"><span class="fa-actifs">{{ actifs }}</span><span class="fa-total">/{{ total }}</span></span>
</template>

<script setup>
defineProps({
  actifs: { type: Number, required: true },
  total: { type: Number, required: true }
})
</script>

<style scoped>
.fa-actifs {
  color: var(--c-success-2);
  font-weight: 700;
}

.fa-total {
  color: var(--c-muted);
}
</style>
