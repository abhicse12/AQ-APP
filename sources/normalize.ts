import { type Station, distance } from '../shared/engine'
import { config as c } from '../shared/config'
import { H } from '../shared/time'
import { valid } from '../shared/aqi'
const canonical = (name: string) =>
  name
    .toLowerCase()
    .split(',')[0]
    .replace(/[^a-z0-9]/g, '')
export function dedupe(stations: Station[]) {
  const result: Station[] = []
  for (const s of [...stations].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    if (!Number.isFinite(Date.parse(s.at)) || !(valid(s.pm25) || valid(s.pm10))) continue
    const other = result.find(
      (x) =>
        x.id === s.id ||
        distance(x, s) <= c.duplicateKm ||
        (!!canonical(x.name) && canonical(x.name) === canonical(s.name)),
    )
    if (!other) result.push({ ...s })
    else if (s.at === other.at) {
      if (!valid(other.pm25)) other.pm25 = s.pm25
      if (!valid(other.pm10)) other.pm10 = s.pm10
    }
  }
  return result
}
export function flat(history: Pick<Station, 'at' | 'pm25' | 'pm10'>[]) {
  const ordered = [...history].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  return (['pm25', 'pm10'] as const).some((p) => {
    if (!ordered.length || !valid(ordered[0][p])) return false
    let last = Date.parse(ordered[0].at)
    for (const r of ordered) {
      if (r[p] !== ordered[0][p] || last - Date.parse(r.at) > H) return false
      last = Date.parse(r.at)
      if (Date.parse(ordered[0].at) - last >= c.flatHours * H) return true
    }
    return false
  })
}
