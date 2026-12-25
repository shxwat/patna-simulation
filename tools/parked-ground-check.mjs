// Everything parked or set down beside a road stands on the surface that is drawn there: motorcycles, auto stands, cars,
// stalls, bicycles, bins and police barriers, at twelve places. Each tyre or leg is compared with the triangles below it.
//   node tools/parked-ground-check.mjs [--places=boring,fraser] [--reach=200] [--verbose] [--json=file]
import fs from 'node:fs';
import { launch, openPage } from './headless.mjs';

const option = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const LIMIT = .02, reach = +option('reach', 200), verbose = process.argv.includes('--verbose');
// a road to stand on and roughly where
const PLACES = {
  boring: ['Boring Road', -700, -2060], chauraha: ['Boring Road', -420, -1880], fraser: ['Fraser Road', -640, 150], exhibition: ['Exhibition Road', -640, 385],
  ashok: ['Ashok Rajpath', -150, 1700], kankarbagh: ['Kankarbagh', -2050, 2500], bailey: ['Bailey Road', -1300, -2600], station: ['Station Road', -1520, 120],
  // the roads whose widths were measured from aerial pictures
  bailey2: ['Bailey Road', -1240, -1900], bailey3: ['Bailey Road', -1660, -3400], kankarbagh2: ['Kankarbagh Main Road', -2200, 4900], golghar: ['Ashok Rajpath', 340, -890],
  junction: [null, null, null], checkpost: ['post', 190, -460], kurji: [null, 2300, -3440], haat: [null, 3010, -4960], gate93: [null, 2806, -4383],
};
const names = option('places', Object.keys(PLACES).join()).split(',');

/* global window, document, __game, __step */
function install() {
  const g = __game, W = g.world;
  Object.assign(window.__ground = {}, {
    async go(road, x, z) {
      if (road === 'post') { const c = W.cityPosts.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)); x = c.x; z = c.z; }
      else if (road) {
        let best = 1e9, at = null;
        for (const p of g.traffic.paths) {
          if (!p.name?.startsWith(road)) continue;
          for (let s = 4, L = p.length || p.len; s < L - 4; s += 3) { const v = p.sample(s, {}), d = Math.hypot(v.x - x, v.z - z); if (d < best) { best = d; at = v; } }
        }
        x = at.x; z = at.z;
      }
      if (x === null) { const v = W.__forecourt; x = v.x; z = v.z; }
      const walker = g.walker;
      Object.assign(walker, { x, z, vx: 0, vz: 0, speed: 0 }); walker.y = W.heightAt(x, z, 60); if (walker.av) walker.av.root.visible = false;
      g.camS.init = false; window.__cam = [x, walker.y + 2, z];
      const near = () => W.streetTiles.tiles.filter((t) => { const s = W.streetTiles.size; return Math.hypot(Math.max(t.x * s - x, x - (t.x + 1) * s, 0), Math.max(t.z * s - z, z - (t.z + 1) * s, 0)) < 230; });
      const houses = () => W.houses.tiles.filter((t) => Math.hypot(t.x - x, t.z - z) < 200);
      const station = () => Math.hypot(x - W.__forecourt.x, z - W.__forecourt.z) > 500 || !!g.scene.getObjectByName('Station and Mandir plaza');   // it is built when it is reached
      const until = performance.now() + 40000;
      let still = 0;
      for (let i = 0; performance.now() < until && still < 45; i++) {
        __step(1 / 60, [], i % 6 === 0, i % 6 === 0);
        still = station() && near().every((t) => t.published) && houses().every((t) => t.meshes) ? still + 1 : 0;
        if (i % 6 === 0) await new Promise((r) => setTimeout(r, 8));
      }
      return { x, z, ready: still > 0, tiles: near().filter((t) => !t.published).length, houses: houses().filter((t) => !t.meshes).length };
    },

    async measure(cx, cz, reach) {
      const { A } = await import('/src/core/assets.js'), all = [], skip = new Set(), variant = new Map(), inReach = (x, z) => Math.hypot(x - cx, z - cz) < reach;
      for (const [n, v] of Object.entries(A.veh)) for (const p of v.parts) { variant.set(p.geo, [n, p]); skip.add(p.geo); }
      for (const s of A.shadows?.values() || []) skip.add(s);
      const thela = new Set(); A.thela?.traverse((o) => { if (o.isMesh) thela.add(o.geometry); });
      const M = g.camera.matrixWorld.clone(), I = M.clone(), v = g.camera.position.clone();
      // ---- rows of instances: vehicles and stalls
      for (const row of W.__rows) {
        let kind = null; const parts = row.batches.filter(({ mesh }) => {
          if (variant.has(mesh.geometry)) { kind = variant.get(mesh.geometry)[0]; return variant.get(mesh.geometry)[1].wheel; }
          if (thela.has(mesh.geometry)) { kind ||= 'thela'; return !mesh.material.transparent; }
          if (/^Patna stall (?!bulbs)/.test(mesh.name)) { kind ||= mesh.name; return true; }
          return false;
        });
        for (const b of row.batches) if (kind) skip.add(b.mesh.geometry);
        if (!kind || !parts.length) continue;
        const wheels = variant.has(parts[0].mesh.geometry), low = [];
        const at = (b, i, p, k) => { M.fromArray(b.matrices, i * 16).premultiply(b.mesh.matrixWorld); return v.fromBufferAttribute(p, k).applyMatrix4(M); };
        const local = (b) => b.mesh.geometry.attributes.position;
        for (const b of parts) { b.mesh.updateWorldMatrix(true, false); const p = local(b), y = []; let min = 1e9; for (let k = 0; k < p.count; k++) { y.push(at(b, 0, p, k).y - row.locations[0].y); min = Math.min(min, y[k]); } low.push([min, y]); }
        const floor = Math.min(...low.map((l) => l[0]));
        // the corners that can touch the ground, thinned
        const feet = parts.map((b, j) => low[j][1].flatMap((y, k) => (y < (wheels ? low[j][0] + .04 : floor + .06) ? [k] : [])));
        row.locations.forEach((loc, i) => {
          if (!inReach(loc.x, loc.z) || loc.y < -1000) return;
          const cells = new Map();
          parts.forEach((b, j) => { const p = local(b), hub = b.mesh.geometry.attributes.wc; for (const k of feet[j]) {
            const q = at(b, i, p, k).clone(), key = wheels && hub ? [hub.getX(k), hub.getZ(k)].map((n) => n.toFixed(1)).join() : [Math.round(q.x * 3), Math.round(q.z * 3)].join(), old = cells.get(key);
            if (old) old.push(q); else cells.set(key, [q]);
          } });
          // a tyre or a leg touches with whichever of its lowest corners meets something first
          let f = [...cells.values()].map((l) => { const m = Math.min(...l.map((q) => q.y)); return [m, l.filter((q) => q.y < m + .008).filter((_, k, a) => k % Math.ceil(a.length / 8) === 0)]; });
          if (!wheels) { const m = Math.min(...f.map((q) => q[0])); f = f.filter((q) => q[0] < m + .015); }
          f = f.flatMap(([, l], n) => l.map((q) => [q.x, q.y, q.z, n]));
          M.fromArray(row.batches[0].matrices, i * 16).premultiply(row.batches[0].mesh.matrixWorld);
          const yaw = Math.atan2(M.elements[8], M.elements[10]), d = A.veh[kind], bike = wheels && d.W < 1.1;
          all.push({ kind, x: loc.x, z: loc.z, yaw, hw: d ? d.W / 2 : kind === 'thela' ? .62 : .55, hl: d ? d.L / 2 : 1, bike, feet: f });
        });
      }
      // ---- what is built into the house tiles
      const CLUTTER = { '0.85/0.95': 'bicycles', '1/0.5': 'vendor', '0.66/1': 'bins', '1.2/3': 'transformer', '0.85/1.7': 'shrine', '2/2': 'metro fence', '0.55/0.65': 'bricks' };
      for (const t of W.houses.tiles) if (t.meshes) for (const [x, z, hw, hl, yaw, y, h] of t.solids || []) {
        const kind = CLUTTER[hl + '/' + h]; if (!kind || !inReach(x, z)) continue;
        const u = kind === 'bicycles' ? .53 : kind === 'metro fence' ? 1 : hl * 1.06, w = kind === 'bicycles' ? hw - .28 : kind === 'metro fence' ? .1 : hw * 1.1;   // beside a plinth or a ground sheet, not on it
        all.push({ kind, x, z, yaw, hw, hl, baked: true, feet: [[u, w], [u, -w], [-u, w], [-u, -w]].map(([a, b], n) => [x + Math.sin(yaw) * a + Math.cos(yaw) * b, y, z + Math.cos(yaw) * a - Math.sin(yaw) * b, n]) });
      }
      // ---- police barriers and cones
      for (const mesh of [g.life?.barF, g.life?.barP, g.life?.cones]) if (mesh) skip.add(mesh.geometry);
      for (const it of g.life?.items || []) if (!it.live && inReach(it.x, it.z)) {
        const r = it.kind === 'bar' ? .95 : 0;
        all.push({ kind: it.kind === 'bar' ? 'barrier' : 'cone', x: it.x, z: it.z, yaw: it.yaw + Math.PI / 2, hw: .2, hl: r || .2, feet: (r ? [r, -r] : [0]).map((a, n) => [it.x + Math.cos(it.yaw) * a, it.y, it.z - Math.sin(it.yaw) * a, n]) });
      }
      // ---- the haat's stalls
      g.scene.traverse((o) => { if (o.isMesh && o.name.startsWith('Digha Haat')) skip.add(o.geometry); if (o.isInstancedMesh && o.name === 'Digha Haat') { o.updateWorldMatrix(true, false); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld); const e = M.elements; if (inReach(e[12], e[14]) && !all.some((q) => q.kind === 'haat stall' && Math.hypot(q.x - e[12], q.z - e[14]) < .5)) all.push({ kind: 'haat stall', x: e[12], z: e[14], yaw: Math.atan2(e[8], e[10]), hw: 1.4, hl: .8, feet: [[1, .5], [1, -.5], [-1, .5], [-1, -.5]].map(([a, b], n) => [e[12] + e[0] * a + e[8] * b, e[13], e[14] + e[2] * a + e[10] * b, n]) }); } } });

      // ---- every triangle drawn under or beside them
      const grid = new Map(), cell = 3, put = (x, z, o) => { const k = Math.floor(x / cell) * 1e5 + Math.floor(z / cell); let a = grid.get(k); if (!a) grid.set(k, a = []); if (!a.includes(o)) a.push(o); };
      for (const o of all) {
        o.y = o.feet.reduce((s, f) => s + f[1], 0) / o.feet.length; o.tops = o.feet.map(() => [-1e9, '']); o.hits = {}; o.sin = Math.sin(o.yaw); o.cos = Math.cos(o.yaw);
        const r = o.hl + o.hw; for (let x = o.x - r; x <= o.x + r + cell; x += cell) for (let z = o.z - r; z <= o.z + r + cell; z += cell) put(Math.min(x, o.x + r), Math.min(z, o.z + r), o);
      }
      const paving = new Map(Object.entries(W.streetTiles.materials).map(([k, m]) => [m, 'street tile ' + k]));
      const label = (m) => paving.get(m.material) || (m.name || m.parent?.name || '?') + '/' + (m.material.name || m.material.type);
      const triangle = (ax, ay, az, bx, by, bz, cx2, cy, cz2, name) => {
        const x0 = Math.min(ax, bx, cx2), x1 = Math.max(ax, bx, cx2), z0 = Math.min(az, bz, cz2), z1 = Math.max(az, bz, cz2);
        if (x1 < cx - reach || x0 > cx + reach || z1 < cz - reach || z0 > cz + reach) return;
        const nx = (by - ay) * (cz2 - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx2 - ax) - (bx - ax) * (cz2 - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx2 - ax), l = Math.hypot(nx, ny, nz);
        if (!l) return;
        const steep = Math.abs(ny) < .35 * l, y0 = Math.min(ay, by, cy), y1 = Math.max(ay, by, cy);
        if (!steep && ny <= 0) return;
        const xs = Math.max(x0, cx - reach - 3), xe = Math.min(x1, cx + reach + 3), zs = Math.max(z0, cz - reach - 3), ze = Math.min(z1, cz + reach + 3);
        for (let i = Math.floor(xs / cell); i <= Math.floor(xe / cell); i++) for (let j = Math.floor(zs / cell); j <= Math.floor(ze / cell); j++) for (const o of grid.get(i * 1e5 + j) || []) {
          if (steep) {   // a wall, post or kerb face that passes through the lower part of the object
            if (y1 < o.y + .3 || y0 > o.y + 1 || o.hits[name] || o.baked && name.startsWith('houses')) continue;   // a baked one would meet itself
            const side = [[ax, az, ay], [bx, bz, by], [cx2, cz2, cy]].map(([x, z, y]) => { const dx = x - o.x, dz = z - o.z; return [dx * o.cos - dz * o.sin, dx * o.sin + dz * o.cos, y]; });
            const hw = o.hw - .07, hl = o.hl - .07;
            for (let e = 0; e < 3; e++) {   // clip each edge against the box
              const [p, q] = [side[e], side[(e + 1) % 3]], d = [q[0] - p[0], q[1] - p[1]]; let t0 = 0, t1 = 1;
              for (const [a, h] of [[0, hw], [1, hl]]) { if (Math.abs(d[a]) < 1e-6) { if (Math.abs(p[a]) > h) t1 = -1; continue; } const m = (-h - p[a]) / d[a], n = (h - p[a]) / d[a]; t0 = Math.max(t0, Math.min(m, n)); t1 = Math.min(t1, Math.max(m, n)); }
              const mid = (t0 + t1) / 2; if (t0 <= t1 && p[2] + (q[2] - p[2]) * mid > o.y + .3) { o.hits[name] = [p[0] + d[0] * mid, p[1] + d[1] * mid].map((n) => +n.toFixed(2)); break; }
            }
            continue;
          }
          o.feet.forEach(([x, y, z], f) => {
            if (x < x0 || x > x1 || z < z0 || z > z1 || y1 < o.tops[f][0] || y0 > y + .6) return;
            const u = ((z - az) * (cx2 - ax) - (x - ax) * (cz2 - az)) / ny, w = ((x - ax) * (bz - az) - (z - az) * (bx - ax)) / ny;
            if (u < -1e-4 || w < -1e-4 || u + w > 1.0001) return;
            const h = ay + u * (by - ay) + w * (cy - ay);
            if (h < y + .6 && h > o.tops[f][0] && (name !== TRACK || W.maidanTrail(x, z))) o.tops[f] = [h, name];   // the tracks are one sheet, cut out by their picture
          });
        }
      };
      const TRACK = 'Gandhi Maidan parade tracks/MeshStandardMaterial', SOFT = /^(crowd cards|District tree impostors|luggage)/, p = [0, 1, 2].map(() => v.clone()), world = { x: cx, z: cz };
      const mesh = (m, matrix, name) => {
        const geo = m.geometry, pos = geo.attributes.position, idx = geo.index; if (!pos || pos.isInterleavedBufferAttribute) return;
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        v.copy(geo.boundingSphere.center).applyMatrix4(matrix);
        const far = Math.hypot(v.x - world.x, v.z - world.z) - geo.boundingSphere.radius * matrix.getMaxScaleOnAxis(); if (far > reach) return;
        const range = geo.drawRange, end = Math.min(idx ? idx.count : pos.count, range.start + range.count);
        for (let k = range.start; k + 2 < end; k += 3) {
          for (let c = 0; c < 3; c++) p[c].fromBufferAttribute(pos, idx ? idx.getX(k + c) : k + c).applyMatrix4(matrix);
          triangle(p[0].x, p[0].y, p[0].z, p[1].x, p[1].y, p[1].z, p[2].x, p[2].y, p[2].z, name);
        }
      };
      const visit = (o) => {
        if (!o.visible && !(o.isMesh && !o.isInstancedMesh && W.streetTiles.tiles.some((t) => t.published && t.mesh === o.parent))) return;
        if (o.isLOD || o.isGroup || o.isObject3D) for (const c of o.children) visit(c);
        if (!o.isMesh || o.isSkinnedMesh || skip.has(o.geometry) || !o.material || Array.isArray(o.material) || o.material.transparent && !o.material.depthWrite || !o.material.visible) return;
        if (o === g.walker?.av?.root || g.traffic.vehicles.includes(o.userData.vehicle)) return;
        const name = label(o); if (SOFT.test(name)) return;
        if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, I); I.premultiply(o.matrixWorld); if (Math.hypot(I.elements[12] - cx, I.elements[14] - cz) < reach + 60) mesh(o, I.clone(), name); }
        else mesh(o, o.matrixWorld, name);
      };
      visit(g.scene);

      // ---- and each other
      const box = (o, k) => [[o.hw - .05, o.hl - .05], [o.hw - .05, .05 - o.hl], [.05 - o.hw, o.hl - .05], [.05 - o.hw, .05 - o.hl]].map(([a, b]) => [o.x + o.cos * a + o.sin * b, o.z - o.sin * a + o.cos * b])[k];
      const apart = (a, b) => [[a.cos, -a.sin], [a.sin, a.cos], [b.cos, -b.sin], [b.sin, b.cos]].some(([x, z]) => { const s = (o) => [0, 1, 2, 3].map((k) => { const q = box(o, k); return q[0] * x + q[1] * z; }), i = s(a), j = s(b); return Math.max(...i) < Math.min(...j) || Math.max(...j) < Math.min(...i); });
      const touching = [];
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const a = all[i], b = all[j]; if (Math.hypot(a.x - b.x, a.z - b.z) < 5 && Math.abs(a.y - b.y) < 1.5 && !apart(a, b)) touching.push([a.kind, b.kind, +a.x.toFixed(2), +a.z.toFixed(2), +b.x.toFixed(2), +b.z.toFixed(2)]); }
      return { touching, all: all.map((o) => ({ kind: o.kind, bike: o.bike, x: +o.x.toFixed(2), z: +o.z.toFixed(2), y: +o.y.toFixed(3), yaw: +o.yaw.toFixed(2), hits: o.hits, lift: W.streetTiles.liftAt(o.x, o.z),
        feet: Object.values(o.feet.reduce((by, f, k) => { const d = o.tops[k][0] < -1e8 ? 9 : f[1] - o.tops[k][0]; if (!by[f[3]] || d < by[f[3]][3]) by[f[3]] = [f[0], f[1], f[2], d, o.tops[k][1]]; return by; }, {})).map((f) => f[3] === 9 ? [...f.slice(0, 3), null, ''] : f.map((n) => n.toFixed ? +n.toFixed(3) : n)) })) };
    },
  });
}

const started = Date.now(), report = {};
const { browser, context } = await launch({ width: 640, height: 360 });
let bad = 0, met = 0, late = 0;
try {
  const { page, errors } = await openPage(context, '?capture&debug&intro=0&mode=custom&weather=clear&simSeed=77&q=balanced&hour=11&loc=marine-drive&start=foot', { transform(file, code) {
    if (file !== 'src/realmap/promenade.js') return code;
    if (!code.includes('rows.push(row);')) throw Error('promenade.js no longer keeps its rows this way: update this check');
    return code.replace('rows.push(row);', 'rows.push(row); W.__rows = rows;');
  } });
  await page.waitForFunction(() => window.__step && window.__game, null, { timeout: 80000 });
  await page.evaluate(() => { window.__camHold = (camera) => { const c = window.__cam; if (c) { camera.position.set(...c); camera.updateMatrixWorld(); } }; });
  await page.evaluate(async () => { const { cityTransform } = await import('/src/locations/patna-junction/geo.js'), o = cityTransform.origin; __game.world.__forecourt = { x: o.x + 20, z: o.z - 20 }; });
  await page.evaluate(install);
  console.log('ready after', ((Date.now() - started) / 1000).toFixed(1), 's');
  for (const name of names) {
    const at = await page.evaluate(([r, x, z]) => window.__ground.go(r, x, z), PLACES[name]);
    const { all, touching } = await page.evaluate(([x, z, r]) => window.__ground.measure(x, z, r), [at.x, at.z, reach]);
    report[name] = { at, all, touching }; if (!at.ready) late++;
    const kinds = {}, worst = [];
    for (const o of all) {
      const off = o.feet.map((f) => f[3]).filter((d) => d !== null), k = kinds[o.bike ? 'motorcycle' : o.kind] ||= { n: 0, sunk: 0, above: 0, worst: 0 };
      k.n++;
      const lo = Math.min(...off), hi = Math.max(...off);
      if (lo < -LIMIT) k.sunk++; else if (hi > LIMIT) k.above++; else continue;
      bad++; for (const d of [lo, hi]) if (Math.abs(d) > Math.abs(k.worst)) k.worst = d; worst.push([Math.max(-lo, hi), o]);
    }
    console.log(`${name} (${at.x.toFixed(0)}, ${at.z.toFixed(0)})${at.ready ? '' : ` NOT READY ${at.tiles} ${at.houses}`}: ${all.length} objects;`, Object.entries(kinds).map(([k, v]) => `${k} ${v.n}${v.sunk || v.above ? ` [${v.sunk} sunk, ${v.above} above, worst ${(v.worst * 100).toFixed(0)} cm]` : ''}`).join(', '));
    const cut = all.filter((o) => Object.keys(o.hits).length); met += cut.length + touching.length;
    console.log(`   cut by something: ${cut.length}; into each other: ${touching.length}`);
    if (verbose) {
      for (const [, o] of worst.sort((a, b) => b[0] - a[0]).slice(0, 14)) console.log('   ', o.kind, o.x, o.z, 'lift', o.lift, [...new Set(o.feet.map((f) => `${f[3] === null ? '-' : (f[3] * 100).toFixed(0)} ${f[4]}`))].slice(0, 4).join(' | '));
      for (const o of cut.slice(0, 12)) console.log('    cut', o.kind, o.x, o.z, JSON.stringify(o.hits));
      for (const t of touching.slice(0, 8)) console.log('    touch', t.join(' '));
    }
  }
  if (errors.length) console.log('page errors', errors.slice(0, 3));
} finally { await browser.close(); }
if (option('json')) fs.writeFileSync(option('json'), JSON.stringify(report));
console.log(bad ? `${bad} stand more than ${LIMIT * 100} cm off the ground;` : 'all stand on the ground;', met ? `${met} run into something;` : 'nothing runs into anything;', late ? `${late} places had not finished loading: run again;` : '', ((Date.now() - started) / 1000).toFixed(0) + ' s');
process.exitCode = bad || met || late ? 1 : 0;
