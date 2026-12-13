import { useEffect, useRef, useState } from 'react'
import * as maplibregl from 'maplibre-gl'
import mapWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url'
import 'maplibre-gl/dist/maplibre-gl.css'
import './App.css'

maplibregl.setWorkerUrl(mapWorkerUrl)

type Point = { id: string; name: string; latitude: number; longitude: number; value: number; unit: string }
type Metadata = { metrics: Record<string, string>; start: string; end: string; source: string }
type Frame = { timestamp: string; points: Point[] }
const labels: Record<string, string> = { pm25: 'PM2.5', pm10: 'PM10', noise: 'Noise', temperature: 'Temperature' }
const interval = 15 * 60 * 1000

function App() {
  const container = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const [ready, setReady] = useState(false)
  const [metadata, setMetadata] = useState<Metadata | null>(null)
  const [metric, setMetric] = useState('pm25')
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [result, setResult] = useState<{ key: string; frame: Frame } | null>(null)
  const [error, setError] = useState('')
  const requestKey = `${metric}:${step}`
  const frame = result?.key === requestKey ? result.frame : null

  useEffect(() => {
    fetch('/api/v1/metrics').then(response => {
      if (!response.ok) throw new Error('Unable to load available data')
      return response.json() as Promise<Metadata>
    }).then(data => {
      setMetadata(data)
      setStep(Math.round((Date.parse(data.end) - Date.parse(data.start)) / interval))
    }).catch(() => setError('Unable to reach the API. Check that the backend is running.'))
  }, [])

  const maxStep = metadata ? Math.round((Date.parse(metadata.end) - Date.parse(metadata.start)) / interval) : 0
  useEffect(() => {
    if (!playing || !metadata) return
    const timer = window.setInterval(() => {
      setStep(current => {
        if (current >= maxStep) {
          setPlaying(false)
          return current
        }
        return Math.min(current + speed, maxStep)
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [playing, speed, maxStep, metadata])

  useEffect(() => {
    if (!metadata) return
    const controller = new AbortController()
    const at = new Date(Date.parse(metadata.start) + step * interval).toISOString()
    fetch(`/api/v1/replay?${new URLSearchParams({ metric, at })}`, { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Unable to load replay frame')
        return response.json() as Promise<Frame>
      })
      .then(data => { setResult({ key: requestKey, frame: data }); setError('') })
      .catch(err => { if (err.name !== 'AbortError') setError('Unable to load replay data.') })
    return () => controller.abort()
  }, [metadata, metric, step, requestKey])

  useEffect(() => {
    if (!container.current) return
    const instance = new maplibregl.Map({
      container: container.current,
      style: 'https://demotiles.maplibre.org/style.json',
      center: [23.3219, 42.6977],
      zoom: 10.5,
    })
    map.current = instance
    instance.addControl(new maplibregl.NavigationControl(), 'top-right')
    instance.on('load', () => {
      instance.addSource('sensors', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      instance.addLayer({
        id: 'heat', type: 'heatmap', source: 'sensors',
        paint: { 'heatmap-weight': ['interpolate', ['linear'], ['get', 'value'], 0, 0.1, 100, 1], 'heatmap-radius': 45, 'heatmap-opacity': 0.65 },
      })
      instance.addLayer({
        id: 'points', type: 'circle', source: 'sensors',
        paint: { 'circle-radius': 7, 'circle-color': '#70e0c2', 'circle-stroke-width': 2, 'circle-stroke-color': '#102331' },
      })
      instance.on('click', 'points', event => {
        const properties = event.features?.[0]?.properties
        if (properties) new maplibregl.Popup().setLngLat(event.lngLat)
          .setText(`${properties.name}: ${properties.value} ${properties.unit}`).addTo(instance)
      })
      setReady(true)
    })
    return () => { instance.remove(); map.current = null }
  }, [])

  useEffect(() => {
    if (!ready || !map.current) return
    const source = map.current.getSource('sensors') as maplibregl.GeoJSONSource
    source.setData({
      type: 'FeatureCollection',
      features: (frame?.points ?? []).map(point => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: [point.longitude, point.latitude] },
        properties: { name: point.name, value: point.value, unit: point.unit },
      })),
    })
  }, [frame, ready])

  return (
    <main>
      <header>
        <div><p className="eyebrow">SOFIA ENVIRONMENTAL OBSERVATORY</p><h1>City time machine</h1></div>
        <span className="badge">SYNTHETIC DEMO DATA</span>
      </header>
      <section className="workspace">
        <div className="map" ref={container} aria-label="Map of Sofia sensor readings" />
        <aside>
          <p className="eyebrow">EXPLORE THE CITY</p>
          <h2>Environmental replay</h2>
          <p>Explore a simulated 48-hour window of environmental conditions across Sofia.</p>
          <label htmlFor="metric">Metric</label>
          <select id="metric" value={metric} onChange={event => setMetric(event.target.value)}>
            {Object.keys(metadata?.metrics ?? labels).map(key => <option key={key} value={key}>{labels[key] ?? key}</option>)}
          </select>
          <div className="stat"><span>Sensor readings</span><strong>{frame ? frame.points.length : '—'}</strong></div>
          <div className="stat"><span>Average {labels[metric]}</span><strong>{frame?.points.length ? `${(frame.points.reduce((sum, point) => sum + point.value, 0) / frame.points.length).toFixed(1)} ${frame.points[0].unit}` : '—'}</strong></div>
          <p className="hint">Select a point to see its reading. Heat intensity is illustrative, not an interpolated pollution surface.</p>
          {error && <p className="error" role="alert">{error}</p>}
        </aside>
      </section>
      <section className="timeline" aria-label="Replay timeline">
        <div className="timeline-heading"><div><p className="eyebrow">TIME REPLAY · 15 MIN INTERVALS</p><strong>{metadata ? new Date(Date.parse(metadata.start) + step * interval).toLocaleString() : 'Loading…'}</strong></div>
          <div className="controls">
            <button disabled={!metadata} onClick={() => { if (step === maxStep) setStep(0); setPlaying(!playing) }}>{playing ? 'Pause' : 'Play'}</button>
            <label htmlFor="speed">Speed</label>
            <select id="speed" value={speed} onChange={event => setSpeed(Number(event.target.value))}>{[1, 2, 5, 10, 50].map(value => <option key={value} value={value}>{value}×</option>)}</select>
          </div>
        </div>
        <input aria-label="Replay time" type="range" min="0" max={maxStep} value={step} disabled={!metadata} onChange={event => setStep(Number(event.target.value))} />
        <div className="range-labels"><span>{metadata && new Date(metadata.start).toLocaleString()}</span><span>{metadata && new Date(metadata.end).toLocaleString()}</span></div>
      </section>
    </main>
  )
}

export default App
