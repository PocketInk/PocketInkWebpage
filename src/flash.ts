import type { ESPLoader } from '@espressif/esptool-js'
import type { Device, Firmware } from './catalog'

function check(condition: boolean, message: string) {
  if (!condition) throw new Error(message)
}
export async function digest(data: Uint8Array) {
  const hash = await crypto.subtle.digest('SHA-256', data.slice())
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
}
const chipId = (d: Device) => (d.chip === 'ESP32-S3' ? 9 : d.chip === 'ESP32-C3' ? 5 : -1)
const offset = 0x10000
const tableOffset = 0x8000
const tableEnd = 0x8c00
const selectorOffset = 0xe000
const flashSize = 0x1000000
export const capacity = 0x640000
export const factoryCapacity = offset + capacity

// An app BIN omits these regions. Pin them to the frontlit A4 build's factory reference.
const a4Layout = {
  offset,
  capacity,
  boot: '6e513914db2824287dfba41d90a6bf2907bae72cdcdd5fe12b97a80bb1341533',
  table: 'bd0f7954aca2ef7d925ee21aaa1f3dc8822d1d6ce5cbbd26a135e5886bfff6ce',
  selector: 'f94c5d786a7a8fab06ac5d10e33bf37711a6697636dc037559ea19cc410a17f0',
}

// Restrict board detection to the digest-checked extent of the app, excluding old slot contents.
async function inspectImage(data: Uint8Array, d: Device) {
  const view = new DataView(data.buffer, data.byteOffset, data.length)
  check(
    data[0] === 0xe9 &&
      data[1] > 0 &&
      data[1] <= 16 &&
      data[23] === 1 &&
      view.getUint16(12, true) === chipId(d),
    'Unknown image format or chip.',
  )
  let end = 24
  let checksum = 0xef
  for (let i = 0; i < data[1]; i++) {
    check(end + 8 <= data.length, 'Truncated segment header.')
    const start = end + 8
    end += 8 + view.getUint32(end + 4, true)
    check(end <= data.length, 'Invalid segment size.')
    for (let j = start; j < end; j++) checksum ^= data[j]
  }
  end = Math.ceil((end + 1) / 16) * 16
  check(data[end - 1] === checksum, 'Invalid ESP image checksum.')
  const hash = await digest(data.subarray(0, end))
  const stored = Array.from(data.subarray(end, end + 32), (v) => v.toString(16).padStart(2, '0')).join('')
  check(end + 32 <= capacity && hash === stored, 'Invalid ESP image digest.')
  const contents = new TextDecoder('latin1').decode(data.subarray(0, end))
  const tags = contents.match(/CROSSPOINT-BOARD-V1:[^;]{1,23};/g)
  check(
    tags?.length === 1 && tags[0] === 'CROSSPOINT-BOARD-V1:' + d.board + ';',
    'Installed or selected board does not match.',
  )
  return { length: end + 32, contents }
}

export async function validate(data: Uint8Array, d: Device, r: Firmware | 'local'): Promise<Firmware> {
  const { length, contents } = await inspectImage(data, d)
  check(length === data.length, 'Unexpected data after firmware.')
  const sha256 = await digest(data)
  if (r === 'local') {
    check(d.key === 'eego', 'Local builds require a frontlit EEGOREAD A4.')
    const version = contents.match(/PocketInk (\d+\.\d+\.\d+[\w.+/-]*)\0/)?.[1]
    if (!version) throw Error('Missing PocketInk version. Choose the application BIN.')
    return {
      device: d.id, chip: d.chip, board: d.board, channel: 'local', version,
      size: data.length, sha256, layout: a4Layout,
    }
  }
  check(
    r.device === d.id &&
      r.chip === d.chip &&
      r.board === d.board &&
      r.layout.offset === offset &&
      r.layout.capacity === capacity &&
      r.size === data.length &&
      sha256 === r.sha256,
    'Image checksum, device or layout mismatch.',
  )
  return r
}

export async function connectToFlash(loader: ESPLoader, d: Device) {
  await loader.detectChip()
  const info = await loader.getSecurityInfo()
  check(loader.chip.CHIP_NAME === d.chip && info.chipId === chipId(d), 'USB chip mismatch.')
  check(
    !loader.secureDownloadMode && info.flags === 0 && info.flashCryptCnt === 0,
    'Protected or restricted device. Stop here.',
  )
  await loader.chip.postConnect?.(loader)
  await loader.runStub()
  check(
    loader.IS_STUB && (await loader.detectFlashSize()) === '16MB',
    'Unknown flash geometry or unavailable readback.',
  )
}

function layoutDigests(header: Uint8Array) {
  return Promise.all([
    digest(header.subarray(0, tableOffset)),
    digest(header.subarray(tableOffset, tableEnd)),
    digest(header.subarray(selectorOffset, offset)),
  ])
}

export async function inspect(loader: ESPLoader, d: Device, r: Firmware) {
  await connectToFlash(loader, d)
  const header = await loader.readFlash(0, offset)
  const [boot, table, selector] = await layoutDigests(header)
  const mismatches = [
    boot !== r.layout.boot && 'bootloader',
    table !== r.layout.table && 'partition table',
    selector !== r.layout.selector && 'OTA selector for app0',
  ].filter(Boolean)
  check(!mismatches.length, 'Reader differs from the required configuration in ' + mismatches.join(', ') + '.')
  await inspectImage(await readRegion(loader, offset, capacity), d)
}

async function readRegion(loader: ESPLoader, address: number, size: number, report?: (value: number) => void) {
  const data = new Uint8Array(size)
  for (let i = 0; i < size; i += 0x40000) {
    const length = Math.min(0x40000, size - i)
    const chunk = await loader.readFlash(address + i, length)
    check(chunk.length === length, 'Incomplete flash read.')
    data.set(chunk, i)
    report?.((i + length) / size)
  }
  return data
}

async function writeRegion(
  loader: ESPLoader,
  address: number,
  data: Uint8Array,
  sha256: string,
  update: (value: number) => void,
) {
  check((await digest(data)) === sha256, 'Image changed. Write blocked.')
  await loader.writeFlash({
    fileArray: [{ address, data }],
    flashMode: 'keep',
    flashSize: 'keep',
    flashFreq: 'keep',
    eraseAll: false,
    compress: true,
    reportProgress: (_, done, total) => update(done / total),
  })
  check(
    (await digest(await readRegion(loader, address, data.length))) === sha256,
    'Flash readback failed at 0x' + address.toString(16) + '. Keep the reader connected and follow recovery instructions.',
  )
}

export async function writeApp(loader: ESPLoader, data: Uint8Array, r: Firmware, update: (value: number) => void) {
  check(r.layout.offset === offset && data.length === r.size && data.length <= capacity, 'Invalid application write.')
  await writeRegion(loader, offset, data, r.sha256, update)
}

export function hasFactoryPartitionTable(data: Uint8Array) {
  // Two ESP partition entries distinguish a merged factory image from an app BIN.
  return data[tableOffset] === 0xaa && data[tableOffset + 1] === 0x50 &&
    data[tableOffset + 32] === 0xaa && data[tableOffset + 33] === 0x50
}

export async function validateFactory(data: Uint8Array, d: Device) {
  check(d.key === 'eego' && data.length > offset && data.length <= factoryCapacity,
    'Choose a factory BIN for the frontlit EEGOREAD A4.')
  const [boot, table, selector] = await layoutDigests(data)
  check(boot === a4Layout.boot && table === a4Layout.table && selector === a4Layout.selector,
    'Factory bootloader, partition table or OTA selector does not match the PocketInk A4 build.')
  const app = data.slice(offset)
  const release = await validate(app, d, 'local')
  return { app, release, bootloader: data.slice(0, tableOffset), selector: data.slice(selectorOffset, offset) }
}

export type FactoryImage = Awaited<ReturnType<typeof validateFactory>>

export async function backupForFactory(loader: ESPLoader, d: Device, report: (progress: number) => void) {
  await connectToFlash(loader, d)
  const table = await readRegion(loader, tableOffset, tableEnd - tableOffset)
  check(await digest(table) === a4Layout.table,
    'First installation requires the supported A4 partition table. Keep the existing firmware.')
  const data = await readRegion(loader, 0, flashSize, (value) => report(value / 2))
  const sha256 = await digest(data)
  const secondRead = await readRegion(loader, 0, flashSize, (value) => report((1 + value) / 2))
  check(await digest(secondRead) === sha256, 'Flash backup verification failed. Nothing was written.')
  const [boot, confirmedTable, selector] = await layoutDigests(data)
  check(confirmedTable === a4Layout.table, 'The partition table changed during backup.')
  return { data, sha256, boot, selector }
}

export async function installFactory(
  loader: ESPLoader,
  factory: FactoryImage,
  previous: Pick<Awaited<ReturnType<typeof backupForFactory>>, 'boot' | 'selector'>,
  report: (stage: string, value: number) => void,
) {
  // Keep the existing partition table and app1. Select the new app only after readback succeeds.
  const [boot, table, selector] = await layoutDigests(await readRegion(loader, 0, offset))
  check(boot === previous.boot && table === a4Layout.table && selector === previous.selector,
    'Reader configuration changed after backup. Start again before writing.')
  await writeApp(loader, factory.app, factory.release, (value) => report('app0', value))
  if (boot !== a4Layout.boot)
    await writeRegion(loader, 0, factory.bootloader, a4Layout.boot, (value) => report('bootloader', value))
  if (selector !== a4Layout.selector)
    await writeRegion(loader, selectorOffset, factory.selector, a4Layout.selector, (value) => report('OTA selector', value))
}
