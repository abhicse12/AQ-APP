import type { ScheduledHandler } from 'aws-lambda'
import { config as c } from '../../../shared/config'
import { type Point } from '../../../shared/grounds'
import { H, iso } from '../../../shared/time'
import { pointKey, type Station } from '../../../shared/engine'
import { cpcb } from '../../../sources/cpcb'
import { openaq } from '../../../sources/openaq'
import { forecast } from '../../../sources/openmeteo'
import { dedupe, flat } from '../../../sources/normalize'
import { all, history, put, cityKey } from '../store'

const expires = (ms: number, days: number) => Math.floor((ms + days * 24 * H) / 1000)
async function pool<T>(values: T[], action: (value: T) => Promise<void>) {
  for (let i = 0; i < values.length; i += c.batchWrites)
    await Promise.all(values.slice(i, i + c.batchWrites).map(action))
}

export const handler: ScheduledHandler = async (event) => {
  const now = Date.now(),
    fetchedAt = iso(now)
  const issues: string[] = []
  const counts: Record<string, number> = { CPCB: 0, OpenAQ: 0, OpenMeteo: 0 }
  const status: Record<string, string> = {}
  async function collect(name: string, read: () => Promise<Station[]>) {
    try {
      const data = (await read()).filter(
        (s) => Date.parse(s.at) <= now && Date.parse(s.at) >= now - c.retentionDays.reading * 24 * H,
      )
      counts[name] = data.length
      status[name] = data.length ? 'ok' : 'empty'
      if (!data.length) issues.push(name + ' returned no usable station readings.')
      return data
    } catch {
      status[name] = 'failed'
      issues.push(name + ' did not respond with valid readings.')
      return []
    }
  }
  try {
    const [first, second, grounds, existing] = await Promise.all([
      collect('CPCB', () => cpcb(process.env.DATA_GOV_IN_API_KEY ?? '')),
      collect('OpenAQ', () => openaq(process.env.OPENAQ_API_KEY ?? '', issues)),
      all<Point>('ground'),
      all<Station>('station'),
    ])
    const stations = dedupe([...first, ...second])
    await pool(stations, async (s) => {
      await put('reading', {
        ...s,
        pk: 'STATION#' + s.id,
        sk: 'TS#' + s.at,
        fetchedAt,
        expiresAt: expires(Date.parse(s.at), c.retentionDays.reading),
      })
      const suspect = flat([s, ...(await history(s))])
      await put('station', { ...s, stationId: s.id, lastReportedAt: s.at, suspect }, 'lastReportedAt')
    })
    const points = [
      ...new Map(
        [...grounds, ...dedupe([...stations, ...existing])].map((p) => [pointKey(p), p]),
      ).values(),
    ]
    status.OpenMeteo = 'ok'
    for (let i = 0; i < points.length; i += c.modelBatch) {
      try {
        const batch = await forecast(points.slice(i, i + c.modelBatch))
        await pool(batch, async (f) => {
          await put(
            'forecast',
            {
              ...f,
              pk: 'POINT#' + f.point,
              sk: 'HOUR#' + f.hour,
              fetchedAt,
              expiresAt: expires(now, c.retentionDays.forecast),
            },
            'fetchedAt',
          )
        })
        counts.OpenMeteo += batch.length
      } catch {
        status.OpenMeteo = 'failed'
      }
    }
    if (!counts.OpenMeteo || status.OpenMeteo === 'failed') {
      status.OpenMeteo = counts.OpenMeteo ? 'partial' : 'failed'
      issues.push('Some regional forecasts could not be refreshed.')
    }
  } catch (e) {
    issues.push('The ingestion pipeline failed. Check the last report time.')
    throw e
  } finally {
    const record = {
      pk: cityKey,
      sk: 'RUN#' + event.time,
      at: fetchedAt,
      status,
      counts,
      issues,
      expiresAt: expires(now, c.retentionDays.run),
    }
    console.info(JSON.stringify({ event: 'ingestion', ...record }))
    await put('run', record, 'at')
  }
}
