<p align="center">
  <img src="docs/media/kiwi-wallet.png" alt="Kiwi Wallet · Public Devnet" width="100%">
</p>
<p align="center">
  <a href="https://wallet.kiwinetwork.org/"><b>Open Wallet</b></a> &nbsp; · &nbsp;
  <a href="https://scan.kiwinetwork.org/?network=devnet&amp;lang=en#/">KiwiScan</a> &nbsp; · &nbsp;
  <a href="docs/RPC.md">RPC reference</a> &nbsp; · &nbsp;
  <a href="README.fr.md">Français</a>
</p>

# Kiwi Wallet

A browser wallet for the [Kiwi Network](https://kiwinetwork.org/) public Devnet. Create an account on your device, sign a test payment and follow its receipt into the signed ledger. The application ships as readable JavaScript, HTML and CSS. There are no runtime packages to install.

**Public Devnet · Wallet v24 · MIT**  
Use fresh test accounts only. Test KIWI have no monetary value and balances do not carry over to Mainnet. This experimental implementation has not been independently audited.

## Run in under a minute

From this folder with Node.js 24 and npm installed, run

```sh
npm run verify
npm start
```

Open [127.0.0.1:4174](http://127.0.0.1:4174/). The development server serves only [dist/](dist/). The wallet connects to public test networks even when you host the interface locally. For a completely offline check, run `npm test` instead of opening the app.

| I want to | Start here |
| --- | --- |
| Read a block without a wallet | Run `npm run rpc`. The [example](examples/read-ledger.mjs) reads the head and checks the block hash on the selected network. |
| Try a payment | Follow the [first account guide](https://docs.kiwinetwork.org/?lang=en#/devnet/how) in a supported browser. |
| Integrate Kiwi into an app | Start with the [RPC reference](docs/RPC.md) and [HTTP client](dist/v24/rpc.js). |
| Inspect what users approve | Compare the [forms](dist/v24/forms.js), [local vault](dist/v24/vault.js) and [receipt view](dist/v24/details.js). |
| Review the release | Read the [verification notes](docs/RELEASE.md), [security policy](SECURITY.md) and [contributing guide](CONTRIBUTING.md). |

## Your first account

The wallet interface is in French. Installation as a PWA is optional. If you want to install it, do so before creating an account.

1. Select **Créer un portefeuille**. Choose an account name and a unique password of 12 to 256 characters. Confirm with **Créer le portefeuille**. Your first address is generated on your device.
2. Under **Sauvegarde chiffrée**, select **Télécharger le fichier**. Keep the encrypted JSON and password in separate safe places. Back up again after adding an address. You need both to restore your accounts.
3. Choose **Recevoir** to copy the public address or display its QR code. To request the free grant, go to **Portefeuille**, select **Créditer**, review the operation and select **Signer et créditer**. This publishes a transaction. Each address can request 100 test KIWI once while the grant budget lasts.
4. To send 1 test KIWI to a different Devnet address, choose **Envoyer** and **Vérifier l’envoi**. Check the full recipient, fee and amount. Memos are public. **Annuler** stops here. **Signer et envoyer** submits the transfer.
5. Open **Activité**, then **Transactions**. Select the payment and **Voir dans KiwiScan** to inspect the receipt. If a request times out, check the ledger before signing again.

## From wallet to receipt

![Wallet, signed receipt and linked blocks](docs/media/receipt.png)

The wallet reads the account and active rules, previews the operation and displays the debit for approval. It signs locally. After submission it checks the returned event against the approved operation. **One KIWI equals 1,000,000 WEE**. The protocol uses integer WEE amounts.

| Capability | Source |
| --- | --- |
| Accounts, local signing and encrypted backup | [vault.js](dist/v24/vault.js) |
| Public addresses, QR codes and payment requests | [qr.js](dist/v24/qr.js) · [requests.js](dist/v24/requests.js) |
| Transfers, invoices, Join and shared accounts | [actions.js](dist/v24/actions.js) · [forms.js](dist/v24/forms.js) |
| Assets, positions and staking | [portfolio.js](dist/v24/portfolio.js) · [positions.js](dist/v24/positions.js) |
| .kiwi name requests and ownership | [seeds.js](dist/v24/seeds.js) |
| Activity, receipts and ledger updates | [details.js](dist/v24/details.js) · [live.js](dist/v24/live.js) |

The public Devnet is the primary network. The staking view also connects to the signed Testnet ledger. Each has its own balances and transaction history. The [protocol reference](https://scan.kiwinetwork.org/?network=devnet&lang=en#/docs/devnet/operations) lists operations beyond the wallet UI.

## Configuration

Defaults work without a file. The release ZIP contains a ready-to-use `.env`. For a Git clone, copy [.env.example](.env.example) to `.env` if you want overrides. Use `cp .env.example .env` on macOS or Linux, or `Copy-Item .env.example .env` in PowerShell.

| Setting | Default | Effect |
| --- | --- | --- |
| `KIWI_WALLET_PORT` | `4174` | Local HTTP port, from 1024 to 65535. Changing the port changes the browser storage origin. |
| `KIWI_RPC_NETWORK` | `devnet` | Selects `devnet` or `testnet` for the read-only CLI example. |
| `KIWI_RPC_TIMEOUT_MS` | `15000` | Timeout per CLI request, from 1000 to 60000 milliseconds. |

The browser uses the fixed public endpoints in [rpc.js](dist/v24/rpc.js). The CLI setting cannot redirect browser signatures. Never put secrets in the repository or in `.env`.

## Test and deploy

```sh
npm test
npm run test:full -- /path/to/unpacked-kiwi-devnet
```

The first command runs the standalone checks and skips four optional integration suites. For the second, [verify the node kit first](docs/RELEASE.md). The runner checks the expected files before loading its isolated copy. The tests exercise both networks in memory.

Serve the contents of `dist/` at the root of a dedicated HTTPS origin. The service worker caches static app files only. The manifest and assets use root paths. For deployment details, see [release notes](docs/RELEASE.md).

## License

[MIT](LICENSE) for the Kiwi code and documentation. Keep the [third-party notices](THIRD_PARTY_NOTICES.md) for the bundled font and icons.
