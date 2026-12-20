import { config as c } from './config'
export const iso = (ms: number) => new Date(ms).toISOString()
export const H = c.hourMs
const offset = c.offsetMinutes * 60000
export const floorHour = (ms: number) => Math.floor((ms + offset) / H) * H - offset
export const dateIST = (ms: number) => iso(ms + offset).slice(0, 10)
export const startIST = (date: string) => Date.parse(date + 'T00:00:00+05:30')
export const formatIST = (ms: number, dateOnly = false) =>
  new Date(ms).toLocaleString('en-IN', {
    timeZone: c.zone,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(!dateOnly && { hour: 'numeric', minute: '2-digit', hour12: true }),
  }) + (dateOnly ? '' : ' IST')
export function ageText(age: number) {
  const mins = Math.max(0, Math.floor(age * 60)),
    h = Math.floor(mins / 60)
  return (h ? h + ' h ' : '') + (!h || mins % 60 ? (mins % 60) + ' min ' : '') + 'ago'
}
export function cpcbTime(value: string) {
  const match = value.trim().match(/^(\d{2})[-/](\d{2})[-/](\d{4})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/)
  if (!match) throw Error('Invalid IST timestamp')
  const [, day, month, year, hour, min, sec = '00'] = match
  const stamp = year + '-' + month + '-' + day + 'T' + hour + ':' + min + ':' + sec
  const ms = Date.parse(stamp + '+05:30')
  if (!Number.isFinite(ms) || iso(ms + offset).slice(0, 19) !== stamp)
    throw Error('Invalid IST timestamp')
  return iso(ms)
}
