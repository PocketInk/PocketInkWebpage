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

// Restrict board detection to the digest-checked extent of the app, excluding old slot contents.
async function imageLength(data: Uint8Array, d: Device) {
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
  for (let i = 0; i < data[1]; i++) {
    end += 8 + view.getUint32(end + 4, true)
    check(end <= data.length, 'Invalid segment size.')
  }
  end = Math.ceil((end + 1) / 16) * 16
  const hash = await digest(data.subarray(0, end))
  const stored = Array.from(data.subarray(end, end + 32), (v) => v.toString(16).padStart(2, '0')).join('')
  check(end + 32 <= capacity && hash === stored, 'Invalid ESP image digest.')
  const tags = new TextDecoder('latin1')
    .decode(data.subarray(0, end))
    .match(/CROSSPOINT-BOARD-V1:[^;]{1,23};/g)
  check(
    tags?.length === 1 && tags[0] === 'CROSSPOINT-BOARD-V1:' + d.board + ';',
    'Installed or selected board does not match.',
  )
  return end + 32
}

export async function validate(data: Uint8Array, d: Device, r: Firmware) {
  check(
    r.device === d.id &&
      r.chip === d.chip &&
      r.board === d.board &&
      r.layout.offset === offset &&
      r.layout.capacity === capacity &&
      r.size === data.length &&
      (await digest(data)) === r.sha256,
    'Image checksum, device or layout mismatch.',
  )
  check((await imageLength(data, d)) === data.length, 'Unexpected data after firmware.')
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
  check(
    (await digest(header.subarray(0, 0x8000))) === r.layout.boot &&
      (await digest(header.subarray(0x8000, 0x8c00))) === r.layout.table &&
      (await digest(header.subarray(0xe000))) === r.layout.selector,
    'Bootloader, partitions or active slot mismatch.',
  )
  const app = new Uint8Array(capacity)
  for (let i = 0; i < capacity; i += 0x40000) app.set(await loader.readFlash(offset + i, 0x40000), i)
  await imageLength(app, d)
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
