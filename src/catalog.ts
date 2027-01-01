import data from '../config/devices.json'
export const { devices, channels, requirements } = data
export type Device = (typeof devices)[number]
export type Firmware = {
  device: string
  chip: string
  board: string
  channel: string
  version: string
  size: number
  sha256: string
  layout: { offset: number; capacity: number; boot: string; table: string; selector: string }
}
export type Release = Firmware & {
  built: string
  binary: string
  manifest: string
  commit: string
  upstream: string
}
export const url = (path = '') => import.meta.env.BASE_URL.replace(/\/$/, '') + '/' + path
export const repo = 'https://github.com/PocketInk/PocketInk'
export const docs = 'https://docs.pocketink.net/'
export const guide = {
  'docs/getting-started': [
    'Getting started',
    'Check the model and panel revision on your reader. Compare both with the device catalog. A matching processor alone cannot identify your board.',
    'You can try PocketInk on a Mac today. Run make setup, then make sim. Choose Browse Files and open Night Train. Swipe left for the second page.',
  ],
  'docs/installation': [
    'USB installation',
    'Start with a data cable, a charged reader and a backup of your SD card. The installer needs a desktop browser with Web Serial on localhost or HTTPS. If Web Serial is unavailable, use the command line on macOS.',
    'In the project directory, run make backup to list USB ports. Use make backup PORT=/dev/cu.YOUR_PORT to read the flash twice. Keep both the dump and its SHA-256 file private.',
    'For an experimental update on a frontlit EEGOREAD A4, run ./build_a4.sh. In Installation, choose Local BIN file and select build/PocketInk-A4.bin. The file stays in your browser. Use only a build you trust. The installer checks integrity but cannot verify who built it.',
    'For a first installation on a frontlit A4 with a matching partition table, select Local BIN file and choose .pio/build/eego_a4/firmware.factory.bin. The installer recognizes the factory image. Back up the SD card, then connect and download the verified flash backup before clicking Install PocketInk. First installation can overwrite app0, the bootloader and the OTA selector.',
    'Compare the displayed app SHA-256 with the build output. Keep the cable connected and the page open until readback succeeds. Restart manually and check About. Keep flash backups private.',
    'For approved A4 bench testing only, run make build-eego and make flash-eego PORT=/dev/cu.YOUR_PORT. The tool checks the existing bootloader, app0 selector, partitions and board tag before asking for confirmation. Stop if anything differs. Other profiles have no local write command.',
  ],
  'docs/recovery': [
    'Recovery after an interruption',
    'Keep the reader powered. Record the last message and the selected version. Close any serial monitor before reconnecting.',
    'If the previous system boots, check About and copy your books. Otherwise use the manufacturer’s documented recovery mode and contact the project with your model, panel revision and error message. Keep the verified first-installation flash backup available for restoring this reader. Never share your full backup.',
    'Do not erase the flash, change security settings or write a different board’s bootloader.',
  ],
  'docs/development': [
    'Desktop development',
    'Use an Apple Silicon Mac with Python 3.13, SDL2, CMake, Node and pnpm. Clone the repository with its submodules. Run make setup and make doctor.',
    'Run make sim to open the A4. Your books and settings live under .state/eego/fs_. Run make test and make test-ui to check native code and screenshots.',
  ],
  troubleshooting: [
    'Troubleshooting',
    'No USB port? Try another data cable, close serial monitors and check the system’s USB device list. If the browser lacks Web Serial, follow the command-line guide.',
    'No version listed? That profile has no approved image on the selected channel. For your own frontlit A4 build, choose Local BIN file. A rejected chip, partition, selector or checksum means you should stop.',
    'Updating over USB on a frontlit A4 with a different bootloader or OTA selector? First installation can prepare a reader with the supported partition table. Keep its verified flash backup in case you need to restore it.',
  ],
  about: [
    'About PocketInk',
    'PocketInk is independent open-source firmware based on CrossPoint Reader and the FreeInk SDK. The first target is the EEGOREAD A4.',
    'Our desktop simulator runs the reader code with a virtual SD card. It helps us check reading, navigation and settings before testing a physical panel.',
  ],
  license: [
    'Licensing',
    'CrossPoint Reader’s original code uses the MIT license. The combined firmware includes wolfSSL and uses GPLv3. Third-party fonts, data and components retain their own licenses.',
    'Release notices identify the source revision, submodules and library sources needed to rebuild each image.',
  ],
  changelog: [
    'Development log',
    'The first development builds add PocketInk branding, six desktop profiles and an app-only USB workflow. Wi-Fi firmware updates remain disabled pending physical recovery tests.',
  ],
} as const
