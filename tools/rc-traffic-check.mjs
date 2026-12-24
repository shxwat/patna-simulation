// Seeded traffic, crowd and patrol soak against hard invariants (tools/rc-traffic-probe.js).
//   node tools/rc-traffic-check.mjs [scenario,...] [--seeds=77,5] [--seconds=60] [--base=dir] [--json=file] [--report]
// Each scenario runs the real fixed step. --report prints the faults without failing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch, openPage } from './headless.mjs';

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const names = process.argv.slice(2).filter((a) => !a.startsWith('--')).flatMap((a) => a.split(','));
const seeds = (flags.seeds || '77').split(',').map(Number);
const seconds = Number(flags.seconds || 60);
const md = 'loc=marine-drive', pj = 'loc=patna-junction';
const drive = md + '&start=drive';
const day = '&weather=clear&hour=15', dusk = '&weather=clear&hour=18', night = '&weather=clear&hour=23', rain = '&weather=rain&hour=21', wetDay = '&weather=rain&hour=11';
// name: [query, what the player does, road to start on]
const SCENARIOS = {
  'md-drive': [drive + day, 'drive'],
  'md-drive-rain': [drive + rain, 'drive'],
  'md-foot': [md + dusk, 'stand'],
  'md-foot-night': [md + night, 'stand'],
  'pj-foot': [pj + dusk, 'stand'],
  'pj-foot-rain': [pj + wetDay, 'stand'],
  'pj-block': [pj + day, 'block'],
  'bailey': [drive + dusk, 'drive', '^Bailey Road'],
  'atal': [drive + day, 'drive', '^Atal Path'],
  'rajpath': [drive + '&at=rajpath-lower' + dusk, 'drive'],
  'rajpath-upper': [drive + '&at=rajpath-upper' + rain, 'drive'],
  'boring': [drive + dusk, 'stand', '^Boring Road'],
  'fraser': [drive + rain, 'drive', '^Fraser Road'],
  'dakbunglow': [drive + night, 'stand', '^Dak Bung'],
  'md-block': [drive + dusk, 'block'],
  'boring-block': [drive + dusk, 'block', '^Boring Road'],
  'md-wreck': [drive + dusk, 'wreck'],
  'lanes': [drive + day, 'lanes'],
  'chase': [drive + dusk, 'chase'],
  'chase-city': [drive + night, 'chase', '^Bailey Road'],
  'arrest': [drive + rain, 'arrest'],
  'escape': [drive + day, 'escape'],
  'mow': [drive + dusk, 'mow'],
  'mow-city': [drive + dusk, 'mow', '^Boring Road'],
  'ram': [drive + dusk, 'ram'],
};
const chosen = names.length ? names : Object.keys(SCENARIOS);
const runs = [], started = Date.now();
const { browser, context } = await launch({ width: 640, height: 360 });
try {
  for (const name of chosen) for (const seed of seeds) {
    const [query, act, road] = SCENARIOS[name];
    const { page, errors } = await openPage(context, `?capture&intro=0&mode=custom&q=balanced&simSeed=${seed}&${query}`, { sourceRoot: flags.base });
    await page.evaluate((n) => { Math.random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296); }, seed);
    await page.waitForFunction(() => window.__step, null, { timeout: 500000 });
    const result = await page.evaluate(async ({ seconds, act, road }) => {
      const { TrafficProbe } = await import('/tools/rc-traffic-probe.js');
      const g = __game, probe = window.__probe = new TrafficProbe(g), t = g.traffic;
      const actor = () => (g.mode === 'car' ? g.car : g.walker);
      const view = () => {
        g.camera.updateMatrixWorld();
        if (t._frustum) t._frustum.setFromProjectionMatrix(t._viewMatrix.multiplyMatrices(g.camera.projectionMatrix, g.camera.matrixWorldInverse));
      };
      // Follow the mapped lane nearest the spawn, as a player would with the keys.
      let path, s = 0, best = Infinity;
      if (road) {
        const p = t.paths.filter((q) => new RegExp(road, 'i').test(q.name)).sort((q, r) => r.len - q.len)[0], q = p.sample(p.len * 0.3, {});
        Object.assign(g.car, { x: q.x, y: q.y, z: q.z, yaw: q.yaw, vx: 0, vz: 0, speed: 0 });
        // Let the district stream in around the new position, as after a fast travel.
        for (let i = 0; i < 90; i++) { __step(1 / 60, ['Space'], i % 6 === 5, i % 6 === 5); if (i % 6 === 5) await new Promise(requestAnimationFrame); }
      }
      const { x: x0, y: y0, z: z0, yaw: yaw0 } = actor(), a0 = { x: x0, y: y0, z: z0, yaw: yaw0 };
      for (const p of t.paths) {
        if (p.residential || p.bikesOnly) continue;
        const at = p.nearest(a0.x, a0.z, 0, p.n), q = p.sample(at, {});
        const d = Math.hypot(q.x - a0.x, q.z - a0.z) + Math.abs(q.y - a0.y) * 4 + (1 - Math.cos(q.yaw - a0.yaw)) * 6;
        if (d < best) { best = d; path = p; s = at; }
      }
      const limit = ['ram', 'chase', 'escape'].includes(act) ? 21 : Math.min(12, path.localSpeed || 12);
      const keys = () => {
        const a = g.car, out = [];
        if (g.mode !== 'car' || !(['drive', 'ram', 'chase'].includes(act) || (act === 'escape' && probe.t > 15.2))) return ['Space'];
        s = path.nearest(a.x, a.z, s, 80);
        const q = path.sample(s + 13, {}), turn = Math.sin(Math.atan2(q.x - a.x, q.z - a.z) - a.yaw) - 0.3 * (a.yawRate || 0);
        if (Math.abs(turn) > 0.035) out.push(turn > 0 ? 'KeyA' : 'KeyD');
        let clear = 60;
        if (act === 'drive') for (const v of t.near(a.x, a.z, 40)) {
          if (Math.abs(v.y - a.y) > 2) continue;
          const dx = v.x - a.x, dz = v.z - a.z, d = dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw);
          if (d > 0 && Math.abs(dx * Math.cos(a.yaw) - dz * Math.sin(a.yaw)) < 2) clear = Math.min(clear, d - v.dims.L);
        }
        if (clear < a.speed * 1.1 + 3) out.push('KeyS'); else if (a.speed < limit) out.push('KeyW');
        return out;
      };
      if (act === 'block') {
        const q = path.sample(Math.min(path.len - 30, s + 12), {});
        Object.assign(g.car, { x: q.x, z: q.z, y: g.world.heightAt(q.x, q.z, q.y), yaw: q.yaw + 1.2, vx: 0, vz: 0, speed: 0 });
      }
      // Every lane, not just the ones driven in this run: at least 4 m in a row off the surface is a car in the air.
      const lanes = [], start = t.vehicles.length;
      if (act === 'lanes') t.paths.forEach((p, i) => {
        let run = 0, worst = 0;
        for (let k = 0; k < p.n; k += 2) {
          const y = p.y ? p.y[k] : 0, own = y - g.world.driveSurfaceAt(p.x[k], p.z[k], y);
          // The road just overhead counts too: a lane inside a ramp stands correctly on the ground under it.
          const over = p.mainline || p.connector ? 0 : g.world.heightAt(p.x[k], p.z[k], y + 1.5) - y;
          const off = over > 0.3 && over < 3 ? over : own;
          if (Math.abs(off) <= 0.2) { run = 0; continue; }
          run++; worst = Math.max(worst, Math.abs(off));
          if (run === 8 || (run === 4 && off === own)) lanes.push(`${i} ${p.name} at ${k / 2} m by ${worst.toFixed(2)}`);
        }
      });
      let ms = 0;
      const notes = {};
      for (let i = 0; i < (act === 'lanes' ? 2 : seconds) * 60; i++) {
        const draw = i % 60 === 59, start = performance.now();
        if (act === 'block' && i > 30 && g.car.speed < 0.5) { g.car.vx = g.car.vz = 0; }
        if (act === 'wreck' && i === 240) {
          // A real impact through the contact solver on the closest moving vehicle ahead.
          const { resolveVehicles } = await import('/src/vehicles/vehicle-contact.js');
          const all = t.vehicles.filter((v) => v.active && t.paths[v.lane].mainline && v.speed > 5);
          all.sort((p, q) => Math.hypot(p.x - g.car.x, p.z - g.car.z) - Math.hypot(q.x - g.car.x, q.z - g.car.z));
          const v = all[0], b = { type: 'suv', dims: g.car.dims, x: v.x + Math.sin(v.yaw) * (v.dims.L / 2 + 2), z: v.z + Math.cos(v.yaw) * (v.dims.L / 2 + 2), y: v.y, yaw: v.yaw + Math.PI * 0.94, vx: -Math.sin(v.yaw) * 16, vz: -Math.cos(v.yaw) * 16, speed: 16 };
          notes.wrecked = v.id; notes.contact = !!resolveVehicles(v, b, t.physics); notes.state = !!v.wreck;
        }
        const police = g.police;
        if (['chase', 'arrest', 'escape'].includes(act)) {
          if (i === 120) police.report('patrol', act === 'chase' ? 4 : 3);
          notes.units = Math.max(notes.units || 0, police.active.length);
          for (const u of police.active) notes.closest = Math.min(notes.closest ?? 1e9, +Math.hypot(u.x - g.car.x, u.z - g.car.z).toFixed(1));
          if (police.detained) notes.arrested ??= +(i / 60).toFixed(1);
          if (act === 'escape' && i === 900) {
            const q = path.sample(path.wrap(s + 1500), {});
            Object.assign(g.car, { x: q.x, y: q.y, z: q.z, yaw: q.yaw, vx: 0, vz: 0, speed: 0 });
            probe.moved();
          }
          if (act === 'escape' && i > 900 && !police.level) notes.lost ??= +(i / 60).toFixed(1);
          if (act === 'escape' && i > 900) notes.least = Math.min(notes.least ?? 9, police.level);
        }
        if (act === 'mow') {
          // A fresh run at somebody on foot every four seconds, with the horn on every other one.
          const k = i % 240, a = g.car;
          if (!k) {
            const near = g.crowd.people.filter((p) => ['walk', 'stand'].includes(p.mode) && Math.abs(p.y - a.y) < 1.5 && Math.hypot(p.x - a.x, p.z - a.z) < 150 && !p.service);
            const p = window.__aim = near[(i / 240 * 7) % Math.max(1, near.length) | 0];
            if (p) {
              const yaw = i / 240 * 1.7, x = p.x - Math.sin(yaw) * 16, z = p.z - Math.cos(yaw) * 16;
              Object.assign(a, { x, z, y: p.y, yaw, vx: Math.sin(yaw) * 14, vz: Math.cos(yaw) * 14, speed: 14, spin: 0 });
              probe.moved();
              if (i % 480) g.crowd.hearHorn(x, p.y, z, g.t ?? probe.t);
            }
          }
          const p = window.__aim;
          if (p) {
            notes[p.mode] = (notes[p.mode] || 0) + 1;
            if (a.speed > 6) notes.passed = Math.min(notes.passed ?? 1e9, +Math.hypot(p.x - a.x, p.z - a.z).toFixed(2));
            if (p.attention) notes.noticed = (notes.noticed || 0) + 1;
            if (k === 100) (notes.after ||= []).push(p.mode);
          }
        }
        __step(1 / 60, act === 'mow' ? ['KeyW'] : keys(), draw, draw);
        ms += performance.now() - start;
        view();
        probe.sample(1 / 60, actor());
        if (i % 300 === 299) await new Promise(requestAnimationFrame);
      }
      const a = actor();
      return { ...probe.report(), notes, lanes, start, ms: +(ms / seconds / 60).toFixed(3), road: path.name, mode: g.mode, travel: +Math.hypot(a.x - a0.x, a.z - a0.z).toFixed(0), level: g.police.level,
        sky: { rain: +g.ENV.rain.toFixed(2), wet: +g.ENV.wetness.toFixed(2), grip: +g.ENV.traction.toFixed(2), crowd: !!g.crowd.raining, living: +(g.living.env.wetness || 0).toFixed(2) }, contacts: g.living.contacts, nav: { ...g.living.dispatch.nav.stats }, responses: g.living.dispatch.responses, stats: { ...t.stats } };
    }, { seconds: act === 'escape' ? Math.max(seconds, 100) : seconds, act, road });   // shaking off three units takes over a minute
    const row = { name, seed, rainy: /weather=rain/.test(query), ...result, errors };
    runs.push(row);
    const counts = Object.fromEntries(Object.entries(result.faults).map(([k, v]) => [k, v.count + ' @' + v.list[0].worst]));
    console.log(name, 'seed', seed, result.road, result.mode, result.travel + 'm', 'sky', result.sky.rain + '/' + result.sky.wet, 'active', result.peak.active, 'people', result.peak.people, JSON.stringify(counts), Object.keys(result.notes).length ? JSON.stringify(result.notes) : '', errors.length ? errors : '');
    await page.close();
  }
} finally {
  await browser.close();
}
if (flags.json) fs.writeFileSync(flags.json, JSON.stringify(runs, null, 1));
console.log(((Date.now() - started) / 1000).toFixed(0) + 's');
// What a player would see as broken. Contacts with the driven car, a patrol working a scene, and single wheels over a
// kerb or ramp edge are normal.
const faults = [];
for (const r of runs) {
  const bad = (kind, ok) => { for (const e of r.faults[kind]?.list || []) if (!ok?.(e)) faults.push(`${r.name}/${r.seed} ${kind} ${e.key} ${e.worst} for ${e.seconds}s ${JSON.stringify(e.detail).slice(0, 900)}`); };
  const driven = (e) => /player/.test(e.key);
  if (r.errors.length) faults.push(`${r.name}/${r.seed} page errors ${r.errors}`);
  for (const kind of ['nan', 'pedNaN', 'water', 'heading', 'spawn', 'vanish', 'jump']) bad(kind);
  // The drivers brake at 6.3 m/s² at most.
  bad('arrival', (e) => e.worst < 6);
  // Traffic left to itself does not pile up.
  bad('crash');
  bad('overlap', (e) => driven(e) || e.worst < 0.2);
  // A hard shunt into a parked car sinks in for a moment before the solver has pushed them apart.
  bad('wreckOverlap', (e) => driven(e) || e.worst < 0.4 || (e.worst < 0.6 && e.seconds < 2));
  for (const kind of ['floating', 'sunk']) bad(kind, (e) => e.worst < 0.3 || e.seconds < 0.5);
  // Parked across the road by the scenario itself, the player holds up whoever queues behind them or the police.
  // Nobody drives over the casualty of the staged crash either.
  bad('stalled', (e) => (r.name === 'md-wreck' && e.detail.mind === 'road blocked') || (r.name.endsWith('block') && (e.seconds < 2 || /^(player|patrol|chase)/.test(e.detail.head))) || !e.key.startsWith('ai') || e.detail.wreck || e.detail.signals && e.detail.phase?.some(([d, p]) => p !== 2) || (e.detail.turn > 0 && e.detail.lead2 === 'player'));
  // Within 3.5 m of the player is somebody the bumper is holding against a wall.
  bad('pedInWall', (e) => e.seconds < 8 || e.worst < 0.05 || e.detail.d < 3.5 || /keeper|stall/.test(e.detail.zone));
  // The runs at people also shunt parked cars. One step later the solver has them apart again.
  bad('pedInCar', (e) => e.worst < 0.1 || (r.name.startsWith('mow') && (driven(e) || e.seconds < 0.05)));
  for (const lane of r.lanes) faults.push(`${r.name}/${r.seed} lane off the road ${lane}`);
  if (r.name.startsWith('chase') && !r.notes.units) faults.push(`${r.name}/${r.seed} no patrol joined the chase`);
  if (r.name === 'arrest' && !r.notes.arrested) faults.push(`${r.name}/${r.seed} never arrested ${JSON.stringify(r.notes)}`);
  // Running into somebody on the way out is a new offence, so a dropped star counts as shaking them off.
  if (r.name === 'escape' && !r.notes.lost && !(r.notes.least < 3)) faults.push(`${r.name}/${r.seed} never lost the police ${JSON.stringify(r.notes)}`);
  // A rain run on a dry road proves nothing.
  const { rain, wet, crowd } = r.sky;
  if (r.rainy ? !(rain > 0.3 && wet > 0.3 && crowd) : rain > 0.05) faults.push(`${r.name}/${r.seed} wrong weather ${JSON.stringify(r.sky)}`);
  if (r.peak.vehicles !== r.start) faults.push(`${r.name}/${r.seed} vehicles grew ${r.start} to ${r.peak.vehicles}`);
}
for (const f of faults) console.log('FAULT', f);
if (!('report' in flags)) assert.equal(faults.length, 0, faults.length + ' faults');
console.log(faults.length ? faults.length + ' faults' : 'traffic check passed: ' + runs.length + ' runs');
