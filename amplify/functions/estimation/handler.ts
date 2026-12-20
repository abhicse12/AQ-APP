import { z } from 'zod'
import type { AppSyncResolverHandler, AppSyncIdentityCognito } from 'aws-lambda'
import { slotSchema } from '../../../shared/grounds'
import { plan, pointKey, type Station } from '../../../shared/engine'
import { config as c } from '../../../shared/config'
import { H, dateIST } from '../../../shared/time'
import { dedupe } from '../../../sources/normalize'
import { all, lastRun, privateGround, models } from '../store'

type Input = { groundIds: string[]; date: string; slots: string }
export const handler: AppSyncResolverHandler<Input, unknown> = async (event) => {
  const { sub, username } = event.identity as AppSyncIdentityCognito
  if (!sub) throw Error('Captain sign-in required')
  const now = Date.now(),
    { groundIds, date, slots } = event.arguments
  if (![dateIST(now), dateIST(now + 24 * H)].includes(date))
    throw Error('Choose today or tomorrow in IST.')
  const ids = z.array(z.string().min(1)).min(1).max(c.maxGrounds).parse(groundIds)
  const windows = slotSchema.array().min(1).max(c.maxSlots).parse(JSON.parse(slots))
  const grounds = await Promise.all(ids.map((id) => privateGround(id, sub, username)))
  const [records, [last]] = await Promise.all([all<Station>('station'), lastRun()])
  const stations = dedupe(records.filter((s) => Date.parse(s.at) <= now))
  const issues = [...(last?.issues ?? [])]
  if (!last || Date.parse(last.at) < now - c.healthHours * H)
    issues.push('No recent ingestion run. Data may be incomplete.')
  if (!stations.some((s) => Date.parse(s.at) >= now - c.healthHours * H))
    issues.push('No station has reported in the last two hours.')
  const points = [...new Map([...grounds, ...stations].map((p) => [pointKey(p), p])).values()]
  const forecasts = (await Promise.all(points.map((p) => models(p, now)))).flat()
  const result = plan(grounds, { now, stations, forecasts, issues }, date, windows)
  // Keep the AppSync response compact. Window details and the current map retain evidence.
  for (const row of result.rows) {
    row.hours = row.hours.map((x, i) => (i && x ? { ...x, evidence: [] } : x))
  }
  console.info(
    JSON.stringify({
      event: 'recommendation',
      grounds: ids.length,
      stations: stations.length,
      issues: issues.length,
    }),
  )
  return result
}
