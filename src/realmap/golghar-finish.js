// The skin of the Golghar and its lawn. The model's shell is ten straight courses, which show as corners on the
// skyline, and its plaster is one even brown; the real granary is a continuous curve of old lime plaster, patched in
// paler lifts, with black monsoon growth running down from the crown and from under the stairs.
import * as THREE from 'three';
import { NOISE_GLSL, splatMaterial } from '../render/ground-pbr.js';

// The shell's (radius, height) courses, as in tools/blender/build_patna_park_landmarks.py.
const PROFILE = [[17.65, 0], [17.35, .64], [17.18, 2.5], [16.93, 6], [16.17, 10.3], [15.04, 14.7], [13.1, 19], [10.7, 22.8], [7.44, 25.6], [3.9, 27.5], [1.35, 28.6]];

function courses(geometry) {
  // Read the profile back from the mesh, so a rebuilt model keeps its own shape.
  const p = geometry.attributes.position, rows = new Map();
  for (let i = 0; i < p.count; i++) {
    const y = Math.round(p.getY(i) * 100) / 100;
    rows.set(y, Math.max(rows.get(y) || 0, Math.hypot(p.getX(i), p.getZ(i))));
  }
  const found = [...rows].sort((a, b) => a[0] - b[0]).map(([y, r]) => [r, y]);
  return found.length > 5 ? found : PROFILE;
}

export function smoothShell(source) {
  const rows = courses(source), foot = rows[0], start = rows[1];
  const curve = new THREE.CatmullRomCurve3(rows.slice(1).map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal');
  const line = [foot, start, ...curve.getPoints(44).slice(1).map((v) => [v.x, v.y])];
  const around = 192, top = rows[rows.length - 1][1], position = [], normal = [], uv = [], index = [];
  line.forEach(([r, y], j) => {
    const [r0, y0] = line[Math.max(0, j - 1)], [r1, y1] = line[Math.min(line.length - 1, j + 1)], len = Math.hypot(r1 - r0, y1 - y0);
    const out = (y1 - y0) / len, up = (r0 - r1) / len;
    for (let i = 0; i <= around; i++) {
      const a = i / around * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      position.push(c * r, y, s * r); normal.push(c * out, up, s * out); uv.push(i / around, y / Math.max(29, top));
      if (j && i) { const k = j * (around + 1) + i, b = k - around - 1; index.push(b - 1, k - 1, k, b - 1, k, b); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export function weatherDome(material) {
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey?.() || '';
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDome;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDome = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDome; float domeRough;\n' + NOISE_GLSL)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        {
          float turn = atan(vDome.z, vDome.x), h = vDome.y;
          // Work round the shell in metres at the foot. sin/cos keep the noise continuous across the seam of atan.
          vec2 ring = vec2(cos(turn), sin(turn));
          float px = length(fwidth(vDome));
          float near = 1. - smoothstep(.02, .09, px);
          vec3 col = diffuseColor.rgb;
          float tone = dot(col, vec3(.3, .59, .11));
          col = mix(col, vec3(tone) * vec3(1.16, 1.0, .82), .42) * 1.22;             // sun-bleached lime over brick
          float broad = gFbm(ring * 5.3 + h * .11), mid = gFbm(ring * 17. + vec2(h * .55, h * .31));
          col *= .80 + .42 * broad;
          // paler repair lifts with soft trowelled edges
          float wander = h + (gNoise(ring * 11. + 3.) - .5) * 1.1;
          float lift = floor(wander / 1.45), patchy = gNoise(vec2(turn * 4.2 + lift * 7.7, lift * 3.1));
          float repair = smoothstep(.56, .78, patchy * .66 + mid * .46);
          col = mix(col, vec3(.40, .315, .225), repair * .34);
          // lines between the day's lifts of plaster
          float seam = abs(fract(wander / 1.45) - .5) * 1.45;
          col *= 1. - .16 * near * smoothstep(.70, .725, seam) * smoothstep(.35, .6, mid);
          // spalled plaster: the brick courses come through
          float spall = smoothstep(.70, .76, gFbm(ring * 33. + h * 1.3)) * near;
          float course = smoothstep(.012 + px, .0, abs(fract(h / .078) - .5) * .078 - .027);
          col = mix(col, vec3(.235, .118, .072) * (.8 + .5 * course), spall * .72);
          // black growth: long runs from the crown, shorter ones lower down, a damp foot
          float strand = gNoise(vec2(turn * 34., h * .10)) * .62 + gNoise(vec2(turn * 97., h * .23 + 5.)) * .38;
          float reach = gNoise(vec2(turn * 6.5, 2.));
          float crown = smoothstep(9. + 13. * reach, 28.5, h);
          float runs = smoothstep(.50 - .24 * crown, .80 - .16 * crown, strand) * (.34 + .66 * crown);
          col = mix(col, col * vec3(.30, .30, .27), clamp(runs * .78, 0., .8));
          float foot = 1. - smoothstep(.7, 2.0 + 2.4 * reach, h);
          col = mix(col, col * vec3(.50, .50, .42), foot * (.35 + .45 * mid));
          diffuseColor.rgb = col;
          domeRough = clamp(.90 + .08 * runs, 0., 1.);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = domeRough;');
  };
  material.customProgramCacheKey = () => key + '|golghar-dome';
  material.needsUpdate = true;
}

// A watered lawn that thins to trodden earth at the rim, where it meets the park's open ground.
export function domeLawn() {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  return splatMaterial(m, {
    key: 'golghar-lawn', vdecl: 'varying vec3 vLawn;', fdecl: 'varying vec3 vLawn;', vertex: 'vLawn = position;',
    weights: `
      vec2 p = vGW.xz;
      float rim = smoothstep(26., 34., length(vLawn.xz) + (gFbm(p * .4) - .5) * 9.);
      float worn = smoothstep(.56, .74, gFbm(p * .19 + 23.));
      float tuft = smoothstep(.25, .7, gFbm(p * .8 + 2.));
      w1.y = (1.25 - .8 * rim) * (1. - .75 * worn) * (.55 + .6 * tuft);
      w1.w = .25 + .35 * rim * tuft;
      w0.x = .12 + .75 * worn + .55 * rim;
      w0.y = .25 * rim * worn;`,
  });
}

// The planter kerb round the terrace. The model's ring is unbroken, so visitors walked through it: open it where the
// garden paths arrive and before the two doors, close the cut ends with posts, and make the rest solid.
const RING = 25.1, OPENING = 1.75;
export function openRing(model, W, cx, cz, y) {
  const doors = [-.48, -3.04, .5, 1.75], gaps = [];
  for (const road of W.streets) for (let i = 1; i < road.pts.length; i++) {
    const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i];
    const a = Math.hypot(ax - cx, az - cz), b = Math.hypot(bx - cx, bz - cz);
    if ((a > RING) === (b > RING)) continue;
    const t = (RING - a) / (b - a); gaps.push(Math.atan2(az + (bz - az) * t - cz, ax + (bx - ax) * t - cx));
  }
  const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  for (const d of doors) if (!gaps.some((g) => turn(g, d) < .5)) gaps.push(d);
  const STEP = Math.PI * 2 / 96, cut = (k) => gaps.some((g) => turn((k + .5) * STEP, g) * RING < OPENING);
  model.updateMatrixWorld(true);
  const v = new THREE.Vector3(), toModel = model.matrixWorld.clone().invert();
  let trim = null;
  model.traverse((o) => {
    if (!o.isMesh || !/^(planter_wall|sandstone_trim)$/.test(o.material.name)) return;
    if (o.material.name === 'sandstone_trim') trim = o.material;
    const g = o.geometry, p = g.attributes.position, idx = g.index, local = toModel.clone().multiply(o.matrixWorld), keep = [];
    for (let i = 0; i < idx.count; i += 3) {
      let x = 0, z = 0, h = 0;
      for (let c = 0; c < 3; c++) { v.fromBufferAttribute(p, idx.getX(i + c)).applyMatrix4(local); x += v.x / 3; z += v.z / 3; h += v.y / 3; }
      const r = Math.hypot(x, z), k = Math.floor(((Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2)) / STEP);
      if (r > 24 && r < 26.2 && h < .8 && cut(k)) continue;
      keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
    }
    g.setIndex(keep);
  });
  const posts = [];
  for (let k = 0; k < 96; k++) if (!cut(k)) {
    for (const [side, edge] of [[k - 1, k], [k + 1, k + 1]]) if (cut((side + 96) % 96)) posts.push(edge * STEP);
  }
  // collision: up to four of the ring's 96 sides to a box
  for (let k = 0; k < 96;) {
    if (cut(k)) { k++; continue; }
    let n = 1; while (n < 4 && k + n < 96 && !cut(k + n)) n++;
    const a = (k + n / 2) * STEP, half = Math.sin(n * STEP / 2) * 25.4;
    W.addOBB(cx + Math.cos(a) * 25.05, cz + Math.sin(a) * 25.05, .36, half, -a, y - .2, .95);
    k += n;
  }
  if (posts.length) {
    const post = new THREE.InstancedMesh(new THREE.BoxGeometry(.86, 1.02, .42).translate(0, .4, 0), new THREE.MeshStandardMaterial({ color: 0xb99b78, map: trim?.map ?? null, roughness: .92 }), posts.length), o = new THREE.Object3D();
    posts.forEach((a, i) => { o.position.set(cx + Math.cos(a) * RING, y, cz + Math.sin(a) * RING); o.rotation.y = -a; o.updateMatrix(); post.setMatrixAt(i, o.matrix); });
    post.castShadow = post.receiveShadow = true; post.name = 'Golghar terrace posts'; post.computeBoundingSphere();
    model.parent.add(post);
  }
}
