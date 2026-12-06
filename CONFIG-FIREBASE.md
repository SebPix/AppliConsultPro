# Mise en place de la synchronisation sécurisée (Firebase)

Ce guide se fait **une seule fois**, dans la console Firebase (affichée en français). Il ne coûte rien : on reste sur le plan
gratuit **Spark** (aucune carte bancaire demandée, et le service se bloque au lieu de facturer si un quota est dépassé).
Ne passez **pas** au forfait « Blaze » (avec facturation) si la console vous le propose.

> Le projet utilisé est un **projet dédié, nommé ConsultPro**, séparé de vos autres applications.

## 1. Le projet (déjà créé)

Le projet Firebase s'appelle **ConsultPro**. Dans la console (<https://console.firebase.google.com>), ouvrez-le depuis la liste de vos projets.
Si Google Analytics vous est proposé, il n'est pas nécessaire.

## 2. Activer la connexion Google

1. Menu de gauche : **Créer → Authentification** (parfois affiché « Authentication »), puis **Commencer** (ou **Premiers pas**).
2. Onglet **Méthode de connexion** (ou **Sign-in method**) → **Google** → activez l'interrupteur → choisissez votre
   adresse e-mail dans « Adresse e-mail d'assistance pour le projet » → **Enregistrer**.
3. Onglet **Paramètres** → **Domaines autorisés** → **Ajouter un domaine** : `sebpix.github.io`
   (`localhost` est déjà présent pour les essais en local).

## 3. Créer la base Firestore

1. Menu de gauche : **Créer → Firestore Database**, puis **Créer une base de données**.
2. Édition **Standard** si elle vous est demandée, et laissez l'identifiant `(default)`.
3. **Emplacement** : choisissez un emplacement **européen** (par exemple `eur3 (Europe)` ou `europe-west9 (Paris)`).
   ⚠️ L'emplacement ne pourra plus être modifié ensuite.
4. Mode de démarrage : **Production** (accès refusé par défaut), puis **Créer**.

## 4. Publier les règles de sécurité

1. Ouvrez le fichier [`firestore.rules`](firestore.rules).
2. Remplacez `REMPLACER@exemple.com` par l'adresse Google **du propriétaire**, **en minuscules**.
3. Dans la console : **Firestore Database → onglet Règles**. Effacez le contenu existant, collez toutes les règles,
   puis cliquez sur **Publier**.

C'est ce qui garantit que seul le propriétaire et les invités qu'il a approuvés peuvent lire ou écrire.
Ne commitez pas votre vraie adresse dans le dépôt (public) : collez la version personnalisée directement dans la console.

## 5. Récupérer la configuration web

1. Cliquez sur la roue dentée ⚙️ à côté de « Vue d'ensemble du projet » → **Paramètres du projet**.
2. Onglet **Général**, section **Vos applications** → icône **Web** (`</>`).
3. Donnez un nom (ex. `ConsultPro Web`), **ne cochez pas** « Configurer aussi Firebase Hosting », puis **Enregistrer l'application**.
4. La console affiche un bloc `const firebaseConfig = { ... }`. Copiez l'objet et collez-le dans
   [`src/sync/firebaseConfig.js`](src/sync/firebaseConfig.js) à la place de `null`, en gardant la ligne
   `export const firebaseConfig = ...`. Ces valeurs ne sont pas secrètes.

## 6. Tester en local puis publier

```bash
npm run dev          # ouvrir http://localhost:5173/AppliConsultPro/ (pas 127.0.0.1)
npm run deploy       # publie sur GitHub Pages
```

## 7. Premier usage (propriétaire)

1. Ouvrez l'appli → ⚙️ **Préférences Système** → **Synchronisation sécurisée** → **Se connecter avec Google**.
2. Choisissez une **phrase secrète** (≥ 10 caractères) et un **indice**, puis **Créer le coffre**.
   Vos données actuelles sont chiffrées puis envoyées.
3. Sur chaque autre appareil (iPad, iPhone, MacBook) : même procédure, connexion avec le même compte Google,
   puis saisie de la phrase secrète.

> **Un appareil qui contient déjà des données** propose de les *ajouter* au coffre ou de les *remplacer* par celles du coffre.
> Pour un second appareil neuf, il n'y a rien à choisir.

## 8. Inviter une personne

1. L'invité ouvre l'appli, se connecte avec **son** compte Google, puis clique sur **Demander l'accès**.
2. Vous (propriétaire) : Préférences Système → **Accès invités** → **Approuver**.
3. Vous lui transmettez la **phrase secrète par un autre canal** (de vive voix, jamais dans le même e-mail).
4. Pour retirer un invité : **Révoquer**. S'il connaissait la phrase, changez-la aussi (**Changer la phrase secrète**).

## 9. Double authentification

La double authentification native de Firebase est **payante** (elle impose de passer au plan avec facturation).
L'appli utilise donc la validation en 2 étapes **de votre compte Google**, qui est gratuite :

- sur <https://myaccount.google.com/security> : activez la **validation en 2 étapes**, idéalement avec une **clé d'accès**
  (Face ID / Touch ID) plutôt qu'un SMS ;
- demandez la même chose à vos invités.

L'appli ne peut pas l'imposer (c'est Google qui gère la connexion), mais elle s'ajoute à la phrase secrète :
sans la phrase, un compte Google compromis ne donne accès qu'à du contenu chiffré.

## Points d'attention

- **Phrase secrète perdue = données synchronisées perdues.** Faites des exports JSON réguliers (bouton d'export de l'appli).
- **iPad / iPhone** : installez l'appli sur l'écran d'accueil (Partager → *Sur l'écran d'accueil*). Cela évite que Safari
  efface les données d'un site peu visité. Si la connexion Google ne s'ouvre pas dans l'appli installée, connectez-vous une fois
  depuis Safari, puis rouvrez l'appli installée.
- **Numéros de facture** : chaque appareil numérote seul. Si vous créez des séances facturées sur deux appareils hors ligne en
  même temps, deux numéros identiques sont possibles. Synchronisez avant de facturer.
- **Quotas gratuits** (à vérifier sur la page de tarification Firebase) : environ 20 000 écritures et 50 000 lectures par jour,
  1 Go de stockage. La première synchronisation envoie une écriture par fiche (patient ou séance) : si vous en avez plus de
  20 000, l'envoi se poursuivra automatiquement le lendemain.
- **Données de santé** : vérifiez avec votre cadre professionnel si l'hébergement de données de santé (HDS) s'applique à votre activité.
