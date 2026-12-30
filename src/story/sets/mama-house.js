// Story set: Mama ji's two-storey Patna house in Digha (SETS role) for Act 1 Prologue & Epilogue.
// Plaster + exposed-brick facade, compound wall with an open iron gate, paver courtyard, flat roof
// with parapet & water tank, and an outside staircase climbing to the first-floor balcony/door.
// Exposes heightAt(x, z, y) so actors climb the outside steps cleanly, plus all contract anchors.
import { buildChaiStall } from './chai-stall.js';
import * as THREE from 'three';
import {
  Owned, Batch, box, cyl, rod, metreUV, canvasTex, glowTex, Frame, LATIN, DEVA,
} from './kit.js';

const PI = Math.PI;
const STEPS = 16;
const STAIR_X0 = 4.65, STAIR_X1 = 5.95, STAIR_Z0 = 5.2, STAIR_Z1 = 1.2, STAIR_Y0 = 0.06, STAIR_Y1 = 3.36;

export async function buildMamaHouse(game, place = {}) {
  const own = new Owned();
  const world = game?.world;
  // Like the police station, keep this enclosed film set above streamed scenery.
  // The ride and the free-roam exit still start on the mapped street below.
  const cx = place.x ?? 0, cz = place.z ?? 0, yaw = place.yaw ?? 0;
  const cy = 55;
  const f = new Frame(cx, cy, cz, yaw);

  const group = new THREE.Group();
  group.name = 'story:mama-house';
  f.apply(group);

  const B = new Batch();
  const plasterTex = own.shared('assets/tex/beige_wall_001_diff.jpg');
  const brickTex = own.shared('assets/tex/brick_pavement_02_diff.jpg');
  const paverTex = own.shared('assets/tex/concrete_pavers_02_diff.jpg');
  const concTex = own.shared('assets/tex/brushed_concrete_diff.jpg');

  const plaster = own.std({ map: plasterTex, color: 0xe6d6bc, roughness: 0.88 });
  const accentWall = own.std({ map: plasterTex, color: 0xd5b08a, roughness: 0.86 });
  const brick = own.std({ map: brickTex, color: 0x9f543b, roughness: 0.92 });
  const pavers = own.std({ map: paverTex, color: 0xbcb6aa, roughness: 0.9 });
  const conc = own.std({ map: concTex, color: 0x9e9a92, roughness: 0.9 });
  const wood = own.std({ color: 0x56361e, roughness: 0.78 });
  const iron = own.std({ color: 0x22262b, metalness: 0.68, roughness: 0.42 });
  const glass = own.std({ color: 0x2c4252, metalness: 0.3, roughness: 0.15, envMapIntensity: 1.2 });
  const tankMat = own.std({ color: 0x1a1c20, roughness: 0.45 });
  const potMat = own.std({ color: 0xa65836, roughness: 0.86 });
  const leafMat = own.std({ color: 0x3b6e28, roughness: 0.85 });

  // ---- plinth & courtyard pavers (skirt extends below lowest corner so nothing floats) ----
  const skirt = 0.4;
  B.add(conc, metreUV(box(14.8, skirt, 14.8, 0, -skirt / 2 + 0.05, 0.5), 0.5));
  B.add(pavers, metreUV(box(14.4, 0.06, 6.4, 0, 0.05, 4.6), 0.6));     // yard
  // Level forecourt for the arrival, bags, auto and tea stall.
  B.add(pavers, metreUV(box(70, .14, 5.3, 5, -.03, 9.45), .6));
  const asphalt = own.std({ map: concTex, color: 0x615c59, roughness: .96 });
  B.add(asphalt, metreUV(box(70, .12, 6, 5, -.06, 15.1), .5));
  B.add(pavers, metreUV(box(70, .14, 3, 5, -.03, 19.6), .6));
  // Street-facing shops, balconies and rooftop tanks along the walk from the corner.
  const washes = [0xe6bd94, 0xa7c6bd, 0xd2a6a1, 0xc2b294].map(color =>
    own.std({map: plasterTex, color, roughness: .93}));
  for (const side of [1, -1]) {
    const z = side === 1 ? 6.8 : 20.3;
    for (let i = -3; i <= 4; i++) {
      if (side === 1 && !i) continue;
      const x = i * 8 + (side === 1 ? Math.sign(i) * 3.5 : 0), floors = (i + 4) % 3 + 2;
      const wall = washes[(i + 5 + side) % 4];
      B.add(wall, metreUV(box(7.96, floors*3.1, 9, x, floors*1.55, z-side*4.5), .38));
      B.add(tankMat, cyl(.68,.68,1.38,16,x-1.6,floors*3.1+.69,z-side*2));
      B.add(brick, metreUV(box(8,.65,.23,x,floors*3.1+.325,z),.6));
      for (let level=1; level<floors; level++) {
        const y = level*3.1;
        B.add(conc, metreUV(box(8,.19,1.1,x,y,z+side*.49),.6));
        B.add(iron, box(7.85,.06,.05,x,y+.99,z+side));
        for(let k=-9;k<=9;k++) B.add(iron,box(.03,.94,.03,x+k*.42,y+.53,z+side));
        for (const dx of [-2.35,0,2.35]) {
          B.add(wood, box(1.48,1.72,.12,x+dx,y+1.42,z));
          B.add(glass, box(1.31,1.52,.13,x+dx,y+1.42,z+side*.06));
          B.add(iron, box(.05,1.56,.06,x+dx,y+1.42,z+side*.14));
        }
      }
      for(const dx of [-1.88,1.88]) {
        if ((dx > 0) === !!(i % 2)) {
          const front = z + side * .24;
          B.add(wood, box(3.45, 2.55, .14, x+dx, 1.28, z));
          B.add(wall, box(3.4, .87, .57, x+dx, .48, front));
          B.add(wood, box(3.5, .07, .65, x+dx, .93, front));
          for (let row = 0; row < 3; row++) {
            const y = 1.04 + row * .44;
            B.add(conc, box(3.24, .04, .23, x+dx, y, front));
            for (let k = 0; k < 10; k++) {
              const h = .16 + ((k * 3 + row + i + 4) % 5) * .04;
              B.add([potMat, plaster, leafMat, accentWall, glass][(k + row * 2 + i + 5) % 5],
                box(.24, h, .16, x+dx-1.4+k*.31, y+.02+h/2, front));
            }
          }
          B.add(leafMat, box(3.6, .08, .94, x+dx, 2.37, z+side*.48, 0, side*.16));
          continue;
        }
        B.add(iron,box(3.45,2.55,.12,x+dx,1.28,z));
        for(let j=0;j<18;j++) B.add(tankMat, box(3.4,.025,.045,x+dx,.14+j*.132,z+side*.075));
      }
      const board = own.tex(canvasTex(768,80,g=>{
        g.fillStyle = i%2 ? '#762617' : '#175350';g.fillRect(0,0,768,80);
        g.font = 'bold 46px '+DEVA;g.textAlign='center';g.fillStyle='#fff4d2';
        g.fillText(['दीघा मेडिकल हॉल','पटना जनरल स्टोर','श्री गणेश किराना','मोबाइल रिपेयर'][(i+4)%4],384,57);
      }));
      B.add(own.std({map:board}),box(7.4,.71,.1,x,2.68,z+side*.16));
    }
  }
  for (const x of [-28, 39]) {
    const inward = -Math.sign(x);
    B.add(washes[2], metreUV(box(2, 10, 25, x, 5, 14), .4));
    for (const z of [8, 11, 14, 17, 20]) {
      B.add(iron, box(.18, 2.6, 2.7, x+inward, 1.3, z));
      for (const y of [4.7, 7.8]) {
        B.add(wood, box(.12, 1.9, 1.68, x+inward, y, z));
        B.add(glass, box(.12, 1.68, 1.5, x+inward*1.06, y, z));
        B.add(conc, box(.63, .14, 2, x+inward*1.25, y+1, z));
      }
    }
    B.add(conc, box(1.1, .2, 16, x+inward*1.45, 3, 14));
  }
  for(const x of [-22,-10,2,14,26,38]) {
    B.add(conc,cyl(.09,.14,7,8,x,3.5,17.7));
    B.add(iron,box(.08,.09,1.32,x,6.65,17.7));
    if(x===38) continue;
    for(const dz of [-.53,0,.53]) for(let k=0;k<6;k++){
      const wire = j => [x+2*j,6.73-.48*Math.sin(j*PI/6),17.7+dz];
      B.add(tankMat,rod(wire(k),wire(k+1),.014));
    }
  }
  B.add(conc, metreUV(box(9.8, 0.18, 8.2, -0.5, 0.08, -2.5), 0.5));    // house plinth
  B.add(conc, metreUV(box(6.0, 0.16, 1.5, -0.5, 0.08, 2.2), 0.5));     // front veranda

  // ---- ground floor (y = 0.16 .. 3.36) ----
  B.add(plaster, metreUV(box(9.2, 3.2, 7.6, -0.5, 1.76, -2.5), 0.35));
  B.add(brick, metreUV(box(9.28, 0.85, 7.68, -0.5, 0.58, -2.5), 0.7)); // brick dado
  // corner pilasters
  for (const sx of [-5.08, 4.08]) for (const sz of [-6.28, 1.28]) {
    B.add(brick, metreUV(box(0.32, 3.2, 0.32, sx, 1.76, sz), 0.8));
  }
  // ground floor front door & veranda windows
  B.add(wood, box(1.15, 2.15, 0.12, -1.0, 1.24, 1.32));
  B.add(iron, box(1.3, 2.22, 0.06, -1.0, 1.27, 1.3));
  for (const wx of [-3.3, 1.9]) {
    B.add(wood, box(1.35, 1.15, 0.12, wx, 1.65, 1.32));
    B.add(glass, box(1.15, 0.95, 0.14, wx, 1.65, 1.33));
    for (let k = -2; k <= 2; k++) B.add(iron, cyl(0.01, 0.01, 1.1, 6, wx + k * 0.24, 1.65, 1.39));
    B.add(conc, box(1.6, 0.1, 0.48, wx, 2.32, 1.52)); // chajja sunshade
  }
  // veranda pillars
  for (const vx of [-3.3, 0.3, 2.3]) B.add(plaster, metreUV(box(0.26, 3.18, 0.26, vx, 1.75, 2.7), 0.6));

  // ---- first floor slab, balcony & upper storey (y = 3.36 .. 6.56) ----
  B.add(conc, metreUV(box(11.6, 0.26, 9.6, 0.3, 3.28, -1.9), 0.45));   // floor slab + balcony + stair landing
  B.add(accentWall, metreUV(box(8.8, 3.1, 7.2, -0.5, 4.91, -2.5), 0.35));
  B.add(wood, box(1.12, 2.1, 0.12, 1.6, 4.46, 1.12));                   // first-floor door
  for (const wx of [-3.1, -0.6]) {
    B.add(wood, box(1.3, 1.15, 0.12, wx, 4.92, 1.12));
    B.add(glass, box(1.1, 0.95, 0.14, wx, 4.92, 1.13));
    B.add(conc, box(1.55, 0.1, 0.48, wx, 5.58, 1.32));
  }
  // balcony iron railing along front & east landing
  B.add(iron, box(11.2, 0.05, 0.05, 0.3, 4.28, 2.84));
  B.add(iron, box(0.05, 0.05, 2.4, -5.25, 4.28, 1.65));
  B.add(iron, box(0.05, 0.05, 2.4, 5.88, 4.28, 1.65));
  for (let bx = -5.2; bx <= 5.8; bx += 0.36) B.add(iron, box(0.025, 0.9, 0.025, bx, 3.82, 2.84));

  // ---- flat roof, parapet & water tank ----
  B.add(conc, metreUV(box(9.4, 0.24, 7.8, -0.5, 6.56, -2.5), 0.45));
  B.add(brick,
    metreUV(box(9.4, 0.86, 0.22, -0.5, 7.1, 1.29), 0.7),
    metreUV(box(9.4, 0.86, 0.22, -0.5, 7.1, -6.29), 0.7),
    metreUV(box(0.22, 0.86, 7.8, -5.09, 7.1, -2.5), 0.7),
    metreUV(box(0.22, 0.86, 7.8, 4.09, 7.1, -2.5), 0.7),
  );
  // black water tank on brick stand
  B.add(brick, box(1.3, 0.45, 1.3, -2.6, 6.88, -3.8));
  B.add(tankMat, cyl(0.58, 0.58, 1.25, 16, -2.6, 7.72, -3.8));
  B.add(tankMat, cyl(0.22, 0.22, 0.14, 12, -2.6, 8.38, -3.8));

  // ---- outside staircase (east side, climbing from yard z=5.2 up to landing z=1.2) ----
  const sxMid = (STAIR_X0 + STAIR_X1) / 2, sxW = STAIR_X1 - STAIR_X0;
  for (let i = 0; i < STEPS; i++) {
    const t0 = i / STEPS, t1 = (i + 1) / STEPS;
    const z = STAIR_Z0 + (STAIR_Z1 - STAIR_Z0) * (t0 + t1) / 2;
    const h = STAIR_Y0 + (STAIR_Y1 - STAIR_Y0) * t1;
    const dz = Math.abs(STAIR_Z1 - STAIR_Z0) / STEPS + 0.02;
    B.add(conc, metreUV(box(sxW, h, dz, sxMid, h / 2, z), 0.8));
  }
  // landing bridge from top step to balcony + handrail
  B.add(conc, metreUV(box(sxW, 0.24, 1.4, sxMid, 3.24, 0.55), 0.7));
  B.add(iron, rod([STAIR_X1 - 0.05, STAIR_Y0 + 0.92, STAIR_Z0], [STAIR_X1 - 0.05, STAIR_Y1 + 0.92, STAIR_Z1], 0.022));
  for (let i = 0; i <= 4; i++) {
    const k = i / 4;
    const pz = STAIR_Z0 + (STAIR_Z1 - STAIR_Z0) * k, py = STAIR_Y0 + (STAIR_Y1 - STAIR_Y0) * k;
    B.add(iron, cyl(0.02, 0.02, 0.95, 6, STAIR_X1 - 0.05, py + 0.47, pz));
  }

  // ---- compound wall & open double iron gate (z = 7.6, gate gap x in [-1.5, 1.5]) ----
  for (const [wx, ww] of [[-4.4, 5.8], [4.4, 5.8]]) {
    B.add(plaster, metreUV(box(ww, 1.55, 0.26, wx, 0.8, 7.6), 0.5));
    B.add(brick, metreUV(box(ww + 0.06, 0.14, 0.34, wx, 1.62, 7.6), 0.8));
  }
  for (const wx of [-7.2, 7.2]) {
    B.add(plaster, metreUV(box(0.26, 1.55, 14.8, wx, 0.8, 0.2), 0.5));
  }
  for (const px of [-1.55, 1.55]) {
    B.add(plaster, metreUV(box(0.45, 2.05, 0.45, px, 1.05, 7.6), 0.6));
    B.add(brick, box(0.54, 0.14, 0.54, px, 2.12, 7.6));
  }
  // gate nameplate: "राजेश निवास • DIGHA"
  const signTex = own.tex(canvasTex(256, 96, (g) => {
    g.fillStyle = '#f6efe2'; g.fillRect(0, 0, 256, 96);
    g.strokeStyle = '#7e2f1b'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 86);
    g.fillStyle = '#2c1e16'; g.font = `bold 24px ${DEVA}`; g.textAlign = 'center'; g.fillText('शर्मा निवास', 128, 42);
    g.fillStyle = '#6c4936'; g.font = `bold 14px ${LATIN}`; g.fillText('DIGHA • PATNA', 128, 70);
  }));
  B.add(own.std({ map: signTex, roughness: 0.65 }), box(0.75, 0.28, 0.04, 2.25, 1.38, 7.75));

  // open iron gate leaves (swung inward so actors walk straight through)
  for (const side of [-1, 1]) {
    const gx = side * 1.47, angle = -side * .16;
    B.add(iron, box(.05, .64, 1.38, gx, .45, 6.86, angle));
    for (const y of [.81, 1.57]) B.add(iron, box(.06, .06, 1.38, gx, y, 6.86, angle));
    for (let j = -5; j <= 5; j++) {
      const dz = j * .132;
      B.add(iron, box(.035, .96, .035, gx+dz*Math.sin(angle), 1.22, 6.86+dz*Math.cos(angle), angle));
    }
  }

  // potted plants by the veranda
  for (const px of [-2.3, 0.1, 2.8]) {
    B.add(potMat, cyl(0.22, 0.15, 0.36, 10, px, 0.24, 3.05));
    B.add(leafMat, new THREE.DodecahedronGeometry(0.28, 0).translate(px, 0.56, 3.05));
  }

  // Fill under the balcony where the lane and yard face away from the sun.
  const bounce = new THREE.PointLight(0xffe6c4, 15, 9);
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
