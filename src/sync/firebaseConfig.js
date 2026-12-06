// ============================================================
// CONFIGURATION FIREBASE (à renseigner une seule fois)
// ------------------------------------------------------------
// Ces valeurs sont PUBLIQUES par conception (elles identifient simplement votre
// projet Firebase) : elles peuvent être dans le dépôt. La sécurité repose sur
//   1. les règles Firestore (fichier firestore.rules), et
//   2. le chiffrement de bout en bout : sans la phrase secrète, le contenu
//      stocké dans le cloud est illisible.
//
// Mode d'emploi : voir CONFIG-FIREBASE.md à la racine du projet.
// Tant que la valeur ci-dessous est `null`, la synchronisation est désactivée
// et l'appli fonctionne exactement comme avant (données locales uniquement).
// ============================================================

export const firebaseConfig = {
  apiKey: 'AIzaSyAYvOMDc32BYPoQ4XNQnZQekOD_9ld7RZ0',
  authDomain: 'consultpro-7690c.firebaseapp.com',
  projectId: 'consultpro-7690c',
  storageBucket: 'consultpro-7690c.firebasestorage.app',
  messagingSenderId: '505739493485',
  appId: '1:505739493485:web:22f6dc78f6abd6a3413f64'
}
