import { describe, it, expect, vi, beforeEach } from 'vitest'
import { demoGrounds } from '../shared/grounds'
import { pointKey } from '../shared/engine'
import { H, iso } from '../shared/time'
import { handler } from '../amplify/functions/ingestion/handler'
import type { ScheduledEvent, Context } from 'aws-lambda'

const deps = vi.hoisted(() => ({
  cpcb: vi.fn(),
  openaq: vi.fn(),
  forecast: vi.fn(),
  put: vi.fn(),
  all: vi.fn(),
  history: vi.fn(),
}))
vi.mock('../sources/cpcb', () => ({ cpcb: deps.cpcb }))
vi.mock('../sources/openaq', () => ({ openaq: deps.openaq }))
vi.mock('../sources/openmeteo', () => ({ forecast: deps.forecast }))
vi.mock('../amplify/functions/store', () => ({ ...deps, cityKey: 'CITY#pune' }))
const now = Date.now()
const station = {
  id: 'abc',
  lat: 18.55,
  lon: 73.82,
  name: 'Local station',
  pm25: 25,
  source: 'test',
  at: iso(now - H),
}
const model = { hour: iso(now), point: pointKey(demoGrounds[0]), pm25: 30 }
async function run() {
  await handler({ time: iso(now) } as ScheduledEvent, {} as Context, () => {})
}

describe('scheduled ingestion', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    deps.history.mockResolvedValue([])
    deps.all.mockImplementation(async (key) => (key === 'ground' ? demoGrounds : []))
    deps.cpcb.mockResolvedValue([station])
    deps.openaq.mockRejectedValue(new Error('timeout'))
    deps.forecast.mockResolvedValue([model])
  })
  it('keeps working when one station provider fails and reuses primary keys on retry', async () => {
    await run()
    await run()
    const records = (name: string) => deps.put.mock.calls.filter(([n]) => n === name).map(([, r]) => r)
    expect(records('reading')[0]).toMatchObject({ pk: 'STATION#abc', sk: 'TS#' + station.at })
    expect(records('reading')[0].sk).toEqual(records('reading')[1].sk)
    expect(records('forecast')[0].sk).toEqual('HOUR#' + model.hour)
    expect(records('run')[0].status).toEqual({ CPCB: 'ok', OpenAQ: 'failed', OpenMeteo: 'ok' })
    expect(deps.forecast.mock.calls[0][0]).toHaveLength(4)
  })
  it('records empty or unavailable sources without inventing data', async () => {
    deps.cpcb.mockResolvedValue([])
    deps.forecast.mockRejectedValue(Error('timeout'))
    await run()
    expect(deps.put).toHaveBeenCalledTimes(1)
    expect(deps.put.mock.calls[0][1].issues).toHaveLength(3)
  })
})
