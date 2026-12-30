# Kiwi Wallet v24

This repository packages the public Devnet browser wallet, its tests and developer tooling. The package version is `0.24.0`. The static client is the 59-file distribution from the Wallet source snapshot `a1e066b1f6607e4468af1aa3afe334a3868efac0`. The hosting service may inject markup when serving HTML. `npm run verify` compares the local distribution to [the bundled SHA-256 manifest](../scripts/wallet-files.json). This is a consistency check. Obtain the archive through a trusted channel.

## Run the optional integration tests

The [public node kit](https://scan.kiwinetwork.org/kiwi-devnet.zip) is a separate download. This release expects the following SHA-256 digest.

```text
81fd2ddb24015df3918f105f1940a7f6966c6197481b051e15609bd2c91e12ad
```

1. Download the ZIP without running its contents. On Linux use `sha256sum kiwi-devnet.zip`. On macOS use `shasum -a 256 kiwi-devnet.zip`. In PowerShell use `Get-FileHash .\kiwi-devnet.zip -Algorithm SHA256`.
2. Compare all 64 hexadecimal characters. If they differ, stop. The published kit can change. Use an independently verified matching version.
3. Extract the verified archive to a clean directory outside the wallet. Pass the directory containing `worker/`, `devnet/` and `tests/` to the command below.

```sh
npm run test:full -- ../kiwi-devnet
```

The runner checks 31 input files against [the pinned node manifest](../scripts/node-files.json), creates a temporary copy and runs the tests against in-memory SQLite. The fixtures activate some actions early in that copy. They do not change either public network. A successful test run does not prove activation or consensus on the public ledger.

| Verification on Node.js 24 | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Standalone | 110 | 0 | 4 |
| With the pinned node kit, including nested cases | 131 | 0 | 0 |

## Host your own copy

Use a dedicated HTTPS origin with `dist/` as its document root. Keep the service worker, web manifest and versioned asset directories together. Do not serve the repository root. Subdirectory hosting would require rewriting the absolute paths and worker scope. Local development uses loopback HTTP and does not install the production service worker.

A new host, browser profile or port has its own storage. Back up the wallet before moving it. Public share links refer to the official domains. If you fork the client, review the CSP, official links, Seeds return flow and network IDs together. Give each incompatible static release a fresh versioned asset path and service worker cache name. Test both upgrade and recovery before publishing.
