import { devices, url, type Firmware, type Release } from './catalog'
import { capacity, validate, inspect, writeApp } from './flash'
import type { ESPLoader } from '@espressif/esptool-js'

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const select = (id: string) => byId<HTMLSelectElement>(id)
const choices = byId<HTMLFieldSetElement>('choices')
const releases: Release[] = JSON.parse(choices.dataset.releases!)
const local: Firmware | undefined = choices.dataset.local ? JSON.parse(choices.dataset.local) : undefined
const binary = byId<HTMLInputElement>('binary')
const maker = select('maker'),
  model = select('model'),
  variant = select('variant'),
  source = select('source'),
  channel = select('channel'),
  version = select('version')
const connect = byId<HTMLButtonElement>('connect'),
  write = byId<HTMLButtonElement>('write')
const backup = byId<HTMLInputElement>('backup'),
  confirm = byId<HTMLInputElement>('confirm')
const review = byId('review'),
  result = byId('result'),
  progress = byId<HTMLProgressElement>('progress')
const supported = window.isSecureContext && typeof navigator.serial?.requestPort === 'function'
let current = devices.find((d) => d.id === new URLSearchParams(location.search).get('device')) ?? devices[0]
let release: Firmware | undefined, image: Uint8Array | undefined, loader: ESPLoader | undefined
let request: AbortController | undefined
if (!supported)
  byId('support').textContent =
    'Web Serial is unavailable in this browser. Use the command-line instructions above.'

function populate(target: HTMLSelectElement, list: string[], value?: string) {
  target.replaceChildren(...[...new Set(list)].map((v) => new Option(v, v)))
  if (value && list.includes(value)) target.value = value
  target.disabled = !list.length
}
async function readRelease(r: Release, signal: AbortSignal, file?: File) {
  const name = 'pocketink-v' + r.version + '-' + r.device
  if (!/^[A-Za-z0-9.-]+$/.test(name) || r.manifest !== name + '.json' || r.binary !== name + '.bin')
    throw Error('Invalid artifact name.')
  const fetchFile = async (file: string) => {
    const response = await fetch(url('firmware/' + file), { signal, redirect: 'error' })
    if (!response.ok) throw Error('Missing firmware artifact.')
    return response
  }
  const manifest = await (await fetchFile(r.manifest)).json()
  if (JSON.stringify(manifest) !== JSON.stringify(r))
    throw Error('Manifest differs from the release catalog.')
  return (file ?? await fetchFile(r.binary)).arrayBuffer()
}

async function refresh(event?: Event) {
  if (event?.target !== binary) binary.value = ''
  request?.abort()
  const controller = (request = new AbortController())
  const { signal } = controller
  image = undefined
  result.textContent = ''
  progress.hidden = true
  backup.checked = false
  backup.disabled = connect.disabled = true
  const matching = devices.filter((d) => d.manufacturer === maker.value)
  populate(
    model,
    matching.map((d) => d.model),
    model.value || current.model,
  )
  const variants = matching.filter((d) => d.model === model.value)
  populate(
    variant,
    variants.map((d) => d.variant),
    variant.value || current.variant,
  )
  current = variants.find((d) => d.variant === variant.value)!
  byId('compat').textContent = [current.chip, current.resolution.join(' × '), current.notes].join(' · ')
  const available = releases.filter((r) => r.device === current.id && r.channel === channel.value)
  populate(
    version,
    available.map((r) => r.version),
    version.value,
  )
  const status = byId('availability')
  const fromFile = source.value === 'file'
  const development = fromFile && current.key === 'eego' && local?.channel === 'development'
  byId('file-choice').hidden = !fromFile
  byId('channel-label').hidden = byId('version-label').hidden = development
  byId('file-help').textContent = development
    ? 'Select build/PocketInk-A4.bin from ./build_a4.sh. Experimental update for a frontlit A4 with a matching bootloader and installed board tag. Stock readers may be incompatible.'
    : 'The file must match an approved version. For a development build on a frontlit A4, run ./build_a4.sh and make website, then open Installation on localhost.'
  const selected = available.find((r) => r.version === version.value)
  release = development ? local : selected
  binary.disabled = !release
  if (!release) {
    version.replaceChildren(new Option('No approved version', ''))
    version.disabled = true
    status.textContent = 'No approved ' + channel.value + ' image for this profile. Installation is disabled.'
    return
  }
  const file = binary.files?.[0]
  if (fromFile && !file) {
    status.textContent = 'Choose a BIN for ' + release.version + '. The file stays in your browser.'
    return
  }
  status.textContent = 'Verifying firmware…'
  try {
    const r = release
    if (file && (!/\.bin$/i.test(file.name) || file.size !== r.size || file.size > capacity))
      throw Error('Expected an application BIN of ' + r.size + ' bytes.')
    const bytes = development && file ? await file.arrayBuffer() : await readRelease(selected!, signal, file)
    const data = new Uint8Array(bytes)
    if (signal.aborted) return
    await validate(data, current, r)
    if (signal.aborted) return
    image = data
    status.textContent = 'Verified image · ' + r.version + ' · SHA-256 ' + r.sha256
    backup.disabled = !supported
  } catch (error) {
    if (!signal.aborted) status.textContent = String(error) + ' Installation blocked.'
  }
}
maker.value = current.manufacturer
if (local && current.key === 'eego') source.value = 'file'
choices.onchange = refresh
void refresh()
backup.onchange = () => {
  connect.disabled = !backup.checked || !image || !supported
}
confirm.onchange = () => {
  write.disabled = !confirm.checked
}
async function close() {
  review.hidden = true
  write.disabled = true
  confirm.checked = false
  try {
    await loader?.transport.disconnect()
  } catch {
    result.textContent += ' Close the serial port manually.'
  }
  loader = undefined
  choices.disabled = false
  backup.disabled = !image || !supported
  backup.checked = false
  connect.disabled = true
}
connect.onclick = async () => {
  if (!image || !release || !backup.checked || !supported) return
  connect.disabled = backup.disabled = choices.disabled = true
  try {
    const port = await navigator.serial.requestPort()
    result.textContent = 'Checking chip, security settings and installed app. Keep the cable connected.'
    const { ESPLoader, Transport } = await import('@espressif/esptool-js')
    loader = new ESPLoader({ transport: new Transport(port), baudrate: 115200 })
    await inspect(loader, current, release)
    byId('summary').textContent = [
      current.manufacturer,
      current.model,
      current.variant,
      current.chip,
      release.channel,
      release.version,
      release.size + ' bytes',
      'app0 at 0x10000',
      release.sha256,
    ].join(' · ')
    result.textContent = 'Check the reader label once more. USB checks identify the board family only.'
    review.hidden = false
    confirm.focus()
  } catch (error) {
    result.textContent = 'Connection stopped. ' + String(error)
    await close()
  }
}
byId('cancel').onclick = async () => {
  result.textContent = 'Disconnected without writing.'
  await close()
}
write.onclick = async () => {
  if (!loader || !image || !release || !confirm.checked || !backup.checked || write.disabled) return
  review.hidden = true
  write.disabled = true
  progress.hidden = false
  progress.value = 0
  result.textContent = 'Writing app0. Do not disconnect.'
  try {
    await writeApp(loader, image, release, (n) => {
      progress.value = n
      if (n === 1) result.textContent = 'Verifying flash readback…'
    })
    result.textContent = 'Readback verified. Restart the reader manually and compare the version in About.'
  } catch (error) {
    result.textContent =
      'Installation interrupted. ' + String(error) + ' Follow the recovery guide before retrying.'
  } finally {
    await close()
  }
}
