# Security policy

This release targets public test networks. Never use real funds, existing recovery material or a password used for another service.

## Reporting a problem

Use GitHub's private **Report a vulnerability** option if it is available. Otherwise contact a verified maintainer privately to arrange disclosure. Do not post details of unresolved security issues in a public issue. Include the release, browser, expected behavior and a minimal example with synthetic data. Never send an encrypted backup, key, password, session token or private browser export.

## What your device stores

The wallet signs locally and stores encrypted account data in the browser. A compromised browser, modified app or unlocked device can still put access at risk. Preserve the backup and password separately. The service cannot recover a lost password. Addresses, signed operations and public memos are visible on the test ledger.

## Verifying a result

Review the account, network, recipient, amount and fee before authorizing an operation. If a response is missing, inspect the signed ledger and account history before retrying. Never paste a secret into a terminal, an issue or a configuration file.
