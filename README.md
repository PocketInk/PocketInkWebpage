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

Keep `config/devices.json` in sync with the firmware repository. The release catalog accepts only approved releases. For an experimental update on a frontlit EEGOREAD A4, run `./build_a4.sh` in the firmware repository, choose **Local BIN file** and select `build/PocketInk-A4.bin`. The browser checks the app locally without a JSON file. Compare the displayed SHA-256 with the build output before connecting. A valid checksum cannot authenticate the file's author.

The local A4 path requires the existing board tag and the bootloader, partition table and app0 selector pinned in `src/flash.ts`. It cannot provision a stock reader. Other profiles require a matching approved release. Keep firmware images and build artifacts out of Git.

The [CrossPoint notice](CROSSPOINT-LICENSE.txt) and the [Host Grotesk](public/host-grotesk-license.txt) and [JetBrains Mono](public/jetbrains-license.txt) licenses accompany the site.
