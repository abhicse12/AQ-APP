import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { config } from '../../shared/config'
import { hour, preferencesSchema, type Preferences } from '../../shared/grounds'
import { Modal } from './Modal'

export function Settings({
  value,
  save,
  close,
}: {
  value: Preferences
  save: (p: Preferences) => Promise<void>
  close: () => void
}) {
  const [p, set] = useState(value)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  return (
    <Modal title="Practice settings" close={close}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const parsed = preferencesSchema.safeParse(p)
          if (!parsed.success) return fail(parsed.error.issues[0].message)
          wait(true)
          try {
            await save(parsed.data)
            close()
          } catch (e) {
            fail((e as Error).message)
          } finally {
            wait(false)
          }
        }}
      >
        <fieldset>
          <legend>Practice days</legend>
          <div className="days">
            {config.days.map((day, i) => (
              <button
                key={day}
                type="button"
                aria-pressed={p.days.includes(i)}
                onClick={() =>
                  set({
                    ...p,
                    days: p.days.includes(i) ? p.days.filter((n) => n !== i) : [...p.days, i],
                  })
                }
              >
                {day}
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Time windows · IST</legend>
          {p.slots.map((s, i) => (
            <div className="time-row" key={i}>
              {(['start', 'end'] as const).map((key, j) => (
                <select
                  key={key}
                  value={s[key]}
                  aria-label={key + ' time ' + (i + 1)}
                  onChange={(e) =>
                    set({
                      ...p,
                      slots: p.slots.map((x, n) => (i === n ? { ...x, [key]: +e.target.value } : x)),
                    })
                  }
                >
                  {Array.from({ length: 24 }, (_, k) => (
                    <option key={k} value={k + j}>
                      {hour(k + j)}
                      {k + j === 24 ? ' (+1)' : ''}
                    </option>
                  ))}
                </select>
              ))}
              <button
                className="icon"
                type="button"
                aria-label={'Remove window ' + (i + 1)}
                disabled={p.slots.length === 1}
                onClick={() => set({ ...p, slots: p.slots.filter((_, n) => n !== i) })}
              >
                <Trash2 />
              </button>
            </div>
          ))}
          {p.slots.length < config.maxSlots && (
            <button
              className="link"
              type="button"
              onClick={() => set({ ...p, slots: [...p.slots, { start: 12, end: 13 }] })}
            >
              <Plus />
              Add window
            </button>
          )}
        </fieldset>
        <label>
          Session intensity
          <select
            value={p.intensity}
            onChange={(e) => set({ ...p, intensity: e.target.value as Preferences['intensity'] })}
          >
            {['Light', 'Moderate', 'Intense'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={p.sensitive}
            onChange={(e) => set({ ...p, sensitive: e.target.checked })}
          />
          Squad has pollution-sensitive players
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          Save settings
        </button>
      </form>
    </Modal>
  )
}
