import { useEffect, useState } from 'react'
import { divIcon, latLngBounds } from 'leaflet'
import {
  MapContainer,
  Marker,
  Polyline,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
  ZoomControl,
} from 'react-leaflet'
import type { Evidence } from '../../shared/engine'
import { ageText } from '../../shared/time'
import { Maximize, LocateFixed } from 'lucide-react'
import { config } from '../../shared/config'
import type { Ground, Point } from '../../shared/grounds'

type Props = {
  grounds: Ground[]
  active?: string
  draft?: Point
  choose?: (id: string) => void
  place?: (p: Point) => void
  links?: Evidence[][]
}
const xy = (p: Point): [number, number] => [p.lat, p.lon]
function Controls({ grounds, active, draft, place, links }: Props) {
  const map = useMapEvents({
    click(e) {
      place?.({ lat: +e.latlng.lat.toFixed(6), lon: +e.latlng.lng.toFixed(6) })
    },
  })
  useEffect(() => {
    const resize = new ResizeObserver(() => map.invalidateSize())
    resize.observe(map.getContainer())
    return () => resize.disconnect()
  }, [map])
  const all = () => {
    const points = grounds.map(xy)
    if (draft) points.push(xy(draft))
    if (links) points.push(...(links[0] ?? []).map(xy))
    if (points.length)
      map.fitBounds(latLngBounds(points), { padding: [55, 58], maxZoom: 15, animate: false })
    else map.setView(xy(config.center), 12)
  }
  useEffect(() => {
    all()
  }, [grounds, map, links])
  useEffect(() => {
    const p = draft ?? grounds.find((g) => g.id === active)
    if (p) map.panInside(xy(p), { padding: [50, 55] })
  }, [draft, active, map, grounds])
  const target = draft ?? grounds.find((g) => g.id === active)
  return (
    <div className="map-buttons" onPointerDown={(e) => e.stopPropagation()}>
      <button
        type="button"
        aria-label="Fit all grounds"
        title="Fit all grounds"
        onClick={(e) => {
          e.stopPropagation()
          all()
        }}
      >
        <Maximize />
      </button>
      {target && (
        <button
          type="button"
          aria-label="Zoom to selected ground"
          title="Zoom to selected ground"
          onClick={(e) => {
            e.stopPropagation()
            map.setView(xy(target), 16)
          }}
        >
          <LocateFixed />
        </button>
      )}
    </div>
  )
}
function BaseTiles() {
  const map = useMap()
  const [failed, setFailed] = useState(false)
  return (
    <>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
        eventHandlers={{
          tileerror: () => setFailed(true),
          load: () => {
            if (map.getContainer().querySelector('img.leaflet-tile-loaded')) setFailed(false)
          },
        }}
      />
      {failed && (
        <span className="tile-error">Map tiles unavailable. You can still enter coordinates.</span>
      )}
    </>
  )
}
export function GroundMap(props: Props) {
  const { grounds, active, draft, choose, place } = props
  return (
    <div className="map-wrap">
      <MapContainer
        center={xy(config.center)}
        zoom={12}
        zoomControl={false}
        scrollWheelZoom={false}
        className={place ? 'editable-map' : ''}
      >
        <BaseTiles />
        <ZoomControl position="bottomright" />
        <Controls {...props} />
        {props.links?.flatMap((stations, i) =>
          stations
            .filter((s) => s.used)
            .map((s) => (
              <Polyline
                key={grounds[i].id + s.id}
                positions={[xy(grounds[i]), xy(s)]}
                pathOptions={{
                  color: '#0a6556',
                  weight: 2,
                  opacity: active === grounds[i].id ? 0.9 : 0.35,
                  dashArray: '5 5',
                }}
              >
                <Tooltip sticky>
                  {grounds[i].name} to {s.name} · {s.distance.toFixed(1)} km · last reported{' '}
                  {ageText(s.age)}
                </Tooltip>
              </Polyline>
            )),
        )}
        {props.links?.[0]?.map((s) => (
          <Marker
            key={'station' + s.id}
            position={xy(s)}
            title={s.name}
            icon={divIcon({
              className: 'station-marker ' + (s.age > config.staleHours ? 'grey' : ''),
              html: s.age > config.offlineHours ? '×' : '',
              iconSize: [18, 18],
            })}
          >
            <Tooltip>
              {s.name} · {s.age > config.offlineHours ? 'Offline · ' : ''}last reported {ageText(s.age)}
            </Tooltip>
          </Marker>
        ))}
        {grounds.map((g, i) =>
          g.id === active && draft ? null : (
            <Marker
              key={g.id}
              position={xy(g)}
              title={g.name}
              zIndexOffset={active === g.id ? 500 : 0}
              icon={divIcon({
                className: 'ground-pin ' + (active === g.id ? 'selected' : ''),
                html: '<span>' + (i + 1) + '</span>',
                iconSize: [34, 34],
                iconAnchor: [17, 37],
              })}
              eventHandlers={{
                click() {
                  choose?.(g.id)
                },
              }}
            >
              <Tooltip
                direction="top"
                offset={[0, -38]}
                permanent={active === g.id}
                key={String(active === g.id)}
              >
                {g.name}
              </Tooltip>
            </Marker>
          ),
        )}
        {draft && (
          <Marker
            position={xy(draft)}
            draggable
            title="Drag to reposition"
            icon={divIcon({
              className: 'ground-pin draft-pin',
              html: '<span>+</span>',
              iconSize: [34, 34],
              iconAnchor: [17, 37],
            })}
            eventHandlers={{
              dragend(e) {
                const { lat, lng } = e.target.getLatLng()
                place?.({ lat: +lat.toFixed(6), lon: +lng.toFixed(6) })
              },
            }}
          />
        )}
      </MapContainer>
    </div>
  )
}
