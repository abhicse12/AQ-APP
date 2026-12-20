import { describe, it, expect, vi } from 'vitest'
import { aqi, subIndex, guidance } from '../shared/aqi'
import {
  bias,
  weight,
  confidence,
  distance,
  level,
  estimator,
  pointKey,
  plan,
  rank,
  freshness,
  type Station,
  type Option,
} from '../shared/engine'
import { demoGrounds, defaults } from '../shared/grounds'
import { H, iso, cpcbTime, floorHour } from '../shared/time'
import { replay, replayTime } from '../src/demo/replay'
import { dedupe, flat } from '../sources/normalize'
import { parseModels } from '../sources/openmeteo'
import { getJson } from '../sources/http'
import sample from '../fixtures/openmeteo.json'

describe('Hourly particulate sub-indices', () => {
  it.each([
    [0, 0, 0],
    [30, 50, 50],
    [31, 51, 51],
    [60, 100, 100],
    [61, 101, 101],
    [90, 250, 200],
    [91, 251, 201],
    [120, 350, 300],
    [121, 351, 301],
    [250, 430, 400],
    [251, 431, 401],
    [500, 600, 500],
    [800, 800, 500],
  ])('PM2.5 %d or PM10 %d yields %d', (p, q, v) => {
    expect(subIndex('pm25', p)).toBe(v)
    expect(subIndex('pm10', q)).toBe(v)
  })
  it('rounds input, interpolates and takes the largest valid value', () => {
    expect(aqi({ pm25: 15, pm10: 100 })).toBe(100)
    expect(aqi({ pm25: 15 })).toBe(25)
    expect(aqi({ pm25: -2, pm10: 0 })).toBe(0)
    expect(aqi({ pm10: NaN })).toBeNull()
  })
  it('shifts practice guidance for sensitive players', () => {
    for (const n of [51, 101, 201]) expect(guidance(n, true)).not.toBe(guidance(n, false))
    expect(guidance(301, false)).toMatch(/indoors/)
    expect(guidance(100, false)).toMatch(/Normal/)
  })
})
const g = demoGrounds[0],
  now = replayTime,
  t = floorHour(now)
const station: Station = { ...g, at: iso(now - H / 4), pm25: 100, source: 'test' }
const base = {
  now,
  issues: [],
  stations: [station],
  forecasts: [{ point: pointKey(g), hour: iso(t), pm25: 20 }],
}
describe('Evidence', () => {
  it('uses the great circle distance', () =>
    expect(distance({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111.195, 2))
  it.each([
    [0.5, 0.25, 'High'],
    [4, 1, 'Medium'],
    [14, 4, 'Low'],
  ] as const)('distance %s age %s is %s', (km, h, label) => {
    const estimate = estimator(g, {
      ...base,
      stations: [{ ...station, lat: g.lat + km / 111.195, at: iso(now - h * H) }],
    })(t)!
    expect(estimate.level).toBe(label)
    expect(estimate.confidence).toBeCloseTo(confidence(weight(km, h)))
    if (km === 14) {
      expect(estimate.modelShare).toBeGreaterThan(0.97)
      expect(estimate.value).toBeLessThan(40)
    }
  })
  it('bounds confidence, freshness and the weighted median bias', () => {
    expect(level(0.7)).toBe('High')
    expect(level(0.4)).toBe('Medium')
    expect([1, 2, 3, 4, 13].map(freshness)).toEqual(['Fresh', 'Aging', 'Aging', 'Stale', 'Offline'])
    expect(
      bias(
        [
          { ratio: 0, weight: 0.99 },
          { ratio: 1, weight: 0.1 },
        ],
        0,
      ),
    ).toBe(0.5)
    expect(bias([{ ratio: 5, weight: 1 }], 0)).toBe(2.5)
    expect(bias([{ ratio: 2, weight: 1 }], 6)).toBeCloseTo(1 + 1 / Math.E)
    expect(bias([], 4)).toBe(1)
  })
  it('rejects stale, future, suspect and missing observations and avoids forecasts without a model', () => {
    for (const x of [{ at: iso(now - 7 * H) }, { at: iso(now + 1) }, { suspect: true }, { pm25: -1 }]) {
      const e = estimator(g, { ...base, stations: [{ ...station, ...x }] })(t)!
      expect(e.modelShare).toBe(1)
      expect(e.level).toBe('Low')
    }
    const predict = estimator(g, {
      ...base,
      forecasts: [],
      stations: [{ ...station, pm25: undefined, pm10: 50 }],
    })
    expect(predict(t)?.value).toBe(50)
    expect(predict(t + H)).toBeNull()
    expect(estimator(g, { ...base, forecasts: [], stations: [] })(t)).toBeNull()
  })
  it('widens the range for disagreement', () => {
    const spread = (v: number) => {
      const x = estimator(g, { ...base, stations: [station, { ...station, id: 'b', pm25: v }] })(t)!
      return x.high - x.low
    }
    expect(spread(15)).toBeGreaterThan(spread(100))
  })
  it('prefers recent duplicates and detects flat readings only with continuous history', () => {
    const other = { ...station, id: 'b', source: 'other', at: iso(now) }
    expect(dedupe([station, other])).toEqual([other])
    const history = Array.from({ length: 7 }, (_, i) => ({ ...station, at: iso(now - i * H) }))
    expect(flat(history)).toBe(true)
    expect(flat(history.slice(0, 6))).toBe(false)
    expect(flat([history[0], history[6]])).toBe(false)
  })
})
describe('Decisions', () => {
  it('ranks by upper bounds and defers to confidence when intervals overlap', () => {
    const a = { low: 90, high: 120, confidence: 0.3 } as Option,
      b = { low: 120, high: 130, confidence: 0.9 } as Option
    expect(rank([a, b])).toEqual({ best: b, tooClose: true })
    expect(rank([a, { ...b, low: 121 }])).toEqual({ best: a, tooClose: false })
    expect(rank([]).best).toBeUndefined()
  })
  it('replays a stale station without changing the fixture', () => {
    const run = (id = '') => plan(demoGrounds, replay(demoGrounds, id), '2026-12-15', defaults.slots)
    expect(run().best.ground.id).toBe('sppu')
    expect(run('3409439').best.ground.id).not.toBe('sppu')
    expect(run().rows[0].hours).toHaveLength(24)
    expect(run().best.level).toBe('High')
  })
})
describe('Ingestion', () => {
  it('converts IST to UTC across midnight and rejects invalid dates', () => {
    expect(cpcbTime('15-12-2026 01:00:00')).toBe('2026-12-14T19:30:00.000Z')
    expect(() => cpcbTime('31-02-2025 15:45')).toThrow()
  })
  it('preserves requested coordinates even when forecast points share a grid cell', () => {
    const rows = parseModels(sample, demoGrounds)
    expect(rows).toHaveLength(168)
    expect(rows[0].point).toBe(pointKey(g))
    expect(rows[0].hour).toBe('2026-12-19T09:30:00.000Z')
  })
  it('retries timeouts and redacts private values', async () => {
    vi.useFakeTimers()
    try {
      const fetcher = vi.fn().mockRejectedValue(Error('private key'))
      const check = expect(
        getJson(new URL('https://example.org/?key=private'), {}, fetcher),
      ).rejects.toThrow('example.org timed out or returned invalid data')
      await vi.runAllTimersAsync()
      await check
      expect(fetcher).toHaveBeenCalledTimes(3)
    } finally {
      vi.useRealTimers()
    }
  })
})
