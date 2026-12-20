import { config as c } from './config'
export type Pollutant = 'pm25' | 'pm10'
export type Values = Partial<Record<Pollutant, number>>
export const valid = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0
export function subIndex(p: Pollutant, x: number) {
  if (!valid(x)) throw Error('Invalid concentration')
  const v = Math.round(x)
  const i = c[p].findIndex((limit) => v <= limit)
  if (i < 0) return 500
  const left = i ? c[p][i - 1] + 1 : 0,
    low = i ? c.aqi[i - 1] + 1 : 0
  return Math.round(low + ((v - left) * (c.aqi[i] - low)) / (c[p][i] - left))
}
export function aqi(v: Values) {
  const scores = (['pm25', 'pm10'] as const).flatMap((p) => (valid(v[p]) ? [subIndex(p, v[p])] : []))
  return scores.length ? Math.max(...scores) : null
}
export const band = (x: number) => c.aqi.findIndex((n) => x <= n)
export const category = (x: number) => c.bands[band(x)]
export function guidance(upper: number, sensitive: boolean) {
  const i = (sensitive ? c.sensitiveLimits : c.limits).findIndex((v) => upper <= v)
  return c.guidance[i < 0 ? 3 : i]
}
