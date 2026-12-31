import { existsSync, readFileSync } from 'node:fs'
import { devices, channels, type Release } from './catalog'
const file = 'public/firmware/catalog.json'
const catalog: Release[] = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : []
export const releases = catalog.filter(
  (r) =>
    channels.includes(r.channel) &&
    devices.some(
      (d) =>
        d.id === r.device && d.hardware && d.simulated && d.build && r.board === d.board && r.chip === d.chip,
    ),
)
