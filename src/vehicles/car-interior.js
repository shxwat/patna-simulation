import * as THREE from 'three';
import { indoors } from '../env/lamplight.js';
import { mergeGeometries } from '../../lib/addons/BufferGeometryUtils.js';
import { SCORPIO_S11, SCORPIO_S11_DASH } from './scorpio-s11.js';

// Shared dashboard and seat kit. The original Fortuner GLB is a shell: floor, roof,
// pillars and glass, nothing inside. This builds a dashboard (instrument cluster, centre screen, vents),
// a steering wheel the driver's hands hold, dual-tone leather seats for all three rows, door trims, the
// console with the automatic shifter, visors and mirror. The seven atlas cars fit this kit
// to the shell and driver, with a single merged low-detail cabin in the traffic batch.
//
// Vehicle space = GLB space: x left (driver sits at -x, right-hand drive), y up from the road, z forward.
// Measured from the shell: floor y 0.50, roof lining y 1.73-1.79, windscreen foot (z 1.10, y 1.22),
// front door cards x ±0.733, rear door skins x ±0.84, B-pillar z -0.17.
export const FORTUNER = 'Fortuner';
export const FORTUNER_CABIN = {
  // seat-fitting box used by occupants() (same keys as SCORPIO_S11_CABIN)
  front: -.08, rear: -.98, roof: 1.76, fore: .78, aft: -1.95, side: .66, hip: .89, seatX: .40,
  third: -1.72, floor: .50,
  // driver hip (avatar Hips bone) and the steering wheel centre, vehicle space
  driverHip: [-.40, .89, -.08], passengerHip: [.40, .89, -.08],
  wheel: { center: [-.40, 1.16, .31], radius: .185, tilt: .42 },
  // first-person eye relative to the car origin: ahead (+z), side (+x), height above the road
  eye: { ahead: -.21, side: -.40, height: 1.53 },
  // front door openings (between A- and B-pillar), for get-in / get-out paths
  doorOpening: { zFront: .74, zBack: -.15, sill: .50, top: 1.70, x: .80 },
};

// ---------- materials (shared by every interior instance) ----------
let M;
function canvas(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
// fine grain + stitched channels: leather catches light unevenly instead of reading as plastic
function leatherTex(base, line, channels) {
  const t = canvas(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},${Math.random() * .045})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    if (channels) {
      for (let y = 0; y < h; y += 64) {
        g.fillStyle = line; g.fillRect(0, y, w, 5);
        g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, y + 5, w, 2);
        g.strokeStyle = 'rgba(30,24,18,.45)'; g.setLineDash([5, 5]); g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(0, y + 11); g.lineTo(w, y + 11); g.moveTo(0, y - 7); g.lineTo(w, y - 7); g.stroke();
      }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(4, 4);
  return t;
}
const SPEEDO = 240;   // km/h at the end of the dial: the fastest cars reach it on Marine Drive
function clusterTex() {
  return canvas(512, 192, (g, w, h) => {
    g.fillStyle = '#050607'; g.fillRect(0, 0, w, h);
    const dial = (cx, label, max, step) => {
      const r = 80;
      g.strokeStyle = '#2a2f33'; g.lineWidth = 3; g.beginPath(); g.arc(cx, 96, r + 6, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = '#c9d4dc'; g.fillStyle = '#c9d4dc'; g.font = '600 13px Helvetica, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (let i = 0, n = max / step; i <= n; i++) {
        const a = Math.PI * .75 + i / n * Math.PI * 1.5, ca = Math.cos(a), sa = Math.sin(a);
        g.lineWidth = 2.5; g.beginPath(); g.moveTo(cx + ca * r, 96 + sa * r); g.lineTo(cx + ca * (r - 11), 96 + sa * (r - 11)); g.stroke();
        g.fillText(String(i * step / (max > 100 ? 1 : 1)), cx + ca * (r - 24), 96 + sa * (r - 24));
      }
      g.strokeStyle = '#d43a22'; g.lineWidth = 3; g.beginPath(); g.arc(cx, 96, r - 2, Math.PI * .75 + Math.PI * 1.5 * (label === 'x1000r/min' ? .7 : .93), Math.PI * 2.25); g.stroke();
      g.fillStyle = '#8b98a2'; g.font = '500 10px Helvetica, Arial'; g.fillText(label, cx, 140);
    };
    dial(100, 'x1000r/min', 6, 1);
    dial(412, 'km/h', SPEEDO, 20);
    // multi-information display in the middle
    g.fillStyle = '#0d1418'; g.fillRect(196, 34, 120, 124);
    g.strokeStyle = '#26323a'; g.lineWidth = 2; g.strokeRect(196, 34, 120, 124);
    g.font = '500 14px Helvetica, Arial'; g.textAlign = 'center';
    g.fillStyle = '#9fb2bf'; g.fillText('km/h', 256, 143);
  });
}
// needles and paint only: fuel and temperature on the left, a 180 km/h speedometer on the right
const CLASSIC = /^(M800|Omni|Eeco|Nano|Ambassador|AmbyTaxi)$/, CLASSIC_TOP = 180;
let classicFace = null;
function classicCluster() {
  if (classicFace) return classicFace;
  const map = canvas(512, 192, (g, w, h) => {
    g.fillStyle = '#08090a'; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeStyle = g.fillStyle = '#e8e4d6';
    const dial = (cx, marks, long, size) => {
      g.lineWidth = 3; g.beginPath(); g.arc(cx, 96, 87, 0, Math.PI * 2); g.stroke();
      for (let i = 0; i < marks; i++) {
        const a = Math.PI * (.75 + i / (marks - 1) * 1.5), ca = Math.cos(a), sa = Math.sin(a), text = long(i);
        g.lineWidth = text ? 4 : 2; g.beginPath(); g.moveTo(cx + ca * 82, 96 + sa * 82); g.lineTo(cx + ca * (text ? 68 : 74), 96 + sa * (text ? 68 : 74)); g.stroke();
        g.font = `600 ${size}px Helvetica, Arial`; if (text) g.fillText(text, cx + ca * 53, 96 + sa * 53);
      }
    };
    dial(412, 19, (i) => i % 2 ? '' : String(i * 10), 15);
    dial(100, 9, (i) => ({ 0: 'E', 4: '½', 8: 'F' })[i] || '', 20);
    g.font = '500 13px Helvetica, Arial'; g.fillText('km/h', 412, 146); g.fillText('FUEL', 100, 146);
    // tell-tales and the mechanical odometer between the dials
    ['#5c1712', '#5c4a12', '#17421d'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(222 + i * 34, 62, 9, 0, Math.PI * 2); g.fill(); });
    g.fillStyle = '#d9d5c8'; g.fillRect(212, 100, 88, 26); g.fillStyle = '#111'; g.font = '600 19px Courier, monospace'; g.fillText('048216', 256, 114);
  });
  classicFace = new THREE.MeshStandardMaterial({ envMapIntensity: .45, map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: .5, roughness: .3 });
  return classicFace;
}
function screenTex() {
  return canvas(384, 224, (g, w, h) => {
    g.fillStyle = '#0b0f12'; g.fillRect(0, 0, w, h);
    // map pane: river, roads, route
    g.fillStyle = '#1d2a22'; g.fillRect(70, 8, 306, 208);
    g.fillStyle = '#183447'; g.beginPath(); g.moveTo(70, 8); g.bezierCurveTo(170, 50, 260, 20, 376, 70); g.lineTo(376, 8); g.closePath(); g.fill();
    g.strokeStyle = '#4a5560'; g.lineWidth = 5;
    for (const [a, b, c, d] of [[70, 150, 376, 120], [150, 216, 210, 8], [290, 216, 330, 60], [70, 90, 376, 100]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
    g.strokeStyle = '#3b8de0'; g.lineWidth = 7; g.beginPath(); g.moveTo(222, 216); g.lineTo(206, 140); g.lineTo(376, 118); g.stroke();
    g.fillStyle = '#e8eef2'; g.beginPath(); g.moveTo(222, 196); g.lineTo(214, 214); g.lineTo(230, 214); g.closePath(); g.fill();
    // side bar with app tiles
    g.fillStyle = '#12181c'; g.fillRect(0, 0, 66, h);
    const tiles = ['#3b8de0', '#e0a43b', '#43b36a', '#d0d6da'];
    tiles.forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(33, 70 + i * 40, 11, 0, Math.PI * 2); g.fill(); });
    g.fillStyle = '#e8eef2'; g.font = '600 15px Helvetica, Arial'; g.textAlign = 'center'; g.fillText('NAV', 33, 28);
    g.fillStyle = 'rgba(10,14,18,.86)'; g.fillRect(84, 16, 170, 34);
    g.fillStyle = '#e8eef2'; g.font = '600 13px Helvetica, Arial'; g.textAlign = 'left'; g.fillText('Patna  ·  City map', 94, 38);
  });
}
function ventTex() {
  return canvas(64, 64, (g, w, h) => {
    g.fillStyle = '#0a0a0b'; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 8) { g.fillStyle = '#2b2d30'; g.fillRect(2, y, w - 4, 3); }
    g.fillStyle = '#6f7378'; g.fillRect(w / 2 - 3, 0, 6, h);
  });
}
function materials() {
  if (M) return M;
  const std = (o) => indoors(new THREE.MeshStandardMaterial({ envMapIntensity: .45, ...o }));
  M = {
    accent: std({ color:0x53b1bb, emissive:0x134459, roughness:.32 }),
    wood: std({ map:canvas(512,64,(g,w,h)=>{
      g.fillStyle='#523526';g.fillRect(0,0,w,h);
      for(let i=0;i<h;i++){
        g.strokeStyle=i%3?'#a3714933':'#14080655';g.beginPath();
        for(let x=0;x<=w;x+=4)g.lineTo(x,i+2*Math.sin(.039*x+i*.1)+Math.sin(.14*x+i));
        g.stroke();
      }
    }),roughness:.38}),
    // dual tone: camel beige leather centres, black leather bolsters and shells
    beige: std({ map: leatherTex('#b39a78', '#7e6a51', true), color: 0xffffff, roughness: .58 }),
    beigePlain: std({ map: leatherTex('#a99070', null, false), color: 0xffffff, roughness: .6 }),
    black: std({ map: leatherTex('#1b1a1a', null, false), color: 0xffffff, roughness: .52 }),
    dash: std({ color: 0x141416, roughness: .78 }),          // soft-touch upper dash, low glare on the screen
    trim: std({ color: 0x1e1e20, roughness: .66 }),           // hard plastics
    gloss: std({ color: 0x070708, roughness: .2, metalness: 0, envMapIntensity: .35 }), // piano black
    silver: std({ color: 0x9a9da1, roughness: .32, metalness: .85, envMapIntensity: .8 }),
    carpet: std({ color: 0x1a1918, roughness: 1, envMapIntensity: .2 }),
    lining: std({ color: 0x8e877b, roughness: .95, envMapIntensity: .3 }), // greige headliner
    mirror: std({ color: 0xc8ccd0, roughness: .04, metalness: 1, envMapIntensity: 1.2 }),
    speaker: std({ map: canvas(128,128,(g,w,h)=>{
      g.fillStyle='#28282a'; g.fillRect(0,0,w,h);
      g.fillStyle='#07080a';
      for(let y=0;y<h;y+=4)for(let x=0;x<w;x+=4){
        g.beginPath(); g.arc(x+(y%8?2:0),y,1.45,0,Math.PI*2); g.fill();
      }
    }),roughness:.72 }),
    vents: std({ map: ventTex(), roughness: .7 }),
    cluster: std({ map: clusterTex(), emissiveMap: null, emissive: 0xffffff, emissiveIntensity: .5, roughness: .25 }),
    screen: std({ map: screenTex(), emissive: 0xffffff, emissiveIntensity: .5, roughness: .18, envMapIntensity: .6 }),
    needle: new THREE.MeshBasicMaterial({ color: 0xff5a2a, toneMapped: true }),
  };
  M.cluster.emissiveMap = M.cluster.map; M.screen.emissiveMap = M.screen.map;
  return M;
}

// ---------- geometry helpers ----------
// box with rounded edges: a rounded rectangle extruded with a bevel (soft upholstery / moulded trim)
function rbox(w, h, d, r = .02) {
  r = Math.min(r, w / 2 - .001, h / 2 - .001, d / 2 - .001);
  const s = new THREE.Shape(), x = -w / 2 + r, y = -h / 2 + r, W = w - 2 * r, H = h - 2 * r;
  s.moveTo(x, y); s.lineTo(x + W, y); s.lineTo(x + W, y + H); s.lineTo(x, y + H); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.001, d - 2 * r), bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 4, curveSegments: 4 });
  g.translate(0, 0, -(d - 2 * r) / 2);
  return g;
}
const place = (g, x, y, z, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
  return g.applyMatrix4(m);
};
const clean = (g) => {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
};

class Batch {
  constructor() { this.parts = new Map(); }
  add(mat, g) { (this.parts.get(mat) || this.parts.set(mat, []).get(mat)).push(clean(g)); return g; }
  meshes(name) {
    return [...this.parts].map(([mat, gs]) => {
      const m = new THREE.Mesh(mergeGeometries(gs), mat);
      m.name = name; m.castShadow = false; m.receiveShadow = false;
      return m;
    });
  }
}

// one seat: cushion and backrest with beige channelled centres between black bolsters
function seat(b, m, cx, cz, top, width, { recline = .23, backH = .62, headrest = true, pedestal = true, sides = [-1, 1] } = {}) {
  const depth = .50, insert = width - .1 * sides.length;
  // cushion (front edge raised a little)
  const tilt = -.07;
  const shift = (sides.includes(1) ? -.05 : 0) + (sides.includes(-1) ? .05 : 0);
  b.add(m.beige, place(rbox(insert, .085, depth - .04, .03), cx + shift, top - .045, cz + .01, tilt));
  for (const s of sides) b.add(m.black, place(rbox(.105, .125, depth, .04), cx + s * (width / 2 - .052), top - .05, cz, tilt));
  b.add(m.black, place(rbox(width, .07, depth, .03), cx, top - .12, cz, tilt));
  if (pedestal) b.add(m.trim, place(rbox(width * .7, top - .16 - .5, depth * .7, .02), cx, (top - .16 + .5) / 2, cz));
  // backrest: hinged at the back of the cushion and reclined
  const hz = cz - depth / 2 + .03, hy = top - .07;
  const rot = (g, lx, ly, lz) => {
    const q = new THREE.Matrix4().makeRotationX(-recline);
    g.translate(lx, ly, lz); g.applyMatrix4(q); g.translate(cx, hy, hz); return g;
  };
  b.add(m.beige, rot(rbox(insert, backH - .08, .09, .03), shift, backH / 2 + .02, .02));
  for (const s of sides) b.add(m.black, rot(rbox(.11, backH, .15, .054), s * (width / 2 - .055), backH / 2, 0));
  // Piping follows the seat recline and shares the upholstery batch.
  for (const s of sides) {
    b.add(m.beige, rot(new THREE.BoxGeometry(.005, backH - .1, .004), s * (width / 2 - .058), backH / 2, .075));
  }
  // a bench has a thin welt between its places instead of bolsters
  for (const s of [-1, 1]) if (!sides.includes(s)) b.add(m.black, rot(rbox(.03, backH - .06, .1, .012), s * width / 2, backH / 2, .01));
  b.add(m.black, rot(rbox(width, backH + .02, .07, .03), 0, backH / 2, -.075));
  b.add(m.black, rot(rbox(width - .04, .07, .13, .03), 0, backH - .01, -.01));
  if (headrest) {
    const hw = Math.min(.27, width - .12);
    b.add(m.black, rot(rbox(hw, .17, .11, .055), 0, backH + .14, -.005));
    for (const s of [-1, 1]) b.add(m.silver, rot(new THREE.CylinderGeometry(.006, .006, .09, 6), s * hw * .3, backH + .04, -.02));
  }
}
function bench(b, m, cz, top, width, n, opts) {
  const w = width / n;
  for (let i = 0; i < n; i++) seat(b, m, -width / 2 + w * (i + .5), cz, top, w, { pedestal: false, ...opts, sides: [i === 0 && -1, i === n - 1 && 1].filter(Boolean) });
  b.add(m.trim, place(rbox(width, top - .17 - .5, .42, .02), 0, (top - .17 + .5) / 2, cz));
}

// dashboard body: a side profile extruded across the cabin
// Pre-render numerals once. Changing the speed only changes the UVs of
// three quads, never a canvas or a full instrument texture upload.
let numerals;
function digitalSpeed(parent) {
  if (!numerals) {
    const map = canvas(704, 96, g => {
      g.fillStyle = '#071219'; g.fillRect(0,0,704,96);
      g.font = '600 82px Helvetica,Arial'; g.textAlign='center'; g.fillStyle='#dfffff';
      for(let n=0;n<10;n++) g.fillText(String(n),32+n*64,78);
    });
    numerals = new THREE.MeshBasicMaterial({ map });
  }
  const geo = mergeGeometries([-1,0,1].map(i=>new THREE.PlaneGeometry(.032,.048).rotateY(Math.PI).translate(-i*.032,0,-.002)));
  const digits = new THREE.Mesh(geo,numerals);
  digits.name='int_speed';parent.add(digits);
  const uv=geo.attributes.uv;
  let last=-1;
  return speed=>{
    const value=Math.min(999,Math.round(speed));
    if (last===value) return;
    last=value;
    for(let i=0,divisor=100;i<3;i++,divisor/=10){
      const n=value<divisor && i<2 ? 10 : Math.floor(value/divisor)%10;
      for(let v=0;v<4;v++)uv.setX(4*i+v,(n+(v%2?.98:.02))/11);
    }
    uv.needsUpdate=true;
  };
}

function evDisplay() {
  const map=canvas(512,192,(g,w,h)=>{
    g.fillStyle='#071219';g.fillRect(0,0,w,h);
    g.textAlign='center';g.fillStyle='#89f0da';g.font='600 16px Helvetica,Arial';
    g.fillText('READY',256,37);g.fillText('km/h',256,160);
    for(const x of [88,424]){
      g.strokeStyle='#28515b';g.lineWidth=7;
      g.beginPath();g.arc(x,96,57,.72*Math.PI,2.28*Math.PI);g.stroke();
      g.fillStyle='#b2ced5';g.fillText(x<256?'DRIVE':'ECO',x,102);
      g.strokeStyle='#75dfd3';g.beginPath();g.arc(x,96,57,.72*Math.PI,1.26*Math.PI);g.stroke();
    }
  });
  return new THREE.MeshStandardMaterial({map,emissiveMap:map,emissive:0xffffff,roughness:.28});
}

function dashboard(b, m, style) {
  const s = new THREE.Shape();
  s.moveTo(1.20, 1.205);
  s.lineTo(.86, 1.228);
  s.quadraticCurveTo(.70, 1.232, .665, 1.16);
  s.lineTo(.66, 1.02);
  s.quadraticCurveTo(.665, .90, .73, .82);
  s.quadraticCurveTo(.84, .70, .94, .60);
  s.lineTo(1.02, .505);
  s.lineTo(1.20, .505);
  s.closePath();
  const half = .74;
  const g = new THREE.ExtrudeGeometry(s, { depth: half * 2, bevelEnabled: false, curveSegments: 10 });
  g.rotateY(-Math.PI / 2); g.translate(half, 0, 0);   // shape u -> +z, extrusion -> -x, centred
  b.add(m.dash, g);
  // beige leather band across the dash face with a silver line above it
  const band = new THREE.Shape();
  band.moveTo(.655, 1.05); band.lineTo(.68, 1.05); band.lineTo(.705, .93); band.lineTo(.675, .93); band.closePath();
  for (const [x0, x1] of [[.20, .70], [-.70, -.62]]) {
    const bg = new THREE.ExtrudeGeometry(band, { depth: x1 - x0, bevelEnabled: false });
    bg.rotateY(-Math.PI / 2); bg.translate(x1, 0, -.012);
    b.add(m.beigePlain, bg);
  }
  b.add(m.silver, place(new THREE.BoxGeometry(.50, .008, .01), .45, 1.058, .652));
  // windscreen demister slots along the top, tweeter grilles in the corners, airbag seam on the passenger side
  b.add(m.gloss, place(new THREE.BoxGeometry(1.10, .004, .035), 0, 1.222, 1.0));
  for (const s of [-1, 1]) b.add(m.trim, place(new THREE.CylinderGeometry(.04, .04, .006, 18), s * .60, 1.218, .97, .05));
  b.add(m.trim, place(new THREE.BoxGeometry(.30, .003, .003), .40, 1.231, .80));
  b.add(m.trim, place(new THREE.BoxGeometry(.30, .003, .003), .40, 1.231, .70));
  // instrument cluster hood in front of the driver
  b.add(m.dash, place(rbox(.38, .09, .17, .035), -.40, 1.245, .72, -.12));
  b.add(m.gloss, place(rbox(.34, .13, .03, .01), -.40, 1.155, .668, .18));
  // Separate the display and vents so the slats never overlap the map.
  const raised=style==='ev'||style==='suv';
  const screenY=raised?1.176:1.078;
  if (style==='classic') {
    // a small cassette radio with two knobs
    b.add(m.trim,place(rbox(.30,.10,.044,.012),0,1.075,.636,.14));
    b.add(m.gloss,place(rbox(.19,.052,.02,.004),0,1.078,.612,.14));
    b.add(m.silver,place(rbox(.11,.004,.006,.001),0,1.07,.600,.14));
    for (const x of [-.12,.12]) b.add(m.silver,place(new THREE.CylinderGeometry(.013,.014,.024,16).rotateX(Math.PI/2),x,1.078,.605,.14));
  } else b.add(m.gloss,place(rbox(.355,.154,.044,.012),0,screenY,.633,.14));
  b.add(m.trim,place(rbox(.26,.175,.09,.018),0,.866,.674,.10));
  for (const x of [-.086,0,.086]){
    b.add(m.silver, place(new THREE.CylinderGeometry(.024,.024,.026,20).rotateX(Math.PI/2),x,.875,.615,.10));
    b.add(m.black, place(new THREE.CylinderGeometry(.020,.020,.012,20).rotateX(Math.PI/2),x,.875,.598,.10));
    b.add(m.silver,place(new THREE.BoxGeometry(.002,.008,.003),x,.888,.591));
  }
  b.add(m.gloss,place(rbox(.23,.038,.015,.004),0,.817,.614));
  for (let i=-2;i<=2;i++) b.add(m.trim,place(rbox(.036,.025,.012,.003),i*.044,.817,.601));
  b.add(m.needle,place(new THREE.ConeGeometry(.007,.012,3),0,.817,.592));
  const round=style==='luxury'||style==='compact'||style==='classic';
  for(const x of [-.665,-.205,.205,.665]){
    if(round){
      b.add(m.silver,place(new THREE.TorusGeometry(.042,.005,6,24),x,1.092,.616,.14));
      b.add(m.gloss,place(new THREE.CylinderGeometry(.04,.04,.024,24).rotateX(Math.PI/2),x,1.092,.632,.14));
    }else b.add(m.trim,place(rbox(.074,.089,.038,.008),x,1.092,.634,.14));
    for(let j=-2;j<=2;j++) b.add(m.black,place(new THREE.BoxGeometry(round?.071-.006*Math.abs(j):.062,.006,.012),x,1.092+j*.012,.61+j*.002,.14));
  }
  for(const side of [-1,1]){
    b.add(m.trim,place(new THREE.CylinderGeometry(.009,.01,.14,10).rotateZ(Math.PI/2),-.4+side*.146,1.153,.43,0,side*.18));
    b.add(m.black,place(new THREE.CylinderGeometry(.017,.015,.056,12).rotateZ(Math.PI/2),-.4+side*.198,1.153,.42,0,side*.18));
  }
  if(style==='luxury'){
    b.add(m.wood,place(rbox(.46,.084,.025,.007),.45,1,.641,.12));
    b.add(m.silver,place(new THREE.BoxGeometry(.46,.005,.009),.45,.96,.624));
  }
  if(raised) b.add(m.accent,place(new THREE.BoxGeometry(.46,.004,.008),.45,1.045,.636));
  // glovebox seam, hazard switch, steering column shroud
  b.add(m.trim, place(rbox(.36, .13, .03, .02), .43, .89, .72, .55));
  b.add(m.trim, place(rbox(.1, .085, .3, .03), -.40, 1.07, .50, .42));
  // parking-brake / knee panel and pedals
  b.add(m.trim, place(rbox(.30, .11, .05, .02), -.40, .80, .73, .62));
  b.add(m.trim, place(rbox(.07, .09, .02, .008), -.33, .60, .85, .7));
  b.add(m.trim, place(rbox(.14, .06, .02, .008), -.47, .62, .83, .7));
}

function console_(b, m, style) {
  if (style==='classic') {
    // bare floor tunnel, a long gear lever and the handbrake between the seats
    b.add(m.carpet, place(rbox(.20, .12, 1.20, .04), 0, .54, .10));
    b.add(m.black, place(new THREE.CylinderGeometry(.018, .06, .07, 14), 0, .63, .40));
    b.add(m.silver, place(new THREE.CylinderGeometry(.007, .008, .27, 8), 0, .77, .375, -.18));
    b.add(m.black, place(new THREE.SphereGeometry(.026, 14, 10), 0, .905, .35));
    b.add(m.trim, place(rbox(.035, .035, .26, .012), 0, .66, -.08, .25));
    return;
  }
  b.add(m.trim, place(rbox(.25, .26, 1.20, .03), 0, .63, .10));
  b.add(m.gloss, place(rbox(.20, .012, .34, .006), 0, .765, .38));
  if(style==='ev'){
    b.add(m.silver,place(new THREE.CylinderGeometry(.049,.05,.041,28),0,.79,.34));
    b.add(m.gloss,place(new THREE.CylinderGeometry(.045,.045,.009,28),0,.815,.34));
    b.add(m.accent,place(new THREE.TorusGeometry(.041,.002,6,28).rotateX(Math.PI/2),0,.82,.34));
    b.add(m.silver,place(new THREE.BoxGeometry(.003,.002,.013),0,.821,.37));
  } else {
    // automatic shifter: boot, shaft, leather knob, chrome collar
    b.add(m.black, place(new THREE.CylinderGeometry(.03, .045, .05, 14), 0, .79, .34));
    b.add(m.silver, place(new THREE.CylinderGeometry(.009, .009, .11, 8), 0, .86, .34, .12));
    b.add(m.black, place(new THREE.SphereGeometry(.035, 14, 10).scale(.9, 1.35, 1.1), 0, .935, .345, .18));
    b.add(m.silver, place(new THREE.TorusGeometry(.028, .004, 6, 16).rotateX(Math.PI / 2), 0, .9, .343));
  }
  // cup holders and the armrest lid
  for (const x of [-.055, .055]) {
    b.add(m.gloss,place(new THREE.CylinderGeometry(.042,.042,.006,24),x,.764,.10));
    b.add(m.silver,place(new THREE.TorusGeometry(.042,.0025,5,24).rotateX(Math.PI/2),x,.767,.10));
    for (let i=0;i<3;i++){
      const a=i*Math.PI*2/3;
      b.add(m.black,place(new THREE.BoxGeometry(.017,.005,.008),x+.035*Math.sin(a),.768,.10+.035*Math.cos(a),0,a));
    }
  }
  for (const side of [-1,1]) {
    b.add(m.silver,place(new THREE.BoxGeometry(.004,.005,.341),side*.102,.77,.38));
    b.add(m.black,place(new THREE.BoxGeometry(.003,.004,.31),side*.102,.836,-.30));
  }
  b.add(m.beigePlain, place(rbox(.27, .07, .40, .03), 0, .80, -.30));
  b.add(m.trim, place(rbox(.20, .12, .03, .01), 0, .66, -.495));
  b.add(m.vents, place(new THREE.PlaneGeometry(.12, .045).rotateY(Math.PI), 0, .70, -.512));
}

function cabinLining(b, m) {
  // carpet over the floor pan, from the toe board to the tailgate
  b.add(m.carpet, place(new THREE.BoxGeometry(1.44, .02, 3.15), 0, .515, -.62));
  // headliner, sun visors, overhead console, grab handles
  b.add(m.lining, place(rbox(1.30, .016, 2.08, .007), 0, 1.722, -.90));
  // visors folded up flush against the lining
  for (const s of [-1, 1]) b.add(m.lining, place(rbox(.36, .018, .15, .008), s * .34, 1.705, .13, -.08));
  b.add(m.trim, place(rbox(.24, .035, .14, .015), 0, 1.69, .13, -.12));
  for (const x of [-.06, .06]) b.add(m.gloss, place(rbox(.05, .006, .04, .003), x, 1.672, .12, -.12));
  for (const [s, z] of [[1, -.02], [-1, -.95], [1, -.95]]) b.add(m.trim, place(rbox(.025, .03, .2, .01), s * .63, 1.62, z));
  // rear-view mirror on its stem at the top of the windscreen
  b.add(m.trim, place(new THREE.CylinderGeometry(.008, .01, .09, 8), 0, 1.62, .50, .4));
  b.add(m.trim, place(rbox(.26, .075, .035, .015), 0, 1.565, .465, .12, .16));
  b.add(m.mirror, place(new THREE.PlaneGeometry(.235, .055).rotateY(Math.PI), 0, 1.565, .446, .12, .16));
}

// door trim panel (car space), x = inner face, panel faces the cabin
function doorTrim(b, m, x, z0, z1, rear) {
  const s = Math.sign(x), zc = (z0 + z1) / 2, len = z1 - z0;
  b.add(m.trim, place(rbox(.035, .62, len, .02), x - s * .017, .88, zc));
  const at = depth => x - s * depth;
  const handle = z1 - (rear ? .14 : .20);
  const speaker = rear ? zc - .1 : z1 - .18;
  // Upholstery, piping and an angled pull grip follow the door pivot.
  b.add(m.beigePlain, place(rbox(.027,.163,len*.79,.012),at(.044),.951,zc,.041));
  b.add(m.black, place(rbox(.077,.048,len*.67,.021),at(.068),.85,zc-.032));
  b.add(m.black, place(rbox(.051,.055,len,.022),at(.034),1.17,zc));
  b.add(m.silver,place(new THREE.BoxGeometry(.005,.006,len*.80),at(.06),1.034,zc,.041));
  b.add(m.trim,place(rbox(.051,.05,.214,.018),at(.082),.935,handle-.055,-.79));
  b.add(m.silver,place(rbox(.006,.013,.182,.002),at(.109),.939,handle-.055,-.79));
  b.add(m.gloss,place(rbox(.026,.066,.168,.012),at(.054),1.073,handle));
  b.add(m.silver,place(rbox(.017,.022,.111,.008),at(.074),1.073,handle,.09));
  b.add(m.needle,place(new THREE.BoxGeometry(.006,.011,.016),at(.07),1.077,handle-.067));
  b.add(m.speaker,place(new THREE.CircleGeometry(.073,28).rotateY(-s*Math.PI/2),at(.046),.677,speaker));
  b.add(m.black,place(new THREE.TorusGeometry(.077,.005,5,28).rotateY(Math.PI/2),at(.045),.677,speaker));
  b.add(m.silver,place(new THREE.TorusGeometry(.074,.0016,4,28).rotateY(Math.PI/2),at(.047),.677,speaker));
}

// the steering wheel: rim, three-spoke hub (meshes named int_wheel_* so player.js pivots and turns them)
function steeringWheel(m, plain = false) {
  const W = FORTUNER_CABIN.wheel, R = W.radius;
  const rim = new THREE.TorusGeometry(R, .0175, 10, 48);
  const hub = [], switches = new Batch();
  // Horn cushion, thumb controls and spoke inlays rotate with the rim.
  switches.add(m.black,place(new THREE.SphereGeometry(1,24,12).scale(.081,.067,.022),0,-.006,-.038));
  for(const s of plain ? [] : [-1,1]){
    hub.push(place(rbox(.062,.052,.025,.009),s*.111,.002,-.014,0,0,s*.14));
    switches.add(m.silver,place(rbox(.059,.005,.008,.002),s*.114,-.026,-.029,0,0,s*.14));
    for(const row of [-1,1])for(const col of [-1,1]){
      const x=s*(.111+col*.011),y=row*.01+col*.002;
      switches.add(m.gloss,place(rbox(.019,.015,.008,.003),x,y,-.03));
      switches.add(m.silver,place(new THREE.BoxGeometry(.007,.0016,.001),x,y,-.0345));
      if(col===1&&row===1)switches.add(m.silver,place(new THREE.BoxGeometry(.0016,.007,.001),x,y,-.0346));
    }
    switches.add(m.silver,place(rbox(.005,.087,.007,.002),s*.026,-.107,-.014,0,0,-s*.15));
  }
  hub.push(rbox(.13, .10, .05, .025).translate(0, -.005, -.016));
  hub.push(rbox(.13, .03, .018, .009).translate(-R * .55, -.012, -.004));
  hub.push(rbox(.13, .03, .018, .009).translate(R * .55, -.012, -.004));
  hub.push(rbox(.035, .10, .018, .009).translate(0, -R * .62, -.004));

  const orient = (g) => g.rotateX(W.tilt).translate(...W.center);
  const mk = (g, mat, name) => { const o = new THREE.Mesh(orient(clean(g)), mat); o.name = name; return o; };
  return [mk(rim, m.black, 'int_wheel_rim'), mk(mergeGeometries(hub.map(clean)), m.trim, 'int_wheel_hub'),
    ...switches.meshes('int_wheel_switches').map(mesh=>{orient(mesh.geometry);return mesh;})];
}

const fabrics = new Map();
function upholstery(base, id) {
  if (fabrics.has(id)) return fabrics.get(id);
  const tone = {
    Hatchback_01: 0xa8a6a1, Hatchback_02: 0x70665a, EV_01: 0xd7d5c9, EV_02: 0x486375,
    Bolero: 0x817465, SUV_04: 0x625550, Luxury_01: 0x935735, Luxury_02: 0xb8a182,
  }[id] ?? 0x70665a;
  const set = { ...base, beige: base.beige.clone(), beigePlain: base.beigePlain.clone() };
  // Reuse the stitched leather textures, balancing out the tan base dye.
  for (const mat of [set.beige, set.beigePlain]) mat.color.set(tone).multiply(new THREE.Color(2.37, 3.32, 5.7));
  fabrics.set(id, set);
  return set;
}

// These cars carry the dash right behind a flat nose, and the cabin does not dent. Drop the faces that only look
// at the inside of the bodywork, so a pushed-in panel is not covered by the back of the dash or of a door card.
const CLOSE_NOSE = /^(M800|Omni|Eeco|Nano|Ambassador|AmbyTaxi|City)$/;
function openBack(mesh, hidden) {
  const g = mesh.geometry, p = g.attributes.position, at = (i) => g.index ? g.index.getX(i) : i, kept = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0, count = g.index ? g.index.count : p.count; i < count; i += 3) {
    a.fromBufferAttribute(p, at(i)); b.fromBufferAttribute(p, at(i + 1)); c.fromBufferAttribute(p, at(i + 2));
    n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
    a.add(b).add(c).divideScalar(3);
    if (!hidden(a, n)) kept.push(at(i), at(i + 1), at(i + 2));
  }
  g.setIndex(kept);
}

export class CarInterior {
  constructor(src, fit = null) {
    const base = materials(), b = new Batch(), C = FORTUNER_CABIN;
    const m = fit ? upholstery(base, fit.id) : base;
    this.group = new THREE.Group(); this.group.name = 'interior';
    const style = fit?.id.startsWith('EV') ? 'ev' : fit?.id.startsWith('Luxury') ? 'luxury'
      : fit?.id.startsWith('Hatchback') ? 'compact' : CLASSIC.test(fit?.id) ? 'classic' : 'suv';
    dashboard(b,m,style);
    console_(b,m,style);
    if (fit) {
      const { shell, hip, length, short } = fit;
      // Fit the dashboard to the bottom of the windscreen, independently
      // of the seat cushion. Low saloons sit much lower than the tall EVs.
      const sx = shell.body * 1.13, sy = (shell.belt - shell.sill) / .72;
      const sz = (shell.front - hip.z) / 1.1;
      this.group.scale.set(sx, sy, sz);
      this.group.position.set(0, shell.belt - 1.235 * sy, hip.z + .08 * sz);
      this.eye = { side: hip.x, height: Math.min(shell.roof - .17, shell.belt + (fit.id === 'EV_02' ? .34 : .25)), ahead: hip.z - .05 };
      // A padded cowl spans the gap from the instrument binnacle to the glass.
      b.add(m.dash,place(rbox(1.48,.055,.27,.019),0,1.189,1.235,.045));
      // The low-poly atlas has open seams below the windscreen. A sloped,
      // inward-facing strip closes the foot of the glass behind the dash.
      const lipHeight = { EV_01: .1, EV_02: .17, SUV_04: .085, Nano: .15 }[fit.id] ?? (style === 'compact' ? .095 : .055);
      b.add(m.dash,place(new THREE.PlaneGeometry(1.49,lipHeight).rotateY(Math.PI),0,1.194+lipHeight*.48,1.273,.36));
      for(const side of [-1,1]) {
        b.add(m.black,place(rbox(.105,.039,.52,.017),side*.73,1.184,.971));
        // its short cabin is wider than the dash: close the corner down to the door
        if (fit.id === 'EV_01') b.add(m.dash,place(new THREE.BoxGeometry(.13,.02,.62),side*.782,1.172,.985));
        b.add(m.vents,place(new THREE.PlaneGeometry(.16,.043).rotateX(-Math.PI/2),side*.58,1.22,1.16));
      }
      const top = (hip.y - .08 - this.group.position.y) / sy;
      const backH = Math.min(.6, (shell.roof - hip.y - .24) / sy);
      const rear = (-length * .235 - this.group.position.z) / sz;
      for (const side of [-1, 1]) {
        seat(b, m, side * Math.abs(hip.x) / sx, .04, top, .50, { backH, pedestal:false });
        b.add(m.trim,place(rbox(.32,.10,.35,.02),side * Math.abs(hip.x) / sx,top-.19,.04));
        b.add(m.lining,place(rbox(.35,.02,.13,.008),side*.31,(shell.roof-.075-this.group.position.y)/sy,.03));
      }
      const aft = short ? -.57 : Math.max(rear-.24,-length*.36/sz);
      if (!short) for (const side of [-1,1]) {
        seat(b,m,side*.30,rear+.10,top-.03,.59,{pedestal:false,backH:backH*.76,recline:.13});
      }
      b.add(m.carpet,place(new THREE.BoxGeometry(1.40,.03,1.09-aft),0,.45,(1.09+aft)/2));
      b.add(m.trim,place(rbox(1.32,.36,.065,.02),0,.63,aft));
      const roofY = (shell.roof - .05 - this.group.position.y) / sy;
      const rearRoof = Math.max(-.88, aft+.28);
      b.add(m.lining,place(rbox(1.05,.021,.19-rearRoof,.009),0,roofY,(rearRoof+.19)/2));
      b.add(m.trim,place(rbox(.195,.032,.16,.009),0,roofY-.026,.075));
      for(const side of [-1,1]){
        b.add(m.lining,place(rbox(.059,.009,.085,.004),side*.051,roofY-.043,.075));
        const buckle=side*(Math.abs(hip.x)/sx-.255);
        b.add(m.black,place(rbox(.036,.106,.055,.009),buckle,top,.006,.16));
        b.add(m.needle,place(rbox(.028,.01,.034,.004),buckle,top+.054,.011,.16));
        if(!short){
          b.add(m.trim,place(rbox(.044,.42,.63,.013),side*.699,.823,rear+.15));
          b.add(m.beigePlain,place(rbox(.032,.102,.55,.01),side*.67,.922,rear+.15));
          b.add(m.black,place(rbox(.09,.042,.34,.016),side*.638,.833,rear+.10));
        }
      }
      const mirrorY = (shell.roof-.14-this.group.position.y)/sy;
      b.add(m.trim,place(new THREE.CylinderGeometry(.009,.009,.12,8),0,mirrorY+.06,.23));
      b.add(m.trim,place(rbox(.25,.075,.034,.012),0,mirrorY,.23));
      b.add(m.mirror,place(new THREE.PlaneGeometry(.23,.056).rotateY(Math.PI),0,mirrorY,.212));
    } else {
      cabinLining(b, m);
      // seats: front buckets, 60:40 middle bench, folding third row
      seat(b, m, C.driverHip[0], C.driverHip[2] + .12, .80, .53);
      seat(b, m, C.passengerHip[0], C.passengerHip[2] + .12, .80, .53);
      bench(b, m, C.rear + .12, .78, 1.34, 3, { recline: .30, backH: .60 });
      bench(b, m, C.third + .12, .72, 1.12, 2, { recline: .34, backH: .50 });
      // rear door trims (fixed to the body)
      for (const s of [-1, 1]) doorTrim(b, m, s * .80, -1.13, -.24, true);
    }
    const cabin = b.meshes('int_cabin'), closeNose = CLOSE_NOSE.test(fit?.id);
    if (closeNose) for (const mesh of cabin) openBack(mesh, (at, n) => at.z > .45 && (n.z > .35 && at.z > .75 || Math.abs(at.x) > .6 && n.x * at.x > 0 && Math.abs(n.x) > .35));
    this.group.add(...cabin);
    // instrument displays
    this.cluster=style==='ev' ? (m.electric ??= evDisplay()) : style==='classic' ? classicCluster() : m.cluster;
    const cl = new THREE.Mesh(new THREE.PlaneGeometry(.32, .12), this.cluster);
    place(cl.geometry, 0, 0, 0, 0, Math.PI, 0); cl.position.set(-.40, 1.158, .652); cl.rotation.x = .18; cl.name = 'int_cluster';
    this.group.add(cl);
    if (style !== 'classic') {
      const sc = new THREE.Mesh(new THREE.PlaneGeometry(.30, .125).rotateY(Math.PI), m.screen);
      sc.position.set(0,style==='ev'||style==='suv'?1.176:1.078,.608);sc.rotation.x=.14;sc.name='int_screen';
      this.group.add(sc);
    }
    this.top = style === 'classic' ? CLASSIC_TOP : SPEEDO;
    this.fuel = style === 'classic' ? .62 : null;
    this.setSpeed = style === 'classic' ? () => {} : digitalSpeed(cl);
    this.setSpeed(0);
    if (style !== 'ev' && style !== 'classic') cl.getObjectByName('int_speed').scale.set(.68, .68, 1);
    // speedo and tacho needles (pivot at each dial centre on the cluster face)
    this.needles = style === 'ev' ? [] : [.0975, -.0975].map((dx) => {
      const p = new THREE.Group(); p.position.set(dx, 0, -.003); cl.add(p);
      const n = new THREE.Mesh(new THREE.PlaneGeometry(.003, .042).translate(0, .017, 0).rotateY(Math.PI), m.needle); p.add(n);
      return p;
    });
    this.wheelMeshes = steeringWheel(m, style === 'classic');
    // The dashboard has different scale factors on each axis. Keep the
    // wheel circular and its buttons rigid throughout a steering rotation.
    if (fit) {
      const wheel = FORTUNER_CABIN.wheel.center;
      const scale = this.group.scale;
      const radiusScale = fit.short ? .90 : .96;
      const lift = fit.id === 'EV_02' ? .038 : 0;
      for (const mesh of this.wheelMeshes) {
        mesh.geometry.translate(-wheel[0], -wheel[1], -wheel[2])
          .scale(radiusScale / scale.x, radiusScale / scale.y, radiusScale / scale.z)
          .translate(wheel[0], wheel[1]+lift, wheel[2]);
      }
    }
    this.group.add(...this.wheelMeshes);
    for (const o of this.group.children) { o.castShadow = false; o.receiveShadow = false; }
    src.add(this.group);
    // front door trims ride on the door pivots so they swing open with the doors
    this.doorMeshes = [];
    for (const [s, name] of [[-1, 'driver'], [1, 'passenger']]) {
      const pivot = src.getObjectByName('front_door_' + name);
      if (!pivot) continue;
      const db = new Batch();
      if (fit) {
        const {body, rear, front, belt, sill} = fit.shell;
        doorTrim(db, m, s * (body-.116), rear+.04, front-.04, false);
        const x=s*(body-.17);
        db.add(m.gloss,place(rbox(.062,.012,.145,.005),x,.875,(rear+front)*.5+.09));
        for(const offset of [.055,.118]){
          db.add(m.trim,place(rbox(.032,.013,.04,.004),x,.885,(rear+front)*.5+offset));
          db.add(m.silver,place(new THREE.BoxGeometry(.02,.002,.005),x,.892,(rear+front)*.5+offset));
        }
        const pocketLength = (front-rear)*.42;
        const pocketZ = rear + (front-rear)*.29;
        db.add(m.trim,place(rbox(.08,.10,pocketLength,.014),x,.65,pocketZ));
        db.add(m.gloss,place(rbox(.046,.01,pocketLength-.04,.004),x,.70,pocketZ));
        if(style==='luxury')db.add(m.wood,place(rbox(.02,.054,(front-rear)*.72,.009),x,1.1,(front+rear)*.5));
        for (const parts of db.parts.values()) for (const g of parts) {
          g.translate(0,-.57,0).scale(1,(belt-sill-.06)/.63,1).translate(0,sill+.03,0);
        }
      } else doorTrim(db, m, s * .733, -.12, .72, false);
      src.updateMatrixWorld(true);
      const toDoor = pivot.matrixWorld.clone().invert().multiply(src.matrixWorld);
      for (const mesh of db.meshes('int_door_' + name)) { if (closeNose) openBack(mesh, (at, n) => n.x * s > .35); mesh.geometry.applyMatrix4(toDoor); pivot.add(mesh); this.doorMeshes.push(mesh); }
      // the rig's flat door card reads white through the glass: make it the black trim underneath
      pivot.traverse((o) => { if (o.isMesh && /door_card/i.test(o.name)) o.material = m.trim; });
    }
    this.night = -1;
  }
  dispose() {   // geometry is per car; the materials are shared by every interior
    for (const root of [this.group, ...this.doorMeshes, ...this.wheelMeshes]) root.traverse((o) => o.geometry?.dispose());
  }
  // speed in m/s; night 0..1 dims the displays to a soft glow
  update(speed, night) {
    const kmh = Math.abs(speed) * 3.6, sweep = Math.PI * 1.5;
    const rpm = kmh < 1 ? .8 : .9 + (kmh % 38) / 38 * 2.1 + kmh / 120;
    // the cluster faces -z, so a needle sweeping clockwise for the driver turns positive about +z
    this.setSpeed(kmh);
    if (this.needles.length) {
      this.needles[1].rotation.z = -Math.PI * .75 + Math.min(1, kmh / this.top) * sweep;
      this.needles[0].rotation.z = -Math.PI * .75 + (this.fuel ?? Math.min(1, rpm / 6)) * sweep;
    }
    const n = Math.round(THREE.MathUtils.clamp(+night || 0, 0, 1) * 20) / 20;
    if (n !== this.night) {
      this.night = n;
      // bright enough to read in the afternoon glare, a soft glow at night
      this.cluster.emissiveIntensity = THREE.MathUtils.lerp(.55, .3, n);
      M.screen.emissiveIntensity = THREE.MathUtils.lerp(.5, .24, n);
    }
  }
}

// ---------- Scorpio Classic S11 ----------
// The dash, seats, wheel and linings are modelled in the car's own GLB (tools/vehicles/scorpio-classic/cabin.py).
// This adds what moves or lights up: needles, digits, the touchscreen with the city map and clock, switch legends.
let S11;
function s11Materials() {
  if (S11) return S11;
  const grain = leatherTex('#f1efec', null, false);
  const cloth = (color, roughness, extra) => indoors(new THREE.MeshStandardMaterial({ color, roughness, map: grain, envMapIntensity: .45, ...extra }));
  const plain = (color, roughness, extra) => indoors(new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: .45, ...extra }));
  const face = canvas(1024, 416, (g, w, h) => {
    g.fillStyle = '#040506'; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const dial = (cx, marks, every, label, unit, red) => {
      const cy = h / 2, r = 184;
      const wash = g.createRadialGradient(cx, cy, 40, cx, cy, r);
      wash.addColorStop(0, '#0a0d11'); wash.addColorStop(.72, '#0c1218'); wash.addColorStop(1, '#16222d');
      g.fillStyle = wash; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      for (let i = 0; i <= marks; i++) {
        const a = Math.PI * (.75 + 1.5 * i / marks), c = Math.cos(a), s = Math.sin(a), big = i % every === 0;
        g.strokeStyle = i / marks >= red ? '#ff4a35' : '#eef3f6'; g.lineWidth = big ? 6 : 2.5;
        g.beginPath(); g.moveTo(cx + c * 176, cy + s * 176); g.lineTo(cx + c * (big ? 152 : 162), cy + s * (big ? 152 : 162)); g.stroke();
        if (big) { g.fillStyle = '#f4f7f9'; g.font = '600 30px Helvetica, Arial'; g.fillText(label(i), cx + c * 124, cy + s * 124); }
      }
      g.fillStyle = '#9fb0bc'; g.font = '500 20px Helvetica, Arial'; g.fillText(unit, cx, cy + 74);
    };
    dial(192, 30, 5, (i) => String(i / 5), 'x1000 r/min', .75);
    dial(832, 40, 4, (i) => String(i * 5), 'km/h', 2);
    // the small display between the dials: speed on top, fuel and engine temperature below
    g.fillStyle = '#0a141b'; g.fillRect(414, 58, 196, 300);
    g.strokeStyle = '#223440'; g.lineWidth = 3; g.strokeRect(414, 58, 196, 300);
    g.fillStyle = '#a9bcc8'; g.font = '500 22px Helvetica, Arial'; g.fillText('km/h', 512, 212);
    const bar = (y, a, b, level) => {
      g.fillStyle = '#a9bcc8'; g.font = '600 22px Helvetica, Arial'; g.fillText(a, 434, y); g.fillText(b, 590, y);
      for (let i = 0; i < 8; i++) { g.fillStyle = i < level ? '#d9e8f0' : '#1c2c36'; g.fillRect(452 + i * 15, y - 9, 11, 18); }
    };
    bar(268, 'E', 'F', 5); bar(314, 'C', 'H', 4);
  });
  const legends = canvas(1024, 84, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = g.fillStyle = '#ffffff'; g.lineWidth = 5; g.lineCap = 'round'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const at = [0, 1, 2, 3, 4, 5].map((i) => w / 2 + (i - 2.5) * .042 / .246 * w);
    const c = h / 2, line = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
    g.font = '700 34px Helvetica, Arial'; g.fillText('A/C', at[0], c + 2);
    for (const s of [-1, 1]) line(at[1] + s * 26, c, at[1] + s * 6, c, at[1] + s * 14, c - 10, at[1] + s * 6, c, at[1] + s * 14, c + 10);   // recirculate
    g.fillStyle = '#ff5a48'; g.strokeStyle = '#ff5a48'; line(at[2], c - 22, at[2] + 26, c + 20, at[2] - 26, c + 20, at[2], c - 22); g.strokeStyle = g.fillStyle = '#ffffff';
    line(at[3] - 24, c + 18, at[3] - 18, c - 16, at[3] + 18, c - 16, at[3] + 24, c + 18, at[3] - 24, c + 18);                               // screen demist
    line(at[4] - 24, c - 16, at[4] + 24, c - 16, at[4] + 24, c + 16, at[4] - 24, c + 16, at[4] - 24, c - 16);
    for (const x of [-10, 0, 10]) { line(at[3] + x, c + 8, at[3] + x, c - 6); line(at[4] + x, c + 6, at[4] + x, c - 6); }
    g.beginPath(); g.arc(at[5], c, 17, -1.1, 4.25); g.stroke(); line(at[5], c - 22, at[5], c - 4);
  });
  return S11 = {
    int_beige: cloth(new THREE.Color().setRGB(.360, .285, .196), .70),
    int_leather: cloth(new THREE.Color().setRGB(.360, .282, .190), .56),
    int_leather_black: cloth(new THREE.Color().setRGB(.0155, .0150, .0148), .52),
    int_black: cloth(new THREE.Color().setRGB(.0140, .0140, .0146), .66),
    int_headliner: plain(new THREE.Color().setRGB(.330, .300, .250), .96, { envMapIntensity: .3 }),
    int_carpet: plain(new THREE.Color().setRGB(.0150, .0140, .0130), 1, { envMapIntensity: .2 }),
    int_gloss: plain(new THREE.Color().setRGB(.0045, .0045, .0050), .14, { envMapIntensity: .4 }),
    int_screen: plain(new THREE.Color().setRGB(.0030, .0032, .0036), .14, { envMapIntensity: .4 }),
    int_silver: plain(new THREE.Color().setRGB(.46, .46, .47), .34, { metalness: .85, envMapIntensity: .8 }),
    face: new THREE.MeshStandardMaterial({ map: face, emissiveMap: face, emissive: 0xffffff, emissiveIntensity: .55, roughness: .35, envMapIntensity: .3 }),
    legends: new THREE.MeshBasicMaterial({ map: legends, transparent: true, depthWrite: false, toneMapped: true, color: 0x9aa4aa }),
    needle: new THREE.MeshBasicMaterial({ color: 0xff4a24 }),
    hub: plain(new THREE.Color().setRGB(.012, .012, .013), .4),
  };
}

const SCREEN_W = 448, SCREEN_H = 253, near = new THREE.Vector3();
class ScorpioInterior {
  constructor(src) {
    const m = s11Materials(), D = SCORPIO_S11_DASH;
    this.eye = D.eye;
    this.group = new THREE.Group(); this.group.name = 'interior';
    src.traverse((o) => { if (o.isMesh && m[o.material.name] && /^int_/.test(o.material.name)) o.material = m[o.material.name]; });
    const pane = ({ at, size, tilt }, material, name) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size).rotateY(Math.PI), material);
      mesh.position.set(...at); mesh.rotation.x = tilt; mesh.name = name; this.group.add(mesh); return mesh;
    };
    const dials = pane(D.dials, m.face, 'int_cluster');
    this.setSpeed = digitalSpeed(dials);
    const digits = dials.getObjectByName('int_speed'); digits.scale.set(.56, .56, 1); digits.position.y = .026;
    this.needles = [D.dials.gap, -D.dials.gap].map((x) => {
      const pivot = new THREE.Group(); pivot.position.set(x, 0, -.0032); dials.add(pivot);
      const blade = new THREE.BufferGeometry();   // a tapered pointer with a short tail
      blade.setAttribute('position', new THREE.Float32BufferAttribute([-.0014, -.012, 0, -.0005, .0505, 0, .0005, .0505, 0, .0014, -.012, 0], 3));
      blade.setIndex([0, 1, 2, 0, 2, 3]); blade.computeVertexNormals();
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(.0072, .0080, .003, 24).rotateX(-Math.PI / 2).translate(0, 0, -.0012), m.hub);
      pivot.add(new THREE.Mesh(blade, m.needle), cap); return pivot;
    });
    pane(D.keys, m.legends, 'int_legends').renderOrder = 1;
    const c = this.canvas = document.createElement('canvas'); c.width = SCREEN_W; c.height = SCREEN_H;
    const map = this.map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
    this.display = new THREE.MeshStandardMaterial({ color: 0x15181a, map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: .62, roughness: .16, envMapIntensity: .35 });
    const screen = pane(D.screen, this.display, 'int_screen');
    // the picture is redrawn only while someone sits in the car
    screen.onBeforeRender = (_, __, camera) => { this.watched = near.setFromMatrixPosition(screen.matrixWorld).distanceToSquared(camera.position) < 2.2; };
    this.drawn = -Infinity; this.picture(); this.setSpeed(0);
    src.add(this.group);
    this.night = -1; this.rpm = .8;
  }
  picture() {
    const g = this.canvas.getContext('2d'), city = document.getElementById('minimap'), split = 292;
    g.fillStyle = '#0b1014'; g.fillRect(0, 0, SCREEN_W, SCREEN_H);
    g.save(); g.beginPath(); g.rect(0, 0, split, SCREEN_H); g.clip();
    g.fillStyle = '#1c262b'; g.fillRect(0, 0, split, SCREEN_H);
    if (city?.width) { const s = 1.62 * 190 / city.width, w = city.width * s; g.drawImage(city, (split - w) / 2, (SCREEN_H - w) / 2, w, w); }
    g.restore();
    const [time = '--:--', half = ''] = (document.getElementById('clockTime')?.textContent || '').trim().split(/\s+/);
    g.fillStyle = '#131b21'; g.fillRect(split, 0, SCREEN_W - split, SCREEN_H);
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    const x = (split + SCREEN_W) / 2;
    g.fillStyle = '#f2f6f8'; g.font = '600 46px Helvetica, Arial'; g.fillText(time, x, 62);
    g.fillStyle = '#9db0bc'; g.font = '500 17px Helvetica, Arial'; g.fillText(half ? half + '  ·  Patna' : 'Patna', x, 88);
    g.strokeStyle = '#26343e'; g.lineWidth = 2; g.beginPath(); g.moveTo(split + 16, 106); g.lineTo(SCREEN_W - 16, 106); g.stroke();
    ['Map', 'Radio', 'Phone'].forEach((name, i) => {
      const y = 118 + i * 43;
      g.fillStyle = i ? '#1b2730' : '#1f6f86'; g.beginPath(); g.roundRect(split + 14, y, SCREEN_W - split - 28, 35, 8); g.fill();
      g.fillStyle = '#e6eef2'; g.font = '500 18px Helvetica, Arial'; g.fillText(name, x, y + 24);
    });
    this.map.needsUpdate = true;
  }
  update(speed, night) {
    const kmh = Math.abs(speed) * 3.6, sweep = Math.PI * 1.5, now = performance.now();
    // five gears: revs climb through each and drop at the change
    const rpm = kmh < 1 ? .8 : Math.min(4.2, .9 + (kmh % 34) / 34 * 1.9 + kmh / 140);
    this.rpm += (rpm - this.rpm) * .2;
    this.setSpeed(kmh);
    this.needles[0].rotation.z = -Math.PI * .75 + this.rpm / 6 * sweep;
    this.needles[1].rotation.z = -Math.PI * .75 + Math.min(1, kmh / SPEEDO) * sweep;
    if (this.watched && now - this.drawn > 400) { this.drawn = now; this.picture(); }
    this.watched = false;
    const n = Math.round(THREE.MathUtils.clamp(+night || 0, 0, 1) * 20) / 20;
    if (n !== this.night) {
      this.night = n; const m = s11Materials();
      m.face.emissiveIntensity = THREE.MathUtils.lerp(.62, .42, n);
      m.legends.color.setScalar(THREE.MathUtils.lerp(.42, .30, n));
      this.display.emissiveIntensity = THREE.MathUtils.lerp(.66, .26, n);
    }
  }
  dispose() {
    this.group.traverse((o) => o.geometry?.dispose());
    this.map.dispose(); this.display.dispose();
  }
}

// ---------- the inside of the body, as the driver sees it ----------
// Several bodies are a single skin, so from the seat their roof, pillars and doors are bare paint, or nothing at all where
// the paint is one-sided. In first person the panels round the seats are drawn once more in trim colours. The copies share
// the panels' vertices, dents included, and only add a list of the triangles that belong to the cabin.
// box: half-width, rear and front Z, floor and roof Y. belt: headliner above it, dark trim below. panels: material names.
const LINED = /^(carpaint|cabin_lining)$/, DARK_TRIM = /^(gloss_black|black_plastic|seam)$/;
const linerBoxes = {
  Thar: { body: .83, rear: -1.72, front: .67, sill: .6, belt: 1.32, roof: 1.92, panels: /^aiStandardSurface(21|25|43)SG$/, tones: [0x77787c, 0x1f2022] },
  Ace: { body: .76, rear: .44, front: 1.84, sill: .5, belt: 1.09, roof: 1.9 },
  Truck: { body: 1.21, rear: 1.86, front: 4.1, sill: 1.4, belt: 2.1, roof: 3.2, panels: /^Material\.001$/ },
  Bus: { body: 1.5, rear: 3.2, front: 5.32, sill: 1.3, belt: 2.25, roof: 3.6, panels: /^Body_Paint$/ },
  Fortuner: { body: .87, rear: -2.1, front: 1.12, sill: .5, belt: 1.27, roof: 1.84, panels: /(body_parts3SG|frontDoor_L_008_GEOSG)$/ },
};
linerBoxes.Roxx = { ...linerBoxes.Thar, rear: -2.1 };
const liners = new Map();
function linerMaterial(tones, side, alphaMap) {
  const key = tones.join() + side + (alphaMap?.uuid || '');
  if (liners.has(key)) return liners.get(key);
  const material = indoors(new THREE.MeshStandardMaterial({
    name: 'Cabin liner', roughness: .93, envMapIntensity: .3, side,
    polygonOffset: true, polygonOffsetFactor: -.5, polygonOffsetUnits: -2,
    ...(alphaMap && { alphaMap, alphaTest: .5 }),
  }));
  const [upper, lower] = tones.map((tone) => ({ value: new THREE.Color(tone) }));
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { linerUpper: upper, linerLower: lower });
    shader.vertexShader = 'attribute float aboveBelt; varying float vAboveBelt;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAboveBelt = aboveBelt;');
    shader.fragmentShader = 'uniform vec3 linerUpper; uniform vec3 linerLower; varying float vAboveBelt;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb = mix(linerLower, linerUpper, smoothstep(-.003, .003, vAboveBelt));`);
  };
  material.customProgramCacheKey = () => 'cabin-liner';
  liners.set(key, material);
  return material;
}
// The tint that hides a cabin from outside would leave its driver in the dark: from the seat every pane is clear.
const PANES = /^(Vehicle glazing|Front door glazing|Fortuner laminated glass|.+_display30SG)$/, clearPanes = new Map(), clearGlass = new Set();
function clearPane(tinted) {
  if (clearPanes.has(tinted)) return clearPanes.get(tinted);
  const pane = tinted.clone();
  const sheets = tinted.name.startsWith('Fortuner');   // each of its panes is several, and their frosted edges add up
  pane.opacity = sheets ? .02 : .14; pane.envMapIntensity = .4;
  if (!sheets) { pane.onBeforeCompile = tinted.onBeforeCompile; pane.customProgramCacheKey = tinted.customProgramCacheKey; }
  clearPanes.set(tinted, pane); clearGlass.add(pane);
  return pane;
}
// The windows of the low-poly bodies are cut by a mask with few texels to the metre, and its steps drew a scalloped edge
// this close to the eye. A small blur leaves the edge where it is and straightens it.
const straight = new WeakSet();
function straighten(mask) {
  const canvas = mask?.image;
  if (!canvas?.getContext || straight.has(mask)) return;
  straight.add(mask);
  const copy = document.createElement('canvas'), ctx = canvas.getContext('2d');
  copy.width = canvas.width; copy.height = canvas.height;
  copy.getContext('2d').drawImage(canvas, 0, 0);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  let n = 0;
  for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (x * x + y * y <= 5) {
    ctx.globalAlpha = 1 / ++n;   // the running mean of the shifted copies
    ctx.drawImage(copy, x, y);
  }
  ctx.restore();
  mask.needsUpdate = true;
}
export class CabinLiner {
  constructor(src, box) {
    this.panes = [];
    src.traverse((o) => { if (o.isMesh && PANES.test(o.material.name)) this.panes.push({ mesh: o, tinted: o.material }); });
    this.parts = [];
    if (box) this.line(src, box);
  }
  line(src, box) {
    const { body, rear, front, sill, belt, roof, panels = LINED, tones = [0x8e877b, 0x232325], corner, paint } = box;
    src.updateMatrixWorld(true);
    const toCar = src.matrixWorld.clone().invert(), m = new THREE.Matrix4(), v = new THREE.Vector3(), found = [];
    src.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.material.transparent || /^(int_|wheel\d|head|tail|plate|body_unlit)/.test(o.name)) return;
      const { name, side, userData, alphaMap } = o.material;
      if (userData.cabinLining) { straighten(alphaMap); found.push([o, linerMaterial(tones, THREE.DoubleSide, alphaMap)]); }
      else if (panels.test(name) || paint && userData.paint) found.push([o, linerMaterial(tones, name === 'cabin_lining' ? side : THREE.DoubleSide)]);
      else if (panels === LINED && DARK_TRIM.test(name)) found.push([o, linerMaterial([name === 'seam' ? tones[0] : 0x141516, 0x141516], THREE.DoubleSide)]);
    });
    const point = [0, 1, 2].map(() => new THREE.Vector3()), edge = new THREE.Vector3();
    // Ahead of the windscreen's foot only its pillars are inside: they rise, where the bonnet and the scuttle lie flat.
    // The low-poly bodies cut their glass out of one panel that runs from pillar to pillar, and rises well above the belt.
    const inside = (mask, trim) => {
      const [a, b, c] = point, x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3;
      if (Math.abs(x) > (y < belt ? body + .1 : body) || y < sill || y > roof || z < rear || z > front + .45) return false;
      if (y > belt && Math.max(Math.abs(a.x), Math.abs(b.x), Math.abs(c.x)) > body + .02) return false;   // a mirror
      if (z < front || mask && (Math.max(a.y, b.y, c.y) > belt + .1 || y < belt && Math.abs(x) > body * .9)) return true;
      if (trim && y < belt) return z < front + .32;   // the rubber at the foot of the glass
      if (corner && Math.abs(x) > corner && z < front + .25) return true;
      const normal = v.subVectors(b, a).cross(edge.subVectors(c, a)).normalize();
      return y > belt - .04 && Math.abs(x) > body * .72 && Math.abs(normal.y) < .72;
    };
    for (const [source, material] of found) {
      const { position, normal, uv } = source.geometry.attributes, index = source.geometry.index, xyz = new Float32Array(position.count * 3);
      m.multiplyMatrices(toCar, source.matrixWorld);
      const height = new Float32Array(position.count);
      for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).applyMatrix4(m).toArray(xyz, i * 3);
        height[i] = v.y - belt;
      }
      const keep = [];
      for (let i = 0, n = index ? index.count : position.count; i < n; i += 3) {
        const t = [0, 1, 2].map((k) => index ? index.getX(i + k) : i + k);
        t.forEach((k, i) => point[i].fromArray(xyz, k * 3));
        if (inside(material.alphaMap, DARK_TRIM.test(source.material.name))) keep.push(...t);
      }
      if (!keep.length) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', position); geometry.setAttribute('normal', normal);
      if (material.alphaMap) geometry.setAttribute('uv', uv);
      geometry.setAttribute('aboveBelt', new THREE.BufferAttribute(height, 1));
      geometry.setIndex(keep);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'int_liner'; mesh.visible = false; mesh.userData.noReflect = true;
      mesh.position.copy(source.position); mesh.quaternion.copy(source.quaternion); mesh.scale.copy(source.scale);
      source.parent.add(mesh);
      this.parts.push({ source, mesh });
    }
  }
  show(on) {
    if (this.extra) this.extra.visible = on;
    for (const pane of this.panes) {
      const clear = clearGlass.has(pane.mesh.material);
      if (on && !clear) { pane.tinted = pane.mesh.material; pane.mesh.material = clearPane(pane.tinted); }
      else if (!on && clear) pane.mesh.material = pane.tinted;
    }
    for (const { source, mesh } of this.parts) {
      mesh.visible = on;
      if (!on) continue;
      // a dent moves the panel to a copy of its geometry
      const { position, normal } = source.geometry.attributes, own = mesh.geometry.attributes;
      if (own.position !== position) mesh.geometry.setAttribute('position', position);
      if (own.normal !== normal) mesh.geometry.setAttribute('normal', normal);
    }
  }
  dispose() {
    this.extra?.geometry.dispose();
    for (const geometry of this.own || []) geometry.dispose();
    // the shared vertices belong to the panels
    for (const { mesh } of this.parts) {
      for (const name of ['position', 'normal', 'uv']) mesh.geometry.deleteAttribute(name);
      mesh.geometry.dispose(); mesh.removeFromParent();
    }
  }
}
// A cabin that came with the car's GLB is under its roof too: what is used inside only gets the street lamps' share of a cabin.
function shadeCabin(src, half, front) {
  src.updateMatrixWorld(true);
  const toCar = src.matrixWorld.clone().invert(), box = new THREE.Box3(), m = new THREE.Matrix4(), within = new Map();
  src.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.material.transparent) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    const { min, max } = box.copy(o.geometry.boundingBox).applyMatrix4(m.multiplyMatrices(toCar, o.matrixWorld));
    const inside = /(^|_)int_/.test(o.name) || max.z < front && min.x > -half && max.x < half && min.y > .3 && !/^(wheel\d|head_|tail|plate|body_)/.test(o.name);
    within.set(o.material, inside && within.get(o.material) !== false);
  });
  for (const [material, inside] of within) {
    if (!inside || !material.isMeshStandardMaterial || 'INDOORS' in (material.defines || {})) continue;
    indoors(material); material.needsUpdate = true;
  }
}
// Slivers that cross the driver's view: the Ambassador's scuttle comes up through the top of the dash.
const slivers = {
  Ambassador: ['black_plastic', ({ x, y, z }) => Math.abs(x) < .2 && y > 1.03 && z > .8 && z < 1],
};
slivers.AmbyTaxi = slivers.Ambassador;
function dropSlivers(src, [name, crosses]) {
  src.updateMatrixWorld(true);
  const own = [], m = new THREE.Matrix4(), toCar = src.matrixWorld.clone().invert(), at = new THREE.Vector3();
  src.traverse((o) => {
    if (!o.isMesh || o.material.name !== name) return;
    m.multiplyMatrices(toCar, o.matrixWorld);
    o.geometry = o.geometry.clone(); own.push(o.geometry);
    openBack(o, (centre) => crosses(at.copy(centre).applyMatrix4(m)));
  });
  return own;
}
// The models of the low preset lost their steering wheels: they get the kit's own, where the driver holds it.
// Their pillars and roof are bare paint inside, too.
const KEPT_WHEEL = /^(Truck|Creta)$/;
function kitWheel(src, fit) {
  const parts = [];
  src.traverse((o) => { if (o.isMesh && /^int_(wheel_rim|horn_pad)/.test(o.name)) parts.push(o); });
  if (parts.some((o) => /rim/.test(o.name))) return null;
  for (const pad of parts) pad.visible = false;
  const [x, y, z] = FORTUNER_CABIN.wheel.center;
  // the bus still has its horn button and the knob on its rim
  const big = fit.x < -.65, size = fit.span / (big ? .203 : .17), lean = big ? fit.rake - FORTUNER_CABIN.wheel.tilt : 0;
  return steeringWheel(materials()).map((mesh) => {
    mesh.geometry.translate(-x, -y, -z).rotateX(lean).scale(size, size, size).translate(fit.controlX, fit.controlY, fit.controlZ);
    src.add(mesh);
    return mesh.geometry;
  });
}
export function lineCabin(variant, src, shell, length, width, fit, simple) {
  if (fit && !shell && !/^(Bus|Truck)$/.test(variant)) shadeCabin(src, width / 2 - .04, fit.z + 1.2);
  const wheel = simple && fit && !shell && !KEPT_WHEEL.test(variant) && kitWheel(src, fit);
  const box = linerBoxes[variant] || simple && fit && !shell && { body: width / 2 - .02, rear: -length * .42, front: fit.controlZ + .55, sill: fit.floor, belt: fit.controlY + .12, roof: fit.roof + .2, paint: true } || shell && { ...shell, body: shell.body + .02, belt: shell.belt + .05, rear: -length * .42, roof: shell.roof + .16, corner: variant === 'Nano' && .3 };
  const own = slivers[variant] && dropSlivers(src, slivers[variant]);
  const liner = new CabinLiner(src, box);
  liner.own = [...own || [], ...wheel || []];
  // the Ace's floor ends short of the nose: carpet up to a toe board, or the road shows under the dash
  // the feet of the Omni's pillars are open towards the dash
  // the bus of the low preset came without the driver's seat
  const fill = variant === 'Bus' && simple ? [place(rbox(.5, .13, .58, .045), fit.x, fit.cushion - .062, 3.8, -.03), place(rbox(.5, .62, .11, .045), fit.x, fit.cushion + .3, 3.49, -.14)]
    : variant === 'Ace' ? [place(new THREE.BoxGeometry(1.46, .012, 1.3), 0, .53, 1.2), place(new THREE.BoxGeometry(1.46, .62, .012), 0, .8, 1.8, .22)]
    : variant === 'Omni' ? [-1, 1].map((side) => place(new THREE.BoxGeometry(.03, .16, .2), side * .64, 1.05, 1.4)) : null;
  if (fill) {
    const extra = liner.extra = new THREE.Mesh(mergeGeometries(fill.map(clean)), variant === 'Ace' ? materials().carpet : materials().trim);
    extra.name = 'int_filler'; extra.visible = false; extra.userData.noReflect = true;
    src.add(extra);
  }
  return liner;
}

// ---------- Thar and Thar Roxx ----------
// Their cabin is modelled in the GLB, round a steering wheel 20 cm lower than where the driver's lap lets it stand. The
// dash comes up with the wheel, to the foot of the windscreen, and the instruments a little further to be read over the hub.
const DASH_RISE = .09, DIAL_RISE = .185;
class TharInterior {
  constructor(src) {
    this.eye = { side: -.40, height: 1.627, ahead: -.22 };
    this.group = new THREE.Group(); this.group.name = 'interior'; src.add(this.group);
    const box = new THREE.Box3(), m = materials();
    this.needles = [];
    src.traverse((o) => {
      const part = o.isMesh && /int_(.+?)(?:_?\d*)$/.exec(o.name)?.[1];
      if (!part) return;
      if (/^(cluster_face|dial|dial_ring|hood)$/.test(part)) o.position.y += DIAL_RISE;
      else if (part === 'dash_top' && /^door/.test(o.name)) o.visible = false;   // the door's own slice would stand in its window
      else if (/^(dash_top|dash_band|vent|vent_fin|vent_ring|grab|screen|screen_bezel)$/.test(part)) o.position.y += DASH_RISE;
      else if (part === 'cowl') o.position.y += .07;
      else if (part === 'stalk') o.position.y += .2;
      else if (/^(dash|glovebox|stack)$/.test(part)) {   // stands on its foot and grows
        o.updateMatrix(); o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox).applyMatrix4(o.matrix);
        const { min, max } = box, grow = 1 + DASH_RISE / (max.y - min.y);
        o.scale.y *= grow; o.position.y = min.y + (o.position.y - min.y) * grow;
      }
      if (/^(dash_top|cowl)$/.test(part)) o.scale.x *= .95;   // the body narrows towards the glass
      if (part === 'irvm_glass') o.material = m.mirror;
    });
    // the printed dials carry fixed pointers: revs and road speed over them
    [-.31, -.49].forEach((x, i) => {
      const face = new THREE.CircleGeometry(.053, 40).rotateY(Math.PI), { position, uv } = face.attributes;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, ((i ? 412 : 100) - position.getX(k) / .053 * 87) / 512, .5 + position.getY(k) / .053 * 87 / 192);
      const dial = new THREE.Mesh(face, m.cluster), pivot = new THREE.Group();
      dial.name = 'int_dial_face'; dial.position.set(x, 1.095 + DIAL_RISE, .332);
      pivot.position.z = -.003; pivot.add(new THREE.Mesh(new THREE.PlaneGeometry(.0032, .05).translate(0, .019, 0).rotateY(Math.PI), m.needle));
      dial.add(pivot); this.group.add(dial); this.needles.push(pivot);
    });
    this.night = -1; this.update(0, 0);
  }
  update(speed, night) {
    const kmh = Math.abs(speed) * 3.6, sweep = Math.PI * 1.5;
    this.needles[0].rotation.z = -Math.PI * .75 + (kmh < 1 ? .8 : Math.min(4.2, .9 + (kmh % 34) / 34 * 1.9 + kmh / 140)) / 6 * sweep;
    this.needles[1].rotation.z = -Math.PI * .75 + Math.min(1, kmh / SPEEDO) * sweep;
    const n = Math.round(THREE.MathUtils.clamp(+night || 0, 0, 1) * 20) / 20;
    if (n !== this.night) materials().cluster.emissiveIntensity = THREE.MathUtils.lerp(.55, .3, this.night = n);
  }
  dispose() { this.group.traverse((o) => o.geometry?.dispose()); }
}

// ---------- Innova ----------
// Its GLB has a whole cabin. Only the touchscreen's picture is replaced: the scanned one showed real apps and makers.
class InnovaInterior {
  constructor(src) {
    this.eye = { side: -.39, height: 1.471, ahead: .13 };
    this.screen = new THREE.Mesh(new THREE.PlaneGeometry(.268, .146).rotateY(Math.PI), materials().screen);
    this.screen.name = 'int_screen'; this.screen.position.set(-.004, 1.239, .7345); this.screen.rotation.x = .134;
    // and the maker's name under it
    this.strip = new THREE.Mesh(new THREE.PlaneGeometry(.05, .02).rotateY(Math.PI), materials().gloss);
    this.strip.position.set(0, -.0815, -.004); this.screen.add(this.strip);
    src.add(this.screen);
    this.night = -1;
  }
  update(speed, night) {
    const n = Math.round(THREE.MathUtils.clamp(+night || 0, 0, 1) * 20) / 20;
    if (n !== this.night) M.screen.emissiveIntensity = THREE.MathUtils.lerp(.5, .24, this.night = n);
  }
  dispose() { this.screen.geometry.dispose(); this.strip.geometry.dispose(); }
}

// ---------- Truck ----------
// Its own GLB has the dash and the wheel. The instrument panel is a bare white sheet, and the wheel wears a maker's badge.
class TruckInterior {
  constructor(src) {
    this.eye = { side: -.61, height: 2.675, ahead: 3.195 };
    src.traverse((o) => { if (o.isMesh && o.material.name === 'METAL') o.visible = false; });
    this.face = classicCluster();
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(.332, .1245).rotateY(Math.PI), this.face);
    this.panel.name = 'int_cluster'; this.panel.position.set(-.622, 2.079, 3.883); this.panel.rotation.x = .468;
    const sheet = new THREE.Mesh(new THREE.CircleGeometry(1, 40).scale(.295, .168, 1).rotateY(Math.PI), new THREE.MeshStandardMaterial({ color: 0x08090a, roughness: .5, envMapIntensity: .3 }));
    sheet.position.set(-.02, -.012, .002); this.panel.add(sheet); this.sheet = sheet;
    // a blank cap over the maker's mark on the middle of the dash
    const cap = new THREE.Mesh(new THREE.CircleGeometry(.026, 28).rotateY(Math.PI), sheet.material);
    cap.position.set(.604, .067, -.0605); this.panel.add(cap);
    this.needles = [.101, -.101].map((x) => {
      const pivot = new THREE.Group(); pivot.position.set(x, 0, -.003);
      pivot.add(new THREE.Mesh(new THREE.PlaneGeometry(.003, .046).translate(0, .018, 0).rotateY(Math.PI), materials().needle));
      this.panel.add(pivot);
      return pivot;
    });
    src.add(this.panel);
    this.night = -1; this.update(0, 0);
  }
  update(speed, night) {
    const sweep = Math.PI * 1.5;
    this.needles[0].rotation.z = (-.5 + .62) * sweep;
    this.needles[1].rotation.z = (-.5 + Math.min(1, Math.abs(speed) * 3.6 / CLASSIC_TOP)) * sweep;
    const n = Math.round(THREE.MathUtils.clamp(+night || 0, 0, 1) * 20) / 20;
    if (n !== this.night) this.face.emissiveIntensity = THREE.MathUtils.lerp(.55, .3, this.night = n);
  }
  dispose() { this.panel.traverse((o) => o.geometry?.dispose()); this.sheet.material.dispose(); }
}

export function buildInterior(variant, src) {
  if (variant === 'Innova') return new InnovaInterior(src);
  if (variant === 'Truck') return new TruckInterior(src);
  if (variant === SCORPIO_S11) return new ScorpioInterior(src);
  if (variant === 'Thar' || variant === 'Roxx') return new TharInterior(src);
  return variant === FORTUNER ? new CarInterior(src) : null;
}

// Shared instanced cabin for the traffic batch. Keep the window sightlines
// filled before a takeover without duplicating instruments per distant car.
const trafficTrim = new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78});
// A stuffed cushion, w wide, h tall and l long: flat faces joined by rolled edges. The edges are single bevels
// whose corners keep the normals of the faces they join, so the light rolls over them at 44 triangles a piece.
function cushion(w, h, l, r) {
  const half = [w / 2, h / 2, l / 2], R = Math.min(r, ...half.map((h) => h * .62)), pos = [], nor = [], index = [];
  const id = (sx, sy, sz, axis) => ((sx > 0) * 4 + (sy > 0) * 2 + (sz > 0)) * 3 + axis;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let a = 0; a < 3; a++) {
    const s = [sx, sy, sz];
    for (let k = 0; k < 3; k++) { pos.push(s[k] * (half[k] - (k === a ? 0 : R))); nor.push(k === a ? s[k] : 0); }
  }
  const p = (i) => new THREE.Vector3().fromArray(pos, i * 3), n = new THREE.Vector3(), m = new THREE.Vector3();
  const tri = (a, b, c) => {   // wound to face away from the middle
    const A = p(a), B = p(b), C = p(c);
    n.crossVectors(B.clone().sub(A), C.clone().sub(A)); m.copy(A).add(B).add(C);
    if (n.dot(m) < 0) index.push(a, c, b); else index.push(a, b, c);
  };
  const S = [-1, 1], at = (axis, u, v, e) => { const s = [0, 0, 0]; s[axis] = e; s[(axis + 1) % 3] = u; s[(axis + 2) % 3] = v; return s; };
  for (let a = 0; a < 3; a++) {
    for (const e of S) { const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => id(...at(a, u, v, e), a)); tri(q[0], q[1], q[2]); tri(q[0], q[2], q[3]); }
    const b = (a + 1) % 3, c = (a + 2) % 3;   // the four edges that run along axis a, between faces b and c
    for (const u of S) for (const v of S) {
      const lo = at(a, u, v, -1), hi = at(a, u, v, 1);
      tri(id(...lo, b), id(...lo, c), id(...hi, c)); tri(id(...lo, b), id(...hi, c), id(...hi, b));
    }
  }
  for (const x of S) for (const y of S) for (const z of S) tri(id(x, y, z, 0), id(x, y, z, 1), id(x, y, z, 2));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(48), 2)); g.setIndex(index);
  return g;
}
export function trafficCabin(shell, length, short) {
  const pieces = [], tones = [];
  const dark = 0x29292b, leather = shell.leather ?? 0x5b544b, piping = 0x3a3632, plastic = 0x3b3c3e, metal = 0x8d9092;
  const put = (g, color) => { pieces.push(g); tones.push(color); };
  const box = (w,h,l,x,y,z,tilt=0,color=dark) => put(new THREE.BoxGeometry(w,h,l).rotateX(tilt).translate(x,y,z), color);
  const soft = (w,h,l,r,x,y,z,tilt=0,color=leather) => put(cushion(w,h,l,r).rotateX(tilt).translate(x,y,z), color);
  const {body,belt,roof,sill,front} = shell;
  const hip = shell.hip ?? roof-.83;
  const z = -length*.045;
  const back = short ? z-.32 : -length*.235;
  box(body*1.65,.05,front-back+.35,0,sill,(front+back-.35)/2);
  // dashboard: a rolled top pad over a set-back lower panel
  soft(body*1.65,.13,.36,.055,0,belt-.085,front-.17,.06,dark);
  soft(body*1.6,.17,.24,.05,0,belt-.2,front-.15,0,plastic);
  const fore = z+(shell.seat || 0);   // under whoever drives it
  for (const side of [-1,1]) {
    const x=body*.49*side;
    // backrest with bolsters, a separate head restraint on its two posts, and the cushion
    soft(.33,.56,.11,.045,x,hip+.17,fore-.17,-.19);
    for (const e of [-1,1]) {
      soft(.085,.5,.145,.036,x+e*.185,hip+.14,fore-.155,-.19,piping);
      soft(.075,.12,.46,.034,x+e*.185,hip-.105,fore+.10,0,piping);
      box(.012,.12,.012,x+e*.055,hip+.455,fore-.226,-.19,metal);
    }
    soft(.33,.13,.49,.045,x,hip-.115,fore+.11);
    soft(.255,.155,.095,.042,x,hip+.555,fore-.243,-.1);
    if(!short) { soft(.22,.13,.085,.038,x,hip+.435,back-.13); for (const e of [-1,1]) box(.011,.08,.011,x+e*.045,hip+.36,back-.12,0,metal); }
  }
  if(!short) {
    for (const x of [-1,0,1]) soft(body*.5,.52,.13,.05,x*body*.5,hip+.10,back-.08,-.15);
    soft(body*1.5,.15,.46,.055,0,hip-.12,back+.16);
  }
  if (shell.third) for (const x of [-1,1]) {   // two seats over the rear axle
    soft(body*.62,.5,.12,.05,x*body*.38,hip+.12,shell.third-.12,-.17);
    soft(body*.62,.13,.4,.05,x*body*.38,hip-.08,shell.third+.12);
    soft(.22,.13,.085,.038,x*body*.38,hip+.435,shell.third-.18);
  }
  if (shell.cowl) box(body*1.6,.04,shell.cowl-front+.06,0,belt-.03,(front+shell.cowl)/2);   // the shelf under the windscreen
  // instruments, column and wheel with its hub and spokes, the centre stack and console
  const wheelX = shell.wheel?.[0] ?? -body*.49, hub = shell.wheel ?? [wheelX, belt-.095, front-.48];
  soft(.25,.085,.16,.035,wheelX,belt+.012,front-.27,.1,dark);
  box(.055,.055,.2,wheelX,belt-.12,front-.38,.36,dark);
  pieces.push(new THREE.TorusGeometry(.168,.0145,7,26).rotateX(.36).translate(...hub)); tones.push(0x18181a);
  put(new THREE.CylinderGeometry(.052,.06,.035,14).rotateX(Math.PI/2+.36).translate(hub[0],hub[1],hub[2]+.004),0x222225);
  for (const a of [0,Math.PI,-Math.PI/2]) put(new THREE.BoxGeometry(.13,.026,.012).translate(.095,0,0).rotateZ(a).rotateX(.36).translate(...hub),0x222225);
  soft(.25,.17,.05,.02,0,belt-.03,front-.345,.12,0x17181a);
  soft(.18,.2,.56,.04,0,hip-.13,z+.24,0,plastic);
  put(new THREE.CylinderGeometry(.009,.011,.17,8).rotateX(.2).translate(0,hip+.04,z+.42),metal);
  put(new THREE.SphereGeometry(.026,10,8).translate(0,hip+.125,z+.437),0x141416);
  for(const side of [-1,1]) {
    soft(.026,.18,length*.27,.012,side*body*.89,belt-.15,z+.15,0,plastic);
    soft(.05,.045,.3,.018,side*body*.86,belt-.13,z+.08,0,dark);
  }
  const color = new THREE.Color();
  pieces.forEach((g,i) => {
    color.setHex(tones[i]);
    const rgb = new THREE.BufferAttribute(new Float32Array(g.attributes.position.count*3),3);
    for(let k=0;k<rgb.count;k++)rgb.setXYZ(k,color.r,color.g,color.b);
    g.setAttribute('color',rgb);
  });
  const mesh=new THREE.Mesh(mergeGeometries(pieces),trafficTrim);
  mesh.name='int_traffic_cabin';
  return mesh;
}
// The low level cars carry flat boards for a dark cabin: side walls, door cards and a dash. The shell leans in
// towards the windows and the boards did not, so they came out through the doors and the bonnet: lean them too.
const BOARD = /_(lining_wall|lining_dash|door_card)_(driver|passenger)/;
export function tuckBoards(node) {
  const v = new THREE.Vector3(), box = new THREE.Box3();
  node.updateMatrixWorld(true);
  const back = node.matrixWorld.clone().invert(), at = new THREE.Matrix4(), to = new THREE.Matrix4();
  node.traverse((o) => {
    const kind = o.isMesh && BOARD.exec(o.name)?.[1];
    if (!kind) return;
    at.multiplyMatrices(back, o.matrixWorld); to.copy(at).invert();
    const old = o.geometry.attributes.position, pos = new Float32Array(old.count * 3), points = [];
    box.makeEmpty();
    for (let i = 0; i < old.count; i++) { points.push(v.fromBufferAttribute(old, i).applyMatrix4(at).clone()); box.expandByPoint(v); }
    const middle = (box.min.y + box.max.y) / 2, dash = kind === 'lining_dash', ahead = (box.min.z + box.max.z) / 2;
    points.forEach((q, i) => {
      const top = q.y > middle, side = Math.sign(q.x);
      if (dash) {
        q.x -= side * .07;
        if (q.z > ahead) q.z -= .14;
        if (top) q.y -= .07;
      } else {
        q.x -= side * (top ? .075 : .02);
        if (top) q.y -= .07;
        if (q.z > ahead) q.z -= .06;
      }
      q.applyMatrix4(to).toArray(pos, i * 3);
    });
    o.geometry = o.geometry.clone();
    o.geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere();
  });
}
// Three rows, dash and wheel for a Fortuner in traffic: its shell comes empty. The player's own has CarInterior.
export const fortunerTrafficCabin = () => trafficCabin({
  body: .74, belt: 1.2, roof: 1.76, sill: .5, front: .84, cowl: 1.1, hip: FORTUNER_CABIN.hip - .05, seat: .136,
  third: FORTUNER_CABIN.third, wheel: FORTUNER_CABIN.wheel.center, leather: 0x7d6a54,
}, 4.8, false);
