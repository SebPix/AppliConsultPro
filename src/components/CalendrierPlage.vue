<template>
  <!-- Fenêtre calendrier : touchez une date, puis une seconde pour une plage -->
  <div class="modal-backdrop" @mousedown.self="$emit('fermer')">
    <div class="modal-box calendrier">
      <div class="cal-entete">
        <button type="button" class="cal-nav" @click="changerMois(-1)" aria-label="Mois précédent">‹</button>
        <strong>{{ titreMois }}</strong>
        <button type="button" class="cal-nav" @click="changerMois(1)" aria-label="Mois suivant">›</button>
      </div>

      <div class="cal-grille">
        <span v-for="j in JOURS" :key="j" class="cal-jour-semaine">{{ j }}</span>
        <span v-for="n in decalage" :key="'vide-' + n"></span>
        <button
          v-for="j in jours"
          :key="j.iso"
          type="button"
          class="cal-jour"
          :class="{
            borne: j.iso === choix.debut || j.iso === choix.fin,
            dedans: choix.fin && j.iso > choix.debut && j.iso < choix.fin,
            aujourdhui: j.iso === aujourdhui,
            'avec-seance': datesMarquees.has(j.iso)
          }"
          @click="choix = choisirJour(choix, j.iso)"
        >{{ j.numero }}</button>
      </div>

      <p class="cal-resume">{{ resume }}</p>

      <div class="cal-actions">
        <button type="button" class="cal-bouton" @click="$emit('appliquer', { debut: '', fin: '' })">Effacer</button>
        <span class="cal-espace"></span>
        <button type="button" class="cal-bouton" @click="$emit('fermer')">Annuler</button>
        <button type="button" class="cal-bouton principal" :disabled="!choix.debut" @click="$emit('appliquer', choix)">
          Afficher
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { choisirJour } from '../seances.js'

const props = defineProps({
  debut: { type: String, default: '' },
  fin: { type: String, default: '' },
  repere: { type: String, default: '' }, // date dont le mois s'ouvre par défaut (sinon aujourd'hui)
  datesMarquees: { type: Set, default: () => new Set() } // jours ayant au moins une séance
})
defineEmits(['appliquer', 'fermer'])

const JOURS = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di']
const deux = (n) => String(n).padStart(2, '0')
const enIso = (annee, mois, jour) => `${annee}-${deux(mois + 1)}-${deux(jour)}`
const fr = (iso) => iso.split('-').reverse().join('/')

const maintenant = new Date()
const aujourdhui = enIso(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate())

const choix = ref({ debut: props.debut, fin: props.fin })
const ouverture = (props.debut || props.repere || aujourdhui).split('-')
const mois = ref(new Date(Number(ouverture[0]), Number(ouverture[1]) - 1, 1))

const changerMois = (pas) => {
  mois.value = new Date(mois.value.getFullYear(), mois.value.getMonth() + pas, 1)
}

const titreMois = computed(() => {
  const t = mois.value.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
  return t.charAt(0).toUpperCase() + t.slice(1)
})
const decalage = computed(() => (mois.value.getDay() + 6) % 7) // semaine commençant le lundi
const jours = computed(() => {
  const a = mois.value.getFullYear()
  const m = mois.value.getMonth()
  return Array.from({ length: new Date(a, m + 1, 0).getDate() }, (_, i) => ({ numero: i + 1, iso: enIso(a, m, i + 1) }))
})

const resume = computed(() => {
  const { debut, fin } = choix.value
  if (!debut) return 'Touchez une date. Touchez-en une seconde pour une plage.'
  if (!fin) return `Le ${fr(debut)} — touchez une autre date pour une plage.`
  return `Du ${fr(debut)} au ${fr(fin)}`
})
</script>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.calendrier {
  background: var(--c-surface);
  border-radius: 12px;
  padding: 18px;
  width: 90%;
  max-width: 340px;
  max-height: 92vh;
  overflow-y: auto;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.15);
  color: var(--c-text);
}

.cal-entete {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.cal-nav {
  width: 36px;
  height: 36px;
  border: 1px solid var(--c-border);
  border-radius: 8px;
  background: var(--c-surface);
  color: var(--c-text);
  font-size: 18px;
  cursor: pointer;
}

.cal-grille {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 2px;
}

.cal-jour-semaine {
  font-size: 11px;
  color: var(--c-muted);
  text-align: center;
  padding: 4px 0;
}

.cal-jour {
  position: relative;
  height: 38px;
  border: 1px solid transparent;
  border-radius: 8px;
  background: none;
  color: var(--c-text);
  font-size: 14px;
  cursor: pointer;
}

.cal-jour.aujourdhui {
  border-color: var(--c-border-strong);
}

.cal-jour.avec-seance::after {
  content: '';
  position: absolute;
  left: 50%;
  bottom: 4px;
  width: 4px;
  height: 4px;
  margin-left: -2px;
  border-radius: 50%;
  background: #2563eb;
}

.cal-jour.dedans {
  background: var(--c-tint-blue);
}

.cal-jour.borne {
  background: #2563eb;
  color: white;
  font-weight: 700;
}

.cal-jour.borne.avec-seance::after {
  background: white;
}

.cal-resume {
  min-height: 36px;
  margin: 10px 0;
  font-size: 13px;
  color: var(--c-muted);
}

.cal-actions {
  display: flex;
  gap: 8px;
}

.cal-espace {
  flex: 1;
}

.cal-bouton {
  padding: 8px 14px;
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  background: var(--c-surface);
  color: var(--c-text);
  font-size: 14px;
  cursor: pointer;
}

.cal-bouton.principal {
  border: none;
  background: #2563eb;
  color: white;
  font-weight: 600;
}

.cal-bouton:disabled {
  opacity: 0.4;
  cursor: default;
}
</style>
