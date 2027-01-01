import { expect, test, type Page } from '@playwright/test'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { ESPLoader, Transport } from '@espressif/esptool-js'
import { digest, inspect, validate, writeApp } from '../src/flash'
const catalog = JSON.parse(readFileSync('config/devices.json', 'utf8'))

for (const [width, height] of [
  [1440, 900],
  [1280, 720],
  [1024, 768],
  [980, 700],
  [820, 1180],
  [768, 1024],
  [390, 844],
  [320, 740],
]) {
  test('reader preview ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    await page.evaluate(() => document.fonts.ready)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    const gap = await page.evaluate(() =>
      document.querySelector('#turn')!.getBoundingClientRect().top -
      document.querySelector('#reader')!.getBoundingClientRect().bottom,
    )
    expect(gap).toBeGreaterThanOrEqual(8)
    await page.screenshot({ path: info.outputPath('home.png'), fullPage: true })
    const sample = page.locator('#reader img:visible')
    await expect(sample).toHaveAttribute('src', '/lighthouse.webp')
    await page.locator('#turn').click()
    await expect(sample).toHaveAttribute('src', '/night-train.png')
    await page.screenshot({ path: info.outputPath('sample.png') })
    await page.locator('#reader').click()
    await expect(sample).toHaveAttribute('src', '/three-flashes.png')
    await expect(page.locator('.pager output')).toHaveText('3 / 3')
    await page.locator('#turn').click()
    await expect(sample).toHaveAttribute('src', '/lighthouse.webp')
    await page.locator('#previous').click()
    await expect(sample).toHaveAttribute('src', '/three-flashes.png')
    if (width < 761) await page.getByText('Menu', { exact: true }).click()
    const docs = 'https://docs.pocketink.net/'
    await expect(page.getByRole('navigation').getByText('Docs', { exact: true })).toHaveAttribute('href', docs)
    await expect(page.getByText('Read the docs')).toHaveAttribute('href', docs)
    await expect(page.getByText('Run the simulator')).toHaveAttribute('href', docs + 'guides/simulator/')
    await page.getByRole('navigation').getByText('Devices').click()
    await expect(page.locator('.devices a .screen:visible')).toHaveCount(catalog.devices.length)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: info.outputPath('devices.png'), fullPage: true })
    await page.getByText('Xteink X4 Pro', { exact: true }).click()
    await page.getByText('Check firmware').click()
    await expect(page.locator('#model')).toHaveValue('X4 Pro')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await page.screenshot({ path: info.outputPath('install.png'), fullPage: true })
  })
}
test('theme follows the system until a preference is saved', async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  const toggle = page.getByRole('switch', { name: 'Dark mode' })
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
  await page.screenshot({ path: info.outputPath('dark.png'), fullPage: true })
  await toggle.dragTo(toggle, { sourcePosition: { x: 55, y: 22 }, targetPosition: { x: 20, y: 22 } })
  await expect(toggle).not.toBeChecked()
  await toggle.dragTo(toggle, { sourcePosition: { x: 20, y: 22 }, targetPosition: { x: 55, y: 22 } })
  await expect(toggle).toBeChecked()
  await toggle.press('Space')
  await page.reload()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(248, 248, 248)')
  await toggle.click()
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/devices/')
  await expect(toggle).toHaveAttribute('aria-checked', 'true')
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
})
test('guides and internal links', async ({ page, request }) => {
  const robots = await request.get('/robots.txt')
  expect(await robots.text()).toContain('Sitemap: https://pocketink.net/sitemap.xml')
  const paths = Array.from(
    (await (await request.get('/sitemap.xml')).text()).matchAll(/<loc>https:\/\/pocketink.net([^<]+)</g),
    (m) => m[1],
  )
  expect(paths.length).toBeGreaterThanOrEqual(16)
  const links = new Set<string>()
  for (const path of paths) {
    expect((await page.goto(path))!.ok()).toBeTruthy()
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://pocketink.net' + path)
    for (const href of await page
      .locator('a[href^="/"]')
      .evaluateAll((list) => list.map((a) => a.getAttribute('href')!)))
      links.add(href)
  }
  for (const href of links) expect((await request.get(href)).ok(), href).toBe(true)
})
test('unverified device and unsupported browser', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'serial', { value: undefined }))
  await page.goto('/')
  await page.getByRole('navigation').getByText('Installation').click()
  await expect(page.locator('#choices')).not.toHaveAttribute('data-local')
  await page.locator('#source').selectOption('file')
  await expect(page.locator('#binary')).toBeEnabled()
  await expect(page.locator('#channel')).toBeHidden()
  await expect(page.locator('#version')).toBeHidden()
  await page.locator('#binary').setInputFiles({
    name: 'invalid.bin', mimeType: 'application/octet-stream', buffer: Buffer.from('broken'),
  })
  await expect(page.locator('#availability')).toContainText('Installation blocked')
  await expect(page.locator('#backup')).toBeDisabled()
  await expect(page.locator('#support')).toContainText('unavailable')
  await page.locator('#model').selectOption('A4 Lite')
  await expect(page.locator('#source')).toHaveValue('catalog')
  await expect(page.locator('#source option[value=file]')).toBeDisabled()
  await expect(page.locator('#channel')).toHaveValue('stable')
  await expect(page.locator('#variant')).toHaveValue('No frontlight')
  await page.locator('#channel').selectOption('beta')
  await expect(page.locator('#availability')).toContainText('No approved beta')
  await expect(page.locator('#version')).toBeDisabled()
  await expect(page.locator('#connect')).toBeDisabled()
  await expect(page.locator('#write')).toBeHidden()
})

test('USB Serial/JTAG reads one small frame per ACK and rejects a short frame', async () => {
  const transport = new Transport({
    getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }),
  } as SerialPort)
  const loader = new ESPLoader({ transport, baudrate: 115200 })
  const data = Buffer.concat([Buffer.alloc(256, 0xab), Buffer.alloc(256, 0xc0), Buffer.alloc(130, 0xdb)])
  const frames = [
    data.subarray(0, 256), data.subarray(256, 512), data.subarray(512),
    createHash('md5').update(data).digest(),
  ]
  const acks: number[] = []
  loader.checkCommand = async (_description, opcode, args) => {
    expect(opcode).toBe(0xd2)
    const request = Buffer.from(args!)
    expect([0, 4, 8, 12].map((offset) => request.readUInt32LE(offset))).toEqual([
      0x10000, data.length, 256, 1,
    ])
    return 0
  }
  transport.read = async () => {
    expect(acks).toHaveLength(4 - frames.length)
    return frames.shift()!
  }
  transport.write = async (data) => { acks.push(Buffer.from(data).readUInt32LE()) }
  expect(Buffer.from(await loader.readFlash(0x10000, data.length))).toEqual(data)
  expect(acks).toEqual([256, 512, 642])

  transport.read = async () => new Uint8Array(255)
  await expect(loader.readFlash(0x10000, data.length)).rejects.toThrow('Reset the chip before retrying')
  expect(acks).toHaveLength(3)

  const badDigest = [data.subarray(0, 256), data.subarray(256, 512), data.subarray(512), Buffer.alloc(16)]
  transport.read = async () => badDigest.shift()!
  await expect(loader.readFlash(0x10000, data.length)).rejects.toThrow('Digest mismatch')
})

test('USB check reports every mismatched region and stops before reading the app', async () => {
  const d = catalog.devices[0]
  const header = new Uint8Array(0x10000)
  const r = {
    device: d.id, chip: d.chip, board: d.board, channel: 'local', version: 'test', size: 0, sha256: '',
    layout: { offset: 0x10000, capacity: 0x640000, boot: '', table: await digest(header.subarray(0x8000, 0x8c00)), selector: '' },
  }
  const loader = {
    chip: { CHIP_NAME: d.chip },
    detectChip: async () => {},
    getSecurityInfo: async () => ({ chipId: 9, flags: 0, flashCryptCnt: 0 }),
    runStub: async () => {},
    IS_STUB: true,
    detectFlashSize: async () => '16MB',
    readFlash: async (start: number, size: number) => {
      expect(start).toBe(0)
      expect(size).toBe(header.length)
      return header
    },
  }
  await expect(inspect(loader as unknown as ESPLoader, d, r)).rejects.toThrow(
    'Reader differs from the required configuration in bootloader, OTA selector for app0.',
  )
})

const dir = '.artifacts/development/'
const factoryFixture = process.env.POCKETINK_FACTORY_BIN

test('auto-detected first installation verifies the backup and gates writes on download and readback', async ({ page }) => {
  test.skip(!factoryFixture, 'Set POCKETINK_FACTORY_BIN to a verified A4 factory build')
  const factory = readFileSync(factoryFixture!)
  const header = factory.subarray(0, 0x10000).toString('base64')
  await page.addInitScript(() => Object.defineProperty(navigator, 'serial', {
    value: { requestPort: async () => ({}) },
  }))
  await page.route(/\/_astro\/lib\.[^/]+\.js$/, (route) => route.fulfill({
    contentType: 'text/javascript',
    body: `
      const flash = new Uint8Array(0x1000000).fill(0x53)
      flash.set(Uint8Array.fromBase64(${JSON.stringify(header)}))
      flash[0] ^= 1
      flash[0xf000] ^= 1
      const writes = []
      let fullReadStarts = 0
      class Transport { async disconnect() {} }
      class ESPLoader {
        chip = { CHIP_NAME: 'ESP32-S3' }
        IS_STUB = true
        transport = new Transport()
        async detectChip() {}
        async getSecurityInfo() { return { chipId: 9, flags: 0, flashCryptCnt: 0 } }
        async runStub() {}
        async detectFlashSize() { return '16MB' }
        async readFlash(start, size) {
          const copy = flash.slice(start, start + size)
          if (start === 0 && size === 0x40000 && ++fullReadStarts === 2) copy[0x9000] ^= 1
          return copy
        }
        async writeFlash(options) {
          if (options.eraseAll || options.fileArray.length !== 1) throw Error('Unexpected flash write')
          const { address, data } = options.fileArray[0]
          writes.push([address, data.length])
          document.body.dataset.writes = JSON.stringify(writes)
          flash.set(data, address)
          if (address === 0x10000 && !document.body.dataset.allowAppReadback) flash[address] ^= 1
          options.reportProgress(0, data.length, data.length)
        }
      }
      export { ESPLoader, Transport };
    `,
  }))
  await page.goto('/install/')
  await page.locator('#source').selectOption('file')
  const file = page.locator('#binary')
  await file.setInputFiles({
    name: 'application.bin', mimeType: 'application/octet-stream', buffer: factory.subarray(0x10000),
  })
  await expect(page.locator('#availability')).toContainText('Local build')
  await expect(page.locator('#connect')).toBeDisabled()
  const damaged = Buffer.from(factory)
  damaged[0] ^= 1
  await file.setInputFiles({ name: 'damaged.bin', mimeType: 'application/octet-stream', buffer: damaged })
  await expect(page.locator('#availability')).toContainText('Factory bootloader, partition table or OTA selector')
  await expect(page.locator('#connect')).toBeDisabled()
  await file.setInputFiles({ name: 'renamed.bin', mimeType: 'application/octet-stream', buffer: factory })
  await expect(page.locator('#availability')).toContainText('First installation · Factory image verified')
  await expect(page.locator('#backup')).toBeHidden()
  await page.locator('#connect').click()
  await expect(page.locator('#result')).toContainText('Flash backup verification failed.')
  await expect(page.locator('#write')).toBeHidden()
  await expect(page.locator('body')).not.toHaveAttribute('data-writes')
  await page.locator('#connect').click()
  await expect(page.locator('#review')).toBeVisible()
  await downloadFactoryBackup(page)
  await page.locator('#write').click()
  await expect(page.locator('#result')).toContainText('Flash readback failed at 0x10000.')
  await expect(page.locator('body')).toHaveAttribute('data-writes', JSON.stringify([
    [0x10000, factory.length - 0x10000],
  ]))
  await page.locator('body').evaluate((body) => { body.dataset.allowAppReadback = 'true' })
  await page.locator('#connect').click()
  await expect(page.locator('#review')).toBeVisible()
  await downloadFactoryBackup(page)
  await page.locator('#write').click()
  await expect(page.locator('#result')).toContainText('Readback verified.')
  await expect(page.locator('body')).toHaveAttribute('data-writes', JSON.stringify([
    [0x10000, factory.length - 0x10000], [0x10000, factory.length - 0x10000],
    [0, 0x8000], [0xe000, 0x2000],
  ]))
  await page.locator('#model').selectOption('A4 Lite')
  await expect(page.locator('#source option[value=file]')).toBeDisabled()
  await expect(page.locator('#binary')).toHaveValue('')
})

async function downloadFactoryBackup(page: Page) {
  await expect(page.locator('#confirm')).toBeHidden()
  await expect(page.locator('#write')).toBeDisabled()
  const download = page.waitForEvent('download')
  await page.locator('#download-backup').click()
  const saved = await (await download).path()
  expect(readFileSync(saved)).toHaveLength(0x1000000)
  await expect(page.locator('#write')).toBeEnabled()
}

const filename = (existsSync(dir) ? readdirSync(dir) : [])
  .filter((f) => f.endsWith('-eegoread-a4.json'))
  .sort((a, b) => statSync(dir + b).mtimeMs - statSync(dir + a).mtimeMs)[0]
test.describe('real development image with mock serial access', () => {
  test.skip(!filename, 'Build and verify eego_a4 for integration coverage')
  test('local A4 file matches the build and is cleared on profile change', async ({ page }) => {
    const r = JSON.parse(readFileSync(dir + filename, 'utf8'))
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'serial', {
        value: { requestPort: async ({ filters }: SerialPortRequestOptions) => {
          document.body.dataset.usbFilters = JSON.stringify(filters)
          throw Error('USB denied')
        } },
      })
    })
    await page.goto('/install/')
    await page.locator('#source').selectOption('file')
    const file = page.locator('#binary')
    await expect(file).toBeVisible()
    await expect(page.locator('#backup')).toBeDisabled()
    const buffer = readFileSync(dir + r.binary)
    buffer[100] ^= 1
    await file.setInputFiles({ name: 'wrong.bin', mimeType: 'application/octet-stream', buffer })
    await expect(page.locator('#availability')).toContainText('Installation blocked')
    await expect(page.locator('#backup')).toBeDisabled()
    await file.setInputFiles(dir + r.binary)
    await expect(page.locator('#availability')).toContainText('Local build')
    await expect(page.locator('#availability')).toContainText(r.version)
    await expect(page.locator('#availability')).toContainText(r.sha256)
    await page.locator('#backup').check()
    await page.locator('#connect').click()
    await expect(page.locator('#result')).toContainText('USB denied')
    await expect(page.locator('body')).toHaveAttribute('data-usb-filters', JSON.stringify(
      [0x303a, 0x2886, 0x10c4, 0x1a86].map((usbVendorId) => ({ usbVendorId })),
    ))
    await page.locator('#backup').check()
    await page.locator('#model').selectOption('A4 Lite')
    await expect(file).toHaveValue('')
    await expect(file).toBeHidden()
    await expect(page.locator('#connect')).toBeDisabled()
  })
  for (const missing of [true, false]) {
    test(
      missing ? 'missing binary blocks connection' : 'selected version, USB permission denied',
      async ({ page }) => {
        const r = JSON.parse(readFileSync(dir + filename, 'utf8'))
        // Supply the real dev manifest to this isolated Firefox response only.
        await page.route('**/install/', async (route) => {
          const response = await route.fetch()
          const html = (await response.text())
            .replace(/data-releases="[^"]*"/, "data-releases='" + JSON.stringify([r]) + "'")
            .replace('<select id="channel">', '<select id="channel"><option selected>development</option>')
          await route.fulfill({ response, body: html })
        })
        await page.route('**/firmware/*', (route) => {
          const file = route.request().url().split('/').pop()!
          if (file === r.manifest || (!missing && file === r.binary))
            return route.fulfill({ path: dir + file })
          return route.fulfill({ status: 404 })
        })
        await page.addInitScript(() =>
          Object.defineProperty(navigator, 'serial', {
            value: {
              requestPort: async () => {
                throw new DOMException('USB denied', 'NotAllowedError')
              },
            },
          }),
        )
        await page.goto('/install/')
        await expect(page.locator('#version')).toHaveValue(r.version)
        await expect(page.locator('#availability')).toContainText(
          missing ? 'Missing firmware' : 'Verified image',
        )
        if (!missing) {
          await page.locator('#backup').check()
          await page.locator('#connect').click()
          await expect(page.locator('#result')).toContainText('USB denied')
          await page.locator('#source').selectOption('file')
          await expect(page.locator('#backup')).toBeDisabled()
          await page.locator('#binary').setInputFiles(dir + r.binary)
          await expect(page.locator('#availability')).toContainText(r.sha256)
        }
        await expect(page.locator('#connect')).toBeDisabled()
        await expect(page.locator('#write')).toBeHidden()
      },
    )
  }
  test('reject protected ROM and verify real progress on interrupted write', async () => {
    const r = JSON.parse(readFileSync(dir + filename, 'utf8'))
    const bytes = new Uint8Array(readFileSync(dir + r.binary))
    const d = catalog.devices[0]
    await validate(bytes, d, r)
    await expect(validate(bytes, d, 'local')).resolves.toMatchObject({
      version: r.version, sha256: r.sha256, layout: r.layout, channel: 'local',
    })
    await expect(validate(bytes, catalog.devices[1], 'local')).rejects.toThrow('frontlit')
    await expect(validate(bytes, catalog.devices[2], 'local')).rejects.toThrow('board')
    await expect(validate(bytes, d, { ...r, sha256: '' })).rejects.toThrow('mismatch')
    const rom = {
      detectChip: async () => {},
      chip: { CHIP_NAME: d.chip },
      getSecurityInfo: async () => ({ chipId: 9, flags: 1, flashCryptCnt: 0 }),
    }
    await expect(inspect(rom as any, d, r)).rejects.toThrow('restricted')
    const progress: number[] = []
    const serial = {
      writeFlash: async (opts: any) => {
        expect(opts.eraseAll).toBe(false)
        expect(opts.fileArray[0].address).toBe(65536)
        opts.reportProgress(0, 1, 4)
        throw Error('Cable disconnected')
      },
    }
    await expect(writeApp(serial as any, bytes, r, (n) => progress.push(n))).rejects.toThrow(
      'Cable disconnected',
    )
    expect(progress).toEqual([0.25])
  })
})
