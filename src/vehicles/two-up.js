import * as THREE from 'three';
import { FarCrowd } from '../people/people-far.js';
import { Avatar } from '../people/people.js';
import { orientHand } from '../people/avatar.js';
import { poseHand } from '../people/hand-pose.js';
import { getBones, reach } from '../people/rig.js';
import { portraitFor } from '../pedestrians/portraits.js';
import { applyWardrobe } from '../pedestrians/cast.js';
import { clothOf, lowerOf, SKIN_TONE, undyed } from '../pedestrians/clothes.js';
import { A } from '../core/asset-registry.js';
import { helmetOf, helmetShape, wearHelmet } from '../core/occupants.js';
import { bikes } from './bike-specs.js';
import { BikeReturn } from './bike-return.js';
import { layDown } from './fallen-bike.js';

// The people on the two-wheelers of the traffic: one or two on each bike, drawn from the city's own cast. Everybody
// is posed once per bike model on their own skeleton, and the poses go into a small texture that all instances of that
// person share, the way the distant crowd is drawn. Close by they wear their full bodies, further off a light one
// that costs a single draw per person. Whoever is drawn is on record as v.rider and v.pillion:
// { who, palette, helmet, scale, x, y, z, yaw }, with `who` an index into A.templates.

const { clamp, smoothstep } = THREE.MathUtils;
const TWO_UP = .4;            // share of the two-wheelers with a pillion (an estimate for Patna, not a count)
const LADY_DRIVES = .35;      // scooters with a woman at the bars
const HELMETS = { rider: .6, pillion: .12 };
const HELMET_COLOURS = [0x202125, 0x202125, 0x2b2d33, 0x7d1b1b, 0x1d3463, 0xb9bcc0, 0x5a5d62, 0x443427];

// In order of how often they are met. The first list needs the pedestrian cast, the second is always there.
const MEN = ['riverfront-walker', 'neighbourhood-parent', 'snack-vendor', 'tea-vendor', 'office-commuter', 'retired-clerk'];
const LADIES = ['market-shopper', 'office-associate', 'office-administrator'];
const OLDER_LADIES = ['patna-saree-shopper', 'retired-teacher'];
const PASSENGERS = ['patna-clerk', 'patna-vendor', 'patna-shop-worker'];   // only inside the vehicles: seat-crew.js
const SAREE = /saree/;
const BASE_MEN = [3, 0, 5], BASE_LADIES = [2];

// Contact points in the bike's own space, metres. The four road bikes have theirs in bike-specs.js.
const SCOOTER = { hip: .855, z: -.14, bar: [.283, 1.025, .300], ankle: [.121, .389, .105], pitch: .04, scooter: true };
const CRUISER = { hip: .856, z: -.17, bar: [.307, 1.04, .232], ankle: [.205, .344, -.064], pitch: .12 };
const seats = new Map();
function seatOf(variant) {
  if (seats.has(variant)) return seats.get(variant);
  const own = bikes[variant], fit = own ? { ...own, z: -.17 } : variant === 'Motorbike_02' ? { ...SCOOTER } : { ...CRUISER };
  // the hips of the second person lie as far over the cushion as those of the first
  fit.rearZ = fit.z - (fit.scooter ? .37 : .36);
  const front = cushion(variant, fit.z), rear = cushion(variant, fit.rearZ);
  fit.rear = fit.hip + (front && rear ? clamp(rear - front, -.05, .14) : 0);
  fit.rail = !/^(Motorbike_03|Classic350)$/.test(variant);   // nothing there within reach behind the second person
  fit.peg = fit.scooter ? [.19, .37, -.30] : [.215, .43, -.37];
  seats.set(variant, fit);
  return fit;
}
// Height of the saddle under a point of the centre line.
function cushion(variant, z) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3();
  const ray = new THREE.Ray(new THREE.Vector3(.012, 1.12, z), new THREE.Vector3(0, -1, 0));
  let top = 0;
  for (const part of A.veh[variant]?.parts || []) {
    if (part.wheel || part.rider || part.mat.transparent) continue;
    const at = part.geo.attributes.position, index = part.geo.index, n = index ? index.count : at.count;
    for (let i = 0; i < n; i += 3) {
      const [p, q, r] = index ? [index.getX(i), index.getX(i + 1), index.getX(i + 2)] : [i, i + 1, i + 2];
      if (ray.intersectTriangle(a.fromBufferAttribute(at, p), b.fromBufferAttribute(at, q), c.fromBufferAttribute(at, r), false, hit)) top = Math.max(top, hit.y);
    }
  }
  return top;
}

// ---------- who rides ----------
const roll = (id, n) => { let h = Math.imul(id ^ Math.imul(n + 11, 0x9e3779b1), 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const pick = (list, r) => list[Math.min(list.length - 1, Math.floor(r * r ** .25 * list.length))];
// a shirt the colour of skin looks like no shirt at all from down the road
const likeSkin = (colour) => { const { h, s, l } = new THREE.Color(colour).getHSL({}, THREE.SRGBColorSpace); return h > .03 && h < .095 && s > .2 && s < .7 && l > .28 && l < .72; };
function castFor(v, dressed) {
  const at = (n) => roll(v.plateId || v.id + 1, n), fit = seatOf(v.variant);
  const named = (names) => names.map((name) => A.templates.findIndex((t) => t.name === name)).filter((i) => i >= 0);
  const men = dressed ? named(MEN) : BASE_MEN, ladies = dressed ? named(LADIES) : BASE_LADIES, older = dressed ? named(OLDER_LADIES) : BASE_LADIES;
  const someone = (list, n, not) => {
    const free = list.filter((i) => i !== not), who = pick(free.length ? free : list, at(n)), { palettes, clothes } = A.templates[who];
    const colours = clothes && palettes?.filter((c) => !likeSkin(c));
    return { who, palette: colours?.length ? colours[Math.floor(at(n + 1) * colours.length)] : undefined, helmet: undefined, scale: 1, x: 0, yaw: 0 };
  };
  const helmet = (share, n) => at(n) < share ? HELMET_COLOURS[Math.floor(at(n + 1) * HELMET_COLOURS.length)] : undefined;
  const lady = dressed && fit.scooter && ladies.length > 1 && at(1) < LADY_DRIVES;
  const rider = Object.assign(someone(lady ? ladies : men, 2), { y: fit.hip, z: fit.z, helmet: helmet(HELMETS.rider, 4), style: 'ride' });
  let pillion = null;
  if (at(6) < TWO_UP) {
    const her = lady || at(7) < .5, list = !her ? men : at(8) < .55 ? ladies : older;
    pillion = Object.assign(someone(list, 9, rider.who), { y: fit.rear, z: fit.rearZ, helmet: helmet(HELMETS.pillion, 11) });
    // a saree is ridden in sideways, a salwar suit both ways
    const aside = her && (SAREE.test(A.templates[pillion.who].name) || at(13) < .3);
    pillion.style = aside ? 'aside' : at(14) < .45 ? 'shoulder' : at(14) < .8 || !fit.rail ? 'knees' : 'rail';
    if (aside) { pillion.yaw = Math.PI / 2; pillion.x = .035; }
  }
  return { rider, pillion };
}

// The body somebody has when they are no longer part of the traffic: same person, same clothes, same helmet.
export function riderAvatar(person) {
  const avatar = new Avatar(A.templates[person.who]);
  avatar.shadow(true);
  applyWardrobe(avatar, person.palette);
  if (person.helmet !== undefined) wearHelmet(avatar, person.helmet);
  return avatar;
}

// ---------- how they sit ----------
const UP = new THREE.Vector3(0, 1, 0), WHOLE = new THREE.Vector3(1, 1, 1);
const point = new THREE.Vector3(), pole = new THREE.Vector3(), along = new THREE.Vector3(), span = new THREE.Vector3(), wrist = new THREE.Vector3(), mid = new THREE.Vector3(), seated = new THREE.Matrix4(), seatTurn = new THREE.Quaternion();
// The poses are worked out on one real body per person, with the same code that poses the player and whoever gets off.
class Poser {
  constructor(tpl) {
    this.avatar = new Avatar(tpl);
    this.frame = { body: new THREE.Object3D(), bars: new THREE.Object3D(), bikeFit: null, bootDown: 0 };
    this.frame.body.add(this.frame.bars);
  }
  sit(style, x, y, z, yaw, pitch) {
    const { root } = this.avatar;
    root.position.set(0, 0, 0); root.rotation.set(0, yaw, 0); root.updateMatrixWorld(true);
    this.avatar.seatPose(style, 1, point.set(x, y, z), pitch);
  }
  // The palm lies on something: the fingers point along `to`, the back of the hand is up.
  palm(side, at, to, kind = 'easy') {
    const b = this.avatar.bones, hand = b[side + 'Hand'], middle = b[side + 'HandMiddle1'];
    if (!hand || !middle) return;
    hand.getWorldPosition(wrist);
    const length = middle.getWorldPosition(mid).distanceTo(wrist);
    along.copy(to).normalize();
    wrist.copy(at).addScaledVector(along, -length * .85);
    const sign = side === 'Left' ? 1 : -1, yaw = this.avatar.root.rotation.y;
    pole.set(sign * .34, -.85, -.42).applyAxisAngle(UP, yaw);
    reach(b[side + 'Arm'], b[side + 'ForeArm'], hand, wrist, pole);
    span.set(0, 1, 0).cross(along).normalize().multiplyScalar(sign);
    orientHand(hand, middle, b[side + 'HandIndex1'], b[side + 'HandPinky1'], along, span, 1);
    poseHand(b, side, kind);
  }
  foot(i, x, y, z, px, py, pz) {
    const f = this.avatar.feet[i];
    reach(f.thigh, f.shin, f.ankle, point.set(x, y, z), pole.set(px, py, pz));
  }
  rider(fit, steer, bootDown) {
    const { avatar, frame } = this;
    frame.bikeFit = fit; frame.bootDown = bootDown;
    frame.bars.position.z = fit.fork ?? .3; frame.bars.rotation.y = steer;
    frame.body.updateMatrixWorld(true);
    this.sit('bike', 0, fit.hip, fit.z, 0, fit.pitch);
    avatar.riderTurn(steer, 0, 0);
    avatar.bikeContacts(frame);
  }
  pillion(fit, person, front) {
    const { avatar } = this, b = avatar.bones, { style } = person, [px, py, pz] = fit.peg, sh = front.shoulders;
    if (style === 'aside') {
      this.sit('car', person.x, person.y, person.z, person.yaw, .03);
      b.Spine.rotateY(-.22); b.Spine1?.rotateY(-.16); b.Head.rotateY(-.62);
      b.Spine.updateMatrixWorld(true);
      // knees over the edge of the saddle, both shoes on the bar at the left
      this.foot(0, .335, py - .015, person.z - .085, .8, .7, -.12);
      this.foot(1, .345, py - .005, person.z + .075, .8, .7, .06);
      for (const i of [0, 1]) this.level(i, .95, .12);
      this.palm('Right', point.set(sh[0].x - .01, sh[0].y + .045, sh[0].z - .035).clone(), along.set(.25, -.25, .9).clone());
      const knee = b.LeftLeg.getWorldPosition(new THREE.Vector3()), thigh = b.LeftUpLeg.getWorldPosition(new THREE.Vector3());
      this.palm('Left', thigh.lerp(knee, .62).add(point.set(0, .085, .01)), new THREE.Vector3(.8, -.12, .45));
      return;
    }
    this.sit('bike', person.x, person.y, person.z, 0, style === 'rail' ? -.10 : -.02);
    b.Head.rotateX(-.06); b.Head.rotateY(.16 * (person.who % 2 ? 1 : -1));
    b.Spine.updateMatrixWorld(true);
    for (const [i, sign] of [[0, 1], [1, -1]]) {
      // the knees go round the hips of the one in front
      this.foot(i, sign * px, py, pz, sign * .62, .45, 1);
      this.level(i, sign * .16, 1);
    }
    for (const [i, side] of [[0, 'Left'], [1, 'Right']]) {
      const sign = i ? -1 : 1;
      if (style === 'shoulder' && i) this.palm(side, new THREE.Vector3(sh[i].x + .015, sh[i].y + .05, sh[i].z - .03), new THREE.Vector3(-sign * .12, -.12, 1));
      else if (style === 'rail') this.palm(side, new THREE.Vector3(sign * .135, person.y - .075, person.z - .19), new THREE.Vector3(sign * -.25, -.85, -.2), 'bar');
      else {
        const knee = b[side + 'Leg'].getWorldPosition(new THREE.Vector3()), thigh = b[side + 'UpLeg'].getWorldPosition(new THREE.Vector3());
        this.palm(side, thigh.lerp(knee, .66).add(point.set(0, .085, 0)), new THREE.Vector3(-sign * .08, -.22, 1));
      }
    }
  }
  // the shoe lies along the peg's own direction, toes a little down
  level(i, x, z) {
    const { ankle, toe } = this.avatar.feet[i];
    if (!ankle || !toe) return;
    ankle.getWorldPosition(point); toe.getWorldPosition(mid);
    along.subVectors(mid, point).normalize();
    span.set(x, -.27, z).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(along, span), world = ankle.getWorldQuaternion(new THREE.Quaternion());
    ankle.quaternion.copy(ankle.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(turn.multiply(world)));
    ankle.updateMatrixWorld(true);
  }
  shoulders() { return ['Left', 'Right'].map((side) => this.avatar.bones[side + 'Arm'].getWorldPosition(new THREE.Vector3())); }
}

// ---------- the light body ----------
const SKIN = `uniform highp sampler2D crowdBones; attribute vec4 skinIndex; attribute vec4 skinWeight; attribute vec3 poseFrames;
  vec4 poseColumn(int x) { return mix(texelFetch(crowdBones, ivec2(x, int(poseFrames.x)), 0), texelFetch(crowdBones, ivec2(x, int(poseFrames.y)), 0), poseFrames.z); }
  mat4 poseBone(float id) { int x = int(id) * 3; vec4 a = poseColumn(x), b = poseColumn(x + 1), c = poseColumn(x + 2);
    return mat4(a.x, b.x, c.x, 0., a.y, b.y, c.y, 0., a.z, b.z, c.z, 0., a.w, b.w, c.w, 1.); }
  mat4 poseSkin() { mat4 skin = poseBone(skinIndex.x) * skinWeight.x + poseBone(skinIndex.y) * skinWeight.y;
    if (skinWeight.z > 0.) skin += poseBone(skinIndex.z) * skinWeight.z;
    if (skinWeight.w > 0.) skin += poseBone(skinIndex.w) * skinWeight.w; return skin; }\n`;
function lightMaterial(rows) {
  const material = new THREE.MeshStandardMaterial({ name: 'Rider afar', roughness: .82, envMapIntensity: .72 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.crowdBones = rows;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      ${SKIN} attribute vec3 ink; attribute float kind; attribute vec3 dye; attribute vec4 lower; varying vec3 vInk;`)
      .replace('#include <beginnormal_vertex>', `mat4 skin = poseSkin(); vec3 objectNormal = normalize(mat3(skin) * normal);
        vInk = ink * (kind < .5 ? vec3(1.) : kind < 1.5 ? dye : kind < 2.5 ? lower.rgb * .16 : ${SKIN_TONE('fract(lower.w)')});`)
      .replace('#include <begin_vertex>', 'vec3 transformed = (skin * vec4(position, 1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vInk;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vInk;');
  };
  material.customProgramCacheKey = () => 'rider-afar';
  return material;
}
function shadowMaterial(rows) {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.crowdBones = rows;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + SKIN)
      .replace('#include <begin_vertex>', 'vec3 transformed = (poseSkin() * vec4(position, 1.)).xyz;');
  };
  material.customProgramCacheKey = () => 'rider-shadow';
  return material;
}
const unseen = new THREE.ShaderMaterial({
  vertexShader: 'void main() { gl_Position = vec4(2., 2., 2., 1.); }', fragmentShader: 'void main() { gl_FragColor = vec4(0.); }',
  colorWrite: false, depthWrite: false,
});

// Small copies of the textures, read once. The graphics card makes them: reading a whole texture back through a canvas
// takes a tenth of a second.
const linear = new Float32Array(256).map((_, i) => { const c = i / 255; return c < .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; });
const pixels = new WeakMap(), WAIT = 'wait';
let copier;
function shrink(texture, size) {
  copier ||= (() => {
    const material = new THREE.ShaderMaterial({
      uniforms: { map: { value: null } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D map; varying vec2 at; void main() { vec3 c = texture2D(map, at).rgb;
        gl_FragColor = vec4(mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)), 1.); }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    return { quad, material, camera: new THREE.Camera() };
  })();
  const { renderer } = A, { image } = texture, before = renderer.getRenderTarget();
  const target = new THREE.WebGLRenderTarget(Math.min(size, image.width), Math.min(size, image.height), { depthBuffer: false });
  copier.material.uniforms.map.value = texture;
  renderer.setRenderTarget(target); renderer.render(copier.quad, copier.camera); renderer.setRenderTarget(before);
  copier.material.uniforms.map.value = null;
  return target;
}
const copyOf = ({ width: w, height: h }) => ({ data: new Uint8Array(w * h * 4), w, h });
function pixelsOf(texture, size) {
  const image = texture?.image;
  if (!image) return null;
  if (pixels.has(image)) return pixels.get(image);
  let small = null;
  if (image.data) small = { data: image.data, w: image.width, h: image.height };
  else if (A.renderer) {
    const target = shrink(texture, size);
    small = copyOf(target);
    A.renderer.readRenderTargetPixels(target, 0, 0, small.w, small.h, small.data);
    target.dispose();
  }
  pixels.set(image, small);
  return small;
}
// The same without waiting for the card
function* readAhead(texture, size) {
  const image = texture?.image;
  if (!image || image.data || pixels.has(image) || !A.renderer) return;
  const target = shrink(texture, size), small = copyOf(target);
  let there = false;
  A.renderer.readRenderTargetPixelsAsync(target, 0, 0, small.w, small.h, small.data).then(() => {
    if (!pixels.has(image)) pixels.set(image, small);
  }).catch(() => {}).finally(() => { there = true; target.dispose(); });
  // three.js leaves its buffer bound while it waits; pixelsOf() would fail meanwhile and keep a black picture for good
  const gl = A.renderer.getContext(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  yield 'copy';
  while (!there) yield WAIT;
}
const wrap = (v) => v - Math.floor(v);
function sample(px, u, v, out) {
  const at = (Math.min(px.h - 1, Math.floor(v * px.h)) * px.w + Math.min(px.w - 1, Math.floor(u * px.w))) * 4;
  return out.setRGB(linear[px.data[at]], linear[px.data[at + 1]], linear[px.data[at + 2]]);
}

// What clothes.js decides for each pixel, decided once for each corner: own colour (0), the person's palette colour
// (1), what they wear below (2) or skin (3), and how bright it is there.
const light = (c) => c.r * .2126 + c.g * .7152 + c.b * .0722;
const TOP = {
  tee: (c, x, y, cloth) => {
    if (cloth.salwar) return smoothstep(y, .8, .83);
    const piping = smoothstep(c.r / Math.max(c.b, .004), 1.4, 2.2), top = 1 - smoothstep(c.r / Math.max(c.b, .004), .09, .16) + piping;
    return Math.max((top - piping * (1 - smoothstep(y, .96, .99))) * smoothstep(y, .8, .83), smoothstep(y, 1.04, 1.06));
  },
  jeans: (c, x, y, cloth) => (1 - smoothstep(c.b / Math.max(c.r, .004), 1.35, 1.75)) * (cloth.leggings ? 1 : smoothstep(y, .70, .74)),
  suit: (c) => 1 - smoothstep(light(c), .09, .2),
  border: (c) => 1 - smoothstep(c.r / Math.max(c.b, .004), 4.4, 6),
  kurti: (c) => 1 - smoothstep(c.b / Math.max(c.r, .004), 1.35, 1.75),
  all: () => 1, legs: () => 0,
};
const face = new THREE.Color(), PORTRAITS = 627;   // half the size of the sheet
function paint(material, cloth, portrait, x, y, z, c) {
  if (portrait) {
    const { rig, tile, map } = portrait, mx = x * 1000, my = y * 1000 - rig.x, mz = z * 1000 - rig.z, px = mx / rig.y, py = -my / rig.w;
    const weight = smoothstep(mz, -60, -18) * (1 - smoothstep(Math.abs(px), 1.48, 2.23)) * smoothstep(py, -.85, -.48) * (1 - smoothstep(py, 1.26, 1.68));
    if (weight > 0) c.lerp(sample(pixelsOf(map, PORTRAITS), clamp((tile.x + px * tile.z) / 1254, 0, 1), clamp((tile.y + py * (tile.w - tile.y)) / 1254, 0, 1), face), weight);
  }
  if (!cloth) return 0;
  const lum = light(c);
  if (cloth.cut === 'skin') {
    c.setRGB(lum + (c.r - lum) * .8, lum + (c.g - lum) * .8, lum + (c.b - lum) * .8);
    if (cloth.leggings && y > .14 && y < .78 && Math.abs(x) < .3) { c.setRGB(1, 1, 1); return 2; }
    if (cloth.sleeve) {
      const [ax, ay, dx, dy, to] = cloth.sleeve, ox = Math.abs(x) - ax, oy = y - ay, down = ox * dx + oy * dy;
      if (down > .03 && down < to && Math.abs(ox * dy - oy * dx) < .1) { c.setRGB(.92, .92, .92); return 1; }
    }
    return 3;
  }
  if (cloth.cut === 'shoes') {
    if (c.r / Math.max(c.b, .004) > 2.7 || cloth.leather) c.setRGB(.065, .034, .02).multiplyScalar(clamp(lum / (cloth.leather ? .4 : .12), .3, 1.8));
    return 0;
  }
  if (TOP[cloth.cut](c, x, y, cloth) > .5) {
    if (cloth.cut === 'kurti' && c.r / Math.max(c.b, .004) > 5) { c.multiplyScalar(.8); return 0; }
    c.setScalar(clamp(lum / cloth.ref, cloth.cut === 'tee' ? .55 : .2, 1.7)); return 1;
  }
  if (!['tee', 'jeans', 'legs', 'kurti'].includes(cloth.cut)) return 0;
  const k = cloth.salwar ? .22 : .65;
  c.setScalar(1 - k + k * clamp(lum / (cloth.cut === 'legs' || cloth.cut === 'kurti' ? cloth.ref : .16), .3, 1.7));
  return 2;
}

// Made for walking, the skirt of a kurta follows the legs only half. On a saddle it lies on the thighs.
function drape(geometry, skeleton) {
  const at = (name) => skeleton.bones.findIndex((b) => b.name.replace(/^mixamorig:?/, '').replace(/_\d+$/, '') === name);
  const [hips, left, right, leftShin, rightShin] = ['Hips', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'].map(at);
  const height = (i) => new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[i].clone().invert()).y, top = height(hips), knee = height(leftShin);
  const { position } = geometry.attributes, joints = geometry.attributes.skinIndex.clone(), weights = geometry.attributes.skinWeight.clone();
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i), x = position.getX(i); if (y > top - .01) continue;
    // the back of it stays behind on the saddle
    const thigh = smoothstep(top - y, .01, .11) * (1 - .6 * smoothstep(-position.getZ(i), .0, .09)), l = .5 + .5 * clamp(x / .07, -1, 1), shin = .45 * clamp((knee - y) / .07, 0, 1);
    joints.setXYZW(i, hips, left, right, l > .5 ? leftShin : rightShin);
    const one = l > .5 ? l : 1 - l, k = thigh * (1 - shin * one);
    weights.setXYZW(i, 1 - thigh, k * l, k * (1 - l), thigh - k);
  }
  geometry.setAttribute('skinIndex', joints); geometry.setAttribute('skinWeight', weights);
}

// Corners closer together than a cell become one. Head and hands keep more of theirs. Works in small steps, so that it
// can be spread over many frames.
function* lightBody(set, rig, cell, unhurried) {
  const position = [], normal = [], ink = [], kind = [], joints = [], weights = [], count = [], index = [];
  const c = new THREE.Color(), base = new THREE.Color(), { bones } = rig.skeleton, eyes = set.tpl.portrait?.rig.x / 1000 || 1.5;
  const hands = new Set(bones.flatMap((b, i) => /Hand/.test(b.name) ? [i] : []));
  for (const { mesh } of set.parts) {
    const { geometry: g } = mesh, material = mesh.userData.worn, at = g.attributes, cells = new Map(), own = new Int32Array(at.position.count);
    const cloth = clothOf(set.tpl, material.name), portrait = portraitFor(material);
    if (unhurried) { yield* readAhead(material.map, 256); if (portrait) yield* readAhead(portrait.map, PORTRAITS); }
    const px = pixelsOf(material.map, 256);
    yield 'texture';
    base.copy(material.color);
    for (let i = 0; i < own.length; i++) {
      if (i % 600 === 599) yield 'corners';
      const x = at.position.getX(i), y = at.position.getY(i), z = at.position.getZ(i);
      c.setRGB(1, 1, 1);
      if (px && at.uv) sample(px, wrap(at.uv.getX(i)), wrap(at.uv.getY(i)), c);
      if (!cloth || cloth.cut === 'skin') c.multiply(base);
      const k = paint(material, cloth, portrait, x, y, z, c), size = y > eyes - .16 ? cell * .55 : hands.has(at.skinIndex.getX(i)) ? cell * .7 : cell;
      const key = (((Math.round(x / size) + 64) * 128 + Math.round(y / size) + 8) * 128 + Math.round(z / size) + 64) * 4 + k;
      let n = cells.get(key);
      if (n === undefined) {
        cells.set(key, n = count.length); count.push(0); kind.push(k); position.push(0, 0, 0); normal.push(0, 0, 0); ink.push(0, 0, 0);
        for (let j = 0; j < 4; j++) { joints.push(at.skinIndex.getComponent(i, j)); weights.push(at.skinWeight.getComponent(i, j)); }
      }
      own[i] = n; count[n]++;
      position[n * 3] += x; position[n * 3 + 1] += y; position[n * 3 + 2] += z;
      normal[n * 3] += at.normal.getX(i); normal[n * 3 + 1] += at.normal.getY(i); normal[n * 3 + 2] += at.normal.getZ(i);
      ink[n * 3] += c.r; ink[n * 3 + 1] += c.g; ink[n * 3 + 2] += c.b;
    }
    yield 'corners';
    const seen = new Set(), corner = (i) => own[g.index ? g.index.getX(i) : i];
    for (let i = 0, n = g.index ? g.index.count : own.length; i < n; i += 3) {
      if (i % 6000 === 5997) yield 'faces';
      const a = corner(i), b = corner(i + 1), d = corner(i + 2);
      if (a === b || b === d || a === d) continue;
      const key = a < b && a < d ? (a * 65536 + b) * 65536 + d : b < d && b < a ? (b * 65536 + d) * 65536 + a : (d * 65536 + a) * 65536 + b;
      if (seen.has(key)) continue;
      seen.add(key); index.push(a, b, d);
    }
  }
  yield 'faces';
  const total = (i) => count[Math.floor(i / 3)], out = new THREE.BufferGeometry(), put = (name, list, size) => out.setAttribute(name, new THREE.BufferAttribute(list, size));
  put('position', new Float32Array(position.map((v, i) => v / total(i))), 3);
  const facing = new Float32Array(normal);
  for (let i = 0; i < facing.length; i += 3) { const l = Math.hypot(facing[i], facing[i + 1], facing[i + 2]) || 1; for (let j = 0; j < 3; j++) facing[i + j] /= l; }
  put('normal', facing, 3); put('ink', new Float32Array(ink.map((v, i) => v / total(i))), 3); put('kind', new Uint8Array(kind), 1);
  put('skinIndex', new Uint8Array(joints), 4); put('skinWeight', new Float32Array(weights), 4);
  out.setIndex(count.length < 65536 ? new THREE.BufferAttribute(new Uint16Array(index), 1) : index);
  return out;
}

function atOnce(steps) { let step; do step = steps.next(); while (!step.done); return step.value; }

// ---------- drawing ----------
const ARMS = ['Left', 'Right'].flatMap((side) => ['Arm', 'ForeArm', 'Hand'].map((part) => side + part));
const LIVE = 8, ROWS = 128;   // rows for bikes whose bars turn in the rider's hands, and rows in all
const BOOT = [0, .5, 1];
const instanced = (n, size) => new THREE.InstancedBufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
const upload = (attribute, n) => { attribute.clearUpdateRanges(); attribute.addUpdateRange(0, n * attribute.itemSize); attribute.needsUpdate = true; };
const headAt = new THREE.Matrix4(), headTo = new THREE.Matrix4(), hat = new THREE.Matrix4(), dye = new THREE.Color(), WHITE = new THREE.Color(0xffffff);

export class RiderCrew extends FarCrowd {
  constructor(scene, count, quality) {
    super(scene, A.templates, 14);
    this.quality = quality;
    this.room = Math.max(12, Math.ceil(count * .7));   // instances of one person
    this.frame = 0;
    this.leaving = [];
    this.returns = new BikeReturn(this);
    this.hats = null;
    this.count = count;
    this.traffic = null;
    this.warming = 0;
    this.dressed = false;   // the streamed cast is there and ready
  }

  // The better dressed cast comes a little after the base models. Nobody changes on screen: a bike takes its new
  // people when it was not drawn in the last frame.
  cast(v) {
    const { dressed } = this, record = v.crew;
    if (record && record.plate === v.plateId && (record.dressed === dressed || record.seen >= this.frame - 1)) return;
    const { rider, pillion } = castFor(v, dressed);
    v.rider = rider; v.pillion = pillion;
    v.crew = { plate: v.plateId, dressed, seen: -9, lower: [rider, pillion].map((p) => p && lowerOf(A.templates[p.who], p.palette)) };
  }

  // Working out a body takes some tens of milliseconds. Those of the streamed cast are made a little at a time, and the
  // traffic changes over to them when the last one is there (see dressed).
  *fitting() {
    const wanted = new Set([...MEN, ...LADIES, ...OLDER_LADIES, ...PASSENGERS]);
    for (let who = 0; who < A.templates.length; who++) {
      if (!wanted.has(A.templates[who].name) || this.sets[who]?.rows) continue;
      const set = this.outfit(who); yield 'outfit';
      const far = yield* lightBody(set, set.rigs[0], .03, true); yield 'geometry';
      set.far ||= far;   // somebody may have needed them in the meantime
      this.warm(this.body(who)); yield 'body';
    }
  }
  // The programs of a new body are built in the background, before anybody wears it: built when it is first seen, each
  // of them holds up a frame.
  warm(set) {
    const meshes = [...set.parts.map((part) => part.mesh), set.light], every = (visit) => meshes.forEach(visit);
    if (!this.traffic?.warmModel) return;
    this.warming++;
    const ready = () => { this.warming--; };
    this.traffic.warmModel({ traverse: every, traverseVisible: every }).then(ready, ready);
  }
  get tailoring() { return !this.dressed && !this.fitted && !!A.pedestrians?.length; }
  tailor(ms) {
    if (this.dressed || !A.pedestrians?.length) return;
    if (this.fitted) { this.dressed = !this.warming; return; }
    this.work ||= this.fitting();
    const until = performance.now() + ms;
    do {
      const { done, value } = this.work.next();
      if (done) { this.fitted = true; return; }
      if (value === WAIT) return;
    } while (performance.now() < until);
  }

  // The full body in its clothes
  outfit(who) {
    while (this.sets.length < this.templates.length) this.sets.push({ tpl: this.templates[this.sets.length], count: 0 });
    const set = this.sets[who];
    if (set.rows || set.worn) return set;
    set.worn = true;
    const { tpl } = set, renamed = [];
    // the crowd leaves the eyes out of its distant bodies; a rider passes at arm's length
    if (tpl.adults) tpl.root.traverse((m) => { if (/^(Eyes|Eyebrows) compact$/.test(m.name)) { renamed.push([m, m.name]); m.name = 'near ' + m.name; } });
    this.prepare(who);
    for (const [m, name] of renamed) m.name = name;
    this.queue.length = 0;
    set.mixer.stopAllAction(); set.mixer.uncacheRoot(set.root); set.mixer = null;
    const sources = [];
    tpl.root.traverse((m) => { if (m.isSkinnedMesh && (!tpl.adults || m.userData.crowdDetail === 2)) sources.push(m); });
    for (const { mesh } of set.parts) {
      mesh.name = 'riders ' + tpl.name; mesh.userData.warmOnLoad = true;
      mesh.userData.worn = undyed(sources.find((m) => m.geometry.attributes.position === mesh.geometry.attributes.position)?.material || mesh.material);
    }
    for (const { mesh } of set.parts) if (mesh.material.name === 'NPC_Suit') drape(mesh.geometry, set.rigs[0].skeleton);
    return set;
  }

  body(who) {
    const set = this.outfit(who);
    if (set.rows) return set;
    const { tpl } = set;
    set.poser = new Poser(tpl);
    set.bones = getBones(set.root);
    set.rows = new Map(); set.next = LIVE; set.live = 0; set.heads = [];
    set.helmet = helmetOf(tpl);
    for (const rig of set.rigs) {
      rig.samples = new Uint16Array(rig.width * ROWS * 4);
      rig.rows.value = new THREE.DataTexture(rig.samples, rig.width, ROWS, THREE.RGBAFormat, THREE.HalfFloatType);
    }
    const rig = set.rigs[0], far = set.far ||= atOnce(lightBody(set, rig, .03)), n = this.room;
    far.setAttribute('poseFrames', instanced(n, 3)); far.setAttribute('dye', instanced(n, 3)); far.setAttribute('lower', instanced(n, 4));
    set.light = new THREE.InstancedMesh(far, lightMaterial(rig.rows), n);
    // one shadow for near and far alike, from the light body
    const outline = new THREE.BufferGeometry();
    for (const name of ['position', 'skinIndex', 'skinWeight']) outline.setAttribute(name, far.attributes[name]);
    outline.setIndex(far.index); outline.setAttribute('poseFrames', instanced(n, 3));
    set.shade = new THREE.InstancedMesh(outline, unseen, n);
    set.shade.customDepthMaterial = shadowMaterial(rig.rows); set.shade.castShadow = true;
    for (const mesh of [set.light, set.shade]) {
      mesh.name = 'riders ' + tpl.name; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.matrixAutoUpdate = false;
      mesh.userData.noReflect = true; mesh.userData.warmOnLoad = true; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh);
    }
    set.lights = set.shades = 0;
    return set;
  }

  // Copies the pose of the body it was worked out on into one row of the texture.
  store(set, row) {
    const { avatar } = set.poser, from = avatar.bones;
    avatar.root.updateMatrixWorld(true);
    set.root.position.copy(avatar.root.position); set.root.quaternion.copy(avatar.root.quaternion);
    for (const name in set.bones) { const a = from[name], b = set.bones[name]; if (a) { b.position.copy(a.position); b.quaternion.copy(a.quaternion); } }
    set.root.updateMatrixWorld(true);
    for (const rig of set.rigs) {
      rig.skeleton.update();
      const half = THREE.DataUtils.toHalfFloat, matrices = rig.skeleton.boneMatrices;
      let at = row * rig.width * 4;
      for (let joint = 0; joint < rig.skeleton.bones.length; joint++) {
        const m = this.product.multiplyMatrices(this.bone.fromArray(matrices, joint * 16), rig.bind).elements;
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) rig.samples[at++] = half(m[c * 4 + r]);
      }
      rig.rows.value.needsUpdate = true;
    }
    if (set.helmet) (set.heads[row] ||= new THREE.Matrix4()).copy(from.Head.matrixWorld).multiply(set.helmet.local);
  }

  riderRow(set, variant) {
    let row = set.rows.get(variant);
    if (row === undefined) {
      if (set.next + BOOT.length > ROWS) return LIVE;
      set.rows.set(variant, row = set.next); set.next += BOOT.length;
      BOOT.forEach((down, i) => { set.poser.rider(seatOf(variant), 0, down); this.store(set, row + i); if (!i) (set.shoulders ||= {})[variant] = set.poser.shoulders(); });
    }
    return row;
  }
  pillionRow(set, v) {
    const { rider, pillion } = v, key = v.variant + pillion.style + rider.who;
    let row = set.rows.get(key);
    if (row === undefined) {
      const front = this.body(rider.who);
      this.riderRow(front, v.variant);
      if (set.next + 1 > ROWS) return LIVE;
      set.rows.set(key, row = set.next++);
      set.poser.pillion(seatOf(v.variant), pillion, { shoulders: front.shoulders[v.variant] });
      this.store(set, row);
    }
    return row;
  }

  // The close-up models of the road bikes bring a rider of their own along, and the older ones have one modelled in.
  dismiss(model) {
    model.trafficRider?.root.removeFromParent(); model.trafficRider?.dispose(); model.trafficRider = null;
    for (const mesh of model.riderMeshes || []) mesh.visible = false;
  }
  saddle(model) { model.model.updateWorldMatrix(true, false); return model.model.matrixWorld; }

  // ---------- getting off ----------
  // The bike is being taken: whoever sits behind slides off and steps away, to the side the thief is not on if there
  // is room. pv is the bike as a vehicle of its own, clear(x, z) says whether somebody can stand there.
  alight(v, pv, thief, clear) {
    if (v.pillion) this.sendOff(v.pillion, pv, thief, clear);
  }
  sendOff(person, pv, thief, clear, avatar = riderAvatar(person)) {
    const c = Math.cos(pv.yaw), s = Math.sin(pv.yaw), away = (thief.x - pv.x) * c - (thief.z - pv.z) * s > 0 ? -1 : 1, wide = pv.dims.W / 2 + .4;
    const spots = [[away * wide, person.z - .1], [away * wide, person.z - .6], [.25 * away, -pv.dims.L / 2 - .5], [-away * wide, person.z - .75]];
    const at = ([x, z]) => ({ x: pv.x + x * c + z * s, z: pv.z - x * s + z * c }), spot = spots.find((p) => { const q = at(p); return clear(q.x, q.z); }) || spots[0];
    this.scene.add(avatar.root);
    this.leaving.push({ pv, person, avatar, t: 0, side: Math.sign(spot[0]), ...at(spot) });
  }
  // A bike on fire: both run. The bike stands there with nobody on it until the traffic takes it back.
  bail(v, world) {
    const body = new THREE.Object3D(), clear = (x, z) => !world.bounds?.(x, z, .28, false, v.x, v.y);
    body.position.set(v.x, v.y + v.lift, v.z); body.rotation.set(v.pitch || 0, v.yaw, v.roll || 0, 'YXZ'); body.updateMatrixWorld(true);
    const from = { x: v.x, y: v.y, z: v.z, yaw: v.yaw, dims: v.dims, body, bike: v };
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    this.sendOff(v.rider, from, { x: v.x + c, z: v.z - s }, clear);
    if (v.pillion) this.sendOff(v.pillion, from, { x: v.x - c, z: v.z + s }, clear);
    v.vacant = true; this.traffic.living.roadside.vacant.add(v);
  }
  // ---------- thrown off ----------
  // A hard blow takes the bike from under them. What counts is how much its speed changes: from the side less is
  // enough than from behind, and a nudge leaves everybody in the saddle.
  blows(dt, crowd, world) {
    if (!this.Tumble && !this.loading && this.traffic.age > 2) this.loading = import('../people/ragdoll.js').then((m) => { this.Tumble = m.Tumble; }).catch(() => { this.loading = null; });
    const fade = Math.exp(-dt * 6);
    for (const v of this.traffic.vehicles) {
      if (v.type !== 'bike' || v.parked || !v.active) continue;
      const w = v.wreck, last = v.ride ||= { vx: 0, vz: 0, speed: 0, x: 0, z: 0 }, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
      if (!w) { last.vx = s * (last.speed = v.speed || 0); last.vz = c * last.speed; last.x = last.z = 0; continue; }
      if (v.vacant || v.jacked || v.down) continue;
      last.x = last.x * fade + w.vx - last.vx; last.z = last.z * fade + w.vz - last.vz;
      last.vx = w.vx; last.vz = w.vz;
      if (Math.hypot(last.x * s + last.z * c, (last.x * c - last.z * s) * 1.3) > 5.2 || Math.abs(w.w) > 4) this.throwOff(v, last, crowd, world);
    }
  }
  throwOff(v, { x: jx, z: jz, vx, vz, speed }, crowd, world) {
    const { living } = this.traffic, s = Math.sin(v.yaw), c = Math.cos(v.yaw), jolt = Math.hypot(jx, jz) || 1, ahead = (jx * s + jz * c) / jolt, across = (jx * c - jz * s) / jolt;
    const near = living.focus && Math.hypot(v.x - living.focus.x, v.z - living.focus.z) < 170, player = living.t - (v.harmed ?? -1e9) < 1;
    const fallen = [];
    if (near && !this.Tumble) this.bail(v, world);   // in the first seconds of the game they only get off
    else if (near) {
      this.cast(v);
      const boot = 1 - smoothstep(speed, .18, 1.35), bike = new THREE.Matrix4();
      point.set(v.x, v.y + v.lift, v.z);
      bike.compose(point, new THREE.Quaternion().setFromEuler(new THREE.Euler(v.pitch || 0, v.yaw, v.roll || 0, 'YXZ')), WHOLE);
      // Pushed from behind the saddle takes them along, stopped dead they fly on over the bars.
      const share = ahead > 0 ? .7 + .15 * ahead : .7 + .4 * ahead, wasX = vx - jx, wasZ = vz - jz, side = across > .25 ? 1 : across < -.25 ? -1 : v.id % 2 ? 1 : -1;
      const y = (world.walkAt || world.heightAt).call(world, v.x, v.z, v.y + .3), wet = living.env?.wetness, bodies = [];
      for (const person of [v.rider, v.pillion]) if (person) {
        const first = person === v.rider, avatar = riderAvatar(person), { root } = avatar, k = share * (first ? 1 : .86);
        this.scene.add(root); avatar.move(0, 1 / 60);
        const ride = () => this.ride(v, person, avatar, bike, boot);
        // apart from each other: to either side of the bike, or one towards its nose and one towards its tail
        const out = (first ? .8 : -.8) * Math.abs(ahead) + .5 * side * (1 - Math.abs(across)), on = (first ? 1.2 : -1.2) * Math.abs(across);
        const velocity = new THREE.Vector3(wasX + jx * k + c * out + s * on, 0, wasZ + jz * k - s * out + c * on);
        velocity.clampLength(0, 15).y = Math.min(first ? 4 : 3.5, 1.1 + .16 * jolt);
        const turn = ahead < -.4 ? 3.6 : ahead > .6 ? -2.4 : 3.8, spin = new THREE.Vector3(jz / jolt * turn, (first ? 1 : -1) * (.5 + .5 * roll(v.plateId || v.id + 1, first ? 31 : 32)), -jx / jolt * turn);
        const body = new this.Tumble(avatar, ride, { x: v.x, y, z: v.z, world, wet, velocity, spin, bike: v, onLand: (b) => living.sound?.contact('land', { x: b.x, y: b.height, z: b.z }) });
        fallen.push(crowd.throwOff({ ...person, avatar }, body, player, { x: v.x, z: v.z, yaw: v.yaw }));
        bodies.push(body);
      }
      if (bodies[1]) { bodies[0].mate = bodies[1]; bodies[1].mate = bodies[0]; }
    }
    v.vacant = true; living.roadside.vacant.add(v);
    layDown(v, across > .25 ? -1 : across < -.25 ? 1 : v.id % 2 ? 1 : -1, 1.4 + Math.min(3, jolt * .25));
    this.cast(v);
    this.returns.fell(v, fallen[0] || null, fallen[1] || null, player);
  }
  // The pose of somebody of the traffic on their bike, on a body of its own. bike: the bike as it is drawn. share: how much of it.
  ride(v, person, avatar, bike, boot, share = 1) {
    const fit = seatOf(v.variant), front = this.body(v.rider.who), { poser } = this.body(person.who), from = poser.avatar, { root, bones } = avatar;
    this.riderRow(front, v.variant);
    if (person === v.rider) poser.rider(fit, 0, boot); else poser.pillion(fit, person, { shoulders: front.shoulders[v.variant] });
    for (const name in bones) if (from.bones[name]) { bones[name].position.lerp(from.bones[name].position, share); bones[name].quaternion.slerp(from.bones[name].quaternion, share); }
    from.root.updateMatrix(); seated.multiplyMatrices(bike, from.root.matrix).decompose(point, seatTurn, along);
    root.position.lerp(point, share); root.quaternion.slerp(seatTurn, share); root.scale.lerp(along, share);
    root.updateMatrixWorld(true);
  }
  avatarOf(person) { return riderAvatar(person); }
  fitOf(variant) { return seatOf(variant); }
  step(dt, crowd, world) {
    if (this.traffic?.living) { this.blows(dt, crowd, world); this.returns.step(dt, crowd, world); }
    if (this.traffic?.living) for (const v of this.traffic.smoking) {
      if (v.crew && v.condition?.health === 0 && v.active && !v.vacant && !v.jacked && !(v.speed > 1.5) && !v.wreck) this.bail(v, world);
    }
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const j = this.leaving[i], { pv, person, avatar } = j;
      j.t += dt;
      const u = clamp(j.t / 1.05, 0, 1), { to, y } = this.swing(j, u, dt, world);
      if (u < 1) continue;
      this.leaving.splice(i, 1);
      this.toStreet(crowd, { ...person, avatar }, avatar.root.position, to, y, 'stumble', pv);
    }
  }
  // How far off the bike they are: 0 in the saddle, 1 on their feet beside it.
  swing(j, u, dt, world) {
    const { pv, person, avatar, side } = j, { root, bones } = avatar;
    const over = smoothstep(u, .18, .9), up = smoothstep(u, 0, .4), y = (world.walkAt || world.heightAt).call(world, j.x, j.z, pv.y);
    const from = pv.yaw + person.yaw, to = j.to ?? pv.yaw - side * Math.PI / 2, turn = Math.atan2(Math.sin(to - from), Math.cos(to - from));
    root.position.set(j.x, y, j.z); root.rotation.set(0, from + turn * smoothstep(u, .3, 1), 0, 'YXZ');
    avatar.move(0, dt);
    const arms = ARMS.map((name) => bones[name]?.quaternion.clone());
    root.updateMatrixWorld(true);
    bones.Hips.getWorldPosition(wrist);
    pv.body.localToWorld(mid.set(person.x, person.y, person.z));
    mid.x += (wrist.x - mid.x) * over; mid.z += (wrist.z - mid.z) * over; mid.y += (wrist.y - mid.y) * up + .05 * Math.sin(Math.PI * over);
    avatar.seatPose(person.style === 'aside' ? 'car' : 'bike', 1 - smoothstep(u, .3, .95), mid, .16 * Math.sin(Math.PI * u), 0, 0, 1);
    ARMS.forEach((name, i) => bones[name]?.quaternion.copy(arms[i]));   // at their sides, not on the bars
    // one shoe finds the road first; astride, the other leg swings over the tail
    const first = side > 0 ? 0 : 1, plant = smoothstep(u, .05, .35) * (1 - smoothstep(u, .8, 1));
    avatar.footTo(first, mid.set(j.x, y + .085, j.z), plant);
    if (person.style !== 'aside') {
      const arc = Math.sin(Math.PI * smoothstep(u, .12, .82));
      pv.body.localToWorld(mid.set(-side * .3 * Math.cos(Math.PI * smoothstep(u, .12, .82)), .2 + .8 * arc, person.z - .1 - .35 * arc));
      avatar.footTo(1 - first, mid, smoothstep(arc, 0, .5));
    }
    root.updateMatrixWorld(true);
    return { to, y };
  }
  toStreet(crowd, person, position, heading, y, falls, from) {
    crowd.leaveVehicle(person, position, heading, y, falls, { x: from.x, z: from.z, yaw: from.yaw });
    crowd.people[crowd.people.length - 1].palette = person.palette;   // the same clothes on whichever body draws them later
    if (from.bike) this.returns.off(from.bike, person, crowd.people[crowd.people.length - 1]);
  }

  begin() {
    super.begin();
    // the few who are there from the start are made while the game loads
    if (!this.frame++) for (const who of [...BASE_MEN, ...BASE_LADIES]) if (A.templates[who]) this.body(who);
    this.tailor(3);
    for (const set of this.sets) if (set.rows) set.lights = set.shades = set.live = 0;
    if (this.hats) this.hats.near = this.hats.far = 0;
  }

  // matrix: the bike as it is drawn. steer: how far its bars are turned, on the close-up models only.
  draw(v, matrix, d, shadowOnly = false, steer = 0) {
    if (!v.rider || v.parked || v.vacant) return;
    v.crew.seen = this.frame;
    const { rider, pillion } = v, q = this.quality, reachOut = q.low ? 9 : q.high ? 24 : 16;
    const near = !shadowOnly && d < reachOut, shade = d < (q.low || q.limited ? 30 : 52);
    const set = this.body(rider.who), boot = (1 - smoothstep(v.speed || 0, .18, 1.35)) * 2;
    let row = this.riderRow(set, v.variant), next = row, t = 0;
    if (Math.abs(steer) > .03 && near && set.live < LIVE) {
      row = next = set.live++;
      set.poser.rider(seatOf(v.variant), steer, boot / 2); this.store(set, row);
    } else if (boot > 0) { const i = Math.min(1, Math.floor(boot)); t = boot - i; row += i; next = row + 1; }
    this.place(set, rider, v.crew.lower[0], matrix, row, next, t, near, shade, shadowOnly);
    if (!pillion) return;
    const back = this.body(pillion.who), at = this.pillionRow(back, v);
    this.place(back, pillion, v.crew.lower[1], matrix, at, at, 0, near, shade, shadowOnly);
  }

  place(set, person, below, matrix, row, next, t, near, shade, shadowOnly) {
    if (shade && set.shades < this.room) {
      const n = set.shades++;
      set.shade.setMatrixAt(n, matrix); set.shade.geometry.attributes.poseFrames.setXYZ(n, row, next, t);
    }
    if (shadowOnly) return;
    dye.copy(WHITE); if (person.palette) dye.set(person.palette);
    near &&= set.count < this.capacity;
    if (near) {
      const n = set.count++;
      for (const { mesh, poses, wardrobe } of set.parts) {
        mesh.setMatrixAt(n, matrix); poses.setXYZ(n, row, next, t);
        if (wardrobe) mesh.setColorAt(n, dye);
      }
    } else if (set.lights < this.room) {
      const n = set.lights++, at = set.far.attributes;
      set.light.setMatrixAt(n, matrix); at.poseFrames.setXYZ(n, row, next, t);
      at.dye.setXYZ(n, dye.r, dye.g, dye.b); at.lower.setXYZW(n, below.x, below.y, below.z, below.w);
    }
    if (person.helmet !== undefined && set.helmet) this.helmet(set, person.helmet, matrix, row, next, t, near);
  }

  helmet(set, colour, matrix, row, next, t, near) {
    const hats = this.hats ||= this.hatStand();
    headAt.copy(set.heads[row]);
    if (t > 0) { headTo.copy(set.heads[next]); for (let i = 0; i < 16; i++) headAt.elements[i] += (headTo.elements[i] - headAt.elements[i]) * t; }
    hat.multiplyMatrices(matrix, headAt);
    if (near && hats.near < hats.size) {
      hats.shell.setMatrixAt(hats.near, hat); hats.shell.setColorAt(hats.near++, dye.set(colour));
    } else if (hats.far < hats.size) { hats.light.setMatrixAt(hats.far, hat); hats.light.setColorAt(hats.far++, dye.set(colour)); }
  }
  hatStand() {
    const { shell, trim, afar, trimMaterial, material } = helmetShape(), size = Math.max(24, this.count);
    const make = (geometry, mat) => {
      const mesh = new THREE.InstancedMesh(geometry, mat, size);
      mesh.name = 'rider helmets'; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.matrixAutoUpdate = false;
      mesh.userData.noReflect = true; mesh.userData.warmOnLoad = true; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh); return mesh;
    };
    const stand = { size, near: 0, far: 0, shell: make(shell, material), trim: make(trim, trimMaterial), light: make(afar, material) };
    stand.trim.instanceMatrix = stand.shell.instanceMatrix;
    stand.shell.setColorAt(0, WHITE); stand.light.setColorAt(0, WHITE);
    return stand;
  }

  end() {
    super.end();
    for (const set of this.sets) if (set.rows) {
      const { light: body, shade } = set, at = set.far.attributes;
      body.count = set.lights; body.visible = set.lights > 0;
      if (set.lights) for (const a of [body.instanceMatrix, at.poseFrames, at.dye, at.lower]) upload(a, set.lights);
      shade.count = set.shades; shade.visible = set.shades > 0;
      if (set.shades) { upload(shade.instanceMatrix, set.shades); upload(shade.geometry.attributes.poseFrames, set.shades); }
    }
    const { hats } = this;
    if (!hats) return;
    for (const mesh of [hats.shell, hats.trim]) { mesh.count = hats.near; mesh.visible = hats.near > 0; }
    hats.light.count = hats.far; hats.light.visible = hats.far > 0;
    if (hats.near) { upload(hats.shell.instanceMatrix, hats.near); upload(hats.shell.instanceColor, hats.near); }
    if (hats.far) { upload(hats.light.instanceMatrix, hats.far); upload(hats.light.instanceColor, hats.far); }
  }
}
