<template>
  <!-- Infobulle au survol (souris) ou à l'appui long (écran tactile, où le survol n'existe pas) -->
  <span
    class="bulle-zone"
    :class="{ 'avec-bulle': message }"
    @pointerenter="entrer"
    @pointerleave="sortir"
    @pointerdown="appuyer"
    @pointerup="relacher"
    @pointercancel="relacher"
    @click.capture="filtrerClic"
    @contextmenu="bloquerMenu"
  >
    <slot />
    <span v-if="message && visible" class="bulle" role="tooltip">{{ message }}</span>
  </span>
</template>

<script setup>
import { ref, onBeforeUnmount } from 'vue'

const props = defineProps({
  message: { type: String, default: '' }
})

const visible = ref(false)
let attente = null
let fermeture = null
let appuiLong = false

const annuler = () => { clearTimeout(attente); clearTimeout(fermeture) }

const entrer = (e) => { if (e.pointerType === 'mouse') visible.value = true }
const sortir = (e) => { if (e.pointerType === 'mouse') visible.value = false }

const appuyer = (e) => {
  appuiLong = false
  if (e.pointerType === 'mouse' || !props.message) return
  annuler()
  attente = setTimeout(() => { appuiLong = true; visible.value = true }, 500)
}

const relacher = (e) => {
  if (e.pointerType === 'mouse') return
  clearTimeout(attente)
  if (visible.value) fermeture = setTimeout(() => { visible.value = false }, 2500)
}

// Un appui long sert à lire la bulle : il ne doit pas aussi ouvrir le projet
const filtrerClic = (e) => {
  if (!appuiLong) return
  appuiLong = false
  e.stopPropagation()
  e.preventDefault()
}

const bloquerMenu = (e) => { if (props.message) e.preventDefault() }

onBeforeUnmount(annuler)
</script>

<style scoped>
.bulle-zone {
  position: relative;
  display: flex;
}

/* évite la sélection de texte et le menu d'iOS pendant l'appui long */
.bulle-zone.avec-bulle {
  -webkit-user-select: none;
  user-select: none;
  -webkit-touch-callout: none;
}

.bulle {
  position: absolute;
  left: 0;
  bottom: calc(100% + 4px);
  z-index: 5;
  width: max-content;
  max-width: 260px;
  padding: 5px 9px;
  font-size: 12px;
  font-weight: 500;
  text-align: left;
  background: var(--c-surface);
  color: var(--c-text-strong);
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  pointer-events: none;
}
</style>
