// Story set: Mama ji's two-storey Patna house in Digha (SETS role) for Act 1 Prologue & Epilogue.
// Plaster + exposed-brick facade, compound wall with an open iron gate, paver courtyard, flat roof
// with parapet & water tank, and an outside staircase climbing to the first-floor balcony/door.
// Exposes heightAt(x, z, y) so actors climb the outside steps cleanly, plus all contract anchors.
import { buildChaiStall } from './chai-stall.js';
import * as THREE from 'three';
import { StageLight } from '../lights.js';
import {
  Owned, Batch, box, cyl, rod, rbox, place as putAt, metreUV, canvasTex, glowTex, tint, rng, Frame, LATIN, DEVA,
} from './kit.js';
import { surfaces, SCALE, grimeMaterial, grime, kit, plantMaterial, plant, pot, soil } from './dressing.js';

const PI = Math.PI;
const STEPS = 16;
const STAIR_X0 = 4.65, STAIR_X1 = 5.95, STAIR_Z0 = 5.2, STAIR_Z1 = 1.2, STAIR_Y0 = 0.06, STAIR_Y1 = 3.36;

export async function buildMamaHouse(game, place = {}) {
  const own = new Owned();
  const world = game?.world;
  // Like the police station, keep this enclosed film set above streamed scenery.
  // The ride and the free-roam exit still start on the mapped street below.
  // The set faces east whatever the street below does: the morning sun of its scenes then falls across the yard.
  const cx = place.x ?? 0, cz = place.z ?? 0, yaw = 0;
  const cy = 55;
  const f = new Frame(cx, cy, cz, yaw);

  const group = new THREE.Group();
  group.name = 'story:mama-house';
  f.apply(group);

  const B = new Batch();
  const S = surfaces(own);
  const R = rng(41);
  const plaster = S.plaster(0xf1dfba), accentWall = S.plaster(0xe2b394), trim = S.plaster(0xf4efe2, 1.45);
  const brick = S.brick(0xffe2d2), pavers = S.pavers(), conc = S.concrete();
  const asphalt = S.render(0x7b7774, .95);
  const wood = own.std({ color: 0x5b3820, roughness: .62 }), doorPaint = own.std({ color: 0x1f5a55, roughness: .5 });
  const iron = own.std({ color: 0x23282c, metalness: .55, roughness: .46 });
  const glass = own.std({ color: 0x2a3a42, metalness: .2, roughness: .08, envMapIntensity: 1.3 });
  const dark = own.std({ color: 0x15130f, roughness: 1 });
  const tankMat = own.std({ color: 0x17191c, roughness: .5 }), steel = own.std({ color: 0xc4c8cb, metalness: .85, roughness: .28 });
  const potMat = own.std({ color: 0xa9552f, roughness: .9 }), earth = own.std({ color: 0x3a2a1d, roughness: 1 });
  const curtain = own.std({ color: 0x8a5a48, roughness: .95, side: THREE.DoubleSide }), curtain2 = own.std({ color: 0x6d8580, roughness: .95, side: THREE.DoubleSide });
  const cloth = own.std({ vertexColors: true, roughness: .92, side: THREE.DoubleSide });
  const goods = own.std({ vertexColors: true, roughness: .55 });
  const plastic = own.std({ color: 0xe9e6dc, roughness: .42 }), blue = own.std({ color: 0x1f5fae, roughness: .45 });
  const marigold = own.std({ color: 0xf08a12, roughness: .8 }), marigold2 = own.std({ color: 0xf7b720, roughness: .8 });
  const leaf = own.std({ color: 0x3c6f2a, roughness: .8 }), brass = own.std({ color: 0xb98a3a, metalness: .85, roughness: .3 });
  const rope = own.std({ color: 0xcdb083, roughness: .95, side: THREE.DoubleSide });
  const green = plantMaterial(own), dirty = grimeMaterial(own);
  const K = kit(B, { wood, door: doorPaint, trim, glass, dark, iron, curtain, cloth, marigold, marigold2, leaf, brass, rope, cream: plastic });
  const wall = (mat, w, h, d, x, y, z, k) => B.add(mat, metreUV(box(w, h, d, x, y, z), k));
  const potted = (kind, x, y, z, h = .62, r = .17) => {
    B.add(potMat, pot(x, y, z, r, r * 1.75)); B.add(earth, soil(x, y, z, r, r * 1.75));
    B.add(green, ...plant(kind, x, y + r * 1.45, z, h, R() * 3));
  };

  // ---- ground: yard, forecourt, lane with a drain and worn edges
  wall(conc, 14.8, .4, 14.8, 0, -.15, .5, SCALE.concrete);
  wall(pavers, 14.4, .06, 6.4, 0, .05, 4.6, SCALE.paver);
  wall(pavers, 70, .14, 5.3, 5, -.03, 9.45, SCALE.paver);
  wall(asphalt, 70, .12, 6, 5, -.06, 15.1, .31);
  wall(pavers, 70, .14, 3, 5, -.03, 19.6, SCALE.paver);
  for (const z of [12.04, 18.14]) { wall(conc, 70, .15, .16, 5, -.015, z, SCALE.concrete); }
  // covered drain in front of the compound wall
  for (let x = -29; x < 39; x += 1.02) B.add(conc, metreUV(box(.98, .05, .52, x, .05 + R() * .006, 8.22, (R() - .5) * .02), SCALE.concrete));

  // ---- the lane: lived-in houses over shops
  const washes = [0xeec79b, 0x9fcfc6, 0xe3a9a0, 0xe9dca6, 0xb7c4df].map((color) => S.plaster(color));
  const shutters = [0x3f6f86, 0x7d8b4f, 0x8a4438].map((color) => S.shutter(color));
  const awnings = [0x2d6a52, 0xa93a2c, 0x2a5b93].map((color) => own.std({ color, roughness: .9, side: THREE.DoubleSide }));
  const wares = [0xc8452f, 0xe3a72d, 0x2f79a8, 0x3c8b4c, 0xe9e2cf, 0x8a4a8f, 0xd9733a, 0x1f4f62];
  const boards = ['दीघा मेडिकल हॉल', 'पटना जनरल स्टोर', 'श्री गणेश किराना', 'मोबाइल रिपेयर'].map((name, i) => own.std({
    roughness: .6, map: own.tex(canvasTex(1024, 76, (g) => {
      g.fillStyle = ['#8e2417', '#14524d', '#1d3f78', '#7a1f4a'][i]; g.fillRect(0, 0, 1024, 76);
      g.strokeStyle = 'rgba(255,240,205,.85)'; g.lineWidth = 3; g.strokeRect(6, 6, 1012, 64);
      g.font = `bold 46px ${DEVA}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff3d3'; g.fillText(name, 512, 40);
      g.font = `bold 15px ${LATIN}`; for (const q of [128, 896]) g.fillText('DIGHA  •  PATNA', q, 39);
      for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(30,24,18,${R() * .12})`; g.fillRect(R() * 1024, R() * 76, 2 + R() * 26, 1 + R() * 4); }
    })),
  }));
  // a full jute sack, slumped, its mouth rolled down
  const sack = () => {
    const g = new THREE.LatheGeometry([[0, .0], [.2, .01], [.235, .1], [.225, .3], [.2, .43], [.215, .47], [.19, .5], [.165, .46], [0, .44]].map(([a, b]) => new THREE.Vector2(a, b)), 14), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 1 + .05 * Math.sin(Math.atan2(p.getZ(i), p.getX(i)) * 3 + p.getY(i) * 9); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k * .86); }
    g.computeVertexNormals();
    return g;
  };
  for (const side of [1, -1]) {
    const z = side === 1 ? 6.8 : 20.3, turn = side === 1 ? 0 : PI;
    for (let i = -3; i <= 4; i++) {
      if (side === 1 && !i) continue;
      const x = i * 8 + (side === 1 ? Math.sign(i) * 3.5 : 0), floors = side === -1 && i < 0 ? 2 : (i + 4) % 3 + 2,   // low across the lane, where the morning sun comes from
        tall = floors * 3.1, n = i + 4 + (side === 1 ? 0 : 2);
      const paint = n % 5 === 3 ? brick : washes[n % 5], k = paint === brick ? SCALE.brick : SCALE.plaster, near = Math.abs(x) < 17;
      wall(paint, 7.94, tall, 9, x, tall / 2, z - side * 4.5, k);
      if (paint !== brick) B.add(dirty, grime(7.94, 3.1, x, 1.55, z + side * .012, turn), grime(7.94, 3, x, tall - 1.5, z + side * .012, turn));
      // floor bands and a parapet with a coping
      for (let level = 1; level <= floors; level++) wall(trim, 8, .2, .2, x, level * 3.1 - .05, z + side * .04, SCALE.plaster);
      wall(paint, 8, .78, .2, x, tall + .39, z - side * .08, k); wall(trim, 8.1, .09, .3, x, tall + .82, z - side * .08, SCALE.plaster);
      B.add(tankMat, cyl(.62, .66, 1.2, 20, x - 1.6, tall + 1.05, z - side * 2), cyl(.22, .3, .2, 16, x - 1.6, tall + 1.73, z - side * 2));
      wall(brick, 1.5, .45, 1.5, x - 1.6, tall + .22, z - side * 2, SCALE.brick);
      B.add(iron, cyl(.03, .03, tall, 8, x + side * 3.8, tall / 2, z + side * .08));
      for (let level = 1; level < floors; level++) {
        const y = level * 3.1;
        wall(conc, 7.9, .14, 1.12, x, y + .03, z + side * .52, SCALE.concrete);
        wall(trim, 7.96, .17, .06, x, y + .03, z + side * 1.1, SCALE.plaster);
        B.add(iron, box(7.85, .045, .05, x, y + 1, z + side * 1.05), box(7.85, .03, .03, x, y + .18, z + side * 1.05));
        for (let q = -16; q <= 16; q++) B.add(iron, cyl(.011, .011, .84, 5, x + q * .24, y + .58, z + side * 1.05));
        K.window(x - side * 2.35, y + 1.5, z, 1.25, 1.3, { ry: turn, curtain: (i + level) % 2 ? curtain : curtain2, grille: near, open: near ? .8 : 0, shade: near });
        K.window(x + side * 2.35, y + 1.5, z, 1.25, 1.3, { ry: turn, curtain: (i + level) % 2 ? curtain2 : curtain, grille: near, open: near ? .5 : 0, shade: near });
        const f = K.frame(x, y + .1, z, turn);
        f.box(wood, 1.02, 2.2, .1, 0, 1.1, .02); f.box(doorPaint, .43, 2.05, .05, -.23, 1.06, .07); f.box(doorPaint, .43, 2.05, .05, .23, 1.06, .07);
        if (near) {
          const line = (from, to, items) => K.washing(f.at(from, 1.42, .92), f.at(to, 1.42, .92), items);
          if ((i + level) % 2) line(-3.6, .1, [[0xe9e4d8, .62, .74], [0x9f2b3c, .82, 1.1], [0x2f5d86, .55, .68], [0xe0b44c, .5, .62]]);
          potted(['pink', 'broad', 'clump'][(i + 9) % 3], ...f.at(3.4, 0, .74), .58, .14); potted('rose', ...f.at(2.9, 0, .76), .46, .12);
          // a split unit with its pipe
          f.add(plastic, rbox(.78, .55, .28, .03, 3), 1.05, .32, .9); f.cyl(iron, .2, .2, .02, 20, .95, .32, 1.045, PI / 2); f.cyl(dark, .18, .18, .01, 20, .95, .32, 1.058, PI / 2);
        }
      }
      // ground floor: two shops, one open and one shut, under a painted board
      for (const dx of [-1.92, 1.92]) {
        const f = K.frame(x + dx, 0, z, turn);
        for (const px of [-1.78, 1.78]) f.box(trim, .2, 2.72, .18, px, 1.36, .07);
        if ((dx > 0) === !!(i % 2)) {
          f.box(dark, 3.36, 2.5, .05, 0, 1.3, .03);
          f.box(wood, 3.3, .9, .5, 0, .5, .36); f.box(steel, 3.4, .035, .6, 0, .965, .38);
          for (let row = 0; row < 3; row++) {
            f.box(wood, 3.3, .03, .26, 0, 1.3 + row * .42, .17);
            for (let q = 0; q < 17; q++) {
              const hex = wares[(q * 5 + row * 3 + n) % wares.length], h = .13 + ((q * 7 + row * 5 + n) % 6) * .03, gx = -1.52 + q * .19;
              if (q % 4 === 1) { const [X, Y, Z] = f.at(gx, 1.315 + row * .42 + h / 2, .17); B.add(goods, tint(cyl(.05, .05, h, 10, X, Y, Z), hex)); }
              else { const [X, Y, Z] = f.at(gx, 1.315 + row * .42 + h / 2, .17); B.add(goods, tint(box(.14, h, .12, X, Y, Z, turn), hex)); }
            }
          }
          // jars on the counter, strips of sachets from the lintel
          for (let q = 0; q < 6; q++) { const [X, Y, Z] = f.at(-1.3 + q * .28, 1.09, .5); B.add(goods, tint(cyl(.075, .08, .2, 12, X, Y, Z), wares[(q + n) % 8]), tint(cyl(.08, .08, .035, 12, X, Y + .115, Z), 0xb5342c)); }
          for (let q = 0; q < 9; q++) for (let r = 0; r < 6; r++) { const [X, Y, Z] = f.at(-1.5 + q * .13, 2.2 - r * .105, .52); B.add(goods, tint(box(.1, .098, .008, X, Y, Z, turn + (R() - .5) * .3), wares[(q * 3 + n) % 8])); }
          // sacks at the foot of the counter
          for (let q = 0; q < 3; q++) { f.add(rope, sack(), .75 + q * .46, 0, .84, (R() - .5) * .08, (R() - .5) * .1, R() * 3); }
          f.add(awnings[n % 3], new THREE.PlaneGeometry(3.7, 1.25, 12, 1).rotateX(-PI / 2), 0, 2.27, .8, .2);
          for (const px of [-1.75, 1.75]) f.rod(iron, [px, 2.14, 1.4], [px, 2.42, .08], .012);
        } else {
          f.add(shutters[n % 3], metreUV(new THREE.BoxGeometry(3.36, 2.44, .05), SCALE.shutter), 0, 1.24, .05);
          f.box(iron, 3.4, .1, .08, 0, .07, .07); f.box(steel, .2, .06, .03, 0, .2, .1); f.box(iron, 3.5, .3, .26, 0, 2.55, .1);
        }
      }
      B.add(boards[(i + 4) % 4], box(7.3, .54, .07, x, 2.76, z + side * .24, turn));
      B.add(iron, box(7.4, .035, .1, x, 3.045, z + side * .24), box(7.4, .035, .1, x, 2.475, z + side * .24));
    }
  }
  for (const x of [-28, 39]) {
    const inward = -Math.sign(x), turn = inward * PI / 2;
    wall(washes[2], 2, 10, 25, x, 5, 14, SCALE.plaster);
    B.add(dirty, grime(25, 3.4, x + inward * 1.012, 1.7, 14, turn));
    for (const z of [8, 11, 14, 17, 20]) {
      K.door(x + inward, 0, z, 1.5, 2.3, { ry: turn });
      for (const y of [4.7, 7.8]) K.window(x + inward, y, z, 1.3, 1.5, { ry: turn, grille: false, open: 0, curtain: z % 2 ? curtain : curtain2 });
    }
    wall(conc, 1.1, .2, 16, x + inward * 1.45, 3, 14, SCALE.concrete);
  }
  // poles, a transformer's worth of slack wires and the drops to the houses
  for (const x of [-22, -10, 2, 14, 26, 38]) {
    B.add(conc, cyl(.09, .14, 7.4, 10, x, 3.7, 17.7));
    B.add(iron, box(.08, .09, 1.5, x, 6.7, 17.7), box(.07, .07, .9, x, 6.2, 17.7));
    for (const dz of [-.66, -.3, .3, .66]) B.add(plastic, cyl(.03, .04, .11, 8, x, 6.8, 17.7 + dz));
    B.add(iron, rod([x, 5.9, 17.7], [x, 6.15, 16.4], .025)); B.add(plastic, box(.16, .07, .5, x, 6.15, 16.25, 0, -.12));
    for (let q = 0; q < 2; q++) { const end = [x + (q ? 3.1 : -2.4), 5.9 + q * .4, q ? 7 : 20.2]; for (let j = 0; j < 8; j++) { const w = (u) => [x + (end[0] - x) * u, 6.3 + (end[1] - 6.3) * u - .55 * Math.sin(u * PI), 17.7 + (end[2] - 17.7) * u]; B.add(tankMat, rod(w(j / 8), w((j + 1) / 8), .009, 4)); } }
    B.add(tankMat, putAt(new THREE.TorusGeometry(.24, .014, 5, 22), x + .1, 5.5, 17.55, 0, PI / 2), putAt(new THREE.TorusGeometry(.21, .012, 5, 22), x + .13, 5.45, 17.5, 0, PI / 2 + .2));
    if (x === 38) continue;
    for (const dz of [-.66, -.3, .3, .66]) for (let k = 0; k < 8; k++) {
      const wire = (j) => [x + 1.5 * j, 6.87 - (.42 + .1 * dz) * Math.sin(j * PI / 8), 17.7 + dz];
      B.add(tankMat, rod(wire(k), wire(k + 1), .01, 4));
    }
  }

  // ---- the house
  wall(conc, 9.8, .18, 8.2, -.5, .08, -2.5, SCALE.concrete);
  wall(trim, 6, .16, 1.5, -.5, .08, 2.2, SCALE.plaster);
  B.add(brick, metreUV(box(6.04, .1, 1.54, -.5, .03, 2.2), SCALE.brick));
  wall(plaster, 9.2, 3.2, 7.6, -.5, 1.76, -2.5, SCALE.plaster);
  // a dark red wainscot with a white line, painted up to the sills
  const dado = S.plaster(0x8d3a2c, 1.3);
  wall(dado, 9.24, .78, 7.64, -.5, .55, -2.5, SCALE.plaster); wall(trim, 9.27, .05, 7.67, -.5, .96, -2.5, SCALE.plaster);
  B.add(dirty, grime(9.2, 3, -.5, 1.68, 1.325), grime(8.8, 3, -.5, 4.9, 1.112), grime(7.6, 3.1, 4.13, 1.7, -2.5, PI / 2));
  for (const sx of [-5.08, 4.08]) for (const sz of [-6.28, 1.28]) {
    wall(trim, .34, 3.2, .34, sx, 1.76, sz, SCALE.plaster); wall(trim, .42, .14, .42, sx, 3.06, sz, SCALE.plaster);
  }
  K.door(-1, .16, 1.3, 1.15, 2.1, { garland: true });
  K.window(-3.3, 1.72, 1.3, 1.3, 1.15, { curtain: curtain2, open: .9 }); K.window(1.9, 1.72, 1.3, 1.3, 1.15, { open: .7 });
  // shubh-labh tiles beside the door, a bulb over it, bell push, electric meter with its pipe
  const tile = (text, bg) => own.std({ roughness: .35, map: own.tex(canvasTex(128, 128, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#f6d37a'; g.lineWidth = 6; g.strokeRect(7, 7, 114, 114);
    g.fillStyle = '#fff2c9'; g.textAlign = 'center'; g.font = `bold 46px ${DEVA}`; g.fillText(text, 64, 80);
  })) });
  B.add(tile('शुभ', '#9c1f1a'), box(.2, .2, .02, -1.86, 1.85, 1.33)); B.add(tile('लाभ', '#9c1f1a'), box(.2, .2, .02, -.14, 1.85, 1.33));
  const bulb = own.basic({ color: new THREE.Color(1.5, 1.25, .9) });
  B.add(plastic, cyl(.05, .05, .05, 12, -1, 2.68, 1.36, PI / 2)); B.add(bulb, new THREE.SphereGeometry(.05, 12, 10).translate(-1, 2.63, 1.44));
  B.add(plastic, rbox(.34, .46, .14, .02, 3).translate(3.25, 1.95, 1.39)); B.add(dark, box(.22, .12, .01, 3.25, 2.06, 1.465)); B.add(glass, box(.26, .2, .012, 3.25, 2.04, 1.462));
  B.add(plastic, cyl(.016, .016, 1.1, 8, 3.25, 2.74, 1.36), cyl(.016, .016, .95, 8, 3.16, 1.25, 1.36));
  for (const vx of [-3.3, .3, 2.3]) {
    wall(trim, .28, 3.06, .28, vx, 1.7, 2.7, SCALE.plaster); wall(dado, .32, .7, .32, vx, .5, 2.7, SCALE.plaster); wall(trim, .4, .12, .4, vx, 3.1, 2.7, SCALE.plaster);
  }
  // veranda ceiling beam and the slab with its white edge
  wall(conc, 11.6, .2, 9.6, .3, 3.29, -1.9, SCALE.concrete);
  wall(trim, 11.72, .24, .1, .3, 3.3, 2.92, SCALE.plaster); wall(trim, .1, .24, 9.6, -5.53, 3.3, -1.9, SCALE.plaster);
  B.add(dirty, grime(11.7, .24, .3, 3.3, 2.975, 0, 3));
  wall(accentWall, 8.8, 3.1, 7.2, -.5, 4.91, -2.5, SCALE.plaster);
  for (const sx of [-4.9, 3.9]) wall(trim, .26, 3.1, .26, sx, 4.91, 1.1, SCALE.plaster);
  K.door(1.6, 3.4, 1.1, 1.05, 2.1); K.window(-3.1, 4.98, 1.1, 1.25, 1.2, { open: .8 }); K.window(-.75, 4.98, 1.1, 1.25, 1.2, { curtain: curtain2, open: .4 });
  // balcony railing: bars with a ring in every other bay
  B.add(iron, box(11.2, .05, .055, .3, 4.3, 2.84), box(11.2, .03, .03, .3, 3.5, 2.84), box(11.2, .025, .03, .3, 4.1, 2.84));
  B.add(iron, box(.05, .05, 2.4, -5.25, 4.3, 1.65), box(.05, .05, 2.4, 5.88, 4.3, 1.65));
  for (let bx = -5.25, q = 0; bx <= 5.85; bx += .2, q++) {
    B.add(iron, cyl(.011, .011, .92, 6, bx, 3.84, 2.84));
    if (q % 2) B.add(iron, putAt(new THREE.TorusGeometry(.085, .009, 5, 16), bx + .1, 4.2, 2.84));
  }
  for (let bz = .5; bz <= 2.8; bz += .2) B.add(iron, cyl(.011, .011, .92, 6, -5.25, 3.84, bz), cyl(.011, .011, .92, 6, 5.88, 3.84, bz));
  K.washing([-5.1, 5.35, 2.5], [-1.1, 5.35, 2.5], [[0xf1ece0, .85, 1.15], [0x244f7c, .6, .75], [0xb7323f, 1.05, 1.35], [0xe7dfc8, .55, .8]]);
  for (const [kind, x] of [['pink', -4.7], ['broad', -2], ['rose', .1], ['oleander', 3.1]]) potted(kind, x, 3.42, 2.55, .56, .14);
  // roof
  wall(conc, 9.4, .24, 7.8, -.5, 6.56, -2.5, SCALE.concrete);
  for (const [w, d, x, z] of [[9.4, .22, -.5, 1.29], [9.4, .22, -.5, -6.29], [.22, 7.8, -5.09, -2.5], [.22, 7.8, 4.09, -2.5]]) {
    wall(accentWall, w, .8, d, x, 7.06, z, SCALE.plaster); wall(trim, w + .1, .09, d + .1, x, 7.5, z, SCALE.plaster);
  }
  B.add(dirty, grime(9.4, .9, -.5, 7.05, 1.406));
  wall(brick, 1.3, .6, 1.3, -2.6, 6.98, -3.8, SCALE.brick);
  B.add(tankMat, cyl(.56, .6, 1.25, 24, -2.6, 7.9, -3.8), cyl(.2, .3, .2, 16, -2.6, 8.62, -3.8));
  for (const y of [7.5, 7.85, 8.2]) B.add(tankMat, putAt(new THREE.TorusGeometry(.585, .02, 5, 26), -2.6, y, -3.8, PI / 2));
  // rainwater and supply pipes down the corner
  B.add(plastic, cyl(.045, .045, 6.3, 10, -4.72, 3.3, 1.45)); B.add(steel, cyl(.017, .017, 6.2, 8, -4.58, 3.3, 1.4));
  for (const y of [.9, 2.6, 4.6]) B.add(iron, box(.3, .03, .03, -4.65, y, 1.42));

  // ---- outside staircase with a soffit, tiled treads and a railing
  const sxMid = (STAIR_X0 + STAIR_X1) / 2, sxW = STAIR_X1 - STAIR_X0;
  for (let i = 0; i < STEPS; i++) {
    const t0 = i / STEPS, t1 = (i + 1) / STEPS;
    const z = STAIR_Z0 + (STAIR_Z1 - STAIR_Z0) * (t0 + t1) / 2;
    const h = STAIR_Y0 + (STAIR_Y1 - STAIR_Y0) * t1;
    const dz = Math.abs(STAIR_Z1 - STAIR_Z0) / STEPS + .02;
    wall(plaster, sxW, h - .03, dz, sxMid, (h - .03) / 2, z, SCALE.plaster);
    wall(dado, sxW + .05, .035, dz + .03, sxMid, h - .016, z + .012, SCALE.plaster);
  }
  B.add(dirty, grime(4, 1.5, STAIR_X0 - .008, .75, 3.2, -PI / 2));
  wall(conc, sxW, .24, 1.4, sxMid, 3.24, .55, SCALE.concrete);
  for (const rx of [STAIR_X0 + .04, STAIR_X1 - .05]) {
    B.add(iron, rod([rx, STAIR_Y0 + .95, STAIR_Z0], [rx, STAIR_Y1 + .92, STAIR_Z1], .022), rod([rx, STAIR_Y0 + .5, STAIR_Z0], [rx, STAIR_Y1 + .48, STAIR_Z1], .012));
    for (let i = 0; i <= STEPS; i += 2) {
      const k = i / STEPS, pz = STAIR_Z0 + (STAIR_Z1 - STAIR_Z0) * k, py = STAIR_Y0 + (STAIR_Y1 - STAIR_Y0) * k;
      B.add(iron, cyl(.013, .013, .95, 6, rx, py + .47, pz));
    }
  }

  // ---- compound wall: plastered brick, coping, worn plaster showing the brick, glass on top
  for (const [wx, ww] of [[-4.4, 5.8], [4.4, 5.8]]) {
    wall(plaster, ww, 1.55, .26, wx, .8, 7.6, SCALE.plaster); wall(trim, ww + .06, .1, .36, wx, 1.62, 7.6, SCALE.plaster);
    wall(dado, ww, .42, .29, wx, .22, 7.6, SCALE.plaster);
    B.add(dirty, grime(ww, 1.55, wx, .8, 7.765), grime(ww, 1.55, wx, .8, 7.435, PI));
  }
  for (const wx of [-7.2, 7.2]) {
    wall(plaster, .26, 1.55, 14.8, wx, .8, .2, SCALE.plaster); wall(trim, .36, .1, 14.8, wx, 1.62, .2, SCALE.plaster);
    B.add(dirty, grime(14.8, 1.55, wx - Math.sign(wx) * .137, .8, .2, -Math.sign(wx) * PI / 2));
  }
  for (const [x, y, w, h] of [[-5.9, .95, .9, .5], [5.2, 1.1, .7, .36], [-3, .62, .55, .3]]) {
    // spalled patches, ragged by overlapping pieces
    for (let q = 0; q < 5; q++) B.add(brick, metreUV(box(w * (.35 + R() * .4), h * (.4 + R() * .5), .012, x + (R() - .5) * w * .6, y + (R() - .5) * h * .5, 7.735, 0, 0, (R() - .5) * .5), SCALE.brick));
  }
  for (const px of [-1.55, 1.55]) {
    wall(trim, .46, 2.05, .46, px, 1.05, 7.6, SCALE.plaster); wall(dado, .5, .55, .5, px, .3, 7.6, SCALE.plaster);
    wall(trim, .6, .12, .6, px, 2.12, 7.6, SCALE.plaster); B.add(plastic, new THREE.SphereGeometry(.13, 16, 12).translate(px, 2.31, 7.6));
    B.add(iron, cyl(.05, .07, .06, 12, px, 2.2, 7.6));
    B.add(dirty, grime(.46, 1.9, px, 1, 7.836));
  }
  // marble nameplate, letter box
  const signTex = own.tex(canvasTex(512, 192, (g) => {
    g.fillStyle = '#efe9dd'; g.fillRect(0, 0, 512, 192);
    for (let k = 0; k < 26; k++) { g.strokeStyle = `rgba(120,110,100,${.05 + R() * .1})`; g.lineWidth = 1 + R() * 3; g.beginPath(); g.moveTo(R() * 512, 0); g.bezierCurveTo(R() * 512, 60, R() * 512, 120, R() * 512, 192); g.stroke(); }
    g.strokeStyle = '#5c2314'; g.lineWidth = 7; g.strokeRect(12, 12, 488, 168);
    g.fillStyle = '#2c1e16'; g.textAlign = 'center'; g.font = `bold 62px ${DEVA}`; g.fillText('शर्मा निवास', 256, 92);
    g.fillStyle = '#6c4936'; g.font = `bold 26px ${LATIN}`; g.fillText('DIGHA  •  PATNA', 256, 146);
  }));
  B.add(own.std({ map: signTex, roughness: .28 }), box(.78, .29, .03, 2.28, 1.2, 7.75));
  B.add(own.std({ color: 0xa3231b, roughness: .45 }), rbox(.24, .32, .12, .02, 2).translate(-2.1, 1.25, 7.79)); B.add(dark, box(.16, .02, .01, -2.1, 1.33, 7.856));

  // open iron gate leaves, swung inward so that people walk straight through
  for (const side of [-1, 1]) {
    const gx = side * 1.47, angle = -side * .16;
    B.add(doorPaint, box(.035, .64, 1.34, gx, .45, 6.86, angle));
    for (const y of [.14, .78, 1.57]) B.add(iron, box(.05, .05, 1.38, gx, y, 6.86, angle));
    for (let j = -5; j <= 5; j++) {
      const dz = j * .132, x = gx + dz * Math.sin(angle), z = 6.86 + dz * Math.cos(angle);
      B.add(iron, cyl(.012, .012, 1, 6, x, 1.24, z), new THREE.ConeGeometry(.024, .09, 6).translate(x, 1.77, z));
      if (j % 2) B.add(brass, new THREE.SphereGeometry(.022, 8, 6).translate(x, 1.18, z));
    }
  }

  // ---- the yard: tulsi on its stand, tap and buckets, cot, chairs, plants
  {
    const x = 5.9, z = 6.5;
    wall(dado, .62, .1, .62, x, .13, z, SCALE.plaster); wall(trim, .48, .62, .48, x, .47, z, SCALE.plaster); wall(dado, .6, .08, .6, x, .81, z, SCALE.plaster);
    B.add(potMat, pot(x, .85, z, .19, .26)); B.add(earth, soil(x, .85, z, .19, .26)); B.add(green, ...plant('clump', x, 1.04, z, .62, .4, 5));
    B.add(marigold, ...[0, 1, 2, 3, 4, 5, 6].map((q) => new THREE.IcosahedronGeometry(.026, 1).translate(x - .2 + q * .066, .74 - .05 * Math.sin(q / 6 * PI), z + .255)));
  }
  B.add(steel, cyl(.018, .018, .95, 8, -6.75, .55, 5.7), rod([-6.75, 1, 5.7], [-6.55, .98, 5.7], .015), cyl(.02, .024, .08, 8, -6.52, .95, 5.7));
  wall(conc, .95, .09, .95, -6.6, .11, 5.7, SCALE.concrete);
  K.bucket(blue, -6.52, .15, 5.72); K.bucket(steel, -6.62, .15, 6.12, .12);
  B.add(own.std({ color: 0xc23b2c, roughness: .4 }), cyl(.065, .05, .11, 14, -6.3, .2, 6.05));
  K.charpai(-6.25, .08, 3.2); B.add(cloth, tint(rbox(.52, .09, .34, .04, 3).translate(-6.25, .55, 2.5), 0xd8cfbc), tint(box(.8, .012, .9, -6.25, .49, 3.5), 0x9b2f3a));
  K.plasticChair(plastic, 3.3, .16, 2.25, -.5); K.plasticChair(plastic, -4.5, .16, 2.35, .5);
  for (const [kind, x, z, h, y] of [['broad', -2.35, 3.15, .85, .08], ['pink', .05, 3.12, .8, .08], ['clump', 2.9, 3.15, .7, .08], ['oleander', -6.7, 7, 1.25, .08], ['rose', 6.7, 4.9, .7, .08], ['broad', 6.72, 5.45, .8, .08], ['hang', -3.3, 2.7, 0, 0]])
    if (h) potted(kind, x, y, z, h, .15 + h * .04);
  // doormat and the household's slippers
  B.add(rope, box(.75, .02, .45, -1, .175, 1.85));
  for (const [x, z, a, hex] of [[-.25, 1.75, .1, 0x3b2a1e], [-.13, 1.78, .2, 0x3b2a1e], [.05, 1.72, -.1, 0xa82b46], [.16, 1.72, 0, 0xa82b46]]) B.add(cloth, tint(rbox(.09, .022, .25, .01, 2).applyMatrix4(new THREE.Matrix4().makeRotationY(a)).translate(x, .172, z), hex));
  B.add(wood, cyl(.014, .014, 1.15, 6, 3.9, .7, 1.42, -.08)); B.add(rope, cyl(.045, .11, .42, 10, 3.9, .3, 1.47, -.08));

  // The lane and the yard lie in the shade of a low sun: light comes back from the walls and the ground.
  const bounce = new StageLight(0xffe6c4, 15, 9);
  bounce.position.set(1.2, 3.65, 5.3);
  group.add(bounce);
  B.build(group, own, { name: 'mama house' });

  // ---- OBB colliders (walls & compound wall, leaving gate & stairs open) ----
  const addObb = (lx, lz, hw, hl, ly0 = 0, h = 4) => {
    own.obb(world, f.wx(lx, lz), f.wz(lx, lz), hw, hl, yaw, cy + ly0, h);
  };
  addObb(-0.5, -2.5, 4.7, 3.9, 0, 7.2);   // main house block
  addObb(-4.4, 7.6, 2.9, 0.2, 0, 1.8);    // compound wall left
  addObb(4.4, 7.6, 2.9, 0.2, 0, 1.8);     // compound wall right

  // ---- walk height query for actors climbing stairs & veranda ----
  function heightAt(wx, wz, _y) {
    const [lx, lz] = f.toLocal(wx, wz);
    if (lz >= 7.8 && lz <= 18.1) return cy + (lz < 12.1 ? .04 : 0);
    if (lx < -7.5 || lx > 7.5 || lz < -7.0 || lz > 10.5) return null;
    if (lx >= STAIR_X0 - 0.15 && lx <= STAIR_X1 + 0.15 && lz <= STAIR_Z0 + 0.25 && lz >= 0.0) {
      if (lz <= STAIR_Z1) return cy + STAIR_Y1;
      const t = (STAIR_Z0 - lz) / (STAIR_Z0 - STAIR_Z1);
      return cy + STAIR_Y0 + (STAIR_Y1 - STAIR_Y0) * Math.max(0, Math.min(1, t));
    }
    if (lx >= -5.3 && lx <= 5.95 && lz >= -0.2 && lz <= 2.9 && (_y == null || _y > cy + 2.2)) return cy + STAIR_Y1;
    if (lx >= -4.0 && lx <= 3.0 && lz >= 1.3 && lz <= 3.0) return cy + 0.16;
    if (lz <= 8.5) return cy + 0.08;
    return null;
  }

  const mk = (lx, ly, lz, lyaw = 0) => ({ x: f.wx(lx, lz), y: cy + ly, z: f.wz(lx, lz), yaw: yaw + lyaw });
  const anchors = {
    autoDrop: mk(19, 0, 13.55, -PI / 2),
    tapri: mk(18, .04, 8.65),
    cigaretteSpot: mk(2.1, 0.05, 8.9, PI + 0.4),
    gate: mk(0.0, 0.08, 7.6, PI),
    gateInside: mk(0.0, 0.08, 6.1, 0),
    stairsBottom: mk(5.3, STAIR_Y0, 5.45, PI),
    stairsMid: mk(5.3, (STAIR_Y0 + STAIR_Y1) / 2, 3.2, PI),
    stairsTop: mk(5.3, STAIR_Y1, 0.85, -PI / 2),
    upperDoor: mk(1.6, STAIR_Y1, 1.3, 0),
    mamaDoor: mk(-1.0, 0.16, 1.55, 0),
    mamaStart: mk(-0.8, 0.16, 2.2, 0),
    raghuSideReveal: mk(3.6, 0.08, 5.8, -PI / 2),
    greeting: mk(0, .08, 4.57),
    hugSpot: mk(0.0, 0.08, 5.4, 0),
    bulletPark: mk(-3.8, 0.08, 4.7, 0.45),
    camStreet: mk(4.4, 1.65, 13.4, -0.5),
    camGate: mk(2.8, 1.65, 10.2, -0.45),
    camStairs: mk(2.1, 2.2, 5.8, -0.8),
    camHug: mk(2.4, 1.48, 5.9, -0.7),
  };

  // Soft contact in the shaded lane and under the balcony. Keep all feet
  // in one batch, including the vendor, even with sun shadows out of range.
  const shade = new THREE.InstancedMesh(
    own.geo(new THREE.PlaneGeometry(.44, .62).rotateX(-PI / 2)),
    own.basic({ map: own.tex(glowTex()), color: 0x1b120e, transparent: true, opacity: .74, depthWrite: false }),
    6,
  );
  shade.count = 0;
  shade.frustumCulled = false;
  group.add(shade);
  const sole = new THREE.Vector3(), stamp = new THREE.Matrix4();
  const feet = ['LeftFoot', 'RightFoot'];
  function groundShadows(actors) {
    shade.count = 0;
    for (const actor of actors.values()) {
      if (actor.hidden || actor.seated || actor.y < cy || shade.count + 2 > shade.instanceMatrix.count) continue;
      for (const name of feet) {
        const bone = actor.body.bone(name);
        if (!bone) continue;
        bone.getWorldPosition(sole);
        const y = heightAt(sole.x, sole.z, sole.y);
        if (y == null || sole.y - y > .36) continue;
        const [x, z] = f.toLocal(sole.x, sole.z);
        const angle = actor.yaw - yaw;
        stamp.makeRotationY(angle);
        stamp.setPosition(x + .055 * Math.sin(angle), y - cy + .006, z + .055 * Math.cos(angle));
        shade.setMatrixAt(shade.count++, stamp);
      }
    }
    shade.instanceMatrix.needsUpdate = true;
  }

  let stall;
  game?.scene?.add(group);
  return {
    group, anchors, heightAt, groundShadows,
    vehicleSurface: {
      heightAt: (x,z) => heightAt(x,z,cy) ?? cy,
      driveSurfaceAt: (x,z) => heightAt(x,z,cy) ?? cy,
    },
    frame: () => ({ x: cx, y: cy, z: cz, yaw }),
    async openTapri() {
      stall ??= await buildChaiStall(game, { counter: anchors.tapri, roadside: true });
      return stall.anchors;
    },
    update(dt, t) { stall?.update(dt, t); },
    dispose() {
      stall?.dispose();
      group.removeFromParent();
      own.track(group);
      own.dispose();
    },
  };
}
export default buildMamaHouse;
