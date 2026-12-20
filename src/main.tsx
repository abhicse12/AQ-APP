import { StrictMode, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/dm-sans/index.css'
import 'leaflet/dist/leaflet.css'
import './style.css'
import './planner.css'
import App from './App'
import { Teammate } from './components/Share'

function observeHash(listener: () => void) {
  window.addEventListener('hashchange', listener)
  return () => window.removeEventListener('hashchange', listener)
}
function Entry() {
  const hash = useSyncExternalStore(observeHash, () => window.location.hash)
  return hash.startsWith('#practice=') ? <Teammate hash={hash} /> : <App />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Entry />
  </StrictMode>,
)
