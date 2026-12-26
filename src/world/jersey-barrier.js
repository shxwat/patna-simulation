import * as THREE from 'three';
import { A } from '../core/assets.js';

export const JERSEY_BARRIER_WIDTH = 0.62;

// The packed GLB keeps both paint styles as named nodes. Renderers instance a selected
// node along their own paths; collision and bridge deck geometry remains world-owned.
export const jerseyBarrierSource = (variant = 'yellowBlack') => A.roadBarriers?.[variant] ?? null;

// City separators are never clean: tyre scuffs and road splash low down, dust on the sloped toe, chipped paint and
// runs from the top. Object-space, so every block of a run differs through its own place in the world.
function weather(material) {
  if (material.userData.weathered) return;
  material.userData.weathered = true;
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey?.() || '';
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vJb; varying vec2 vJbW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vJb = position;
        #ifdef USE_INSTANCING
          vJbW = (instanceMatrix * vec4(position, 1.)).xz;
        #else
          vJbW = position.xz;
        #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vJb; varying vec2 vJbW;
        float jbH(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float jbN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
          return mix(mix(jbH(i), jbH(i + vec2(1, 0)), f.x), mix(jbH(i + vec2(0, 1)), jbH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 at = vec2(vJbW.x + vJbW.y, vJbW.x - vJbW.y) * .7071;   // both street directions vary along the run
          float along = at.x + at.y * .37, h = vJb.y;
          float broad = jbN(at * .8), fine = jbN(vec2(along * 9., h * 7.)), grit = jbN(vec2(along * 41., h * 37.));
          vec3 col = diffuseColor.rgb;
          vec3 bare = vec3(.27, .255, .23) * (.8 + .4 * grit);
          float chip = smoothstep(.79, .85, fine * .62 + grit * .22 + broad * .22);
          col = mix(col, bare, chip * .7);
          float run = smoothstep(.55, .85, jbN(vec2(along * 13., h * .9))) * smoothstep(.25, .95, h);
          col *= 1. - run * .30;
          float splash = 1. - smoothstep(.02, .30 + .42 * broad, h + (fine - .5) * .16);
          vec3 dust = vec3(.25, .205, .15) * (.75 + .5 * grit);
          col = mix(col, dust, clamp(.16 + .62 * splash + .14 * broad, 0., .85));
          float scuff = smoothstep(.70, .80, jbN(vec2(along * 1.7, h * 19.))) * smoothstep(.12, .2, h) * (1. - smoothstep(.45, .6, h));
          diffuseColor.rgb = mix(col, vec3(.045), scuff * .55); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = max(roughnessFactor, .82);');
  };
  material.customProgramCacheKey = () => key + '|barrier-worn';
  material.needsUpdate = true;
}

// The city's flyovers carry fifty thousand of these blocks, and the scan spends most of its 56 triangles on end caps
// that the next block hides. Past FAR metres a run is drawn with the same outline in fourteen: the corners it leaves out
// stand less than 4 cm off the line, under half a pixel there.
const FAR = 90, runs = [];
const farBlocks = new Map();
function farBlock(source) {
  if (farBlocks.has(source)) return farBlocks.get(source);
  const line = [[-.31, 0], [-.31, .14], [-.18, .53], [-.12, .94], [.12, .94], [.18, .53], [.31, .14], [.31, 0]];
  const position = [], normal = [], uv = [], index = [];
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1], [x1, y1] = line[i], l = Math.hypot(x1 - x0, y1 - y0), k = position.length / 3;
    position.push(x0, y0, -1, x0, y0, 1, x1, y1, 1, x1, y1, -1);
    for (let j = 0; j < 4; j++) normal.push((y0 - y1) / l, (x1 - x0) / l, 0);
    uv.push(0, 1, 1, 1, 1, 0, 0, 0);
    index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  farBlocks.set(source, g);
  return g;
}

export function updateBarrierDetail(eye) {
  for (const run of runs) {
    const far = run.box.distanceToPoint(eye) > (run.far ? FAR - 8 : FAR);
    if (far !== run.far) { run.far = far; run.mesh.geometry = far ? run.distant : run.full; }
  }
}

// The model winds both end caps the same way, so one of them was culled and the run looked hollow from that end.
function closeCaps(g) {
  if (g.userData.capsClosed) return;
  g.userData.capsClosed = true;
  const I = g.index, P = g.attributes.position, N = g.attributes.normal;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < I.count; i += 3) {
    const x = I.getX(i), y = I.getX(i + 1), z = I.getX(i + 2);
    a.fromBufferAttribute(P, x); b.fromBufferAttribute(P, y).sub(a); c.fromBufferAttribute(P, z).sub(a);
    if (b.cross(c).dot(n.fromBufferAttribute(N, x)) < 0) { I.setX(i + 1, z); I.setX(i + 2, y); }
  }
  I.needsUpdate = true;
}

export function jerseyBarrierMeshes(placements, variant = 'yellowBlack', batchSize = 256) {
  const source = jerseyBarrierSource(variant);
  if (!source || !placements.length) return [];
  closeCaps(source.geometry);
  for (const material of [source.material].flat()) weather(material);
  const meshes = [];
  // Neighbours share a batch, so that a batch is a place: it can be out of view, out of the sun's reach or far away.
  const cell = (p) => { const i = Math.floor(p.x / 200), j = Math.floor(p.z / 200); return i * 4096 + (i & 1 ? -j : j); };
  placements = [...placements].sort((a, b) => cell(a) - cell(b));
  for (let start = 0; start < placements.length; start += batchSize) {
    const subset = placements.slice(start, start + batchSize);
    const mesh = new THREE.InstancedMesh(source.geometry, source.material, subset.length);
    mesh.name = `Jersey barriers (${variant})`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const transform = new THREE.Object3D();
    for (let i = 0; i < subset.length; i++) {
      const p = subset[i];
      transform.position.set(p.x, p.y, p.z);
      transform.rotation.set(p.pitch ?? 0, p.yaw ?? 0, p.roll ?? 0, 'YXZ');
      transform.scale.set(p.scaleX ?? 1, p.scaleY ?? 1, p.scaleZ ?? 0.992);
      transform.updateMatrix();
      mesh.setMatrixAt(i, transform.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere(); mesh.computeBoundingBox();
    runs.push({ mesh, box: mesh.boundingBox, full: source.geometry, distant: farBlock(source.geometry), far: false });
    meshes.push(mesh);
  }
  return meshes;
}

// Fit whole blocks to the actual deck endpoints, including short spans at openings.
export function barrierSpan(out, a, b, width) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const horizontal = Math.hypot(dx, dz);
  if (horizontal < .01) return;
  const length = Math.hypot(horizontal, dy), count = Math.max(1, Math.round(length / 2));
  const yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dy, horizontal);
  for (let i = 0; i < count; i++) {
    const t = (i + .5) / count;
    out.push({ x: a[0] + t * dx, y: a[1] + t * dy, z: a[2] + t * dz,
      yaw, pitch, scaleX: width / JERSEY_BARRIER_WIDTH, scaleZ: length / (2 * count) });
  }
}
