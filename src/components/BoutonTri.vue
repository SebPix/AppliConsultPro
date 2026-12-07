<template>
  <!-- Déploie / replie le bandeau de tri -->
  <button
    type="button"
    class="btn-tri"
    :class="{ signale }"
    :aria-expanded="deploye"
    :title="deploye ? 'Masquer le bandeau de tri' : (signale ? 'Un filtre est actif : afficher le bandeau de tri' : 'Afficher le bandeau de tri')"
    aria-label="Bandeau de tri"
  >{{ deploye ? '−' : '+' }}</button>
</template>

<script setup>
defineProps({
  deploye: { type: Boolean, required: true },
  signale: { type: Boolean, default: false } // point bleu : un filtre actif est masqué
})
</script>

<style scoped>
.btn-tri {
  position: relative;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  background: var(--c-bandeau); /* même aspect que sur la page Séances */
  color: var(--c-text);
  font-size: 18px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
}

.btn-tri.signale::after {
  content: '';
  position: absolute;
  top: 3px;
  right: 3px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #2563eb;
}
</style>
