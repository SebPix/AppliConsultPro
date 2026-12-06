import Dexie from 'dexie'

// Base technique du moteur de synchronisation (séparée des données de l'appli
// pour ne pas interférer avec les exports, sauvegardes et suppressions de projets).
//   known   : dernière version connue dans le cloud pour chaque fiche
//   pending : fiches reçues mais pas encore applicables (ex. séance reçue avant son patient)
//   meta    : paires clé/valeur (ex. lastS = curseur de lecture du cloud)
export const createSyncDb = (name = 'AppliSyncDB') => {
  const syncDb = new Dexie(name)
  syncDb.version(1).stores({
    known: 'id, kind',
    pending: 'id',
    meta: 'k'
  })
  return syncDb
}
