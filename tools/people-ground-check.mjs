// Everybody on foot stands on the surface that is drawn there: the soles of the people near the player, and the height of
// those further away, are compared with the triangles below them, at places all over the city. The player walks over the kerb.
//   node tools/people-ground-check.mjs [--places=boring,fraser] [--reach=60] [--seed=77] [--rounds=3] [--verbose] [--shots=folder]
import { launch, openPage } from './headless.mjs';

const option = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const LIMIT = .04, reach = +option('reach', 60), rounds = +option('rounds', 3), verbose = process.argv.includes('--verbose'), shots = option('shots');
// a road to stand on and roughly where; without a road the point itself
const PLACES = {
  start: [], promenade: [null, 3598, -4900], gate93: [null, 2806, -4383], haat: [null, 3010, -4960], kurji: [null, 2300, -3440],
  boring: ['Boring Road', -700, -2060], chauraha: ['Boring Road', -420, -1880], fraser: ['Fraser Road', -640, 150], exhibition: ['Exhibition Road', -640, 385],
  ashok: ['Ashok Rajpath', -150, 1700], golghar: ['Ashok Rajpath', 340, -890], kankarbagh: ['Kankarbagh', -2050, 2500], kankarbagh2: ['Kankarbagh Main Road', -2200, 4900],
  bailey: ['Bailey Road', -1300, -2600], bailey2: ['Bailey Road', -1240, -1900], bailey3: ['Bailey Road', -1660, -3400], station: ['Station Road', -1520, 120], junction: ['junction'],
};
const names = option('places', Object.keys(PLACES).join()).split(',');

/* global window, __game, __step */
function install() {
  const g = __game, W = g.world, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  Object.assign(window.__feet = {}, {
    async go(road, x, z) {
      const w = g.walker;
      if (road === 'junction') { x = W.__forecourt.x; z = W.__forecourt.z; }
      else if (road) {
        let best = 1e9, at = null;
        for (const p of g.traffic.paths) {
          if (!p.name?.startsWith(road)) continue;
          for (let s = 4, L = p.length || p.len; s < L - 4; s += 3) { const v = p.sample(s, {}), d = Math.hypot(v.x - x, v.z - z); if (d < best) { best = d; at = v; } }
        }
        x = at.x; z = at.z;
      }
      x ??= w.x; z ??= w.z;
      const size = W.streetTiles.size, near = () => W.streetTiles.tiles.filter((t) => Math.hypot(Math.max(t.x * size - x, x - (t.x + 1) * size, 0), Math.max(t.z * size - z, z - (t.z + 1) * size, 0)) < 120);
      const until = performance.now() + 40000; let still = 0;
      for (let i = 0; performance.now() < until && still < 240; i++) {
        if (still < 200) Object.assign(w, { x, z, vx: 0, vz: 0, vy: 0, speed: 0, y: W.heightAt(x, z, 60) });
        __step(1 / 60, [], i % 6 === 0, i % 6 === 0);
        still = near().every((t) => t.published) ? still + 1 : 0;
        if (i % 6 === 0) await wait(8);
      }
      return { x, z, ready: still > 0 };
    },
    // the lowest vertices of a posed body, a few for each foot
    soles(root) {
      const v = g.camera.position.clone(), low = [];
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        if (!o.isSkinnedMesh || !o.visible || !o.material.visible) return;
        for (let q = o.parent; q; q = q.parent) if (!q.visible) return;
        o.skeleton.update();
        const n = o.geometry.attributes.position.count, step = 1;
        for (let i = 0; i < n; i += step) { v.fromBufferAttribute(o.geometry.attributes.position, i); if (v.y > .6 && o.geometry.boundingBox?.max.y > 1.2) continue; o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld); low.push([v.x, v.y, v.z]); }
      });
      const min = low.reduce((m, q) => Math.min(m, q[1]), 1e9), cells = new Map();
      for (const q of low) if (q[1] < min + .35) { const k = Math.round(q[0] * 12) + ',' + Math.round(q[2] * 12), old = cells.get(k); if (!old || q[1] < old[1]) cells.set(k, q); }
      return [...cells.values()];
    },
    measure(reach) {
      const w = g.walker, cx = w.x, cz = w.z, v = g.camera.position.clone(), I = g.camera.matrixWorld.clone(), all = [], bodies = new Set(), far = g.crowd.pool.farPeople;
      const add = (o, soles) => all.push({ ...o, points: [[o.x, o.y, o.z], ...soles], tops: Array(soles.length + 1).fill(null).map(() => [-1e9, '']) });
      for (const p of g.crowd.people) {
        if (p.av) bodies.add(p.av.root);
        if (Math.hypot(p.x - cx, p.z - cz) > reach || p.fall > 0 || p.mode === 'down') continue;
        const near = p.av && p.av.root.visible;
        add({ who: g.crowd.pool.templates?.[p.visualTpl ?? p.tpl]?.name || String(p.visualTpl ?? p.tpl), mode: p.mode, act: p.act, zone: p.zone, tier: near ? 'near' : far.has(p) ? 'far' : 'card', x: p.x, y: p.y, z: p.z }, near ? this.soles(p.av.root) : []);
      }
      if (w.av && !g.car?.occupied) { bodies.add(w.av.root); add({ who: 'PLAYER', mode: 'player', tier: 'near', x: w.x, y: w.y, z: w.z }, this.soles(w.av.root)); }
      const grid = new Map(), cell = 2;
      all.forEach((o) => o.points.forEach((q, i) => { const k = Math.floor(q[0] / cell) * 1e5 + Math.floor(q[2] / cell); if (!grid.has(k)) grid.set(k, []); grid.get(k).push([o, i]); }));
      const p = [0, 1, 2].map(() => v.clone()), names = new Map(Object.entries(W.streetTiles.materials).map(([k, m]) => [m, 'street ' + k]));
      const triangle = (a, b, c, name) => {
        const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x), z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z);
        if (x1 < cx - reach || x0 > cx + reach || z1 < cz - reach || z0 > cz + reach) return;
        const ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z); if (ny <= 1e-9) return;
        const nx = (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y), nz = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x); if (ny < .5 * Math.hypot(nx, ny, nz)) return;   // a wall or a board, not a floor
        for (let i = Math.floor(Math.max(x0, cx - reach - 2) / cell); i <= Math.floor(Math.min(x1, cx + reach + 2) / cell); i++) for (let j = Math.floor(Math.max(z0, cz - reach - 2) / cell); j <= Math.floor(Math.min(z1, cz + reach + 2) / cell); j++) for (const [o, f] of grid.get(i * 1e5 + j) || []) {
          const [x, y, z] = o.points[f]; if (x < x0 || x > x1 || z < z0 || z > z1) continue;
          const u = ((z - a.z) * (c.x - a.x) - (x - a.x) * (c.z - a.z)) / ny, t = ((x - a.x) * (b.z - a.z) - (z - a.z) * (b.x - a.x)) / ny;
          if (u < -1e-4 || t < -1e-4 || u + t > 1.0001) continue;
          const h = a.y + u * (b.y - a.y) + t * (c.y - a.y); if (h < o.y + .4 && h > o.tops[f][0]) o.tops[f] = [h, name];
        }
      };
      const vehicles = new Set(g.traffic.vehicles), SOFT = /^(far crowd|crowd cards|District tree impostors|luggage)/;
      const visit = (o) => {
        if (!o.visible || bodies.has(o) || vehicles.has(o.userData.vehicle)) return;
        for (const c of o.children) visit(c);
        const m = o.material; if (!o.isMesh || o.isSkinnedMesh || !m || Array.isArray(m) || m.transparent && !m.depthWrite || !m.visible) return;
        const name = names.get(m) || (o.name || o.parent?.name || '?') + '/' + (m.name || m.type); if (SOFT.test(name)) return;
        const geo = o.geometry, pos = geo.attributes.position, idx = geo.index; if (!pos || pos.isInterleavedBufferAttribute) return;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        const one = (matrix) => {
          v.copy(geo.boundingSphere.center).applyMatrix4(matrix); if (Math.hypot(v.x - cx, v.z - cz) - geo.boundingSphere.radius * matrix.getMaxScaleOnAxis() > reach) return;
          const end = Math.min(idx ? idx.count : pos.count, geo.drawRange.start + geo.drawRange.count);
          for (let k = geo.drawRange.start; k + 2 < end; k += 3) { for (let c = 0; c < 3; c++) p[c].fromBufferAttribute(pos, idx ? idx.getX(k + c) : k + c).applyMatrix4(matrix); triangle(p[0], p[1], p[2], name); }
        };
        if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, I); one(I.clone().premultiply(o.matrixWorld)); } else one(o.matrixWorld);
      };
      visit(g.scene);
      return all.map((o) => {
        const root = o.tops[0][0] < -1e8 ? null : o.y - o.tops[0][0]; let sunk = 0, under = '', lift = 1e9;
        o.points.slice(1).forEach((q, i) => { const [h, name] = o.tops[i + 1]; if (h < -1e8) return; const d = q[1] - h; if (d < sunk) { sunk = d; under = name; } lift = Math.min(lift, d); });
        return { who: o.who, mode: o.mode, act: o.act, zone: o.zone, tier: o.tier, x: o.x, y: o.y, z: o.z, root, on: o.tops[0][1], sunk, under, lift: o.points.length > 1 && lift < 1e8 ? lift : null };
      });
    },
  });
}

const started = Date.now(), { browser, context } = await launch({ width: 1100, height: 620 });
let bad = 0, total = 0, late = 0;
try {
  const { page, errors } = await openPage(context, `?capture&debug&intro=0&mode=custom&weather=clear&simSeed=${option('seed', 77)}&q=balanced&hour=11&loc=marine-drive&start=walk`);
  await page.waitForFunction(() => window.__step && window.__game, null, { timeout: 100000 });
  await page.addStyleTag({ content: '#hud{display:none!important}' });
  await page.evaluate(async () => { const { cityTransform } = await import('/src/locations/patna-junction/geo.js'), o = cityTransform.origin; __game.world.__forecourt = { x: o.x + 20, z: o.z - 20 }; });
  await page.evaluate(install);
  for (const name of names) {
    const at = await page.evaluate((a) => window.__feet.go(...a), PLACES[name]); if (!at.ready) late++;
    const found = [];
    for (let round = 0; round < rounds; round++) {
      await page.evaluate(async () => { for (let i = 0; i < 90; i++) { __step(1 / 60, [], i > 80 || i % 6 === 0, i % 6 === 0); if (i % 6 === 0) await new Promise((r) => setTimeout(r, 6)); } });
      found.push(...await page.evaluate((r) => window.__feet.measure(r), reach));
    }
    const wrong = found.filter((o) => o.sunk < -LIMIT || o.mode !== 'sit' && (o.root !== null && Math.abs(o.root) > LIMIT && o.tier !== 'near' || o.lift > LIMIT * 2)), size = (o) => Math.max(-o.sunk, Math.abs(o.root || 0), o.lift || 0);
    total += found.length; bad += wrong.length;
    console.log(`${name} (${at.x.toFixed(0)}, ${at.z.toFixed(0)})${at.ready ? '' : ' NOT READY'}: ${found.length} looks, near ${found.filter((o) => o.tier === 'near').length}; off the ground ${wrong.length}`);
    wrong.sort((a, b) => size(b) - size(a));
    if (verbose) for (const o of wrong.slice(0, 12)) console.log('   ', o.who, o.mode, o.act, o.zone, o.tier, `(${o.x.toFixed(1)}, ${o.y.toFixed(2)}, ${o.z.toFixed(1)})`, 'root', o.root === null ? '-' : (o.root * 100).toFixed(0), o.on, '| sunk', (o.sunk * 100).toFixed(0), o.under, '| lift', o.lift === null ? '-' : (o.lift * 100).toFixed(0));
    if (shots && wrong[0]) {
      await page.evaluate((o) => { const c = __game.camera; c.position.set(o.x + 2, o.y + .9, o.z + 2); c.lookAt(o.x, o.y + .3, o.z); c.fov = 40; c.updateProjectionMatrix(); c.updateMatrixWorld(); __game.draw(); }, wrong[0]);
      await page.screenshot({ path: `${shots}/feet-${name}.jpg`, type: 'jpeg', quality: 88 });
    }
  }
  if (errors.length) console.log('page errors', errors.slice(0, 3));
} finally { await browser.close(); }
console.log(bad ? `${bad} of ${total} looks are off the ground` : `all ${total} looks stand on the ground`, late ? `${late} places had not finished loading` : '', ((Date.now() - started) / 1000).toFixed(0) + ' s');
process.exitCode = bad || late ? 1 : 0;
