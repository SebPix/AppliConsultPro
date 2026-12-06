<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import {
  session, MIN_PASSPHRASE, signInWithGoogle, signOutOfSync, refreshAccess, createVault, joinVault,
  hasLocalData, requestAccess, loadMembers, approve, refuse, revoke, changePassphrase, updateHint,
  syncNow, resolveWipe, lockApp
} from '../sync/session.js'

// --- formulaires ---
const pass1 = ref('')
const pass2 = ref('')
const hint = ref('')
const showPass = ref(false)
const formError = ref('')
const formInfo = ref('')
const localData = ref(false)
const joinMode = ref('merge') // 'merge' | 'replace' (seulement si l'appareil contient déjà des données)

const oldPass = ref('')
const showChange = ref(false)
const showHintEdit = ref(false)
const hintEdit = ref('')

const resetForm = () => {
  pass1.value = ''; pass2.value = ''; hint.value = ''
  oldPass.value = ''; formError.value = ''; formInfo.value = ''
}

const messageOf = (e) => e?.message || String(e)

onMounted(async () => {
  localData.value = await hasLocalData()
  if (session.isOwner && session.access === 'ok') loadMembers()
})
watch(() => [session.access, session.isOwner], () => {
  resetForm()
  if (session.isOwner && session.access === 'ok') loadMembers()
})

const passTooShort = computed(() => pass1.value.length > 0 && pass1.value.length < MIN_PASSPHRASE)
const passMismatch = computed(() => pass2.value.length > 0 && pass1.value !== pass2.value)

const doCreate = async () => {
  formError.value = ''
  if (pass1.value.length < MIN_PASSPHRASE) { formError.value = `Au moins ${MIN_PASSPHRASE} caractères.`; return }
  if (pass1.value !== pass2.value) { formError.value = 'Les deux saisies sont différentes.'; return }
  try {
    await createVault(pass1.value, hint.value)
    resetForm()
  } catch (e) { formError.value = messageOf(e) }
}

const doJoin = async () => {
  formError.value = ''
  if (!pass1.value) { formError.value = 'Saisissez la phrase secrète.'; return }
  try {
    const replaceLocal = !localData.value || joinMode.value === 'replace'
    await joinVault(pass1.value, { replaceLocal })
    resetForm()
  } catch (e) { formError.value = messageOf(e) }
}

const doRequest = () => requestAccess()

const doChangePass = async () => {
  formError.value = ''; formInfo.value = ''
  if (pass1.value !== pass2.value) { formError.value = 'Les deux saisies sont différentes.'; return }
  try {
    await changePassphrase(oldPass.value, pass1.value, hint.value || session.hint)
    formInfo.value = 'Phrase secrète modifiée. Communiquez-la aux invités.'
    oldPass.value = ''; pass1.value = ''; pass2.value = ''
    showChange.value = false
  } catch (e) { formError.value = messageOf(e) }
}

const doHint = async () => {
  formError.value = ''; formInfo.value = ''
  try {
    await updateHint(hintEdit.value)
    formInfo.value = 'Indice enregistré.'
    showHintEdit.value = false
  } catch (e) { formError.value = messageOf(e) }
}

const guarded = async (fn, arg) => {
  formError.value = ''
  try { await fn(arg) } catch (e) { formError.value = messageOf(e) }
}

const statusText = computed(() => {
  const s = session.status
  switch (s.state) {
    case 'syncing': return '⏳ Synchronisation en cours…'
    case 'offline': return '📴 ' + (s.message || 'Hors ligne')
    case 'quota': return '⚠️ ' + s.message
    case 'error': return '❌ ' + (s.message || 'Erreur')
    case 'attention': return '⚠️ ' + (s.message || 'Action requise')
    default:
      return s.lastSyncAt
        ? `✅ Synchronisé le ${new Date(s.lastSyncAt).toLocaleString('fr-FR')}`
        : '✅ Prêt (première synchronisation en cours…)'
  }
})
</script>

<template>
  <div class="sync-box">
    <h4>🔐 Synchronisation sécurisée</h4>

    <!-- Non configuré -->
    <p v-if="!session.configured" class="muted">
      La synchronisation n'est pas encore configurée : les données restent uniquement sur cet appareil.
      (Voir <strong>CONFIG-FIREBASE.md</strong>.)
    </p>

    <p v-else-if="!session.authChecked" class="muted">Chargement…</p>

    <template v-else>
      <p v-if="session.error" class="msg error">{{ session.error }}</p>

      <!-- Pas connecté -->
      <template v-if="session.access === 'signedOut'">
        <p class="muted">
          <template v-if="session.vaultLocal">
            Cet appareil est protégé par votre phrase secrète mais n'est pas connecté : les données ne se synchronisent pas.
          </template>
          <template v-else>
            Retrouvez vos données sur tous vos appareils. Elles sont chiffrées sur l'appareil avant l'envoi :
            ni Google ni personne d'autre ne peut les lire sans votre phrase secrète.
          </template>
        </p>
        <button class="btn-secondary-action" :disabled="session.busy" @click="signInWithGoogle">
          Se connecter avec Google
        </button>
      </template>

      <p v-else-if="session.access === 'checking'" class="muted">Vérification de votre accès…</p>

      <!-- Propriétaire : création du coffre -->
      <template v-else-if="session.access === 'owner-setup'">
        <p class="muted">
          Connecté : <strong>{{ session.user?.email }}</strong>. Choisissez la <strong>phrase secrète</strong> qui chiffrera
          toutes vos données.
        </p>
        <p class="msg warn">
          ⚠️ Si vous perdez cette phrase, <strong>personne ne pourra récupérer</strong> les données synchronisées
          (ni Google, ni le développeur). Conservez-la en lieu sûr et faites des exports JSON réguliers.
        </p>
        <form class="form" @submit.prevent="doCreate">
          <label>Phrase secrète (au moins {{ MIN_PASSPHRASE }} caractères)</label>
          <div class="row">
            <input :type="showPass ? 'text' : 'password'" v-model="pass1" autocomplete="new-password" autocapitalize="off" spellcheck="false" />
            <button type="button" class="eye" @click="showPass = !showPass">{{ showPass ? '🙈' : '👁️' }}</button>
          </div>
          <small v-if="passTooShort" class="msg error">Trop courte.</small>
          <label>Confirmez la phrase secrète</label>
          <input :type="showPass ? 'text' : 'password'" v-model="pass2" autocomplete="new-password" autocapitalize="off" spellcheck="false" />
          <small v-if="passMismatch" class="msg error">Les deux saisies sont différentes.</small>
          <label>Indice (affiché sur l'écran de verrouillage — <em>ne l'écrivez pas en clair dedans</em>)</label>
          <input type="text" v-model="hint" maxlength="120" placeholder="Ex. : le prénom de mon premier chat + l'année" />
          <button type="submit" class="btn-primary" :disabled="session.busy || passTooShort || passMismatch || !pass1 || !pass2">
            {{ session.busy ? 'Chiffrement…' : 'Créer le coffre et synchroniser' }}
          </button>
        </form>
        <p v-if="formError" class="msg error">{{ formError }}</p>
      </template>

      <!-- Invité approuvé : saisie de la phrase -->
      <template v-else-if="session.access === 'needs-passphrase'">
        <p class="muted">
          Connecté : <strong>{{ session.user?.email }}</strong>. Un coffre existe. Saisissez la phrase secrète
          (communiquée par le propriétaire) pour déverrouiller les données sur cet appareil.
        </p>
        <div v-if="localData" class="box">
          <p class="muted"><strong>Cet appareil contient déjà des données.</strong></p>
          <label class="radio"><input type="radio" value="merge" v-model="joinMode" />
            Les ajouter à celles du coffre (risque de doublons si ce sont les mêmes patients)</label>
          <label class="radio"><input type="radio" value="replace" v-model="joinMode" />
            Les remplacer par celles du coffre (les données locales de cet appareil seront effacées)</label>
        </div>
        <form class="form" @submit.prevent="doJoin">
          <div class="row">
            <input :type="showPass ? 'text' : 'password'" v-model="pass1" placeholder="Phrase secrète" autocomplete="current-password" autocapitalize="off" spellcheck="false" />
            <button type="button" class="eye" @click="showPass = !showPass">{{ showPass ? '🙈' : '👁️' }}</button>
          </div>
          <p v-if="session.cloudMeta?.hint" class="hint">💡 Indice : {{ session.cloudMeta.hint }}</p>
          <button type="submit" class="btn-primary" :disabled="session.busy || !pass1">
            {{ session.busy ? 'Vérification…' : 'Déverrouiller et synchroniser' }}
          </button>
        </form>
        <p v-if="formError" class="msg error">{{ formError }}</p>
      </template>

      <!-- Compte non approuvé -->
      <template v-else-if="session.access === 'none'">
        <p class="muted">
          Le compte <strong>{{ session.user?.email }}</strong> n'a pas accès à ce coffre.
          Vous pouvez envoyer une demande au propriétaire.
        </p>
        <button class="btn-secondary-action" :disabled="session.busy" @click="doRequest">Demander l'accès</button>
        <button class="btn-secondary-action" @click="signOutOfSync">Changer de compte</button>
      </template>

      <template v-else-if="session.access === 'pending'">
        <p class="muted">
          ⏳ Demande envoyée pour <strong>{{ session.user?.email }}</strong>. Elle doit être approuvée par le propriétaire.
        </p>
        <button class="btn-secondary-action" @click="refreshAccess">Actualiser</button>
        <button class="btn-secondary-action" @click="signOutOfSync">Se déconnecter</button>
      </template>

      <template v-else-if="session.access === 'mismatch'">
        <p class="msg error">
          Le coffre en ligne n'est pas celui de cet appareil (il a été recréé). Par sécurité, rien n'est synchronisé.
          Exportez vos données (JSON) puis contactez le propriétaire.
        </p>
        <button class="btn-secondary-action" @click="signOutOfSync">Se déconnecter</button>
      </template>

      <template v-else-if="session.access === 'error'">
        <p class="msg error">Impossible de contacter le serveur. Vérifiez votre connexion.</p>
        <button class="btn-secondary-action" @click="refreshAccess">Réessayer</button>
      </template>

      <!-- Tout est en place -->
      <template v-else-if="session.access === 'ok'">
        <p class="muted">
          Compte : <strong>{{ session.user?.email }}</strong>
          <span v-if="session.isOwner" class="badge">Propriétaire</span>
          <span v-else class="badge guest">Invité</span>
        </p>
        <p class="status">{{ statusText }}</p>
        <p v-if="session.status.unreadable" class="msg warn">
          {{ session.status.unreadable }} fiche(s) du cloud n'ont pas pu être lues et ont été ignorées.
        </p>

        <div v-if="session.status.wipe" class="box warn-box">
          <p>
            ⚠️ Cet appareil ne contient plus de données, alors que le coffre en contient
            <strong>{{ session.status.wipe.count }}</strong>. La suppression en ligne a été suspendue par sécurité.
          </p>
          <button class="btn-primary" @click="resolveWipe('restore')">Restaurer depuis le coffre</button>
          <button class="btn-secondary-action" @click="resolveWipe('delete')">Supprimer aussi dans le coffre</button>
        </div>

        <div class="actions">
          <button class="btn-secondary-action" @click="syncNow">🔄 Synchroniser maintenant</button>
          <button class="btn-secondary-action" @click="lockApp">🔒 Verrouiller maintenant</button>
          <button class="btn-secondary-action" @click="signOutOfSync">Se déconnecter du compte</button>
        </div>

        <p class="muted small">
          🛡️ Pour une double authentification réelle, activez la <strong>validation en 2 étapes</strong> de votre compte Google
          (idéalement avec une <strong>clé d'accès</strong>). Elle protège l'accès au compte ; la phrase secrète protège le contenu.
        </p>

        <!-- Gestion des invités -->
        <div v-if="session.isOwner" class="owner-zone">
          <h5>👥 Accès invités</h5>
          <p v-if="!session.requests.length && !session.members.length" class="muted small">Aucun invité pour le moment. Un invité se connecte avec son compte Google puis demande l'accès ; vous l'approuvez ici et lui communiquez la phrase secrète par un autre canal.</p>

          <div v-for="r in session.requests" :key="r.uid" class="member pending">
            <span>🕓 {{ r.email }} <small>(demande)</small></span>
            <span>
              <button class="mini ok" @click="guarded(approve, r)">Approuver</button>
              <button class="mini" @click="guarded(refuse, r)">Refuser</button>
            </span>
          </div>
          <div v-for="m in session.members" :key="m.uid" class="member">
            <span>✅ {{ m.email }}</span>
            <button class="mini danger" @click="guarded(revoke, m)">Révoquer</button>
          </div>
          <button class="btn-secondary-action" @click="loadMembers">Actualiser la liste</button>
          <p class="muted small">
            Révoquer un invité bloque son accès au coffre. S'il a déjà vu la phrase secrète, changez-la aussi.
          </p>

          <h5>🔑 Phrase secrète et indice</h5>
          <button class="btn-secondary-action" @click="showChange = !showChange">Changer la phrase secrète</button>
          <button class="btn-secondary-action" @click="showHintEdit = !showHintEdit; hintEdit = session.hint">Modifier l'indice</button>

          <form v-if="showChange" class="form" @submit.prevent="doChangePass">
            <input type="password" v-model="oldPass" placeholder="Phrase secrète actuelle" autocomplete="current-password" />
            <input :type="showPass ? 'text' : 'password'" v-model="pass1" placeholder="Nouvelle phrase secrète" autocomplete="new-password" />
            <input :type="showPass ? 'text' : 'password'" v-model="pass2" placeholder="Confirmer la nouvelle phrase" autocomplete="new-password" />
            <input type="text" v-model="hint" maxlength="120" :placeholder="'Nouvel indice (actuel : ' + (session.hint || 'aucun') + ')'" />
            <label class="radio"><input type="checkbox" v-model="showPass" /> Afficher les saisies</label>
            <button type="submit" class="btn-primary" :disabled="!oldPass || !pass1 || pass1 !== pass2 || pass1.length < MIN_PASSPHRASE">Valider</button>
          </form>

          <form v-if="showHintEdit" class="form" @submit.prevent="doHint">
            <input type="text" v-model="hintEdit" maxlength="120" placeholder="Indice" />
            <button type="submit" class="btn-primary">Enregistrer l'indice</button>
          </form>
        </div>
        <p v-if="formInfo" class="msg ok">{{ formInfo }}</p>
        <p v-if="formError" class="msg error">{{ formError }}</p>
      </template>
    </template>
  </div>
</template>

<style scoped>
.sync-box { border: 1px solid var(--c-border); border-radius: 10px; padding: 14px; margin: 14px 0; background: var(--c-page); }
h4 { margin: 0 0 8px; color: var(--c-text); }
h5 { margin: 16px 0 6px; color: var(--c-text-2); }
.muted { color: var(--c-muted); font-size: 13px; line-height: 1.45; margin: 6px 0; }
.small { font-size: 12px; }
.status { font-size: 14px; margin: 8px 0; color: var(--c-text-strong); }
.msg { font-size: 13px; margin: 8px 0; }
.msg.error { color: var(--c-danger); }
.msg.ok { color: var(--c-success); }
.msg.warn { background: var(--c-tint-yellow-2); border: 1px solid var(--c-bd-yellow); color: #78350f; padding: 8px 10px; border-radius: 8px; }
.form { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.form label { font-size: 13px; color: var(--c-text-2); }
.form input[type="text"], .form input[type="password"] {
  padding: 9px 10px; border: 1px solid var(--c-border-strong); border-radius: 8px; font-size: 15px; width: 100%; box-sizing: border-box;
}
.row { display: flex; gap: 6px; }
.row input { flex: 1; min-width: 0; }
.eye { width: 40px; border: 1px solid var(--c-border-strong); border-radius: 8px; background: var(--c-hover); cursor: pointer; }
.hint { background: var(--c-tint-yellow); border: 1px solid var(--c-bd-yellow); border-radius: 8px; padding: 8px 10px; font-size: 13px; color: var(--c-tx-yellow); margin: 0; }
.radio { display: flex; gap: 8px; align-items: flex-start; font-size: 13px; color: var(--c-text-2); margin: 6px 0; }
.box { border: 1px solid var(--c-border); border-radius: 8px; padding: 10px; background: var(--c-surface); margin: 8px 0; }
.warn-box { border-color: var(--c-bd-yellow); background: var(--c-tint-yellow-2); font-size: 13px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
.badge { background: var(--c-tint-blue-2); color: var(--c-link-2); font-size: 11px; padding: 2px 8px; border-radius: 999px; margin-left: 6px; }
.badge.guest { background: var(--c-track); color: var(--c-text-3); }
.owner-zone { margin-top: 14px; border-top: 1px solid var(--c-border); padding-top: 6px; }
.member { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 0; font-size: 13px; border-bottom: 1px dashed var(--c-border); }
.mini { border: 1px solid var(--c-border-strong); background: var(--c-surface); border-radius: 6px; padding: 4px 10px; cursor: pointer; font-size: 12px; margin-left: 4px; }
.mini.ok { background: #16a34a; color: white; border-color: #16a34a; }
.mini.danger { color: var(--c-danger); border-color: var(--c-bd-red); }
</style>
