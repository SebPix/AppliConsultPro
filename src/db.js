import Dexie from 'dexie'

const nouvelUuid = () => crypto.randomUUID()

// Fabrique de la base. L'appli n'en utilise qu'une (export `db` plus bas) ;
// les tests de synchronisation en créent plusieurs pour simuler plusieurs appareils.
export const createDb = (name = 'AppliDodoDB') => {
    const db = new Dexie(name)

    db.version(2).stores({
        patients: '++id, numero, nom, prenom, email, telephone',
        seances: '++id, patientId, date, montant, moyenPaiement, numeroFacture',
        factures: '++id, patientId, date, montant, payee'
    })

    // v3 : chaque fiche reçoit un identifiant universel (uuid) et une date de
    // dernière modification (updatedAt). Ils servent à synchroniser plusieurs
    // appareils sans collision d'identifiants. Les données existantes sont conservées.
    db.version(3).stores({
        patients: '++id, numero, nom, prenom, email, telephone, uuid',
        seances: '++id, patientId, date, montant, moyenPaiement, numeroFacture, uuid',
        factures: '++id, patientId, date, montant, payee, uuid'
    }).upgrade(async (tx) => {
        const now = Date.now()
        for (const tableName of ['patients', 'seances', 'factures']) {
            await tx.table(tableName).toCollection().modify((rec) => {
                if (!rec.uuid) rec.uuid = nouvelUuid()
                if (!rec.updatedAt) rec.updatedAt = now
            })
        }
    })

    // v4 : déclarations URSSAF et taux appliqués (par projet et par année ;
    // trimestre 1 à 4 = déclaration, trimestre 0 = taux)
    db.version(4).stores({
        declarations: '++id, projectId, uuid'
    })

    // ------------------------------------------------------------
    // Crochets de synchronisation
    // - création : on pose uuid + updatedAt, sauf si l'appelant fournit déjà un uuid
    //   (c'est le cas des fiches reçues du cloud)
    // - modification : on met à jour updatedAt, sauf si l'appelant le fournit
    // - tout changement prévient le moteur de synchronisation
    // ------------------------------------------------------------
    let changeListener = null
    db.onLocalChange = (fn) => { changeListener = fn }
    const prevenir = () => { try { changeListener && changeListener() } catch (e) { /* jamais bloquant */ } }

    for (const table of [db.patients, db.seances, db.factures, db.declarations]) {
        table.hook('creating', (primKey, obj) => {
            if (!obj.uuid) {
                obj.uuid = nouvelUuid()
                obj.updatedAt = Date.now()
            } else if (!obj.updatedAt) {
                obj.updatedAt = Date.now()
            }
            prevenir()
        })

        table.hook('updating', (mods) => {
            prevenir()
            if (Object.prototype.hasOwnProperty.call(mods, 'updatedAt')) return undefined
            return { updatedAt: Date.now() }
        })

        table.hook('deleting', () => {
            prevenir()
        })
    }

    return db
}

export const db = createDb('AppliDodoDB')
export const onLocalChange = (fn) => db.onLocalChange(fn)
