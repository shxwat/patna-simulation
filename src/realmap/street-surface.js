import * as THREE from '../../lib/three.module.min.js';

// The baked street surface (tools/osm/streetmesh.mjs): every way buffered to its width and unioned, so
// junctions are merged shapes instead of overlapping ribbons. Layers are disjoint and lie in one plane
// just above the ground; triangles that span a fold in the terrain are split until they follow it.
const STREET_LAYERS = [0x26282e, 0x2f3238, 0x393c43, 0x6e675c, 0xdedbd0, 0x8e8b84, 0xd4aa3c];   // asphalt grades, dusty edge, paint, footpath, yellow edge paint
const PAINT_LAYER = 4, FOOTPATH_LAYER = 5, EDGE_PAINT_LAYER = 6, KERB = 0.1;   // footpaths stand a kerb's height above the carriageway
const STONE = .16;   // how far the kerb stone reaches in over the footpath (m)
const FOLD = .02;   // how far the ground may leave a drawn triangle (m), well under its lift
// Footpath corners that lie on the carriageway of a bridge deck where it leaves the ground: x, z, direction, half width,
// length. They are drawn flat there, or their kerb stands up through the asphalt. The southern Kurji nala bridge.
const BURIED = [[2381.7, -3461.9, .4526, -.8917, 4.75, 12]];
const buried = (x, z) => BURIED.some(([bx, bz, tx, tz, half, len]) => { const dx = x - bx, dz = z - bz, s = dx * tx + dz * tz; return s > -.5 && s < len && Math.abs(dx * tz - dz * tx) < half; });
// soft(x, z): the ground there is sand, scrub or farmland, where a mapped way is an earth track, not asphalt
export function buildStreetSurface(buffer, T, groundAt, soft = () => false, lift = 0.05) {
  const view = new DataView(buffer);
  if (String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3)) !== 'STM1') throw new Error('Unreadable street mesh');
  const size = view.getUint16(4, true), count = view.getUint32(8, true), colors = STREET_LAYERS.map(hex => new THREE.Color(hex));
  const track = new THREE.Color(0xa08f70), shade = (i, x, z) => (i > 0 && i < 4 && soft(x, z) ? track : colors[i]);
  const kerbFace = new THREE.Color(0x77736b);
  let o = 12, triangles = 0, kerbs = 0;
  // A crease of the ground can cross an edge away from its middle: look at the quarter points too.
  const folded = (ax, ay, az, bx, by, bz) => Math.abs(groundAt(ax + (bx - ax) * .25, az + (bz - az) * .25) - ay - (by - ay) * .25) > FOLD ||
    Math.abs(groundAt(ax + (bx - ax) * .75, az + (bz - az) * .75) - ay - (by - ay) * .75) > FOLD;
  const walk = new Map();   // tile key -> the source triangles, for liftAt (what a foot stands on)
  const drawn = streetLiftAt(walk, size, lift);
  for (let t = 0; t < count; t++) {
    const x0 = view.getInt16(o, true) * size, z0 = view.getInt16(o + 2, true) * size, n = view.getUint32(o + 4, true), ni = view.getUint32(o + 8, true); o += 12;
    const batch = T.get(x0 + size / 2, z0 + size / 2, 'street');
    const X = new Float32Array(n), Z = new Float32Array(n), Y = new Float32Array(n), slot = new Int32Array(n).fill(-1), layer = new Uint8Array(n);
    for (let i = 0; i < n; i++, o += 6) {
      X[i] = x0 + (view.getUint16(o, true) - 2) / 10; Z[i] = z0 + (view.getUint16(o + 2, true) - 2) / 10; layer[i] = view.getUint8(o + 4);
      Y[i] = groundAt(X[i], Z[i]);
    }
    const up = (i) => (layer[i] === FOOTPATH_LAYER ? (buried(X[i], Z[i]) ? -.02 : lift + KERB) : lift);
    const wide = n > 65535, corner = (i) => (slot[i] >= 0 ? slot[i] : (slot[i] = batch.vert(X[i], Y[i] + up(i), Z[i], 0, 1, 0, layer[i] + 1, 0, shade(layer[i], X[i], Z[i]))));
    const emit = (a, b, c) => { batch.idx.push(a, b, c); triangles++; };
    // Split where the ground leaves the plane. Each edge decides for itself, so the triangles on both sides of it
    // agree: a split on one side only left hairline cracks with the grass showing through the paving.
    const drape = (ax, ay, az, ia, bx, by, bz, ib, cx, cy, cz, ic, color, tag, depth, lf) => {
      const abx = (ax + bx) / 2, abz = (az + bz) / 2, bcx = (bx + cx) / 2, bcz = (bz + cz) / 2, cax = (cx + ax) / 2, caz = (cz + az) / 2;
      const ab = groundAt(abx, abz), bc = groundAt(bcx, bcz), ca = groundAt(cax, caz);
      const sab = depth > 0 && (Math.abs(ab - (ay + by) / 2) >= FOLD || folded(ax, ay, az, bx, by, bz));
      const sbc = depth > 0 && (Math.abs(bc - (by + cy) / 2) >= FOLD || folded(bx, by, bz, cx, cy, cz));
      const sca = depth > 0 && (Math.abs(ca - (cy + ay) / 2) >= FOLD || folded(cx, cy, cz, ax, ay, az));
      const at = (x, y, z) => batch.vert(x, y + lf, z, 0, 1, 0, tag, 0, color);
      if (!sab && !sbc && !sca) {
        emit(ia < 0 ? at(ax, ay, az) : ia, ib < 0 ? at(bx, by, bz) : ib, ic < 0 ? at(cx, cy, cz) : ic);
        return;
      }
      // turn the triangle so that a lone split is on ab, and a lone whole edge is ca
      const cuts = sab + sbc + sca;
      if (cuts === 1 ? !sab : cuts === 2 && sca) return drape(bx, by, bz, ib, cx, cy, cz, ic, ax, ay, az, ia, color, tag, depth, lf);
      const iab = at(abx, ab, abz), d = depth - 1;
      if (!sbc) {
        drape(ax, ay, az, ia, abx, ab, abz, iab, cx, cy, cz, ic, color, tag, d, lf);
        drape(abx, ab, abz, iab, bx, by, bz, ib, cx, cy, cz, ic, color, tag, d, lf);
        return;
      }
      const ibc = at(bcx, bc, bcz);
      drape(abx, ab, abz, iab, bx, by, bz, ib, bcx, bc, bcz, ibc, color, tag, d, lf);
      if (!sca) {
        drape(ax, ay, az, ia, abx, ab, abz, iab, bcx, bc, bcz, ibc, color, tag, d, lf);
        drape(ax, ay, az, ia, bcx, bc, bcz, ibc, cx, cy, cz, ic, color, tag, d, lf);
        return;
      }
      const ica = at(cax, ca, caz);
      drape(ax, ay, az, ia, abx, ab, abz, iab, cax, ca, caz, ica, color, tag, d, lf);
      drape(cax, ca, caz, ica, bcx, bc, bcz, ibc, cx, cy, cz, ic, color, tag, d, lf);
      drape(abx, ab, abz, iab, bcx, bc, bcz, ibc, cax, ca, caz, ica, color, tag, d, lf);
    };
    const tris = new Uint32Array(ni);
    walk.set(Math.floor(x0 / size) + ':' + Math.floor(z0 / size), { x0, z0, X, Z, layer, tris, cells: null });
    const slivers = new Set();
    const walkEdges = new Map();   // footpath triangle edges: the ones used once are the kerb line (or a tile cut)
    for (let k = 0; k < ni; k += 3) {
      let a = wide ? view.getUint32(o + k * 4, true) : view.getUint16(o + k * 2, true);
      let b = wide ? view.getUint32(o + k * 4 + 4, true) : view.getUint16(o + k * 2 + 2, true);
      const c = wide ? view.getUint32(o + k * 4 + 8, true) : view.getUint16(o + k * 2 + 4, true);
      // wind to face up: ((b - a) x (c - a)).y > 0
      if ((Z[b] - Z[a]) * (X[c] - X[a]) - (X[b] - X[a]) * (Z[c] - Z[a]) < 0) { const swap = a; a = b; b = swap; }
      tris[k] = a; tris[k + 1] = b; tris[k + 2] = c;
      if (layer[a] === FOOTPATH_LAYER) for (const [p, q, r] of [[a, b, c], [b, c, a], [c, a, b]]) {
        const key = p < q ? p * n + q : q * n + p, dx = X[q] - X[p], dz = Z[q] - Z[p];
        walkEdges.set(key, walkEdges.has(key) ? -1 : p * n + q);
        // corners lie on a 10 cm grid: a sliver no wider than that cannot tell which side of it is the road
        if (Math.abs(dz * (X[r] - X[p]) - dx * (Z[r] - Z[p])) < .15 * Math.hypot(dx, dz)) slivers.add(key);
      }
      const flat = Y[a] === Y[b] && Y[b] === Y[c] && Math.max(Math.abs(X[a] - X[b]), Math.abs(X[b] - X[c]), Math.abs(Z[a] - Z[b]), Math.abs(Z[b] - Z[c])) < 20;
      if (flat) emit(corner(a), corner(b), corner(c));
      else drape(X[a], Y[a], Z[a], corner(a), X[b], Y[b], Z[b], corner(b), X[c], Y[c], Z[c], corner(c), shade(layer[a], X[a], Z[a]), layer[a] + 1, 5, up(a));
    }
    // Kerbs: a face down from the footpath, skipping the straight tile cuts. Along the carriageway a painted stone
    // stands on the edge, a hand wide: a bare fold looked like a blade of paper from above. Towards the plots behind
    // there is only earth.
    const onCut = (i) => Math.abs(X[i] - x0) < 0.25 || Math.abs(X[i] - x0 - size) < 0.25 || Math.abs(Z[i] - z0) < 0.25 || Math.abs(Z[i] - z0 - size) < 0.25;
    const edges = [], turn = new Map();   // corner -> outward normals of the edges that meet there
    const side = (x, z) => { const h = drawn(x, z); return h === null ? 0 : h > lift ? 2 : 1; };   // open ground, carriageway, footpath
    for (const [key, e] of walkEdges) {
      if (e < 0) continue;
      let p = Math.floor(e / n), q = e % n;
      if (buried((X[p] + X[q]) / 2, (Z[p] + Z[q]) / 2)) continue;
      if (onCut(p) && onCut(q) && (Math.abs(X[p] - X[q]) < 0.05 || Math.abs(Z[p] - Z[q]) < 0.05)) continue;
      const dx = X[q] - X[p], dz = Z[q] - Z[p], L = Math.hypot(dx, dz) || 1;
      let nx = -dz / L, nz = dx / L, sliver = slivers.has(key);   // away from the footpath
      const out = [0, 0, 0], back = [0, 0, 0];
      for (const k of [.25, .5, .75]) {
        const x = X[p] + dx * k, z = Z[p] + dz * k;
        out[side(x + nx * .16, z + nz * .16)]++;
        if (sliver) back[side(x - nx * .16, z - nz * .16)]++;
      }
      let road = out[1] > 1;
      if (sliver && out[2] > 1) {   // wound the wrong way round, or a crease inside the paving
        if (back[2] > 1) continue;
        [p, q] = [q, p]; nx = -nx; nz = -nz; road = back[1] > 1; sliver = false;
      } else if (back[2] > 1) sliver = false;
      edges.push({ p, q, nx, nz, L, road, sliver });
      for (const c of [p, q]) { const a = turn.get(c); if (a) a.push(nx, nz); else turn.set(c, [nx, nz]); }
    }
    // Where the back of the stone meets that of its neighbour round the corner: [x, z, 0]. In a sharp nose the two
    // stones run into each other instead: [0, 0, how far from the point they are whole again].
    const mitre = (c, nx, nz) => {
      const a = turn.get(c);
      if (a.length !== 4) return [-nx * STONE, -nz * STONE, 0];
      const dot = a[0] * a[2] + a[1] * a[3];
      if (dot < -.4) return [0, 0, -2 * STONE * dot / Math.sqrt(Math.max(.001, 1 - dot * dot))];
      return [-(a[0] + a[2]) * STONE / (1 + dot), -(a[1] + a[3]) * STONE / (1 + dot), 0];
    };
    const top = lift + KERB, bot = lift - 0.04, earth = colors[3];
    for (const { p, q, nx, nz, L, road, sliver } of edges) {
      const stone = road && !sliver, tag = road ? FOOTPATH_LAYER + 1 : 4, color = road ? kerbFace : earth;
      const face = (a, b, k) => {
        const v = (c, h) => batch.vert(c[0], c[1] + h, c[2], nx * k, 0, nz * k, tag, 0, color);
        const i0 = v(a, top), i1 = v(b, top), i2 = v(b, bot), i3 = v(a, bot);
        emit(i0, i2, i1); emit(i0, i3, i2);
      };
      // points of the edge: x, y, z, then how far the back of the stone lies from it
      const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
      const run = (a, b, depth) => {   // the face and the stone follow the ground exactly as the paving beside them does
        const m = between(a, b, .5), my = groundAt(m[0], m[2]);
        if (depth && (Math.abs(my - m[1]) >= FOLD || folded(a[0], a[1], a[2], b[0], b[1], b[2]))) {
          m[1] = my; run(a, m, depth - 1); run(m, b, depth - 1);
          return;
        }
        // Only the side the road sees: the back of a kerb showed as black dashes along the far edge of a footpath.
        face(a, b, 1); if (sliver) face(b, a, -1);
        if (!stone) return;
        // The stone lies in the paving, and streetLook draws it over the paving by its normal, which leans to the road
        // like a worn edge. Standing proud instead, the paving showed through the top of the face as a dotted line.
        const v = (x, y, z) => batch.vert(x, y + top, z, nx * .75, .66, nz * .75, tag, 0, color);
        const back = ([x, y, z, ox, oz]) => v(x + ox, y + groundAt(x + ox, z + oz) - groundAt(x, z), z + oz);
        const i0 = v(a[0], a[1], a[2]), i1 = v(b[0], b[1], b[2]), i2 = back(b), i3 = back(a);
        emit(i0, i1, i2); emit(i0, i2, i3);
      };
      const [px, pz, pr] = stone ? mitre(p, nx, nz) : [0, 0, 0], [qx, qz, qr] = stone ? mitre(q, nx, nz) : [0, 0, 0];
      const a = [X[p], Y[p], Z[p], px, pz], b = [X[q], Y[q], Z[q], qx, qz], fit = Math.min(1, L / (pr + qr + .01));
      const whole = (r, from, to) => { const c = between(from, to, r * fit / L); c[3] = -nx * STONE; c[4] = -nz * STONE; return c; };
      const line = [a, ...pr ? [whole(pr, a, b)] : [], ...qr ? [whole(qr, b, a)] : [], b];
      for (let k = 1; k < line.length; k++) run(line[k - 1], line[k], 5);
      kerbs++;
    }
    o += ni * (wide ? 4 : 2); if (o % 4) o += 4 - o % 4;
  }
  // Height of the drawn street surface above the ground at (x, z) (lift, plus the kerb on a footpath), or null
  // off the streets. Physics stands bodies on the bare ground; feet use this so they land on the visible paving.
  return { tiles: count, triangles, kerbs, walk, liftAt: streetLiftAt(walk, size, lift) };
}

// A compact cell-to-triangle index can cross the worker boundary without
// cloning thousands of JavaScript arrays or building a grid on first footfall.
export function indexStreetContacts(t,size) {
  if (t.offsets) return;
  const {X,Z,tris} = t, n = Math.ceil(size / 4);
  const offsets = new Uint32Array(n*n+1);
  const visit = (write, cursor, indices) => {
    for (let k=0; k<tris.length; k+=3) {
      const a=tris[k], b=tris[k+1], c=tris[k+2];
      const i0=Math.max(0,Math.floor((Math.min(X[a],X[b],X[c])-t.x0)/4));
      const i1=Math.min(n-1,Math.floor((Math.max(X[a],X[b],X[c])-t.x0)/4));
      const j0=Math.max(0,Math.floor((Math.min(Z[a],Z[b],Z[c])-t.z0)/4));
      const j1=Math.min(n-1,Math.floor((Math.max(Z[a],Z[b],Z[c])-t.z0)/4));
      for (let i=i0;i<=i1;i++) for(let j=j0;j<=j1;j++){
        const cell=i*n+j;
        if(write) indices[cursor[cell]++]=k;
        else offsets[cell+1]++;
      }
    }
  };
  visit(false);
  for(let i=1;i<offsets.length;i++) offsets[i]+=offsets[i-1];
  t.indices=new Uint32Array(offsets[offsets.length-1]);
  visit(true, offsets.slice(), t.indices);
  t.offsets=offsets;
}

// Adjacent paint and asphalt rings are rounded separately in the tile bake.
// Allow 2 mm at a paint edge only. The determinant scales with edge length.
function beyondPaintEdge(x, z, ax, az, bx, bz, cross) {
  if (cross >= 0) return false;
  const dx = ax-bx, dz = az-bz;
  const t = Math.max(0, Math.min(1, ((x-bx)*dx+(z-bz)*dz)/(dx*dx+dz*dz)));
  return (x-bx-t*dx)**2 + (z-bz-t*dz)**2 > .002**2;
}

export function streetLiftAt(walk, size, lift = .05) {
  return (x, z) => {
    const t = walk.get(Math.floor(x / size) + ':' + Math.floor(z / size));
    if (!t) return null;
    if (!t.offsets) indexStreetContacts(t,size);
    const { X, Z, tris, offsets, indices }=t;
    const cell=Math.floor((x-t.x0)/4)*Math.ceil(size/4)+Math.floor((z-t.z0)/4);
    // Footpath and road overlap by a hand here and there. What is seen, and stood on, is the higher one.
    let road = false;
    for(let entry=offsets[cell];entry<offsets[cell+1];entry++){
      const k=indices[entry];
      if (road && t.layer[tris[k]] !== FOOTPATH_LAYER) continue;
      const a = tris[k], b = tris[k + 1], c = tris[k + 2];
      const d1 = (x - X[b]) * (Z[a] - Z[b]) - (X[a] - X[b]) * (z - Z[b]);
      const d2 = (x - X[c]) * (Z[b] - Z[c]) - (X[b] - X[c]) * (z - Z[c]);
      const d3 = (x - X[a]) * (Z[c] - Z[a]) - (X[c] - X[a]) * (z - Z[a]);
      if ((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)) {
        if (t.layer[a] !== PAINT_LAYER && t.layer[a] !== EDGE_PAINT_LAYER) continue;
        const sign = d1+d2+d3 < 0 ? -1 : 1;
        if (beyondPaintEdge(x,z,X[a],Z[a],X[b],Z[b],sign*d1) ||
            beyondPaintEdge(x,z,X[b],Z[b],X[c],Z[c],sign*d2) ||
            beyondPaintEdge(x,z,X[c],Z[c],X[a],Z[a],sign*d3)) continue;
      }
      if (t.layer[a] === FOOTPATH_LAYER) return lift + KERB;
      road = true;
    }
    return road ? lift : null;
  };
}
