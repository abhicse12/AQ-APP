import { useEffect, useState } from 'react'
import { CalendarDays, Clock3, Copy, Link2, Share2 } from 'lucide-react'
import { readShare, shareHash, type SharedPlan } from '../../shared/share'
import type { Option } from '../../shared/engine'
import { band, category } from '../../shared/aqi'
import { slotLabel } from '../../shared/grounds'
import { ageText, formatIST, H, startIST } from '../../shared/time'
import { Modal } from './Modal'

type Props = { option: Option; date: string; now: number; mode: SharedPlan['mode']; tie: boolean }
export function Share({ option, date, now, mode, tie }: Props) {
  const [link, set] = useState<string>()
  const [message, say] = useState('')
  async function copy() {
    try {
      await navigator.clipboard.writeText(link!)
      say('Link copied.')
    } catch {
      say('Select the link and copy it manually.')
    }
  }
  function create() {
    const hash = shareHash(option, date, now, mode, tie)
    set(hash ? location.origin + location.pathname + hash : '')
    say('')
  }
  return (
    <>
      <button className="link" onClick={create}>
        <Share2 /> Share plan
      </button>
      {link !== undefined && (
        <Modal title="Share with teammates" close={() => set(undefined)}>
          {link ? (
            <>
              <p>
                Anyone with this link can view a read-only snapshot of the ground, time, hourly AQI and
                station reports. Changes to the plan won’t update this link.
              </p>
              <label>
                Practice link
                <input readOnly value={link} onFocus={(e) => e.target.select()} />
              </label>
              <button className="primary" onClick={() => void copy()}>
                <Copy />
                Copy link
              </button>
              {message && <p role="status">{message}</p>}
              <p className="hint">
                The link leaves out account details, ground notes, coordinates and squad settings.
              </p>
            </>
          ) : (
            <p role="alert">This plan has too many station reports to fit in one link.</p>
          )}
        </Modal>
      )}
    </>
  )
}

export function Teammate({ hash }: { hash: string }) {
  const plan = readShare(hash)
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 60000)
    return () => clearInterval(timer)
  }, [])
  return (
    <main className="shell teammate">
      <div className="brand">
        <img src="/wind.svg" width="38" height="38" alt="" />
        Clear Air Window
      </div>
      {plan ? (
        <>
          <h1>Shared practice plan</h1>
          <section className="hero recommendation">
            <h2>{plan.name}</h2>
            <div className="decision">
              <span>
                <CalendarDays />
                {formatIST(startIST(plan.date), true)}
              </span>
            </div>
            <div className="rec-metrics">
              <span>
                <Clock3 />
                {slotLabel(plan.slot)} IST
              </span>
            </div>
            <div className="rec-metrics">
              <span className={'pill band' + band(plan.high)}>
                AQI {plan.low}–{plan.high} · {category(plan.high)} <small>(hourly estimate)</small>
              </span>
            </div>
            <p>
              {plan.confidence} confidence{plan.tie ? ' · Too close to call' : ''}
            </p>
          </section>
          <div className="panel">
            <h2>{plan.mode} snapshot</h2>
            <p>
              Captured {formatIST(plan.at)}.{' '}
              {plan.mode === 'Captain'
                ? 'This link does not refresh.'
                : 'These are recorded demo conditions.'}
            </p>
            {plan.mode === 'Captain' && now >= startIST(plan.date) + plan.slot.end * H && (
              <p role="alert">This practice window has ended.</p>
            )}
            <p>Regional forecast share at the highest upper bound · {plan.model}%</p>
            {plan.reports.map(([name, km, at], i) => (
              <div className="observation" key={i}>
                <strong>
                  {name} · {km.toFixed(1)} km
                </strong>
                <p>
                  {formatIST(at)} · {ageText((plan.at - at) / H)} at capture
                </p>
              </div>
            ))}
            <p className="hint">
              This snapshot comes from the link and can be edited by its sender. Confirm the time with
              your captain and recheck air quality before practice. Not medical advice.
            </p>
          </div>
        </>
      ) : (
        <div className="panel">
          <h1>Incomplete practice link</h1>
          <p>Ask your captain for a new link.</p>
        </div>
      )}
      <a className="link inline-flex items-center gap-2" href="/">
        <Link2 />
        Open Clear Air Window
      </a>
      <p className="hint">CPCB / data.gov.in · OpenAQ · CAMS + Open-Meteo · OpenStreetMap</p>
    </main>
  )
}
