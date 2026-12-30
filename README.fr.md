![Kiwi Wallet sur le Devnet public](docs/media/kiwi-wallet.png)

[Ouvrir Kiwi Wallet](https://wallet.kiwinetwork.org/) · [KiwiScan](https://scan.kiwinetwork.org/?network=devnet&lang=fr#/) · [Documentation RPC](https://scan.kiwinetwork.org/?network=devnet&lang=fr#/docs/fr/api/devnet) · [English](README.md)

# Kiwi Wallet

Kiwi Wallet est le portefeuille de référence du Devnet public de [Kiwi Network](https://kiwinetwork.org/?lang=fr). Il permet de créer des comptes, de signer sur votre appareil et de retrouver chaque paiement dans le registre. L’application est fournie en JavaScript, HTML et CSS lisibles, sans dépendance à installer.

**Version expérimentale réservée aux tests.** Utilisez des comptes neufs. Les KIWI de test n’ont aucune valeur monétaire et les soldes ne seront pas repris sur le Mainnet. Le Wallet n’a pas fait l’objet d’un audit indépendant.

## Démarrer

Avec Node.js 24 et npm, ouvrez un terminal à la racine du projet.

```sh
npm run verify
npm start
```

Ouvrez [127.0.0.1:4174](http://127.0.0.1:4174/). Le serveur local expose uniquement le dossier [dist/](dist/). **Même sur votre ordinateur, le portefeuille communique avec les réseaux publics de test.** Pour un contrôle hors ligne, exécutez `npm test`.

## Créer un compte et suivre un paiement

1. Vérifiez la mention **Devnet public**. Si vous souhaitez installer l’application, faites-le avant de créer votre compte. Choisissez **Créer un portefeuille**, saisissez le nom et deux fois un mot de passe unique de 12 à 256 caractères. Validez avec **Créer le portefeuille**.
2. Dans **Sauvegarde chiffrée**, choisissez **Télécharger le fichier**. Conservez le JSON et le mot de passe séparément. Les deux sont indispensables à la restauration. Refaites la sauvegarde après chaque création d’adresse.
3. **Recevoir** affiche votre adresse publique et son QR code. Dans **Portefeuille**, choisissez **Créditer**, vérifiez le crédit initial, puis choisissez **Signer et créditer**. Cette action publique attribue 100 KIWI de test une seule fois par adresse, dans la limite du budget disponible.
4. Pour tester un envoi, choisissez **Envoyer** et saisissez une autre adresse du Devnet et 1 KIWI. Dans **Vérifier l’envoi**, contrôlez le destinataire, le montant et les frais. Le mémo est public. **Annuler** interrompt le parcours. **Signer et envoyer** publie le paiement.
5. Dans **Activité**, ouvrez **Transactions**, puis le reçu et **Voir dans KiwiScan**. En cas de coupure, consultez l’historique avant de réessayer.

![Du portefeuille au reçu de paiement](docs/media/receipt.png)

Le [guide fonctionnel](docs/USAGE.fr.md) présente les dépenses Join, les factures, les actifs, les comptes partagés, le staking et les noms .kiwi. Le staking comporte aussi une vue Testnet. Les soldes et historiques sont propres à chaque réseau.

## Configuration et RPC

Le ZIP contient un `.env` sans secret. Après un clonage Git, les valeurs par défaut fonctionnent telles quelles. Pour les modifier, copiez [.env.example](.env.example) vers `.env`. Sous PowerShell, utilisez `Copy-Item .env.example .env`.

| Paramètre | Valeur initiale | Utilisation |
| --- | --- | --- |
| `KIWI_WALLET_PORT` | `4174` | Port du serveur local. Changer de port change aussi l’espace de stockage du navigateur. |
| `KIWI_RPC_NETWORK` | `devnet` | Sélectionne `devnet` ou `testnet` pour l’exemple en ligne de commande. |
| `KIWI_RPC_TIMEOUT_MS` | `15000` | Délai maximal par requête de l’exemple en millisecondes. |

`npm run rpc` lit le dernier bloc et compare son empreinte à celle annoncée par le réseau. Aucune signature n’est demandée. Le navigateur conserve les adresses officielles définies dans [rpc.js](dist/v24/rpc.js). Le [guide RPC](docs/RPC.md) propose neuf lectures avec curl. Le protocole compte 1 000 000 WEE par KIWI.

## Vérifier et héberger

`npm test` lance les tests autonomes. Les quatre suites d’intégration nécessitent le [kit vérifié](docs/RELEASE.md). Après extraction, lancez `npm run test:full -- /chemin/vers/kit`. Les tests utilisent des données temporaires en mémoire.

Pour héberger l’application, publiez uniquement le contenu de `dist/` à la racine d’une origine HTTPS dédiée. Les liens et le manifeste partent de la racine. Le service worker conserve les ressources statiques.

[Licence MIT](LICENSE) · [Licences tierces](THIRD_PARTY_NOTICES.md) · [Sécurité](SECURITY.md) · [Contribuer](CONTRIBUTING.md)
