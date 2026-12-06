<script setup>
import { ref, watch } from 'vue'
import { session, unlockWithPassphrase } from '../sync/session.js'

const passphrase = ref('')
const error = ref('')
const busy = ref(false)
const showText = ref(false)
const showHint = ref(false)

watch(passphrase, () => { if (error.value) error.value = '' })

const handleUnlock = async () => {
  if (!passphrase.value || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await unlockWithPassphrase(passphrase.value)
    passphrase.value = ''
  } catch (e) {
    error.value = e.code === 'wrong-passphrase' ? 'Phrase secrète incorrecte.' : (e.message || 'Erreur de déverrouillage')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="lock-container">
    <div class="lock-card">
      <h2>🔒 Espace Sécurisé</h2>
      <p>Entrez votre phrase secrète pour accéder à AppliConsultPro.</p>

      <form @submit.prevent="handleUnlock" class="lock-form">
        <div class="lock-row">
          <input
            :type="showText ? 'text' : 'password'"
            v-model="passphrase"
            placeholder="Phrase secrète..."
            class="lock-input"
            autocomplete="current-password"
            autocapitalize="off"
            autocorrect="off"
            spellcheck="false"
            autofocus
          />
          <button type="button" class="lock-eye" @click="showText = !showText"
                  :title="showText ? 'Masquer' : 'Afficher'">{{ showText ? '🙈' : '👁️' }}</button>
        </div>
        <button type="submit" class="lock-btn" :disabled="busy || !passphrase">
          {{ busy ? 'Vérification…' : 'Valider' }}
        </button>
      </form>

      <p v-if="error" class="error-msg">{{ error }}</p>

      <div class="hint-zone">
        <button v-if="session.hint" type="button" class="hint-btn" @click="showHint = !showHint">
          💡 {{ showHint ? "Masquer l'indice" : "Afficher l'indice" }}
        </button>
        <p v-if="showHint && session.hint" class="hint-text">{{ session.hint }}</p>
        <p v-if="!session.hint" class="hint-none">Aucun indice n'a été enregistré.</p>
      </div>

      <p class="lock-foot">
        La phrase secrète ne peut pas être récupérée si elle est perdue : les données synchronisées seraient illisibles.
      </p>
    </div>
  </div>
</template>

<style scoped>
.lock-container {
  display: flex;
  justify-content: center;
  align-items: center;
  height: 100vh;
  width: 100vw;
  background-color: var(--c-hover);
  position: fixed;
  top: 0;
  left: 0;
  z-index: 9999;
}
.lock-card {
  background: var(--c-surface);
  padding: 2.5rem;
  border-radius: 12px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.05);
  text-align: center;
  max-width: 420px;
  width: 90%;
}
.lock-card h2 { margin-bottom: 0.5rem; color: var(--c-text); }
.lock-card p { color: var(--c-muted); font-size: 14px; margin-bottom: 1.2rem; }
.lock-form { display: flex; flex-direction: column; gap: 12px; }
.lock-row { display: flex; gap: 8px; }
.lock-input {
  flex: 1;
  padding: 12px;
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  font-size: 16px;
  outline: none;
  transition: border-color 0.2s;
  min-width: 0;
}
.lock-input:focus { border-color: #3b82f6; }
.lock-eye {
  width: 46px;
  background: var(--c-hover);
  border: 1px solid var(--c-border-strong);
  border-radius: 8px;
  cursor: pointer;
  font-size: 16px;
}
.lock-btn {
  padding: 12px;
  background-color: #3b82f6;
  color: white;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
}
.lock-btn:disabled { opacity: 0.6; cursor: default; }
.lock-btn:hover:not(:disabled) { background-color: #2563eb; }
.error-msg { color: var(--c-danger-2) !important; font-size: 13px; margin-top: 10px; }
.hint-zone { margin-top: 0.4rem; }
.hint-btn {
  background: none; border: none; color: #3b82f6; cursor: pointer; font-size: 14px; padding: 6px;
}
.hint-text {
  background: var(--c-tint-yellow); border: 1px solid var(--c-bd-yellow); color: var(--c-tx-yellow) !important;
  border-radius: 8px; padding: 10px 12px; margin-top: 6px; font-size: 14px;
}
.hint-none { font-size: 12px !important; color: var(--c-faint) !important; }
.lock-foot { font-size: 12px !important; color: var(--c-faint) !important; margin-top: 1rem; margin-bottom: 0 !important; }
</style>
