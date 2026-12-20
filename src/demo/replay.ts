import raw from '../../fixtures/pune-model.json'
import observations from '../../fixtures/pune-stations.json'
import { demoGrounds, type Ground } from '../../shared/grounds'
import { config as c } from '../../shared/config'
import { H, iso } from '../../shared/time'
import { type Data, distance, pointKey } from '../../shared/engine'

export const replayTime = Date.parse('2026-12-15T06:15:00+05:30')
const points = [...demoGrounds, ...observations]
export function replay(grounds: Ground[], staleId = ''): Data {
  const stations = observations.map((s) =>
    s.id === staleId ? { ...s, at: iso(replayTime - 4.25 * H) } : s,
  )
  const forecasts = [...grounds, ...stations].flatMap((p) => {
    const nearest = points.map((x, i) => ({ i, d: distance(p, x) })).sort((a, b) => a.d - b.d)[0]
    if (nearest.d > c.radiusKm) return []
    const h = raw[nearest.i].hourly
    return h.time.map((stamp, i) => ({
      point: pointKey(p),
      hour: iso(Date.parse(stamp + ':00+05:30')),
      pm25: h.pm2_5[i],
      pm10: h.pm10[i],
    }))
  })
  return { now: replayTime, stations, forecasts, issues: health(stations, replayTime) }
}
export function health(stations: Data['stations'], now: number) {
  return stations.some((s) => Date.parse(s.at) >= now - c.healthHours * H && Date.parse(s.at) <= now)
    ? []
    : ['No station reported within the last two hours.']
}
