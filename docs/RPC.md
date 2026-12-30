# Kiwi Wallet RPC quick reference

Read either signed test ledger over HTTPS with JSON responses. No API key or KiwiScan account is required. Every command below uses GET and can run without a wallet.

| Network | RPC base URL | Expected `chainId` | Explorer |
| --- | --- | --- | --- |
| Devnet | `https://scan.kiwinetwork.org/api/devnet` | `kiwi-devnet-1` | [Signed ledger](https://scan.kiwinetwork.org/?network=devnet&lang=en#/ledger) |
| Testnet | `https://scan.kiwinetwork.org/api/testnet` | `kiwi-testnet-1` | [Signed ledger](https://scan.kiwinetwork.org/?network=testnet&lang=en#/ledger) |

Balances, nonces, grants and receipts belong to one network. Wallet uses Devnet by default. Its Testnet staking view uses a separate RPC client. The Testnet explorer homepage shows simulated activity. Use the signed ledger links above for RPC receipts.

## Read the latest state

```sh
curl -fsS 'https://scan.kiwinetwork.org/api/devnet/head'
curl -fsS 'https://scan.kiwinetwork.org/api/testnet/head'
curl -fsS 'https://scan.kiwinetwork.org/api/devnet/status'
curl -fsS 'https://scan.kiwinetwork.org/api/testnet/blocks?limit=5'
```

Check `chainId` before using any result. `GET /head` accepts no query parameters and returns `network`, `chainId`, `height` and `head`. The head is the latest block hash. Each accepted transaction adds one block. Height can stay unchanged when there is no activity.

For a consistent view, save the height and head from the same response. Add `height=H` to subsequent state queries, then compare their `chainId`, `height` and `head` with the saved values. Start again if they differ.

```sh
curl -fsS 'https://scan.kiwinetwork.org/api/devnet/status?height=158'
curl -fsS 'https://scan.kiwinetwork.org/api/devnet/blocks?height=158&after=153&limit=5'
curl -fsS 'https://scan.kiwinetwork.org/api/testnet/status?height=49'
```

### Read routes

Append these paths to either base URL. Replace each placeholder in braces with its actual value.

| GET path | What to read |
| --- | --- |
| `/status` | `operations` lists supported transaction kinds for the next block. Check `economy.grantsLeft`, `compute` and `seasonSummary`. |
| `/features` | Lists the additional features enabled for the next block after the selected height. Use `/status` for the full list of operations. |
| `/blocks?limit=5` | `blocks[]` contains the newest blocks first. `before` and `after` are exclusive. Using `after` returns ascending heights. |
| `/blocks/{height}` | Returns the block directly. Height zero is genesis. |
| `/accounts/{address}?balances=1&assets=1` | Check `account.balanceWEE`, `account.nonce`, `account.funded`, `stake`, `reservedWEE` and `blocks`. The flags include balance history and asset holdings. |
| `/objects/{ref}` | Reads a ledger object. Use its transaction ID, including the output suffix `:0` or `:1` when present. |
| `/tx/{id}` | Returns the block containing the transaction. Check `event.id`. |
| `/tx/{id}?impact=1` | Returns the selected state, the original `block` and `impact[]` with `address`, `beforeWEE` and `afterWEE`. |
| `/compute` | Reads the next block’s program catalogue. On Devnet, `extension.functions` may list future examples. Actual internal calls appear in a block’s `event.kernels`. |
| `/seasons` | Reads the current season and its history. Select an earlier season with `?season=N`. |

Block and account histories default to 20 entries. Set `limit` from 1 to 50. For older entries, pass the last returned height as `before` and retain the original `height`. Wallet addresses use `kc` followed by 64 lowercase hexadecimal characters. Transaction IDs use 64 lowercase hexadecimal characters.

## Check a receipt

Use `event.id` to look up a transaction. The separate `hash` field identifies the block. With `impact=1`, the outer `height` is the chosen snapshot height. The transaction’s actual height is `block.height`.

```sh
curl -fsS 'https://scan.kiwinetwork.org/api/devnet/tx/e1f3740bd329f830d0cd992a33d3b54c69337d81e6a2bb8000f97b25f0f67ce1?impact=1&height=158'
curl -fsS 'https://scan.kiwinetwork.org/api/testnet/tx/c536220bfbc357bb034eb6180652e7d2e7a9a4afac41aa2084b87752a9aadd36?impact=1&height=49'
```

These historical examples refer to the original test ledgers. A reset can change the available history. One KIWI equals 1,000,000 WEE. Keep amounts in integer WEE until display.

| Historical transfer | Amount in WEE | Fee in WEE | Sender’s balance change in WEE |
| --- | ---: | ---: | ---: |
| [Devnet block 154](https://scan.kiwinetwork.org/?network=devnet&lang=en#/block/154) | 100,000,000 | 91 | −100,000,091 |
| [Testnet block 44](https://scan.kiwinetwork.org/?network=testnet&lang=en#/ledger/c536220bfbc357bb034eb6180652e7d2e7a9a4afac41aa2084b87752a9aadd36) | 1,009 | 97 | −1,106 |

For a transfer, compare `block.event.amount` and `block.event.paidWEE` separately. Calculate each balance change as `afterWEE - beforeWEE`. Rewards and other credits in the same block can affect that change. A refund is a separate transaction. In this example [Devnet block 155](https://scan.kiwinetwork.org/?network=devnet&lang=en#/block/155) returns 5 KIWI and references the original transfer.

## Wallet authorization flow

Only use this flow for an operation the account holder has approved. The examples above stop at reading. All POST requests use UTF-8 JSON and `Content-Type: application/json`. The entire request body is limited to 16,384 bytes. The canonical transaction body is limited to 12,288 bytes.

1. **Read the account.** Select the network and check its current `chainId`, `head`, account nonce and supported operations. Build the body with `chainId`, `nonce`, `kind` and the exact fields for that operation.
2. **Preview.** `POST /preview` accepts only `address` and `body`. This unsigned simulation changes no ledger balance and reserves no block. Review the returned `height`, `head`, `paidWEE`, `bonusWEE`, projected `balanceWEE` and `deltas[]`. Each delta contains `address` and `deltaWEE`.
3. **Review and sign locally.** Confirm the network, recipient, amount and fee. The wallet signs the UTF-8 bytes of the canonical body with Ed25519. Canonical JSON sorts object keys recursively, preserves array order and uses no formatting whitespace. Numbers must be safe integers. Never include private signing material in a request.
4. **Submit once after approval.** `POST /tx?head={head}` accepts only `body`, `publicKey` and `signature`. The public key and signature use 64 and 128 lowercase hexadecimal characters respectively. The optional `head` parameter checks the preview’s parent block at admission. It sits outside the signed body.
5. **Confirm the result.** HTTP 201 returns `event`, `hash`, `timestamp`, `account` and, when present, `seal`. Retrieve the receipt by `event.id` and compare network, actor, nonce, recipient, amount and fee against the approved operation.

A first test credit uses `kind=fund` with the chain ID and current nonce. It grants 100 test KIWI once per address, free of charge while the network’s budget lasts. It has no recipient or amount field.

A Compute transfer uses `kind=call`, `operation=transfer`, the next applicable `version`, `recipient` and a one-element `args` array holding the amount in WEE. From the `transfer` entry in `/status`, use `pendingVersion` if present, otherwise `version`. The preview determines the applicable fee.

The separate `/api/compute/live` path on KiwiScan belongs to Devnet. Its unsigned `POST /api/compute/live/verify` checks a candidate’s `operation`, `version` and `program`. Verification does not register a proposal. For a network-specific read, use `/compute` under the selected RPC base URL.

Where supported, `maxFeeWEE` limits the fee and `validUntil` is an inclusive timestamp in milliseconds. Any public `memo` must fit in 128 UTF-8 bytes. Keep personal information out of it.

## Browser access and limits

KiwiScan allows credential-free cross-origin requests from Wallet and localhost. The RPC returns `Access-Control-Allow-Origin: *`. Use `credentials: 'omit'` and omit authorization headers. A preflight `OPTIONS` returns 204, allows `GET, POST, OPTIONS` and the `Content-Type` header, and advertises a 3,600-second cache lifetime.

**Running Wallet on localhost still connects to the public test networks.** The packaged client targets `https://scan.kiwinetwork.org`. Its content security policy allows connections to its own origin and KiwiScan. Use recorded responses in an isolated environment for offline tests.

Where the platform supplies a client IP, each network counts up to 12 initial credit requests per IP per hour and 90 other POST requests per IP per minute, including previews. Shared connections share these limits.

## Recover from errors

The RPC normally returns a JSON `error` code. If a submission times out or the result is uncertain, check the account history, current nonce and receipt before taking another action. Never automatically resend a transaction.

| Code | Next step |
| --- | --- |
| `CHAIN`, `ADDRESS`, `RECIPIENT` | Check the network, account and destination. |
| `AUTH` (401) | Check the envelope and the exact body approved by the account holder. Never share a private key for troubleshooting. |
| `HEAD_CHANGED`, `STALE_NONCE`, `STALE_VERSION`, `STALE_SEASON` | Refresh the state and obtain a new preview before asking for approval again. |
| `FUNDS`, `FEE_LIMIT`, `EXPIRED` | Review the available balance, fee ceiling and expiry. |
| `ALREADY_FUNDED`, `FUND_BUDGET` | Check the account’s `funded` flag and the network’s `grantsLeft` count. |
| `TX`, `HEIGHT`, `OBJECT` (404) | Check the network and the chosen snapshot height. Older snapshots cannot show later events. |
| `JSON`, `SIZE` | Check encoding, media type and both byte limits. |
| `RATE_LIMIT` (429) | Wait for the appropriate time window to reset. |
| `QUORUM`, `STORAGE` (503) | Check the ledger and service status before proceeding. |

See [KiwiScan’s RPC reference](https://scan.kiwinetwork.org/?network=devnet&lang=en#/docs/api/devnet), [transaction fields](https://scan.kiwinetwork.org/?network=devnet&lang=en#/docs/devnet/transactions) and [initial credit rules](https://scan.kiwinetwork.org/?network=devnet&lang=en#/docs/devnet/faucet).
