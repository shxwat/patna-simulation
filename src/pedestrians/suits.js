import * as THREE from 'three';
import { insetSkin } from './clothes.js';

// Five of the women came in a T-shirt and jeans, an office skirt or a short frock. On the streets of Patna they wear
// a salwar suit: a kurta to below the knee, slit at the sides and cut on the body underneath, loose trousers and a
// dupatta over both shoulders. Kurta and dupatta are one mesh on the wearer's own skeleton, so the near bodies, the
// instanced ones and the distant cards all get it and it costs one draw.
const SUITED = ['market-shopper', 'office-associate', 'retired-teacher', 'office-administrator', 'patna-shop-worker'];
const COLUMNS = 14, ROWS = 14, ACROSS = 6, EASE = .009;

// One strip of cloth for all of them, read along v: the gold hem, the kurta, the dupatta and its gold edge. The colours
// are inks: clothes.js turns the grey into the person's own colour and the blue into the colour of the salwar.
let strip = null;
function fabric() {
  if (strip) return strip;
  const size = 256, data = new Uint8Array(size * 4 * 4);
  for (let y = 0; y < size; y++) {
    const v = (y + .5) / size, line = v > .024 && v < .03;
    const c = v < .02 || line || v > .965 ? [201, 149, 50] : v < .5 ? [188, 188, 188] : [170, 188, 243];
    for (let x = 0; x < 4; x++) data.set([...c, 255], (y * 4 + x) * 4);
  }
  const map = new THREE.DataTexture(data, 4, size);
  map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.anisotropy = 4;
  map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true;
  return strip = new THREE.MeshStandardMaterial({ name: 'NPC_Suit', map, roughness: .86, side: THREE.DoubleSide, envMapIntensity: .72 });
}

export function dressInSuits(cast) {
  const elder = cast.find((tpl) => tpl.name === 'patna-saree-shopper');
  if (elder) try { wrapSaree(elder.root); } catch (error) { console.warn('[pedestrians] saree left as it was', error.message); }
  for (const tpl of cast) if (SUITED.includes(tpl.name)) {
    try { suit(tpl); } catch (error) { console.warn('[pedestrians] no suit for', tpl.name, error.message); }
  }
}

// Her saree stood open round the waist, the hem of the blouse stuck out over it at the back, and the pallu went through her
// shoulder. The top of the skirt now goes up to the blouse and closes on it, the hem goes inside, and the pallu lies over the shoulder.
function wrapSaree(root) {
  const { smoothstep } = THREE.MathUtils, TURN = 32;
  for (const detail of [1, 2]) {
    const part = {}; root.traverse((m) => { if (m.isSkinnedMesh && m.userData.crowdDetail === detail) part[m.material.name] = m; });
    const blouse = part.NPC_Wardrobe?.geometry, skirt = part.NPC_Saree?.geometry, pallu = part.NPC_Pallu?.geometry; if (!blouse || !skirt || !pallu) continue;
    const shirt = blouse.attributes.position.clone(), wrap = skirt.attributes.position.clone(), sash = pallu.attributes.position.clone();
    // the waist, seen from above
    let zc = 0, n = 0; const waist = [];
    for (let i = 0; i < shirt.count; i++) { const y = shirt.getY(i); if (y > .955 && y < 1.01) { waist.push([shirt.getX(i), shirt.getZ(i)]); zc += shirt.getZ(i); n++; } }
    zc /= n;
    const round = new Float32Array(TURN), turn = (x, z) => (Math.atan2(x, z) / (Math.PI * 2) + 1) % 1 * TURN;
    for (let j = 0; j < TURN; j++) for (const [x, z] of waist) { const off = Math.abs((turn(x, z - zc) - j + TURN * 1.5) % TURN - TURN / 2); if (off < 1.6) round[j] = Math.max(round[j], Math.hypot(x, z - zc)); }
    const girth = (x, z) => { const t = turn(x, z), j = Math.floor(t); return round[j % TURN] + (round[(j + 1) % TURN] - round[j % TURN]) * (t - j); };
    const draw = (at, i, k, ease) => { const x = at.getX(i), z = at.getZ(i) - zc, r = Math.hypot(x, z) || 1, to = 1 + ((girth(x, z) + ease) / r - 1) * k; at.setXYZ(i, x * to, at.getY(i), zc + z * to); };
    for (let i = 0; i < shirt.count; i++) { const k = 1 - smoothstep(shirt.getY(i), .945, .975); if (k && Math.abs(shirt.getX(i)) < .22) draw(shirt, i, k, -.008); }
    for (let i = 0; i < wrap.count; i++) { const y = wrap.getY(i), k = smoothstep(y, .80, .905); if (!k) continue; draw(wrap, i, k, .006); wrap.setY(i, y + .05 * smoothstep(y, .86, .91)); }
    // over the shoulder: outwards from a line through the upper chest
    const body = []; for (let i = 0; i < shirt.count; i++) body.push([shirt.getX(i), shirt.getY(i), shirt.getZ(i)]);
    const { index } = blouse; for (let i = 0; i < index.count; i += 3) { const t = [0, 1, 2].map((k) => body[index.getX(i + k)]); body.push([0, 1, 2].map((k) => (t[0][k] + t[1][k] + t[2][k]) / 3)); }
    let middle = 0, m = 0; for (const [, y, z] of body) if (y > 1.1) { middle += z; m++; } middle /= m;
    const AXIS = 1.12, wide = (detail === 2 ? .035 : .028) ** 2, out = new Float32Array(sash.count);
    for (let i = 0; i < sash.count; i++) {
      const x = sash.getX(i), up = Math.max(0, sash.getY(i) - AXIS), z = sash.getZ(i) - middle, own = Math.hypot(up, z) || 1, dy = up / own, dz = z / own; let far = 0;
      const base = Math.min(sash.getY(i), AXIS);
      for (const p of body) { const px = p[0] - x; if (px * px >= wide) continue; const py = p[1] - base, pz = p[2] - middle, t = py * dy + pz * dz; if (t > far && px * px + (py - t * dy) ** 2 + (pz - t * dz) ** 2 < wide) far = t; }
      out[i] = Math.max(0, far + .010 - own);
      if (out[i] && out[i] < .12) sash.setXYZ(i, x, sash.getY(i) + dy * out[i], sash.getZ(i) + dz * out[i]);
    }
    blouse.setAttribute('position', shirt); skirt.setAttribute('position', wrap); pallu.setAttribute('position', sash);
    skirt.computeVertexNormals(); pallu.computeVertexNormals();
  }
}

// Points as plain numbers x, y, z in a row: every corner of the cloth is measured against all of them.
const flatten = (points) => { const flat = new Float64Array(points.length * 3); points.forEach((p, i) => { flat[i * 3] = p.x; flat[i * 3 + 1] = p.y; flat[i * 3 + 2] = p.z; }); return flat; };

function suit(tpl) {
  const own = [];
  tpl.root.traverse((m) => { if (m.isSkinnedMesh) own.push(m); });
  const compact = own.some((m) => m.userData.crowdDetail === 2);
  const parts = own.filter((m) => m.userData.crowdDetail !== 2 && /^NPC_(Wardrobe|Skin|Trousers)$/.test(m.material.name));
  const top = parts.find((m) => m.material.name === 'NPC_Wardrobe'), { skeleton } = top;
  const named = (name) => skeleton.bones.findIndex((b) => new RegExp('^mixamorig:?' + name + '(_\\d+)?$').test(b.name) || b.name === name);
  const joint = (name) => new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[named(name)].clone().invert()).applyMatrix4(top.bindMatrixInverse);
  const hips = joint('Hips'), knee = joint('LeftLeg'), thigh = joint('LeftUpLeg'), arm = joint('LeftArm'), elbow = joint('LeftForeArm'), neck = joint('Neck');
  const reach = Math.abs(arm.x) + .025;

  // The short sleeve goes on to just above the elbow, on the skin of the arm. Under the shirt that skin steps back; from
  // its cuff on it is the cloth. The cuff itself is drawn in to end under it: the two used to cut through each other in a
  // ragged line, and the arm showed in small holes.
  const along = new THREE.Vector2(Math.abs(elbow.x) - Math.abs(arm.x), elbow.y - arm.y), length = along.length(); along.divideScalar(length);
  const onArm = (x, y) => { const ax = Math.abs(x) - Math.abs(arm.x), ay = y - arm.y; return [ax * along.x + ay * along.y, ax * along.y - ay * along.x]; };
  const { smoothstep } = THREE.MathUtils;
  let cuff = 0;
  { const at = top.geometry.attributes.position; for (let i = 0; i < at.count; i++) { const [d, off] = onArm(at.getX(i), at.getY(i)); if (Math.abs(off) < .1) cuff = Math.max(cuff, d); } }
  const long = cuff > length * .8;   // a shirt that has sleeves to the wrist already
  tpl.clothes = { ...tpl.clothes, sleeve: [Math.abs(arm.x), arm.y, along.x, along.y, long ? 0 : length * .77, arm.z] };
  insetSkin(tpl, { legs: tpl.clothes.leggings ? 0 : 1, shoulders: tpl.name === 'patna-shop-worker' ? 0 : 1 });   // hers: portraits.js
  for (const m of own) {
    const skin = m.material.name === 'NPC_Skin'; if (!skin && (long || m.material.name !== 'NPC_Wardrobe')) continue;
    const { position, normal } = m.geometry.attributes, at = position.clone();
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), z = at.getZ(i), [d, off] = onArm(x, y);
      if (d < length * .1 || Math.abs(off) > .1) continue;
      if (skin) {
        const out = long ? -.008 * smoothstep(d, .1 * length, .3 * length) * (1 - smoothstep(d, cuff - .05, cuff - .02))
          : -.004 * smoothstep(d, .1 * length, .2 * length) + .010 * smoothstep(d, cuff - .034, cuff - .014) - .006 * smoothstep(d, length * .76, length * .84);
        at.setXYZ(i, x + normal.getX(i) * out, y + normal.getY(i) * out, z + normal.getZ(i) * out);
      } else {
        const pull = .16 * smoothstep(d, cuff - .07, cuff - .002); if (!pull) continue;
        const cx = Math.sign(x) * (Math.abs(arm.x) + along.x * d), cy = arm.y + along.y * d;
        at.setXYZ(i, x + (cx - x) * pull, y + (cy - y) * pull, z + (arm.z - z) * pull);
      }
    }
    m.geometry.setAttribute('position', at);
  }

  // high shoes stay under the hem of the salwar
  const heel = joint('LeftFoot');
  for (const m of own) {
    if (m.material.name !== 'NPC_Shoes') continue;
    const at = m.geometry.attributes.position.clone();
    for (let i = 0; i < at.count; i++) {
      const k = .30 * THREE.MathUtils.smoothstep(at.getY(i), heel.y + .005, heel.y + .04), x = Math.sign(at.getX(i)) * Math.abs(heel.x);
      if (k) at.setXYZ(i, at.getX(i) + (x - at.getX(i)) * k, at.getY(i), at.getZ(i) + (heel.z - at.getZ(i)) * k);
    }
    m.geometry.setAttribute('position', at);
  }

  // what the cloth lies on: the body in its rest pose, without the arms
  const points = [];
  for (const m of parts) {
    const { position, skinIndex, skinWeight } = m.geometry.attributes, bone = m.skeleton.bones.map((b) => skeleton.bones.findIndex((o) => o.name === b.name));
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i);
      if (Math.abs(x) > reach || y > neck.y + .05) continue;
      points.push({ x, y, z: position.getZ(i), w: [0, 1, 2, 3].map((k) => [bone[skinIndex.getComponent(i, k)], skinWeight.getComponent(i, k)]).filter(([b, w]) => b >= 0 && w > .001) });
    }
  }
  // The thighs keep a little clear of the kurta that lies on them, most of all where the hip folds.
  for (const m of own) {
    if (!/^NPC_(Wardrobe|Skin|Trousers)$/.test(m.material.name)) continue;
    const { normal } = m.geometry.attributes, at = m.geometry.attributes.position.clone();
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), slim = Math.abs(x) > .3 ? 0 : (.013 + .008 * smoothstep(y, thigh.y - .16, thigh.y - .06)) * smoothstep(y, knee.y + .02, knee.y + .1) * (1 - smoothstep(y, hips.y + .02, hips.y + .1));
      if (slim) at.setXYZ(i, x - normal.getX(i) * slim, y - normal.getY(i) * slim, at.getZ(i) - normal.getZ(i) * slim);
    }
    m.geometry.setAttribute('position', at);
  }

  const arms = new Set(['LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'].map(named)), ribs = named('Spine2');
  const lying = flatten(points);
  const nearest = (x, y, z) => {
    const best = []; let most = Infinity;   // the fourth nearest so far
    for (let i = 0, o = 0; o < lying.length; i++, o += 3) {
      const dx = lying[o] - x, across = dx * dx; if (across >= most) continue;
      const dy = lying[o + 1] - y, dz = lying[o + 2] - z, d = across + dy * dy + dz * dz;
      if (d < most || best.length < 4) { best.push([d, points[i]]); best.sort((a, b) => a[0] - b[0]); if (best.length > 4) best.pop(); if (best.length === 4) most = best[3][0]; }
    }
    const sum = new Map();
    // a raised arm lifts the cloth on the shoulder, not what hangs below it
    const free = .1 + .9 * smoothstep(y, arm.y - .13, arm.y - .04);
    for (const [d, p] of best) for (const [b, w] of p.w) {
      const k = w / Math.max(Math.sqrt(d), .003), held = arms.has(b) ? k * free : k;
      sum.set(b, (sum.get(b) || 0) + held); if (held < k) sum.set(ribs, (sum.get(ribs) || 0) + k - held);
    }
    return [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4);
  };

  const position = [], uv = [], index = [], joints = [], weights = [];
  const put = (x, y, z, u, v, w) => {
    const total = w.reduce((s, [, k]) => s + k, 0) || 1;
    position.push(x, y, z); uv.push(u, v);
    for (let k = 0; k < 4; k++) { joints.push(w[k]?.[0] || 0); weights.push((w[k]?.[1] || 0) / total); }
    return position.length / 3 - 1;
  };
  const quad = (a, b, c, d) => index.push(a, b, c, a, c, d);

  // --- the kurta, from under the bust to a hand below the knee
  const waist = hips.y + .17, hem = knee.y - .07, slit = hips.y - .10, full = thigh.y - .05;
  const torso = points.filter((p) => p.y > full - .05 && p.y < waist + .05);
  const middle = (y) => { let a = 9, b = -9; for (const p of torso) if (Math.abs(p.y - y) < .035) { a = Math.min(a, p.z); b = Math.max(b, p.z); } return (a + b) / 2; };
  // how far the body reaches from its middle at this height, in 48 directions
  const TURN = 48, girth = (y) => {
    const zc = middle(y), r = new Float32Array(TURN);
    for (let j = 0; j < TURN; j++) {
      const a = j / TURN * Math.PI * 2, sx = Math.sin(a), cz = Math.cos(a);
      for (const p of torso) if (Math.abs(p.y - y) < .03) {
        const dx = p.x, dz = p.z - zc, d = dx * sx + dz * cz;
        if (Math.abs(dx * cz - dz * sx) < .045) r[j] = Math.max(r[j], d);
      }
    }
    const smooth = r.map((v, j) => Math.max(v, (v + r[(j + 1) % TURN] + r[(j + TURN - 1) % TURN]) / 3));
    return { zc, r: smooth };
  };
  // a wide salwar fills the cloth over the knees: that cloth has to go all the way with them
  const knees = points.filter((p) => Math.abs(p.y - knee.y) < .04).map((p) => p.z), baggy = Math.max(...knees) - Math.min(...knees) > .17;
  const rings = [];
  for (let i = 0; i <= ROWS; i++) {
    const f = i / ROWS, y = waist + (hem - waist) * f, body = girth(Math.max(y, full)), last = rings[i - 1];
    // cloth hangs from the widest place above it: it never follows the body back in under the hips
    if (last && y < hips.y) { for (let j = 0; j < TURN; j++) body.r[j] = Math.max(body.r[j], last.r[j]); body.zc = last.zc; }
    rings.push({ y, f, ...body });
  }
  for (const back of [0, 1]) {
    let before = null;
    for (const { y, zc, r } of rings) {
      const down = Math.max(0, (hips.y - y) / (hips.y - hem)), open = Math.max(0, (slit - y) / (slit - hem)) * .13, row = [];
      for (let c = 0; c <= COLUMNS; c++) {
        const side = c / COLUMNS * 2 - 1, a = side * (Math.PI / 2 - open) + (back ? Math.PI : 0), at = ((a / (Math.PI * 2) + 2) % 1) * TURN, j = Math.floor(at);
        const own = r[j % TURN] + (r[(j + 1) % TURN] - r[j % TURN]) * (at - j);
        const pleat = Math.sin(a * 9 + .7) * .011 * down + Math.sin(a * 17) * .004 * down;
        const reachOut = own + EASE + down * (back ? .055 : baggy ? .06 : .04) + pleat;
        const x = Math.sin(a) * reachOut, z = zc + Math.cos(a) * reachOut;
        let w;
        if (y > hips.y - .01) w = nearest(x, y, z);
        else {
          // in front it lies on the thighs: following them half way, a lap came through it. The back hangs and swings less.
          const front = smoothstep(z - zc, -.06, .05), swing = THREE.MathUtils.lerp(Math.min(.9, (hips.y - .01 - y) / (hips.y - knee.y)), .95 * smoothstep(hips.y - y, .0, .15) + (baggy ? .05 : -.06) * smoothstep(hips.y - y, .14, .32), front), left = .5 + .47 * THREE.MathUtils.clamp(x / .10, -1, 1), shin = .4 * THREE.MathUtils.clamp((knee.y - y) / .1, 0, 1);
          w = [[named('Hips'), 1 - swing], [named('LeftUpLeg'), swing * left * (1 - shin)], [named('RightUpLeg'), swing * (1 - left) * (1 - shin)],
            left > .5 ? [named('LeftLeg'), swing * left * shin] : [named('RightLeg'), swing * (1 - left) * shin]];
        }
        row.push(put(x, y, z, c / COLUMNS, .5 * (y - hem) / (waist - hem) * .98 + .001, w));
      }
      if (before) for (let c = 0; c < COLUMNS; c++) quad(before[c], row[c], row[c + 1], before[c + 1]);
      before = row;
    }
  }

  // --- the dupatta: from the small of the back over one shoulder, across the chest in a curve and back over the other
  const yoke = arm.y + .015, chest = arm.y - .19, zc = arm.z, sx = Math.abs(arm.x) * .66, WIDTH = .125;
  const path = [];
  const add = (x, y, turn) => path.push({ x, y, turn });   // turn: -90 the back, 0 the top of the shoulder, 90 the chest
  const half = [];
  for (let i = 0; i <= 8; i++) half.push([sx * (.80 + .20 * i / 8), hips.y + .02 + (yoke - .07 - hips.y - .02) * i / 8, -90]);
  for (let i = 1; i < 8; i++) half.push([sx, yoke - .07, -90 + 180 * i / 8]);
  for (let i = 0; i <= 8; i++) { const t = i / 8 * Math.PI / 2; half.push([sx * Math.cos(t), yoke - .07 - (yoke - .07 - chest) * Math.sin(t), 90]); }
  for (const [x, y, turn] of half) add(x, y, turn);
  for (const [x, y, turn] of half.slice(0, -1).reverse()) add(-x, y, turn);
  const heading = (turn) => { const a = turn * Math.PI / 180; return [0, Math.cos(a), Math.sin(a)]; };
  // it lies on the kurta as well as on the body; a finer cloth than the corners of the kurta needs the middles too
  const upper = points.filter((p) => p.y > hips.y - .06);
  for (let i = 0; i < index.length; i += 3) for (const [a, b, c] of [[1, 0, 0], [.5, .5, 0], [0, .5, .5], [.5, 0, .5]]) {
    const at = (k) => a * position[index[i] * 3 + k] + b * position[index[i + 1] * 3 + k] + c * position[index[i + 2] * 3 + k];
    if (at(1) > hips.y - .06) upper.push({ x: at(0), y: at(1), z: at(2) });
  }
  // where a line from the inside of the body leaves it
  let outer = flatten(upper); const surface = (x, y, [, up, out]) => {
    let far = -1;
    for (let o = 0; o < outer.length; o += 3) {
      const dx = outer[o] - x; if (dx * dx >= .032 ** 2) continue;
      const dy = outer[o + 1] - y, dz = outer[o + 2] - zc, t = dy * up + dz * out;
      if (t > far && (dx * dx + (dy - t * up) ** 2 + (dz - t * out) ** 2) < .032 ** 2) far = t;
    }
    return far;
  };
  const spine = path.map(({ x, y, turn }) => { const d = heading(turn), t = Math.max(.03, surface(x, y, d)); return { p: new THREE.Vector3(x, y + t * d[1], zc + t * d[2]), d, x, y }; });
  const rowsOf = spine.map((s, i) => {
    const t = spine[Math.min(i + 1, spine.length - 1)].p.clone().sub(spine[Math.max(i - 1, 0)].p).normalize(), over = t.cross(new THREE.Vector3(...s.d)).normalize();
    return Array.from({ length: ACROSS + 1 }, (_, c) => {
      const k = c / ACROSS - .5, narrow = Math.abs(s.d[1]) > .3 ? .8 : 1, ox = s.x + over.x * k * WIDTH * narrow, oy = s.y + over.y * k * WIDTH * narrow;
      return { ox, oy, d: s.d, t: surface(ox, oy, s.d) };
    });
  });
  // the cloth bridges the hollows, and lies in long folds
  for (let pass = 0; pass < 3; pass++) {
    const was = rowsOf.map((row) => row.map((q) => q.t));
    rowsOf.forEach((row, i) => row.forEach((q, c) => {
      let sum = 0, n = 0;
      for (const [di, dc] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = was[i + di]?.[c + dc]; if (v > 0) { sum += v; n++; } }
      if (n) q.t = Math.max(pass ? q.t : 0, sum / n);
    }));
  }
  let before = null;
  rowsOf.forEach((row, i) => {
    const line = row.map((q, c) => {
      const k = c / ACROSS, lift = .016 + .006 * Math.cos(k * Math.PI * 4 + i * .12), t = q.t + lift;
      const x = q.ox, y = q.oy + t * q.d[1], z = zc + t * q.d[2];
      return put(x, y, z, i / 8, .56 + .43 * Math.abs(k * 2 - 1), nearest(x, y, z));
    });
    if (before) for (let c = 0; c < ACROSS; c++) quad(before[c], before[c + 1], line[c + 1], line[c]);
    before = line;
  });

  // --- long hair lies on the dupatta. It hung half inside the cloth, which came through it in white patches; now it follows
  // the outermost of everything on the back, a finger's width off it, and moves with it.
  const axis = yoke - .07, bend = .12, lowest = hips.y - .06;   // over the shoulder an arc about this height, then straight down
  for (let i = 0; i < position.length; i += 3) if (position[i + 1] > lowest) upper.push({ x: position[i], y: position[i + 1], z: position[i + 2] });
  outer = flatten(upper);   // the cloth counts from here on
  for (const m of own) {
    if (m.material.name !== 'NPC_Hair') continue;
    const { position: from, skinIndex, skinWeight } = m.geometry.attributes, hairBone = m.skeleton.bones.map((b) => skeleton.bones.findIndex((o) => o.name === b.name));
    if (hairBone.some((b, i) => b !== i)) continue;   // its own skeleton: none of them has
    const at = from.clone(), index4 = skinIndex.clone(), weight4 = skinWeight.clone(), WIDE = 13, STEP = .025, spots = new Map();
    const spot = (c, r) => {
      const key = r * WIDE + c; let q = spots.get(key);
      if (!q) {
        const x = (c - 6) * STEP, s = r * STEP, a = Math.min(1, s / bend) * Math.PI / 2, y = axis - Math.max(0, s - bend), d = [0, Math.cos(a), -Math.sin(a)];
        let t = 0; for (const dx of loose ? [-.03, 0, .03] : [0]) t = Math.max(t, surface(x + dx, y, d));
        spots.set(key, q = { t, w: nearest(x, y + t * d[1], zc + t * d[2]) });
      }
      return q;
    };
    const strands = [], half = [];
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), back = zc - at.getZ(i), up = y - axis;
      const far = up > 0 ? Math.hypot(back, up) : back, a = up > 0 ? Math.atan2(back, up) : Math.PI / 2; if (y > neck.y + .05 || a < .15) continue;
      const s = up > 0 ? a / (Math.PI / 2) * bend : bend - up, u = THREE.MathUtils.clamp(x / STEP + 6, 0, WIDE - 1.001), v = Math.max(0, s / STEP), c = Math.floor(u), r = Math.floor(v);
      strands.push({ i, x, y, up, far, a, around: [[c, r, (1 - u + c) * (1 - v + r)], [c + 1, r, (u - c) * (1 - v + r)], [c, r + 1, (1 - u + c) * (v - r)], [c + 1, r + 1, (u - c) * (v - r)]] });
      if (y < axis) half.push(Math.abs(x));
    }
    if (!half.length) continue;
    const loose = Math.max(...half) > .07;   // open hair spans the gap between the two ends of the cloth, a plait lies in it
    // how deep the innermost strands lie, spot by spot: the whole of the hair is lifted by that, and keeps its thickness
    const deep = new Map();
    for (const { far, around } of strands) for (const [c, r] of around) { const key = r * WIDE + c; deep.set(key, Math.min(deep.get(key) ?? 9, far)); }
    for (const { i, x, y, up, far, a, around } of strands) {
      let t = 0, floor = 0; const sum = new Map();
      for (const [cc, rr, k] of around) if (k > 0) { const q = spot(cc, rr); t += q.t * k; floor += deep.get(rr * WIDE + cc) * k; const all = q.w.reduce((n, [, w]) => n + w, 0) || 1; for (const [b, w] of q.w) sum.set(b, (sum.get(b) || 0) + w / all * k); }
      const near = t + .008, to = Math.max(near, far + (loose ? .5 : 1) * THREE.MathUtils.clamp(near - floor, 0, .045)), ease = smoothstep(a, .15, .7);
      const reach = far + (to - far) * ease;
      if (up > 0) at.setXYZ(i, x, axis + Math.cos(a) * reach, zc - Math.sin(a) * reach); else at.setXYZ(i, x, y, zc - reach);
      const held = ease * smoothstep(-y, -(neck.y + .02), -(yoke - .03));
      if (held > 0) {
        const own4 = new Map([...sum].map(([b, w]) => [b, w * held]));
        for (let k = 0; k < 4; k++) { const b = skinIndex.getComponent(i, k), w = skinWeight.getComponent(i, k) * (1 - held); if (w) own4.set(b, (own4.get(b) || 0) + w); }
        const best = [...own4].sort((p, q) => q[1] - p[1]).slice(0, 4), all = best.reduce((n, [, w]) => n + w, 0);
        for (let k = 0; k < 4; k++) { index4.setComponent(i, k, best[k]?.[0] || 0); weight4.setComponent(i, k, best[k] ? best[k][1] / all : 0); }
      }
    }
    const hair = m.geometry = m.geometry.clone();   // a haircut can be shared
    hair.setAttribute('position', at); hair.setAttribute('skinIndex', index4); hair.setAttribute('skinWeight', weight4);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  geometry.setIndex(index); geometry.computeVertexNormals();
  for (const m of own) if (m.material.name === 'NPC_Kurti') m.removeFromParent();
  for (const detail of compact ? [1, 2] : [undefined]) {
    const mesh = new THREE.SkinnedMesh(geometry, fabric());
    mesh.name = 'Salwar suit' + (detail === 2 ? ' compact' : ''); mesh.frustumCulled = false; mesh.castShadow = top.castShadow; mesh.receiveShadow = top.receiveShadow;
    if (detail) { mesh.userData.crowdDetail = detail; mesh.visible = detail === 1; }
    const wearer = own.find((m) => m.userData.crowdDetail === detail && m.material.name === 'NPC_Wardrobe') || top;
    wearer.parent.add(mesh);
    mesh.position.copy(wearer.position); mesh.quaternion.copy(wearer.quaternion); mesh.scale.copy(wearer.scale);
    mesh.bind(wearer.skeleton, wearer.bindMatrix);
  }
}

// The bundled saree lies two or three millimetres off the skin, and the blouse as close under the cloth over it: with every
// step skin came out in chips at the shoulders, the cuffs and the waist. Whatever is covered steps back, the skin right
// under the blouse is left out (a seam that opens now shows the cloth behind it), and the blouse reaches down to the skirt.
export function fitSaree(root) {
  const { smoothstep } = THREE.MathUtils, part = {};
  root.traverse((m) => { if (m.isSkinnedMesh) part[m.material.name.split('.')[0]] ||= m; });
  const skin = part.AvatarBody?.geometry, cloth = part.outfit?.geometry; if (!skin || !cloth) return;
  const step = (geometry, amount) => {   // moves corners along their normals; returns by how much each went in
    const { position, normal } = geometry.attributes, at = position.clone(), went = new Float32Array(at.count);
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), z = at.getZ(i), k = went[i] = amount(Math.abs(x), y, z, x, i);
      if (k) at.setXYZ(i, x - normal.getX(i) * k, y - normal.getY(i) * k, z - normal.getZ(i) * k);
    }
    geometry.setAttribute('position', at);
    return went;
  };
  // in the rest pose: the cuffs are 30 cm out, the neckline lies above 1.2 m and within 10 cm of the middle
  const under = step(skin, (x, y) => .012 * (y < 1.2 ? 1 : smoothstep(x, .09, .108)) * (1 - smoothstep(x, .262, .29)));
  const index = skin.index, keep = [];
  for (let i = 0; i < index.count; i += 3) { const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]; if (t.some((j) => under[j] < .0119)) keep.push(...t); }
  skin.setIndex(keep);

  // the pieces of the outfit: the blouse is two of them, the cloth over it the largest
  const at = cloth.attributes.position, n = at.count, parent = Int32Array.from({ length: n }, (_, i) => i), seen = new Map();
  const top = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let i = 0; i < n; i++) { const key = Math.round(at.getX(i) * 1e4) + ',' + Math.round(at.getY(i) * 1e4) + ',' + Math.round(at.getZ(i) * 1e4); if (seen.has(key)) parent[top(i)] = top(seen.get(key)); else seen.set(key, i); }
  for (let i = 0; i < cloth.index.count; i += 3) { const a = top(cloth.index.getX(i)); parent[top(cloth.index.getX(i + 1))] = a; parent[top(cloth.index.getX(i + 2))] = a; }
  const pieces = new Map();
  for (let i = 0; i < n; i++) { const p = top(i); if (!pieces.has(p)) pieces.set(p, { list: [], low: 9, high: -9 }); const q = pieces.get(p), y = at.getY(i); q.list.push(i); q.low = Math.min(q.low, y); q.high = Math.max(q.high, y); }
  const all = [...pieces.values()], blouse = new Set(all.filter((q) => q.low > .98).flatMap((q) => q.list)), over = all.filter((q) => q.high > 1.25 && q.low < .5).flatMap((q) => q.list);
  const covered = (i) => {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i), { normal } = cloth.attributes, nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
    for (const j of over) {
      const dx = at.getX(j) - x, dy = at.getY(j) - y, dz = at.getZ(j) - z, out = dx * nx + dy * ny + dz * nz;
      if (out > -.012 && out < .03 && dx * dx + dy * dy + dz * dz - out * out < .0009) return true;
    }
    return false;
  };
  step(cloth, (x, y, z, _, i) => blouse.has(i) ? ((y < 1.17 || x > .125) && covered(i) ? .009 : x > .27 ? -.003 : 0) : 0);
  const low = cloth.attributes.position;
  for (const i of blouse) { const y = low.getY(i), down = 1 - smoothstep(y, 1.02, 1.12); if (down && Math.abs(low.getX(i)) < .2) low.setY(i, y - .085 * down); }
}

// The bundled crowd has one woman in a saree and one in a sleeveless office dress. The second is now the first again,
// in maroon with gold flowers.
export function secondSaree(people) {
  for (const tpl of people) if (tpl.name === 'woman_saree') try { fitSaree(tpl.root); } catch (error) { console.warn('[pedestrians] saree left as it was', error.message); }
  const tpl = people.filter((t) => t.name === 'woman_saree')[1];
  tpl?.root.traverse((m) => {
    if (!m.isMesh || !m.material.name.startsWith('outfit') || !m.material.map?.image) return;
    const { image } = m.material.map, canvas = document.createElement('canvas');
    canvas.width = image.width; canvas.height = image.height;
    const pen = canvas.getContext('2d', { willReadFrequently: true });
    pen.drawImage(image, 0, 0);
    const pixels = pen.getImageData(0, 0, canvas.width, canvas.height), { data } = pixels;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      data[i] = Math.min(255, .95 * b + .62 * r); data[i + 1] = .56 * r; data[i + 2] = .46 * g;
    }
    pen.putImageData(pixels, 0, 0);
    const map = m.material.map.clone();
    map.source = new THREE.Source(canvas); map.needsUpdate = true;
    m.material = m.material.clone(); m.material.map = map;
  });
}
