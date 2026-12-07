<template>
  <!-- Icône d'une rubrique, rond de fond et cerclage fin compris ; elle remplit son conteneur.
       Trois rubriques sont dessinées (même aspect sur tous les appareils), les autres gardent un emoji. -->

  <!-- Récap Patients : silhouettes devant un tableau, fond gris -->
  <svg v-if="id === 'recapPatients'" class="icone-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="31" fill="#dfe3e8" stroke="#475569" stroke-width="1" vector-effect="non-scaling-stroke" />
    <rect x="11" y="11" width="42" height="36" rx="3" fill="#fff" stroke="#8591a1" stroke-width="1.8" />
    <rect x="11" y="11" width="42" height="8" rx="3" fill="#8591a1" />
    <path d="M25 19V47M39 19V47M11 28H53M11 37H53" stroke="#b4bcc7" stroke-width="1.4" />
    <g fill="#7b93ad" stroke="#fff" stroke-width="1.5">
      <circle cx="40" cy="23" r="8" />
      <path d="M27 48c0-10 6-15 13-15s14 5 14 15z" />
    </g>
    <g fill="#35506b" stroke="#fff" stroke-width="2">
      <circle cx="25" cy="28" r="9.5" />
      <path d="M9 53c0-12 7-17 16-17s16 5 16 17z" />
    </g>
  </svg>

  <!-- Factures : feuille au coin recourbé, texte, tableau et « € » noir, rond blanc cerclé -->
  <svg v-else-if="id === 'factures'" class="icone-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="31" fill="#fff" stroke="#475569" stroke-width="1" vector-effect="non-scaling-stroke" />
    <path d="M19 9h19l11 11v31a3 3 0 0 1-3 3H19a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3z"
      fill="#fdfdfd" stroke="#64748b" stroke-width="1.8" stroke-linejoin="round" />
    <path d="M38 9c1.2 4 .8 8-.4 10.6 3-.8 7.4-.8 11.4.4z"
      fill="#d5dce6" stroke="#64748b" stroke-width="1.6" stroke-linejoin="round" />
    <path d="M20 16h13M20 21h22M20 25.5h18M21 48.5h10" stroke="#475569" stroke-width="1.9" stroke-linecap="round" />
    <rect x="20" y="30" width="25" height="12" fill="#eef2f7" stroke="#334155" stroke-width="1.3" />
    <path d="M20 34h25M20 38h25M36 30v12" stroke="#334155" stroke-width="1" />
    <text x="39" y="52" font-family="system-ui, sans-serif" font-size="12" font-weight="800" text-anchor="middle" fill="#000">€</text>
  </svg>

  <!-- URSSAF : trois piles de pièces, rond blanc finement cerclé de jaune -->
  <svg v-else-if="id === 'urssaf'" class="icone-svg" viewBox="0 0 64 64" aria-hidden="true">
    <circle cx="32" cy="32" r="31" fill="#fff" stroke="#eab308" stroke-width="1" vector-effect="non-scaling-stroke" />
    <g stroke="#a87408" stroke-width="1.2">
      <template v-for="p in pieces" :key="p.cle">
        <path :d="`M${p.x - 8} ${p.y - 4}v4c0 2.2 3.6 3.8 8 3.8s8-1.6 8-3.8v-4`" fill="#d99c1c" />
        <ellipse :cx="p.x" :cy="p.y - 4" rx="8" ry="3.8" fill="#f6c445" />
      </template>
    </g>
  </svg>

  <span v-else class="icone-emoji" :style="RONDS_EMOJI[id]">{{ emoji }}</span>
</template>

<script setup>
// Fond et couleur du cerclage des rubriques à emoji
const RONDS_EMOJI = {
  accueil: { background: 'var(--c-hover)', borderColor: '#475569', borderRadius: '5px' }, // carré (les autres sont ronds)
  patients: { background: '#1fcfc620', borderColor: 'var(--c-navy)' }, // bleu foncé
  seances: { background: '#fff', borderColor: '#dc2626' }              // rouge
}

defineProps({
  id: { type: String, required: true },
  emoji: { type: String, default: '' }
})

// Piles de 2, 4 et 6 pièces, dessinées de bas en haut
const pieces = [[17, 2], [32, 4], [47, 6]].flatMap(([x, nombre]) =>
  Array.from({ length: nombre }, (_, i) => ({ cle: `${x}-${i}`, x, y: 49 - i * 5 }))
)
</script>

<style scoped>
.icone-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.icone-emoji {
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
</style>
