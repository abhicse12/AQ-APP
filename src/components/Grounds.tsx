import { useState, useRef } from 'react'
import { Pencil, Plus, Trash2, MapPin, MapPinned, MousePointerClick, X, LocateFixed } from 'lucide-react'
import { groundSchema, type Ground, type Point } from '../../shared/grounds'
import { config } from '../../shared/config'
import { GroundMap } from './GroundMap'
import { Modal } from './Modal'

type Props = {
  grounds: Ground[]
  save: (g: Ground) => Promise<string>
  remove: (id: string) => Promise<void>
}
const blank = { name: '', notes: '', id: '', lat: '', lon: '' }
export function Grounds({ grounds, save, remove }: Props) {
  const [selected, select] = useState('')
  const [edit, setEdit] = useState<typeof blank | null>(null)
  const [deleting, confirm] = useState<Ground>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const panel = useRef<HTMLDivElement>(null)
  const active = edit ? edit.id : selected || grounds[0]?.id
  const atLimit = grounds.length >= config.maxGrounds
  const point =
    edit && edit.lat.trim() && edit.lon.trim() && Math.abs(+edit.lat) <= 90 && Math.abs(+edit.lon) <= 180
      ? { lat: +edit.lat, lon: +edit.lon }
      : undefined
  function open(g?: Ground) {
    if (!g && grounds.length >= config.maxGrounds) return
    fail('')
    setEdit(g ? { ...g, lat: String(g.lat), lon: String(g.lon) } : blank)
    requestAnimationFrame(() => {
      panel.current?.scrollIntoView({ block: 'nearest' })
      if (!panel.current?.contains(document.activeElement))
        panel.current?.querySelector('input')?.focus({ preventScroll: true })
    })
  }
  function place(p: Point) {
    if (!edit && grounds.length >= config.maxGrounds) return
    setEdit({ ...(edit ?? blank), lat: String(p.lat), lon: String(p.lon) })
    fail('')
  }
  async function submit() {
    if (!edit) return
    if (!point) return fail('Choose a point on the map or enter valid latitude and longitude.')
    const parsed = groundSchema.safeParse({ ...edit, ...point, id: edit.id || crypto.randomUUID() })
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    if (grounds.some((g) => g.id !== edit.id && g.name.toLowerCase() === parsed.data.name.toLowerCase()))
      return fail('A ground with this name already exists.')
    wait(true)
    try {
      select(await save(parsed.data))
      setEdit(null)
      fail('')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <section className="hero grounds-hero">
        <h1>Practice grounds</h1>
        <p className="place-line">
          <MapPin />
          {config.city}, Maharashtra <span /> {grounds.length} saved ground
          {grounds.length !== 1 ? 's' : ''}
        </p>
        <button
          className="primary"
          onClick={() => open()}
          disabled={!!edit || grounds.length >= config.maxGrounds}
        >
          <Plus />
          {grounds.length >= config.maxGrounds ? 'Ground limit reached' : 'Add ground'}
        </button>
      </section>
      <section className={'ground-layout ' + (edit ? 'editing' : '')}>
        <div className="panel ground-list" ref={panel}>
          {edit ? (
            <>
              <div className="row">
                <h2>{edit.id ? 'Edit ground' : 'Add a ground'}</h2>
                <button className="icon" aria-label="Cancel editing" onClick={() => setEdit(null)}>
                  <X />
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void submit()
                }}
              >
                <label>
                  Ground name
                  <input
                    required
                    maxLength={80}
                    value={edit.name}
                    onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                    placeholder="e.g. College cricket ground"
                  />
                </label>
                <div>
                  <div className="coord-fields">
                    {(['lat', 'lon'] as const).map((k) => (
                      <label key={k}>
                        {k === 'lat' ? 'Latitude' : 'Longitude'}
                        <input
                          type="number"
                          step="any"
                          placeholder={String(config.center[k])}
                          value={edit[k]}
                          onChange={(e) => setEdit({ ...edit, [k]: e.target.value })}
                        />
                      </label>
                    ))}
                  </div>
                  <p className="hint">Tap the map to place a pin or type coordinates.</p>
                </div>
                <label>
                  Notes (optional)
                  <textarea
                    maxLength={400}
                    rows={2}
                    value={edit.notes}
                    onChange={(e) => setEdit({ ...edit, notes: e.target.value })}
                    placeholder="Locality, entrance or pitch details"
                  />
                </label>
                {error && <p role="alert">{error}</p>}
                <div className="actions">
                  <button type="button" className="secondary" onClick={() => setEdit(null)}>
                    Cancel
                  </button>
                  <button className="primary" disabled={busy}>
                    Save ground
                  </button>
                </div>
              </form>
            </>
          ) : (
            <>
              <div className="row">
                <h2>Saved grounds</h2>
                <MapPinned className="muted" />
              </div>
              {!grounds.length && (
                <p className="empty">Add your first practice ground by selecting a spot on the map.</p>
              )}
              {grounds.map((g, i) => (
                <div className={'ground-row ' + (active === g.id ? 'chosen' : '')} key={g.id}>
                  <button
                    className="selection"
                    onClick={() => select(g.id)}
                    aria-pressed={g.id === active}
                  >
                    <span className="index">{i + 1}</span>
                    <span className="min-w-0">
                      <strong>{g.name}</strong>
                      {g.notes && <span className="notes">{g.notes}</span>}
                      <span className="coordinates">
                        <LocateFixed />
                        {g.lat.toFixed(4)}, {g.lon.toFixed(4)}
                      </span>
                    </span>
                  </button>
                  <div className="row-tools">
                    <button
                      className="icon"
                      aria-label={'Edit ' + g.name}
                      title="Edit"
                      onClick={() => open(g)}
                    >
                      <Pencil />
                    </button>
                    <button
                      className="icon"
                      aria-label={'Delete ' + g.name}
                      title="Delete"
                      onClick={() => {
                        fail('')
                        confirm(g)
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
        <div className="panel map-panel">
          <div className="row">
            <h2>Ground map</h2>
            <span className="hint inline-flex items-center gap-2">
              <MousePointerClick />
              {edit ? 'Tap to move pin' : atLimit ? 'Select a ground' : 'Tap map to add'}
            </span>
          </div>
          <GroundMap
            grounds={grounds}
            active={active}
            draft={point}
            choose={edit ? undefined : select}
            place={atLimit && !edit ? undefined : place}
          />
        </div>
      </section>
      {deleting && (
        <Modal title="Delete ground?" close={() => confirm(undefined)}>
          <p>
            This will remove <strong>{deleting.name}</strong> from your practice grounds.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button className="secondary" onClick={() => confirm(undefined)}>
              Cancel
            </button>
            <button
              disabled={busy}
              className="primary danger"
              onClick={async () => {
                wait(true)
                try {
                  await remove(deleting.id)
                  select('')
                  confirm(undefined)
                } catch (e) {
                  fail((e as Error).message)
                } finally {
                  wait(false)
                }
              }}
            >
              Delete ground
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
