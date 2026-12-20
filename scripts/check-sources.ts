import { writeFile, mkdir } from 'node:fs/promises'
import { config } from '../shared/config'
import { demoGrounds } from '../shared/grounds'
import { getJson } from '../sources/http'
import { forecast } from '../sources/openmeteo'
import { parseCpcb } from '../sources/cpcb'
import { parseLocations, parseLatest } from '../sources/openaq'

await mkdir('.tmp', { recursive: true })
const jobs = {
  OpenMeteo: async () => {
    const values = await forecast(demoGrounds)
    if (!values.length) throw Error('No hourly forecasts')
    return values.length + ' hours across grounds'
  },
  CPCB: async () => {
    const key = process.env.DATA_GOV_IN_API_KEY
    if (!key) throw Error('Set DATA_GOV_IN_API_KEY in .env')
    const url = new URL('https://api.data.gov.in/resource/' + config.cpcbResource)
    url.search = new URLSearchParams({
      'api-key': key,
      format: 'json',
      'filters[city]': config.city,
      limit: '100',
    }).toString()
    const data = await getJson(url)
    await writeFile('.tmp/cpcb.json', JSON.stringify(data, null, 2).replaceAll(key, 'REDACTED'))
    const rows = parseCpcb(data)
    if (rows.length) return rows.length + ' station reports verified'
    // A valid key can return zero rows during provider outages. Check the same resource
    // without a city filter solely to validate access and the returned measurement contract.
    url.searchParams.delete('filters[city]')
    const sample = (await getJson(url)) as { records?: { city?: string }[] }
    const cities = new Set(sample.records?.map((r) => r.city).filter(Boolean))
    if (![...cities].some((city) => city && parseCpcb(sample, city).length > 0))
      throw Error('No valid particulate response available to verify access')
    return 'Key and particulate data verified. No Pune readings available. Other cities excluded.'
  },
  OpenAQ: async () => {
    const key = process.env.OPENAQ_API_KEY
    if (!key) throw Error('Set OPENAQ_API_KEY in .env')
    const { lat, lon } = config.center
    const headers = { 'X-API-Key': key }
    const locations = await getJson(
      new URL(
        'https://api.openaq.org/v3/locations?coordinates=' +
          lat +
          ',' +
          lon +
          '&radius=' +
          config.radiusKm * 1000,
      ),
      headers,
    )
    const list = parseLocations(locations)
    if (!list.length) throw Error('No particulate sensors found in this area')
    const station = list.find((l) => l.id === 3409439) ?? list[0]
    const latest = await getJson(
      new URL('https://api.openaq.org/v3/locations/' + station.id + '/latest'),
      headers,
    )
    await writeFile(
      '.tmp/openaq.json',
      JSON.stringify({ locations, latest }, null, 2).replaceAll(key, 'REDACTED'),
    )
    const reports = parseLatest(station, latest)
    if (!reports.length)
      throw Error('No parseable particulate readings. Check the private sample in .tmp.')
    return list.length + ' locations, latest readings verified for ' + station.name
  },
}
await Promise.all(
  Object.entries(jobs).map(async ([source, check]) => {
    try {
      console.log(source, await check())
    } catch (e) {
      console.error(source, (e as Error).message)
      process.exitCode = 1
    }
  }),
)
