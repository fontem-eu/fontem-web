/**
 * The one place the app imports maplibre-gl.
 *
 * maplibre-gl 6 ships its web worker as a separate file and, left alone,
 * fetches it from `./maplibre-gl-worker.mjs` next to its own bundle. Vite
 * does not emit that file, so in a built app the request 404s. Nothing
 * throws: the raster basemap needs no worker and keeps drawing, while every
 * GeoJSON source — all of our region fills — waits forever on a worker that
 * never started. The user gets a map with no colours and no error.
 *
 * `?worker&url` makes Vite bundle the worker (it imports a shared chunk, so a
 * plain `?url` file copy would break its relative import) and hands back the
 * hashed URL, which is served from 'self' and so satisfies the worker-src CSP.
 *
 * tests/browser/map-render.spec.js renders a real map from the built app to
 * keep this honest; unit tests mock maplibre and cannot see it.
 */
import * as maplibregl from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'
import { say } from '../api/apiError.js'

// Guarded for SSR, where the module is evaluated but no map is ever created.
if (globalThis.window) maplibregl.setWorkerUrl(workerUrl)

// Maps whose style has finished loading. Recorded from construction because
// `style.load` fires once and a late listener would wait forever.
const styleReady = new WeakSet()

/**
 * `new maplibregl.Map(options)`, tracked so whenStyleReady can answer later.
 *
 * Every map keeps its last frame (`preserveDrawingBuffer`), so the actions
 * menu can save it as a picture. WebGL otherwise clears the canvas once a
 * frame is on screen, and a download read it empty: the figure came out as
 * a title over blank page, black on the dark theme. The maps used to ask for
 * this with a top-level `preserveDrawingBuffer: true`; maplibre 5 moved the
 * option into `canvasContextAttributes` and has ignored that spelling since.
 * tests/browser/answer-chart-export.spec.js reads the downloaded pixels.
 */
export function createMap(options) {
  const map = new maplibregl.Map({
    ...options,
    locale: { ...mapLocale(), ...options.locale },
    // MapLibre's own credit, as it draws it by default, with its name marked
    // as a name (translate="no", which its sanitiser keeps).
    attributionControl: options.attributionControl ?? {
      compact: true,
      customAttribution: '<a href="https://maplibre.org/" target="_blank" translate="no">MapLibre</a>',
    },
    canvasContextAttributes: { preserveDrawingBuffer: true, ...options.canvasContextAttributes },
  })
  map.once('style.load', () => styleReady.add(map))
  return map
}

/**
 * MapLibre's own UI strings (the zoom buttons, the attribution toggle, the
 * canvas's aria-label) in the reader's language. MapLibre ships English
 * only and takes the rest as its `locale` option. Not a component, so the
 * words come from the app's i18n instance through `say` (registered in
 * main.js; English where none is, as in unit tests). A map keeps the
 * language it was created in.
 */
const MAP_STRINGS = {
  'NavigationControl.ZoomIn': 'maplibre.zoom_in',
  'NavigationControl.ZoomOut': 'maplibre.zoom_out',
  'NavigationControl.ResetBearing': 'maplibre.reset_bearing',
  'AttributionControl.ToggleAttribution': 'maplibre.toggle_attribution',
  'AttributionControl.MapFeedback': 'maplibre.map_feedback',
  'Map.Title': 'maplibre.map',
  'Marker.Title': 'maplibre.map_marker',
  'Popup.Close': 'maplibre.close_popup',
}

export function mapLocale() {
  return Object.fromEntries(Object.entries(MAP_STRINGS).map(([id, key]) => [id, say(key)]))
}

/** The OpenStreetMap credit for a raster `osm` source, in the reader's language. */
export function osmAttribution() {
  return say('maplibre.osm_attribution', { name: 'OpenStreetMap' })
}

/**
 * Run `fn` as soon as sources and layers can be added to `map`.
 *
 * Deliberately NOT `if (map.isStyleLoaded()) fn() else map.once('load', fn)`,
 * which every map here used to do. Both halves depend on the basemap tiles:
 * isStyleLoaded() is false while any tile is in flight, and `load` waits for
 * every tile — and never fires at all when they fail. So an OpenStreetMap
 * outage, a rate limit or a content blocker left our own region data unpainted
 * although it had arrived. Adding a layer needs the style, which is inline and
 * ours, not the tiles.
 */
export function whenStyleReady(map, fn) {
  if (styleReady.has(map) || map.isStyleLoaded()) fn()
  else map.once('style.load', fn)
}

export { maplibregl }
