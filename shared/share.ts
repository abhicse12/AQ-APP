import { z } from 'zod'
import { config } from './config'
import type { Option } from './engine'
import { slotSchema } from './grounds'
import { startIST, dateIST } from './time'

const limit = 16000
const score = z.number().int().min(0).max(500)
const timestamp = z.number().int().min(0).max(4102444800000)
const snapshot = z
  .object({
    name: z.string().trim().min(1).max(80),
    date: z.iso.date(),
    slot: slotSchema,
    low: score,
    high: score,
    confidence: z.enum(['High', 'Medium', 'Low']),
    mode: z.enum(['Captain', 'Replay', 'Simulation']),
    at: timestamp,
    tie: z.boolean(),
    model: z.number().int().min(0).max(100),
    reports: z
      .array(z.tuple([z.string().max(100), z.number().min(0).max(config.radiusKm), timestamp]))
      .max(80),
  })
  .refine(
    (s) =>
      s.low <= s.high &&
      dateIST(startIST(s.date)) === s.date &&
      s.reports.every(([, , at]) => at <= s.at),
  )
export type SharedPlan = z.infer<typeof snapshot>

// Only this projection leaves the page. Never serialize the owner, notes, coordinates or squad settings.
export function shareHash(x: Option, date: string, at: number, mode: SharedPlan['mode'], tie: boolean) {
  const data = snapshot.parse({
    name: x.ground.name,
    date,
    slot: x.slot,
    at,
    mode,
    tie,
    low: x.low,
    high: x.high,
    confidence: x.level,
    model: Math.round(100 * x.modelShare),
    reports: x.evidence
      .filter((s) => s.used)
      .map((s) => [s.name.slice(0, 100), Number(s.distance.toFixed(1)), Date.parse(s.at)]),
  })
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  const fragment =
    '#practice=' +
    btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join(''))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/, '')
  return fragment.length <= limit ? fragment : null
}
export function readShare(hash: string): SharedPlan | null {
  if (!hash.startsWith('#practice=') || hash.length > limit) return null
  try {
    const bytes = Uint8Array.from(atob(hash.slice(10).replaceAll('-', '+').replaceAll('_', '/')), (c) =>
      c.charCodeAt(0),
    )
    return snapshot.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)))
  } catch {
    return null
  }
}
