# PocketInk website

The Astro site for [PocketInk firmware](https://github.com/PocketInk/PocketInk) includes the reader catalog, documentation and Web Serial installer.

## Local development

Use Node.js 24 and pnpm 12.31.0.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

## Verification

```sh
pnpm check
pnpm exec playwright install firefox
pnpm test
pnpm build
```

The build produces static files in `dist/`. For a subpath preview, set `PAGES_BASE` to the path with leading and trailing slashes.

The three integration tests that use an A4 development image skip when the manifest and binary are absent from `.artifacts/development/`. These tests use mock serial access.

## Device data

Keep `config/devices.json` in sync with the firmware repository. The installer stays disabled without approved releases. Keep local firmware images and build artifacts out of Git.

The [CrossPoint notice](CROSSPOINT-LICENSE.txt) and the [Host Grotesk](public/host-grotesk-license.txt) and [JetBrains Mono](public/jetbrains-license.txt) licenses accompany the site.
