# Contributing to Kiwi Wallet

Start with Node.js 24. No installation step is required. Read [the security policy](SECURITY.md) before sharing logs or screenshots.

1. Open a focused change with the expected behavior, browser and test network. Use synthetic accounts and fixtures.
2. Run `npm test`. Run [the integration suites](docs/RELEASE.md) for changes to amounts, signatures, network selection or receipts.
3. Check narrow phone layouts, keyboard navigation, cancellation and error handling. Include the exact test totals and any skipped checks in the pull request.
4. Keep all code that handles private material on the device. Never add network credentials, backups or personal account details.

The release manifest records the original distribution. `npm run verify` should flag edits to `dist/`. For an intentional new release, review the full file diff and update the manifest alongside the versioned shell and offline tests. Never regenerate a manifest simply to silence an unexplained mismatch.
