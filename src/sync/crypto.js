// ============================================================
// CHIFFREMENT DE BOUT EN BOUT (WebCrypto, aucune dépendance)
// ------------------------------------------------------------
//  phrase secrète --PBKDF2--> clé de verrouillage (KEK)
//  KEK chiffre (enveloppe) la clé de données (DEK, aléatoire 256 bits)
//  DEK chiffre chaque fiche en AES-GCM avant envoi au cloud
// Le cloud ne voit jamais la phrase secrète ni la DEK en clair.
// ============================================================

const enc = new TextEncoder()
const dec = new TextDecoder()

export const KDF_ITERATIONS = 600_000 // recommandation OWASP pour PBKDF2-SHA256

// ---------- Base64 ----------
export const toB64 = (buf) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  let s = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(s)
}

export const fromB64 = (b64) => {
  const s = atob(b64)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}

export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n))

// ---------- Dérivation de la clé de verrouillage ----------
export const deriveKek = async (passphrase, saltB64, iterations = KDF_ITERATIONS) => {
  const base = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase.normalize('NFKC')),
    'PBKDF2',
    false,
    ['deriveKey']
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(saltB64), iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  )
}

// ---------- Clé de données ----------
export const generateDataKey = () =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt'])

// Enveloppe la clé de données avec la KEK
export const wrapDataKey = async (dataKey, kek) => {
  const iv = randomBytes(12)
  const raw = await crypto.subtle.exportKey('raw', dataKey)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, raw)
  return { wrapIv: toB64(iv), wrapped: toB64(ct) }
}

// Déballe la clé de données. Échoue (exception) si la phrase secrète est fausse.
// extractable=false : la clé ne pourra plus jamais être relue en clair par le code.
export const unwrapDataKey = async ({ wrapIv, wrapped }, kek, extractable = false) => {
  const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(wrapIv) }, kek, fromB64(wrapped))
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, extractable, ['encrypt', 'decrypt'])
}

// ---------- Chiffrement des fiches ----------
// `aad` (ici : l'identifiant du document) lie le chiffré à son document :
// impossible de remplacer le contenu d'une fiche par celui d'une autre.
export const encryptJson = async (dataKey, obj, aad) => {
  const iv = randomBytes(12)
  const ct = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: enc.encode(aad) },
    dataKey,
    enc.encode(JSON.stringify(obj))
  )
  return { iv: toB64(iv), ct: toB64(ct) }
}

export const decryptJson = async (dataKey, { iv, ct }, aad) => {
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(iv), additionalData: enc.encode(aad) },
    dataKey,
    fromB64(ct)
  )
  return JSON.parse(dec.decode(plain))
}

// ---------- Coffre (métadonnées locales/cloud, sans secret en clair) ----------
export const createVaultMeta = async (passphrase, hint = '') => {
  const salt = toB64(randomBytes(16))
  const kek = await deriveKek(passphrase, salt, KDF_ITERATIONS)
  const dataKey = await generateDataKey()
  const wrapped = await wrapDataKey(dataKey, kek)
  return {
    meta: { v: 1, vid: crypto.randomUUID(), kdf: 'PBKDF2-SHA256', iter: KDF_ITERATIONS, salt, ...wrapped, hint: hint.trim() },
    dataKey
  }
}

export const openVaultMeta = async (meta, passphrase, extractable = false) => {
  const kek = await deriveKek(passphrase, meta.salt, meta.iter)
  return unwrapDataKey(meta, kek, extractable)
}

// Change la phrase secrète SANS changer la clé de données (les fiches restent lisibles)
export const rewrapVaultMeta = async (meta, oldPassphrase, newPassphrase, newHint) => {
  const dataKey = await openVaultMeta(meta, oldPassphrase, true)
  const salt = toB64(randomBytes(16))
  const kek = await deriveKek(newPassphrase, salt, KDF_ITERATIONS)
  const wrapped = await wrapDataKey(dataKey, kek)
  return {
    ...meta,
    iter: KDF_ITERATIONS,
    salt,
    ...wrapped,
    hint: (newHint ?? meta.hint ?? '').trim()
  }
}
