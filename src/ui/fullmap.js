import { inRepairBay } from '../gameplay/vehicle-condition.js';
import { createGuide } from './route-guide.js';
import { trapFocus } from './focus.js';
// Full-screen pause map (M, or click the minimap). Drawn from the baked OpenStreetMap corridor in
// assets/osm/ (frame: x = metres north toward the Ganga, z = metres east).
// Static layers are painted once into an overview canvas plus lazily rendered detail tiles; labels,
// the player, police and the waypoint are drawn live on top.
// The default world is a compressed ~3 km corridor, so positions are mapped onto the real road:
// z goes piecewise-linearly between zone anchors along the real centreline, x is the offset
// across the road (+ = river side). With ?map=real the world is already real and the map is 1:1.
import * as THREE from 'three';
import { isIOS } from '../core/settings.js';
import * as C from '../core/config.js';
import { viewportPoint, viewportSize } from '../core/game-viewport.js';
import { streetKey, loadOSM } from '../realmap/data.js';
import { placeName, capitals } from '../realmap/place-names.js';

// compressed z -> a real point on the JP Ganga Path (projected onto the OSM centreline at load)
const ANCHORS = [
  [-C.ZEND, 3608, -4457],   // Digha Golambar, where JP Setu leaves the road
  [-1080, 2763, -3456],     // Kurji (Holy Family Hospital, Kurji mosque)
  [-820, 1433, -1997],      // LCT Ghat (not tagged in OSM: approximate)
  [-600, 395, 292],         // Collectorate Ghat (held just west of Gandhi Maidan to keep the order)
  [-200, 372, 592],         // Gandhi Maidan
  [90, 301, 2026],          // PMCH
  [380, 247, 3288],         // Gandhi Ghat · NIT
  [C.SETU_Z, -728, 6292],   // Mahatma Gandhi Setu passes overhead
];
// bridge chains (OSM geometry) used when the player is on a bridge in the compressed world
const JP_SETU = [3506, -4512, 3620, -4422, 7345, -1744, 7384, -1732, 7437, -1726, 7558, -1743, 7632, -1749, 7674, -1743, 7710, -1730, 7757, -1702, 7883, -1591, 7955, -1536];
const ATAL = [3327, -4604, 2269, -4652, 1578, -4239, 1125, -3940, 624, -3625, 190, -3368, -356, -3021, -870, -2679, -1357, -2372, -1893, -2024, -2218, -1432];
const G_SETU = [-1623, 5821, -1205, 6040, -873, 6219, -700, 6305, 857, 7049, 3061, 8105, 4286, 8688];

// Places people steer by that OpenStreetMap has no name for: [name, x, z, zoom at which it appears]
const LANDMARKS = [
  ['Kurji Chowk', 2071, -3060, .1], ['Digha Golambar', 3492, -4327, .1], ['Gate No. 93', 2806, -4383, .22],
  ['Gate No. 83', 2518, -3710, .6], ['Gate No. 86', 2677, -3979, .6], ['Gate No. 88', 2709, -4067, .6], ['Gate No. 90', 2754, -4190, .6],
  ['Gate No. 92', 2790, -4302, .9], ['Gate No. 94', 2829, -4453, .9], ['Gate No. 95', 2837, -4494, .9], ['Gate No. 96', 2847, -4570, .6],
];
// Names mappers typed for themselves or for fun, and names that need one spelling in one script
const NOT_PLACES = /^(ground|mandir|carpenter shop|alternate ground|82 run bouncer ground|michael's (tt coat|ka jungle)|homeopathy man|chemitry ground|gyan ganga|swimming pool|school grounds|उद्यान|अरविंद रेसीडेंसी|अशोक रेजीडेंसी)$|medical$|stores?$/i;

const ZONE_LABELS = [
  ['DIGHA', 2905, -5060], ['KURJI', 2380, -3720], ['LCT GHAT', 1180, -2120], ['GOLGHAR', -20, -110],
  ['GANDHI MAIDAN', -300, 508], ['COLLECTORATE', 250, 860], ['PMCH', 40, 2030], ['GANDHI GHAT · NIT', -30, 3260], ['GAI GHAT', -1467, 5780],
];

const PAL = {
  land: '#161b22', water: '#163a58', waterDeep: '#12304a', sand: '#3a3528', wild: '#19231d', park: '#1b2f22', pitch: '#20372a',
  farm: '#1e2419', campus: '#1c1f28', cemetery: '#1c271f', bld: '#272d38', bldEdge: '#343c49',
  casing: '#0b0e13', streets: ['#a3a9b2', '#838b97', '#69717e', '#4a525e', '#383f4a', '#353c47'],
  jp: '#ffb04a', jpCase: '#2c1b05', link: '#c98a3c', bridge: '#e8ebef', rail: '#a7afb9', metro: '#e0524f',
  wp: '#c77dff', police: ['#2e8cff', '#ef4f4d'],
};
const LAND_RGB = [PAL.land, PAL.water, PAL.sand, PAL.wild, PAL.park, PAL.pitch, PAL.farm, PAL.campus, PAL.cemetery]
  .map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
const LEVELS = [{ mpp: 6 }, { mpp: 1.6 }, { mpp: 0.45 }];   // 0 = whole-map overview, 1-2 = 512 px tiles
const TILE = 512, MAX_TILES = 72;
const SW = [17, 13, 10, 7, 5, 4];                                // street widths in metres by class
const SMIN = [[1.6, 1.2, 1, .55, 0, 0], [3, 2.4, 2, 1.3, .8, .6], [4.5, 3.6, 3, 2.2, 1.5, 1.1]];

function decodeDm(flat) {   // decimetre deltas -> Float32Array [x, z, x, z ...] in metres
  const out = new Float32Array(flat.length); let x = 0, z = 0;
  for (let i = 0; i < flat.length; i += 2) { x += flat[i]; z += flat[i + 1]; out[i] = x / 10; out[i + 1] = z / 10; }
  return out;
}
function bbox(p) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return [x0, z0, x1, z1]; }
class Grid {
  constructor(cell = 400) { this.cell = cell; this.m = new Map(); this.stamp = 0; }
  add(item, b) {
    const c = this.cell; item._s = 0;
    for (let i = Math.floor(b[0] / c); i <= Math.floor(b[2] / c); i++) for (let j = Math.floor(b[1] / c); j <= Math.floor(b[3] / c); j++) {
      const k = i * 4096 + j; let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(item);
    }
  }
  query(x0, z0, x1, z1, out = []) {
    const c = this.cell, s = ++this.stamp;
    for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
      const a = this.m.get(i * 4096 + j); if (!a) continue;
      for (const it of a) if (it._s !== s) { it._s = s; out.push(it); }
    }
    return out;
  }
}
// polyline helpers on flat [x, z, ...] arrays
const onLine = (p, q) => {
  for (let i = 2; i < p.length; i += 2) {
    const x = p[i - 2], z = p[i - 1], dx = p[i] - x, dz = p[i + 1] - z, t = Math.max(0, Math.min(1, ((q.x - x) * dx + (q.z - z) * dz) / (dx * dx + dz * dz || 1)));
    if (Math.hypot(x + dx * t - q.x, z + dz * t - q.z) < 4) return true;
  }
  return false;
};
function chainLen(p) { const L = [0]; for (let i = 2; i < p.length; i += 2) L.push(L.at(-1) + Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])); return L; }
function alongChain(p, L, d) {
  d = Math.max(0, Math.min(L.at(-1), d));
  let i = 1; while (i < L.length - 1 && L[i] < d) i++;
  const t = (d - L[i - 1]) / ((L[i] - L[i - 1]) || 1);
  const ax = p[i * 2 - 2], az = p[i * 2 - 1], bx = p[i * 2], bz = p[i * 2 + 1];
  return { x: ax + (bx - ax) * t, z: az + (bz - az) * t, yaw: Math.atan2(bx - ax, bz - az) };
}
const fmtDist = (d) => d < 1000 ? `${Math.max(10, Math.round(d / 10) * 10)} m` : `${(d / 1000).toFixed(d < 10000 ? 1 : 0)} km`;

const CSS = `
#mapWrap{pointer-events:auto;cursor:pointer}
#fmap{position:fixed;inset:0;z-index:24;background:#0d1117;color:#fff;font-family:var(--body);user-select:none;-webkit-user-select:none;touch-action:none}
#fmap canvas{position:absolute;inset:0;width:100%;height:100%;cursor:crosshair}
#fmap canvas.drag{cursor:grabbing}
#fmap .fm-panel{position:absolute;background:var(--glass);border:1px solid var(--rim);border-radius:16px;box-shadow:var(--lit);backdrop-filter:var(--frost);-webkit-backdrop-filter:var(--frost)}
#fmap .fm-head{left:26px;top:22px;padding:16px 20px 13px}
#fmap .fm-kick{font:600 13px/1.2 var(--body);color:var(--mute)}
#fmap .fm-title{font:600 40px/.9 var(--disp);margin-top:5px}
#fmap .fm-title span{color:var(--mute);font-weight:400;font-size:21px}
#fmap .fm-sub{font:500 14px/1.3 var(--body);color:#dbe4eb;margin-top:4px}
#fmap .fm-sub b{color:#fff}
#fmap .fm-note{font:500 12.5px/1.4 var(--body);color:var(--mute);margin-top:4px;max-width:330px}
#fmap button{font:600 14px/1.2 var(--body);color:var(--ink);background:var(--glass);border:1px solid var(--rim);box-shadow:var(--lit);backdrop-filter:var(--frost);-webkit-backdrop-filter:var(--frost);padding:12px 16px 9px;cursor:pointer;border-radius:12px}
#fmap button:hover{background:rgba(255,255,255,.94);color:#0c151c}
#fmap button:focus-visible{outline:2px solid #fff;outline-offset:2px}
#fmap button b{display:inline-block;margin-left:8px;padding:2px 6px 0;border:1px solid currentColor;opacity:.65;border-radius:5px;font-size:11px}
#fmap .fm-close{position:absolute;right:26px;top:22px}
#fmap .fm-compass{right:26px;top:80px;width:54px;height:54px;border-radius:50%;display:grid;place-items:center}
#fmap .fm-tools{position:absolute;left:26px;bottom:24px;display:flex;gap:6px;flex-wrap:wrap}
#fmap .fm-tools .z{width:36px;padding:12px 0 9px;font-size:16px}
#fmap .fm-tools .fm-travel{background:rgba(255,255,255,.94);color:#0c151c}
#fmap .fm-say{flex-basis:100%;width:0;min-width:100%;font:600 14px/1.3 var(--body);color:#ffd7a8;text-shadow:0 1px 3px #000,0 0 8px #0b0e13}
#fmap .fm-say:empty{display:none}
#fmap .fm-legend{right:26px;bottom:44px;padding:16px 18px 12px;font:500 13px/1.2 var(--body);color:#dbe4eb;display:grid;grid-template-columns:auto auto;gap:6px 18px}
#fmap .fm-legend div{display:flex;align-items:center;gap:9px;white-space:nowrap}
#fmap .fm-legend h4{grid-column:1/-1;margin:0 0 2px;font:500 22px/1 var(--disp);color:#fff}
#fmap .sw{width:24px;height:9px;flex:none;border-radius:1px}
#fmap .sw.line{height:5px;box-shadow:0 0 0 1.5px #0b0e13}
#fmap .sw.dot{width:11px;height:11px;border-radius:50%;margin:0 6px 0 7px}
#fmap .fm-credit{position:absolute;right:26px;bottom:18px;font:500 11px var(--body);color:#a3b1bd}
#fmap .fm-credit a{color:#9fb0c2;text-decoration:none}
#fmap .fm-keys{position:absolute;left:50%;top:22px;padding:12px 18px 9px;background:var(--glass);border:1px solid var(--rim);border-radius:12px;backdrop-filter:var(--frost);-webkit-backdrop-filter:var(--frost);transform:translateX(-50%);font:500 13px var(--body);color:var(--mute);white-space:nowrap}
#fmap .fm-keys b{color:#fff}
#fmap .fm-touch{display:none}
#fmap .fm-load{position:absolute;inset:0;display:grid;place-items:center;font:500 26px var(--disp);color:var(--mute)}
#wpDist{position:absolute;left:236px;bottom:30px;padding:10px 14px 6px;background:var(--glass-hud);border-radius:12px;box-shadow:inset 0 0 0 1px var(--rim);font:600 24px/1 var(--disp)}
#wpDist small{display:block;font:600 12px/1.2 var(--body);color:${PAL.wp};margin-bottom:2px}
/* The centred key hints need about 620px between the place card and Close: wrap them there on narrower windows. */
@media (max-width:1300px){
  #fmap .fm-keys{left:360px;right:150px;width:fit-content;margin:auto;transform:none;white-space:normal;text-align:center;line-height:1.7}
  #fmap .fm-credit{bottom:6px}
}
@media (max-width:920px){
  #fmap .fm-legend{bottom:72px}
  #fmap .fm-credit{font-size:10px}
}
@media (max-width:740px), (max-height:520px){
  #fmap{--ml:calc(10px + var(--safe-left));--mr:calc(10px + var(--safe-right));--mt:calc(10px + var(--safe-top));--mb:calc(10px + var(--safe-bottom))}
  #fmap .fm-head{left:var(--ml);max-width:calc(100% - 92px - var(--ml) - var(--mr));top:var(--mt);padding:7px 12px 5px}
  #fmap .fm-title{font-size:20px;margin-top:2px}
  #fmap .fm-kick,#fmap .fm-title span,#fmap .fm-note,#fmap .fm-keys,#fmap .fm-legend,#fmap button b{display:none}
  #fmap .fm-close{right:var(--mr);top:var(--mt);min-height:44px}
  #fmap .fm-compass{right:var(--mr);top:calc(52px + var(--mt));width:40px;height:40px}
  #fmap .fm-tools{left:var(--ml);right:var(--mr);bottom:calc(25px + var(--mb));gap:4px}
  #fmap .fm-tools button{min-height:44px;padding:8px 10px 6px;font-size:12px}
  #fmap .fm-tools .z{width:44px;font-size:18px}
  #fmap .fm-credit{left:var(--ml);right:var(--mr);bottom:var(--mb);padding:0;font-size:min(10px,calc(var(--game-width) * .0144));background:transparent}
  body.touch #fmap .fm-touch{display:block;margin-top:3px;color:#c9d3df;font-size:12px}
}
`;
const HTML = `
<canvas></canvas>
<div class="fm-load hidden">Loading map…</div>
<div class="fm-panel fm-head"><div class="fm-kick">Paused · Map</div><div class="fm-title">PATNA <span>J.P. Ganga Path · Marine Drive</span></div>
  <div class="fm-sub">Near <b class="fm-zone"></b><span class="fm-wp"></span></div><div class="fm-note"></div>
  <div class="fm-touch">Drag to pan · Pinch to zoom · Tap to pin</div></div>
<button class="fm-close" data-a="close">Close<b>M</b></button>
<div class="fm-panel fm-compass" title="North"><svg width="40" height="40" viewBox="-20 -20 40 40"><path d="M0-15 6 4 0 0-6 4Z" fill="#fff"/><path d="M0 15 6 4 0 0-6 4Z" fill="#3a4350"/><text y="-4" x="0" font-size="0">N</text></svg></div>
<div class="fm-tools"><div class="fm-say" role="status"></div><button data-a="travel" class="fm-travel" hidden>Travel there<b>T</b></button><button data-a="me">Centre on me<b>C</b></button><button class="z" data-a="in" aria-label="Zoom in">+</button><button class="z" data-a="out" aria-label="Zoom out">−</button><button data-a="repair">Auto repair</button><button data-a="clear" class="fm-clear">Clear waypoint<b>⌫</b></button></div>
<div class="fm-keys"><b>Drag</b> pan · <b>Wheel</b> zoom · <b>Click</b> set waypoint · <b>Right-click</b> clear · <b>Esc</b> resume</div>
<div class="fm-panel fm-legend">
  <h4>Legend</h4>
  <div><span class="sw line" style="background:${PAL.jp}"></span>Ganga Path · Atal Path</div>
  <div><span class="sw line" style="background:${PAL.bridge}"></span>Bridge · flyover</div>
  <div><span class="sw line" style="background:${PAL.streets[0]}"></span>Main road</div>
  <div><span class="sw line" style="background:${PAL.streets[3]}"></span>Street</div>
  <div class="fm-flood hidden"><span class="sw line" style="background:#fb765f"></span>Flooded road</div>
  <div><span class="sw line" style="background:repeating-linear-gradient(90deg,${PAL.rail} 0 5px,#0b0e13 5px 9px)"></span>Railway</div>
  <div><span class="sw line" style="background:repeating-linear-gradient(90deg,${PAL.metro} 0 5px,#0b0e13 5px 9px)"></span>Metro</div>
  <div><span class="sw" style="background:${PAL.water}"></span>River Ganga</div>
  <div><span class="sw" style="background:${PAL.sand}"></span>Sandbank · diara</div>
  <div><span class="sw" style="background:${PAL.park}"></span>Park · ground</div>
  <div><span class="sw" style="background:${PAL.bldEdge}"></span>Buildings</div>
  <div><svg width="24" height="14" viewBox="-12 -7 24 14"><path d="M0-6 5 6 0 3-5 6Z" fill="#fff" stroke="#000"/></svg>You</div>
  <div><span class="sw dot" style="background:${PAL.wp}"></span>Waypoint</div>
  <div><span class="sw dot" style="background:linear-gradient(90deg,${PAL.police[0]} 50%,${PAL.police[1]} 50%)"></span>Police patrol</div>
  <div><svg width="24" height="16" viewBox="-14 -12 28 25"><path d="M0-11 9-7.500 9 1C8 8 0 12 0 12S-8 8-9 1L-9-7.500Z" fill="#1d5fd6" stroke="#fff" stroke-width="2"/></svg>Police station</div>
  <div><span class="sw dot" style="background:#e9c27a;border:2px solid #0b0e13"></span>Ghat · landmark</div>
</div>
<div class="fm-credit">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · Overture Maps · Microsoft Building Footprints · Google Open Buildings · ODbL · Heights © Google (CC BY 4.0)</div>`;

export function createFullMap({ real, police, living, world, scene, hud, getFocus, getPolice = () => [], onPause = () => {} }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  const root = document.createElement('div'); root.id = 'fmap'; root.className = 'hidden'; root.innerHTML = HTML;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const canvas = $('canvas'), g = canvas.getContext('2d');
  const wpEl = document.createElement('div'); wpEl.id = 'wpDist'; wpEl.className = 'hidden';
  (document.getElementById('hud') || document.body).appendChild(wpEl);
  const where = world.location, corridor = !real || !!where?.corridor;
  const city = real && world.osm?.district && world.streets;
  if (city) $('.fm-title span').textContent = 'City map';
  else if (where) { $('.fm-title').firstChild.textContent = 'PATNA '; $('.fm-title span').textContent = `${where.subtitle} · ${where.name}`; }
  $('.fm-note').textContent = city ? 'Zoom in for local streets and building outlines.' : real ? 'Real scale: the drive is laid on the actual road.'
    : 'Compact drive: your position is mapped onto the real 12 km route between Digha and Gai Ghat.';

  const M = { open: false, waypoint: null, route: null, travel: null };   // travel: ui/fast-travel.js, set by main.js
  const guide = real && police ? createGuide(police, living, world) : null;
  let D = null, loading = null, dirty = true, W = 0, H = 0, dpr = 1;
  const view = { cx: 0, cz: 0, k: 0.2 };
  const tiles = new Map();

  // ------------------------------------------------------------ data
  // The OSM files are fetched in the background. The city is decoded and painted a little per frame once the drive has
  // settled, so that the first M shows the map at once. Opened before that, the rest is done behind "Loading map…".
  let osmP = null;
  const fetchOSM = () => (osmP ||= world.osm ? Promise.resolve(world.osm) : loadOSM());
  function load() {
    if (loading) return loading;
    loading = (async () => {
      const osm = await fetchOSM();
      D = await spread(prepare(osm.district ? { ...osm, buildings: await osm.mapBuildings() } : osm));
      dirty = true;
    })().catch((e) => { console.error('[fullmap]', e); D = null; loading = null; osmP = null; });
    return loading;
  }
  if (!real && !isIOS) setTimeout(() => fetchOSM().catch(() => { osmP = null; }), 2500);

  // Runs a job that yields between small pieces of work: a sliver of each frame in play, most of it while the map waits.
  let hurry = 0;
  async function spread(job) {
    for (;;) {
      const until = performance.now() + (M.open || hurry ? 24 : 1.2);
      do { const piece = job.next(); if (piece.done) return piece.value; } while (performance.now() < until);
      await new Promise((next) => requestAnimationFrame(next));
    }
  }

  function* prepare(osm) {
    const L = osm.land, d = { land: L }, src = L.img.data;
    d.X0 = L.x0; d.X1 = L.x1; d.Z0 = L.z0; d.Z1 = L.z1;
    d.classAt = (x, z) => { const col = Math.floor((z - L.z0) / L.cell), row = L.h - 1 - Math.floor((x - L.x0) / L.cell); return col < 0 || row < 0 || col >= L.w || row >= L.h ? 0 : src[row * L.w + col]; };
    // buildings
    d.bGrid = new Grid(300);
    // Keep the packed coordinates in one buffer. Index a district per entry,
    // instead of allocating an object and a typed array for every house.
    if (osm.buildings instanceof Int16Array) {
      const data = osm.buildings;
      for (let i=0; i<data.length;) {
        const x=data[i++]*500, z=data[i++]*500, count=data[i++], start=i;
        let x0=Infinity, z0=Infinity, x1=-Infinity, z1=-Infinity;
        for (let j=0;j<count;j++) {
          const n=data[i++];
          if (n<3 || i+2*n>data.length) throw Error('Invalid map footprint');
          for (let k=0;k<n;k++) {
            const a=x+data[i++]/10, b=z+data[i++]/10;
            x0=Math.min(x0,a); z0=Math.min(z0,b); x1=Math.max(x1,a); z1=Math.max(z1,b);
          }
        }
        d.bGrid.add({x,z,data,start,end:i},[x0,z0,x1,z1]);
        yield;
      }
    } else for (const b of osm.buildings) { const p = decodeDm(b[3]); d.bGrid.add({ p }, bbox(p)); }
    // streets
    d.sGrid = new Grid(400); d.named = [];
    const junctionStreets = new Set(osm.road.links.map(link => link.streetKey).filter(Boolean));
    d.waterEdges = [];
    if (city) for (const road of city) {
      const p = Float32Array.from(road.pts.flat());
      const it = {p, cls:road.cls, br:+!!road.br, n:road.name, width:road.w};
      d.sGrid.add(it,bbox(p));
      if (it.n && p.length>=4) d.named.push(it);
      yield;
      if (road.br || road.cls>4) continue;
      // Cache bank crossings only. Check current water depth again when the map opens.
      for (let i=2;i<p.length;i+=2) {
        const x=p[i-2],z=p[i-1],dx=p[i]-x,dz=p[i+1]-z;
        const n=Math.ceil(Math.hypot(dx,dz)/5);
        for (let j=0;j<n;j++) {
          const a=x+dx*(j+.5)/n,b=z+dz*(j+.5)/n;
          if (d.classAt(a,b)===1) d.waterEdges.push([a,b,dx/n,dz/n]);
        }
      }
    } else for (const s of osm.streets) {
      const p = decodeDm(s[2]), it = { p, cls: s[0], br: s[1], n: s[3] };
      if (!junctionStreets.has(streetKey(s[2]))) d.sGrid.add(it, bbox(p));
      if (it.n && p.length >= 4) d.named.push(it);
    }
    // the Ganga Path itself, its ramps and the big bridges
    const road = osm.road;
    const flat = (c) => { const p = new Float32Array(c.x.length * 2); for (let i = 0; i < c.x.length; i++) { p[i * 2] = c.x[i]; p[i * 2 + 1] = c.z[i]; } return p; };
    d.jp = [flat(road.eb), flat(road.wb)];
    d.links = road.links.map((l) => ({ p: Float32Array.from(l.p), w: Math.max(6, (l.lanes || 1) * 3.5 + 1) }));
    d.linkWidths = new Map();
    for (const link of d.links) {
      if (!d.linkWidths.has(link.w)) d.linkWidths.set(link.w, []);
      d.linkWidths.get(link.w).push(link.p);
    }
    const jpTracks = osm.jpRail?.flat() || [];
    const trackIds = new Set(jpTracks.map(way => way.id));
    d.bridges = osm.bridges.filter(way => !trackIds.has(way.id)).concat(jpTracks.map(way => ({ ...way, k: 'rail' })))
      .map(b => ({ p: Float32Array.from(b.p), k: b.k, n: b.n || '', w: Math.max(8, (b.lanes || 2) * 3.5 + 3), metro: /red line|metro/i.test(b.n || '') }));
    // a culvert on a street that is drawn anyway would only be a white crumb on it
    for (const b of d.bridges) {
      const L = chainLen(b.p), len = L.at(-1); if (b.k !== 'road' || len > 80) continue;
      const a = alongChain(b.p, L, len * .2), e = alongChain(b.p, L, len * .8);
      b.short = d.sGrid.query(Math.min(a.x, e.x) - 4, Math.min(a.z, e.z) - 4, Math.max(a.x, e.x) + 4, Math.max(a.z, e.z) + 4).some((s) => onLine(s.p, a) && onLine(s.p, e));
    }
    d.landCanvas = yield* landImage(L, d, osm.buildings);
    // the J.P. Ganga Path overlays (centreline, compact-drive anchors, setu chains, road and river labels)
    // belong to the corridor locations; another place gets its streets, buildings and named places only
    if (corridor) {
    d.center = centreline(road);
    // compressed -> real anchors
    d.anchors = ANCHORS.map(([z, x, rz]) => [z, project(d.center, x, rz).s]);
    d.jpL = chainLen(JP_SETU); d.atalL = chainLen(ATAL); d.gsL = chainLen(G_SETU);
    d.gsCross = project({ ...chainAsCenter(G_SETU) }, ANCHORS.at(-1)[1], ANCHORS.at(-1)[2]).s;
    }
    d.labels = yield* buildLabels(osm, d);
    d.base = yield* overview(d);
    return d;
  }
  // Land cover image (column = z, row 0 = north: the map's own orientation). The OSM landcover has no
  // sand class here, so the Ganga's sandbanks and floodplain are inferred: untagged land reachable from
  // the water without crossing the Ganga Path embankment or built-up blocks, shaded by distance.
  function* landImage(L, d, buildings) {
    const w = L.w, h = L.h, src = L.img.data, n = w * h, cell = L.cell;
    const block = new Uint8Array(n);
    const mark = (x, z, r) => {
      const col = Math.floor((z - L.z0) / cell), row = h - 1 - Math.floor((x - L.x0) / cell);
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const rr = row + a, cc = col + b; if (rr >= 0 && cc >= 0 && rr < h && cc < w) block[rr * w + cc] = 1; }
    };
    for (const p of d.jp) for (let i = 0; i < p.length; i += 2) mark(p[i], p[i + 1], 1);
    if (buildings instanceof Int16Array) {
      for (const {data,start,end,x,z} of d.bGrid.query(d.X0,d.Z0,d.X1,d.Z1)) {
        for (let i=start;i<end;i+=1+2*data[i]) mark(x+data[i+1]/10,z+data[i+2]/10,2);
        yield;
      }
    } else for (const b of buildings) { const f = b[3]; mark(f[0] / 10, f[1] / 10, 2); }
    const BATCH = 16384, MAXD = 190, dist = new Uint16Array(n).fill(65535), q = new Int32Array(n);
    let qh = 0, qt = 0;
    // seed only from the river itself (big connected water bodies), not from city ponds and tanks
    const comp = new Int32Array(n);
    for (let i0 = 0, id = 0; i0 < n; i0++) {
      if (i0 % BATCH === 0) yield;
      if (src[i0] !== 1 || comp[i0]) continue;
      id++; let h0 = qt, t0 = qt; q[t0++] = i0; comp[i0] = id;
      while (h0 < t0) {
        if (h0 % BATCH === 0) yield;
        const i = q[h0++], r = (i / w) | 0, c = i - r * w;
        for (const j of [c > 0 ? i - 1 : -1, c < w - 1 ? i + 1 : -1, r > 0 ? i - w : -1, r < h - 1 ? i + w : -1]) if (j >= 0 && src[j] === 1 && !comp[j]) { comp[j] = id; q[t0++] = j; }
      }
      if (t0 - qt > 20000) { for (let k = qt; k < t0; k++) dist[q[k]] = 0; qt = t0; }
    }
    while (qh < qt) {
      if (qh % BATCH === 0) yield;
      const i = q[qh++], dd = dist[i] + 1; if (dd > MAXD) continue;
      const r = (i / w) | 0, c = i - r * w;
      if (c > 0) visit(i - 1, dd); if (c < w - 1) visit(i + 1, dd); if (r > 0) visit(i - w, dd); if (r < h - 1) visit(i + w, dd);
    }
    function visit(j, dd) { if (dist[j] !== 65535 || src[j] !== 0 || block[j]) return; dist[j] = dd; q[qt++] = j; }
    const lc = document.createElement('canvas'); lc.width = w; lc.height = h;
    const lg = lc.getContext('2d', { willReadFrequently: true }), id = lg.createImageData(w, h), o = id.data;
    const SAND = [74, 66, 47], FLOOD = [40, 44, 36], LAND = LAND_RGB[0];
    const shore = Array.from({ length: MAXD + 1 }, (_, far) => {
      const t = far / MAXD, a = t < .35 ? t / .35 : 1, b = t < .35 ? 0 : (t - .35) / .65;
      return a < 1 ? SAND.map((v, k) => v + (FLOOD[k] - v) * a * a) : FLOOD.map((v, k) => v + (LAND[k] - v) * b * b);
    });
    for (let i = 0; i < n; i++) {
      if (i % BATCH === 0) yield;
      const c = src[i] === 0 && dist[i] !== 65535 ? shore[Math.min(MAXD, dist[i])] : LAND_RGB[src[i]] || LAND;
      o[i * 4] = c[0]; o[i * 4 + 1] = c[1]; o[i * 4 + 2] = c[2]; o[i * 4 + 3] = 255;
    }
    lg.putImageData(id, 0, 0);
    return lc;
  }
  function chainAsCenter(p) {   // minimal centre-like object for project()
    const n = p.length / 2, c = { n, x: new Float64Array(n), z: new Float64Array(n), s: new Float64Array(n), tx: new Float64Array(n), tz: new Float64Array(n) };
    for (let i = 0; i < n; i++) { c.x[i] = p[i * 2]; c.z[i] = p[i * 2 + 1]; if (i) c.s[i] = c.s[i - 1] + Math.hypot(c.x[i] - c.x[i - 1], c.z[i] - c.z[i - 1]); }
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = c.x[b] - c.x[a], dz = c.z[b] - c.z[a], l = Math.hypot(dx, dz) || 1; c.tx[i] = dx / l; c.tz[i] = dz / l; }
    return c;
  }
  // median line between the two OSM carriageways, ~12 m samples, smoothed tangents
  function centreline(road) {
    const e = road.eb, w = road.wb, cell = 60, grid = new Map();
    for (let j = 0; j < w.x.length; j++) { const k = Math.floor(w.x[j] / cell) * 4096 + Math.floor(w.z[j] / cell); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(j); }
    const xs = [], zs = [];
    for (let i = 0; i < e.x.length; i += 3) {
      const ix = Math.floor(e.x[i] / cell), iz = Math.floor(e.z[i] / cell);
      let bj = -1, bd = 70 * 70;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of grid.get((ix + a) * 4096 + iz + b) || []) { const dd = (w.x[j] - e.x[i]) ** 2 + (w.z[j] - e.z[i]) ** 2; if (dd < bd) { bd = dd; bj = j; } }
      xs.push(bj >= 0 ? (e.x[i] + w.x[bj]) / 2 : e.x[i]); zs.push(bj >= 0 ? (e.z[i] + w.z[bj]) / 2 : e.z[i]);
    }
    const n = xs.length, c = { n, x: new Float64Array(n), z: new Float64Array(n), s: new Float64Array(n), tx: new Float64Array(n), tz: new Float64Array(n) };
    for (let i = 0; i < n; i++) { let sx = 0, sz = 0, m = 0; for (let k = -3; k <= 3; k++) { const j = i + k; if (j < 0 || j >= n) continue; sx += xs[j]; sz += zs[j]; m++; } c.x[i] = sx / m; c.z[i] = sz / m; }
    for (let i = 1; i < n; i++) c.s[i] = c.s[i - 1] + Math.hypot(c.x[i] - c.x[i - 1], c.z[i] - c.z[i - 1]);
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 6), b = Math.min(n - 1, i + 6), dx = c.x[b] - c.x[a], dz = c.z[b] - c.z[a], l = Math.hypot(dx, dz) || 1; c.tx[i] = dx / l; c.tz[i] = dz / l; }
    return c;
  }
  function project(c, x, z) {   // nearest point on a centre -> { s, u } (u = + river side / left of travel)
    let bi = 0, bd = Infinity;
    for (let i = 0; i < c.n; i++) { const dd = (c.x[i] - x) ** 2 + (c.z[i] - z) ** 2; if (dd < bd) { bd = dd; bi = i; } }
    const dx = x - c.x[bi], dz = z - c.z[bi];
    return { s: c.s[bi] + dx * c.tx[bi] + dz * c.tz[bi], u: dx * c.tz[bi] - dz * c.tx[bi] };
  }
  function centreAt(s, c = D.center) {
    s = Math.max(0, Math.min(c.s[c.n - 1], s));
    let lo = 0, hi = c.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c.s[m] <= s) lo = m; else hi = m; }
    const t = (s - c.s[lo]) / ((c.s[hi] - c.s[lo]) || 1), L = (a) => a[lo] + (a[hi] - a[lo]) * t;
    const tx = L(c.tx), tz = L(c.tz), l = Math.hypot(tx, tz) || 1;
    return { x: L(c.x), z: L(c.z), tx: tx / l, tz: tz / l };
  }
  const zToS = (z) => {
    const A = D.anchors;
    if (z <= A[0][0]) return A[0][1] + (z - A[0][0]);
    for (let i = 1; i < A.length; i++) if (z <= A[i][0]) return A[i - 1][1] + (A[i][1] - A[i - 1][1]) * (z - A[i - 1][0]) / (A[i][0] - A[i - 1][0]);
    return A.at(-1)[1] + (z - A.at(-1)[0]);
  };
  const sToZ = (s) => {
    const A = D.anchors;
    if (s <= A[0][1]) return A[0][0] + (s - A[0][1]);
    for (let i = 1; i < A.length; i++) if (s <= A[i][1]) return A[i - 1][0] + (A[i][0] - A[i - 1][0]) * (s - A[i - 1][1]) / (A[i][1] - A[i - 1][1]);
    return A.at(-1)[0] + (s - A.at(-1)[1]);
  };
  // game world -> real map coordinates (+ heading)
  function toReal(x, z, yaw = 0) {
    if (real) return { x, z, yaw };
    if (Math.abs(z + C.ZEND) < 26 && x > C.RING_OUT) { const p = alongChain(JP_SETU, D.jpL, (x - C.RING_OUT) / (C.JP_END - C.RING_OUT) * D.jpL.at(-1)); return { x: p.x, z: p.z, yaw: yaw - Math.PI / 2 + p.yaw }; }
    if (Math.abs(z + C.ZEND) < 26 && x < -C.RING_OUT) { const p = alongChain(ATAL, D.atalL, -x - C.RING_OUT); return { x: p.x, z: p.z, yaw: yaw + Math.PI / 2 + p.yaw }; }
    if (Math.abs(z - C.SETU_Z) < 26 && Math.abs(x) > 45) { const p = alongChain(G_SETU, D.gsL, D.gsCross + x); return { x: p.x, z: p.z, yaw: yaw - Math.PI / 2 + p.yaw }; }
    const c = centreAt(zToS(z));
    return { x: c.x + c.tz * x, z: c.z - c.tx * x, yaw: yaw + Math.atan2(c.tx, c.tz) };
  }
  // real map -> game world (for waypoints)
  function toGame(x, z) {
    if (real) return { x, z };
    const p = project(D.center, x, z);
    return { x: Math.max(-1800, Math.min(2600, p.u)), z: sToZ(p.s) };
  }

  // ------------------------------------------------------------ labels
  function* buildLabels(osm, d) {
    const out = [];
    const add = (o) => out.push(o);
    if (corridor) {
    for (const [t, x, z] of ZONE_LABELS) add({ t, x, z, kind: 'zone', pri: 0, kMin: 0 });
    // river names out on the water
    for (const s of [2600, 6000, 9600, 12900, 16200, 19500]) {
      const c = centreAt(s, d.center); let run = 0, found = null;
      for (let u = 40; u < 3000; u += 30) {
        const x = c.x + c.tz * u, z = c.z - c.tx * u;
        if (d.classAt(x, z) === 1) { if (++run === 12) { found = { x, z }; break; } } else run = 0;
      }
      if (found) add({ t: 'RIVER  GANGA', x: found.x, z: found.z, kind: 'river', pri: 1, kMin: 0, ang: -Math.atan2(c.tx, c.tz) });
    }
    // roads and bridges
    for (const s of [2000, 4300, 7900, 11300, 14600, 18000]) { const c = centreAt(s, d.center); add({ t: 'J.P. GANGA PATH', x: c.x - c.tz * 70, z: c.z + c.tx * 70, kind: 'road', pri: 1, kMin: .08, ang: -Math.atan2(c.tx, c.tz) }); }
    const mid = (p, L, f) => alongChain(p, L, L.at(-1) * f);
    for (const [t, x, z, kMin] of LANDMARKS) add({ t, x, z, kind: 'spot', pri: kMin < .3 ? 1.5 : 2.5, kMin });
    for (const [t, p, L, f] of [['JP SETU', JP_SETU, d.jpL, .55], ['JP SETU', JP_SETU, d.jpL, .1], ['JP SETU', JP_SETU, d.jpL, .3], ['JP SETU', JP_SETU, d.jpL, .8], ['MAHATMA GANDHI SETU', G_SETU, d.gsL, .6], ['ATAL PATH FLYOVER', ATAL, d.atalL, .45]]) {
      const m = mid(p, L, f); add({ t, x: m.x, z: m.z, kind: 'bridge', pri: 1, kMin: .05, ang: -m.yaw });
    }
    { const e = alongChain(JP_SETU, d.jpL, 1e9); add({ t: 'to Sonpur', x: e.x + 120, z: e.z + 80, kind: 'dir', pri: 2, kMin: .05 }); }
    { const e = alongChain(G_SETU, d.gsL, 1e9); add({ t: 'to Hajipur', x: e.x + 140, z: e.z + 60, kind: 'dir', pri: 2, kMin: .05 }); }
    }
    // ghats, neighbourhoods, landmarks
    add({ t: 'Biscomaun Bhavan', x: -314.5, z: 122, kind: 'poi', v: 'building', pri: 2, kMin: .22 });
    for (const p of osm.poi.ghats) if (!/entran|line/i.test(p.n)) add({ t: placeName(p.n), x: p.x, z: p.z, kind: 'ghat', pri: 2, kMin: .14 });
    const zones = corridor ? ZONE_LABELS.map(([t]) => t.toLowerCase()) : [];
    for (const p of osm.poi.places) if (!zones.includes(p.n.toLowerCase())) add({ t: placeName(p.n), x: p.x, z: p.z, kind: 'place', pri: 2, kMin: .12 });
    const westMaidan = new Map([
      ['SBI Regional Head Office','SBI Local Head Office'],
      ['Srikrishna Science Museum','Srikrishna Science Centre'],
    ]);
    const major = /museum|memorial|attraction|park|stadium|university|college|hospital|place_of_worship|cinema|police|bus_station|station|hotel/;
    const seen = new Set();
    for (const p of osm.poi.pois) {
      if (westMaidan.has(p.n)) {
        add({t:westMaidan.get(p.n), x:p.x, z:p.z, kind:'poi', v:p.v, pri:3, kMin:.45});
        continue;
      }
      const v = p.v || p.k; if (v === 'police' && world.policeStations) continue;   // drawn with their own badge
      if (!major.test(v) || p.n.length > 30 || seen.has(p.n)) continue;
      if (NOT_PLACES.test(p.n) || /blood bank|medical hall|clinic|pvt|store/i.test(p.n)) continue;
      seen.add(p.n);
      const big = /museum|memorial|attraction|park|stadium|university/.test(v);
      add({ t: placeName(p.n), x: p.x, z: p.z, kind: 'poi', v, pri: big ? 3 : 4, kMin: big ? .35 : .7 });
    }
    for (const s of d.named) {
      yield;
      // a long road carries its name all along, thinned out when drawn, a short one in its middle.
      // A name typed in small letters is a mapper's own description: the road's proper name goes
      // first, and so it does over the name of a flyover above it.
      const L = chainLen(s.p), len = L.at(-1), n = Math.max(1, Math.round(len / 140)), known = /[A-Z]/.test(s.n), t = known ? s.n : capitals(s.n);
      for (let i = 0; i < n; i++) {
        const m = alongChain(s.p, L, len * (i + .5) / n);
        add({ t, x: m.x, z: m.z, len, kind: 'street', pri: 3.5 + s.cls * .1 + (known && !/fly ?over|overbridge|underpass|ramp/i.test(t) ? 0 : .05), kMin: s.cls <= 1 ? .28 : s.cls === 2 ? .42 : .7, ang: -m.yaw });
      }
    }
    out.sort((a, b) => a.pri - b.pri);
    return out;
  }

  // ------------------------------------------------------------ static painting
  function* paint(D, c, zA, xTop, mpp, w, h, lvl) {
    c.setTransform(1 / mpp, 0, 0, 1 / mpp, -zA / mpp, xTop / mpp);   // draw (z, -x) in metres
    c.fillStyle = PAL.land; c.fillRect(zA, -xTop, w * mpp, h * mpp);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(D.landCanvas, D.Z0, -D.X1, D.Z1 - D.Z0, D.X1 - D.X0);
    if (lvl) drawBank(D, c, zA, xTop, mpp, w, h);
    const x0 = xTop - h * mpp - 60, x1 = xTop + 60, z0 = zA - 60, z1 = zA + w * mpp + 60;
    // buildings
    c.fillStyle = lvl === 0 ? '#252b35' : PAL.bld;
    if (lvl === 2) { c.lineWidth = mpp; c.strokeStyle = PAL.bldEdge; }
    c.beginPath();
    for (const b of D.bGrid.query(x0, z0, x1, z1)) {
      if (b.data) {
        const {data,start,end,x,z}=b;
        c.beginPath();
        for (let i=start;i<end;) {
          const n=data[i++], last=i+2*n;
          c.moveTo(z+data[i+1]/10,-x-data[i]/10);
          for (i+=2;i<last;i+=2) c.lineTo(z+data[i+1]/10,-x-data[i]/10);
          c.closePath();
        }
        c.fill();
        if (lvl===2) c.stroke();
        c.beginPath();
        yield;
      } else {
        const p=b.p;
        c.moveTo(p[1],-p[0]);
        for (let i=2;i<p.length;i+=2) c.lineTo(p[i+1],-p[i]);
        c.closePath();
      }
    }
    c.fill();
    if (lvl === 2) c.stroke();
    // streets: casings, then fills from minor to major; bridges after
    const streets = D.sGrid.query(x0, z0, x1, z1), mins = SMIN[lvl];
    const line = (p) => { c.moveTo(p[1], -p[0]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i + 1], -p[i]); };
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const br of [0, 1]) {
      for (const pass of [0, 1]) for (let cls = 5; cls >= 0; cls--) {
        if (!mins[cls]) continue;
        if (pass === 0 && lvl === 0 && cls > 2) continue;
        const widths = new Map();
        for (const s of streets) if (s.cls === cls && s.br === br) {
          const wpx = Math.max(mins[cls], (s.width || SW[cls]) / mpp);
          if (!widths.has(wpx)) widths.set(wpx,[]);
          widths.get(wpx).push(s.p);
        }
        for (const [wpx,paths] of widths) {
          c.beginPath();
          for (const p of paths) line(p);
          c.lineWidth = (pass === 0 ? wpx + (lvl ? 2.2 : 1.2) : wpx) * mpp;
          c.strokeStyle = pass === 0 ? PAL.casing : PAL.streets[cls]; c.stroke();
          yield;
        }
      }
      if (br === 0) drawJP(D, c, mpp, lvl, line);
    }
    // rails first, then major bridges / flyovers: the road of JP Setu runs on top of its tracks
    const roadsB = D.bridges.filter((b) => b.k === 'road' && !b.short), rails = D.bridges.filter((b) => b.k !== 'road');
    for (const b of rails) {
      const wpx = Math.max([1.6, 2.6, 3.4][lvl], 4 / mpp);
      c.beginPath(); line(b.p); c.lineCap = 'butt';
      c.setLineDash([]); c.lineWidth = (wpx + 1.5) * mpp; c.strokeStyle = PAL.casing; c.stroke();
      c.setLineDash([wpx * 2.2 * mpp, wpx * 1.6 * mpp]); c.lineWidth = wpx * mpp * .7; c.strokeStyle = b.metro ? PAL.metro : PAL.rail; c.stroke();
      c.setLineDash([]); c.lineCap = 'round';
    }
    for (const pass of [0, 1]) for (const b of roadsB) {
      const wpx = Math.max([2, 3.2, 4.4][lvl], b.w / mpp);
      c.beginPath(); line(b.p); c.lineWidth = (pass ? wpx : wpx + [1.4, 2.6, 3][lvl]) * mpp;
      c.strokeStyle = pass ? PAL.bridge : PAL.casing; c.stroke();
    }
  }
  // The land cover has 8 m cells, which show as steps along the river once the map is zoomed in. Where a tile has a
  // bank in it, the cells are smoothed into one line and the water is painted up to that.
  function drawBank(D, c, zA, xTop, mpp, w, h) {
    const L = D.land, cell = L.cell, src = L.img.data;
    const c0 = Math.floor((zA - L.z0) / cell) - 4, r0 = Math.floor((L.x1 - xTop) / cell) - 4;
    const cw = Math.ceil(w * mpp / cell) + 9, ch = Math.ceil(h * mpp / cell) + 9, n = cw * ch;
    let field = new Float32Array(n), wet = 0;
    for (let r = 0; r < ch; r++) for (let q = 0; q < cw; q++) {
      const row = Math.max(0, Math.min(L.h - 1, r0 + r)), col = Math.max(0, Math.min(L.w - 1, c0 + q));
      if (src[row * L.w + col] === 1) { field[r * cw + q] = 1; wet++; }
    }
    if (!wet || wet === n) return;
    // the dry cells next to the water lend it their colour, so no blue is left outside the line
    const patch = D.landCanvas.getContext('2d').getImageData(c0, r0, cw, ch), o = patch.data, dry = Uint8Array.from(field, (v) => (v ? 0 : 1));
    for (let pass = 0; pass < 4; pass++) {
      const was = dry.slice();
      for (let r = 1; r < ch - 1; r++) for (let q = 1; q < cw - 1; q++) {
        const i = r * cw + q; if (was[i]) continue;
        for (const j of [i - 1, i + 1, i - cw, i + cw]) if (was[j]) { o.copyWithin(i * 4, j * 4, j * 4 + 4); dry[i] = 1; break; }
      }
    }
    for (let pass = 0; pass < 2; pass++) for (const step of [1, cw]) {
      const next = field.slice();
      for (let i = step; i < n - step; i++) next[i] = field[i] * .5 + (field[i - step] + field[i + step]) * .25;
      field = next;
    }
    const land = document.createElement('canvas'), water = document.createElement('canvas');
    land.width = cw; land.height = ch; land.getContext('2d').putImageData(patch, 0, 0);
    water.width = w; water.height = h;
    const wg = water.getContext('2d'), image = wg.createImageData(w, h), a = image.data, [R, G, B] = LAND_RGB[1], sharp = 26 / mpp;
    for (let y = 0; y < h; y++) {
      const v = (L.x1 - xTop + (y + .5) * mpp) / cell - r0 - .5, r = Math.floor(v), fy = v - r;
      for (let x = 0; x < w; x++) {
        const u = (zA - L.z0 + (x + .5) * mpp) / cell - c0 - .5, q = Math.floor(u), fx = u - q, i = r * cw + q;
        const top = field[i] + (field[i + 1] - field[i]) * fx, low = field[i + cw] + (field[i + cw + 1] - field[i + cw]) * fx;
        const on = (top + (low - top) * fy - .5) * sharp + .5;
        if (on <= 0) continue;
        const k = (y * w + x) * 4;
        a[k] = R; a[k + 1] = G; a[k + 2] = B; a[k + 3] = on < 1 ? on * 255 : 255;
      }
    }
    wg.putImageData(image, 0, 0);
    const z = L.z0 + c0 * cell, x = -(L.x1 - r0 * cell);
    c.drawImage(land, z, x, cw * cell, ch * cell);
    c.drawImage(water, zA, -xTop, w * mpp, h * mpp);
  }
  function drawJP(D, c, mpp, lvl, line) {
    for (const pass of [0, 1]) {
      c.strokeStyle = pass ? PAL.link : PAL.jpCase;
      for (const [metres, paths] of D.linkWidths) {
        const width = Math.max([0, 1.6, 2.4][lvl] * mpp, metres);
        c.beginPath();
        for (const path of paths) line(path);
        c.lineWidth = width + (pass ? 0 : 2 * mpp); c.stroke();
      }
    }
    for (const pass of [0, 1]) {
      const wpx = Math.max([2.4, 3.4, 4.2][lvl], 11 / mpp);
      c.beginPath(); for (const p of D.jp) line(p);
      c.lineWidth = (pass ? wpx : wpx + [1.6, 2.6, 3][lvl]) * mpp; c.strokeStyle = pass ? PAL.jp : PAL.jpCase; c.stroke();
    }
  }
  function* overview(D) {
    const mpp = LEVELS[0].mpp, w = Math.ceil((D.Z1 - D.Z0) / mpp), h = Math.ceil((D.X1 - D.X0) / mpp);
    const b = document.createElement('canvas'); b.width = w; b.height = h;
    yield* paint(D, b.getContext('2d'), D.Z0, D.X1, mpp, w, h, 0);
    return b;
  }
  function tile(lvl, i, j) {
    const key = lvl * 1e6 + i * 1000 + j; let t = tiles.get(key);
    if (t) { tiles.delete(key); tiles.set(key, t); return t; }   // LRU touch
    return null;
  }
  function makeTile(lvl, i, j) {
    const mpp = LEVELS[lvl].mpp, T = TILE * mpp, cv = document.createElement('canvas'); cv.width = cv.height = TILE;
    const job = paint(D, cv.getContext('2d'), D.Z0 + i * T, D.X1 - j * T, mpp, TILE, TILE, lvl);
    while (!job.next().done);
    tiles.set(lvl * 1e6 + i * 1000 + j, cv);
    while (tiles.size > MAX_TILES) tiles.delete(tiles.keys().next().value);
  }

  // ------------------------------------------------------------ view + drawing
  const sx = (z) => (z - view.cz) * view.k + W / 2, sy = (x) => (view.cx - x) * view.k + H / 2;
  const unX = (py) => view.cx - (py - H / 2) / view.k, unZ = (px) => view.cz + (px - W / 2) / view.k;
  const kMin = () => D ? Math.min(W / (D.Z1 - D.Z0), H / (D.X1 - D.X0)) : .05, K_MAX = 4;
  // How far past the south-east corner the view may go, so that somebody standing there is not behind the legend.
  const over = { right: 0, down: 0 };
  function clampView() {
    if (!D) return;
    view.k = Math.max(kMin(), Math.min(K_MAX, view.k));
    const hz = W / 2 / view.k, hx = H / 2 / view.k, oz = over.right / view.k, ox = over.down / view.k;
    view.cz = (D.Z1 - D.Z0) < hz * 2 ? (D.Z0 + D.Z1) / 2 : Math.max(D.Z0 + hz, Math.min(D.Z1 - hz + oz, view.cz));
    view.cx = (D.X1 - D.X0) < hx * 2 ? (D.X0 + D.X1) / 2 : Math.max(D.X0 + hx - ox, Math.min(D.X1 - hx, view.cx));
  }
  function zoomAt(f, px = W / 2, py = H / 2) {
    const x = unX(py), z = unZ(px);
    view.k *= f; clampView();
    view.cz = z - (px - W / 2) / view.k; view.cx = x + (py - H / 2) / view.k; clampView(); dirty = true;
  }
  function player() { const f = getFocus(); return toReal(f.x, f.z, f.yaw || 0); }
  function centreOnMe() {
    const p = player(), legend = $('.fm-legend');
    over.right = over.down = 0;
    view.cx = p.x; view.cz = p.z; clampView();
    if (D && legend.offsetWidth) {
      const right = sx(p.z) - legend.offsetLeft + 46, down = sy(p.x) - legend.offsetTop + 46;
      if (right > 0 && down > 0) {
        if (right < down) over.right = right; else over.down = down;
        view.cx = p.x; view.cz = p.z; clampView();
      }
    }
    dirty = true;
  }
  function resize() {
    const { width, height } = viewportSize();
    const scale = Math.min(matchMedia('(pointer: coarse)').matches ? 1.5 : 2, devicePixelRatio || 1);
    if (width === W && height === H && scale === dpr) return;
    dpr = scale; W = width; H = height;
    resetPointers();
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); dirty = true; clampView();
    layout();
  }
  // Where the panels stand, in the map's own pixels: names keep out from under them and the scale sits on the buttons.
  const scaleAt = { x: 28, y: 0 };
  let panels = [];
  function layout() {
    const tools = $('.fm-tools');
    scaleAt.x = tools.offsetLeft + 2; scaleAt.y = tools.offsetTop - 15;
    panels = ['.fm-head', '.fm-close', '.fm-compass', '.fm-keys', '.fm-legend', '.fm-tools', '.fm-credit'].flatMap((s) => {
      const e = $(s); if (!e.offsetWidth) return [];
      const x = e.offsetLeft - (s === '.fm-keys' && getComputedStyle(e).transform !== 'none' ? e.offsetWidth / 2 : 0);
      return [[x - 4, e.offsetTop - 4, x + e.offsetWidth + 4, e.offsetTop + e.offsetHeight + 4]];
    });
    panels.push([scaleAt.x - 8, scaleAt.y - 22, scaleAt.x + 190, scaleAt.y + 14]);
  }
  new ResizeObserver(() => { if (M.open) resize(); }).observe(document.body);

  let pending = [];
  function render() {
    if (!D) return;
    const k = view.k, devMpp = 1 / (k * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = PAL.land; g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(D.base, sx(D.Z0), sy(D.X1), (D.Z1 - D.Z0) * k, (D.X1 - D.X0) * k);
    const want = devMpp < 1.0 ? 2 : devMpp < 4.2 ? 1 : 0;
    pending = [];
    if (want) for (let lvl = 1; lvl <= want; lvl++) {
      const T = TILE * LEVELS[lvl].mpp;
      const i0 = Math.max(0, Math.floor((unZ(0) - D.Z0) / T)), i1 = Math.floor((unZ(W) - D.Z0) / T);
      const j0 = Math.max(0, Math.floor((D.X1 - unX(0)) / T)), j1 = Math.floor((D.X1 - unX(H)) / T);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const t = tile(lvl, i, j);
        if (!t) { if (lvl === want) pending.push([lvl, i, j]); else if (want === 2) pending.unshift([lvl, i, j]); continue; }
        const ax = Math.round(sx(D.Z0 + i * T)), bx = Math.round(sx(D.Z0 + (i + 1) * T)), ay = Math.round(sy(D.X1 - j * T)), by = Math.round(sy(D.X1 - (j + 1) * T));
        g.drawImage(t, ax, ay, bx - ax, by - ay);
      }
    }
    if (D.flooded?.length) {
      g.save(); g.beginPath();
      for (const [x,z,dx,dz] of D.flooded) {
        g.moveTo(sx(z-dz/2),sy(x-dx/2));
        g.lineTo(sx(z+dz/2),sy(x+dx/2));
      }
      g.strokeStyle='#fb765f'; g.lineWidth=Math.max(3,view.k*3); g.stroke(); g.restore();
    }
    if (M.waypoint && M.route) drawRoute(g, sx, sy);   // under the names: it runs along the roads that carry them
    nameMarkers();
    drawLabels();
    drawMarkers();
    drawScale();
    dirty = pending.length > 0;
  }
  function pumpTiles() {
    const t0 = performance.now();
    while (pending.length && performance.now() - t0 < 14) { const [l, i, j] = pending.shift(); if (!tile(l, i, j)) makeTile(l, i, j); dirty = true; }
  }

  const FONTS = {
    zone: ['800 13px system-ui,sans-serif', '#ffffff', '3px'], river: ['italic 700 15px Georgia,serif', '#7fb6df', '6px'],
    road: ['800 10.5px system-ui,sans-serif', '#ffc77a', '2.5px'], bridge: ['800 10.5px system-ui,sans-serif', '#f1f3f6', '2px'],
    dir: ['italic 600 11px system-ui,sans-serif', '#9fb0c2', '1px'], place: ['italic 600 11.5px system-ui,sans-serif', '#c3ccd8', '1px'],
    ghat: ['700 11px system-ui,sans-serif', '#e9c27a', '.5px'], poi: ['600 10.5px system-ui,sans-serif', '#d3d9e1', '0px'],
    spot: ['700 13px Hind,system-ui,sans-serif', '#ffffff', '.2px'],
    street: ['600 12.5px Hind,system-ui,sans-serif', '#d3dbe4', '.3px'],
  };
  const DOT = { ghat: '#e9c27a', hospital: '#ef6b6b', clinic: '#ef6b6b', park: '#5fbf7a', stadium: '#5fbf7a', college: '#7fb0ff', university: '#7fb0ff', place_of_worship: '#e9c27a', museum: '#c99cff', memorial: '#c99cff', attraction: '#c99cff', police: '#2e8cff' };
  function drawLabels() {
    const boxes = [...panels, ...markerBoxes()], k = view.k, same = [];
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    for (const L of D.labels) {
      if (k < L.kMin) continue;
      if (L.kind === 'zone' && k > 1.4) continue;   // close in, the landmarks carry the names
      const x = sx(L.z), y = sy(L.x);
      if (x < -200 || y < -60 || x > W + 200 || y > H + 60) continue;
      const [font, color, ls] = FONTS[L.kind];
      g.font = font; g.letterSpacing = ls;
      const tw = g.measureText(L.t).width, th = 14;
      let ang = L.ang || 0; if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
      const dot = L.kind === 'ghat' || L.kind === 'poi' || L.kind === 'spot';
      const ox = dot ? 8 + tw / 2 : 0;
      const c = Math.abs(Math.cos(ang)), s = Math.abs(Math.sin(ang));
      const bw = tw * c + th * s + 6, bh = tw * s + th * c + 4, cx0 = x + ox;
      const box = [cx0 - bw / 2 - (dot ? 10 : 0), y - bh / 2, cx0 + bw / 2, y + bh / 2];
      if (box[2] < 0 || box[0] > W || box[3] < 0 || box[1] > H) continue;
      if (boxes.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      if (L.len * k < tw * .8) continue;   // a name longer than its street
      if (L.kind === 'river' || L.kind === 'road' || L.kind === 'bridge' || L.kind === 'street') { const apart = L.kind === 'street' ? 300 : 520; if (same.some((o) => o.t === L.t && Math.hypot(o.x - x, o.y - y) < apart)) continue; }
      same.push({ t: L.t, x, y });
      boxes.push(box);
      if (dot) {
        g.beginPath(); g.arc(x, y, 3.6, 0, Math.PI * 2); g.fillStyle = DOT[L.v] || DOT[L.kind] || '#d3d9e1';
        g.lineWidth = 2; g.strokeStyle = '#0b0e13'; g.stroke(); g.fill();
      }
      g.save(); g.translate(cx0, y); g.rotate(ang);
      g.lineWidth = L.kind === 'zone' ? 4 : 3.2; g.strokeStyle = 'rgba(8,10,14,.92)'; g.strokeText(L.t, 0, 0);
      g.fillStyle = color; g.fillText(L.t, 0, 0);
      g.restore();
    }
    g.letterSpacing = '0px';
  }
  // the names and icons drawn over the labels: garages, the tower, the waypoint and the player
  function markerBoxes() {
    const p = player(), out = [[sx(p.z) - 18, sy(p.x) - 18, sx(p.z) + 18, sy(p.x) + 18]];
    const at = (place, l, t, r, b) => { const q = toReal(place.x, place.z), x = sx(q.z), y = sy(q.x); out.push([x + l, y + t, x + r, y + b]); };
    for (const place of [...garages, ...(world.policeStations || [])]) at(place, -12, -12, 12, 12);
    for (const name of names.values()) out.push(name.box);
    if (world.tower) at(world.tower.entrance, -13, -13, view.k > .12 ? 150 : 13, 13);
    if (M.waypoint) { const x = sx(M.waypoint.z), y = sy(M.waypoint.x); out.push([x - 28, y - 50, x + 28, y + 4]); }
    return out;
  }
  // Garages and police stations stand side by side in places. A name goes under its icon, or above or beside it where
  // that is taken, and is left out where nothing is free; closer in there is room for it.
  const names = new Map();
  const garageName = (place) => (place.name ? place.name + ' garage' : 'Home garage');
  function nameMarkers() {
    names.clear();
    if (Math.abs(sx(1000) - sx(0)) <= 90) return;   // names appear once a kilometre is 90 px wide
    const p = player(), all = [], taken = [[sx(p.z) - 18, sy(p.x) - 18, sx(p.z) + 18, sy(p.x) + 18]];
    const list = (places, text) => { for (const place of places) {
      const r = toReal(place.x, place.z), x = sx(r.z), y = sy(r.x);
      if (x < -160 || y < -50 || x > W + 160 || y > H + 50) continue;
      all.push({ place, x, y, text: text(place) }); taken.push([x - 11, y - 11, x + 11, y + 11]);
    } };
    list(garages, garageName); list(world.policeStations || [], (place) => place.name);
    if (world.tower) { const e = world.tower.entrance, r = toReal(e.x, e.z), x = sx(r.z), y = sy(r.x); taken.push([x - 13, y - 11, x + (view.k > .12 ? 150 : 13), y + 11]); }
    g.font = '700 11px Hind,system-ui,sans-serif'; g.letterSpacing = '0px';
    for (const { place, x, y, text } of all) {
      const w = g.measureText(text).width + 6;
      for (const [dx, dy, align] of [[0, 23, 'center'], [0, -20, 'center'], [15, 1, 'left'], [-15, 1, 'right']]) {
        const l = x + dx - (align === 'center' ? w / 2 : align === 'right' ? w - 3 : 3), box = [l, y + dy - 8, l + w, y + dy + 8];
        if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        taken.push(box); names.set(place, { text, dx, dy, align, box });
        break;
      }
    }
  }
  function drawName(place, edge, color) {
    const name = names.get(place); if (!name) return;
    g.font = '700 11px Hind,system-ui,sans-serif'; g.textAlign = name.align; g.textBaseline = 'middle';
    g.lineWidth = 3.5; g.lineJoin = 'round'; g.strokeStyle = edge; g.strokeText(name.text, name.dx, name.dy); g.fillStyle = color; g.fillText(name.text, name.dx, name.dy);
  }
  function pin(c, x, y, r = 1) {
    c.save(); c.translate(x, y); c.scale(r, r);
    c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-3, -6, -9, -10, -9, -17); c.arc(0, -17, 9, Math.PI, 0); c.bezierCurveTo(9, -10, 3, -6, 0, 0); c.closePath();
    c.fillStyle = PAL.wp; c.lineWidth = 2; c.strokeStyle = '#0b0e13'; c.stroke(); c.fill();
    c.beginPath(); c.arc(0, -17, 3.4, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill();
    c.restore();
  }
  function arrow(c, x, y, ang, s = 1) {
    c.save(); c.translate(x, y); c.rotate(ang); c.scale(s, s);
    c.beginPath(); c.moveTo(0, -12); c.lineTo(8, 9); c.lineTo(0, 5.5); c.lineTo(-8, 9); c.closePath();
    c.fillStyle = '#fff'; c.lineWidth = 2.4; c.strokeStyle = '#000'; c.stroke(); c.fill();
    c.restore();
  }
  function drawRoute(c, horizontal, vertical, limit = Infinity) {
    const { points, head, index } = M.route;
    c.save();
    c.lineJoin = c.lineCap = 'round';
    c.beginPath();
    c.moveTo(horizontal(head.z), vertical(head.x));
    for (let i = index + 1; i < points.length; i++) {
      const p = points[i];
      c.lineTo(horizontal(p.z), vertical(p.x));
      if (p.at - head.at > limit) break;
    }
    c.strokeStyle = '#281134'; c.lineWidth = 7; c.stroke();
    c.strokeStyle = PAL.wp; c.lineWidth = 4; c.stroke();
    c.restore();
  }
  // The bay at home and the drive-in garages. "Auto repair" leads to the closest one.
  const garages = [world.playerHome?.parking, ...(world.sprayGarages?.list || [])].filter(Boolean);
  const garage = garages.length > 0;
  const nearestGarage = (p) => garages.reduce((a, b) => (Math.hypot(b.x - p.x, b.z - p.z) < Math.hypot(a.x - p.x, a.z - p.z) ? b : a));
  const inGarage = (car) => garages.some((g) => (g.id ? world.sprayGarages.inside(g, car) : inRepairBay(car, g)));
  $('[data-a="repair"]').hidden = !garage;
  function drawMarkers() {
    const near = Math.abs(sx(1000) - sx(0)) > 90;   // names appear once a kilometre is 90 px wide
    for (const place of garages) {
      const r = toReal(place.x, place.z);
      g.save(); g.translate(sx(r.z), sy(r.x));
      g.beginPath(); g.arc(0, 0, 9.5, 0, Math.PI * 2); g.fillStyle = 'rgba(12,26,36,.92)'; g.fill();
      g.lineWidth = 1.6; g.strokeStyle = '#7fd6ff'; g.stroke();
      // a spray gun
      g.fillStyle = '#fff'; g.fillRect(-5, -4, 7.5, 3); g.fillRect(-3.6, -1.5, 2.6, 6);
      ['#ff2f86', '#ffd21f', '#37d65a'].forEach((c, i) => { g.fillStyle = c; g.fillRect(3.6, -5.4 + i * 2.2, 2.6, 1.5); });
      drawName(place, '#0b1218', '#d7f1ff');
      g.restore();
    }
    for (const place of world.policeStations || []) {
      const r = toReal(place.x, place.z), x = sx(r.z), y = sy(r.x);
      if (x < -60 || y < -40 || x > W + 60 || y > H + 40) continue;
      g.save(); g.translate(x, y); const s = near ? 1 : .72; g.scale(s, s);
      // a shield with a star
      g.beginPath(); g.moveTo(0, -11); g.lineTo(9, -7.5); g.lineTo(9, 1); g.quadraticCurveTo(8, 8, 0, 12); g.quadraticCurveTo(-8, 8, -9, 1); g.lineTo(-9, -7.5); g.closePath();
      g.fillStyle = '#1d5fd6'; g.fill(); g.lineWidth = 1.8; g.strokeStyle = '#fff'; g.stroke();
      g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? 2.1 : 5; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.fillStyle = '#fff'; g.fill();
      drawName(place, '#0b1218', '#cfe0ff');
      g.restore();
    }
    if (world.tower) {
      const e = world.tower.entrance, r = toReal(e.x, e.z), x = sx(r.z), y = sy(r.x);
      g.save(); g.translate(x, y);
      // a little canopy, then the name once there is room for it
      g.fillStyle = '#0b0e13'; g.beginPath(); g.arc(0, 0, 11, 0, Math.PI * 2); g.fill();
      ['#f47b20', '#ffffff', '#12a04a'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 8.5, Math.PI + i * Math.PI / 3, Math.PI + (i + 1) * Math.PI / 3); g.fill(); });
      g.strokeStyle = '#ffffff'; g.lineWidth = 1; g.beginPath(); g.moveTo(-8, 0); g.lineTo(0, 8); g.lineTo(8, 0); g.stroke();
      if (view.k > 0.12) {
        g.font = 'bold 11px system-ui'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineWidth = 3.5; g.lineJoin = 'round';
        g.strokeStyle = '#0b0e13'; g.strokeText('Biscomaun · Parachute', 16, 0); g.fillStyle = '#ffd7a8'; g.fillText('Biscomaun · Parachute', 16, 0);
      }
      g.restore();
    }
    const p = player(), px = sx(p.z), py = sy(p.x);
    if (M.waypoint) {
      const wx = sx(M.waypoint.z), wy = sy(M.waypoint.x);
      pin(g, wx, wy, 1.15);
      const d = M.route?.remaining > 8 ? M.route.remaining : Math.hypot(M.waypoint.x - p.x, M.waypoint.z - p.z);
      g.font = '800 11px system-ui,sans-serif'; g.letterSpacing = '1px'; g.textAlign = 'center';
      g.lineWidth = 3.5; g.strokeStyle = '#0b0e13'; g.strokeText(fmtDist(d), wx, wy - 40); g.fillStyle = '#fff'; g.fillText(fmtDist(d), wx, wy - 40);
      g.letterSpacing = '0px';
    }
    const flash = (performance.now() / 260 | 0) % 2;
    for (const u of getPolice()) {
      const r = toReal(u.x, u.z); const x = sx(r.z), y = sy(r.x);
      g.beginPath(); g.arc(x, y, 6.5, 0, Math.PI * 2); g.fillStyle = '#0b0e13'; g.fill();
      g.beginPath(); g.arc(x, y, 5, Math.PI / 2, Math.PI * 1.5); g.fillStyle = PAL.police[flash]; g.fill();
      g.beginPath(); g.arc(x, y, 5, -Math.PI / 2, Math.PI / 2); g.fillStyle = PAL.police[1 - flash]; g.fill();
    }
    g.beginPath(); g.arc(px, py, 17, 0, Math.PI * 2); g.fillStyle = 'rgba(127,214,255,.18)'; g.fill();
    g.lineWidth = 1.5; g.strokeStyle = 'rgba(127,214,255,.8)'; g.stroke();
    arrow(g, px, py, Math.PI / 2 - p.yaw, 1.1);
  }
  function drawScale() {
    const targetM = 130 / view.k, steps = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000];
    const m = steps.reduce((a, b) => Math.abs(b - targetM) < Math.abs(a - targetM) ? b : a), w = m * view.k;
    const x = scaleAt.x, y = scaleAt.y;
    g.fillStyle = 'rgba(9,12,17,.86)'; g.fillRect(x - 8, y - 22, w + 16, 34);
    g.fillStyle = '#fff'; g.fillRect(x, y, w / 2, 4); g.fillStyle = '#6b7685'; g.fillRect(x + w / 2, y, w / 2, 4);
    g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(x + .5, y + .5, w - 1, 3);
    g.font = '700 10.5px system-ui,sans-serif'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.fillStyle = '#cfd6df';
    g.letterSpacing = '1px'; g.fillText('0', x - 2, y - 6); g.textAlign = 'right'; g.fillText(m >= 1000 ? `${m / 1000} km` : `${m} m`, x + w + 2, y - 6); g.letterSpacing = '0px';
  }

  // ------------------------------------------------------------ waypoint
  let beam = null;
  function setWaypoint(x, z, mission = false, repair = false, { via, walking, story, level } = {}) {
    // In the real city, pins use world coordinates even before the first map open.
    if (!real && !D) return;
    const gp = toGame(x, z);
    M.waypoint = { x, z, gx: gp.x, gz: gp.z, mission, repair, via, walking, story, level };
    offerTravel(); updateHud(); syncBeam();
  }
  function clearWaypoint() { M.waypoint = null; M.route = null; offerTravel(); updateHud(); syncBeam(); }
  function syncBeam() {
    // Story objectives already draw their own height-aware marker in the world.
    if (!M.waypoint || M.waypoint.story) { if (beam) beam.visible = false; return; }
    if (!beam) {
      beam = new THREE.Group(); beam.name = 'waypoint';
      const mat = new THREE.MeshBasicMaterial({ color: PAL.wp, transparent: true, opacity: .32, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      const col = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 420, 16, 1, true), mat); col.position.y = 205;
      const core = new THREE.Mesh(new THREE.CylinderGeometry(.45, .45, 420, 8, 1, true), mat.clone()); core.material.opacity = .7; core.position.y = 205;
      const ring = new THREE.Mesh(new THREE.RingGeometry(3.2, 4.4, 40), mat.clone()); ring.material.opacity = .8; ring.material.side = THREE.DoubleSide; ring.rotation.x = -Math.PI / 2; ring.position.y = .3;
      for (const m of [col, core, ring]) { m.renderOrder = 5; m.frustumCulled = false; beam.add(m); }
      scene.add(beam);
    }
    let y = 0;
    try { const h = world.heightAt?.(M.waypoint.gx, M.waypoint.gz, 0); if (Number.isFinite(h)) y = Math.max(-14, Math.min(16, h)); } catch { /* off the built world */ }
    beam.position.set(M.waypoint.gx, y, M.waypoint.gz); beam.visible = true;
  }
  function updateHud() {
    if (!M.waypoint || (!real && !D)) { wpEl.classList.add('hidden'); root.querySelector('.fm-wp').textContent = ''; return; }
    const p = player(), d = Math.hypot(M.waypoint.x - p.x, M.waypoint.z - p.z);
    const repair = M.waypoint.repair;
    const arrived = repair ? inGarage(getFocus()) : d < 25;
    if (!M.waypoint.mission && arrived && !M.open) {
      hud.toast?.(repair ? 'Garage' : 'Waypoint reached');
      clearWaypoint();
      return;
    }
    const walking = M.waypoint.walking;
    const r = M.route = walking ? null : guide?.(getFocus(), M.waypoint) ?? null;
    const turn = r?.next;
    const total = fmtDist(r && r.remaining > 8 ? r.remaining : d);
    const offset = r && Math.hypot(r.points.at(-1).x - M.waypoint.x, r.points.at(-1).z - M.waypoint.z);
    const type = M.waypoint.mission ? 'MISSION' : repair ? 'AUTO REPAIR' : 'WAYPOINT';
    const info = !r || r.remaining <= 8 ? 'DIRECT' : offset > 25 ? 'TO ROAD END' : 'BY ROAD';
    const beside = repair && d < 60 && Math.abs(getFocus().y - M.waypoint.level) < 3;   // off the street, the last metres have no route
    const cue = walking ? 'Walk to marker' : beside ? (getFocus().dims ? 'Drive into the garage' : 'Garage ahead') : r?.remaining <= 8 ? 'Follow pin' : turn ? turn.label + ' · ' + (turn.at - r.head.at < 8 ? 'Now' : fmtDist(turn.at - r.head.at))
      : r ? '↑ Continue' : 'No road route';
    const html = '<small>' + type + ' · ' + info + ' ' + total + '</small>' + cue;
    wpEl.classList.remove('hidden');
    if (wpEl.innerHTML !== html) wpEl.innerHTML = html;
    const label = root.querySelector('.fm-wp'), text = ' · ' + info[0] + info.slice(1).toLowerCase() + ' ' + total;
    if (label.textContent !== text) label.textContent = text;
  }

  // ------------------------------------------------------------ fast travel
  // The button stands there while a pin does. What is in the way is said beside it, in one line.
  let sayFor = 0;
  function offerTravel(text = '') {
    clearTimeout(sayFor);
    if (text) sayFor = setTimeout(offerTravel, 5000);
    $('.fm-travel').hidden = !M.travel || !M.waypoint;
    $('.fm-say').textContent = text;
    if (M.open) layout();
    dirty = true;
  }
  function travelThere() {
    if (!M.travel || !M.waypoint) return;
    const pin = M.waypoint, why = pin.mission || pin.story ? 'Not during a mission' : M.travel.refusal(pin);
    if (why) { offerTravel(why); return; }
    const metres = M.route?.remaining;
    close();
    // The pin of a garage stays until the vehicle stands in the bay: the last metres are driven.
    M.travel.go(pin, metres).then((there) => { if (there && M.waypoint === pin && !pin.repair) clearWaypoint(); });
  }

  // ------------------------------------------------------------ input
  const ptrs = new Map(); let downAt = null, moved = 0, pinch = 0;
  function resetPointers() {
    for (const id of ptrs.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    ptrs.clear(); downAt = null; pinch = moved = 0; canvas.classList.remove('drag');
  }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, viewportPoint(e));
    if (ptrs.size === 1) { downAt = { b: e.button }; moved = 0; }
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); moved = 99; }
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const next = viewportPoint(e), dx = next.x - p.x, dy = next.y - p.y; p.x = next.x; p.y = next.y;
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) zoomAt(d / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch = d;
      view.cz -= dx / 2 / view.k; view.cx += dy / 2 / view.k; clampView(); return;
    }
    moved += Math.abs(dx) + Math.abs(dy);
    if (moved > 5) canvas.classList.add('drag');
    view.cz -= dx / view.k; view.cx += dy / view.k; clampView(); dirty = true;
  });
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId); canvas.classList.remove('drag');
    if (e.type === 'pointerup' && ptrs.size === 0 && downAt && moved < 6 && downAt.b === 0) {
      const p = viewportPoint(e), x = unX(p.y), z = unZ(p.x);
      if (M.waypoint && Math.hypot(sx(M.waypoint.z) - p.x, sy(M.waypoint.x) - 17 - p.y) < 16) clearWaypoint();
      else setWaypoint(x, z);
    }
    if (ptrs.size < 2) pinch = 0;
    if (ptrs.size === 0) downAt = null;
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('lostpointercapture', up);
  canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); clearWaypoint(); });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); e.stopPropagation();
    const p = viewportPoint(e);
    zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0016)), p.x, p.y);
  }, { passive: false });
  root.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
  root.addEventListener('click', (e) => {
    const a = e.target.closest('button')?.dataset.a; if (!a) return;
    if (a === 'repair' && garage && (real || D)) {   // in the real city also while the map is still being drawn
      if(M.waypoint?.mission){hud.toast('Finish the active objective first');return;}
      const place=nearestGarage(getFocus()), p=toReal(place.x,place.z);
      setWaypoint(p.x, p.z, false, true, { level: place.y }); close();
      if (!getFocus().dims) hud.toast('Garage marked · Bring a vehicle to repair', 3);
      return;
    }
    if (a === 'close') close(); else if (a === 'me') centreOnMe(); else if (a === 'in') zoomAt(1.6); else if (a === 'out') zoomAt(1 / 1.6); else if (a === 'clear') clearWaypoint(); else if (a === 'travel') travelThere();
  });
  document.getElementById('mapWrap')?.addEventListener('click', (e) => { e.stopPropagation(); open(); });

  // ------------------------------------------------------------ open / close
  function open() {
    if (M.open || M.travel?.busy) return;
    M.open = true; root.classList.remove('hidden');
    if (document.pointerLockElement) document.exitPointerLock?.();
    onPause(true); resize(); offerTravel();
    const focus=getFocus();
    $('.fm-zone').textContent = (city && world.zoneAt(focus.z,focus.x)) || hud.lastZone || world.location?.zone || 'J.P. Ganga Path';
    const ready = () => {
      D.flooded = D.waterEdges.filter(([x,z])=>world.waterDepth(x,z)>.4);
      $('.fm-flood').classList.toggle('hidden', !D.flooded.length);
      $('.fm-load').classList.add('hidden'); view.k = Math.max(kMin(), W / 6500); centreOnMe(); updateHud(); dirty = true; render(); };
    if (D) ready(); else { $('.fm-load').classList.remove('hidden'); load().then(() => { if (M.open && D) ready(); }); }
  }
  function close() {
    if (!M.open) return;
    resetPointers();
    M.open = false; root.classList.add('hidden'); onPause(false);
  }
  M.toggle = () => (M.open ? close() : open());
  M.openMap = open; M.close = close;
  root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'City map');
  trapFocus(root, () => M.open);

  // Called from the game step. Returns true while the map is open (the sim is paused).
  let begun = 0;
  M.step = (once, keys) => {
    if (once.has('KeyM')) { once.delete('KeyM'); M.toggle(); }
    else if (M.open && once.has('Escape')) { once.delete('Escape'); close(); }
    if (!M.open) {
      if (real && !loading && performance.now() - (begun ||= performance.now()) > 6000) load();
      return false;
    }
    if (D) {
      if (once.has('KeyC') || once.has('Space')) centreOnMe();
      if (once.has('KeyT')) { travelThere(); if (!M.open) return true; }
      if (once.has('Backspace') || once.has('Delete')) clearWaypoint();
      if (once.has('Equal') || once.has('NumpadAdd')) zoomAt(1.6);
      if (once.has('Minus') || once.has('NumpadSubtract')) zoomAt(1 / 1.6);
      const pan = 12 / view.k, h = (...c) => c.some((x) => keys.has(x)) ? 1 : 0;
      const dz = h('KeyD', 'ArrowRight') - h('KeyA', 'ArrowLeft'), dx = h('KeyW', 'ArrowUp') - h('KeyS', 'ArrowDown');
      if (dz || dx) { view.cz += dz * pan; view.cx += dx * pan; clampView(); dirty = true; }
      pumpTiles();
      if (dirty) render();
    }
    once.clear();
    return true;
  };

  // Minimap pin + HUD distance + beam (called at the minimap rate with the minimap's transform inputs).
  M.hudTick = (mg, S, px, pz, heading) => {
    if (!M.waypoint || (!real && !D)) return;
    updateHud(); if (!M.waypoint) return;
    const sc = 0.6, lx = -(M.waypoint.gx - px) * sc, ly = -(M.waypoint.gz - pz) * sc;
    if (M.route) {
      mg.save();
      mg.translate(S / 2, S / 2);
      mg.beginPath(); mg.arc(0, 0, S / 2 - 3, 0, Math.PI * 2);
      mg.moveTo(11, 0); mg.arc(0, 0, 11, 0, Math.PI * 2); mg.clip('evenodd');
      mg.rotate(heading - Math.PI / 2);
      drawRoute(mg, z => (z - pz) * sc, x => -(x - px) * sc, 380);
      mg.restore();
    }
    let X = lx * Math.cos(heading) - ly * Math.sin(heading), Y = lx * Math.sin(heading) + ly * Math.cos(heading);
    const R = S / 2 - 14, r = Math.hypot(X, Y);
    if (r > R) { X *= R / r; Y *= R / r; }
    pin(mg, S / 2 + X, S / 2 + Y + 9, r > R ? .7 : .8);
  };
  M.toReal = (x, z, yaw) => D && toReal(x, z, yaw);
  M.toGame = (x, z) => D && toGame(x, z);
  M.setWaypoint = setWaypoint; M.clearWaypoint = clearWaypoint;
  M.ready = async () => { hurry++; try { await load(); } finally { hurry--; } };
  M.view = view;
  M.setView = (cx, cz, k) => { if (cx != null) { view.cx = cx; view.cz = cz; } if (k) view.k = k; clampView(); dirty = true; };
  return M;
}
