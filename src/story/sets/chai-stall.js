// Story set: Marine Drive kulhad chai stall dressing (SETS role) for Act 1 Epilogue.
// Built at places.chaiStall (counter + park): steel-topped timber cart with a painted Hindi/English board,
// stove, steaming brass kettle, biscuit jars, kulhads, stools and a striped tarpaulin on four posts.
import * as THREE from 'three';
import {
  Owned, Batch, box, cyl, rod, rbox, place, tint, rng, canvasTex, wispTex, groundFn, Frame, DEVA, LATIN,
} from './kit.js';

const PI = Math.PI;

export async function buildChaiStall(game, spot = {}) {
  const own = new Owned();
  const world = game?.world;
  const ground = groundFn(world);
  const c = spot.counter || spot;
  const cx = c.x ?? spot.x ?? 0, cz = c.z ?? spot.z ?? 0, yaw = c.yaw ?? spot.yaw ?? 0;
  const cy = Number.isFinite(c.y) ? c.y : ground(cx, cz);
  const f = new Frame(cx, cy, cz, yaw);

  const group = new THREE.Group();
  group.name = 'story:chai-stall';
  f.apply(group);

  const B = new Batch(), R = rng(31);
  const matte = own.std({ vertexColors: true, roughness: 0.84 });
  const gloss = own.std({ vertexColors: true, roughness: 0.42 });
  const steel = own.std({ color: 0xbfc4c8, metalness: 0.82, roughness: 0.34 });
  const alloy = own.std({ color: 0xa9aaa8, metalness: 0.7, roughness: 0.5 });
  const brass = own.std({ color: 0xb88a3c, metalness: 0.85, roughness: 0.34 });
  const iron = own.std({ color: 0x26292e, metalness: 0.55, roughness: 0.55 });
  const glass = own.std({ color: 0xe6f2f2, roughness: 0.1, transparent: true, opacity: 0.3, depthWrite: false });
  const lathe = (pts, x, y, z, seg = 20) => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg).translate(x, y, z);
  const paint = (g, hex) => tint(g, hex);

  // ---- counter: a steel-topped timber cart ----
  const planks = own.std({ roughness: 0.86, map: own.tex(canvasTex(512, 256, (g, w, h) => {
    for (let k = 0; k < 6; k++) {
      const y = k * h / 6, v = 0.85 + R() * 0.3;
      g.fillStyle = `rgb(${112 * v | 0},${74 * v | 0},${45 * v | 0})`; g.fillRect(0, y, w, h / 6);
      for (let j = 0; j < 46; j++) { g.fillStyle = `rgba(${R() < 0.6 ? '38,22,10' : '190,140,90'},${0.05 + R() * 0.13})`; g.fillRect(R() * w - 60, y + R() * h / 6, 60 + R() * 260, 1); }
      g.fillStyle = 'rgba(18,10,4,.85)'; g.fillRect(0, y, w, 2.5);
    }
  })) });
  B.add(planks, box(1.5, 0.74, 0.74, 0, 0.45, 0));
  for (const x of [-0.74, 0.74]) for (const z of [-0.36, 0.36]) B.add(matte, paint(box(0.06, 0.84, 0.06, x, 0.42, z), 0x4d2f1a));
  B.add(matte, paint(box(1.5, 0.05, 0.03, 0, 0.1, 0.375), 0x4d2f1a), paint(box(1.5, 0.05, 0.03, 0, 0.79, 0.375), 0x4d2f1a));
  B.add(steel, place(rbox(1.62, 0.035, 0.88, 0.012), 0, 0.845, 0));
  B.add(steel, box(1.62, 0.05, 0.012, 0, 0.815, 0.438));
  const TOP = 0.863;
  // stove, with the milky chai on one burner and the kettle on the other
  B.add(steel, place(rbox(0.66, 0.07, 0.34, 0.015), -0.36, TOP + 0.045, -0.02));
  for (const x of [-0.52, -0.2]) {
    B.add(iron, cyl(0.055, 0.06, 0.025, 14, x, TOP + 0.09, -0.02));
    for (let k = 0; k < 4; k++) B.add(iron, box(0.2, 0.012, 0.012, x, TOP + 0.108, -0.02, k * PI / 4));
    B.add(gloss, paint(cyl(0.018, 0.018, 0.02, 10, x, TOP + 0.045, 0.158, PI / 2), 0x1a1a1c));
  }
  const pan = TOP + 0.116;
  B.add(alloy, lathe([[0, 0], [0.105, 0], [0.118, 0.012], [0.124, 0.13], [0.138, 0.136], [0.138, 0.142], [0.118, 0.14], [0.112, 0.02], [0, 0.014]], -0.52, pan, -0.02, 26));
  B.add(matte, paint(place(new THREE.CircleGeometry(0.117, 24), -0.52, pan + 0.1, -0.02, -PI / 2), 0xa8713f));
  B.add(alloy, rod([-0.56, pan + 0.07, -0.05], [-0.7, pan + 0.27, -0.16], 0.005));   // ladle
  B.add(brass, lathe([[0, 0], [0.1, 0], [0.122, 0.03], [0.126, 0.075], [0.105, 0.125], [0.062, 0.15], [0.058, 0.158], [0.066, 0.162], [0.05, 0.178], [0.014, 0.188], [0.012, 0.2], [0.017, 0.208], [0, 0.216]], -0.2, pan, -0.02, 26));
  B.add(brass, rod([-0.09, pan + 0.07, 0.0], [-0.02, pan + 0.15, 0.016], 0.014, 10), rod([-0.02, pan + 0.15, 0.016], [0.0, pan + 0.155, 0.02], 0.011, 10));
  B.add(brass, place(new THREE.TorusGeometry(0.088, 0.007, 8, 22, PI), -0.2, pan + 0.15, -0.02));

  // kulhads: a pyramid on a steel tray
  B.add(steel, lathe([[0, 0], [0.17, 0], [0.18, 0.018], [0.174, 0.018], [0.166, 0.006], [0, 0.006]], 0.24, TOP, 0.08, 28));
  const kulhad = (x, y, z, flip) => {
    const g = new THREE.LatheGeometry([[0, 0], [0.021, 0], [0.024, 0.01], [0.031, 0.045], [0.034, 0.064], [0.031, 0.064], [0.027, 0.044], [0.02, 0.01], [0, 0.01]].map(([r, h]) => new THREE.Vector2(r, h)), 16);
    if (flip) g.rotateX(PI).translate(0, 0.064, 0);
    B.add(matte, paint(g.translate(x, y, z), [0xa9582f, 0x9c4f2b, 0xb4653a][(R() * 3) | 0]));
  };
  for (const [layer, n] of [[0, 3], [1, 2], [2, 1]]) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    kulhad(0.24 + (i - (n - 1) / 2) * 0.073, TOP + 0.008 + layer * 0.065, 0.08 + (j - (n - 1) / 2) * 0.073, true);
  }
  for (let k = 0; k < 5; k++) kulhad(-0.02 + (k % 2) * 0.004, TOP + k * 0.026, 0.26, false);

  // biscuit and rusk jars, sugar tin, a strainer
  const jar = (x, z, h, r, fill, lid) => {
    B.add(glass, lathe([[0, 0], [r, 0], [r, h * 0.86], [r * 0.82, h * 0.95], [r * 0.82, h]], x, TOP, z, 22));
    B.add(gloss, paint(cyl(r * 0.88, r * 0.88, 0.028, 20, x, TOP + h + 0.01, z), lid));
    for (let y = 0.012; y < h * 0.74; y += 0.013) for (let k = 0; k < 3; k++) {
      const a = k * 2.09 + y * 31;
      B.add(matte, paint(cyl(r * 0.43, r * 0.43, 0.009, 10, x + Math.cos(a) * r * 0.48, TOP + y, z + Math.sin(a) * r * 0.48, (R() - 0.5) * 0.2, 0, (R() - 0.5) * 0.2), fill[(R() * fill.length) | 0]));
    }
  };
  jar(0.5, 0.22, 0.21, 0.07, [0xc98f4a, 0xb97c3a, 0xd4a05c], 0xa8281f);
  jar(0.66, 0.2, 0.24, 0.075, [0xd9b678, 0xcfa762], 0x1f5a86);
  jar(0.56, 0.03, 0.27, 0.078, [0x7a4a28, 0x8a5630], 0xa8281f);
  B.add(alloy, cyl(0.062, 0.062, 0.15, 20, 0.7, TOP + 0.075, -0.02), cyl(0.065, 0.065, 0.02, 20, 0.7, TOP + 0.158, -0.02));
  // newspaper squares and the day's milk packets
  for (let k = 0; k < 6; k++) B.add(matte, paint(box(0.19, 0.002, 0.14, 0.52, TOP + 0.002 + k * 0.0022, -0.24, k * 0.05), k % 2 ? 0xd8d3c6 : 0xe4dfd2));
  for (let k = 0; k < 3; k++) B.add(gloss, paint(place(rbox(0.15, 0.035, 0.1, 0.016), 0.2 + k * 0.02, TOP + 0.018 + k * 0.034, -0.27, 0, k * 0.3), 0xe9eef2));

  // painted signboard
  const boardTex = own.tex(canvasTex(1024, 320, (g, w, h) => {
    g.fillStyle = '#1b4738'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#eadfc6'; g.lineWidth = 7; g.strokeRect(18, 18, w - 36, h - 36);
    g.textAlign = 'center'; g.fillStyle = '#f6ead0'; g.font = `bold 116px ${DEVA}`; g.fillText(spot.roadside ? 'दीघा चाय भंडार' : 'गंगा कुल्हड़ चाय', w / 2, 158);
    g.fillStyle = '#ffffff'; g.font = `bold 54px ${LATIN}`; g.fillText('KULHAD CHAI  •  ₹10', w / 2, 252);
    for (let k = 0; k < 420; k++) { g.fillStyle = `rgba(${k % 3 ? '20,16,10' : '230,225,210'},${0.03 + R() * 0.09})`; g.fillRect(R() * w, R() * h, 2 + R() * 14, 1 + R() * 5); }
    const dirt = g.createLinearGradient(0, h * 0.6, 0, h); dirt.addColorStop(0, 'rgba(70,55,38,0)'); dirt.addColorStop(1, 'rgba(70,55,38,.42)'); g.fillStyle = dirt; g.fillRect(0, 0, w, h);
  }));
  B.add(own.std({ map: boardTex, roughness: 0.62 }), box(1.36, 0.43, 0.02, 0, 0.45, 0.392));

  // four thin posts and a faded tarpaulin that sags between them, or the lane stall's umbrella
  // striped cloth, faded and dusty
  const tarp = own.tex(canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#b8632c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9cdb4'; for (let k = 0; k < 4; k++) g.fillRect((k + 0.5) * w / 4, 0, w / 8, h);
    for (let k = 0; k < 1500; k++) { g.fillStyle = `rgba(${R() < 0.6 ? '40,26,14' : '255,240,215'},${R() * 0.07})`; g.fillRect(R() * w, R() * h, 2 + R() * 30, 1 + R() * 3); }
    g.fillStyle = 'rgba(30,20,10,.16)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
  }));
  const cloth = own.std({ map: tarp, roughness: 0.9, side: THREE.DoubleSide });
  if (spot.roadside) {
    // the lane stall has a single umbrella behind the counter, clear of everyone standing at it
    B.add(matte, paint(cyl(0.02, 0.024, 2.62, 10, -0.58, 1.31, -0.52), 0x8f7443), paint(cyl(0.16, 0.2, 0.12, 14, -0.58, 0.06, -0.52), 0x77736b));
    const g = new THREE.ConeGeometry(1.4, 0.46, 48, 6, true), q = g.attributes.position;
    for (let i = 0; i < q.count; i++) {   // eight ribs: the cloth hangs in between them
      const x = q.getX(i), z = q.getZ(i), r = Math.hypot(x, z) / 1.4, rib = Math.abs(Math.sin(Math.atan2(z, x) * 4));
      q.setXYZ(i, x * (1 - 0.06 * rib * r), q.getY(i) - 0.05 * rib * r, z * (1 - 0.06 * rib * r));
    }
    g.computeVertexNormals();
    B.add(cloth, place(g, -0.58, 2.4, -0.52, 0.06, 0, -0.04));
    for (let k = 0; k < 8; k++) { const a = (k + 0.5) * PI / 4; B.add(matte, paint(rod([-0.58, 2.58, -0.52], [-0.58 + Math.cos(a) * 1.33, 2.16, -0.52 + Math.sin(a) * 1.33], 0.006, 5), 0x3a3a3a)); }
  } else {
    const posts = [[-0.8, -0.52, 2.5], [0.8, -0.52, 2.5], [-0.8, 0.42, 2.26], [0.8, 0.42, 2.26]];
    for (const [x, z, h] of posts) B.add(matte, paint(cyl(0.017, 0.021, h, 9, x, h / 2, z), 0x8f7443));
    for (const z of [-0.52, 0.42]) { const y = z < 0 ? 2.5 : 2.26; B.add(matte, paint(rod([-0.95, y, z], [0.95, y, z], 0.015, 8), 0x86693a)); }
    for (const x of [-0.8, 0.8]) B.add(matte, paint(rod([x, 2.53, -0.66], [x, 2.17, 0.78], 0.014, 8), 0x86693a));
    {
      const g = new THREE.PlaneGeometry(2.05, 1.56, 20, 16), q = g.attributes.position;
      for (let i = 0; i < q.count; i++) {
        const u = q.getX(i), v = q.getY(i) + 0.78, t = v / 1.56;   // v: back to front
        const sag = Math.sin(Math.min(1, t) * PI * 2) ** 2 * 0.022 + Math.cos(u * 4.2) * 0.012 + Math.abs(u) ** 4 * 0.03;
        q.setXYZ(i, u, 2.555 - t * 0.37 - sag, -0.7 + v);
      }
      g.computeVertexNormals();
      const edge = new THREE.PlaneGeometry(2.05, 0.15, 40, 2), e = edge.attributes.position;
      for (let i = 0; i < e.count; i++) { const u = e.getX(i), d = 0.075 - e.getY(i); e.setXYZ(i, u, 2.185 - Math.cos(u * 4.2) * 0.012 - Math.abs(u) ** 4 * 0.03 - d * (1 + 0.16 * Math.cos(u * 24)), 0.86 + Math.sin(u * 17) * 0.012 * d / 0.15); }
      edge.computeVertexNormals();
      B.add(cloth, g, edge);
    }
  }
  if (!spot.roadside) {
    // bulb on its flex, sachet strips on the back rail
    B.add(matte, paint(rod([0, 2.46, -0.3], [0, 2.1, -0.3], 0.004, 5), 0x1b1b1b), paint(cyl(0.016, 0.018, 0.045, 10, 0, 2.085, -0.3), 0x1b1b1b));
    B.add(own.mat(new THREE.MeshBasicMaterial({ color: 0xffe4a8 })), new THREE.SphereGeometry(0.032, 12, 9).translate(0, 2.035, -0.3));
    for (const [x, hex] of [[-0.68, 0x2f6c4a], [-0.58, 0x9c2f3a], [0.56, 0x3d5b8c], [0.67, 0xb0792f]]) for (let k = 0; k < 7; k++) {
      B.add(gloss, paint(box(0.075, 0.088, 0.006, x, 2.42 - k * 0.092, -0.5 + Math.sin(k * 1.3) * 0.004, 0, Math.sin(k + x * 9) * 0.07), hex));
    }
  }

  // plastic stools and a low table in front (+z), bins for the used kulhads
  const stool = (sx, sz, hex, turn = 0) => {
    const c = Math.cos(turn), s = Math.sin(turn);
    B.add(gloss, paint(place(rbox(0.31, 0.025, 0.31, 0.012), sx, 0.435, sz, 0, turn), hex));
    B.add(gloss, paint(place(rbox(0.28, 0.05, 0.28, 0.01), sx, 0.405, sz, 0, turn), hex));
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
      const at = (r) => [sx + (dx * r) * c + (dz * r) * s, sz - (dx * r) * s + (dz * r) * c], [ax, az] = at(0.125), [bx, bz] = at(0.155);
      B.add(gloss, paint(rod([ax, 0.4, az], [bx, 0, bz], 0.02, 8), hex));
    }
    for (const [a, b] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) {
      const q = ([dx, dz]) => [sx + dx * 0.142 * c + dz * 0.142 * s, 0.17, sz - dx * 0.142 * s + dz * 0.142 * c];
      B.add(gloss, paint(rod(q(a), q(b), 0.012, 6), hex));
    }
  };
  if (!spot.roadside) {
    stool(-1.35, 1.2, 0x1f4fa0, 0.3);
    stool(-1.72, 1.85, 0x9c2622, -0.2);
    stool(1.5, 0.75, 0x1f4fa0, 0.5);
  }
  B.add(gloss, paint(lathe([[0, 0], [0.13, 0], [0.165, 0.34], [0.178, 0.345], [0.178, 0.36], [0.155, 0.355], [0.122, 0.02], [0, 0.02]], 1.0, 0, 0.12, 20), 0x275f45));
  for (let k = 0; k < 9; k++) kulhad(1.0 + Math.cos(k * 2.4) * 0.07, 0.26 + (k % 3) * 0.02, 0.12 + Math.sin(k * 2.4) * 0.07, k % 2);
  B.add(gloss, paint(lathe([[0, 0], [0.13, 0], [0.15, 0.3], [0.15, 0.31], [0.13, 0.3], [0, 0.26]], -1.0, 0, -0.15, 20), 0x2a5b9c));

  B.build(group, own, { name: 'chai stall' });

  // steam wisps above the kettle
  const steamTex = own.tex(wispTex(9));
  const puffs = [0, 1, 2, 3, 4, 5].map((i) => {
    const m = new THREE.Sprite(own.mat(new THREE.SpriteMaterial({ map: steamTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, rotation: (i % 3 - 1) * 0.3 })));
    group.add(m);
    return m;
  });

  own.obb(world, cx, cz, 0.42, 0.78, yaw, cy, 2.5);

  const mk = (lx, lz, lyaw = 0, ly = 0) => ({ x: f.wx(lx, lz), y: cy + ly, z: f.wz(lx, lz), yaw: yaw + lyaw });
  const park = spot.park ? { x: spot.park.x, y: spot.park.y ?? cy, z: spot.park.z, yaw: spot.park.yaw ?? yaw } : mk(2.8, 2.8, PI / 2);
  const anchors = {
    park,
    counter: mk(0, 0.95, PI),
    hawker: mk(0, -0.75, 0),
    raghuSeat: mk(-0.55, 1.35, PI),
    mamaSeat: mk(0.55, 1.35, PI),
    raghuStand: mk(-0.5, 1.05, PI - 0.15),
    mamaStand: mk(0.45, 1.05, PI + 0.15),
    camCounter: mk(1.85, 2.5, -0.7, 1.48),
    camPair: mk(0, 3.05, 0, 1.48),
    pairFocus: mk(-.025, 1.05, 0, 1.32),
    camWide: mk(3.6, 4.4, -0.8, 1.85),
    camRiver: mk(-2.4, 3.2, 0.6, 1.55),
  };

  // the promenade's own stalls keep off this pitch while the set stands
  const pitch = spot.roadside ? null : { x: cx, z: cz, r: 2.7 };
  if (pitch && world) world.clearStalls = pitch;
  game?.scene?.add(group);
  return {
    group, anchors,
    frame: () => ({ x: cx, y: cy, z: cz, yaw }),
    update(_dt, t = 0) {
      puffs.forEach((s, i) => {
        const k = (t * 0.3 + i / 6) % 1;
        s.position.set((i % 2 ? -0.02 : -0.52) + Math.sin(t * 0.9 + i * 2) * 0.025 * (1 + k), 1.16 + k * 0.42, 0);
        s.scale.set(0.11 + k * 0.17, 0.2 + k * 0.34, 1);
        s.material.opacity = (i % 2 ? 0.26 : 0.4) * Math.sin(PI * k);
      });
    },
    dispose() {
      if (pitch && world?.clearStalls === pitch) world.clearStalls = null;
      group.removeFromParent();
      own.track(group);
      own.dispose();
    },
  };
}
export default buildChaiStall;
