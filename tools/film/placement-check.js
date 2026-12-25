// Is everything in the picture where it may be? The studio loads this file beside the shots; it films nothing:
//   echo "return F.placement()" | curl -s --data-binary @- http://127.0.0.1:8907/          every shot with a car in it
//   echo "return F.placement(['boring', 'c_low'])" | curl -s --data-binary @- http://127.0.0.1:8907/
// Every shot is set and its action is run at 30 Hz. Every quarter of a second each picture car is measured:
//   kerb    the farthest any wheel's contact point stands outside the carriageway, in cm (where a street is within 3 m)
//   wrong   seconds driven against the nearest lane
//   ground  the largest gap between a tyre and the surface below it, in cm: g by the game's own surface query,
//           d by a ray onto the meshes that are drawn (once a shot, where the street is loaded)
//   hit     bodies that overlap: another picture car, traffic or a parked vehicle
//   people  people standing inside the body
// A car that is meant to leave the ground or the road says so: `air` / `tumble` on the car, `offRoad` on the shot.
window.F.placement = async (only, { drawn = true } = {}) => {
  const F = window.F, G = window.__game, THREE = F.THREE;
  const W = G.world, SKIP = /^(boat|sunrise|golghar|station|train|food|maidan|kurji|ghat|title|t_\w+|glide)$/;
  const names = only || Object.keys(F.S).filter((n) => !SKIP.test(n)), report = [], v3 = new THREE.Vector3();
  const round = (v, k = 10) => Math.round(v * k) / k;
  const onRoad = (x, z, y) => W.streetCls(x, z, 0) >= 0 || (Math.abs(W.terrainAt(x, z) - y) > .8 && !!W.trafficSurfaceAt(x, z, y, 0));
  const overKerb = (x, z, y) => { if (onRoad(x, z, y) || W.streetCls(x, z, 3) < 0) return 0; for (let r = .05; r < 3; r += .05) if (W.streetCls(x, z, r) >= 0) return r * 100; return 300; };
  const corners = (c, L = c.dims.L, w = c.dims.W) => { const s = Math.sin(c.yaw), k = Math.cos(c.yaw); return [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [c.x + s * a * L / 2 + k * b * w / 2, c.z + k * a * L / 2 - s * b * w / 2]); };
  const apart = (a, b) => { for (const c of [a, b]) for (const [x, z] of [[Math.sin(c.yaw), Math.cos(c.yaw)], [Math.cos(c.yaw), -Math.sin(c.yaw)]]) { const p = corners(a).map((q) => q[0] * x + q[1] * z), q = corners(b).map((r) => r[0] * x + r[1] * z); if (Math.min(...p) > Math.max(...q) - .02 || Math.min(...q) > Math.max(...p) - .02) return true; } return false; };
  const inside = (c, x, z, m = 0) => { const dx = x - c.x, dz = z - c.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return Math.abs(dx * s + dz * k) < c.dims.L / 2 - m && Math.abs(dx * k - dz * s) < c.dims.W / 2 - m; };
  const against = (c) => { let same = 1e9, other = 1e9; for (const l of G.traffic.paths) { if (l.x[0] === undefined) continue; const step = 8; for (let j = 0; j < l.n; j += step) { let d = Math.hypot(l.x[j] - c.x, l.z[j] - c.z); if (d > 14 || Math.abs((l.y?.[j] ?? c.y) - c.y) > 2.5) continue; for (let k = Math.max(0, j - step); k < Math.min(l.n, j + step); k++) { d = Math.hypot(l.x[k] - c.x, l.z[k] - c.z); const q = Math.cos(l.yaw[k] - c.yaw); if (q > .5) same = Math.min(same, d); else if (q < -.5) other = Math.min(other, d); } } } return other < 3.6 && same > 3.4; };
  const ray = new THREE.Raycaster(); ray.far = 1.2; const DOWN = new THREE.Vector3(0, -1, 0);
  const drawnGround = () => { const cars = new Set(F.cars.map((c) => c.v.group)), list = []; const walk = (o) => { if (!o.visible || cars.has(o) || o.userData.vehicle) return; if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && o.geometry?.attributes?.position && !o.material?.transparent) list.push(o); for (const k of o.children) walk(k); }; walk(G.scene); return list; };
  await F.cast();
  for (const name of names) {
    const s = F.S[name], from = performance.now(); if (!s) { report.push({ shot: name, error: 'no such shot' }); continue; }
    try { await s.set(); } catch (e) { report.push({ shot: name, error: String(e.message) }); continue; }
    F.t = 0; const cars = F.cars.slice(), sum = cars.map(() => ({ kerb: 0, wrong: 0, g: 0, d: 0, n: 0 })), hits = new Set(), crowd = new Map();
    const label = (c, i) => i + ' ' + (c.unit ? 'Police' : c.variant);
    for (let i = 0; i < 24; i++) { window.__step(1 / 30, [], false, false); F.act?.(0, 0); for (const c of F.cars) c.show(0); F.guard(); if (i % 8 === 0) await new Promise((r) => setTimeout(r, 15)); }
    // The streets stream in with the picture. For the rays a few small frames are drawn first; { drawn: false } leaves both out.
    const ready = () => !cars.length || !W.streetTiles || W.streetTiles.readyAt(cars[0].x, cars[0].z);
    for (let i = 0; drawn && i < 12 && !ready(); i++) await F.settle(.5);
    F.t = 0; F.act?.(0, 0); for (const c of F.cars) c.show(0); F.guard(); const rays = drawn && ready();
    const frames = Math.round(s.t * 30), every = 8, middle = Math.round(frames / 2 / every) * every;
    for (let f = 0; f <= frames; f++) {
      if (f) F.tick(1 / 30, false);
      if (f % every) continue;
      let ground = null; if (rays && f === middle && cars.length) { G.scene.updateMatrixWorld(true); ground = drawnGround(); }
      cars.forEach((c, i) => {
        const o = sum[i], up = c.tumble || c.air; if (c.gone) return;
        if (!up) {
          c.v.group.updateMatrixWorld(true);
          const wheels = c.v.wheels.map((w) => { w.pivot.getWorldPosition(v3); return [v3.x, v3.y - w.r, v3.z]; });
          for (const [x, y, z] of wheels) {
            if (!s.offRoad) o.kerb = Math.max(o.kerb, overKerb(x, z, c.y));
            const h = (c.floor || W.driveSurfaceAt)(x, z, c.y); if (Math.abs(h - c.y) < 1.5) { const gap = (y - h) * 100; if (Math.abs(gap) > Math.abs(o.g)) o.g = gap; }
            if (ground) { ray.set(v3.set(x, y + .35, z), DOWN); const hit = ray.intersectObjects(ground, false)[0]; if (hit) { o.n++; const gap = (y - hit.point.y) * 100; if (Math.abs(gap) > Math.abs(o.d)) { o.d = gap; o.on = hit.object.name || hit.object.parent?.name; } } }
          }
          if (!s.offRoad && Math.abs(c.speed) > .3 && against(c)) o.wrong += every / 30;
        }
        for (let j = i + 1; j < cars.length; j++) if (Math.abs(cars[j].y - c.y) < 1.4 && Math.hypot(cars[j].x - c.x, cars[j].z - c.z) < 12 && !apart(c, cars[j])) hits.add(label(c, i) + ' + ' + label(cars[j], j) + ' at ' + round(F.t));
        for (const v of [...G.traffic.near(c.x, c.z, 14, []), ...(W.parked || [])]) if (v.dims && !v.hidden && Math.abs(v.y - c.y) < 1.4 && Math.hypot(v.x - c.x, v.z - c.z) < 12 && !apart(c, v)) hits.add(label(c, i) + ' + ' + (v.parked ? 'parked ' : 'traffic ') + (v.variant || v.type) + ' at ' + round(F.t));
        for (const p of G.crowd.people) if (Math.abs(p.y - c.y) < 1.4 && inside(c, p.x, p.z, .05)) crowd.set(label(c, i), (crowd.get(label(c, i)) || 0) + 1);
      });
    }
    const bad = sum.map((o, i) => { const w = []; if (o.kerb > 0) w.push('kerb ' + round(o.kerb) + ' cm'); if (o.wrong) w.push('wrong way ' + round(o.wrong) + ' s'); if (Math.abs(o.g) > 3) w.push('ground g ' + round(o.g) + ' cm'); if (Math.abs(o.d) > 3) w.push('ground d ' + round(o.d) + ' cm on ' + o.on); return w.length ? label(cars[i], i) + ': ' + w.join(', ') : null; }).filter(Boolean);
    const most = (k) => round(sum.reduce((m, o) => Math.max(m, Math.abs(o[k])), 0));
    report.push({ shot: name, cars: cars.length, bad, hit: [...hits].slice(0, 6), people: [...crowd].map(([k, n]) => k + ' x' + n), worst: { g: most('g'), d: most('d'), rays: sum.reduce((m, o) => m + o.n, 0) }, ms: Math.round(performance.now() - from) });
  }
  return report;
};
