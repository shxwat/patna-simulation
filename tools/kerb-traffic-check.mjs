// Where the wheels of the traffic really are: seeded runs of the normal game round main roads and junctions.
//   node tools/kerb-traffic-check.mjs [site|x:z,...] [--seeds=7] [--seconds=14] [--json=file] [--report] [--base=dir]
// Counts, per vehicle and second within 90 m of the watched spot: wheels over the kerb line, wheels on a drawn footpath,
// driving against the carriageway, bodies in one another, tyres off the drawn road and steps sideways.
// It also counts who stays on one spot for longer than 45 s, what holds up the head of that queue, and how long any ring
// of vehicles waiting for one another lasted (needs --seconds=60 or more).
// --report prints the faults without failing. --base runs the src/ of another copy of the game at the same places.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch, openPage } from './headless.mjs';

const args = process.argv.slice(2), flags = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const names = args.filter((a) => !a.startsWith('--')).flatMap((a) => a.split(','));
const seeds = String(flags.seeds || '7').split(',').map(Number), seconds = Number(flags.seconds || 14);
// name: [road, near x, z when the name is on several roads, what the watched spot does]
const SITES = {
  bailey: ['^Bailey Road through'], boring: ['^Boring Road'], fraser: ['^Fraser Road'], exhibition: ['^Exhibition Road'],
  dakbunglow: ['^Dak Bung'], rajpath: ['^Ashok Rajpath$', [-300, 2600]], kurji: ['^Ashok Rajpath$', [2400, -3500]],
  kankarbagh: ['^Kankarbagh'], station: ['^Station Road'], buddha: ['^Buddha Marg'], rajendra: ['^Rajendra Path'],
  nala: ['^Nala Road'], patliputra: ['^Patliputra Kurji'], maidan: ['Gandhi Maidan Marg'], birchand: ['^Birchand Patel Path \\(G'],
  chowk: ['', [2064, -3063], 'spot'], thana: ['', [3049, -6034], 'spot'], setu: ['', [3590, -4440], 'spot'],
  ganga: ['^Ganga Path east'], atal: ['^Atal Path$'], mohalla: ['^Nehru Nagar'], chase: ['^Bailey Road through', null, 'chase'], chaseBoring: ['^Boring Road', null, 'chase'],
};
for (const n of names) if (/^-?[\d.]+:-?[\d.]+$/.test(n)) SITES[n] = ['', n.split(':').map(Number), 'spot'];
const chosen = names.length ? names : ['boring', 'kurji', 'bailey', 'kankarbagh', 'fraser', 'patliputra', 'maidan', 'chase'];

// Runs in the page.
async function watch({ sites, seconds }) {
  const g = __game, W = g.world, t = g.traffic;
  const { A, TYRE_LIFT } = await import('/src/core/assets.js');
  const { boxesOverlap, sameLevel, vehicleBox } = await import('/src/core/collision.js');
  const { streetWidth } = await import('/src/realmap/network.js');
  const cells = new Map(), key = (x, z) => Math.floor(x / 30) * 100003 + Math.floor(z / 30);
  for (const s of W.streets) if (!s.br) for (let i = 1; i < s.pts.length; i++) {
    const [ax, az] = s.pts[i - 1], [bx, bz] = s.pts[i], row = { ax, az, dx: bx - ax, dz: bz - az, half: streetWidth(s) / 2, ow: s.ow || 0 };
    for (let x = Math.floor((Math.min(ax, bx) - 12) / 30); x <= Math.floor((Math.max(ax, bx) + 12) / 30); x++)
      for (let z = Math.floor((Math.min(az, bz) - 12) / 30); z <= Math.floor((Math.max(az, bz) + 12) / 30); z++) {
        const k = x * 100003 + z; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(row);
      }
  }
  // Metres on the wrong side of every street that runs the way the vehicle points, 0 when one of them allows it.
  const against = (v) => {
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw); let worst = 0;
    for (const s of cells.get(key(v.x, v.z)) || []) {
      const l2 = s.dx * s.dx + s.dz * s.dz; if (!l2) continue;
      const u = Math.max(0, Math.min(1, ((v.x - s.ax) * s.dx + (v.z - s.az) * s.dz) / l2)), ex = v.x - s.ax - u * s.dx, ez = v.z - s.az - u * s.dz;
      if (Math.hypot(ex, ez) > s.half + .4) continue;
      const c = (fx * s.dx + fz * s.dz) / Math.sqrt(l2); if (Math.abs(c) < .85) continue;
      const right = -(ex * fz - ez * fx), over = s.ow ? (c * s.ow > 0 ? 0 : s.half) : right - (s.half < 3 ? .8 : .35);
      if (over <= 0) return 0;
      worst = Math.max(worst, over);
    }
    return worst;
  };
  const hubs = new Map(), wheels = (v) => {
    if (hubs.has(v.variant)) return hubs.get(v.variant);
    const found = new Map();
    for (const q of A.veh[v.variant]?.parts || []) if (q.wheel && q.geo.attributes.wc) {
      const a = q.geo.attributes.wc;
      for (let i = 0; i < a.count; i++) if (a.getW(i) >= 0) found.set([a.getX(i), a.getZ(i)].map((n) => Math.round(n * 5)).join(), [a.getX(i), a.getZ(i)]);
    }
    const list = found.size ? [...found.values()] : [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => [x * v.dims.W * .4, z * v.dims.L * .3]);
    hubs.set(v.variant, list); return list;
  };
  const out = [], planted = t.groups.some((q) => q.wheels[0]?.geometry.attributes.wspin.itemSize === 4);   // wheels drawn without the lean of the body
  for (const [name, [road, near, act]] of sites) {
    // The busiest meeting of streets on that road, or the point asked for.
    let best = -1, path, s = 0; const re = new RegExp(road, 'i');
    if (act === 'spot') {
      best = Infinity;
      for (const p of t.paths) if (!p.residential) for (let i = 0; i < p.n; i += 4) {
        const d = Math.hypot(p.x[i] - near[0], p.z[i] - near[1]); if (d < best) { best = d; path = p; s = i * p.spacing; }
      }
    } else t.paths.forEach((p, i) => {
      if (!re.test(p.name) || p.residential || p.len < 120) return;
      const z = (t.zones[i] || []).filter((q) => !q.merge).map((q) => (q.i === i ? q.sI : q.sJ));
      for (const at of z.length ? z : [p.len / 2]) {
        const q = p.sample(at, {}); if (near && Math.hypot(q.x - near[0], q.z - near[1]) > 900) continue;
        const score = z.filter((o) => Math.abs(o - at) < 45).length + p.len / 1e5;
        if (score > best && at > 60 && at < p.len - 40) { best = score; path = p; s = at; }
      }
    });
    if (!path) t.paths.forEach((p) => { if (!path && re.test(p.name) && !near) { path = p; s = p.len / 2; } });
    if (!path) { out.push({ name, missing: true }); continue; }
    const q = path.sample(s, {}), focus = { x: q.x, y: q.y, z: q.z, yaw: q.yaw }, cam = g.camera;
    const look = () => {
      cam.position.set(focus.x - Math.sin(focus.yaw) * 22 + Math.cos(focus.yaw) * 5, focus.y + 9, focus.z - Math.cos(focus.yaw) * 22 - Math.sin(focus.yaw) * 5);
      cam.lookAt(focus.x + Math.sin(focus.yaw) * 14, focus.y, focus.z + Math.cos(focus.yaw) * 14); cam.updateMatrixWorld();
      t._frustum?.setFromProjectionMatrix((t._viewMatrix ||= cam.matrixWorld.clone()).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    };
    g.setSceneryFocus(focus); look();
    for (let i = 0; i < 150; i++) {
      __step(1 / 60, [], i % 30 === 29, i % 10 === 9); look();
      if (i % 10 === 9) await new Promise((r) => setTimeout(r, 12));
    }
    for (let i = 0; i < 60 && W.streetTiles?.readyAt && ![[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]].every(([x, z]) => W.streetTiles.readyAt(focus.x + x, focus.z + z)); i++) { __step(1 / 60, [], true); look(); await new Promise((r) => setTimeout(r, 40)); }
    const run = { name, road: path.name, at: [Math.round(q.x), Math.round(q.z)], seen: 0, ms: 0, moving: 0, held: 0, faults: {} }, open = new Map(), last = new Map();
    const note = (kind, v, value, step, why, other, ring) => {
      const k = (run.faults[kind] ||= { seconds: 0, near: 0, count: 0, worst: 0, why: {}, list: [] }), id = kind + (v.id ?? v.variant);
      let e = open.get(id);
      if (!e || run.t - e.end > .5) { e = { id: v.id ?? v.variant, worst: 0, seconds: 0 }; open.set(id, e); k.count++; k.list.push(e); }
      if (ring && !e.ring) e.ring = ring;
      e.end = run.t; e.seconds += step; k.seconds += step; if (Math.hypot(v.x - focus.x, v.z - focus.z) < 40) k.near += step;
      k.why[why] = (k.why[why] || 0) + step; k.worst = Math.max(k.worst, value);
      if (value > e.worst) {
        const p = v.path || t.paths[v.lane], r = (n) => +(n || 0).toFixed(2);
        Object.assign(e, { worst: r(value), why, other: other && [other.id ?? other.variant, other.type, (other.path || t.paths[other.lane])?.name, r(other.s), r(other.x), r(other.z), r(other.y), r(other.yaw), r(other.speed), r(other.turnProgress)].join(' '), t: r(run.t), type: v.type, variant: v.variant, road: p?.name, res: !!p?.residential, lane: v.lane, s: r(v.s), x: r(v.x), z: r(v.z), y: r(v.y), yaw: r(v.yaw), speed: r(v.speed), lat: r(v.lat), off: r(v.latOff), base: r(v.latBase), filt: r(v.filt), pull: r(v.pull), skirt: r(v.skirt), pitch: r(v.pitch), turn: r(v.turnProgress) });
      }
    };
    const why = (v) => v.patrolKind || (v.wreck ? 'wreck' : v.turnProgress > 0 ? 'turn' : run.t - (last.get(v)?.turned ?? -9) < 3 ? 'after turn' : v.backT > 0 ? 'backing' : v.skirt || v.skirtTo ? 'round a stopped car' : v.pull > .1 ? 'pulled over' : Math.abs(v.filt) > .1 ? 'filtering' : Math.abs(v.lat) > .4 ? 'off its line' : 'on its line');
    const root = (v) => {
      let u = v; const seen = new Set();
      while (u.lead?.leadKind !== undefined && !seen.has(u) && seen.size < 14 && !red(u)) { seen.add(u); u = u.lead; }
      if (red(u)) return 'red light';
      const what = seen.has(u) ? 'each other' : u.stopT > 0 ? 'pulled over' : u.turnProgress > 0 ? 'mid turn' : u.lead ? 'parked ' + (u.lead.patrolKind || u.lead.type || 'person') : u.speed > .5 ? 'moving' : 'nothing';
      return `${what} (${u.leadKind || '-'} ${u.id ?? u.variant} on ${(u.path || t.paths[u.lane])?.name}${u.path?.residential || t.paths[u.lane]?.residential ? ' res' : ''} ${u.x | 0},${u.z | 0})`;
    };
    // Who waits for whom from here on, and why.
    const ring = (v) => {
      const seen = []; let u = v;
      const next = (w) => (t.age - w.refused < .3 && w.refusedBy) || w.lead;
      while (u && !seen.includes(u) && seen.length < 14) { seen.push(u); u = next(u); }
      return [...seen, u].filter(Boolean).map((w) => `${w.id ?? w.variant ?? 'person'} ${w.type || ''} lane ${w.lane} s ${(w.s ?? 0).toFixed(1)} at ${w.x.toFixed(1)},${w.z.toFixed(1)} yaw ${(w.yaw ?? 0).toFixed(2)} turn ${(w.turnProgress || 0).toFixed(2)} ${w.leadKind || '-'} gap ${(w.gap ?? 99).toFixed(2)} ${t.age - w.refused < .3 ? 'refused by ' + (w.refusedBy ? w.refusedBy.id ?? w.refusedBy.variant : 'a wall or a person') + ' ' : ''}wait ${(w.wait ?? 0).toFixed(0)} stuck ${(w.stuck ?? 0).toFixed(0)} back ${(w.backT ?? 0).toFixed(1)}`);
    };
    // The vehicles that wait for one another in a circle, as long as none of them has moved for a second and a half.
    const circle = (v) => {
      const seen = []; let u = v;
      while (u && !seen.includes(u)) { if (seen.length > 60 || u.wreck || !(t.age - u.stillAt > 1.5)) return null; seen.push(u); u = t.waitsFor(u); }
      return u ? seen.slice(seen.indexOf(u)).map((w) => w.id ?? w.variant).sort().join() : null;
    };
    const rings = new Map();
    const red = (v) => (v.path || t.paths[v.lane])?.signals?.some((stop) => stop.phase !== 2 && stop.s > v.s && stop.s < v.s + 12);
    const a = {}, b = {}, push = {}, speed0 = performance.now();
    if (act === 'chase') g.police.report('patrol', 4);
    let at = s; run.t = 0;
    for (let i = 0; i < seconds * 60; i++) {
      if (act === 'chase') {   // the suspect drives along the lane, faster and slower, and stops now and then
        const v = [13, 9, 15, 0][Math.floor(i / 300) % 4]; at = path.wrap(at + v / 60); path.sample(at, focus);
        Object.assign(focus, { speed: v }); g.setSceneryFocus(focus); look(); if (i % 900 === 890) g.police.report('patrol', 4);
      }
      const mark = performance.now(); __step(1 / 60, [], false, false); run.ms += performance.now() - mark; look();
      if (i % 20 === 19) await new Promise((r) => setTimeout(r, 0));
      run.t = i / 60;
      const list = [];
      for (const v of t.vehicles) if (v.active && !v.parked) list.push(v);
      for (const u of g.living?.dispatch.pool || []) if (u.active) { u.patrolKind = u.playerChase ? 'chase patrol' : 'city patrol'; list.push(u); }
      for (const u of g.police.cars) if (u.active && !list.includes(u)) { u.patrolKind = 'chase patrol'; list.push(u); }
      if (i % 30 === 29) {
        const now = new Set(list.filter((v) => Math.hypot(v.x - focus.x, v.z - focus.z) < 90).map(circle).filter(Boolean));
        for (const k of now) { if (!rings.has(k)) rings.set(k, run.t); run.ring = Math.max(run.ring || 0, run.t - rings.get(k)); }
        for (const k of rings.keys()) if (!now.has(k)) rings.delete(k);
      }
      const sample = i % 6 === 5, close = [];
      for (const v of list) {
        const d = Math.hypot(v.x - focus.x, v.z - focus.z), p = last.get(v), c = Math.cos(v.yaw), n = Math.sin(v.yaw);
        if (d < 90 && p && p.active && p.lane === v.lane && !v.wreck) {
          const dx = v.x - p.x, dz = v.z - p.z, side = Math.abs(dx * c - dz * n), along = Math.abs(dx * n + dz * c), spin = Math.abs(Math.atan2(Math.sin(v.yaw - p.yaw), Math.cos(v.yaw - p.yaw)));
          if (side > .05 + along * .3 && Math.hypot(dx, dz) < 20) note('sideways', v, side, 1 / 60, why(v));
          if (spin > .12 && Math.hypot(dx, dz) < 20) note('spin', v, spin, 1 / 60, why(v), { id: 'before', type: '', ...p });
        }
        const rec = p || {}; if (v.turnProgress > 0) rec.turned = run.t;
        rec.x = v.x; rec.z = v.z; rec.yaw = v.yaw; rec.lane = v.lane; rec.active = true; last.set(v, rec);
        if (!sample || d > 90) continue;
        close.push(v); run.seen += .1; run.moving += v.speed * .1; if (v.speed < .15) run.held += .1;
        // Standing on and on, or rolling to and fro on the spot, and what the driver at the head of that queue is waiting for.
        if (Math.hypot(v.x - rec.atX, v.z - rec.atZ) < 2.2 && !v.wreck) rec.still += .1; else { rec.still = 0; rec.atX = v.x; rec.atZ = v.z; }
        if (rec.still > 45) note('jam', v, rec.still, .1, root(v), null, ring(v));
        if (v.wreck || v.rigid) continue;
        let over = 0, foot = 0, high = 0, low = 0; const cause = why(v), pitch = Math.sin(v.pitch || 0), lane = v.path || t.paths[v.lane];
        const own = v.patrolKind && !t.showUnit, fit = own ? 0 : t.surfaceOffset(v, 0), slope = own ? pitch : Math.sin((v.pitch || 0) + (t.surfacePitch || 0) - (planted || v.patrolKind ? 0 : (v.accel || 0) * .0024));
        const roll = planted || v.patrolKind || v.type === 'bike' ? 0 : Math.sin(v.roll || 0), y0 = v.y + fit + TYRE_LIFT, ground = Math.abs(v.y - W.terrainAt(v.x, v.z)) < .6;
        for (const [wx, wz] of wheels(v)) {
          const lx = wx + Math.sign(Math.round(wx * 5)) * .07, x = v.x + c * lx + n * wz, z = v.z - n * lx + c * wz;
          if (ground && !W.trafficSurfaceAt(x, z, v.y, .1) && W.streetCls(x, z, 0) < 0 && W.streetCls(x, z, 3) >= 0) {
            let r = .05; while (r < 3 && W.streetCls(x, z, r) < 0) r += .05;
            over = Math.max(over, r);
          }
          if (ground && W.streetLiftAt?.(x, z) > .1) foot++;
          const px = v.x + c * wx + n * wz, pz = v.z - n * wx + c * wz, gap = y0 - slope * wz + roll * wx - W.driveSurfaceAt(px, pz, v.y - slope * wz);
          high = Math.max(high, gap); low = Math.min(low, gap);
        }
        if (over > 0) note('kerb', v, over, .1, cause);
        if (over > .15) note('kerb15', v, over, .1, cause);
        if (foot) note('footpath', v, foot, .1, cause);
        if (Math.max(high, -low) > .03) note(high > -low ? 'floating' : 'sunk', v, Math.max(high, -low), .1, foot ? 'kerb stone' : cause);
        if (Math.max(high, -low) > .08) note('offRoad8', v, Math.max(high, -low), .1, foot ? 'kerb stone' : cause);
        if (ground && !lane?.mainline && !W.trafficSurfaceAt(v.x, v.z, v.y, 0)) { const w = against(v); if (w > 0) note('wrongWay', v, w, .1, cause); }
      }
      if (sample) for (let j = 0; j < close.length; j++) for (let k = j + 1; k < close.length; k++) {
        const v = close[j], o = close[k]; if (Math.abs(v.x - o.x) > 6 || Math.abs(v.z - o.z) > 6 || !sameLevel(v.y, v.dims.H, o)) continue;
        if (boxesOverlap(vehicleBox(v, a), vehicleBox(o, b), push)) { const depth = Math.hypot(push.x, push.z); if (depth > .05) note(v.wreck || o.wreck ? 'wreckOverlap' : 'overlap', v, depth, .1, why(v) + ' / ' + why(o), o); }
      }
      for (const [v, rec] of last) if (!v.active) rec.active = false;
    }
    run.wall = performance.now() - speed0; run.ms /= seconds * 60;
    for (const k of Object.values(run.faults)) { k.list.sort((p, r) => r.seconds * r.worst - p.seconds * p.worst); k.list.length = Math.min(k.list.length, 14); }
    out.push(run);
  }
  return out;
}

const all = [], started = Date.now();
const { browser, context } = await launch({ width: 640, height: 360 });
try {
  for (const seed of seeds) {
    const { page, errors } = await openPage(context, `index.html?capture&intro=0&mode=custom&q=balanced&weather=clear&hour=17&loc=marine-drive&start=drive&car=Fortuner&simSeed=${seed}`, { sourceRoot: flags.base });
    await page.evaluate((n) => { Math.random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296); }, seed);
    await page.waitForFunction(() => window.__step && window.__game, null, { timeout: 120000 });
    for (const run of await page.evaluate(watch, { sites: chosen.map((n) => [n, SITES[n]]), seconds })) all.push({ seed, ...run });
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally { await browser.close(); }
if (flags.json) fs.writeFileSync(flags.json, JSON.stringify(all));
const total = {}; let seen = 0, held = 0, ms = 0, moving = 0;
for (const r of all) {
  if (r.missing) { console.log(r.name, 'not found'); continue; }
  seen += r.seen; held += r.held; ms += r.ms; moving += r.moving;
  console.log(`${r.seed} ${r.name.padEnd(11)} ${r.road} @${r.at} seen ${r.seen.toFixed(0)} s, ${(r.moving / (r.seen || 1)).toFixed(1)} m/s, held ${(100 * r.held / (r.seen || 1)).toFixed(0)}%, ${r.ms.toFixed(1)} ms, longest ring ${(r.ring || 0).toFixed(0)} s | ` + Object.entries(r.faults).map(([k, f]) => `${k} ${f.seconds.toFixed(1)}s/${f.count} (${f.worst.toFixed(2)})`).join(', '));
  for (const [k, f] of Object.entries(r.faults)) {
    const o = total[k] ||= { seconds: 0, near: 0, count: 0, worst: 0, why: {} };
    o.seconds += f.seconds; o.near += f.near; o.count += f.count; o.worst = Math.max(o.worst, f.worst); for (const w in f.why) o.why[w] = (o.why[w] || 0) + f.why[w];
  }
}
const rate = (k) => 100 * (total[k]?.seconds || 0) / Math.max(1, seen);
console.log(`\n${seen.toFixed(0)} vehicle seconds, ${(moving / seen).toFixed(2)} m/s, held ${(100 * held / seen).toFixed(1)}%, step ${(ms / all.length).toFixed(2)} ms, ${((Date.now() - started) / 1000).toFixed(0)} s`);
for (const [k, o] of Object.entries(total).sort((p, q) => q[1].seconds - p[1].seconds)) console.log(k.padEnd(12), rate(k).toFixed(2) + '%', o.seconds.toFixed(1) + ' s', o.count + ' times', 'worst ' + o.worst.toFixed(2), Object.entries(o.why).sort((p, q) => q[1] - p[1]).slice(0, 8).map(([w, n]) => w + ' ' + n.toFixed(1)).join(', '));
// The most of the vehicles' time each fault may take (%). What is left is a wheel over the line for a moment.
const LIMITS = { kerb: .15, kerb15: .1, footpath: .05, wrongWay: .2, overlap: .05, floating: .1, sunk: .1, offRoad8: .05, jam: .5 };
if (!('report' in flags)) {
  const broken = Object.keys(LIMITS).filter((k) => rate(k) > LIMITS[k]);
  if ((total.sideways?.count || 0) > 0) broken.push('sideways');
  if ((total.spin?.count || 0) > 2) broken.push('spin');
  assert.equal(broken.join(), '', 'traffic faults over their limit');
  assert.ok(seen > 500 && moving / seen > 1, 'the traffic stands still');
  console.log('kerb traffic check passed');
}
