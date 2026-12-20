import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  ChevronRight,
  Clock3,
  Info,
  MapPin,
  RadioTower,
  AlertTriangle,
  CircleCheck,
  CalendarClock,
} from 'lucide-react'
import { config as c } from '../../shared/config'
import { guidance, band, category } from '../../shared/aqi'
import {
  type Plan,
  type Option,
  type Level,
  distance,
  freshness,
  stationEvidence,
  plan,
} from '../../shared/engine'
import { slotLabel, type Slot } from '../../shared/grounds'
import { ageText, dateIST, formatIST, H, startIST } from '../../shared/time'
import { replay, replayTime } from '../demo/replay'
import { type Snapshot } from '../services/storage'
import { Modal } from './Modal'
import { Share } from './Share'
import { GroundMap } from './GroundMap'

const Chart = lazy(() => import('./HourlyChart'))
const explanation =
  'AQI (hourly estimate) uses recent PM2.5 and PM10 concentrations with India’s particulate breakpoints. Official National AQI uses 24-hour particulate averages and additional pollutants. The shaded ranges are heuristic, not statistical confidence intervals.'
const pct = (n: number) => Math.round(n * 100) + '%'
const range = (x: Option) => x.low + '–' + x.high
function Confidence({ level, short = false }: { level: Level; short?: boolean }) {
  return (
    <span className={'confidence ' + level}>
      <i aria-hidden>
        <b />
        <b />
        <b />
      </i>
      {level}
      {!short && ' confidence'}
    </span>
  )
}
function InfoButton() {
  const [show, set] = useState(false)
  return (
    <>
      <button
        className="info"
        title={explanation}
        aria-label="About hourly AQI"
        onClick={() => set(true)}
      >
        <Info />
      </button>
      {show && (
        <Modal title="AQI (hourly estimate)" close={() => set(false)}>
          <p>{explanation}</p>
          <p>
            Recommendations use the upper end of the range. When ranges overlap, the app favours the
            estimate with stronger evidence.
          </p>
        </Modal>
      )}
    </>
  )
}
function Details({ x, close, now }: { x: Option; close: () => void; now: number }) {
  return (
    <Modal title={x.ground.name} close={close}>
      <p>
        {slotLabel(x.slot)} IST · {range(x)} AQI · {category(x.high)}
      </p>
      <Confidence level={x.level} />
      <p>{x.reason}</p>
      <p>
        Highest upper bound at {formatIST(Date.parse(x.hour))}. The regional model supplies{' '}
        {pct(x.modelShare)} of the {x.pollutant === 'pm25' ? 'PM2.5' : 'PM10'} estimate for that hour.
        Confidence uses the weakest hour in the window.
      </p>
      <div>
        {x.evidence.map((s) => (
          <div className="observation" key={s.id}>
            <strong>{s.name}</strong>
            <p>
              {s.distance.toFixed(1)} km · {ageText((now - Date.parse(s.at)) / H)} ·{' '}
              {formatIST(Date.parse(s.at))}
            </p>
            <p>
              {s.used
                ? (x.modelShare === 1 ? 'Bias weight ' : 'Station weight ') + s.weight.toFixed(3)
                : 'Excluded'}
              {s.suspect ? ' · Suspect readings' : ''} · {s.source}
            </p>
          </div>
        ))}
      </div>
      <p className="hint">{explanation}</p>
    </Modal>
  )
}
export type RequestPlan = (ids: string[], date: string, slots: Slot[]) => Promise<Plan>
type Props = Snapshot & {
  demo: boolean
  request?: RequestPlan
  manage: () => void
  settings: () => void
}
export function Planner({ grounds, preferences: p, demo, request, manage, settings }: Props) {
  const [clock, tick] = useState(() => Date.now())
  const now = demo ? replayTime : clock
  const [next, setNext] = useState(false)
  const date = dateIST(now + (next ? 24 * H : 0))
  const [stale, simulate] = useState('')
  const [chosen, choose] = useState('')
  const [detail, show] = useState<Option>()
  const [stationId, inspect] = useState('')
  const [live, update] = useState<Plan>()
  const [error, fail] = useState('')
  const data = useMemo(() => (demo ? replay(grounds, stale) : null), [demo, grounds, stale])
  const slots = p.slots
  const result = useMemo(
    () => (data ? plan(grounds, data, date, slots) : live),
    [grounds, data, date, slots, live],
  )
  useEffect(() => {
    if (demo || !request || !grounds.length) return
    let active = true
    const timer = setInterval(() => tick(Date.now()), 60000)
    fail('')
    request(
      grounds.map((g) => g.id),
      date,
      slots,
    )
      .then((x) => {
        if (active) update(x)
      })
      .catch((e) => {
        if (active) {
          update(undefined)
          fail(e.message)
        }
      })
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [demo, grounds, request, date, slots, clock])
  const links = useMemo(
    () => result?.rows.map((r) => r.hours[0]?.evidence ?? stationEvidence(r.ground, result)),
    [result],
  )
  const day = p.days.includes(new Date(date + 'T00:00:00Z').getUTCDay())
  const x = day ? result?.best : undefined
  const selected = result?.rows.find((r) => r.ground.id === (chosen || x?.ground.id)) ?? result?.rows[0]
  const ground = selected?.ground
  const station = result?.stations.find((s) => s.id === stationId)
  const reports =
    ground && result
      ? result.stations
          .map((s) => ({
            ...s,
            distance: distance(ground, s),
            age: (result.now - Date.parse(s.at)) / H,
          }))
          .sort((a, b) => a.distance - b.distance)
      : []
  const picker = (
    <select
      aria-label="Inspect ground"
      value={ground?.id ?? ''}
      onChange={(e) => choose(e.target.value)}
    >
      {grounds.map((g) => (
        <option key={g.id} value={g.id}>
          {g.name}
        </option>
      ))}
    </select>
  )
  if (!grounds.length)
    return (
      <section className="hero grounds-hero">
        <h1>Plan your practice</h1>
        <p className="place-line">Save a ground to compare time windows.</p>
        <button className="primary" onClick={manage}>
          Add a ground
        </button>
      </section>
    )
  return (
    <>
      <div className="planner-head">
        <div>
          <h1>Practice planner</h1>
          <p>
            <MapPin />
            {c.city}, Maharashtra <span>·</span> {demo ? 'Replay' : 'Updated'}{' '}
            {formatIST(result?.now ?? now)}
          </p>
        </div>
        <div className="head-actions">
          {demo && (
            <label className="picker">
              <RadioTower />
              <select
                aria-label="Simulate stale station"
                value={stale}
                onChange={(e) => {
                  simulate(e.target.value)
                  choose('')
                }}
              >
                <option value="">Simulate stale station</option>
                {data?.stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · 4 h 15 min
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="picker">
            <CalendarDays />
            <select
              aria-label="Practice date"
              value={Number(next)}
              onChange={(e) => {
                update(undefined)
                setNext(!!Number(e.target.value))
              }}
            >
              <option value={0}>Today</option>
              <option value={1}>Tomorrow</option>
            </select>
          </label>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {!result && !error && <p role="status">Checking station reports…</p>}
      {result?.issues.map((issue) => (
        <p className="warning" key={issue}>
          <AlertTriangle />
          {issue}
        </p>
      ))}
      {stale && (
        <p className="warning">
          <CalendarClock />
          Simulating an older report for {data?.stations.find((s) => s.id === stale)?.name}.
          <button className="link" onClick={() => simulate('')}>
            Reset
          </button>
        </p>
      )}
      {x ? (
        <section className="hero recommendation">
          <h2>{x.ground.name}</h2>
          <div className="row decision">
            <span>
              <CircleCheck />{' '}
              {result?.tooClose
                ? 'Too close to call · Confidence breaks the tie'
                : 'Recommended practice'}
            </span>
          </div>
          <div className="rec-metrics">
            <span>
              <Clock3 />
              {slotLabel(x.slot)}
            </span>
            <span className={'pill band' + band(x.high)}>
              AQI {range(x)} · {category(x.high)} <small>(hourly estimate)</small>
            </span>
            <Confidence level={x.level} />
          </div>
          <p>{x.reason}</p>
          <div className="rec-actions">
            <button className="link" onClick={() => show(x)}>
              View estimate <ChevronRight />
            </button>
            <Share
              option={x}
              date={date}
              now={result!.now}
              mode={demo ? (stale ? 'Simulation' : 'Replay') : 'Captain'}
              tie={result!.tooClose}
            />
          </div>
        </section>
      ) : result ? (
        <section className="panel empty-plan">
          <h2>{!day ? 'No practice scheduled' : 'No complete window available'}</h2>
          <p>
            {!day
              ? 'This day is outside your practice schedule.'
              : slots.every((s) => startIST(date) + s.end * H <= now)
                ? 'All sessions have ended. Try tomorrow.'
                : 'There are missing hourly estimates. Check station coverage and forecasts below.'}
          </p>
          <button className="link" onClick={settings}>
            Edit practice settings
          </button>
        </section>
      ) : null}
      {x && (
        <div className="advice">
          <span>
            <strong>
              {p.intensity} practice{p.sensitive ? ' · Sensitive squad' : ''}
            </strong>{' '}
            — {guidance(x.high, p.sensitive)}.
          </span>
          <span>Not medical advice.</span>
        </div>
      )}
      {result && ground && selected && (
        <>
          <div className="compare-layout">
            <section className="panel comparison">
              <div className="row">
                <h2>Compare grounds</h2>
                <span className="hint inline-flex items-center">
                  AQI (hourly estimate) <InfoButton />
                </span>
              </div>
              {slots.length > 3 && (
                <p className="hint">Scroll sideways to compare all {slots.length} windows.</p>
              )}
              <div className="scroller">
                <table className="grid-table">
                  <thead>
                    <tr>
                      <th>Ground</th>
                      {slots.map((s) => (
                        <th key={slotLabel(s)}>
                          <span className="full-time">{slotLabel(s)}</span>
                          <span className="short-time">
                            {slotLabel(s).replaceAll(':00', '').replace(' – ', '–')}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.rows.map(({ ground: g, windows }, i) => (
                      <tr key={g.id}>
                        <th scope="row">
                          <button onClick={() => choose(g.id)} aria-pressed={ground.id === g.id}>
                            <span className="index">{i + 1}</span>
                            {g.name}
                          </button>
                        </th>
                        {windows.map((w, j) => (
                          <td key={j}>
                            {w ? (
                              <button
                                className={
                                  'reading band' +
                                  band(w.high) +
                                  ' ' +
                                  w.level +
                                  (w.ground.id === x?.ground.id && w.slot.start === x.slot.start
                                    ? ' pick'
                                    : '')
                                }
                                onClick={() => show(w)}
                                aria-label={
                                  g.name +
                                  ', ' +
                                  slotLabel(w.slot) +
                                  ', AQI ' +
                                  range(w) +
                                  ', ' +
                                  w.level +
                                  ' confidence'
                                }
                              >
                                <strong>{range(w)}</strong>
                                <Confidence level={w.level} short />
                              </button>
                            ) : startIST(date) + slots[j].end * H <= now ? (
                              'Ended'
                            ) : (
                              'No data'
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="legend">
                {c.bands.map((b, i) => (
                  <span key={b}>
                    <i className={'band' + i} />
                    {b}
                  </span>
                ))}
              </div>
              <p className="hint">
                Hatching indicates low confidence. Select a range to see the station reports.
              </p>
            </section>
            <section className="panel map-panel coverage">
              <div className="row">
                <h2>Station coverage</h2>
                <button className="link" onClick={manage}>
                  Edit grounds
                  <ChevronRight />
                </button>
              </div>
              <GroundMap grounds={grounds} active={ground.id} choose={choose} links={links} />
              <div className="legend">
                <span>
                  <i className="green" />
                  Ground
                </span>
                <span>
                  <i className="blue" />
                  Station
                </span>
                <span>
                  <i className="grey" />
                  Stale or offline
                </span>
              </div>
              {reports[0] && (
                <button className="nearest" onClick={() => inspect(reports[0].id)}>
                  <span>
                    <strong>{reports[0].name}</strong> · {reports[0].distance.toFixed(1)} km from{' '}
                    {ground.name}
                    <br />
                    Last reported {ageText(reports[0].age)}
                  </span>
                  <ChevronRight />
                </button>
              )}
            </section>
          </div>
          <section className="panel analysis">
            <div className="row">
              <h2>Next 24 hours</h2>
              {picker}
            </div>
            <p className="hint">
              Hourly AQI from {formatIST(result.now)} · Shading shows the uncertainty range.
            </p>
            <Suspense fallback={<p>Loading chart…</p>}>
              <Chart hours={selected.hours} now={result.now} />
            </Suspense>
          </section>
          <section className="panel analysis" id="stations">
            <div className="row">
              <h2>Monitoring stations</h2>
              {picker}
            </div>
            <p className="hint">Concentrations in µg/m³ · Distance from {ground.name}</p>
            <div className="scroller">
              <table className="stations">
                <thead>
                  <tr>
                    {[
                      'Station',
                      'Source',
                      'Distance',
                      'PM2.5',
                      'PM10',
                      'Last reported',
                      'Freshness',
                    ].map((a) => (
                      <th key={a}>{a}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {reports.map((s) => {
                    const at = Date.parse(s.at),
                      age = (result.now - at) / H
                    return (
                      <tr key={s.id}>
                        <th scope="row">{s.name}</th>
                        <td>{s.source}</td>
                        <td>{s.distance.toFixed(1)} km</td>
                        <td data-label="PM2.5">{s.pm25 ?? '—'}</td>
                        <td data-label="PM10">{s.pm10 ?? '—'}</td>
                        <td>
                          {ageText(age)}
                          <p className="hint">{formatIST(at)}</p>
                        </td>
                        <td>
                          <span className={'pill ' + freshness(age)}>{freshness(age)}</span>
                          {s.suspect && ' Suspect'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {!result.stations.length && <p>No station readings available.</p>}
          </section>
        </>
      )}
      {station && result && ground && (
        <Modal title={station.name} close={() => inspect('')}>
          <p>
            {station.source} · {distance(ground, station).toFixed(1)} km from {ground.name}
          </p>
          <p>
            Last reported {ageText((result.now - Date.parse(station.at)) / H)} ·{' '}
            {formatIST(Date.parse(station.at))}
          </p>
          <p>
            PM2.5 {station.pm25 ?? '—'} µg/m³ · PM10 {station.pm10 ?? '—'} µg/m³
          </p>
        </Modal>
      )}
      {detail && <Details x={detail} close={() => show(undefined)} now={result?.now ?? now} />}
    </>
  )
}
