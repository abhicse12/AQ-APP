import { z } from 'zod'
import { config } from '../shared/config'
import { pointKey, type Forecast } from '../shared/engine'
import { type Point } from '../shared/grounds'
import { iso } from '../shared/time'
import { getJson } from './http'

const sample = z.object({
  utc_offset_seconds: z.literal(config.offsetMinutes * 60),
  hourly_units: z.object({ pm2_5: z.literal('μg/m³'), pm10: z.literal('μg/m³') }),
  hourly: z.object({
    time: z.array(z.string()),
    pm2_5: z.array(z.number().nullable()),
    pm10: z.array(z.number().nullable()),
  }),
})
export function parseModels(raw: unknown, points: Point[]): Forecast[] {
  const rows = sample.array().parse(Array.isArray(raw) ? raw : [raw])
  if (rows.length !== points.length) throw Error('Incomplete model response')
  return rows.flatMap(({ hourly: h }, i) =>
    h.time
      .map((stamp, k) => ({
        point: pointKey(points[i]),
        hour: iso(Date.parse(stamp + ':00+05:30')),
        pm25: h.pm2_5[k] ?? undefined,
        pm10: h.pm10[k] ?? undefined,
      }))
      .filter((f) => f.pm25 !== undefined || f.pm10 !== undefined),
  )
}
export async function forecast(points: Point[]) {
  if (!points.length) return []
  const url = new URL('https://air-quality-api.open-meteo.com/v1/air-quality')
  url.search = new URLSearchParams({
    latitude: points.map((p) => p.lat).join(','),
    longitude: points.map((p) => p.lon).join(','),
    hourly: 'pm2_5,pm10',
    timezone: config.zone,
    past_hours: String(config.maxAge + 2),
    forecast_hours: String(config.horizon * 2),
  }).toString()
  return parseModels(await getJson(url), points)
}
