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

The integration tests that use an A4 development image skip when the manifest and binary are absent from `.artifacts/development/`. Set `POCKETINK_FACTORY_BIN` to a locally built A4 `firmware.factory.bin` to also test first installation. These tests use mock serial access.

## Device data

Keep `config/devices.json` in sync with the firmware repository. The release catalog accepts only approved releases. For an experimental update on a frontlit EEGOREAD A4, run `./build_a4.sh` in the firmware repository, choose **Local BIN file** and select `build/PocketInk-A4.bin`. The browser checks the app locally without a JSON file. Compare the displayed SHA-256 with the build output before connecting. A valid checksum cannot authenticate the file's author.

The local update requires the existing board tag and the bootloader, partition table and app0 selector pinned in `src/flash.ts`. For a first installation on a frontlit A4 with the matching partition table, run `./build_a4.sh` in the firmware repository and select `.pio/build/eego_a4/firmware.factory.bin` under **Local BIN file**. The installer recognizes the factory image and verifies two full flash reads. Download the backup, then click **Install PocketInk**. Keep the backup private and keep a separate copy of the SD card.

First installation writes and verifies app0 before changing the bootloader or OTA selector. It preserves the partition table, app1, NVS and filesystem. Use a matching frontlit A4 and a trusted local build. If the partition table differs, installation stops. An interrupted bootloader write can require hardware recovery. Other profiles require a matching approved release. Keep firmware images, backups and build artifacts out of Git.

The [CrossPoint notice](CROSSPOINT-LICENSE.txt) and the [Host Grotesk](public/host-grotesk-license.txt) and [JetBrains Mono](public/jetbrains-license.txt) licenses accompany the site.
