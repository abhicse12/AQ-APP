import { it, expect } from 'vitest'
import sample from '../fixtures/cpcb.json'
import official from '../fixtures/openaq-docs.json'
import pune from '../fixtures/openaq-pune.json'
import { parseCpcb } from '../sources/cpcb'
import { parseLatest, parseLocations } from '../sources/openaq'
import { owns } from '../amplify/functions/store'
it('parses the live CPCB sample including missing concentrations', () => {
  expect(parseCpcb(sample, 'Guntur')[0]).toMatchObject({
    pm25: 90,
    pm10: 86,
    at: '2026-12-19T17:30:00.000Z',
  })
  expect(parseCpcb(sample, 'Kadapa')).toEqual([])
  expect(parseCpcb(sample, 'Pune')).toEqual([])
})
it('matches v3 sensors by ID using published OpenAQ examples', () => {
  const [l] = parseLocations(official.locations)
  const stations = parseLatest(l, official.latest)
  expect(stations[0]).toMatchObject({ name: 'Del Norte', pm10: 29 })
  expect(stations[0].pm25).toBeGreaterThanOrEqual(0)
  expect(parseLatest(l, { results: [] })).toEqual([])
})
it('normalizes the authenticated Pune v3 response without losing its UTC timestamp', () => {
  const [location] = parseLocations(pune.locations)
  expect(parseLatest(location, pune.latest)).toMatchObject([
    {
      id: 'openaq-3409439',
      at: '2026-12-19T17:15:00.000Z',
      pm25: 58.71,
      pm10: 193,
    },
  ])
})
it('rejects access by another captain', () => {
  expect(owns('123::alex', '123', 'alex')).toBe(true)
  expect(owns('123::alex', '12', 'alex')).toBe(false)
  expect(owns('123::alex', '123', 'sam')).toBe(false)
})
