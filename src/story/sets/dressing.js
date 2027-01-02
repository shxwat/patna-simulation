// What makes a story set look lived in: scanned wall surfaces, damp and streaks, windows with grilles and curtains,
// potted plants, washing, furniture, wiring. Everything goes into the set's Batch, so a whole kind costs one draw call.
import * as THREE from 'three';
import { box, cyl, rod, rbox, place, metreUV, canvasTex, tint, rng, DEVA } from './kit.js';

const PI = Math.PI;
const paint = (hex, gain = 1) => new THREE.Color(hex).multiplyScalar(gain);

// Metres per repeat of the scans (the same ones the city's houses wear, src/render/house-pbr.js).
export const SCALE = { plaster: 1 / 2, render: 1 / 1.6, brick: 1 / 2.5, concrete: 1 / 2.71, shutter: 1 / 1.6, paver: .6 };

export function surfaces(own) {
  const scan = (name, options) => {
    const from = (kind, srgb) => own.shared(`assets/tex/houses/${name}_${kind}_1k.jpg`, { srgb });
    return own.std({
      map: from('diff', true), normalMap: from('nor_gl', false), roughnessMap: from('arm', false), roughness: 1,
      envMapIntensity: .6, ...options,
    });
  };
  const old = (name, options) => {
    const from = (kind, srgb) => own.shared(`assets/tex/${name}_${kind}.jpg`, { srgb });
    return own.std({
      map: from('diff', true), normalMap: from('nor', false), roughnessMap: from('rough', false), roughness: 1,
      envMapIntensity: .6, ...options,
    });
  };
  return {
    // the plaster scan is a mid grey: the paint colour is lifted so that a cream wall ends up cream
    plaster: (hex, gain = 1.5) => scan('painted_plaster_wall', { color: paint(hex, gain) }),
    render: (hex = 0xffffff, gain = 1.15) => scan('grey_plaster_02', { color: paint(hex, gain) }),
    brick: (hex = 0xffffff, gain = 1.35) => scan('red_bricks_04', { color: paint(hex, gain) }),
    concrete: (hex = 0xffffff, gain = 1.25) => scan('concrete_wall_008', { color: paint(hex, gain) }),
    shutter: (hex, gain = 1.4) => scan('painted_metal_shutter', { color: paint(hex, gain), metalness: .25 }),
    pavers: (hex = 0xffffff, gain = 1.05) => old('concrete_pavers_02', { color: paint(hex, gain) }),
  };
}

// Damp rising from the ground, rain streaks from every edge above. One alpha picture laid a few millimetres off the wall.
export function grimeMaterial(own, strength = .8) {
  const R = rng(77);
  const map = own.tex(canvasTex(512, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const rise = g.createLinearGradient(0, h, 0, h * .52);
    rise.addColorStop(0, 'rgba(44,38,28,.85)'); rise.addColorStop(.35, 'rgba(62,54,40,.38)'); rise.addColorStop(1, 'rgba(70,62,48,0)');
    g.fillStyle = rise; g.fillRect(0, 0, w, h);
    // the damp climbs unevenly
    for (let i = 0; i < 46; i++) {
      const x = R() * w, r = 14 + R() * 44, y = h - R() * 46, spot = g.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, `rgba(50,46,32,${.1 + R() * .22})`); spot.addColorStop(1, 'rgba(50,46,32,0)');
      for (const dx of [-w, 0, w]) { g.save(); g.translate(dx, 0); g.fillStyle = spot; g.fillRect(x - r, y - r, 2 * r, 2 * r); g.restore(); }
    }
    for (let i = 0; i < 62; i++) {
      const x = R() * w, wide = 1.5 + R() * 8, long = h * (.12 + R() * .48), run = g.createLinearGradient(0, 0, 0, long);
      run.addColorStop(0, `rgba(36,36,28,${.14 + R() * .34})`); run.addColorStop(1, 'rgba(36,36,28,0)');
      g.fillStyle = run; g.fillRect(x, 0, wide, long);
    }
  }, { repeat: true }));
  map.wrapT = THREE.ClampToEdgeWrapping;
  return own.std({ map, transparent: true, opacity: strength, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
}
// a dirty wall face: centre (x, y, z), width w, height h, facing ry
export function grime(w, h, x, y, z, ry = 0, metres = 5) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv, from = (x * .37 + z * .61) % 1;
  for (let i = 0; i < uv.count; i++) uv.setX(i, from + uv.getX(i) * w / metres);
  return place(g, x, y, z, 0, ry);
}

// ---------------------------------------------------------------- windows and doors, built in a local frame facing +Z
export function kit(B, M) {
  // put: part builder with every piece moved into place (x, z, turn), so a window reads the same on any wall
  const frame = (x, y, z, ry = 0) => {
    const c = Math.cos(ry), s = Math.sin(ry);
    const at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    return {
      box(mat, w, h, d, lx, ly, lz, rx = 0, rz = 0) { const [X, Z] = at(lx, lz); B.add(mat, box(w, h, d, X, y + ly, Z, ry, rx, rz)); },
      cyl(mat, r, R, h, seg, lx, ly, lz, rx = 0, rz = 0) { const [X, Z] = at(lx, lz); B.add(mat, cyl(r, R, h, seg, X, y + ly, Z, rx, ry, rz)); },
      add(mat, g, lx, ly, lz, rx = 0, rz = 0, spin = 0) { const [X, Z] = at(lx, lz); B.add(mat, place(g, X, y + ly, Z, rx, ry + spin, rz)); },
      rod(mat, a, b, r, seg = 6) { const [ax, az] = at(a[0], a[2]), [bx, bz] = at(b[0], b[2]); B.add(mat, rod([ax, y + a[1], az], [bx, y + b[1], bz], r, seg)); },
      at: (lx, ly, lz) => { const [X, Z] = at(lx, lz); return [X, y + ly, Z]; },
    };
  };
  const api = {
    frame,
    // Centre of the opening, its clear size. Deep reveal, wooden leaves one of which stands open, curtain behind, iron grille before it.
    window(x, y, z, w, h, { ry = 0, sill = true, shade = true, open = 1, curtain = M.curtain, grille = true, leaf = M.wood } = {}) {
      const f = frame(x, y, z, ry), t = .07;
      f.box(M.dark, w, h, .02, 0, 0, .012);
      if (curtain) {
        // soft folds, drawn to the sides
        for (const side of [-1, 1]) {
          const wide = w * .31, g = new THREE.PlaneGeometry(wide, h * .97, 18, 1), p = g.attributes.position;
          for (let i = 0; i < p.count; i++) p.setZ(i, .018 * Math.sin((p.getX(i) / wide + .5) * 26));
          g.computeVertexNormals();
          f.add(curtain, g, side * (w / 2 - wide / 2), 0, .045);
        }
      }
      for (const side of [-1, 1]) f.box(leaf, t, h + 2 * t, .13, side * (w / 2 + t / 2), 0, .05);
      for (const side of [-1, 1]) f.box(leaf, w, t, .13, 0, side * (h / 2 + t / 2), .05);
      f.box(M.glass, w / 2, h, .012, -w / 4, 0, .07);
      for (const side of [-1, 1]) {
        // a leaf of two panes; `open` swings the right one out
        const swing = side > 0 ? open * 1.9 : .0, hinge = side * w / 2, c = Math.cos(swing), s = Math.sin(swing);
        const leafBox = (bw, bh, bx, by) => { const r = hinge - side * bx * c, d = .1 + bx * s; f.add(leaf, new THREE.BoxGeometry(bw, bh, .032), r, by, d, 0, 0, side * swing); };
        if (side > 0 && !open) continue;
        leafBox(.055, h, .03, 0); leafBox(.055, h, w / 2 - .03, 0);
        for (const k of [-1, 0, 1]) leafBox(w / 2, .055, w / 4, k * (h / 2 - .03));
      }
      if (grille) {
        const n = Math.max(4, Math.round(w / .13));
        for (let i = 1; i < n; i++) f.cyl(M.iron, .007, .007, h + .06, 6, -w / 2 + w * i / n, 0, .135);
        for (const k of [-.5, -.17, .17, .5]) f.box(M.iron, w + .1, .024, .008, 0, k * h, .135);
        // one diamond in the middle, as on half the windows of the town
        for (const [ax, ay, bx, by] of [[0, .3, .2, 0], [.2, 0, 0, -.3], [0, -.3, -.2, 0], [-.2, 0, 0, .3]]) f.rod(M.iron, [ax * w, ay * h, .145], [bx * w, by * h, .145], .006, 5);
      }
      if (sill) f.box(M.trim, w + .34, .065, .24, 0, -h / 2 - .1, .07);
      if (shade) {
        f.box(M.trim, w + .5, .075, .58, 0, h / 2 + .22, .27, .035);
        f.box(M.trim, w + .5, .11, .035, 0, h / 2 + .185, .555);
      }
    },
    // A panelled double door with frame, bolt and threshold; the foot of the opening is at y.
    door(x, y, z, w, h, { ry = 0, leaf = M.door || M.wood, garland = false } = {}) {
      const f = frame(x, y, z, ry);
      for (const side of [-1, 1]) f.box(M.wood, .1, h + .1, .19, side * (w / 2 + .05), h / 2 + .05, .05);
      f.box(M.wood, w + .2, .1, .19, 0, h + .05, .05);
      f.box(M.trim, w + .3, .07, .36, 0, .035, .1);
      for (const side of [-1, 1]) {
        const cx = side * w / 4;
        f.box(leaf, w / 2 - .012, h - .02, .045, cx, h / 2, .03);
        for (const [py, ph] of [[.2, .26], [.53, .28], [.84, .2]]) {
          f.box(M.wood, w / 2 - .15, ph * h, .012, cx, py * h, .057);
          f.add(leaf, rbox(w / 2 - .21, ph * h - .07, .03, .012, 2), cx, py * h, .066);
        }
        f.cyl(M.brass, .016, .016, .1, 8, side * .055, h * .48, .085);
        for (const ky of [-1, 1]) f.box(M.brass, .03, .018, .035, side * .055, h * .48 + ky * .05, .07);
      }
      f.box(M.brass, .16, .018, .018, -.02, h * .58, .085);
      if (garland) {
        // marigolds and mango leaves over the door
        const n = 15;
        for (let i = 0; i <= n; i++) {
          const u = i / n, gx = (u - .5) * (w + .1), sag = h + .05 - .16 * Math.sin(u * PI);
          f.add(i % 2 ? M.marigold : M.marigold2, new THREE.IcosahedronGeometry(.03, 1), gx, sag, .16);
          if (i % 3 === 1) f.add(M.leaf, new THREE.ConeGeometry(.026, .13, 4, 1), gx, sag - .09, .16, PI);
        }
      }
    },
    // white moulded chair
    plasticChair(mat, x, y, z, ry = 0) {
      const f = frame(x, y, z, ry);
      f.add(mat, rbox(.46, .035, .44, .016, 3), 0, .43, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) f.rod(mat, [sx * .2, .43, sz * .18], [sx * .235, 0, sz * .22], .021, 6);
      for (let i = -3; i <= 3; i++) f.rod(mat, [i * .058, .44, -.2], [i * .066, .84, -.27], .014, 5);
      f.add(mat, rbox(.47, .09, .03, .014, 3), 0, .85, -.272, .15);
      for (const sx of [-1, 1]) { f.rod(mat, [sx * .22, .45, -.19], [sx * .23, .84, -.265], .019, 6); f.rod(mat, [sx * .235, .65, -.23], [sx * .235, .64, .17], .021, 6); f.rod(mat, [sx * .235, .64, .17], [sx * .205, .43, .19], .019, 6); }
    },
    // charpai: a woven rope cot
    charpai(x, y, z, ry = 0) {
      const f = frame(x, y, z, ry), W = .92, L = 1.9;
      for (const sx of [-1, 1]) { f.cyl(M.wood, .033, .033, L, 8, sx * W / 2, .42, 0, PI / 2); for (const sz of [-1, 1]) f.cyl(M.wood, .036, .028, .5, 8, sx * W / 2, .25, sz * L / 2); }
      for (const sz of [-1, 1]) f.cyl(M.wood, .033, .033, W, 8, 0, .42, sz * L / 2, 0, PI / 2);
      const web = new THREE.PlaneGeometry(W, L, 6, 12).rotateX(-PI / 2), p = web.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, -.045 * (1 - (2 * p.getX(i) / W) ** 2) * (1 - (2 * p.getZ(i) / L) ** 2));
      web.computeVertexNormals();
      f.add(M.rope, web, 0, .43, 0);
    },
    // Washing on a line from a to b. items: [colour, width, drop]
    washing(a, b, items) {
      const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), long = D.length(), turn = Math.atan2(-D.z, D.x);
      const sag = (u) => -.16 * Math.sin(u * PI);
      for (let i = 0; i < 10; i++) { const p = A.clone().addScaledVector(D, i / 10), q = A.clone().addScaledVector(D, (i + 1) / 10); B.add(M.iron, rod([p.x, p.y + sag(i / 10), p.z], [q.x, q.y + sag((i + 1) / 10), q.z], .004, 4)); }
      let along = .25;
      for (const [hex, wide, drop] of items) {
        const g = new THREE.PlaneGeometry(wide, drop, 14, 8), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const down = .5 - p.getY(i) / drop, lx = p.getX(i);
          p.setZ(i, (.012 + .05 * down) * Math.sin(lx * 23 + hex % 7) + .05 * down * Math.sin(lx * 6 + down * 3));
          p.setX(i, lx * (1 - .1 * down));
        }
        g.computeVertexNormals();
        const u = (along + wide / 2) / long, at = A.clone().addScaledVector(D, u);
        B.add(M.cloth, tint(place(g, at.x, at.y + sag(u) - drop / 2, at.z, 0, turn), hex));
        for (const side of [-1, 1]) { const v = u + side * (wide * .42) / long, pin = A.clone().addScaledVector(D, v); B.add(M.cloth, tint(box(.012, .05, .016, pin.x, pin.y + sag(v) + .002, pin.z, turn), 0xd9a441)); }
        along += wide + .14;
      }
    },
    bucket(mat, x, y, z, r = .15) {
      B.add(mat, cyl(r, r * .78, r * 1.75, 20, x, y + r * .875, z, 0, 0, 0, true), cyl(r * .78, r * .78, .01, 20, x, y + .01, z));
      B.add(mat, place(new THREE.TorusGeometry(r, .008, 5, 22), x, y + r * 1.75, z, PI / 2));
      B.add(M.iron, place(new THREE.TorusGeometry(r * .98, .005, 4, 16, PI), x, y + r * 1.75, z, .5));
    },
    // ceiling fan: returns the rotor, to be turned by the set
    fan(parent, own, x, y, z, drop = .55) {
      B.add(M.cream, cyl(.014, .014, drop, 8, x, y - drop / 2, z), cyl(.06, .03, .07, 12, x, y - .035, z));
      const rotor = new THREE.Group(); rotor.position.set(x, y - drop, z);
      const mesh = (g) => { const m = new THREE.Mesh(own.geo(g), M.cream); m.castShadow = false; rotor.add(m); return m; };
      mesh(new THREE.CylinderGeometry(.1, .12, .1, 20)); mesh(new THREE.SphereGeometry(.1, 16, 8, 0, PI * 2, PI / 2, PI / 2)).position.y = -.045;
      for (let k = 0; k < 3; k++) { const blade = mesh(new THREE.BoxGeometry(.13, .008, .52)); blade.geometry.rotateX(0).rotateZ(.16).translate(0, 0, .39).rotateY(k * PI * 2 / 3); }
      parent.add(rotor);
      return rotor;
    },
  };
  return api;
}

// ---------------------------------------------------------------- plants
// The atlas is four wide and two high: bushes in the top row, hanging shoots, a frond and a round clump below.
const CELL = { oleander: [0, 1], pink: [1, 1], rose: [2, 1], broad: [3, 1], hang: [0, 0], frond: [2, 0], clump: [3, 0] };
export function plantMaterial(own) {
  const map = own.shared('assets/tex/trees/plant_cards.webp');
  const mat = own.std({ map, alphaTest: .42, side: THREE.DoubleSide, roughness: .78, color: paint(0xffffff, 1.5), envMapIntensity: .45 });
  mat.forceSinglePass = true;
  return mat;
}
export function plant(kind, x, y, z, h, turn = 0, cards = 4) {
  const [cu, cv] = CELL[kind], out = [];
  for (let k = 0; k < cards; k++) {
    const g = new THREE.PlaneGeometry(h * .98, h, 3, 1).translate(0, h / 2, 0), p = g.attributes.position, uv = g.attributes.uv, n = g.attributes.normal;
    const a = turn + k * PI / cards + (k % 2) * .2, size = 1 - .13 * (k % 3);
    for (let i = 0; i < p.count; i++) {
      // bowed outwards, so that no card is seen as a flat sheet
      p.setZ(i, .12 * h * (p.getY(i) / h) * ((k % 2) ? 1 : -1));
      uv.setXY(i, (cu + .02 + .96 * uv.getX(i)) / 4, (cv + .012 + .976 * uv.getY(i)) / 2);
      n.setXYZ(i, p.getX(i) * .6, .9, .4);   // lit as a round bush, not as a sheet
    }
    g.scale(size, size, size);
    out.push(place(g, x, y, z, 0, a));
  }
  return out;
}
export function pot(x, y, z, r = .17, h = .3) {
  const points = [[.62, 0], [.7, .02], [.92, .78], [1.06, .8], [1.08, 1], [.95, 1], [.9, .9]].map(([a, b]) => new THREE.Vector2(a * r, b * h));
  return new THREE.LatheGeometry(points, 20).translate(x, y, z);
}
export function soil(x, y, z, r, h) { return place(new THREE.CircleGeometry(r * .93, 16), x, y + h * .88, z, -PI / 2); }

// A page of small print: notices, calendars, registers. lines: [[text, px, colour, y], ...]
export function paper(own, w, h, { bg = '#f2ead6', lines = [], rule = 0, draw } = {}) {
  return own.std({ roughness: .85, map: own.tex(canvasTex(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.textAlign = 'center';
    if (rule) { g.fillStyle = 'rgba(40,40,60,.55)'; for (let y = h * .34; y < h * .9; y += rule) g.fillRect(w * .1, y, w * (.5 + .3 * Math.abs(Math.sin(y * 9))), Math.max(1.5, rule * .22)); }
    for (const [text, px, color, y] of lines) { g.fillStyle = color; g.font = `bold ${px}px ${DEVA}`; g.fillText(text, w / 2, y * h, w * .92); }
    draw?.(g, w, h);
  })) });
}
export { metreUV };
