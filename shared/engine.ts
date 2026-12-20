import { config as c } from './config'
import { type Point, type Ground, type Slot } from './grounds'
import { type Values, type Pollutant, valid, subIndex } from './aqi'
import { H, floorHour, ageText, startIST, iso } from './time'

export type Station = Point &
  Values & { id: string; name: string; source: string; at: string; suspect?: boolean }
export type Forecast = Values & { hour: string; point: string }
export type Data = { stations: Station[]; forecasts: Forecast[]; now: number; issues: string[] }
export type Evidence = Station & { distance: number; age: number; weight: number; used: boolean }
export type Level = 'High' | 'Medium' | 'Low'
export type Estimate = {
  value: number
  low: number
  high: number
  confidence: number
  level: Level
  reason: string
  modelShare: number
  pollutant: Pollutant
  evidence: Evidence[]
  hour: string
}
export type Option = Estimate & { ground: Ground; slot: Slot }
export const pointKey = (p: Point) => [p.lat, p.lon].map((x) => x.toFixed(c.pointDecimals)).join(',')
export function distance(a: Point, b: Point) {
  const r = Math.PI / 180
  const h =
    Math.sin(((a.lat - b.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((a.lon - b.lon) * r) / 2) ** 2
  return 2 * c.earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(h)))
}
export const weight = (km: number, h: number) => Math.exp(-km / c.distanceScale - h / c.timeScale)
export const confidence = (sum: number) => 1 - Math.exp(-c.confidenceScale * sum)
export const level = (v: number): Level => (v >= c.high ? 'High' : v >= c.medium ? 'Medium' : 'Low')
export const decay = (lead: number) => Math.exp(-lead / c.decayHours)
export const freshness = (age: number) =>
  age > c.offlineHours
    ? 'Offline'
    : age > c.staleHours
      ? 'Stale'
      : age > c.freshHours
        ? 'Aging'
        : 'Fresh'
export function bias(ratios: { ratio: number; weight: number }[], lead: number) {
  const half = ratios.reduce((t, x) => t + x.weight, 0) / 2
  let sum = 0
  for (const { ratio, weight } of [...ratios].sort((a, b) => a.ratio - b.ratio)) {
    sum += weight
    if (sum >= half) return 1 + (Math.max(c.biasMin, Math.min(c.biasMax, ratio)) - 1) * decay(lead)
  }
  return 1
}

export function stationEvidence(ground: Point, data: Pick<Data, 'stations' | 'now'>): Evidence[] {
  return data.stations
    .map((s) => {
      const d = distance(ground, s),
        age = (data.now - Date.parse(s.at)) / H
      const usable = age >= 0 && age <= c.maxAge && d <= c.radiusKm && !s.suspect
      return { ...s, distance: d, age, weight: usable ? weight(d, age) : 0, used: false }
    })
    .filter((s) => Number.isFinite(s.age) && s.age >= 0)
    .sort((a, b) => a.distance - b.distance)
}
export function estimator(ground: Ground, data: Data) {
  const current = floorHour(data.now)
  const models = new Map(data.forecasts.map((f) => [f.point + '#' + f.hour, f]))
  const model = (p: Point, ms: number) => models.get(pointKey(p) + '#' + iso(ms))
  const nearby = stationEvidence(ground, data)
  function estimate(p: Pollutant, ms: number): Estimate | null {
    const lead = (ms - current) / H
    if (lead < 0) return null
    const evidence = nearby.map((s) => ({
      ...s,
      weight: valid(s[p]) ? s.weight : 0,
      used:
        !!s.weight &&
        valid(s[p]) &&
        (!lead || (s.age <= c.biasAge && Number(model(s, floorHour(Date.parse(s.at)))?.[p]) > 0)),
    }))
    const candidates = evidence.filter((s) => s.used)
    const total = candidates.reduce((sum, s) => sum + s.weight, 0)
    const mean = total ? candidates.reduce((sum, s) => sum + s.weight * s[p]!, 0) / total : 0
    const std = total
      ? Math.sqrt(candidates.reduce((sum, s) => sum + s.weight * (s[p]! - mean) ** 2, 0) / total)
      : 0
    const ratios = candidates.flatMap((s) => {
      const m = model(s, floorHour(Date.parse(s.at)))?.[p]
      return s.age <= c.biasAge && valid(m) && m > 0 ? [{ ratio: s[p]! / m, weight: s.weight }] : []
    })
    const m = model(ground, ms)?.[p]
    if (!valid(m) && (!total || lead > 0)) return null
    const conf = confidence(total) * decay(lead)
    const modelShare = lead ? 1 : valid(m) ? 1 - conf : 0
    const concentration = mean * (1 - modelShare) + (m ?? 0) * bias(ratios, lead) * modelShare
    const value = subIndex(p, concentration)
    const disagreement = subIndex(p, concentration + std * decay(lead)) - value
    const spread = Math.ceil(
      c.minSpread + c.modelSpread * (1 - conf) + c.disagreementScale * disagreement,
    )
    const s = candidates.length
      ? candidates.reduce((a, b) => (a.weight >= b.weight ? a : b))
      : evidence[0]
    let reason = s
      ? s.name + ' is ' + s.distance.toFixed(1) + ' km away and last reported ' + ageText(s.age) + '. '
      : 'No nearby station reports are available. '
    if (s?.suspect) reason += 'Flat readings are excluded. '
    if (!valid(m)) reason += 'Station readings only. The model is unavailable.'
    else if (!candidates.length) reason += 'Only the regional forecast is usable.'
    else if (lead) reason += 'Forecast adjusted using recent station readings.'
    else if (modelShare > 0.5) reason += 'The estimate relies mostly on the regional forecast.'
    else reason += 'Nearby readings supply ' + Math.round(100 * (1 - modelShare)) + '% of the estimate.'
    return {
      hour: iso(ms),
      value,
      low: Math.max(0, value - spread),
      high: Math.min(500, value + spread),
      level: level(conf),
      confidence: conf,
      reason,
      modelShare,
      pollutant: p,
      evidence,
    }
  }
  return (ms: number): Estimate | null => {
    const a = estimate('pm25', ms),
      b = estimate('pm10', ms)
    if (!a || !b) return a ?? b
    const dominant = a.value >= b.value ? a : b
    const conf = Math.min(dominant.confidence, (a.high >= b.high ? a : b).confidence)
    return {
      ...dominant,
      confidence: conf,
      level: level(conf),
      low: Math.max(a.low, b.low),
      high: Math.max(a.high, b.high),
    }
  }
}

export function rank(options: Option[]) {
  const sorted = [...options].sort((a, b) => a.high - b.high)
  const tied = sorted.filter((x) => x.low <= sorted[0].high)
  const best = tied.sort((a, b) => b.confidence - a.confidence || a.high - b.high)[0]
  return { best, tooClose: tied.length > 1 }
}

export function plan(grounds: Ground[], data: Data, date: string, slots: Slot[]) {
  const now = floorHour(data.now)
  const rows = grounds.map((ground) => {
    const predict = estimator(ground, data)
    const hours = Array.from({ length: c.horizon }, (_, i) => predict(now + i * H))
    const windows = slots.map((slot): Option | null => {
      const start = startIST(date) + slot.start * H,
        end = startIST(date) + slot.end * H
      if (end <= data.now) return null
      const estimates: Estimate[] = []
      for (let t = Math.max(start, now); t < end; t += H) {
        const x = predict(t)
        if (!x) return null
        estimates.push(x)
      }
      if (!estimates.length) return null
      const worst = estimates.reduce((a, b) => (a.high >= b.high ? a : b))
      const conf = Math.min(...estimates.map((x) => x.confidence))
      return {
        ...worst,
        ground,
        slot,
        confidence: conf,
        level: level(conf),
        low: Math.max(...estimates.map((x) => x.low)),
        value: Math.max(...estimates.map((x) => x.value)),
      }
    })
    return { ground, hours, windows }
  })
  return {
    rows,
    ...rank(rows.flatMap((r) => r.windows.filter((w): w is Option => !!w))),
    now: data.now,
    issues: data.issues,
    stations: data.stations,
  }
}
export type Plan = ReturnType<typeof plan>
