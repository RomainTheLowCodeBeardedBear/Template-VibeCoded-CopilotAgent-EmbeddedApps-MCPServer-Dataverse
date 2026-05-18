# Skill: Leaflet - Interactive map in an MCP App widget

> Complete, tested recipe for integrating a Leaflet map with CARTO tiles in an M365 MCP App widget. Every point here corresponds to a real failure that was avoided.

---

## Result obtained

- Interactive map with zoom and drag
- Clickable markers with popup
- CARTO Voyager tiles (clean style, without heavy copyright)
- Lines between route points
- Dynamic height that fills the available space

---

## 1. Load Leaflet - required method

### ✅ Correct method: `<script src>` in `<head>`

```html
<head>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
</head>
```

### ❌ Do NOT do this: ESM import

```javascript
// FORBIDDEN - Leaflet has no default export
import L from 'https://unpkg.com/leaflet-src.esm.js';
// L will be undefined - the module fails silently
// Symptom: white or gray widget, no visible error
```

### Accessing `L` in a module

```javascript
// In <script type="module">, L is not globally visible by default
// Always access it through window.L
const L = window.L;
if (!L) {
  console.error('Leaflet not loaded');
  return;
}
```

---

## 2. CARTO tiles - correct URL

```javascript
const TILE_URL = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png';
const TILE_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>';
```

### ⚠️ Remove `{r}` from the URL

The default URL in some examples is `{z}/{x}/{y}{r}.png` - `{r}` is for Retina screens but breaks requests if Leaflet does not replace it. **Use `{z}/{x}/{y}.png` only.**

### Why CARTO and not OpenStreetMap?

`openstreetmap.org` URLs are **blocked by M365 CSP**. OSM cannot be added to `resourceDomains`. CARTO works because its domains can be authorized.

---

## 3. CSP `resourceDomains` - required domains

See also `mcp-app-csp-resources.md`. For Leaflet + CARTO you need **all of these domains**:

```typescript
resourceDomains: [
  'unpkg.com',              // Leaflet CSS + JS
  'cdn.jsdelivr.net',       // ext-apps, Fluent tokens
  'basemaps.cartocdn.com',
  'a.basemaps.cartocdn.com',
  'b.basemaps.cartocdn.com',
  'c.basemaps.cartocdn.com',
  'd.basemaps.cartocdn.com',
]
```

**Symptom if missing**: map with gray background, visible markers but missing tiles. No visible console error.

---

## 4. Map init - complete recipe

```javascript
let mapInstance = null;

function initMap(containerId, coords) {
  const L = window.L;
  if (!L) return;

  const container = document.getElementById(containerId);
  if (!container) return;

  // 1. Destroy the previous instance if it exists
  if (mapInstance) {
    mapInstance.remove();
    mapInstance = null;
  }

  // 2. Initialize Leaflet
  mapInstance = L.map(containerId, { zoomControl: true });

  // 3. CARTO tiles
  L.tileLayer(
    'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
    { attribution: '&copy; OpenStreetMap &copy; CARTO', maxZoom: 19 }
  ).addTo(mapInstance);

  // 4. Markers
  const markers = [];
  for (const coord of coords) {
    const marker = L.marker([coord.lat, coord.lng])
      .addTo(mapInstance)
      .bindPopup(coord.label);
    markers.push(marker);
  }

  // 5. Line between points
  if (coords.length >= 2) {
    L.polyline(coords.map(c => [c.lat, c.lng]), {
      color: '#0078d4', weight: 3, opacity: 0.7, dashArray: '6, 4'
    }).addTo(mapInstance);
  }

  // 6. Center the view
  if (coords.length === 1) {
    mapInstance.setView([coords[0].lat, coords[0].lng], 13);
  } else if (coords.length >= 2) {
    const bounds = L.latLngBounds(coords.map(c => [c.lat, c.lng]));
    mapInstance.fitBounds(bounds, { padding: [40, 40] });
  }

  // 7. REQUIRED call - otherwise the map is only partially rendered
  setTimeout(() => mapInstance?.invalidateSize(), 200);
}
```

### Why is `invalidateSize()` required?

When the HTML container has just been injected via `innerHTML`, Leaflet calculates its dimensions before layout is stable. `invalidateSize()` forces recalculation. Without it, half the map stays gray. The 200ms delay gives the browser time to finish layout.

---

## 5. Dynamic height - fill the available space

To make the map take the full available height in the widget:

```javascript
function setMapHeight(mapCardEl, mapContainerEl) {
  const rect = mapCardEl.getBoundingClientRect();
  const availableHeight = Math.max(220, window.innerHeight - rect.top - 20);
  mapCardEl.style.height = availableHeight + 'px';
  mapContainerEl.style.height = availableHeight + 'px';
}
```

Call:
```javascript
// After injecting the widget HTML (root.innerHTML = ...)
const mapCard = root.querySelector('.map-card');
const mapContainer = document.getElementById('leaflet-map');
if (mapCard && mapContainer) setMapHeight(mapCard, mapContainer);
initMap('leaflet-map', coords);
```

### ⚠️ Call BEFORE `initMap`

Leaflet reads the container height during init. If the container is 0px high at init time, the map is invisible.

---

## 6. Destroy/recreate the map

When the widget re-renders (the user changes route, the view changes):

```javascript
if (mapInstance) {
  mapInstance.remove();  // cleanly detaches event listeners
  mapInstance = null;
}
// then initMap(...)
```

Do not simply overwrite `mapInstance` without calling `.remove()` - Leaflet keeps DOM references and the second init fails with a `Map container is already initialized` error.

---

## 7. Coordinates for French cities

Store a hardcoded coordinate dictionary for major cities + Île-de-France stations:

```javascript
const CITY_COORDS = {
  'paris':          { lat: 48.8566, lng: 2.3522 },
  'paris montparnasse': { lat: 48.8410, lng: 2.3194 },
  'paris gare de lyon': { lat: 48.8448, lng: 2.3735 },
  'paris nord':     { lat: 48.8809, lng: 2.3553 },
  'paris est':      { lat: 48.8767, lng: 2.3592 },
  'paris saint-lazare': { lat: 48.8760, lng: 2.3243 },
  'lyon':           { lat: 45.7640, lng: 4.8357 },
  'marseille':      { lat: 43.2965, lng: 5.3698 },
  'bordeaux':       { lat: 44.8378, lng: -0.5792 },
  'nantes':         { lat: 47.2184, lng: -1.5536 },
  'lille':          { lat: 50.6292, lng: 3.0573 },
  'strasbourg':     { lat: 48.5734, lng: 7.7521 },
  'rennes':         { lat: 48.1173, lng: -1.6778 },
  'toulouse':       { lat: 43.6047, lng: 1.4442 },
  // ... add more as needed
};

function findCityCoords(name) {
  if (!name) return null;
  const key = name.toLowerCase().trim();
  // First look for an exact match
  if (CITY_COORDS[key]) return CITY_COORDS[key];
  // Then look for a partial match (example: "Paris Montparnasse" → "paris")
  for (const [cityKey, coords] of Object.entries(CITY_COORDS)) {
    if (key.includes(cityKey) || cityKey.includes(key)) return coords;
  }
  return null;
}
```

---

## 8. Summary of common errors

| Symptom | Cause | Fix |
|----------|-------|-----|
| White/empty widget | `import L from 'leaflet-src.esm.js'` - L is undefined | Use `<script src>` + `window.L` |
| Gray background, no tiles | CARTO domain missing from `resourceDomains` | Add the 5 CARTO domains |
| Half the map is gray | `invalidateSize()` not called | Call it with setTimeout 200ms |
| "Map already initialized" | `map.remove()` not called before reinit | Call `.remove()` then recreate |
| Map height is 0 | Container not yet in the DOM when setHeight runs | Call setHeight AFTER innerHTML |
| OSM tiles blocked | OSM not allowed by M365 CSP | Use CARTO only |
