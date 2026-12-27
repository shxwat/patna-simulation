import * as THREE from 'three';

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
  for (const tpl of cast) if (SUITED.includes(tpl.name)) {
    try { suit(tpl); } catch (error) { console.warn('[pedestrians] no suit for', tpl.name, error.message); }
  }
}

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

  // the short sleeve goes on to the elbow, on the skin of the arm
  const along = new THREE.Vector2(Math.abs(elbow.x) - Math.abs(arm.x), elbow.y - arm.y), length = along.length(); along.divideScalar(length);
  tpl.clothes = { ...tpl.clothes, sleeve: [Math.abs(arm.x), arm.y, along.x, along.y, length * .96] };
  for (const m of own) {
    if (m.material.name !== 'NPC_Skin') continue;
    const { position, normal } = m.geometry.attributes, at = position.clone();
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i), ax = Math.abs(x) - Math.abs(arm.x), ay = y - arm.y, d = ax * along.x + ay * along.y;
      if (d < length * .3 || d > length * .955 || Math.abs(ax * along.y - ay * along.x) > .1) continue;
      at.setXYZ(i, x + normal.getX(i) * .006, y + normal.getY(i) * .006, at.getZ(i) + normal.getZ(i) * .006);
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
  const nearest = (x, y, z) => {
    const best = [];
    for (const p of points) {
      const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2;
      if (best.length < 4 || d < best[3][0]) { best.push([d, p]); best.sort((a, b) => a[0] - b[0]); if (best.length > 4) best.pop(); }
    }
    const sum = new Map();
    for (const [d, p] of best) for (const [b, w] of p.w) sum.set(b, (sum.get(b) || 0) + w / Math.max(Math.sqrt(d), .003));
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
        const reachOut = own + EASE + down * .055 + pleat;
        const x = Math.sin(a) * reachOut, z = zc + Math.cos(a) * reachOut;
        let w;
        if (y > hips.y - .01) w = nearest(x, y, z);
        else {
          const swing = Math.min(.9, (hips.y - .01 - y) / (hips.y - knee.y)), left = .5 + .47 * THREE.MathUtils.clamp(x / .10, -1, 1), shin = .4 * THREE.MathUtils.clamp((knee.y - y) / .1, 0, 1);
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
  const surface = (x, y, d) => {
    let far = -1;
    for (const p of upper) {
      const dx = p.x - x, dy = p.y - y, dz = p.z - zc, t = dy * d[1] + dz * d[2];
      if (t > far && (dx * dx + (dy - t * d[1]) ** 2 + (dz - t * d[2]) ** 2) < .032 ** 2) far = t;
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

// The bundled crowd has one woman in a saree and one in a sleeveless office dress. The second is now the first again,
// in maroon with gold flowers.
export function secondSaree(people) {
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
