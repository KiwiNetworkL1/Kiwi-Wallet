# Kiwi Wallet

Application web mobile pour le Devnet Kiwi avec un onglet de staking Testnet. Le dossier dist est autonome. Aucun paquet à télécharger, aucune clé de déploiement. Servir son contenu en HTTPS à la racine du site. Lancer les tests sous Node 24 avec `npm test`.

Le nœud est celui de https://scan.kiwinetwork.org/api/devnet/status. Les montants en KIWI acceptent jusqu’à six décimales et sont signés en WEE entiers. Chaque actif émis a sa propre précision. Le portefeuille gère les virements, le crédit initial, le staking, les opérations Seeds et les opérations avancées décrites ci-dessous. Une transaction signée est envoyée une seule fois après confirmation. Toute écriture acceptée produit un bloc. L’ouverture du portefeuille et la création d’une adresse ne produisent aucune écriture réseau.

## Retrouver une opération

Sur l’accueil, **Opérations** présente jusqu’à trois fiches, avec priorité aux approbations, aux paiements à exécuter et aux sommes à encaisser. **Nouvelle** ouvre les formulaires. Depuis le sélecteur **Mes comptes**, la rubrique **Comptes partagés** réunit les trésoreries liées à l’adresse sélectionnée. Chaque membre signe avec sa propre clé. Le compte partagé possède un identifiant public et un solde séparé. Il reste accessible après restauration des clés de ses membres.

Dans **Activité**, choisir la vue selon la question posée.

- **Transactions** indique les mouvements et les frais enregistrés pour l’adresse sélectionnée. Un reçu permet de partager le lien KiwiScan de la transaction et, le cas échéant, d’ouvrir la fiche associée.
- **Opérations** indique l’état actuel des comptes partagés, propositions, actifs, échéances et autres opérations liées au rôle de cette adresse. Par exemple, un nouveau cosignataire voit la trésorerie dès sa création, même si son solde personnel est inchangé. Les actions dépendent du rôle, des signatures déjà reçues et de l’échéance. L’historique de la fiche renvoie aux transactions de KiwiScan.
- **Charger la suite** récupère les fiches plus anciennes. **Voir plus** complète l’historique de la fiche ouverte. Les premières pages comportent jusqu’à 50 fiches et 20 transactions par fiche.

### Partager une fiche, un reçu ou une dépense

**Partager** dans une fiche produit un QR et un lien public `https://wallet.kiwinetwork.org/#op/<identifiant>`. Le destinataire peut scanner le QR, ouvrir le lien ou utiliser **Nouvelle → Ouvrir un lien ou identifiant**. La référence désigne l’objet sur le Devnet, sans clé ni instruction à signer. Le destinataire choisit son compte et vérifie l’opération avant toute signature. Pour inviter une personne qui ne figure pas encore parmi les participants d’une collecte ou d’un vote, lui envoyer le lien de la fiche.

**Partager le reçu** transmet le lien de la transaction publique. **Partager la dépense** transforme un virement admissible en dépense Kiwi Join après confirmation. Cette dernière opération modifie le registre et empêche tout remboursement ultérieur via le reçu initial. Masquer les soldes sur l’appareil laisse les données publiques consultables par les personnes qui reçoivent les liens.

## Staking et Sap

Dans Actifs, ouvrir Staking et choisir le réseau. Le Devnet et le Testnet conservent des soldes, nonces et historiques distincts pour une même adresse. Le portefeuille principal et les opérations Seeds restent sur Devnet. Les sauvegardes chiffrées permettent de restaurer les clés des deux réseaux.

Le compte peut déposer des KIWI (`bond`), retirer une caution libre (`unbond`), autoriser ou révoquer une garantie (`allow`) et approuver un ordre Sap (`pipVote`). Dans le panneau Testnet, le crédit initial et l’envoi fonctionnent avec `/api/testnet/`. Chaque opération passe par un aperçu puis une signature manuelle liée au réseau. Seul le paiement crédité modifie le solde disponible. Les primes et remboursements attribués restent séparés du total versé.

Sur le Devnet, la fiche Staking donne aussi accès aux décisions suivantes.

- **Déléguer mes gains** attribue de 0,01 % à 100 % des gains ordinaires à un autre compte ayant lui aussi du staking. La délégation commence à la prochaine saison et dure de 1 à 52 saisons. Le titulaire peut la modifier ou la révoquer. Il conserve son capital, ses droits de vote et la gestion de ses garanties Sap.
- **Vote Roots** choisit une priorité de répartition uniforme, par hébergeur, par région ou par opérateur. Le poids dépend de la caution du votant.
- **Consultation** ouvre un vote public de 1 minute à 30 jours. L’auteur doit avoir au moins 1 KIWI en staking. Chaque compte éligible vote une fois, pour, contre ou en abstention, avec le poids fixé au bloc précédant la création. Le quorum est le tiers du poids total, arrondi au WEE supérieur. Après l’échéance, une opération clôt le scrutin et publie le résultat consultatif.

## Clés et sauvegarde

Chaque adresse personnelle possède une paire de clés Ed25519 indépendante. L’adresse est le préfixe kc suivi des 32 octets de la clé publique en hexadécimal. Le mot de passe protège un coffre local chiffré par AES-256-GCM. La dérivation utilise PBKDF2-SHA256 avec un sel aléatoire et 600 000 itérations. Les clés privées sont encapsulées dans le navigateur. Les signatures sont produites avec des clés non exportables après déchiffrement. Le RPC reçoit l’enveloppe signée. Le navigateur stocke le coffre dans IndexedDB.

Installer sur l’écran d’accueil avant la création. Utiliser Réglages pour télécharger le fichier chiffré de tous les comptes après chaque création. Garder le mot de passe séparément. La restauration s’effectue dans un navigateur sans coffre existant. Les données locales peuvent différer entre un domaine temporaire, wallet.kiwinetwork.org et une application installée. Les adresses de KiwiScan restent gérées séparément.

## Limites

Ce logiciel n’a pas fait l’objet d’un audit indépendant. Utiliser exclusivement des clés de test et des unités de développement. Une page compromise ou un appareil déverrouillé pourrait autoriser une signature. Aucune récupération par courriel. Une perte simultanée de la sauvegarde et du stockage local, ou un oubli du mot de passe, empêche la restauration.

Le service worker conserve seulement les fichiers statiques. Mettre à jour son identifiant de cache à chaque publication. La lecture d’un QR dépend de la présence du détecteur dans le navigateur. La réception par QR, le partage et le collage manuel restent disponibles selon les capacités du navigateur.

Polices Inter et icônes Lucide sous leurs licences respectives dans dist.

## Affichage des comptes

Le motif en pixels et sa palette dépendent uniquement de l’adresse publique. Ils se calculent sur l’appareil et restent identiques après restauration ou changement de nom. Deux motifs peuvent se ressembler. Vérifiez toujours l’adresse complète avant de confirmer un envoi.

La fiche KIWI présente les variations nettes cumulées du solde disponible. Les sorties incluent déjà les frais débités. La courbe représente les soldes successifs des 25 dernières opérations au maximum, dans l’ordre des blocs. Elle reste masquée si les points manquent ou si le solde est masqué. La fiche Staking sépare les montants réservés et non réservés. Chaque reçu détaille les montants propres au compte sélectionné.

## Kiwi Seeds

Depuis Seeds, le wallet présélectionne le compte demandé lorsqu’il existe dans le coffre. Il est possible de créer un portefeuille ou de le restaurer à partir de sa sauvegarde chiffrée, puis de reprendre la demande. Le verrouillage après navigation reste actif. La connexion partage l’adresse publique choisie après accord, sans ouvrir de session de signature. Le formulaire de confirmation indique le nom .kiwi, le compte, le prix, les frais et, lors d’une cession, le destinataire complet.

Le wallet accepte uniquement les requêtes `connect`, `seedClaim`, `seedPrimary` et `seedTransfer` dans le fragment `#seeds?`. Ce fragment ne transporte aucune clé. Deux destinations de retour fixes sont permises, le domaine Kiwi Seeds et son adresse temporaire. Chaque achat coûte 1 KIWI de test retiré de la circulation, en plus de 65 WEE de frais par opération. Un transfert de nom ne verse aucun KIWI à son destinataire.

Pour un paiement adressé à un nom, Wallet affiche l’adresse résolue, relit la Seed avant de signer et lie la soumission au bloc consulté. Si la propriété ou la tête de chaîne a changé, vérifier à nouveau l’adresse. Le corps signé désigne toujours le destinataire par son adresse publique.

Le portefeuille lit la Seed principale des adresses affichées dans le registre du Devnet. Le nom actuel figure aussi dans les anciens reçus. Une opération sur une Seed conserve le nom concerné à la date du bloc. Sans nom principal ou si le registre ne répond pas, le wallet utilise le libellé local du compte ou l’adresse abrégée. Il efface ces associations au verrouillage. La copie de l’adresse et son QR utilisent toujours l’adresse complète. Une demande de paiement ajoute le réseau, le montant et une date limite.

## Actualisation du solde et des opérations

Tant que le portefeuille est déverrouillé, visible, en ligne et au premier plan, il consulte `GET /api/devnet/head` environ une fois par seconde. Cette requête ne contient aucune adresse. Si l’empreinte change, le portefeuille relit le compte et les frais au même bloc. Il conserve les pages d’historique qui recoupent les nouveaux résultats.

Le suivi interroge `GET /api/devnet/portfolio` avec l’adresse publique et la hauteur du compte. Il tient compte des modifications de la trésorerie et des avoirs en unités d’actif, même sans transaction personnelle. Une fiche ouverte interroge `GET /api/devnet/objects/<identifiant>` à cette même hauteur. Après confirmation d’une création, le Wallet peut afficher la fiche à partir du reçu vérifié et des champs signés en attendant la relecture. Le suivi se reconstitue à partir du registre. En cas d’indisponibilité, utiliser **Réessayer** avant de créer une seconde opération.

Le panneau Testnet ouvert suit la tête du Testnet. Les formulaires en cours de saisie sont conservés. Une estimation temporelle à l’écran utilise l’horloge de l’appareil. Le montant définitif d’un versement dépend de l’horodatage du bloc qui le valide.

Une hausse du solde disponible apparaît en vert et une baisse en rouge. L’effet respecte le masquage du solde et le réglage de réduction des animations de l’appareil.

Le portefeuille suspend la lecture pendant une confirmation ou un envoi incertain. Une erreur réseau espace les essais de lecture jusqu’à 15 secondes. Le retour au premier plan relance la vérification. La lecture ne déclenche aucune signature et ne repousse jamais le verrouillage automatique.

## Saisons

La première visite interroge uniquement la route publique `GET /api/devnet/seasons` pour afficher l’orbe. Après déverrouillage, la saison provient du même bloc que le solde. Un changement de saison ne provoque aucune lecture supplémentaire de compte. Les reçus gardent la saison du bloc de la transaction et pointent vers son historique sur KiwiScan. Si le réseau est hors ligne ou si la réponse est incohérente, l’application masque la saison courante. Le cache de l’application ne conserve que les illustrations et les fichiers statiques.

Le reçu de récolte conserve le mouvement principal, la prime Compute et les règlements propres au compte. Les montants différés restent distincts des versements disponibles. Lorsqu’un jeu verse une récompense, seul le budget en réserve est débité du montant distribué. Les frais restent à la charge du compte qui a signé. Si le détail d’un événement contredit les variations de soldes enregistrées, le wallet présente la variation confirmée sans fournir une décomposition incertaine.

## Cotation et reçu

Le portefeuille vérifie le bloc parent de la cotation pour les envois, les achats de Seeds et les crédits initiaux. Un nouveau bloc impose une nouvelle lecture. Après signature, il compare l’identifiant calculé localement, la hauteur, le montant, les frais et la prime au reçu. En cas de doute, consulter l’historique avant de recommencer.

Pour Compute, la prime par appel correspond au nombre d’unités économisées par rapport au coût de référence du programme (`rewardBaseCost`). Le devis utilise le programme prévu pour le bloc suivant. La prime cesse après 10 000 appels ou dès le remplacement du programme. Un reçu conserve le coût appliqué dans son bloc.

## Tester le portefeuille

**Essais manuels sur les réseaux publics.** Les signatures validées par les boutons d’envoi publient des opérations. Pour travailler hors réseau, voir la section « Vérification hors réseau ».

Le portefeuille propose des formulaires dédiés. Le nœud contrôle les droits du compte et les conditions d’exécution lors de la vérification. Un changement de réseau impose une nouvelle lecture du compte et des frais.

Créer trois comptes de test A, B et C, exporter la sauvegarde, puis créditer chaque compte. Conserver les identifiants complets des transactions. Vérifier le réseau et les adresses avant chaque signature. Sur le Devnet, les commandes avancées sont accessibles dans **Opérations**. Le volet **Staking → Testnet** propose les virements, les demandes et les opérations de staking de ce réseau.

### Paiements et justificatifs

1. Sur B, demander 5 KIWI avec la référence `Commande-245`. Choisir une validité de 15 minutes, une heure ou 24 heures. Le QR est généré localement. Le lien HTTPS contient les données publiques dans le fragment `#pay?`. La référence accepte 24 caractères ASCII au maximum, lettres, chiffres, point, tiret et soulignement.
2. Sur A, ouvrir le lien, le coller dans le destinataire ou scanner le QR si le navigateur le permet. Contrôler les informations avant de confirmer. Une demande expirée est refusée. Le lien prépare un paiement, il ne prouve ni l’identité de son auteur ni l’unicité du règlement. Vérifier l’historique avant de payer à nouveau.
3. Pour un virement saisi à la main, ajouter éventuellement un mémo public de 128 octets UTF-8 au maximum, sans caractères de contrôle. Le plafond de frais et l’échéance figurent dans le corps signé. Sans demande, le délai par défaut est de 15 minutes.
4. Depuis le reçu Devnet de B, choisir **Rembourser** et restituer 1 KIWI. Le bénéficiaire est nécessairement A. Une tentative supplémentaire de 5 KIWI doit échouer. Le nœud vérifie le reliquat et les droits du demandeur avant chaque remboursement.
5. Dans le reçu Devnet d’une transaction signée, télécharger le justificatif JSON. Il contient le bloc public complet, y compris les adresses, le mémo et les montants. Le masquage des soldes à l’écran ne masque pas le fichier. Comparer l’identifiant et le bloc avec KiwiScan.

### Opérations du Devnet

| Ensemble | Essai | Résultat attendu |
| --- | --- | --- |
| Kiwi Bundle | A envoie 1 KIWI à B et 2,5 à C en un seul envoi groupé | Un seul accord pour 3,5 KIWI et 130 WEE de frais. Les deux paiements passent ensemble. Le formulaire accepte de 2 à 32 adresses distinctes. |
| Kiwi Accounts | A crée un compte partagé avec B, dépose 12 KIWI et fixe un plafond quotidien de 6 KIWI. B ouvre la fiche et ajoute 1,5 KIWI. A propose 2 KIWI pour C. B approuve. A exécute. | A et B voient les cinq étapes dans la fiche. La proposition d’A vaut première signature. C reçoit 2 KIWI, la trésorerie conserve 11,5 KIWI et le plafond restant pour la journée UTC est de 4 KIWI. Chaque initiateur paie ses frais. |
| Kiwi Assets | A crée 20,50 EXM, avec 2 décimales, un plafond de 30 et les transferts autorisés. Depuis la fiche EXM, envoyer 1,05 à B. | B reçoit 105 unités indivisibles. A émet ensuite 3,50 EXM pour B, qui en détruit 1,25. B conserve 3,30 EXM. Le total émis est de 24 EXM, dont 22,75 en circulation. A peut clôturer définitivement l’émission. |
| Kiwi Clock | A programme trois paiements de 2 KIWI pour B, à cinq minutes d’intervalle. B ouvre sa fiche avant le premier terme, puis encaisse à la première échéance. Annuler avant le deuxième terme. | 6 KIWI sont réservés dès la création. B reçoit 2 KIWI et A récupère 4 KIWI. Si un terme arrive avant l’annulation, il revient à B. |
| Kiwi Modules | A crée un partage entre B et C. Vérifier la fiche des deux bénéficiaires, puis faire verser 0,000101 KIWI par A. | Le programme verse 50 WEE à B et 51 WEE à C. La seconde part reçoit le WEE restant. Le programme et son état sont contrôlés avant signature. |

Pour les signatures, le portefeuille accepte les trésoreries à deux signatures sans récupération et les modules publics de partage à parts égales dont toutes les instructions correspondent au modèle. La perte d’une des deux clés bloque la trésorerie. Conserver les sauvegardes des deux comptes. Un programme Clock accepte 1 à 120 échéances, espacées d’au moins une minute en cas de répétition. La date saisie est locale, l’instant signé est en millisecondes UTC. Toute personne peut payer les frais de collecte vers le bénéficiaire désigné. Le simple passage du temps ne produit aucune transaction.

Un symbole d’actif contient 2 à 10 lettres majuscules ou chiffres et commence par une lettre. KIWI et WEE sont réservés. Le formulaire demande une émission initiale positive et 0 à 6 décimales. L’identifiant de création distingue les actifs de même symbole. L’accueil affiche les 50 premières positions positives renvoyées par le nœud. Le suivi paginé conserve aussi les actifs de l’émetteur quand sa quantité personnelle atteint zéro. Détruire des unités est irréversible et ne restitue aucune capacité d’émission.

Depuis la fiche d’un actif transférable ou **Nouvelle → Paiements → Proposer un échange**, choisir deux actifs distincts, la quantité offerte, le prix total et une échéance. Le champ acheteur réserve l’offre à une adresse. Si ce champ est vide, toute adresse autre que le vendeur peut accepter. L’offre bloque la quantité proposée. L’acceptation échange les deux montants dans le même bloc. Le vendeur peut retirer une offre non exécutée, y compris après sa date limite. L’expiration seule ne restitue pas le dépôt. Vérifier les identifiants complets et les émetteurs avant de signer. Pour tester, proposer 1,25 POM contre 2,25 KIWI à B, vérifier que C ne peut pas accepter, puis accepter avec B. Proposer ensuite l’inverse et annuler depuis A.

Les politiques avancées de compte et les programmes qui sortent du modèle de partage sont consultables en lecture seule. La signature de délégations de dépense sur actifs, la construction d’enveloppes de relais et les fonctions d’administration du nœud restent hors du Wallet. Le Wallet ne signe aucun programme ou corps de transaction librement fourni.

### Autres parcours à vérifier

| Opération | Essai et contrôle |
| --- | --- |
| Versement continu | A réserve 4 KIWI pour B entre deux heures futures. À mi-parcours, environ 2 KIWI sont acquis. À l’arrêt, le nœud verse à B le montant acquis encore dû et restitue le reste à A. Le calcul arrondit le cumul au WEE inférieur. |
| Facture | A crée une facture de 7,25 KIWI et partage la fiche. B règle 2,25 KIWI. A vérifie le reliquat de 5 KIWI, puis annule la facture. Les règlements suivants doivent être refusés. |
| Kiwi Join | A avance 4,000001 KIWI à C et partage la fiche avec B. Quand B prend sa part, A reçoit 2 KIWI et C conserve le montant initial. Jusqu’à huit participants se répartissent la dépense. Le bénéficiaire initial ne peut pas participer. |
| Collecte | A fixe un objectif de 6,25 KIWI. B apporte 5 KIWI, C apporte 1,25 KIWI. Clôturer pour verser le total à A. Refaire le test sous l’objectif et clôturer après l’échéance pour vérifier les remboursements. La limite est de 32 contributions. |
| Séquestre | A dépose des KIWI pour B et désigne C comme arbitre. Avant l’échéance, A peut payer B, B peut restituer les fonds à A et C peut trancher dans les deux sens. Après l’échéance, seule la restitution est possible. |
| Source de données | A publie une valeur entière et une validité de 24 heures au maximum. A peut actualiser la valeur et l’échéance. Un autre compte peut lire la fiche. |
| Parrainage | A crée une réserve pour B avec plafond par opération et date de fin. B choisit la réserve dans **Règlement des frais** pour un envoi groupé, un remboursement, un transfert d’actif ou un partage 50/50. Vérifier le prélèvement dans la réserve. A peut récupérer le reliquat. |

### Billets et couverture Sap

Pour ce parcours, prévoir quatre gardiens distincts en plus de l’émetteur A et du bénéficiaire B. Chaque gardien dépose une caution et autorise une garantie suffisante pour A dans **Staking et garanties Sap**.

1. A crée un billet, l’ouvre puis choisit **Payer par billet**. Vérifier le bénéficiaire et l’échéance en blocs sur la fiche de l’ordre.
2. Trois gardiens approuvent avant le bloc d’expiration. Le paiement certifié crée un billet pour B et, si le paiement est partiel, un second billet pour restituer à A le montant restant. Ouvrir le billet de B et l’encaisser pour créditer le disponible. L’indexation de l’ordre est une opération distincte.
3. Refaire l’essai sans atteindre trois votes. Au bout de 32 blocs, la garantie est libérée et le billet d’entrée redevient utilisable. L’échéance dépend de la production de blocs.
4. Sur un ordre encore en attente, un tiers extérieur au paiement et aux gardiens peut réserver une couverture limitée au plus petit montant entre 1 KIWI et le paiement. Il faut laisser assez de blocs pour recueillir les votes. Après certification, régler la couverture pour la rendre à son émetteur. En cas d’expiration sans certification, le règlement revient à B.

### Contrôles sur téléphone

- Garder la fiche du compte partagé ouverte sur B pendant qu’A propose un paiement. Contrôler le nouveau statut sans actualisation manuelle, puis l’historique après approbation. Verrouiller et déverrouiller le Wallet pour retrouver la fiche.
- Ouvrir une opération avec le QR puis avec le lien copié. Vérifier que la simple ouverture ne signe rien. Contrôler les adresses complètes avant d’approuver.
- Toucher la grande illustration de staking, puis la toucher de nouveau pendant le mouvement. L’animation doit se terminer sans redémarrage. Vérifier aussi la réduction des animations dans les réglages de l’appareil.
- Garder un formulaire rempli pendant l’arrivée d’un bloc. Vérifier les valeurs saisies, passer en arrière-plan, revenir au premier plan puis vérifier le solde. En cas d’envoi incertain, examiner l’activité avant toute nouvelle signature.

### Staking

Sur chacun des deux réseaux, déposer toute la somme disponible après frais, puis retirer une caution libre supérieure aux frais. Quand le solde liquide est insuffisant, le retrait lui-même peut financer les frais. Vérifier la variation nette sur le reçu. Quand le nœud fournit une fraction de récompense à l’échelle de 10 puissance 27, le détail du staking l’affiche séparément en WEE. Cette fraction n’est pas un solde dépensable.

### Vérification hors réseau

Avec Node 24, lancer `npm test` pour les tests autonomes. Les quatre suites d’intégration demandent le kit de nœud décrit dans le [guide de lancement](../README.fr.md). Utiliser `npm run test:full -- /chemin/vers/kit`. Le lanceur contrôle chaque fichier du moteur et ne charge que la copie vérifiée.

Les suites d’intégration copient le moteur dans un dossier temporaire, activent les règles dès le premier bloc sur leur copie et remplacent les requêtes HTTP par des appels locaux. SQLite et les comptes de test restent en mémoire. Les essais ne produisent aucune transaction publique.

- `integration.mjs` contrôle les virements, les remboursements, les deux réseaux et les opérations de base.
- `operations.mjs` suit les deux cosignataires, les propositions, les actifs, les échanges, les réserves de frais et les bénéficiaires de Clock et du partage 50/50.
- `extended.mjs` vérifie les montants acquis, la clôture des collectes, l’arbitrage, les factures, Join et la publication de données.
- `stakeops.mjs` vérifie Roots, la distribution et les fractions de gains jusqu’à la clôture d’une saison, la révocation de la délégation, les poids de vote et un paiement Sap avec couverture, trois votes, indexation et encaissement des deux billets.

Les autres tests vérifient notamment le coffre, les signatures, les QR, les refus de signature et les fiches de transaction.

### Lire les paiements relayés ou parrainés

Pour un bloc `batch`, chaque payeur supporte 65 WEE par ordre et le relais 65 WEE pour l’enveloppe. Ouvrir le reçu pour retrouver les références individuelles des paiements qui concernent ce compte. Un bénéficiaire peut initier un remboursement avec la référence du paiement reçu. Le portefeuille ne construit pas d’enveloppe de relais.

Si un parrain finance les frais, le reçu distingue le prélèvement sur sa réserve du débit sur le solde disponible. Le total des frais payés dans la fiche KIWI inclut les frais effectivement financés par le compte, y compris depuis sa réserve.
