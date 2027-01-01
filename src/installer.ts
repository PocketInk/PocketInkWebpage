import { devices, url, type Firmware, type Release } from './catalog'
import { capacity, digest, validate, inspect, writeApp } from './flash'
import type { ESPLoader } from '@espressif/esptool-js'

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const select = (id: string) => byId<HTMLSelectElement>(id)
const choices = byId<HTMLFieldSetElement>('choices')
const releases: Release[] = JSON.parse(choices.dataset.releases!)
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
async function checkManifest(r: Release, signal: AbortSignal) {
  const name = 'pocketink-v' + r.version + '-' + r.device
  if (!/^[A-Za-z0-9.-]+$/.test(name) || r.manifest !== name + '.json' || r.binary !== name + '.bin')
    throw Error('Invalid artifact name.')
  const manifest = await (await fetchFile(r.manifest, signal)).json()
  if (JSON.stringify(manifest) !== JSON.stringify(r))
    throw Error('Manifest differs from the release catalog.')
}

async function fetchFile(file: string, signal: AbortSignal) {
  const response = await fetch(url('firmware/' + file), { signal, redirect: 'error' })
  if (!response.ok) throw Error('Missing firmware artifact.')
  return response
}

async function refresh(event?: Event) {
  if (event?.target !== binary) binary.value = ''
  request?.abort()
  const controller = (request = new AbortController())
  const { signal } = controller
  release = image = undefined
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
  const status = byId('availability')
  const profileReleases = releases.filter((r) => r.device === current.id)
  const allowBuild = current.key === 'eego'
  const fileOption = source.querySelector<HTMLOptionElement>('[value="file"]')!
  fileOption.hidden = fileOption.disabled = !allowBuild && !profileReleases.length
  if (fileOption.disabled) source.value = 'catalog'
  const fromFile = source.value === 'file'
  byId('file-choice').hidden = !fromFile
  byId('channel-label').hidden = byId('version-label').hidden = fromFile
  status.textContent = 'Verifying firmware…'
  try {
    let data: Uint8Array
    let expected: Firmware | 'local'
    if (fromFile) {
      byId('file-help').textContent = allowBuild
        ? 'Use a trusted PocketInk application BIN for the frontlit A4. Compare its SHA-256 with your build output. Experimental updates require an existing compatible installation.'
        : 'Choose a BIN from an approved release for this reader.'
      const file = binary.files?.[0]
      if (!file) {
        status.textContent = 'Choose an application BIN. The file stays in your browser.'
        return
      }
      if (!/\.bin$/i.test(file.name) || !file.size || file.size > capacity)
        throw Error('Choose a non-empty application BIN up to ' + capacity + ' bytes.')
      data = new Uint8Array(await file.arrayBuffer())
      const hash = profileReleases.length ? await digest(data) : undefined
      const match = profileReleases.find((r) => r.sha256 === hash)
      if (match) await checkManifest(match, signal)
      else if (!allowBuild) throw Error('File does not match an approved release for this reader.')
      expected = match ?? 'local'
    } else {
      const available = profileReleases.filter((r) => r.channel === channel.value)
      populate(
        version,
        available.map((r) => r.version),
        version.value,
      )
      const selected = available.find((r) => r.version === version.value)
      if (!selected) {
        version.replaceChildren(new Option('No approved version', ''))
        status.textContent = 'No approved ' + channel.value + ' image for this profile.' +
          (allowBuild ? ' To use your own build, select Local BIN file.' : '')
        return
      }
      await checkManifest(selected, signal)
      data = new Uint8Array(await (await fetchFile(selected.binary, signal)).arrayBuffer())
      expected = selected
    }
    if (signal.aborted) return
    const r = await validate(data, current, expected)
    if (signal.aborted) return
    release = r
    image = data
    const label = r.channel === 'local' ? 'Local build · integrity checks passed' : 'Verified image'
    status.textContent = label + ' · ' + r.version + ' · SHA-256 ' + r.sha256
    backup.disabled = !supported
  } catch (error) {
    if (!signal.aborted) status.textContent = String(error) + ' Installation blocked.'
  }
}
maker.value = current.manufacturer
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
    // Match CrossPoint's USB filters for Xteink, Espressif and supported USB-UART bridges.
    const filters = current.manufacturer === 'Xteink'
      ? [{ usbVendorId: 0x303a, usbProductId: 0x1001 }]
      : [0x303a, 0x2886, 0x10c4, 0x1a86].map((usbVendorId) => ({ usbVendorId }))
    const port = await navigator.serial.requestPort({ filters })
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
    result.textContent = 'Connection check stopped before writing. ' +
      (error instanceof Error ? error.message : String(error))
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
