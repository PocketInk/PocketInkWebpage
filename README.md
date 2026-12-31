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

The four integration tests that use an A4 development image skip when the manifest and binary are absent from `.artifacts/development/`. These tests use mock serial access.

## Device data

Keep `config/devices.json` in sync with the firmware repository. The public installer accepts only approved releases. For a local frontlit A4 build, run `./build_a4.sh` and `make website` in the firmware repository. To test that build here with `pnpm dev`, copy its `build/PocketInk-A4.json` to `.artifacts/PocketInk-A4.json` and select the matching BIN on localhost. Keep local firmware images and build artifacts out of Git.

The [CrossPoint notice](CROSSPOINT-LICENSE.txt) and the [Host Grotesk](public/host-grotesk-license.txt) and [JetBrains Mono](public/jetbrains-license.txt) licenses accompany the site.
