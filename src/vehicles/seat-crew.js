import * as THREE from 'three';
import { mergeGeometries } from '../../lib/addons/BufferGeometryUtils.js';
import { lowerOf } from '../pedestrians/clothes.js';
import { A } from '../core/asset-registry.js';
import { BESIDE, benches, driverFits, rears } from './driver-fit.js';
import { RiderCrew } from './two-up.js';
import { faceFarBenches } from './local-trim.js';
import { orientHand } from '../people/avatar.js';
import { poseHand } from '../people/hand-pose.js';
import { reach } from '../people/rig.js';

// Everybody who sits inside the vehicles of the traffic. They are the same people as on the two-wheelers and share
// their bodies, batches and pose textures (two-up.js): a seated person is one more instance, whatever they do with
// their hands. Each way of sitting is a pair of rows in the texture, the second with the head turned, and the two are
// blended now and then. Leaning with the brakes and the bends is a slant of the instance itself.
// v.seats is the record of who sits where: { who, palette, x, y, z, yaw, scale, driver, place }, `who` an index into
// A.templates. Whoever gets out is made from that record.

const { clamp, smoothstep } = THREE.MathUtils;
const ROWS = 176;   // rows of our own, after those of the riders
const roll = (id, n) => { let h = Math.imul(id ^ Math.imul(n + 29, 0x9e3779b1), 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); return ((h ^ h >>> 16) >>> 0) / 4294967296; };

// The base models are there from the start, the others once their bodies are ready (two-up.js makes them, a little at a
// time: whoever is added here has to be in its lists too).
const MEN = ['riverfront-walker', 'neighbourhood-parent', 'snack-vendor', 'tea-vendor', 'office-commuter', 'patna-clerk', 'retired-clerk', 'patna-vendor'];
const LADIES = ['market-shopper', 'office-associate', 'office-administrator', 'patna-shop-worker', 'patna-saree-shopper', 'retired-teacher'];
const BASE_MEN = [0, 1, 3, 5, 6], BASE_LADIES = [2, 4];
const WOMEN = .4;   // of the passengers, an estimate

// How people pass the time, and how often. `rail` needs something to hold on to.
const WAYS = [['lap', 24], ['clasp', 18], ['rail', 20], ['aside', 13], ['bag', 13], ['scroll', 8], ['call', 4]];
function wayOf(seat, r) {
  const list = WAYS.filter(([way]) => way !== 'rail' || seat.bench.grip), all = list.reduce((n, w) => n + w[1], 0);
  r *= all;
  for (const [way, share] of list) if ((r -= share) < 0) return way;
  return 'lap';
}

// ---------- where they sit ----------
// The places in cars come from occupants(): here only what the pose needs to know about the seat.
function benchOf(v, seat) {
  const own = benches[v.variant]?.places[seat.place];
  if (own) return { ...own, roof: benches[v.variant].roof, size: benches[v.variant].size };
  const fit = driverFits[v.variant], rear = rears[v.variant], y = rear?.y ?? seat.y - .1 * seat.scale;
  const front = fit && v.type !== 'bus' && seat.z > -.15 * v.dims.L;
  return front ? { x: Math.max(Math.abs(fit.x), .29), z: fit.z, y: fit.cushion, floor: fit.floor + .04, reach: Math.min(.42, fit.ankleZ - fit.z - .03), roof: fit.roof, size: .95 }
    : { x: seat.x, z: rear?.z ?? seat.z, y, floor: Math.max(y - .42, (fit?.floor ?? 0) + .04), reach: .34, roof: rear?.roof ?? fit?.roof ?? y + .95, size: .93 };
}

// ---------- how they sit ----------
const at = new THREE.Vector3(), to = new THREE.Vector3(), span = new THREE.Vector3(), knee = new THREE.Vector3(), other = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0), AHEAD = new THREE.Vector3(0, 0, 1), ACROSS = new THREE.Vector3(1, 0, 0);
const thigh = (b, side, k, out) => out.copy(b[side + 'UpLeg'].getWorldPosition(other)).lerp(b[side + 'Leg'].getWorldPosition(knee), k);

// Hips at the origin, looking along +z, in the person's own metres.
class Sitter {
  constructor(poser, size) { Object.assign(this, { poser, size, avatar: poser.avatar, bones: poser.avatar.bones }); }
  settle(pitch) { this.poser.sit('car', 0, 0, 0, 0, pitch); this.bones.Spine?.updateMatrixWorld(true); }
  feet(x, y, z, knees = 0) {
    for (const [i, sign] of [[0, 1], [1, -1]]) {
      this.poser.foot(i, sign * x, y, z, sign * knees, .18, 1);
      this.avatar.levelShoe(this.avatar.feet[i], 1);
    }
  }
  driver(fit, scale, shift) {
    const { avatar, size } = this, bars = !!fit.bars;
    this.settle(fit.pitch);
    this.feet(bars ? .16 : .115, (fit.floor - fit.cushion) / scale - size.depth + .085, (fit.ankleZ - fit.z) / scale);
    for (const [name, side] of [['Left', 1], ['Right', -1]]) {
      const a = side * (fit.hold || 0), rake = fit.rake || 0, over = Math.sin(fit.over || 0);
      at.set(side * fit.span * Math.cos(a), side * fit.span * Math.sin(a), -.028 * over).applyAxisAngle(ACROSS, rake);
      at.x += (fit.controlX ?? fit.x) - fit.x - shift; at.y += fit.controlY - fit.cushion; at.z += fit.controlZ - fit.z;
      at.divideScalar(scale).y -= size.depth;
      to.set(side * Math.cos(a) * over, (bars ? -.36 : .12) + side * Math.sin(a) * over, Math.sqrt(1 - over * over)).normalize().applyAxisAngle(ACROSS, rake);
      if (bars) span.set(side, 0, 0); else span.set(Math.sin(a), -Math.cos(a), 0).applyAxisAngle(ACROSS, rake);
      avatar.gripControl(name, at, to, span, 1);
    }
  }
  // The palm lies on something, the fingers point along `way`. The elbow stays at the ribs: there is a neighbour or a wall.
  // `edge` goes from the first finger to the little one where the hand does not lie flat.
  palm(side, spot, way, kind, edge = null) {
    const b = this.bones, hand = b[side + 'Hand'], middle = b[side + 'HandMiddle1'], sign = side === 'Left' ? 1 : -1;
    if (!hand || !middle) return;
    const wrist = hand.getWorldPosition(new THREE.Vector3()), along = way.clone().normalize(), length = middle.getWorldPosition(other).distanceTo(wrist);
    wrist.copy(spot).addScaledVector(along, -.85 * length);
    reach(b[side + 'Arm'], b[side + 'ForeArm'], hand, wrist, to.set(-sign * .06, -1, -.3));
    orientHand(hand, middle, b[side + 'HandIndex1'], b[side + 'HandPinky1'], along, edge ? span.copy(edge) : span.set(0, 1, 0).cross(along).normalize().multiplyScalar(sign), 1);
    poseHand(b, side, kind);
  }
  passenger(way, bench, scale) {
    const { bones: b, size } = this, out = Math.sign(bench.x) * (bench.yaw ? -1 : 1) || 1;
    const lean = { lap: -.03, clasp: .02, rail: .03, aside: -.02, bag: .01, scroll: .06, call: 0 }[way];
    this.settle(lean);
    if (way === 'aside') { b.Spine1?.rotateY(out * .12); b.Head?.rotateY(out * .55); }
    if (way === 'scroll') b.Head?.rotateX(.34);
    if (way === 'clasp') b.Head?.rotateY(-out * .1);
    b.Spine?.updateMatrixWorld(true);
    this.feet(way === 'bag' ? .085 : .105, (bench.floor - bench.y) / scale - size.depth + .085, bench.reach / scale, way === 'clasp' ? .12 : .04);
    const lap = (thigh(b, 'Left', .55, at).y + thigh(b, 'Right', .55, at).y) / 2 + this.cloth, props = {};
    const rest = (side) => {
      const sign = side === 'Left' ? 1 : -1;
      this.palm(side, thigh(b, side, .54, new THREE.Vector3()).add(at.set(0, .118 + this.cloth, 0)), new THREE.Vector3(-sign * .22, -.07, 1), 'rest');
    };
    const near = out > 0 ? 'Left' : 'Right', far = out > 0 ? 'Right' : 'Left';
    if (way === 'lap' || way === 'aside') { rest('Left'); rest('Right'); }
    else if (way === 'clasp') {
      this.palm('Left', new THREE.Vector3(.0, lap + .105, .245), new THREE.Vector3(-.86, -.1, .42), 'easy');
      this.palm('Right', new THREE.Vector3(.01, lap + .131, .262), new THREE.Vector3(.86, -.1, .42), 'easy');
    } else if (way === 'rail') {
      const turned = bench.yaw ? -1 : 1, [x, y, z] = bench.grip;
      this.palm(near, new THREE.Vector3((x - bench.x) * turned, y - bench.y, (z - bench.z) * turned).divideScalar(scale).setY((y - bench.y) / scale - size.depth + .02),
        new THREE.Vector3(out * .72, -.42, .55), 'bar');
      rest(far);
    } else if (way === 'bag') {
      props.bag = new THREE.Matrix4().makeRotationX(-.12).setPosition(0, lap + .185, .275);
      // held between the hands
      this.palm('Left', new THREE.Vector3(.172, lap + .17, .27), new THREE.Vector3(-.1, -.12, 1), 'easy', DOWN);
      this.palm('Right', new THREE.Vector3(-.172, lap + .19, .26), new THREE.Vector3(.1, -.12, 1), 'easy', DOWN);
    } else if (way === 'scroll') {
      this.palm('Right', new THREE.Vector3(-.035, lap + .175, .30), new THREE.Vector3(.38, .62, .52), 'phone');
      rest('Left');
      props.phone = this.held('Right', .035);
    } else {
      const head = b.Head.getWorldPosition(new THREE.Vector3());
      this.palm('Right', head.clone().add(at.set(-.108, .045, .03)), new THREE.Vector3(.16, .9, -.2), 'phone', AHEAD);
      rest('Left');
      props.phone = this.held('Right', .02);
    }
    return props;
  }
  // The phone lies in the palm, along the fingers.
  held(side, out) {
    const b = this.bones, hand = b[side + 'Hand'].getWorldPosition(new THREE.Vector3()), mid = b[side + 'HandMiddle1'].getWorldPosition(new THREE.Vector3());
    const y = mid.clone().sub(hand).normalize(), across = b[side + 'HandPinky1'].getWorldPosition(new THREE.Vector3()).sub(b[side + 'HandIndex1'].getWorldPosition(new THREE.Vector3()));
    const palm = across.clone().cross(y).normalize().multiplyScalar(side === 'Left' ? 1 : -1), x = y.clone().cross(palm).normalize();
    return new THREE.Matrix4().makeBasis(x, y, palm).setPosition(mid.addScaledVector(palm, out).addScaledVector(y, .012));
  }
  // the same pose a moment later: a look to the side, or up from the phone
  glance(way, out) {
    const head = this.bones.Head;
    if (way === 'scroll') head.rotateX(-.3);
    head.rotateY(way === 'aside' ? -out * .5 : way === 'driver' ? out * .42 : way === 'call' ? .2 : out * .62);
  }
}

// ---------- what they carry ----------
const BAGS = ['#3b3f47', '#5a4632', '#6d2f2a', '#2f4a3f', '#8a7a55', '#27324d', '#4a3a55', '#a08a63'];
function bagShape() {
  const body = new THREE.BoxGeometry(.31, .25, .12, 8, 6, 4), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / .155, y = p.getY(i) / .125, full = 1 - .45 * Math.max(Math.abs(x) ** 4, Math.abs(y) ** 4);
    p.setXYZ(i, p.getX(i) * (1 - .07 * (y + 1) * .5 - .03 * y * y), p.getY(i) * (1 - .05 * x * x), p.getZ(i) * full * (y > 0 ? 1 - .35 * y : 1.05));
  }
  const strap = (z) => new THREE.TorusGeometry(.062, .0075, 5, 14, Math.PI).scale(1, .72, 1).translate(0, .112, z);
  const whole = mergeGeometries([body, strap(.024), strap(-.024)]);
  whole.computeVertexNormals();
  return whole;
}

// ---------- the crew ----------
const shift = new THREE.Matrix4(), seatAt = new THREE.Matrix4(), thing = new THREE.Matrix4(), tint = new THREE.Color();
const HIDDEN = /^(Hips|Spine|Spine1|(Left|Right)UpLeg)$/;

export class SeatCrew extends RiderCrew {
  constructor(scene, bikes, seats, quality) {
    super(scene, bikes, quality);
    for (const { geo } of A.veh.Erick?.far?.parts || []) faceFarBenches(geo);
    if (A.shadows?.has('Erick')) faceFarBenches(A.shadows.get('Erick'), false);
    this.capacity = 24;   // full bodies of one person near the camera
    this.room += Math.max(24, Math.ceil(seats * .25));
    this.clock = 0;
    this.shown = [];
    this.props = null;
  }

  body(who) {
    const known = this.sets[who]?.rows, set = super.body(who);
    if (known) return set;
    for (const rig of set.rigs) {
      const own = set.firstSeat = rig.samples.length / (rig.width * 4);
      rig.samples = new Uint16Array(rig.width * (own + ROWS) * 4);
      rig.rows.value.dispose();
      rig.rows.value = new THREE.DataTexture(rig.samples, rig.width, own + ROWS, THREE.RGBAFormat, THREE.HalfFloatType);
    }
    set.sitting = new Map(); set.nextSeat = set.firstSeat; set.things = [];
    this.trim(set);
    set.sitter = new Sitter(set.poser, null);
    set.sitter.size = this.measure(set);
    set.sitter.cloth = set.tpl.clothes?.leggings || set.tpl.clothes?.salwar || /saree/.test(set.tpl.name) ? .035 : 0;   // a kurta or a saree lies thick on the lap
    return set;
  }

  // The skin under the clothes is half of a body's triangles, and it comes through the cloth where somebody sits.
  trim(set) {
    const { tpl } = set, bare = tpl.clothes?.leggings, waist = /saree/.test(tpl.name), KNEE = .36;
    for (const { mesh } of set.parts) {
      const { geometry } = mesh, { index } = geometry, joint = geometry.attributes.skinIndex, weight = geometry.attributes.skinWeight;
      if (!tpl.clothes || mesh.userData.worn?.name !== 'NPC_Skin' || !index) continue;
      const names = set.rigs[0].skeleton.bones.map((b) => b.name.replace(/^mixamorig\d*:?/, '').replace(/_\d+$/, ''));
      const under = (i) => {
        let best = 0;
        for (let k = 1; k < 4; k++) if (weight.getComponent(i, k) > weight.getComponent(i, best)) best = k;
        const name = names[joint.getComponent(i, best)] || '';
        if (/^(Left|Right)Leg$/.test(name)) return !bare && !waist && geometry.attributes.position.getY(i) > KNEE;
        return HIDDEN.test(name) && !(bare && /Leg/.test(name)) && !(waist && /Spine/.test(name));
      };
      const kept = [];
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
        if (!(under(a) && under(b) && under(c))) kept.push(a, b, c);
      }
      if (kept.length < index.count) geometry.setIndex(kept);
    }
  }

  // How far the seat of the trousers is below the hip joint, and the top of the head above it.
  measure(set) {
    set.sitter.settle(0);
    this.store(set, set.firstSeat);
    const { position, skinIndex, skinWeight } = set.far.attributes, rig = set.rigs[0], bones = rig.skeleton.bones.map((_, i) => new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().fromArray(rig.skeleton.boneMatrices, i * 16), rig.bind));
    const p = new THREE.Vector3(), sum = new THREE.Vector3(), part = new THREE.Vector3();
    let top = 0, depth = 0;
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i); sum.set(0, 0, 0);
      for (let k = 0; k < 4; k++) { const w = skinWeight.getComponent(i, k); if (w > 0) sum.addScaledVector(part.copy(p).applyMatrix4(bones[skinIndex.getComponent(i, k)]), w); }
      top = Math.max(top, sum.y);
      if (Math.abs(sum.z) < .12 && Math.abs(sum.x) < .16) depth = Math.max(depth, -sum.y);
    }
    return { top, depth: clamp(depth - .005, .085, .135) };
  }

  // Two rows for one way of sitting in one kind of seat, worked out when it is first seen.
  row(set, key, pose) {
    const known = set.sitting.get(key);
    if (known !== undefined) return known;
    if (set.nextSeat + 2 > set.firstSeat + ROWS) { this.full = true; return set.firstSeat; }
    const row = set.nextSeat; set.nextSeat += 2;
    set.sitting.set(key, row);
    const { way, out, props } = pose(set.sitter);
    this.store(set, row); set.things[row] = props;
    set.sitter.glance(way, out);
    this.store(set, row + 1);
    return row;
  }

  // ---------- who they are ----------
  // As on the bikes, nobody changes while they can be seen.
  seat(v) {
    const { dressed } = this, record = v.company;
    if (record && (record.dressed === dressed || record.seen >= this.frame - 1)) return record;
    const named = (names) => names.map((name) => A.templates.findIndex((t) => t.name === name)).filter((i) => i >= 0);
    this.lists ||= {};
    const [men, ladies] = this.lists[dressed] ||= dressed ? [named(MEN), named(LADIES)] : [BASE_MEN, BASE_LADIES];
    const taken = new Set(v.seats.filter((s) => s.fare).map((s) => s.who)), about = new Set();
    for (const near of this.shown) if (near !== v && Math.hypot(near.x - v.x, near.z - v.z) < 30) for (const s of near.seats) about.add(s.who + (s.driver ? 'd' : '') + this.shade(s));
    v.seats.forEach((s, i) => {
      if (s.fare) return;
      const list = !s.driver && roll(v.id, i * 7) < WOMEN ? ladies : men, from = Math.floor(roll(v.id, i * 7 + 1) * list.length);
      for (let k = 0; k < list.length * 2; k++) {
        s.who = list[(from + k) % list.length];
        const { palettes, clothes } = A.templates[s.who];
        s.palette = clothes && palettes?.length ? palettes[Math.floor(roll(v.id, i * 7 + 2 + k * 31) * palettes.length)] : undefined;
        if (!taken.has(s.who) && (k >= list.length || !about.has(s.who + (s.driver ? 'd' : '') + this.shade(s)))) break;
      }
      taken.add(s.who);
      s.fitted = false;
    });
    return (v.company = { dressed, seen: -9, x: 0, z: 0, yaw: v.yaw, at: this.clock });
  }
  // The same body in nearly the same colour is a twin; for two drivers the body alone is enough.
  shade(s) { return s.driver ? '' : ':' + (s.palette ? A.templates[s.who].palettes.indexOf(s.palette) % 16 : 0); }

  fit(v, s) {
    const set = this.body(s.who), { size } = set.sitter;
    s.fitted = true;
    s.below = lowerOf(A.templates[s.who], s.palette);
    s.turn = roll(v.id * 8 + (s.place ?? 5) + (s.driver ? 6 : 0), 3);
    if (s.driver) {
      const own = driverFits[v.variant];
      if (!own) { s.key = 'driver:' + v.type; s.fit = { x: s.x, cushion: s.y - .1, z: s.z, roof: s.y + .9, pitch: 0, controlY: s.y + .25, controlZ: s.z + .42, span: .18, floor: s.y - .4, ankleZ: s.z + .5 }; }
      else { s.key = 'driver:' + v.variant; s.fit = { ...own, bars: v.type === 'auto' }; }
      s.scale = Math.min(.96, (s.fit.roof - s.fit.cushion - .045) / (size.top + size.depth));
      s.x = s.fit.x; s.z = s.fit.z; s.y = s.fit.cushion + size.depth * s.scale; s.yaw = 0;
      return set;
    }
    const b = s.bench ||= benchOf(v, s);
    s.way ||= wayOf(s, roll(v.id * 8 + (s.place ?? 0), 17 + v.seats.indexOf(s)));
    s.scale = Math.min(b.size, (b.roof - b.y - .045) / (size.top + size.depth));
    s.x = b.x; s.z = b.z; s.y = b.y + size.depth * s.scale; s.yaw = b.yaw || 0;
    s.key = s.way + (s.place === undefined ? ':' + Math.round((b.y - b.floor) * 20) + ':' + Math.round(b.reach * 12) + (b.x < 0 ? 'r' : 'l') : v.variant + s.place);
    return set;
  }

  // ---------- drawing ----------
  begin(clock = this.clock) {
    super.begin();
    this.clock = clock;
    this.last = this.shown; this.shown = this._spare || []; this._spare = this.last; this.shown.length = 0;
    if (this.props) this.props.bags = this.props.phones = 0;
    if (this.full) { this.full = false; for (const set of this.sets) if (set.sitting) { set.sitting.clear(); set.nextSeat = set.firstSeat; } }
  }

  sit(v, matrix, d) {
    if (!v.seats.length) return;
    const record = this.seat(v), dt = clamp(this.clock - record.at, 0, .1), near = d < (this.quality.low ? 9 : this.quality.high ? 24 : 16);
    record.seen = this.frame; this.shown.push(v);
    if (dt > 0) {
      // weight goes outwards in a bend and forwards under the brakes
      const rate = Math.atan2(Math.sin(v.yaw - record.yaw), Math.cos(v.yaw - record.yaw)) / dt, ease = 1 - Math.exp(-4 * dt), pace = Math.min(1, (v.speed || 0) / 6);
      const x = clamp(-(v.speed || 0) * rate * .016, -.075, .075) + .007 * pace * Math.sin(this.clock * 5.1 + v.id), z = clamp(-(v.accel || 0) * .02, -.055, .085) + .006 * pace * Math.sin(this.clock * 3.7 + v.id * 2);
      record.x += (x - record.x) * ease; record.z += (z - record.z) * ease;
      record.yaw = v.yaw; record.at = this.clock;
    }
    const crowded = v.type === 'auto' && v.seats.some((s) => !s.driver && s.bench?.beside);
    for (const s of v.seats) {
      const set = s.fitted ? this.body(s.who) : this.fit(v, s), moved = !s.driver ? 0 : crowded ? BESIDE : 0;
      if (s.driver) s.x = s.fit.x + moved;
      const row = this.row(set, s.key + (moved ? '+' : ''), s.driver
        ? (sitter) => { sitter.driver(s.fit, s.scale, moved); return { way: 'driver', out: 1 }; }
        : (sitter) => ({ way: s.way, out: (Math.sign(s.x) || 1) * (s.yaw ? -1 : 1), props: sitter.passenger(s.way, s.bench, s.scale) }));
      // a glance every ten seconds or so
      const beat = (this.clock * (.07 + .05 * s.turn) + s.turn * 9) % 1, look = smoothstep(beat, .05, .1) * (1 - smoothstep(beat, .27, .33));
      const give = s.driver ? .35 : s.way === 'rail' ? .45 : 1, c = Math.cos(s.yaw) * s.scale, n = Math.sin(s.yaw) * s.scale;
      shift.set(c, record.x * give * s.scale, n, s.x, 0, s.scale, 0, s.y, -n, record.z * give * s.scale, c, s.z, 0, 0, 0, 1);
      seatAt.multiplyMatrices(matrix, shift);
      this.place(set, s, s.below, seatAt, row, row + 1, look, near, false, false);
      const things = set.things[row];
      if (things && d < 45) this.carry(things, seatAt, s);
    }
  }

  carry({ bag, phone }, matrix, s) {
    const kit = this.props ||= this.pack();
    if (bag && kit.bags < kit.size) {
      kit.bag.setMatrixAt(kit.bags, thing.multiplyMatrices(matrix, bag));
      kit.bag.setColorAt(kit.bags++, tint.set(BAGS[Math.floor(s.turn * 97) % BAGS.length]));
    }
    if (phone && kit.phones < kit.size) kit.phone.setMatrixAt(kit.phones++, thing.multiplyMatrices(matrix, phone));
  }
  pack() {
    const size = 48, make = (geometry, material, name) => {
      const mesh = new THREE.InstancedMesh(geometry, material, size);
      mesh.name = name; mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.matrixAutoUpdate = false;
      mesh.userData.noReflect = mesh.userData.warmOnLoad = true; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(mesh); return mesh;
    };
    const bag = make(bagShape(), new THREE.MeshStandardMaterial({ name: 'Bag on the knees', roughness: .88 }), 'seat bags');
    bag.setColorAt(0, tint.set(0xffffff));
    return { size, bags: 0, phones: 0, bag, phone: make(new THREE.BoxGeometry(.071, .148, .009), new THREE.MeshStandardMaterial({ name: 'Phone', color: 0x101114, roughness: .3 }), 'seat phones') };
  }

  end() {
    super.end();
    const kit = this.props;
    if (!kit) return;
    for (const [mesh, n] of [[kit.bag, kit.bags], [kit.phone, kit.phones]]) {
      mesh.count = n; mesh.visible = n > 0;
      if (n) for (const a of [mesh.instanceMatrix, mesh.instanceColor]) if (a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    }
  }
}
