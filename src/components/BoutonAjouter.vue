<template>
  <!-- Bouton rond « + » flottant en bas à droite de l'écran, par-dessus le contenu -->
  <button type="button" class="bouton-ajouter" :title="libelle" :aria-label="libelle">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" />
    </svg>
  </button>
</template>

<script setup>
defineProps({
  libelle: { type: String, required: true }
})
</script>

<style scoped>
.bouton-ajouter {
  position: fixed;
  right: calc(30px + env(safe-area-inset-right, 0px));
  bottom: calc(30px + env(safe-area-inset-bottom, 0px));
  z-index: 50; /* au-dessus du contenu, sous les fenêtres (100) */
  width: 62px;
  height: 62px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 50%;
  background: #2563eb;
  color: white;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.22);
  cursor: pointer;
  transition: background 0.15s, transform 0.1s;
}

.bouton-ajouter:hover {
  background: #1d4ed8;
}

.bouton-ajouter:active {
  transform: scale(0.95);
}

.bouton-ajouter svg {
  width: 30px;
  height: 30px;
}
</style>
