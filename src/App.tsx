import { useState, useEffect, useRef } from 'react'
import { SlidersHorizontal, MapPinned, UserRound, LogOut, LayoutDashboard } from 'lucide-react'
import { Planner } from './components/Planner'
import type { Amplify } from 'aws-amplify'
import { local, type StorageAdapter, type Snapshot } from './services/storage'
import { Settings } from './components/Settings'
import { Account } from './components/Account'
import { Grounds } from './components/Grounds'

const outputs = Object.values(
  import.meta.glob<Parameters<typeof Amplify.configure>[0]>('../amplify_outputs.json', {
    eager: true,
    import: 'default',
  }),
)[0]
async function init() {
  // ampx can write version-only output before the first deployment succeeds.
  if (!outputs || !('auth' in outputs) || !('data' in outputs)) return
  const auth = await import('./services/cloud')
  const store = auth.connect(outputs)
  const user = await auth.getCurrentUser().catch(() => null)
  return { store, user }
}
let backend: ReturnType<typeof init> | undefined
function App() {
  const [storage, setStorage] = useState<StorageAdapter>(local)
  const current = useRef<StorageAdapter>(local)
  const [cloud, setCloud] = useState<StorageAdapter>()
  const [signedIn, sign] = useState(false)
  const [snapshot, set] = useState<Snapshot>()
  const [error, fail] = useState('')
  const [account, login] = useState(false)
  const [settings, configure] = useState(false)
  const [planner, view] = useState(true)
  const demo = storage === local
  function switchStorage(next: StorageAdapter) {
    if (next === current.current) return
    current.current = next
    set(undefined)
    configure(false)
    fail('')
    setStorage(next)
  }
  useEffect(() => {
    backend ??= init()
    backend
      .then((b) => {
        if (!b) return
        setCloud(b.store)
        if (b.user) {
          sign(true)
          switchStorage(b.store)
        }
      })
      .catch((e) => fail(e.message))
  }, [])
  useEffect(() => {
    let active = true
    set(undefined)
    storage
      .load()
      .then((s) => {
        if (active) set(s)
      })
      .catch((e) => {
        if (active) fail(e.message)
      })
    return () => {
      active = false
    }
  }, [storage])
  async function change<T>(write: Promise<T>) {
    const result = await write
    const loaded = await storage.load()
    if (current.current === storage) set(loaded)
    return result
  }
  function switchMode() {
    if (demo && (!signedIn || !cloud)) {
      login(true)
      return
    }
    switchStorage(demo ? cloud! : local)
  }
  return (
    <>
      <header>
        <div className="shell header-inner">
          <div className="brand">
            <img src="/wind.svg" alt="" width="38" height="38" />
            Clear Air Window
          </div>
          <nav>
            <button
              className={planner ? 'nav-current' : ''}
              aria-current={planner ? 'page' : undefined}
              onClick={() => view(true)}
            >
              <LayoutDashboard />
              Planner
            </button>
            <button
              className={!planner ? 'nav-current' : ''}
              aria-current={!planner ? 'page' : undefined}
              onClick={() => view(false)}
            >
              <MapPinned />
              Grounds
            </button>
            <button disabled={!snapshot} onClick={() => configure(true)}>
              <SlidersHorizontal />
              Practice settings
            </button>
          </nav>
          <div className="account-controls">
            <button className="demo-switch" role="switch" aria-checked={demo} onClick={switchMode}>
              Demo mode <span />
            </button>
            <button
              className="avatar"
              title={signedIn ? 'Sign out' : cloud ? 'Sign in' : 'Local demo details'}
              aria-label={signedIn ? 'Sign out' : cloud ? 'Sign in' : 'Local demo details'}
              onClick={async () => {
                if (!signedIn) return login(true)
                try {
                  await (await import('./services/cloud')).signOut()
                  sign(false)
                  switchStorage(local)
                } catch (e) {
                  fail((e as Error).message)
                }
              }}
            >
              {signedIn ? <LogOut /> : <UserRound />}
            </button>
          </div>
        </div>
      </header>
      <main className="shell">
        {error && <p role="alert">{error}</p>}
        {!snapshot && !error && <p role="status">Loading grounds…</p>}
        {snapshot && (
          <>
            {planner ? (
              <Planner
                key={String(demo)}
                {...snapshot}
                demo={demo}
                request={storage.request}
                manage={() => view(false)}
                settings={() => configure(true)}
              />
            ) : (
              <Grounds
                key={String(demo)}
                grounds={snapshot.grounds}
                save={(g) => change(storage.save(g))}
                remove={(id) => change(storage.remove(id))}
              />
            )}
            {settings && (
              <Settings
                value={snapshot.preferences}
                save={(p) => change(storage.configure(p))}
                close={() => configure(false)}
              />
            )}
          </>
        )}
      </main>
      {account && (
        <Account
          close={() => login(false)}
          configured={!!cloud}
          connected={async () => {
            sign(true)
            switchStorage(cloud!)
            login(false)
          }}
        />
      )}
      <footer className="shell">
        <span>{demo ? 'Demo mode · Saved in this browser' : 'Captain account'} · All times IST</span>
        <span>
          Sources &nbsp;{' '}
          <a href="https://data.gov.in/resource/real-time-air-quality-index-various-locations">
            CPCB / data.gov.in
          </a>{' '}
          · <a href="https://openaq.org">OpenAQ</a> ·{' '}
          <a href="https://open-meteo.com/en/docs/air-quality-api">CAMS + Open-Meteo</a> ·{' '}
          <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>
        </span>
      </footer>
    </>
  )
}
export default App
