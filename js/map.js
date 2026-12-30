// Kartan: MapLibre + egen baskarta byggd på öppna data från Overture Maps/OpenStreetMap.
const C = { land: '#12252b', water: '#081519', green: '#173630', road: '#29444c', main: '#375862', build: '#1a3239', label: '#9db7bd' };
export const TONE = { cheap: '#5fe3b3', mid: '#f6dc8c', dear: '#ff8d74', none: '#7d979e' };
export const tone = b => !b.beer ? 'none' : b.beer.price < 60 ? 'cheap' : b.beer.price < 85 ? 'mid' : 'dear';
const FC = f => ({ type: 'FeatureCollection', features: f });
const pt = (lng, lat, p = {}) => ({ type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: [lng, lat] } });
const z = (...s) => ['interpolate', ['exponential', 1.6], ['zoom'], ...s];
const PLACES = [['Södermalm', 18.0705, 59.3125], ['Östermalm', 18.0835, 59.3375], ['Vasastan', 18.046, 59.3445], ['Kungsholmen', 18.027, 59.3325], ['City', 18.0605, 59.3335], ['Gamla stan', 18.0712, 59.3247], ['Djurgården', 18.112, 59.3255], ['Slakthusområdet', 18.0805, 59.2955], ['Liljeholmen', 18.0235, 59.3085], ['Solna', 18.0005, 59.3605], ['Sundbyberg', 17.9712, 59.3615]];

export async function createMap(el, { onBar, onTap }) {
  const FONT = ['Familjen Grotesk'];
  await document.fonts?.load('600 16px "Familjen Grotesk"').catch(() => {});
  const src = {}; for (const n of ['water', 'green', 'major', 'minor', 'paths', 'rail', 'buildings', 'bars', 'me', 'radius', 'sel']) src[n] = { type: 'geojson', data: FC([]) };
  src.places = { type: 'geojson', data: FC(PLACES.map(([n, x, y]) => pt(x, y, { n }))) };
  src.water.attribution = '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, <a href="https://overturemaps.org">Overture Maps</a>';
  const line = (id, source, filter, color, width, extra = {}) => ({ id, type: 'line', source, ...(filter ? { filter } : {}), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width }, ...extra });
  const name = (id, source, minzoom, size) => ({ id, type: 'symbol', source, minzoom, filter: ['has', 'n'], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': size, 'symbol-spacing': 320 }, paint: { 'text-color': C.label, 'text-halo-color': C.land, 'text-halo-width': 1.6 } });
  const map = new maplibregl.Map({
    container: el, center: [18.068, 59.3245], zoom: innerWidth < 900 ? 12.3 : 13, minZoom: 10.8, maxZoom: 18.5, maxBounds: [[17.90, 59.265], [18.20, 59.395]],
    attributionControl: false, dragRotate: false, pitchWithRotate: false, fadeDuration: 150,
    style: { version: 8, sources: src, layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': C.land } },
      { id: 'green', type: 'fill', source: 'green', paint: { 'fill-color': C.green } },
      { id: 'water', type: 'fill', source: 'water', paint: { 'fill-color': C.water } },
      { id: 'buildings', type: 'fill', source: 'buildings', minzoom: 13.6, paint: { 'fill-color': C.build, 'fill-outline-color': '#23414a', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13.6, 0, 14.4, 1] } },
      line('paths', 'paths', null, '#223b43', z(14, .4, 18, 3), { minzoom: 14.2 }),
      line('rail', 'rail', null, '#2f4a53', z(12, .7, 18, 3)),
      line('minor', 'minor', null, C.road, z(12, .4, 15, 2.6, 18, 15), { minzoom: 11.8 }),
      line('major', 'major', null, C.main, z(11, ['match', ['get', 'c'], 0, 1.6, 1, 1.4, .7], 15, ['match', ['get', 'c'], 0, 7, 1, 6, 4.4], 18, 22)),
      name('minor-n', 'minor', 14.6, 11.5), name('major-n', 'major', 13.4, 12),
      { id: 'radius-f', type: 'fill', source: 'radius', paint: { 'fill-color': '#fff3d6', 'fill-opacity': .05 } },
      line('radius-l', 'radius', null, '#fff3d6', 1.5),
      { id: 'dots', type: 'circle', source: 'bars', paint: { 'circle-radius': z(11, 2.6, 14, 5, 17, 8), 'circle-color': ['get', 'color'], 'circle-stroke-color': '#081519', 'circle-stroke-width': 1.5 } },
      { id: 'places', type: 'symbol', source: 'places', maxzoom: 14.2, layout: { 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 12, 14, 18], 'text-padding': 4 }, paint: { 'text-color': '#e4eeee', 'text-halo-color': C.land, 'text-halo-width': 2, 'text-opacity': .85 } },
      { id: 'names', type: 'symbol', source: 'bars', minzoom: 15.2, layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 12.5, 'text-anchor': 'top', 'text-offset': [0, .8], 'text-max-width': 9, 'symbol-sort-key': ['get', 'rank'] }, paint: { 'text-color': '#fff', 'text-halo-color': C.land, 'text-halo-width': 1.8 } },
      { id: 'pills', type: 'symbol', source: 'bars', filter: ['has', 'pill'], layout: { 'icon-image': ['get', 'pill'], 'icon-anchor': 'bottom', 'icon-offset': [0, -3], 'symbol-sort-key': ['get', 'rank'], 'icon-padding': 1 } },
      { id: 'sel', type: 'symbol', source: 'sel', layout: { 'icon-image': ['get', 'pill'], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true } },
      { id: 'me-h', type: 'circle', source: 'me', paint: { 'circle-radius': 18, 'circle-color': '#7cc7ff', 'circle-opacity': .25 } },
      { id: 'me', type: 'circle', source: 'me', paint: { 'circle-radius': 7.5, 'circle-color': '#7cc7ff', 'circle-stroke-color': '#fff', 'circle-stroke-width': 3 } },
    ] },
  });
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'top-left');
  if (matchMedia('(min-width:900px)').matches) map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

  // Prisbrickor ritas som bilder: snabbt även med hundratals barer.
  map.on('styleimagemissing', e => {
    const [k, text, t] = e.id.split('|'); if (!/^[ps]$/.test(k)) return;
    const s = k === 's' ? 1.35 : 1, r = 3, cv = document.createElement('canvas'), x = cv.getContext('2d'), f = `700 ${13 * s}px "Familjen Grotesk",sans-serif`;
    x.font = f; const w = Math.ceil(x.measureText(text).width) + 15 * s, h = 23 * s, tip = 6 * s;
    cv.width = (w + 4) * r; cv.height = (h + tip + 4) * r; x.scale(r, r); x.translate(2, 2);
    const col = TONE[t] || TONE.none; x.beginPath(); x.roundRect(0, 0, w, h, h / 2); x.moveTo(w / 2 - 5 * s, h - .5); x.lineTo(w / 2, h + tip); x.lineTo(w / 2 + 5 * s, h - .5); x.closePath();
    x.lineWidth = 3; x.strokeStyle = k === 's' ? '#fff' : '#081519'; x.stroke(); x.fillStyle = col; x.fill();
    x.fillStyle = '#0a1a1f'; x.font = f; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, h / 2 + 1);
    if (!map.hasImage(e.id)) map.addImage(e.id, x.getImageData(0, 0, cv.width, cv.height), { pixelRatio: r });
  });
  map.on('click', e => {
    if (onTap(e.lngLat)) return;
    const { x, y } = e.point, hit = map.queryRenderedFeatures([[x - 12, y - 12], [x + 12, y + 12]], { layers: ['pills', 'dots', 'names'] });
    if (!hit.length) return onBar(null);
    const d = f => { const p = map.project(f.geometry.coordinates); return Math.hypot(p.x - x, p.y - y) - (f.layer.id === 'pills' ? 14 : 0); };
    onBar(hit.sort((a, b) => d(a) - d(b))[0].properties.id);
  });
  for (const l of ['pills', 'dots']) { map.on('mouseenter', l, () => { map.getCanvas().style.cursor = 'pointer'; }); map.on('mouseleave', l, () => { map.getCanvas().style.cursor = ''; }); }
  await new Promise(r => map.once('style.load', r));
  const get = n => fetch(`data/map/${n}.json`).then(r => r.json()).then(d => map.getSource(n).setData(d)).catch(e => console.warn('karta', n, e));
  const base = Promise.all(['water', 'green', 'major'].map(get)).then(() => { ['minor', 'rail', 'buildings', 'paths'].forEach(get); });

  const quiet = matchMedia('(prefers-reduced-motion:reduce)');
  // Ytan mellan filterraden och panelen. Räknas på panelens mål-läge, inte mitt i animationen.
  const pad = () => {
    if (innerWidth >= 900) return { top: 130, bottom: 50, left: 60, right: 70 };
    const P = document.querySelector('#panel'), tabs = innerHeight - P.offsetTop - P.offsetHeight;
    return { top: 135, bottom: tabs + (P.dataset.snap === 'peek' ? 172 : P.offsetHeight * .58) + 15, left: 30, right: 30 };
  };
  return {
    map, base,
    bars(list) { map.getSource('bars').setData(FC(list.map(b => pt(b.lng, b.lat, { id: b.id, name: b.name, color: TONE[tone(b)], rank: b.beer ? b.beer.price - b.fame * 12 : 400 - b.fame * 12, ...(b.beer ? { pill: `p|${b.beer.price} kr|${tone(b)}` } : {}) })))); },
    select(b) { map.getSource('sel').setData(FC(b ? [pt(b.lng, b.lat, { pill: `s|${b.beer ? b.beer.price + ' kr' : 'Pris saknas'}|${tone(b)}` })] : [])); },
    fly(b, zoom = 15.6) { const p = pad(); map.easeTo({ center: [b.lng, b.lat], zoom: Math.max(map.getZoom(), zoom), offset: [(p.left - p.right) / 2, (p.top - p.bottom) / 2], duration: quiet.matches ? 0 : 700 }); },
    fit(list) { if (!list.length) return; const bb = new maplibregl.LngLatBounds(); list.forEach(b => bb.extend([b.lng, b.lat])); map.fitBounds(bb, { padding: pad(), maxZoom: 15.5, duration: quiet.matches ? 0 : 700 }); },
    me(p, radius) {
      map.getSource('me').setData(FC(p ? [pt(p.lng, p.lat)] : []));
      const ring = []; if (p && radius) for (let i = 0; i <= 72; i++) { const a = i / 36 * Math.PI; ring.push([p.lng + Math.cos(a) * radius / (111320 * Math.cos(p.lat * Math.PI / 180)), p.lat + Math.sin(a) * radius / 111320]); }
      map.getSource('radius').setData(FC(ring.length ? [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }] : []));
      return ring.map(([lng, lat]) => ({ lng, lat }));
    },
  };
}
