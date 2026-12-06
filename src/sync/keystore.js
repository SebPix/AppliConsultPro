import Dexie from 'dexie'

// Mémorisation de la clé de données sur CET appareil (option « ne pas redemander
// la phrase à chaque ouverture »). La clé est stockée NON EXTRACTIBLE : le code
// peut s'en servir pour déchiffrer, mais ne peut plus jamais en lire les octets.
const kdb = new Dexie('AppliKeysDB')
kdb.version(1).stores({ keys: 'name' })

export const rememberKey = (key) => kdb.keys.put({ name: 'dek', key })
export const recallKey = async () => (await kdb.keys.get('dek'))?.key || null
export const forgetKey = () => kdb.keys.delete('dek')
