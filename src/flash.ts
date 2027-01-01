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
export const capacity = 0x640000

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

export async function inspect(loader: ESPLoader, d: Device, r: Firmware) {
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
  const header = await loader.readFlash(0, offset)
  const [boot, table, selector] = await Promise.all([
    digest(header.subarray(0, 0x8000)),
    digest(header.subarray(0x8000, 0x8c00)),
    digest(header.subarray(0xe000)),
  ])
  const mismatches = [
    boot !== r.layout.boot && 'bootloader',
    table !== r.layout.table && 'partition table',
    selector !== r.layout.selector && 'OTA selector for app0',
  ].filter(Boolean)
  check(!mismatches.length, 'Reader differs from the required configuration in ' + mismatches.join(', ') + '.')
  const app = new Uint8Array(capacity)
  for (let i = 0; i < capacity; i += 0x40000) app.set(await loader.readFlash(offset + i, 0x40000), i)
  await inspectImage(app, d)
}

export async function writeApp(
  loader: ESPLoader,
  data: Uint8Array,
  r: Firmware,
  update: (value: number) => void,
) {
  check(
    r.layout.offset === offset && data.length <= capacity && (await digest(data)) === r.sha256,
    'Image changed. Write blocked.',
  )
  await loader.writeFlash({
    fileArray: [{ address: offset, data }],
    flashMode: 'keep',
    flashSize: 'keep',
    flashFreq: 'keep',
    eraseAll: false,
    compress: true,
    reportProgress: (_, done, total) => update(done / total),
  })
  const copy = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i += 0x40000)
    copy.set(await loader.readFlash(offset + i, Math.min(0x40000, data.length - i)), i)
  check(
    (await digest(copy)) === r.sha256,
    'Flash readback failed. Keep the reader connected and follow recovery instructions.',
  )
}
