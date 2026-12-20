import { z } from 'zod'
import { config as c } from '../shared/config'
import type { Station } from '../shared/engine'
import { iso } from '../shared/time'
import { getJson } from './http'

// Contract from the published v3 /resources/locations and /resources/latest samples.
// Validate both payloads before accepting any reading from a location.
const locationSchema = z.object({
  id: z.number(),
  name: z.string(),
  coordinates: z.object({ latitude: z.number(), longitude: z.number() }),
  sensors: z.array(
    z.object({ id: z.number(), parameter: z.object({ name: z.string(), units: z.string() }) }),
  ),
})
const latestSchema = z.object({
  results: z.array(
    z.object({
      locationsId: z.number(),
      sensorsId: z.number(),
      datetime: z.object({ utc: z.string() }),
      value: z.number().nullable(),
    }),
  ),
})
type Location = z.infer<typeof locationSchema>
const pm = (s: Location['sensors'][number]) => ['pm25', 'pm10'].includes(s.parameter.name)
export function parseLocations(payload: unknown) {
  const raw = z.object({ results: z.array(z.unknown()) }).parse(payload)
  return raw.results.flatMap((item) => {
    const l = locationSchema.safeParse(item)
    return l.success && l.data.sensors.some(pm) ? [l.data] : []
  })
}
export function parseLatest(l: Location, payload: unknown) {
  const groups = new Map<string, Station>()
  for (const r of latestSchema.parse(payload).results) {
    const s = l.sensors.find((x) => x.id === r.sensorsId)
    if (r.locationsId !== l.id || !s || !pm(s) || r.value == null || r.value < 0) continue
    const unit = s.parameter.units.toLowerCase().replace(/[µμ]/g, 'u').replace('³', '3')
    if (!['ug/m3', 'mg/m3'].includes(unit) || !Number.isFinite(Date.parse(r.datetime.utc))) continue
    const at = iso(Date.parse(r.datetime.utc))
    groups.set(at, {
      ...groups.get(at),
      id: 'openaq-' + l.id,
      name: l.name,
      lat: l.coordinates.latitude,
      lon: l.coordinates.longitude,
      source: 'OpenAQ',
      at,
      [s.parameter.name]: r.value * (unit === 'mg/m3' ? 1000 : 1),
    })
  }
  return [...groups.values()]
}
export async function openaq(key: string, issues: string[]) {
  if (!key) throw Error('Missing OpenAQ configuration')
  const headers = { 'X-API-Key': key }
  const { lat, lon } = c.center
  const base = 'https://api.openaq.org/v3/locations'
  const url = new URL(base)
  url.search = new URLSearchParams({
    coordinates: lat + ',' + lon,
    radius: String(c.radiusKm * 1000),
    limit: '100',
  }).toString()
  const locations = parseLocations(await getJson(url, headers)).slice(0, c.maxLocations)
  const stations: Station[] = []
  const deadline = Date.now() + c.stationBudget
  let failures = 0
  for (let i = 0; i < locations.length; i += c.sourceConcurrency) {
    if (Date.now() > deadline) {
      issues.push('OpenAQ check ended early. Some locations are missing.')
      break
    }
    const batch = locations.slice(i, i + c.sourceConcurrency)
    const results = await Promise.allSettled(
      batch.map(async (l) =>
        parseLatest(l, await getJson(new URL(base + '/' + l.id + '/latest'), headers)),
      ),
    )
    for (const r of results) {
      if (r.status === 'fulfilled') stations.push(...r.value)
      else failures++
    }
    if (failures === batch.length && i === 0) break
    if (i + c.sourceConcurrency < locations.length)
      await new Promise((resolve) => setTimeout(resolve, c.baseDelay))
  }
  if (failures) issues.push(failures + ' OpenAQ location requests failed.')
  return stations
}
