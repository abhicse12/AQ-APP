import { z } from 'zod'
import { config } from './config'

export const groundInput = z.object({
  name: z.string().trim().min(1, 'Enter a ground name.').max(80),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  notes: z.string().trim().max(400).default(''),
})
export const groundSchema = groundInput.extend({ id: z.string() })
export type Ground = z.infer<typeof groundSchema>
export type Point = Pick<Ground, 'lat' | 'lon'>
export const slotSchema = z
  .object({
    start: z.number().int().min(0).max(23),
    end: z.number().int().min(1).max(24),
  })
  .refine((s) => s.start < s.end, 'Each session must end after it starts.')
export type Slot = z.infer<typeof slotSchema>
export const preferencesSchema = z.object({
  days: z.array(z.number().int().min(0).max(6)).min(1, 'Select a practice day.'),
  slots: z
    .array(slotSchema)
    .min(1)
    .max(config.maxSlots)
    .refine(
      (s) => new Set(s.map((x) => JSON.stringify(x))).size === s.length,
      'Remove duplicate windows.',
    ),
  intensity: z.enum(['Light', 'Moderate', 'Intense']),
  sensitive: z.boolean(),
})
export type Preferences = z.infer<typeof preferencesSchema>
export const defaults: Preferences = {
  days: [0, 1, 2, 3, 4, 5, 6],
  slots: [
    { start: 6, end: 8 },
    { start: 16, end: 18 },
    { start: 18, end: 19 },
  ],
  intensity: 'Moderate',
  sensitive: false,
}
export const demoGrounds: Ground[] = [
  {
    id: 'sppu',
    name: 'SPPU Main Ground',
    lat: 18.5481,
    lon: 73.8241,
    notes: 'Savitribai Phule Pune University',
  },
  { id: 'pune', name: 'SP College Ground', lat: 18.5064, lon: 73.8502, notes: 'Sadashiv Peth' },
  { id: 'pirangut', name: 'Pirangut Ground', lat: 18.5145, lon: 73.69, notes: 'Pirangut' },
]
export const hour = (h: number) => (h % 12 || 12) + ':00 ' + (h % 24 < 12 ? 'am' : 'pm')
export const slotLabel = (s: Slot) => {
  const start = hour(s.start),
    end = hour(s.end)
  return (start.slice(-2) === end.slice(-2) ? start.slice(0, -3) : start) + ' – ' + end
}
