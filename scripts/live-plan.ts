// Read-only preview of the Lambda math. No DynamoDB reads or AWS writes.
import { demoGrounds, defaults, slotLabel } from '../shared/grounds'
import { dateIST, formatIST } from '../shared/time'
import { plan, pointKey } from '../shared/engine'
import { cpcb } from '../sources/cpcb'
import { openaq } from '../sources/openaq'
import { forecast } from '../sources/openmeteo'
import { dedupe } from '../sources/normalize'

const issues: string[] = []
const [a, b] = await Promise.allSettled([
  cpcb(process.env.DATA_GOV_IN_API_KEY ?? ''),
  openaq(process.env.OPENAQ_API_KEY ?? '', issues),
])
const stations = dedupe(
  [a, b].flatMap((r, i) => {
    const name = i ? 'OpenAQ' : 'CPCB'
    if (r.status === 'rejected') {
      issues.push(name + ' request failed')
      return []
    }
    if (!r.value.length) issues.push(name + ' returned no usable Pune records')
    return r.value
  }),
)
const points = [...new Map([...demoGrounds, ...stations].map((p) => [pointKey(p), p])).values()]
const forecasts = await forecast(points).catch(() => {
  issues.push('No forecast')
  return []
})
const now = Date.now()
const result = plan(demoGrounds, { now, issues, stations, forecasts }, dateIST(now), defaults.slots)
console.log('Pune live preview · ' + formatIST(now) + ' · ' + stations.length + ' stations')
issues.forEach((i) => console.warn(i))
console.table(
  stations.map((s) => ({
    name: s.name,
    source: s.source,
    pm25: s.pm25,
    pm10: s.pm10,
    reported: formatIST(Date.parse(s.at)),
  })),
)
console.table(
  result.rows.map((row) => ({
    Ground: row.ground.name,
    ...Object.fromEntries(
      row.windows.map((w, i) => [
        slotLabel(defaults.slots[i]),
        w ? w.low + '–' + w.high + ' · ' + w.level : 'Ended / incomplete',
      ]),
    ),
  })),
)
if (result.best) {
  const x = result.best
  console.log(
    result.tooClose ? 'Too close to call. Confidence pick' : 'Lowest upper estimate',
    x.ground.name,
    slotLabel(x.slot),
  )
  console.log(x.reason)
} else console.warn('No complete windows remaining today.')
console.log('AQI (hourly estimate) · No stored station history in this preview. Not medical advice.')
