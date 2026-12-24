// St. Michael's High School on the Kurji - Digha road, seen from the road: the long grey wall with its main gate on the
// river side, the Primary Section across the road, and the sea-green wall of the Kurji church compound beside it.
//
// verified: the main gate (four round columns in silver panels, curved grey-blue beam, guard cabin, black gates with a
//   pale blue sheet, lettering), the bare cement wall and the dark green shed roof next to it (videos of April 2019,
//   July 2025 and November 2025); the gate's place where the two mapped drives meet the road (OSM);
//   the shed's length and place, a low surveyed roof 28 m long along the road east of the gate; the Primary Section's
//   gate, board and white block with blue fins and a saw-tooth roof edge, on the south side a little east of the main
//   gate (rides of 2020 and 2021); the mint green church wall with its maroon band (November and December 2025).
// approx: all sizes, judged from people and cars; the Primary Section's distance from the road and its length (it is not
//   mapped); the pillars at the mouth of the church drive.
import * as THREE from 'three';
import { pavedStreets, streetFootpath, streetWidth } from './network.js';
import { roadDust, treeRow } from './kurji-ground.js';
import { LandmarkKit, frame, placeParts, printSheet, quadFace, roadside, takeGround } from './kurji-kit.js';

const SILVER = 0xb9bfc2, BEAM = 0x8496a3, SHEET = 0xa9c3cf, IRON = 0x23272a, CEMENT = 0x958e80, COPING = 0xa59e8f;
const WHITE = 0xe6e8e4, PALEBLUE = 0xa9c6d8, FIN = 0x2f62a8, MINT = 0xa2d9cd, MAROON = 0x7f2a33;

function sheet() {
  let seed = 23; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  return printSheet(2048, 1024, (g, cell) => {
    const text = (s, x, y, px, color, max, font = '"Arial Narrow",Arial,sans-serif') => { g.font = `800 ${px}px ${font}`; g.fillStyle = color; g.fillText(s, x, y, max); };
    // weathered cement plaster: joints of the lifts, runs under the coping, damp at the foot, patches of repair
    for (let k = 0; k < 3; k++) cell('wall' + k, 0, k * 190, 1536, 188, (w, h) => {
      g.fillStyle = ['#97907f', '#8f8a7d', '#9d9584'][k]; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) { const x = R() * w, y = R() * h, r = 20 + R() * 90, f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, R() < .5 ? 'rgba(70,64,54,.13)' : 'rgba(205,198,180,.15)'); f.addColorStop(1, 'rgba(120,112,98,0)'); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); }
      for (let i = 0; i < 230; i++) { const x = R() * w, l = h * (.15 + R() * R() * .85); const f = g.createLinearGradient(0, 0, 0, l); f.addColorStop(0, `rgba(44,42,36,${.1 + R() * .22})`); f.addColorStop(1, 'rgba(44,42,36,0)'); g.fillStyle = f; g.fillRect(x, 0, 1 + R() * 6, l); }
      for (let i = 0; i < 5; i++) { g.fillStyle = `rgba(${R() < .5 ? '176,170,156' : '122,116,104'},.55)`; g.beginPath(); const x = R() * w, y = h * (.3 + R() * .5); for (let q = 0; q < 12; q++) { const a = q / 12 * 6.283, d = 14 + R() * 26; g.lineTo(x + Math.cos(a) * d * 1.7, y + Math.sin(a) * d); } g.fill(); }
      g.fillStyle = 'rgba(52,48,40,.34)'; for (let x = 0; x < w; x += 512) g.fillRect(x, 0, 2.5, h); g.fillStyle = 'rgba(58,52,44,.17)'; g.fillRect(0, h * .46, w, 2);
      const f = g.createLinearGradient(0, h, 0, h * .62); f.addColorStop(0, 'rgba(72,56,38,.62)'); f.addColorStop(1, 'rgba(72,56,38,0)'); g.fillStyle = f; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${R() < .5 ? '40,36,30' : '220,214,198'},${R() * .22})`; g.fillRect(R() * w, R() * h, 1 + R() * 2.4, 1 + R() * 1.6); }
    });
    cell('name', 0, 572, 760, 92, (w, h) => { g.fillStyle = '#8b9aa3'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(50,62,70,.6)'; g.lineWidth = 2; for (let x = 95; x < w; x += 95) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (const [o, c] of [[2, '#5f6d76'], [0, '#eef1f1']]) { text("ST. MICHAEL'S HIGH SCHOOL", w / 2 + o, 36 + o, 46, c, w - 40); text('DIGHA GHAT  PATNA', w / 2 + o, 74 + o, 25, c, w - 260); } });
    cell('motto', 770, 572, 340, 92, (w, h) => { g.fillStyle = '#9fb4bf'; g.fillRect(0, 0, w, h); for (const [o, c] of [[2, '#6b7f8a'], [0, '#f2f4f3']]) text('FOR GOD AND COUNTRY', w / 2 + o, h / 2 + o, 31, c, w - 26); });
    cell('primary', 0, 668, 900, 130, (w, h) => { g.fillStyle = '#1c2540'; g.fillRect(0, 0, w, h); text("ST. MICHAEL'S HIGH SCHOOL", w / 2, 46, 58, '#eceeed', w - 50); text('PRIMARY SECTION', w / 2, 100, 40, '#eceeed', w - 380); });
    // dark green corrugated sheet, ribs down the slope
    cell('tin', 1120, 572, 416, 226, (w, h) => { g.fillStyle = '#225f48'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 13) { g.fillStyle = 'rgba(10,34,26,.5)'; g.fillRect(x, 0, 4, h); g.fillStyle = 'rgba(150,196,172,.22)'; g.fillRect(x + 6, 0, 3, h); } for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${R() < .5 ? '110,92,66' : '16,44,34'},${R() * .2})`; g.fillRect(R() * w, R() * h * .7, 3 + R() * 10, 30 + R() * 90); } g.fillStyle = 'rgba(12,34,26,.6)'; g.fillRect(0, h * .5, w, 3); });
    // mint plaster with a maroon band near the head
    cell('mint', 0, 802, 1536, 200, (w, h) => { g.fillStyle = '#9ed3c6'; g.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { const l = h * R() * .8, f = g.createLinearGradient(0, 0, 0, l); f.addColorStop(0, `rgba(60,86,78,${R() * .2})`); f.addColorStop(1, 'rgba(60,86,78,0)'); g.fillStyle = f; g.fillRect(R() * w, 0, 2 + R() * 9, l); } g.fillStyle = '#7f2f35'; g.fillRect(0, 20, w, 17); const f = g.createLinearGradient(0, h, 0, h * .66); f.addColorStop(0, 'rgba(96,78,54,.6)'); f.addColorStop(1, 'rgba(96,78,54,0)'); g.fillStyle = f; g.fillRect(0, 0, w, h); });
    // school windows: a dark pane with grille and pale curtain
    cell('window', 1545, 0, 240, 180, (w, h) => { g.fillStyle = '#27323a'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(170,190,198,.3)'; for (let x = 8; x < w; x += 58) g.fillRect(x, 8, 34, h - 16); g.fillStyle = '#dfe3e1'; for (const x of [0, w / 2 - 4, w - 8]) g.fillRect(x, 0, 8, h); g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7); g.fillStyle = 'rgba(225,229,228,.5)'; for (let y = 20; y < h; y += 18) g.fillRect(0, y, w, 2); });
    cell('glazing', 1545, 190, 240, 380, (w, h) => { const f = g.createLinearGradient(0, 0, w, h); f.addColorStop(0, '#3f7d8c'); f.addColorStop(.5, '#5d9fa9'); f.addColorStop(1, '#2f6474'); g.fillStyle = f; g.fillRect(0, 0, w, h); g.fillStyle = '#d5dcdb'; for (let x = 0; x <= w; x += w / 4) g.fillRect(x - 3, 0, 6, h); for (let y = 0; y <= h; y += h / 7) g.fillRect(0, y - 3, w, 6); });
  });
}

// A straight wall along a line of roadside points, printed on both faces. gap(p) leaves an opening.
function wallRun(W, terrain, scene, M, sheetOf, { name, line, height, region, pieces = 3, gap = () => false, cope = COPING, thick = .23 }) {
  let run = [], built = 0, group = null;
  const flush = () => {
    if (!group) return;
    placeParts(scene, { name, F: group.F, y: 0, groups: [[group.k.solid, M], [group.k.print, sheetOf.material]], range: 900 });
    group = null;
  };
  const finish = () => {
    const pts = run; run = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], len = Math.hypot(b.x - a.x, b.z - a.z), tx = (b.x - a.x) / len, tz = (b.z - a.z) / len;
      if (len > 4.2) continue;
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, y = Math.min(terrain.at(a.x, a.z), terrain.at(b.x, b.z));
      if (group && Math.hypot(group.F.x - mx, group.F.z - mz) > 45) flush();
      group ||= { F: frame(mx, mz, 0, 1), k: new LandmarkKit() };
      const { F, k } = group, x = mx - F.x, z = mz - F.z, along = Math.atan2(-tz, tx);
      k.box(len + .02, height + .6, thick, x, y - .6, z, CEMENT, along).box(len + .04, .09, thick + .1, x, y + height, z, cope, along);
      const [u0, v0, u1, v1] = sheetOf.regions[typeof region === 'function' ? region(i) : region], n = (i % pieces) / pieces, cut = [u0 + (u1 - u0) * n, v0, u0 + (u1 - u0) * (n + Math.min(1, len / 3) / pieces), v1];
      for (const s of [1, -1]) {
        const nx = -tz * s, nz = tx * s, o = thick / 2 + .02, L = len / 2 * s;
        // left foot first, seen from this side
        const p = (e, h) => [x + tx * e + nx * o, y + h, z + tz * e + nz * o];
        k.print.push(quadFace(cut, p(-L, 0), p(L, 0), p(L, height), p(-L, height)));
      }
      W.addOBB(mx, mz, thick / 2 + .03, len / 2, Math.atan2(tx, tz), y - .3, height + .3);
      takeGround(W, frame(mx, mz, -tz, tx), 0, 0, len / 2, .2, 1);
      built += len;
    }
  };
  for (const p of line) { if (gap(p)) finish(); else run.push(p); }
  finish(); flush();
  return Math.round(built);
}

// One leaf of a black iron gate, hinged at (a, d) and standing open inwards; bars rise to an arch with spear points.
function leaf(k, a, d, width, turn, high = 2.5) {
  const one = new LandmarkKit(), n = Math.round(width / .16);
  for (let i = 0; i <= n; i++) { const t = i / n, h = high * (.8 + .2 * Math.sin(t * Math.PI / 2)); one.box(.028, h - .08, .028, width * t, .1, 0, IRON).cyl(.028, .001, h, h + .13, width * t, 0, 0xc9ccca, 4); }
  one.box(width, .06, .05, width / 2, .1, 0, IRON).box(width, .05, .05, width / 2, high * .8 - .1, 0, IRON).box(width - .06, .85, .03, width / 2, .72, 0, SHEET).box(width - .06, .16, .035, width / 2, .3, 0, 0xb5974a);
  k.stamp(one, turn, a, d);
}

export function kurjiCampus(scene, W, terrain, solid) {
  const P = sheet(), stats = {}, R = P.regions;
  const road = W.streets.find((s) => /^ashok rajpath$/i.test(s.name || '') && s.ow && !s.br && s.pts.some(([x, z]) => x > 2560 && x < 2640 && z < -3780 && z > -3880));
  if (!road) return null;
  const out = streetWidth(road) / 2 + Math.max(streetFootpath(road) + .5, 4.75);
  const nearest = (line, z) => line.reduce((a, b) => (Math.abs(b.z - z) < Math.abs(a.z - z) ? b : a));
  const onStreet = (p, r) => W.streetCls(p.x, p.z, r) >= 0 || W.streetCls(p.x - p.nx * 2, p.z - p.nz * 2, r) >= 0;

  // the short wall pieces beside a gate carry the same weathered print (9 m to one length of it)
  const ends = (k, a0, a1, h) => { const [u0, v0, u1, v1] = R.wall1, cut = [u0, v0, u0 + (u1 - u0) * (a1 - a0) / 9, v1]; k.face(cut, a1 - a0, h, (a0 + a1) / 2, 0, .13).face(cut, a1 - a0, h, (a0 + a1) / 2, 0, -.13, { ry: Math.PI }); };
  // ---- river side: main gate, wall, shed
  const river = roadside(W, -3978, -3716, true, out, 1.5), g0 = nearest(river, -3842), G = frame(g0.x, g0.z, g0.nx, g0.nz), gy = terrain.at(g0.x, g0.z);
  const inGate = (p) => Math.hypot(p.x - g0.x, p.z - g0.z) < 8.9;
  stats.wall = wallRun(W, terrain, scene, solid, P, { name: "St. Michael's wall", line: river.filter((_, i) => i % 2 === 0), height: 2.25, region: (i) => 'wall' + (Math.floor(i / 3) % 3), gap: (p) => inGate(p) || onStreet(p, 1.4) || W.containsBuilding(p.x, p.z, .35) });
  {
    const k = new LandmarkKit(), cols = [-8.3, -1.55, 1.55, 8.3];
    for (const a of cols) {
      k.cyl(.34, .34, -.6, 5.1, a, 0, SILVER, 18).cyl(.42, .42, -.3, .16, a, 0, 0x8d9294, 18);
      for (let y = .75; y < 5; y += .62) k.cyl(.347, .347, y, y + .022, a, 0, 0x5b6468, 18);
      W.addOBB(...G.at(a), .34, .34, G.yaw, gy - .3, 5.2);
    }
    // the curved beam: rises over the middle and dips at both ends
    const top = [], low = [], N = 26, half = 9.6;
    for (let i = 0; i <= N; i++) { const a = -half + 2 * half * i / N, t = Math.abs(a) / half, y = 5.62 - .55 * t * t - .5 * Math.max(0, t - .86) ** 2 * 50; top.push(new THREE.Vector2(a, y)); low.unshift(new THREE.Vector2(a, y - .52 + .1 * t)); }
    k.add(new THREE.ExtrudeGeometry(new THREE.Shape([...top, ...low]), { depth: 1.25, bevelEnabled: false }).translate(0, 0, -.62), BEAM);
    // the straight lintel below it, lettered over the eastern gate and over the cabin
    k.box(6.1, .72, .24, -4.92, 3.72, 0, BEAM).box(6.1, .72, .24, 4.92, 3.72, 0, BEAM).box(2.45, .5, .24, 0, 3.72, 0, SHEET);
    k.face(R.name, 5.8, .66, 4.92, 3.75, .13).face(R.motto, 2.3, .46, 0, 3.74, .13);
    // guard cabin with its half-round cap
    k.box(2.3, 2.5, 2, 0, -.05, -.4, 0xa3b6bf).cyl(1.2, 1.2, 2.45, 2.72, 0, -.35, 0xb7c5cb, 24).box(.8, 1.9, .05, .3, .1, .62, 0x4b5960).box(.5, .7, .05, -.65, 1.15, .62, 0x2b353a);
    W.addOBB(...G.at(0, -.4), 1.2, 1.05, G.yaw, gy - .3, 3.2);
    for (const [a, w] of [[-7.9, 1], [-2, -1], [2, 1], [7.9, -1]]) leaf(k, a, -.1, 2.85, w > 0 ? 1.42 : Math.PI - 1.42);
    for (const a of [-7.9, -2, 2, 7.9]) W.addOBB(...G.at(a + (a === -7.9 || a === 2 ? .2 : -.2), -1.5), .06, 1.4, G.yaw, gy - .2, 2.6);
    // the wall carried on to the outer columns
    for (const [a0, a1] of [[-9.6, -8.5], [8.5, 9.6]]) { k.box(a1 - a0, 2.75, .22, (a0 + a1) / 2, -.5, 0, CEMENT).box(a1 - a0, .09, .32, (a0 + a1) / 2, 2.25, 0, COPING); ends(k, a0, a1, 2.25); W.addOBB(...G.at((a0 + a1) / 2), (a1 - a0) / 2, .14, G.yaw, gy - .3, 2.6); }
    k.box(17.4, .5, 3.2, 0, -.47, .3, 0xa29a8b);   // concrete apron, level with the ground
    placeParts(scene, { name: "St. Michael's main gate", F: G, y: gy, groups: [[k.solid, solid], [k.print, P.material]], range: 1000 });
    takeGround(W, G, 0, 1, 9, 5, .5);
  }
  {   // the long green roof of the parking shed, looking over the wall east of the gate
    const parts = river.filter((p) => p.z > g0.z + 9.5 && p.z < -3804), k = new LandmarkKit(), F = frame(parts[0].x, parts[0].z, 0, 1);
    for (let i = 0; i + 4 < parts.length; i += 4) {
      const a = parts[i], b = parts[i + 4], at = (p, d, y) => [p.x - p.nx * d - F.x, y, p.z - p.nz * d - F.z];
      if ([a, b].some((p) => [1.3, 4, 6].some((d) => W.streetCls(p.x - p.nx * d, p.z - p.nz * d, .5) >= 0))) continue;
      const roof = (y0, y1, d0, d1, down) => { const q = [at(b, d0, y0), at(a, d0, y0), at(a, d1, y1), at(b, d1, y1)]; k.print.push(quadFace(R.tin, ...(down ? [q[1], q[0], q[3], q[2]] : q))); };
      // a deep sheet sloping down to the wall, the flat roof behind it
      for (const down of [false, true]) { const y = down ? -.03 : 0; roof(2.85 + y, 4.05 + y, .5, 2, down); roof(4.05 + y, 3.5 + y, 2, 6.2, down); }
      for (const d of [.8, 6]) { const [x, , z] = at(a, d, 0); k.cyl(.05, .05, -.4, d === .8 ? 3 : 3.5, x, z, 0x6b7275, 6); W.addOBB(F.x + x, F.z + z, .06, .06, 0, terrain.at(F.x + x, F.z + z) - .3, 3.2); }
      takeGround(W, frame((a.x + b.x) / 2, (a.z + b.z) / 2, a.nx, a.nz), 0, -3.5, Math.hypot(a.x - b.x, a.z - b.z) / 2, 3, .3);
    }
    if (k.print.length) placeParts(scene, { name: "St. Michael's shed", F, y: terrain.at(F.x, F.z), groups: [[k.solid, solid], [k.print, P.material]], range: 900, castPrint: true });
  }

  {   // the knee-high block in black and yellow at the foot of the wall, from the gate towards Balupar
    const paved = pavedStreets(W), kits = []; let kit = null, run = [], n = 0;
    const flush = () => { if (kit?.k.solid.length) kits.push(kit); kit = null; };
    const solidRun = () => {
      for (let i = 0; i < run.length; i += 6) { const a = run[i], b = run[Math.min(run.length - 1, i + 5)]; W.addOBB((a.x + b.x) / 2, (a.z + b.z) / 2, .16, Math.hypot(a.x - b.x, a.z - b.z) / 2 + .38, Math.atan2(a.tx, a.tz), a.y - .2, .65); takeGround(W, frame((a.x + b.x) / 2, (a.z + b.z) / 2, a.nx, a.nz), 0, 0, Math.hypot(a.x - b.x, a.z - b.z) / 2 + .4, .2, .3); }
      run = [];
    };
    for (const p of river) {
      if (p.z < g0.z + 11) continue;
      const x0 = p.x + p.nx * .75, z0 = p.z + p.nz * .75;
      if (onStreet({ ...p, x: x0, z: z0 }, 1.4) || W.containsBuilding(x0, z0, .4)) { solidRun(); flush(); continue; }
      if (kit && Math.hypot(kit.F.x - x0, kit.F.z - z0) > 45) flush();
      kit ||= { F: frame(x0, z0, 0, 1), k: new LandmarkKit(), y: terrain.at(x0, z0) };
      for (const s of [-.375, .375]) {
        const x = x0 + p.tx * s, z = z0 + p.tz * s, y = terrain.at(x, z) + (paved(x, z) ? .15 : 0);
        kit.k.box(.77, .57, .3, x - kit.F.x, y - .12 - kit.y, z - kit.F.z, n++ % 2 ? 0x24221f : 0xcf9f22, Math.atan2(-p.tz, p.tx));
        run.push({ ...p, x, z, y });
      }
    }
    solidRun(); flush();
    for (const { F, k, y } of kits) placeParts(scene, { name: "St. Michael's kerb block", F, y, groups: [[k.solid, solid]], range: 420 });
    stats.kerbPanels = n;
  }

  // ---- south side: Primary Section, then the long wall up to the church drive
  const south = roadside(W, -3884, -3750, false, out, 1.5), p0 = nearest(south, -3800), S = frame(p0.x, p0.z, p0.nx, p0.nz), sy = terrain.at(p0.x, p0.z);
  const primaryGate = (p) => Math.hypot(p.x - p0.x, p.z - p0.z) < 4.6;
  stats.southWall = wallRun(W, terrain, scene, solid, P, { name: 'Primary Section wall', line: south.filter((_, i) => i % 2 === 0), height: 2.15, region: (i) => 'wall' + (Math.floor(i / 3 + 1) % 3), gap: (p) => primaryGate(p) || onStreet(p, 1.6) || W.containsBuilding(p.x, p.z, .35) });
  {
    const k = new LandmarkKit();
    // the gate: white square posts and the navy board; a smaller way in beside it
    for (const a of [-3.1, 3.1, 4.55]) { k.box(.5, a > 4 ? 2.6 : 4.4, .5, a, -.4, 0, WHITE); W.addOBB(...S.at(a), .25, .25, S.yaw, sy - .3, 4.4); }
    k.box(6.9, 1.12, .2, 0, 3.3, .05, 0xdfe3e2).face(R.primary, 6.6, .98, 0, 3.37, .16);
    leaf(k, -2.8, 0, 2.7, 1.45, 2.7); leaf(k, 2.8, 0, 2.7, Math.PI - 1.45, 2.7);
    for (const a of [-2.75, 2.75]) W.addOBB(...S.at(a, -1.4), .06, 1.35, S.yaw, sy - .2, 2.6);
    for (let i = 0; i < 7; i++) k.box(.03, 2, .03, 3.45 + i * .15, .1, 0, IRON);
    W.addOBB(...S.at(3.85), .55, .06, S.yaw, sy - .2, 2.2);
    k.box(6.6, .5, 3, 0, -.47, .6, 0xa29a8b);
    // the wall carried on to the gate posts
    for (const [a0, a1] of [[-6.1, -3.3], [4.75, 6.1]]) { k.box(a1 - a0, 2.65, .22, (a0 + a1) / 2, -.5, 0, CEMENT).box(a1 - a0, .09, .32, (a0 + a1) / 2, 2.15, 0, COPING); ends(k, a0, a1, 2.15); W.addOBB(...S.at((a0 + a1) / 2), (a1 - a0) / 2, .14, S.yaw, sy - .3, 2.5); }
    placeParts(scene, { name: 'Primary Section gate', F: S, y: sy, groups: [[k.solid, solid], [k.print, P.material]], range: 900 });
    takeGround(W, S, 0, 1.4, 4.4, 3.6, .4);
  }
  // the blocks behind. a runs east (+) and west (-) along the road, d is minus the distance behind the wall
  const block = (name, F, L, depth, floors, kind) => {
    const k = new LandmarkKit(), FH = 3.35, H = floors * FH + .4, y = terrain.at(F.x, F.z);
    k.box(L, H + 1.2, depth, 0, -1.2, -depth / 2, WHITE).box(L + .06, .5, depth + .06, 0, -.1, -depth / 2, PALEBLUE);
    for (let f = 1; f <= floors; f++) k.box(L + .1, .16, depth + .1, 0, f * FH, -depth / 2, f === floors ? WHITE : PALEBLUE);
    const bays = Math.max(3, Math.round(L / 3.6)), w = L / bays;
    for (let f = 0; f < floors; f++) for (let i = 0; i < bays; i++) for (const s of [1, -1]) {
      const a = -L / 2 + (i + .5) * w, z = s > 0 ? .012 : -depth - .012;
      k.face(R.window, w * .72, 1.75, a, f * FH + 1.0, z, s > 0 ? {} : { ry: Math.PI });
      if (kind === 'fins' && s > 0) for (let q = 0; q < 5; q++) k.box(.13, 2.25, .34, a - w * .36 + q * w * .18, f * FH + .78, .17, FIN);
      else if (s > 0) k.box(w * .82, .09, .55, a, f * FH + 2.82, .27, PALEBLUE);
    }
    if (kind === 'fins') {   // the saw-tooth roof edge
      const teeth = Math.round(L / 4.4), t = L / teeth;
      for (let i = 0; i < teeth; i++) k.add(new THREE.ExtrudeGeometry(new THREE.Shape([[0, 0], [t, 0], [t, .35], [0, 1.25]].map(([a, b]) => new THREE.Vector2(a, b))), { depth: .28, bevelEnabled: false }).translate(-L / 2 + i * t, H - .02, -.2), i % 2 ? 0xdfe3e2 : WHITE);
      // the glazed blue-green stair and the entrance beside it
      k.face(R.glazing, 3.2, H - 1.1, -L / 2 + 5.6, .8, .56).box(3.5, H - .7, .5, -L / 2 + 5.6, .3, .28, PALEBLUE).box(4.6, .3, 2.4, -L / 2 + 5.6, 2.95, 1.5, WHITE);
      for (const a of [-1.9, 1.9]) k.box(.3, 3, .3, -L / 2 + 5.6 + a, 0, 2.4, WHITE);
    } else k.box(L, .8, .2, 0, H, -.1, WHITE).box(L, .8, .2, 0, H, -depth + .1, WHITE).cyl(1.05, 1.05, H, H + 1.7, L / 2 - 3, -depth / 2, 0x1c1d1f, 14);
    const [cx, cz] = F.at(0, -depth / 2); W.addOBB(cx, cz, L / 2, depth / 2, F.yaw, y - .3, H);
    takeGround(W, F, 0, -depth / 2, L / 2 + .4, depth / 2 + 1, .4);
    placeParts(scene, { name, F, y, groups: [[k.solid, solid], [k.print, P.material]], range: 1500 });
    return true;
  };
  // seen from the road the wing runs away to the left (east) of the gate
  stats.blocks = [block('Primary Section', frame(2524.25, -3804.2, .9, .4365), 22.1, 13, 3, 'fins')];

  // the trees over both walls, and the dust in front of them
  stats.trees = [treeRow(W, terrain, river, { every: [6.5, 9], back: [8.5, 13], scale: [.9, 1.25], keep: (x, z) => Math.hypot(x - g0.x, z - g0.z) > 13 && Math.hypot(x - 2614.4, z + 3820.7) > 4, seed: 61 }),
    treeRow(W, terrain, south, { every: [8, 13], back: [3.4, 5], scale: [.55, .75], keep: (x, z) => Math.hypot(x - p0.x, z - p0.z) > 10 && Math.hypot(x - 2524, z + 3804) > 13, seed: 67 })];
  stats.dust = roadDust(scene, W, terrain, [[-3978, -3716, true, 4.75]]);

  // ---- the drive to the church: mint walls with a maroon band on both sides
  const drive = W.streets.find((s) => !s.br && s.pts.some(([x, z]) => Math.hypot(x - 2541, z + 3923) < 7) && s.pts.some(([x, z]) => Math.hypot(x - 2562, z + 3916) < 9 || Math.hypot(x - 2612, z + 3888) < 9));
  stats.drive = 0;
  if (drive) {
    const pts = drive.pts, half = streetWidth(drive) / 2 + 1.1;
    for (const side of [1, -1]) {
      const line = [];
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / l, tz = (bz - az) / l;
        for (let d = 0; d < l; d += 3) { const x = ax + tx * d + tz * side * half, z = az + tz * d - tx * side * half; line.push({ x, z, tx, tz, nx: -tz * side, nz: tx * side }); }
      }
      const paved = pavedStreets(W), clear = (p) => W.streetCls(p.x, p.z, .35) < 0 && !paved(p.x, p.z, .2) && !W.containsBuilding(p.x, p.z, .4);
      stats.drive += wallRun(W, terrain, scene, solid, P, { name: 'Kurji church wall', line, height: 2.3, region: 'mint', cope: MAROON, gap: (p) => !clear(p) || Math.hypot(p.x - 2464, p.z + 3912) < 30 });
      const first = line.find(clear);
      if (first) {   // a pillar where the drive leaves the road
        const F = frame(first.x, first.z, first.tx, first.tz), k = new LandmarkKit(), y = terrain.at(first.x, first.z);
        k.box(.62, 3.4, .62, 0, -.5, 0, MINT).box(.74, .16, .74, 0, 2.9, 0, MAROON).box(.66, .22, .66, 0, 2.2, 0, MAROON).ball(.2, 0, 3.24, 0, MINT);
        placeParts(scene, { name: 'Kurji church pillar', F, y, groups: [[k.solid, solid]], range: 500 });
        W.addOBB(first.x, first.z, .32, .32, F.yaw, y - .3, 3.4);
      }
    }
  }
  return stats;
}
