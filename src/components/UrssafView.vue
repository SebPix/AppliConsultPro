<template>
  <div class="urssaf-container card">
    <h3>URSSAF - Récapitulatif des recettes</h3>

    <!-- Section Trimestres -->
    <div class="urssaf-section">
      <h4>Récapitulatif par trimestre ({{ anneeCourante }})</h4>
      <div class="table-rows">
        <div v-for="l in bilan.lignes" :key="l.numero" class="urssaf-row">
          <span>{{ l.label }} ({{ l.mois }})</span>
          <div class="montant-et-declaration">
            <strong>{{ euros(l.ca) }}</strong>
            <div class="bloc-declaration">
              <button
                type="button"
                class="btn-declaration"
                :class="{ declare: l.declaration && !l.ecart, differe: l.declaration && l.ecart }"
                @click="ouvrirDeclaration(l)"
              >
                {{ l.declaration ? 'Déclaré' : 'Déclaration' }}
              </button>
              <small v-if="l.declaration && l.ecart" class="detail-declaration differe">{{ euros(l.declare) }}</small>
              <small v-if="l.declaration?.date" class="detail-declaration">le {{ dateFr(l.declaration.date) }}</small>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Section Total Annuel -->
    <div class="urssaf-section total-section">
      <h4>Total Annuel</h4>
      <div class="urssaf-row total-row">
        <span>Chiffre d'affaires brut</span>
        <strong class="total-amount">{{ euros(bilan.totaux.ca) }}</strong>
      </div>
    </div>

    <!-- Récapitulatif des déclarations -->
    <div class="urssaf-section">
      <h4>Récapitulatif des déclarations ({{ anneeCourante }})</h4>
      <div class="table-rows">
        <div v-for="l in bilan.lignes" :key="l.numero" class="urssaf-row">
          <span>{{ l.label }}</span>
          <strong v-if="l.declaration">{{ euros(l.declare) }}</strong>
          <span v-else class="a-venir">à venir</span>
        </div>
        <div class="urssaf-row ligne-total">
          <strong>Total déclaré</strong>
          <strong>{{ euros(bilan.totaux.declare) }}</strong>
        </div>
      </div>
      <div class="notes-declarations">
        <p v-if="bilan.nbNonDeclares > 0">
          Reste à régler : <strong>{{ euros(bilan.totaux.resteARegler) }}</strong>
          <small>(recettes des trimestres non encore déclarés)</small>
        </p>
        <p v-if="bilan.totaux.manque > 0" class="note-manque">
          ⚠️ Manque à payer : <strong>{{ euros(bilan.totaux.manque) }}</strong>
          <small>(montant déclaré inférieur aux recettes)</small>
        </p>
        <p v-if="bilan.totaux.trop > 0" class="note-trop">
          ℹ️ Trop payé : <strong>{{ euros(bilan.totaux.trop) }}</strong>
          <small>(montant déclaré supérieur aux recettes)</small>
        </p>
      </div>
    </div>

    <!-- Récapitulatif des charges et paiements -->
    <section>
      <h4 class="titre-charges">Récapitulatif des charges et paiements</h4>
      <div class="encadre-charges">
        <button type="button" class="btn-taux" @click="ouvrirTaux" title="Modifier les taux appliqués">
          <strong>Taux appliqués :</strong> {{ pourcent(taux.taux1) }} + {{ pourcent(taux.taux2) }} ✏️
        </button>

        <div class="tableau-defilant">
          <table class="tableau-charges">
            <thead>
              <tr>
                <th>Trim.</th>
                <th class="deux-lignes">Chiffre<br />d'affaires</th>
                <th class="deux-lignes">CA<br />déclaré</th>
                <th class="deux-lignes">Taux<br />appliqué</th>
                <th>Charges</th>
                <th>Paiement</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="l in bilan.lignes" :key="l.numero">
                <td>T{{ l.numero }}</td>
                <td>{{ euros(l.ca) }}</td>
                <td>{{ l.declaration ? euros(l.declare) : '—' }}</td>
                <td>{{ pourcent(bilan.tauxTotal) }}</td>
                <td class="col-charges">{{ l.declaration ? euros(l.charges) : '—' }}</td>
                <td>
                  <span v-if="l.statut === 'avenir'" class="a-venir">à venir</span>
                  <div v-else class="bloc-paiement">
                    <button
                      type="button"
                      class="btn-statut"
                      :class="l.statut"
                      @click="ouvrirPaiement(l)"
                      :title="l.statut === 'paye' ? 'Modifier le paiement' : 'Indiquer le paiement'"
                    >
                      {{ l.statut === 'paye' ? 'payé' : 'à payer' }}
                    </button>
                    <small v-if="l.statut === 'paye' && l.declaration.datePaiement" class="detail-declaration">
                      le {{ dateFr(l.declaration.datePaiement) }}
                    </small>
                  </div>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td>{{ euros(bilan.totaux.ca) }}</td>
                <td>{{ euros(bilan.totaux.declare) }}</td>
                <td>{{ pourcent(bilan.tauxTotal) }}</td>
                <td class="col-charges">{{ euros(bilan.totaux.charges) }}</td>
                <td class="total-paiements">
                  <span class="texte-paye">payé : {{ euros(bilan.totaux.chargesPayees) }}</span>
                  <span class="texte-apayer">à payer : {{ euros(bilan.totaux.chargesAPayer) }}</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p class="aide-charges">Charges calculées sur le CA déclaré. Touchez « à payer » une fois le paiement effectué.</p>
      </div>
    </section>

    <!-- FENÊTRE : DÉCLARATION D'UN TRIMESTRE -->
    <div v-if="saisie" class="modal-backdrop" @mousedown.self="saisie = null">
      <form class="modal-box" @submit.prevent="validerDeclaration">
        <h3>Déclaration — {{ saisie.label }} {{ anneeCourante }}</h3>
        <p class="rappel">Recettes du trimestre : <strong>{{ euros(saisie.ca) }}</strong></p>

        <label class="champ">
          <span>Montant déclaré (€)</span>
          <input v-model="saisie.montant" type="text" inputmode="decimal" placeholder="0,00" />
        </label>
        <button type="button" class="btn-lien" @click="saisie.montant = saisie.ca.toFixed(2)">
          Reprendre le montant des recettes
        </button>

        <label class="champ">
          <span>Date de la déclaration (facultatif)</span>
          <input v-model="saisie.date" type="date" />
        </label>

        <p v-if="erreur" class="erreur">{{ erreur }}</p>

        <div class="modal-actions">
          <button v-if="saisie.existe" type="button" class="btn-supprimer" @click="supprimerDeclaration">
            Supprimer la déclaration
          </button>
          <span class="espace"></span>
          <button type="button" class="btn-annuler" @click="saisie = null">Annuler</button>
          <button type="submit" class="btn-valider">Valider</button>
        </div>
      </form>
    </div>

    <!-- FENÊTRE : PAIEMENT DES CHARGES D'UN TRIMESTRE -->
    <div v-if="saisiePaiement" class="modal-backdrop" @mousedown.self="saisiePaiement = null">
      <form class="modal-box" @submit.prevent="validerPaiement">
        <h3>Paiement — {{ saisiePaiement.label }} {{ anneeCourante }}</h3>
        <p class="rappel">Charges : <strong>{{ euros(saisiePaiement.charges) }}</strong></p>

        <label class="champ">
          <span>Payé le : (facultatif)</span>
          <input v-model="saisiePaiement.date" type="date" />
        </label>

        <div class="modal-actions">
          <button v-if="saisiePaiement.dejaPaye" type="button" class="btn-supprimer" @click="annulerPaiement">
            Effacer ce paiement
          </button>
          <span class="espace"></span>
          <button type="button" class="btn-annuler" @click="saisiePaiement = null">Annuler</button>
          <button type="submit" class="btn-valider">Valider</button>
        </div>
      </form>
    </div>

    <!-- FENÊTRE : TAUX APPLIQUÉS -->
    <div v-if="saisieTaux" class="modal-backdrop" @mousedown.self="saisieTaux = null">
      <form class="modal-box" @submit.prevent="validerTaux">
        <h3>Taux appliqués ({{ anneeCourante }})</h3>
        <label class="champ">
          <span>Taux 1 (%)</span>
          <input v-model="saisieTaux.taux1" type="text" inputmode="decimal" />
        </label>
        <label class="champ">
          <span>Taux 2 (%)</span>
          <input v-model="saisieTaux.taux2" type="text" inputmode="decimal" />
        </label>
        <p v-if="erreur" class="erreur">{{ erreur }}</p>
        <div class="modal-actions">
          <span class="espace"></span>
          <button type="button" class="btn-annuler" @click="saisieTaux = null">Annuler</button>
          <button type="submit" class="btn-valider">Valider</button>
        </div>
      </form>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { db } from '../db.js'
import { TAUX_DEFAUT, bilanUrssaf, recettesParTrimestre, laPlusRecente, lireNombre } from '../urssaf.js'

// 1. Récupération du projet actif transmis par App.vue
const props = defineProps({
  projectId: {
    type: [Number, String],
    required: true
  },
  annee: { // année du projet actif
    type: Number,
    default: () => new Date().getFullYear()
  }
})

const seances = ref([])
const enregistrements = ref([]) // déclarations (trimestre 1 à 4) et taux (trimestre 0) de l'année
const saisie = ref(null)
const saisieTaux = ref(null)
const saisiePaiement = ref(null)
const erreur = ref('')
const anneeCourante = props.annee // année du projet (le composant est recréé si elle change)

const duProjetEtDeLAnnee = (d) => String(d.projectId) === String(props.projectId) && d.annee === anneeCourante

// 2. Chargement des données rattachées au projet actif
const chargerDonnees = async () => {
  const toutesLesSeances = await db.seances.toArray()
  seances.value = toutesLesSeances.filter(s => s.projectId === props.projectId)
  enregistrements.value = (await db.declarations.toArray()).filter(duProjetEtDeLAnnee)
}

const taux = computed(() => {
  const r = laPlusRecente(enregistrements.value, 0)
  return r ? { taux1: r.taux1, taux2: r.taux2 } : { ...TAUX_DEFAUT }
})

const bilan = computed(() =>
  bilanUrssaf(recettesParTrimestre(seances.value, anneeCourante), enregistrements.value, taux.value)
)

const euros = (n) => `${(Number(n) || 0).toFixed(2)} €`
// « 23,2 % » mais « 0,20 % »
const pourcent = (n) =>
  `${Number(n).toLocaleString('fr-FR', { minimumFractionDigits: Number(n) < 1 ? 2 : 1, maximumFractionDigits: 3 })} %`
const dateFr = (iso) => iso.split('-').reverse().join('/')

// 3. Déclarations
const ouvrirDeclaration = (l) => {
  erreur.value = ''
  saisie.value = {
    trimestre: l.numero,
    label: l.label,
    ca: l.ca,
    existe: !!l.declaration,
    montant: l.declaration ? l.declare.toFixed(2) : '',
    date: l.declaration?.date || ''
  }
}

// Écrit la ligne (trimestre) du projet pour l'année : mise à jour si elle existe, sinon création
const enregistrer = async (trimestre, valeurs) => {
  const existant = laPlusRecente(enregistrements.value, trimestre)
  if (existant) await db.declarations.update(existant.id, valeurs)
  else await db.declarations.add({ projectId: props.projectId, annee: anneeCourante, trimestre, ...valeurs })
  await chargerDonnees()
}

const validerDeclaration = async () => {
  const montant = lireNombre(saisie.value.montant)
  if (montant === null) {
    erreur.value = 'Indiquez le montant déclaré (0 est possible).'
    return
  }
  const { trimestre, date } = saisie.value
  saisie.value = null
  await enregistrer(trimestre, { montant, date: date || '' })
}

const supprimerDeclaration = async () => {
  const { trimestre, label } = saisie.value
  if (!confirm(`Supprimer la déclaration du ${label.toLowerCase()} ?`)) return
  const ids = enregistrements.value.filter(d => d.trimestre === trimestre).map(d => d.id)
  saisie.value = null
  await db.declarations.bulkDelete(ids)
  await chargerDonnees()
}

// Paiement des charges : « Valider » marque le trimestre payé (la date est facultative)
const ouvrirPaiement = (l) => {
  saisiePaiement.value = {
    trimestre: l.numero,
    label: l.label,
    charges: l.charges,
    dejaPaye: l.statut === 'paye',
    date: l.declaration.datePaiement || ''
  }
}

const validerPaiement = async () => {
  const { trimestre, date } = saisiePaiement.value
  saisiePaiement.value = null
  await enregistrer(trimestre, { paye: true, datePaiement: date || '' })
}

const annulerPaiement = async () => {
  const { trimestre } = saisiePaiement.value
  saisiePaiement.value = null
  await enregistrer(trimestre, { paye: false, datePaiement: '' })
}

// 4. Taux appliqués
const ouvrirTaux = () => {
  erreur.value = ''
  const texte = (n) => String(n).replace('.', ',')
  saisieTaux.value = { taux1: texte(taux.value.taux1), taux2: texte(taux.value.taux2) }
}

const validerTaux = async () => {
  const taux1 = lireNombre(saisieTaux.value.taux1)
  const taux2 = lireNombre(saisieTaux.value.taux2)
  if (taux1 === null || taux2 === null || taux1 > 100 || taux2 > 100) {
    erreur.value = 'Indiquez deux pourcentages entre 0 et 100.'
    return
  }
  saisieTaux.value = null
  await enregistrer(0, { taux1, taux2 })
}

// 5. Recalcul automatique lors d'un changement de projet
watch(() => props.projectId, () => {
  chargerDonnees()
})

onMounted(() => {
  chargerDonnees()
})
</script>

<style scoped>
.urssaf-container {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.urssaf-section {
  border: 1px solid var(--c-border);
  border-radius: 10px;
  padding: 18px;
  background-color: var(--c-page);
}

.urssaf-section h4,
.titre-charges {
  font-size: 14px;
  font-weight: 700;
  color: var(--c-text-2);
  margin-bottom: 12px;
}

.table-rows {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.urssaf-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  font-size: 14px;
  color: var(--c-text);
  padding-bottom: 8px;
  border-bottom: 1px solid var(--c-border);
}

.urssaf-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.total-section {
  background-color: var(--c-tint-blue);
  border-color: var(--c-bd-blue);
}

.total-row {
  border-bottom: none;
  font-size: 16px;
}

.total-amount {
  font-size: 20px;
  color: var(--c-success);
}

/* Bouton Déclaration à droite de chaque montant */
.montant-et-declaration {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.montant-et-declaration > strong {
  line-height: 32px;
}

.bloc-declaration {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 110px;
}

.btn-declaration {
  width: 100%;
  height: 32px;
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  background: var(--c-surface);
  color: var(--c-text);
  font-size: 13px;
  cursor: pointer;
}

.btn-declaration.declare {
  background: #15803d;
  border-color: #15803d;
  color: white;
  font-weight: 600;
}

.btn-declaration.differe {
  background: #dc2626;
  border-color: #dc2626;
  color: white;
  font-weight: 600;
}

.detail-declaration {
  font-size: 11px;
  color: var(--c-muted);
  margin-top: 2px;
}

.detail-declaration.differe {
  color: var(--c-danger);
  font-weight: 600;
}

.a-venir {
  color: var(--c-faint);
  font-style: italic;
}

.ligne-total {
  font-size: 15px;
}

.notes-declarations p {
  margin-top: 10px;
  font-size: 14px;
  color: var(--c-text);
}

.notes-declarations small {
  color: var(--c-muted);
  margin-left: 4px;
}

.notes-declarations .note-manque {
  color: var(--c-danger);
}

.notes-declarations .note-trop {
  color: var(--c-navy);
}

/* Charges et paiements */
.encadre-charges {
  border: 1px solid var(--c-navy);
  border-radius: 10px;
  padding: 16px;
}

.btn-taux {
  background: none;
  border: none;
  padding: 4px 0;
  margin-bottom: 10px;
  font-size: 14px;
  color: var(--c-text);
  cursor: pointer;
}

.tableau-defilant {
  overflow-x: auto;
}

.tableau-charges {
  width: 100%;
  border-collapse: collapse;
  font-size: 14px;
  color: var(--c-text);
}

.tableau-charges th,
.tableau-charges td {
  padding: 9px 8px;
  text-align: right;
  border-bottom: 1px solid var(--c-border);
  white-space: nowrap;
}

.tableau-charges th {
  font-size: 12px;
  color: var(--c-muted);
  font-weight: 600;
}

/* Colonnes « Trim. » et « Paiement » centrées ; en-têtes sur deux lignes alignés en bas */
.tableau-charges th:first-child,
.tableau-charges td:first-child,
.tableau-charges th:last-child,
.tableau-charges td:last-child {
  text-align: center;
}

.tableau-charges thead th {
  vertical-align: bottom;
  line-height: 1.25;
}

.tableau-charges thead th.deux-lignes {
  text-align: center;
}

.tableau-charges tfoot td {
  border-bottom: none;
  border-top: 2px solid var(--c-navy);
  font-weight: 700;
}

.tableau-charges .col-charges {
  font-weight: 700;
  color: var(--c-navy);
}

.bloc-paiement {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
}

.btn-statut {
  background: none;
  border: 1px solid currentColor;
  border-radius: 999px;
  padding: 3px 12px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.btn-statut.paye,
.texte-paye {
  color: var(--c-success-2);
}

.btn-statut.apayer,
.texte-apayer {
  color: var(--c-danger);
}

.total-paiements span {
  display: block;
  font-size: 12px;
}

.aide-charges {
  margin-top: 8px;
  font-size: 12px;
  color: var(--c-muted);
}

/* Fenêtres : centrées, arrière-plan flouté */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 100;
}

.modal-box {
  background: var(--c-surface);
  padding: 24px;
  border-radius: 12px;
  width: 90%;
  max-width: 420px;
  max-height: 85vh;
  overflow-y: auto;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.15);
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rappel {
  font-size: 14px;
  color: var(--c-muted);
}

.champ {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 13px;
  color: var(--c-text-2);
}

.champ input {
  padding: 9px 12px;
  border: 1px solid var(--c-border-strong);
  border-radius: 6px;
  font-size: 16px; /* 16 px : évite le zoom automatique sur iPad / iPhone */
  background: var(--c-surface);
  color: var(--c-text);
}

.btn-lien {
  align-self: flex-start;
  background: none;
  border: none;
  padding: 0;
  font-size: 12px;
  color: var(--c-link);
  text-decoration: underline;
  cursor: pointer;
}

.erreur {
  font-size: 13px;
  color: var(--c-danger);
}

.modal-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 6px;
}

.espace {
  flex: 1;
}

.btn-annuler,
.btn-valider,
.btn-supprimer {
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 14px;
  cursor: pointer;
}

.btn-annuler {
  border: 1px solid var(--c-border-strong);
  background: var(--c-surface);
  color: var(--c-text);
}

.btn-valider {
  border: none;
  background: #2563eb;
  color: white;
  font-weight: 600;
}

.btn-supprimer {
  border: 1px solid var(--c-danger);
  background: transparent;
  color: var(--c-danger);
}
</style>
