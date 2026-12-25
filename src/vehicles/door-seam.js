import * as THREE from 'three';

// The front doors of these bodies were cut out of one welded shell, whole triangles at a time wherever the cut runs
// along the inside of the door (tools/blender/rig_front_doors.py). An open door then showed torn strips of headliner
// and pillar trim, half on the leaf and half in the opening. This draws that inner line straight: every triangle
// across it is split, and each piece goes to the side it belongs to. Closed, the car looks as before.
// Outline in the model's own metres: hinge line, latch line at the sill and at the roof, sill, belt at the hinge,
// top front corner of the frame, frame top (the DOORS table of that script, z forward).
const OUTLINES = {
  Swift: [0.8, -0.235, -0.3, 0.31, 1.02, 0.33, 1.46],
  Scorpio: [0.9, -0.125, -0.125, 0.44, 1.22, 0.46, 1.64],
  Alto: [0.71, -0.28, -0.34, 0.31, 1.0, 0.15, 1.38],
  Creta: [0.82, -0.24, -0.31, 0.45, 1.15, 0.15, 1.56],
  Baleno: [0.76, -0.28, -0.31, 0.32, 1.0, 0.33, 1.41],
  Brezza: [0.77, -0.23, -0.3, 0.39, 1.11, 0.2, 1.51],
  Ertiga: [1.02, 0.02, 0, 0.32, 1.06, 0.53, 1.52],
  Innova: [0.99, -0.08, -0.13, 0.31, 1.2, 0.49, 1.61],
};
// How far in from the skin the leaf reaches: past the door card, but at the hinge only up to the end of the dashboard.
const CARD = 0.23, DASH = 0.12, BIN = 0.04;
// Above the belt a finish that lies this deep on average is headliner or pillar trim: it stays with the roof.
const TRIM = 0.06;
const done = new WeakSet();
const GLASS = /glass|window|41SG|windscreen|windshield|seat/i;   // whole panes were moved whole; a seat stays where it is

function frameOf(mesh, model) {
  const m = new THREE.Matrix4();
  for (let o = mesh; o && o !== model; o = o.parent) { o.updateMatrix(); m.premultiply(o.matrix); }
  return m;
}

// The same geometry object goes on, so every copy of the model made before or after has the clean cut.
function rebuild(geometry, keep, added) {
  const old = geometry.attributes, count = old.position.count, extra = added.reduce((n, a) => n + a.position.length / 3, 0);
  geometry.dispose();
  for (const [key, attr] of Object.entries(old)) {
    const k = attr.itemSize, Type = attr.array.constructor, plain = !attr.isInterleavedBufferAttribute && attr.array.length === count * k;
    const next = new THREE.BufferAttribute(new Type((count + extra) * k), k, attr.normalized);
    if (plain) next.array.set(attr.array);
    else for (let i = 0; i < count; i++) for (let j = 0; j < k; j++) next.setComponent(i, j, attr.getComponent(i, j));
    let at = count;
    for (const a of added) {
      const n = a.position.length / 3, from = a[key];
      if (from) for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) next.setComponent(at + i, j, from[i * k + j] ?? 0);
      at += n;
    }
    geometry.setAttribute(key, next);
  }
  const index = new (count + extra > 65535 ? Uint32Array : Uint16Array)(keep.length + extra);
  index.set(keep);
  for (let i = 0; i < extra; i++) index[keep.length + i] = count + i;
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
}

export function smoothDoorSeam(model, variant) {
  const outline = OUTLINES[variant];
  if (!outline || done.has(model)) return;
  done.add(model);
  const [hinge, latch, latchTop, sill, belt, corner, roof] = outline;
  const pivots = [-1, 1].map((side) => model.getObjectByName('front_door_' + (side < 0 ? 'driver' : 'passenger')));
  if (pivots.some((p) => !p || Math.abs(p.position.z - hinge) > 0.03)) return;
  const inside = (y, z) => {
    const up = (y - sill) / (roof - sill);
    return up > 0.003 && y < roof - 0.004 && z < hinge - 0.004 && z > latch + (latchTop - latch) * up + 0.004 &&
      (y < belt || z < hinge + (corner - hinge) * (y - belt) / (roof - belt) - 0.004);
  };
  const meshes = [];
  model.traverse((o) => {
    if (!o.isMesh || !o.geometry.index || o.material.transparent || GLASS.test(o.material.name)) return;
    let part = o, side = 0;
    for (; part && part !== model; part = part.parent) { if (/^(wheel\d|head_|tail_)/.test(part.name)) return; const i = pivots.indexOf(part); if (i >= 0) side = i ? 1 : -1; }
    if (/door_card|lining|seat(back)?_(driver|passenger)/i.test(o.name)) return;
    const m = frameOf(o, model), p = o.geometry.attributes.position, v = new THREE.Vector3();
    let xyz = p.array;   // the body and its leaves share one frame: nothing to transform
    if (p.isInterleavedBufferAttribute || p.normalized || m.elements.some((n, i) => Math.abs(n - (i % 5 ? 0 : 1)) > 1e-5)) {
      xyz = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(xyz, i * 3);
    }
    meshes.push({ mesh: o, side, m, xyz, keep: null, added: [] });
  });
  // most of a body lies nowhere near the front doors
  const afar = (part, n) => { const z = part.xyz[n * 3 + 2], y = part.xyz[n * 3 + 1]; return z > hinge + 0.4 || z < Math.min(latch, latchTop) - 0.4 || y < sill - 0.4; };
  // the skin of the leaf at each height, measured on its rear half: at the front the mirror stands out
  const bins = Math.ceil((roof - sill) / BIN) + 1, skins = {};
  for (const side of [-1, 1]) {
    const raw = new Float32Array(bins);
    for (const { side: s, xyz } of meshes) if (s === side) for (let i = 0; i < xyz.length; i += 3) {
      const b = Math.round((xyz[i + 1] - sill) / BIN);
      if (b >= 0 && b < bins && xyz[i + 2] < (hinge + latch) / 2 - 0.1) raw[b] = Math.max(raw[b], side * xyz[i]);
    }
    for (let b = 1; b < bins; b++) raw[b] ||= raw[b - 1];
    skins[side] = raw.map((x, b) => (raw[Math.max(0, b - 1)] + 2 * x + raw[Math.min(bins - 1, b + 1)]) / 4);
  }
  const depth = (x, y, side) => {
    const f = Math.min(bins - 1.001, Math.max(0, (y - sill) / BIN)), b = Math.floor(f);
    return skins[side][b] * (1 - f + b) + skins[side][b + 1] * (f - b) - side * x;
  };
  const reach = (z) => DASH + (CARD - DASH) * Math.min(1, Math.max(0, (hinge - z) / 0.45));
  const rail = belt + 0.03, deep = new Map();
  for (const part of meshes) {
    const { mesh, xyz } = part, index = mesh.geometry.index.array, sum = deep.get(mesh.material) || deep.set(mesh.material, [0, 0]).get(mesh.material);
    for (let i = 0; i < index.length; i += 3) {
      if (afar(part, index[i])) continue;
      const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3, y = (xyz[a + 1] + xyz[b + 1] + xyz[c + 1]) / 3, z = (xyz[a + 2] + xyz[b + 2] + xyz[c + 2]) / 3;
      if (y < rail || !inside(y, z)) continue;
      const x = (xyz[a] + xyz[b] + xyz[c]) / 3, d = depth(x, y, Math.sign(x) || 1);
      if (d > CARD) continue;
      const ux = xyz[b] - xyz[a], uy = xyz[b + 1] - xyz[a + 1], uz = xyz[b + 2] - xyz[a + 2], vx = xyz[c] - xyz[a], vy = xyz[c + 1] - xyz[a + 1], vz = xyz[c + 2] - xyz[a + 2];
      const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      sum[0] += area * Math.max(0, d); sum[1] += area;
    }
  }
  const isTrim = (material) => { const [d, area] = deep.get(material); return area > 0 && d / area > TRIM; };
  // the partner on the other side of the cut: the mesh there with the same material
  const partner = (from, side) => meshes.find((m) => m.side === (from.side ? 0 : side) && m.mesh.material === from.mesh.material);
  const lerp = (p, q, f) => p.map((n, i) => n + (q[i] - n) * f);
  // a convex piece as corner weights over its triangle: the parts where the value is positive and negative
  const split = (poly, value) => {
    const yes = [], no = [], d = poly.map(value);
    for (let k = 0; k < poly.length; k++) {
      const n = (k + 1) % poly.length;
      (d[k] >= 0 ? yes : no).push(poly[k]);
      if (d[k] >= 0 !== d[n] >= 0) { const cut = lerp(poly[k], poly[n], d[k] / (d[k] - d[n])); yes.push(cut); no.push(cut); }
    }
    return [yes, no];
  };
  const fan = (list, t, poly) => { for (let k = 2; k < poly.length; k++) list.push([t, poly[0], poly[k - 1], poly[k]]); };
  for (const part of meshes) {
    const { mesh, xyz } = part, index = mesh.geometry.index.array, attrs = Object.entries(mesh.geometry.attributes), trim = isTrim(mesh.material), others = { [-1]: partner(part, -1), 1: partner(part, 1) };
    const keep = new index.constructor(index.length), moved = { 0: [], [-1]: [], 1: [] };
    let kept = 0;
    const whole = (i) => { keep[kept++] = index[i]; keep[kept++] = index[i + 1]; keep[kept++] = index[i + 2]; };
    for (let i = 0; i < index.length; i += 3) {
      if (!part.side && afar(part, index[i])) { whole(i); continue; }
      const t = [index[i], index[i + 1], index[i + 2]], at = (axis, w) => xyz[t[0] * 3 + axis] * w[0] + xyz[t[1] * 3 + axis] * w[1] + xyz[t[2] * 3 + axis] * w[2];
      const middle = [1 / 3, 1 / 3, 1 / 3], side = Math.sign(at(0, middle));
      const to = side && (part.side ? part.side === side : inside(at(1, middle), at(2, middle))) && others[side];
      if (!to) { whole(i); continue; }
      let leaf = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      const shell = [];
      if (trim) { const [high, low] = split(leaf, (w) => at(1, w) - rail); shell.push(high); leaf = low; }
      const [near, far] = split(leaf, (w) => reach(at(2, w)) - depth(at(0, w), at(1, w), side));
      shell.push(far);
      const stay = part.side ? [near] : shell, go = part.side ? shell : [near];
      if (!go.some((p) => p.length > 2)) { whole(i); continue; }
      for (const p of go) fan(moved[side], t, p);
      for (const p of stay) fan(moved[0], t, p);
    }
    if (kept === index.length) continue;
    part.keep = keep.subarray(0, kept);
    for (const [key, list] of Object.entries(moved)) {
      if (!list.length) continue;
      const to = +key ? partner(part, +key) : part, shift = to === part ? null : to.m.clone().invert().multiply(part.m);
      const data = {}, v = new THREE.Vector3();
      for (const [name, attr] of attrs) {
        const k = attr.itemSize, a = data[name] = new Float32Array(list.length * 3 * k);
        list.forEach(([t, ...corners], n) => corners.forEach((w, c) => {
          for (let j = 0; j < k; j++) a[(n * 3 + c) * k + j] = attr.getComponent(t[0], j) * w[0] + attr.getComponent(t[1], j) * w[1] + attr.getComponent(t[2], j) * w[2];
          if (shift && name === 'position') v.fromArray(a, (n * 3 + c) * 3).applyMatrix4(shift).toArray(a, (n * 3 + c) * 3);
        }));
      }
      to.added.push(data);
    }
  }
  for (const { mesh, keep, added } of meshes) if (keep || added.length) rebuild(mesh.geometry, keep || mesh.geometry.index.array, added);
}
