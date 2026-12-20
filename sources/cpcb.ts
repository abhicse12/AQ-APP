import { z } from 'zod'
import { config } from '../shared/config'
import { type Station } from '../shared/engine'
import { cpcbTime } from '../shared/time'
import { getJson } from './http'

const row = z.object({
  station: z.string(),
  latitude: z.string(),
  longitude: z.string(),
  last_update: z.string(),
  pollutant_id: z.string(),
  city: z.string(),
  avg_value: z.string(),
})
const sample = z.object({ records: z.array(z.unknown()) })
export function parseCpcb(raw: unknown, city: string = config.city) {
  const groups = new Map<string, Station>()
  for (const item of sample.parse(raw).records) {
    const result = row.safeParse(item)
    if (!result.success) continue
    const r = result.data
    if (r.city.toLowerCase() !== city.toLowerCase()) continue
    const p = r.pollutant_id === 'PM2.5' ? 'pm25' : r.pollutant_id === 'PM10' ? 'pm10' : null
    const value = Number(r.avg_value),
      lat = Number(r.latitude),
      lon = Number(r.longitude)
    if (
      !p ||
      !r.avg_value.trim() ||
      !Number.isFinite(value) ||
      value < 0 ||
      !r.latitude.trim() ||
      !r.longitude.trim() ||
      !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
    )
      continue
    let at: string
    try {
      at = cpcbTime(r.last_update)
    } catch {
      continue
    }
    const id = 'cpcb-' + r.station.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    const key = id + at
    groups.set(key, {
      ...groups.get(key),
      id,
      source: 'CPCB',
      at,
      lat,
      lon,
      name: r.station,
      [p]: value,
    })
  }
  return [...groups.values()]
}

export async function cpcb(key: string) {
  if (!key) throw Error('Missing CPCB configuration')
  const url = new URL('https://api.data.gov.in/resource/' + config.cpcbResource)
  url.search = new URLSearchParams({
    'api-key': key,
    format: 'json',
    'filters[city]': config.city,
    limit: '500',
  }).toString()
  return parseCpcb(await getJson(url))
}
