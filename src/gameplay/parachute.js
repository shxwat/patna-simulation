import * as THREE from 'three';
import { merge, paint } from '../core/geo.js';
import { circleOBB, vehicleBox } from '../core/collision.js';

// Falling from height, and the parachute. While the player is in the air here, this module owns the body,
// its pose and the camera; the ordinary walker takes over again on contact.
const G = 9.81, TERMINAL = 54;
const INFLATE = 1.05, SPAN = 10, CHORD = 3.5, LINE = 5.8, CELLS = 9;
const TRIM = 9.2, SINK = 4.6;      // m/s, hands up
const clamp = THREE.MathUtils.clamp, damp = THREE.MathUtils.damp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;

/** Health lost by hitting the ground at `v` m/s on foot. Jumps (4.6) and low walls cost nothing. */
export const fallDamage = (v) => (v <= 9.4 ? 0 : (v - 9.4) * 8.2);

export function createSkydive(scene, world, { walker, reducedMotion = false, wind, vehicles }) {
  const canopy = buildCanopy(scene), pack = buildPack();
  scene.add(pack);
  const v = new THREE.Vector3(), offset = new THREE.Vector3(), look = new THREE.Vector3(), probe = new THREE.Vector3();
  const hipAt = new THREE.Vector3();
  const near = [], box = {}, push = {};
  let phase = '', wearing = false, onBack = false;
  let heading = 0, pitch = 0, roll = 0, swing = 0, swingV = 0, sway = 0, swayV = 0;
  let inflate = 0, brake = 0, turn = 0, forward = 0, clock = 0, scrape = 0, airtime = 0, toggles = 0;
  let dropped = 0, blend = 0, noise = null, call = null;
  const air = { altitude: 0, speed: 0 };

  // ---------- what is underneath and beside the body ----------
  function solidTop(x, z, y) {
    let floor = world.walkAt(x, z, y);
    for (const o of world.near(z)) {
      if (!(o.top > floor) || o.top > y + 0.5 || o.broken) continue;
      if (circleOBB(x, z, 0.05, o, push)) floor = o.top;
    }
    return floor;
  }
  function sidePush(x, z, y, r, out) {
    out.x = out.z = 0;
    const ground = world.terrainAt?.(x, z) ?? world.walkAt(x, z, y);
    for (const o of world.near(z)) {
      if (o.top === undefined && y > ground + 4) continue;
      const p = circleOBB(x + out.x, z + out.z, r, o, push, y + 0.35, 1.2);
      if (p) { out.x += p.x; out.z += p.z; }
    }
    // the parapets and house walls; open water only holds back someone who is standing in it
    if (!(world.waterDepth?.(x, z) > 0)) {
      const b = world.bounds?.(x + out.x, z + out.z, r, true, x, y);
      if (b) { out.x += b.x; out.z += b.z; }
    }
    return out.x || out.z ? out : null;
  }
  function vehicleUnder(x, z, y) {
    for (const o of vehicles(x, z, near)) {
      if (!o.dims || y > o.y + o.dims.H + 0.1 || y < o.y + o.dims.H - 1.3) continue;
      if (circleOBB(x, z, 0.2, vehicleBox(o, box), push)) return o;
    }
    return null;
  }

  // ---------- pack ----------
  let fitted = null;
  function wear(on) {
    wearing = on;
    pack.visible = on;
    if (!on) { scene.add(pack); onBack = false; }
  }
  // The pack rides on the spine, fitted to the body's rest pose: the pose of the moment (a stride, a dive)
  // must not decide where the harness sits. The rest pose shares the player's axes; a thigh gives its scale.
  function fitPack() {
    const spine = walker.av.bones.Spine2 || walker.av.bones.Spine1 || walker.av.bones.Spine;
    if (onBack || !wearing || !spine) return;
    const foot = walker.av.feet[0], rig = walker.av.meshes.find((m) => m.skeleton?.bones.includes(spine))?.skeleton;
    const rest = (bone) => rig?.boneInverses[rig.bones.indexOf(bone)];
    const spineRest = rest(spine), hip = rest(foot.thigh), knee = rest(foot.shin);
    if (!spineRest || !hip || !knee) return;
    walker.group.updateMatrixWorld(true);
    const at = (m) => new THREE.Vector3().setFromMatrixPosition(m), origin = (m) => at(m.clone().invert());
    const scale = at(foot.thigh.matrixWorld).distanceTo(at(foot.shin.matrixWorld)) / origin(hip).distanceTo(origin(knee));
    pack.matrix.makeScale(1 / scale, 1 / scale, 1 / scale).premultiply(spineRest);
    pack.matrix.decompose(pack.position, pack.quaternion, pack.scale);
    spine.add(pack);
    if (fitted !== walker.av) {
      fitted = walker.av;
      const body = torso(walker.av.meshes.filter((m) => m.isSkinnedMesh && m.skeleton.bones.includes(spine)), scale);
      const back = [1.1, 1.2, 1.3, 1.38].map((y) => body.back(0.08, y)).filter((z) => z !== null);
      if (back.length) body.shift = Math.min(...back) + 0.135 + 0.004;
      pack.fit(body);
    }
    onBack = true;
  }

  // ---------- phases ----------
  function begin(on) {
    phase = 'fall'; clock = 0; airtime = 0; scrape = 0;
    v.set(walker.vx, Math.min(0, walker.vy), walker.vz);
    // Stepping off is a push away from the edge, at a brisk walk at least, so the heels clear it.
    const push = 2.5 - (v.x * Math.sin(walker.yaw) + v.z * Math.cos(walker.yaw));
    if (push > 0 && push < 2.5) { v.x += Math.sin(walker.yaw) * push; v.z += Math.cos(walker.yaw) * push; }
    heading = walker.yaw; pitch = roll = swing = swingV = sway = swayV = 0;
    brake = turn = inflate = 0;
    blend = 0; call = on;
    offset.set(0, 0, 0);
    walker.gesture = null;
    walker.group.rotation.order = 'YXZ';
  }
  function open() {
    if (phase !== 'fall' || !wearing) return false;
    phase = 'canopy'; clock = 0; inflate = 0.02; dropped = 0; toggles = 0;
    forward = Math.max(1, v.x * Math.sin(heading) + v.z * Math.cos(heading));
    canopy.show(true);
    pack.lid.visible = false;
    call?.sound('canopy', 1.25);
    return true;
  }
  function release() {
    canopy.letGo(walker.y);
    dropped = 1e-4;
    pack.lid.visible = true;
    wear(false);
  }
  function finish(result) {
    phase = '';
    noise?.stop(); noise = null;
    const g = walker.group;
    g.rotation.set(0, walker.yaw, 0);
    walker.airTime = 0; walker.yawRate = 0;
    call?.landed(result);
  }

  function touchDown(floor, vehicle) {
    const fell = -v.y, level = Math.hypot(v.x, v.z), under = phase === 'canopy' && inflate > 0.75;
    walker.y = floor; walker.vy = 0; walker.ground = !vehicle;
    walker.yaw = heading;
    // carry some of the glide into a few running steps
    const keep = under ? Math.min(1, 3.4 / Math.max(level, 0.01)) : 0.15;
    walker.vx = v.x * keep; walker.vz = v.z * keep; walker.speed = Math.hypot(walker.vx, walker.vz);
    const depth = world.waterDepth?.(walker.x, walker.z) || 0;
    let hurt, soft = false;
    if (under) {
      // arriving backwards with the wind or fast across the ground turns an ankle
      const hit = Math.hypot(Math.max(0, fell - 2.7), Math.max(0, level - 8.8) * 0.7);
      soft = hit < 0.35;
      hurt = soft ? 0 : 3 + hit * 7.5;
    } else hurt = fallDamage(Math.hypot(fell, level * 0.4));
    if (depth > 0.4) hurt *= 0.45;
    walker.landTime = 0;
    walker.landWeight = clamp(fell / 7, 0.4, 1);
    if (!soft) walker.stumble = 0.9;
    const canopyUsed = phase === 'canopy';
    if (canopyUsed) release();
    v.set(0, 0, 0);
    finish({ soft, hurt, fell, vehicle, water: depth > 0.4, canopy: canopyUsed, airtime });
  }

  // ---------- flight ----------
  function fall(dt, input) {
    const grip = Math.min(1, -v.y / 28), lean = input.mz, bank = input.mx;
    heading -= bank * grip * 1.7 * dt;
    // belly to earth; leaning forward tracks, leaning back stops the drift
    pitch = damp(pitch, lerp(0.1, 1.42, smooth(airtime, 0.32, 1.1)) + lean * 0.18 * grip, 4, dt);
    roll = damp(roll, bank * 0.42 * grip, 5, dt);
    const track = (lean > 0 ? 17 : 7) * lean * grip;
    const fx = Math.sin(heading), fz = Math.cos(heading), k = 1 - Math.exp(-dt * (0.25 + grip * 0.85));
    if (grip > 0.05) {
      v.x += (fx * track + wind()[0] * 0.5 - v.x) * k;
      v.z += (fz * track + wind()[1] * 0.5 - v.z) * k;
    }
    v.y -= G * (1 - (v.y / TERMINAL) ** 2 * (lean > 0 ? 0.9 : 1)) * dt;
    if (wearing && input.jump) open();
  }

  function glide(dt, input) {
    const before = inflate;
    inflate = Math.min(1, inflate + dt / INFLATE);
    scrape = Math.max(0, scrape - dt);
    const bite = inflate * inflate * (scrape > 0 ? 0.45 : 1);
    // both toggles down brake and flare; hands up and forward on the front risers dives
    // one press of the jump button pulls both toggles for the length of a flare
    if (input.jump && inflate > 0.95) toggles = 3.2;
    toggles = Math.max(0, toggles - dt);
    const down = toggles > 0 ? 1 : clamp(-input.mz, 0, 1), dive = toggles > 0 ? 0 : clamp(input.mz, 0, 1);
    const pulled = brake;
    brake = damp(brake, down, down > brake ? 5.5 : 3, dt);
    turn = damp(turn, input.mx, 4, dt);
    heading -= turn * lerp(1.15, 0.8, brake) * bite * dt;
    const target = lerp(TRIM + dive * 3.6, 3.1, brake) * (scrape > 0 ? 0.3 : 1);
    forward = damp(forward, target, (down > 0 ? 0.42 : 0.95) + (1 - bite) * 1.5, dt);
    // Speed above what the brakes hold turns into lift for a moment: that is the flare.
    const stall = smooth(brake, 0.75, 1) * smooth(5.6 - forward, 0, 2.2) * 2.4;
    let sink = SINK + dive * 3.4 + stall + Math.abs(turn) * 1.5 - Math.max(0, forward - target) * 0.78;
    sink = Math.max(0.5, sink) + (scrape > 0 ? 2.6 : 0);
    const w = wind(), fx = Math.sin(heading), fz = Math.cos(heading);
    const k = 1 - Math.exp(-dt * (0.15 + 5.4 * bite)), previous = v.y;
    v.x += (fx * forward + w[0] * 0.55 - v.x) * k;
    v.z += (fz * forward + w[1] * 0.55 - v.z) * k;
    v.y -= G * (1 - bite) * dt;
    v.y += (-sink - v.y) * k;
    if (before < 0.4 && inflate >= 0.4) { swingV += reducedMotion ? 0.4 : 1.5; call?.sound('flap', 0.8); }
    // The body hangs like a pendulum: it is thrown forward by braking and outward by a turn.
    const load = clamp((v.y - previous) / dt, -8, 26);
    swingV += (-swing * 7.5 + (brake - pulled) / dt * 0.55 + load * 0.012 * (1 - inflate)) * dt; swingV *= Math.exp(-dt * 1.5);
    swayV += ((turn * 0.42 - sway) * 9) * dt; swayV *= Math.exp(-dt * 2.1);
    swing += swingV * dt; sway += swayV * dt;
    pitch = damp(pitch, -0.05 - swing * 0.9, 9, dt);
    roll = damp(roll, sway * 0.55, 8, dt);
  }

  function update(dt, input) {
    if (!phase) return false;
    clock += dt; airtime += dt;
    if (phase === 'fall') fall(dt, input); else glide(dt, input);
    walker.x += v.x * dt; walker.z += v.z * dt;
    const wall = sidePush(walker.x, walker.z, walker.y, 0.5, probe);
    if (wall) {
      const d = Math.hypot(wall.x, wall.z) || 1, nx = wall.x / d, nz = wall.z / d, into = -(v.x * nx + v.z * nz);
      const shift = Math.min(d, 1.2);
      walker.x += nx * shift; walker.z += nz * shift;
      if (into > 0) {
        v.x += nx * into * 1.35; v.z += nz * into * 1.35;
        if (into > 3.2 && scrape <= 0) call?.bump(into);
        if (phase === 'canopy') {
          scrape = 1.1; forward *= 0.35;
          // swing round to follow the wall instead of hanging against it
          const along = Math.atan2(nx, nz);
          heading += Math.atan2(Math.sin(along - heading), Math.cos(along - heading)) * 0.35;
        }
      }
    }
    // walk the last step so a fast fall cannot pass through a thin roof
    const step = Math.min(0, v.y) * dt, floor = solidTop(walker.x, walker.z, walker.y + 0.35);
    air.altitude = Math.max(0, walker.y - floor);
    air.speed = v.length();
    const vehicle = vehicleUnder(walker.x, walker.z, walker.y + step);
    walker.y += step;
    walker.yaw = heading;
    if (vehicle) touchDown(vehicle.y + vehicle.dims.H, vehicle);
    else if (walker.y <= floor) touchDown(floor, null);
    if (!phase) return true;
    walker.ground = false; walker.vx = v.x; walker.vz = v.z; walker.vy = v.y; walker.speed = 0;
    pose(dt);
    roar();
    return true;
  }

  // ---------- body ----------
  const boneDir = new THREE.Vector3(), wantDir = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qr = new THREE.Quaternion();
  function aim(bone, tip, x, y, z) {
    const from = walker.av.bones[bone], to = walker.av.bones[tip];
    if (!from || !to) return;
    from.updateWorldMatrix(true, false); to.updateWorldMatrix(false, false);
    boneDir.subVectors(to.getWorldPosition(b), from.getWorldPosition(a)).normalize();
    wantDir.set(x, y, z).normalize().applyQuaternion(walker.group.quaternion);
    qr.setFromUnitVectors(boneDir, wantDir);
    from.getWorldQuaternion(qa).premultiply(qr);
    from.parent.getWorldQuaternion(qb);
    from.quaternion.copy(qb.invert().multiply(qa));
    from.updateMatrixWorld(true);
  }
  function pose(dt) {
    const g = walker.group, av = walker.av;
    g.position.set(walker.x, walker.y, walker.z);
    g.rotation.set(pitch, walker.yaw, roll);
    av.move(0, dt, 'idle', 'walk2', 0, { lockFeet: false });
    const flutter = reducedMotion ? 0 : Math.sin(clock * 21) * 0.045 * Math.min(1, -v.y / 30);
    if (phase === 'fall') {
      const spread = smooth(airtime, 0.05, 0.75), trail = smooth(airtime, 0.42, 1), loose = wearing ? 0 : Math.sin(clock * 6.5) * 0.45;
      for (const s of [1, -1]) {
        const n = s > 0 ? 'Left' : 'Right', f = flutter * s, flail = loose * s;
        aim(n + 'Arm', n + 'ForeArm', s, lerp(0.75, 0.18, spread) + f + flail, -0.22);
        aim(n + 'ForeArm', n + 'Hand', s * 0.42, 0.9, lerp(0.2, -0.16, spread) + f);
        // straight down until they have dropped past what was jumped from, then trailing
        aim(n + 'UpLeg', n + 'Leg', s * lerp(0.14, 0.36, trail), -0.95, lerp(s * 0.16 + 0.06, -0.3, trail) + flail * 0.6);
        aim(n + 'Leg', n + 'Foot', s * lerp(0.04, 0.12, trail), lerp(-0.98, -0.55, trail), lerp(-0.16, -0.8, trail) + f + flail * 0.4);
      }
      av.bones.Head?.rotateX(-0.5 * spread);
    } else {
      const reach = smooth(clock, 0, 0.35);
      for (const s of [1, -1]) {
        const n = s > 0 ? 'Left' : 'Right';
        // turning right pulls the right toggle
        const pull = clamp(brake + Math.max(0, -s * turn) * 0.7, 0, 1);
        aim(n + 'Arm', n + 'ForeArm', s * lerp(0.55, 0.8, pull), lerp(0.8, -0.55, pull) * reach, 0.18);
        aim(n + 'ForeArm', n + 'Hand', -s * lerp(0.28, 0.1, pull), lerp(1, 0.25, pull), lerp(0.12, 0.75, pull));
        const kick = Math.sin(clock * 1.9 + s) * 0.05, flare = brake * 0.25;
        aim(n + 'UpLeg', n + 'Leg', s * 0.13, -0.95, 0.3 + kick + flare);
        aim(n + 'Leg', n + 'Foot', s * 0.05, -0.97, -0.24 + kick - flare * 0.6);
      }
    }
    // rotate about the middle of the body, not the soles
    const middle = phase === 'fall' ? 0.98 : 1.45;
    hipAt.set(0, middle, 0).applyQuaternion(g.quaternion);
    g.position.set(walker.x - hipAt.x, walker.y + middle - hipAt.y, walker.z - hipAt.z);
  }

  // ---------- sound ----------
  function roar() {
    noise ??= call?.wind?.() || null;
    const slow = phase === 'canopy' ? 0.35 : 1;
    noise?.set(clamp((air.speed - 4) / 40, 0, 1) * slow, air.speed);
  }

  // ---------- camera ----------
  function hidden(x, y, z) {
    const r = sidePushFast(x, z, y);
    return r || y < world.walkAt(x, z, y) + 0.35;
  }
  function sidePushFast(x, z, y) {
    for (const o of world.near(z)) if (o.top > y - 0.2 && circleOBB(x, z, 0.3, o, push, y - 0.2, 0.4)) return true;
    const house = world.buildingAt?.(x, z);
    return !!house && y < world.terrainAt(x, z) + house.h + 0.3;
  }
  /** Called once per drawn frame after the ordinary rig. */
  function frame(camera, camS, dt, shake) {
    if (dropped) canopy.settle(dt, (dropped += dt), (x, z, y) => solidTop(x, z, y));
    if (dropped > canopy.life) { dropped = 0; canopy.show(false); }
    if (!phase) return false;
    walker.group.visible = true;   // also from the first-person view
    if (phase === 'canopy') canopy.follow(walker, heading, sway, swing, inflate, brake, turn, clock);
    const under = phase === 'canopy' ? smooth(clock, 0, 1) : 0;
    // the lens swings behind the flight path, unless the player is looking around
    if (camS.idle > 1.1) {
      camS.uYaw *= Math.exp(-dt * 2.4); camS.uPitch *= Math.exp(-dt * 1.4);
      camS.yaw += Math.atan2(Math.sin(heading - camS.yaw), Math.cos(heading - camS.yaw)) * (1 - Math.exp(-dt * 2.6));
    }
    const yaw = camS.yaw + camS.uYaw, zoom = clamp(camS.zoom, 0.75, 1.6);
    const dist = lerp(5.4, 12.4, under) * zoom, rise = lerp(3.1, 1.7, under) + camS.uPitch * dist * 0.85;
    const cx = walker.x, cy = walker.y + lerp(0.95, 1.6, under), cz = walker.z;
    probe.set(-Math.sin(yaw) * dist, rise, -Math.cos(yaw) * dist);
    // hold the boom clear of walls
    let free = 1;
    for (let i = 3; i <= 8; i++) {
      const k = i / 8;
      if (hidden(cx + probe.x * k, cy + probe.y * k, cz + probe.z * k)) { free = Math.max(0.24, (i - 1.4) / 8); break; }
    }
    probe.multiplyScalar(free);
    if (!blend) { blend = 1e-3; offset.set(camera.position.x - cx, camera.position.y - cy, camera.position.z - cz); }
    blend = Math.min(1, blend + dt * 1.4);
    offset.lerp(probe, 1 - Math.exp(-dt * lerp(2.5, 9, blend)));
    camera.position.set(cx + offset.x, cy + offset.y, cz + offset.z);
    const rush = clamp((air.speed - 8) / 40, 0, 1);
    if (!reducedMotion && phase === 'fall') {
      const j = rush * 0.05 * shake;
      camera.position.x += Math.sin(clock * 31) * j; camera.position.y += Math.sin(clock * 37 + 1) * j;
    }
    camera.up.set(0, 1, 0);
    look.set(cx + Math.sin(yaw) * lerp(1.6, 3, under), cy + lerp(-0.7, 2.4, under), cz + Math.cos(yaw) * lerp(1.6, 3, under));
    camera.lookAt(look);
    const fov = lerp(60 + (reducedMotion ? 2 : 14) * rush, 62, under);
    camera.fov = damp(camera.fov, fov, 5, dt);
    camera.updateProjectionMatrix();
    // hand the ordinary rig a pose to ease away from after landing
    camS.pos.copy(camera.position); camS.init = true; camS.py = walker.y;
    camS.followX = walker.x; camS.followZ = walker.z; camS.gh = undefined; camS.pushX = camS.pushZ = 0; camS.arm = 1;
    return true;
  }

  const DROP = 5.2;
  return {
    air, begin, open, update, frame, wear, fitPack, solidTop,
    get phase() { return phase; },
    get wearing() { return wearing; },
    get inflated() { return inflate; },
    get velocity() { return v; },
    get canopyVisible() { return canopy.visible; },
    // An ordinary jump or a step off a kerb stays with the walker.
    shouldTake() {
      if (phase || walker.ground || walker.vy > -2.2) return false;
      return walker.y - solidTop(walker.x, walker.z, walker.y + 0.3) > DROP;
    },
    /** Puts the player back on a surface at once (arrest, story, a menu reset). */
    abort() {
      if (!phase) return;
      if (phase === 'canopy') release();
      v.set(0, 0, 0);
      walker.vx = walker.vz = walker.vy = walker.speed = 0;
      walker.y = solidTop(walker.x, walker.z, walker.y); walker.ground = true;
      phase = '';
      noise?.stop(); noise = null;
      walker.group.rotation.set(0, walker.yaw, 0);
    },
    setNight(n) { canopy.setNight(n); },
    setPackVisible(on) { if (wearing) pack.visible = on; },
  };
}

// ---------- models ----------
const SAFFRON = 0xf47b20, GREEN = 0x12803a, NAVY = 0x16233d;

// The printed cloth: upper surface in the top half of the sheet, lower one in the bottom half, a white strip between
// them for the parts without print. Left on the sheet is the jumper's left; the letters stand upright for him on both.
const SHEET_W = 2048, SHEET_H = 1024, HALF = 500;
function print(w, h, draw) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  const map = new THREE.CanvasTexture(el), paintIt = () => { const g = el.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); draw(g, w, h); map.needsUpdate = true; };
  paintIt();
  document.fonts?.load?.('700 200px Teko').then(paintIt, () => {});
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return map;
}
function lettering(g, text, x, y, size, width, tall, ink, edge) {
  g.save(); g.translate(x, y); g.scale(1, tall);
  g.font = `700 ${size}px Teko, "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  const m = g.measureText(text), k = width / m.width, drop = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  g.scale(k, 1);
  g.strokeStyle = edge; g.lineWidth = size * 0.11; g.strokeText(text, 0, drop);
  g.fillStyle = ink; g.fillText(text, 0, drop);
  g.restore();
}
function canopyArt(g, w, h) {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  for (const top of [true, false]) {
    g.save(); g.translate(0, top ? 0 : h - HALF);
    g.beginPath(); g.rect(0, 0, w, HALF); g.clip();
    ['#f47b20', '#f6f4ee', '#12803a'].forEach((c, i) => { g.fillStyle = c; g.fillRect((w / 3) * i, 0, w / 3 + 1, HALF); });
    // navy along the nose and the tail with a gold line
    for (const [y, d] of [[0, 1], [HALF, -1]]) {
      g.fillStyle = '#14213d'; g.fillRect(0, d > 0 ? 0 : y - 50, w, 50);
      g.fillStyle = '#ffc21c'; g.fillRect(0, d > 0 ? 50 : y - 60, w, 10);
    }
    lettering(g, 'PATNA SIMULATION', w / 2, HALF / 2, 300, w * 0.9, 1.55, '#14213d', '#ffffff');
    g.restore();
  }
}
function labelArt(g, w, h) {
  g.fillStyle = '#f47b20'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#14213d'; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14);
  lettering(g, 'PATNA', w / 2, h * 0.33, 92, w * 0.8, 1, '#14213d', '#ffffff');
  lettering(g, 'SIMULATION', w / 2, h * 0.68, 78, w * 0.86, 1, '#14213d', '#ffffff');
}

/** A nine-cell ram-air canopy printed with the name of the game, its lines, slider and pilot chute. */
function buildCanopy(scene) {
  const rig = new THREE.Group();
  rig.name = 'Parachute';
  const cloth = new THREE.MeshStandardMaterial({ map: print(SHEET_W, SHEET_H, canopyArt), vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, transparent: true, emissive: 0xffffff, emissiveIntensity: 0 });
  // Sunlit nylon glows through: a share of the cloth's own colour is added to both faces.
  cloth.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uGlow;')
      .replace('void main() {', 'uniform float uGlow;\nvoid main() {');
    shader.uniforms.uGlow = glow;
  };
  const glow = { value: 0.16 };
  const half = 0.62, arc = SPAN / 2 / half;
  // span u -1..1, chord t 0 (nose) .. 1 (tail), side +1 top / -1 bottom, s 0..1 across the cell
  const point = (u, t, side, s, tail = 0) => {
    const angle = u * half, chord = CHORD * (1 - 0.2 * u ** 4), puff = Math.sin(Math.PI * s);
    const thick = side > 0 ? 0.86 * Math.sqrt(t + 0.004) * (1 - t) ** 0.95 + puff * 0.085 * (1 - t * 0.55) : -0.1 * Math.sin(Math.PI * Math.min(1, t * 1.05)) - puff * 0.04 * (1 - t);
    const h = thick * chord * 0.36 - tail * smooth(t, 0.55, 1) * 0.55;
    const radius = arc + h;
    return [Math.sin(angle) * radius, LINE - arc + Math.cos(angle) * radius, (0.42 - t) * chord];
  };
  const parts = [], left = [], right = [];
  const T_TOP = [0, 0.03, 0.08, 0.16, 0.28, 0.42, 0.58, 0.74, 0.88, 1], T_LOW = [0.075, 0.2, 0.4, 0.6, 0.8, 1], S = [0, 0.25, 0.5, 0.75, 1];
  const BLANK = [0.5, 1 - (HALF + 12) / SHEET_H], printed = HALF / SHEET_H;
  const strip = (u0, u1, ts, side, tint) => {
    const pos = [], l = [], r = [], index = [], col = [], uv = [];
    for (const t of ts) for (const s of S) {
      const u = u0 + (u1 - u0) * s, p = point(u, t, side, s);
      pos.push(...p);
      for (const [out, w] of [[l, smooth(u, -0.15, 0.85)], [r, smooth(-u, -0.15, 0.85)]]) {
        const q = point(u, t, side, s, w);
        out.push(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      }
      const shade = tint * (s === 0 || s === 1 ? 0.8 : 1);
      col.push(shade, shade, shade);
      // the nose is the top of the sheet above, the tail is the top of it below
      uv.push((1 - u) / 2, side > 0 ? 1 - t * printed : printed * t);
    }
    for (let i = 0; i + 1 < ts.length; i++) for (let j = 0; j + 1 < S.length; j++) {
      const k = i * S.length + j;
      if (side > 0) index.push(k, k + S.length, k + 1, k + 1, k + S.length, k + S.length + 1);
      else index.push(k, k + 1, k + S.length, k + 1, k + S.length + 1, k + S.length);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index); g.computeVertexNormals();
    parts.push(g); left.push(...l); right.push(...r);
  };
  for (let i = 0; i < CELLS; i++) {
    const u0 = (i / CELLS) * 2 - 1, u1 = ((i + 1) / CELLS) * 2 - 1;
    strip(u0, u1, T_TOP, 1, 1);
    strip(u0, u1, T_LOW, -1, 0.92);
  }
  // the open noses are dark inside; the tips are closed
  const quads = [], quad = (p, color) => {
    const g = new THREE.BufferGeometry(), c = new THREE.Color(color);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(p.flatMap(() => [c.r, c.g, c.b]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(p.flatMap(() => BLANK), 2));
    g.setIndex(p.length === 4 ? [0, 1, 2, 2, 1, 3] : [0, 1, 2]); g.computeVertexNormals();
    quads.push(g);
  };
  for (let i = 0; i < CELLS; i++) {
    const u0 = (i / CELLS) * 2 - 1, u1 = ((i + 1) / CELLS) * 2 - 1;
    quad([point(u0, 0.05, 1, 0), point(u1, 0.05, 1, 1), point(u0, 0.1, -1, 0), point(u1, 0.1, -1, 1)], 0x1b1d22);
  }
  for (const u of [-1, 1]) for (let i = 0; i + 1 < T_TOP.length; i++)
    quad([point(u, T_TOP[i], 1, 0), point(u, T_TOP[i + 1], 1, 0), point(u, T_TOP[i], -1, 0), point(u, T_TOP[i + 1], -1, 0)], u < 0 ? GREEN : SAFFRON);
  for (const g of quads) { parts.push(g); for (let i = 0; i < g.attributes.position.count * 3; i++) { left.push(0); right.push(0); } }
  const geometry = merge(parts);
  geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(left, 3), new THREE.Float32BufferAttribute(right, 3)];
  geometry.morphTargetsRelative = true;
  const wing = new THREE.Mesh(geometry, cloth);
  wing.castShadow = true; wing.name = 'Parachute canopy';

  const threads = [];
  for (let i = 0; i <= CELLS; i++) {
    const u = (i / CELLS) * 2 - 1, side = u < 0 ? -1 : 1;
    for (const [t, z] of [[0.09, 0.07], [0.35, 0.03], [0.63, -0.03], [0.9, -0.07]])
      threads.push(...point(u, t, -1, 0), side * 0.23, 0.52, z);
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(threads, 3));
  const lines = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: 0xd9d6cc, transparent: true, opacity: 0.85 }));
  lines.name = 'Parachute lines';
  const day = lines.material.color.clone();

  const straps = [];
  const bar = (w, h, d, x, y, z, color) => straps.push(paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color));
  for (const s of [-1, 1]) { bar(0.045, 0.56, 0.018, s * 0.22, 0.25, 0.05, NAVY); bar(0.045, 0.56, 0.018, s * 0.22, 0.25, -0.06, NAVY); bar(0.05, 0.04, 0.13, s * 0.22, 0.52, 0, 0x9aa1a6); }
  const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  const risers = new THREE.Mesh(merge(straps), painted);
  risers.name = 'Parachute risers';
  const slider = new THREE.Mesh(paint(new THREE.PlaneGeometry(1, 0.7).rotateX(-Math.PI / 2), SAFFRON), painted);
  slider.name = 'Parachute slider';
  // Its work done, the little pilot chute trails half collapsed on its bridle behind the top of the wing.
  const crown = point(0, 0.5, 1, 0.5), trail = [0, 0.5, -1.9], drogue = [];
  drogue.push(paint(new THREE.CylinderGeometry(0.009, 0.009, Math.hypot(...trail), 5).rotateX(-Math.atan2(-trail[2], trail[1])).translate(trail[0] / 2, trail[1] / 2, trail[2] / 2), 0xf1efe8));
  {
    const cap = new THREE.SphereGeometry(0.21, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.52).toNonIndexed(), p = cap.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.13 * (0.5 + 0.5 * Math.cos(a * 7)) * (1 - p.getY(i) / 0.21); p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.7 + 0.16, p.getZ(i) * k * 0.8); }
    cap.computeVertexNormals();
    drogue.push(paint(cap.rotateX(-1.32).translate(...trail), SAFFRON));
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, x = Math.cos(a) * 0.19, z = Math.sin(a) * 0.15, long = Math.hypot(x, 0.16, z);
      const cord = new THREE.CylinderGeometry(0.004, 0.004, long, 4).translate(0, long / 2, 0);
      cord.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 0.16, z).normalize()));
      drogue.push(paint(cord.rotateX(-1.32).translate(...trail), 0xf1efe8));
    }
  }
  const pilot = new THREE.Mesh(merge(drogue), painted);
  pilot.name = 'Parachute pilot chute';
  rig.add(wing, lines, risers, slider, pilot);
  rig.traverse((o) => { o.frustumCulled = false; o.userData.warmOnLoad = true; });
  rig.visible = false;
  rig.rotation.order = 'YXZ';
  scene.add(rig);
  const rest = { y: 0, heading: 0 };
  const life = 9;
  return {
    life,
    get visible() { return rig.visible; },
    glow,
    setNight(n) { lines.material.color.copy(day).multiplyScalar(1 - n * 0.72); },
    show(on) {
      rig.visible = on;
      cloth.opacity = 1;
      lines.visible = risers.visible = slider.visible = pilot.visible = on;
      wing.position.set(0, 0, 0); wing.rotation.set(0, 0, 0); wing.scale.setScalar(1);
    },
    follow(body, heading, sway, swing, inflate, brake, turn, clock) {
      const g = body.group;
      // A snatch, a bundle of cloth, then the cells fill from the middle outwards.
      const grow = smooth(inflate, 0.05, 0.9), pop = Math.sin(Math.min(1, inflate) * Math.PI) * 0.06;
      const breathe = Math.sin(clock * 5.3) * 0.006 * (1 - brake * 0.5);
      rig.position.set(body.x, body.y + 1.42, body.z);
      rig.rotation.set(0.03 - swing * 0.55, heading, sway * 0.62);
      wing.scale.set(lerp(0.1, 1, grow) + pop + breathe, lerp(0.35, 1, smooth(inflate, 0, 0.45)), lerp(0.42, 1, smooth(inflate, 0.1, 0.8)));
      if (inflate < 1) wing.rotation.z = Math.sin(clock * 24) * 0.1 * (1 - inflate); else wing.rotation.z = 0;
      lines.scale.copy(wing.scale);
      pilot.position.set(crown[0], crown[1] * wing.scale.y, crown[2] * wing.scale.z);
      pilot.rotation.x = Math.sin(clock * 3.1) * 0.05 - (1 - grow) * 0.9; pilot.rotation.y = Math.sin(clock * 2.3) * 0.07;
      wing.morphTargetInfluences[0] = clamp(brake * 0.9 + Math.max(0, -turn) * 0.7, 0, 1);
      wing.morphTargetInfluences[1] = clamp(brake * 0.9 + Math.max(0, turn) * 0.7, 0, 1);
      const slide = smooth(inflate, 0.35, 1);
      slider.position.y = lerp(LINE - 0.8, 0.62, slide); slider.scale.set(lerp(1.5, 0.52, slide), 1, lerp(1.2, 0.5, slide));
      g.updateMatrixWorld(true);
      rest.heading = heading;
    },
    letGo(y) {
      rest.y = y;
      lines.visible = risers.visible = slider.visible = pilot.visible = false;
      rest.x = rig.position.x; rest.z = rig.position.z; rest.top = rig.position.y;
      rest.lift = LINE;
      rig.rotation.set(0, rest.heading, 0);
      wing.morphTargetInfluences[0] = wing.morphTargetInfluences[1] = 0;
      wing.position.set(0, -LINE, 0);
    },
    // The empty cloth sinks behind the jumper, folds over and lies there for a while.
    settle(dt, t, floorAt) {
      const down = smooth(t, 0, 1.7), back = 2.2 * smooth(t, 0, 1.9);
      const x = rest.x - Math.sin(rest.heading) * back, z = rest.z - Math.cos(rest.heading) * back;
      const ground = Math.max(rest.y - 1.5, floorAt(x, z, rest.y + 0.4));
      const ripple = Math.sin(t * 9) * 0.05 * (1 - down);
      rig.position.set(x, lerp(rest.top + LINE, ground + 0.06, down ** 1.35), z);
      wing.scale.set(lerp(1, 0.72, down) + ripple, lerp(1, 0.13, down), lerp(1, 0.86, down));
      wing.position.y = -LINE * wing.scale.y + (1 - wing.scale.y) * 0.1 + 0.9 * wing.scale.y;
      wing.rotation.set(-0.7 * Math.sin(down * Math.PI), 0, 0.12 * Math.sin(down * Math.PI));
      cloth.opacity = 1 - smooth(t, life - 1.6, life);
    },
  };
}

// The shape a harness is cut to when nobody wears it.
const DUMMY = {
  front: (x) => 0.115 * Math.sqrt(Math.max(0, 1 - (x / 0.2) ** 2)), back: (x) => -0.12 * Math.sqrt(Math.max(0, 1 - (x / 0.2) ** 2)),
  top: (x, z) => 1.47 - Math.abs(x) * 0.16 - (z + 0.02) ** 2 * 3.2, side: (y, z) => 0.175 * Math.sqrt(Math.max(0, 1 - (z / 0.13) ** 2)),
};
/** The torso of a rest pose as a set of probes, in metres on the player's axes. */
function torso(meshes, scale) {
  const tri = [], v = new THREE.Vector3();
  for (const m of meshes) {
    const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i += 3) {
      const t = [];
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(m.bindMatrix).multiplyScalar(scale); t.push(v.x, v.y, v.z); }
      if (t[1] > 0.98 && t[1] < 1.62 && Math.abs(t[0]) < 0.24 && Math.abs(t[2]) < 0.25) tri.push(t);
    }
  }
  // the furthest crossing of an axis-aligned line with the body: along `a`, at (b, c)
  const probe = (a, sign) => {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    return (B, C, limit = 9) => {
      let best = null;
      for (const t of tri) {
        const x0 = t[b] - B, y0 = t[c] - C, x1 = t[3 + b] - B, y1 = t[3 + c] - C, x2 = t[6 + b] - B, y2 = t[6 + c] - C;
        const w0 = x1 * y2 - x2 * y1, w1 = x2 * y0 - x0 * y2, w2 = x0 * y1 - x1 * y0, w = w0 + w1 + w2;
        if (!w || (w0 < 0) !== (w < 0) && w0 || (w1 < 0) !== (w < 0) && w1 || (w2 < 0) !== (w < 0) && w2) continue;
        const h = (w0 * t[a] + w1 * t[3 + a] + w2 * t[6 + a]) / w;
        if (Math.abs(h) < limit && (best === null || h * sign > best * sign)) best = h;
      }
      return best;
    };
  };
  const zf = probe(2, 1), zb = probe(2, -1), up = probe(1, 1), xp = probe(0, 1);
  return { front: (x, y) => zf(x, y), back: (x, y) => zb(x, y), top: (x, z) => up(z, x), side: (y, z) => xp(y, z, 0.215) };
}
// Webbing laid on a body: over the shoulders, down the chest, round the ribs back to the pack, and a chest strap.
function harness(body) {
  const list = [], GAP = 0.007;
  const webbing = (path, facing, width, color = 0x24272d) => {
    if (path.some((p) => p.some((n) => !Number.isFinite(n)))) return false;
    for (let k = 0; k < 2; k++) path = path.map((p, i) => i && i < path.length - 1 ? p.map((n, a) => (path[i - 1][a] + n * 2 + path[i + 1][a]) / 4) : p);
    const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))), N = 26, pos = [], idx = [];
    const p = new THREE.Vector3(), t = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      curve.getPoint(i / N, p); curve.getTangent(i / N, t); facing(p, n);
      n.addScaledVector(t, -n.dot(t)).normalize(); w.crossVectors(t, n).multiplyScalar(width / 2);
      for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) pos.push(p.x + w.x * a + n.x * b * 0.007, p.y + w.y * a + n.y * b * 0.007, p.z + w.z * a + n.z * b * 0.007);
      if (i) for (let k = 0; k < 4; k++) { const a = (i - 1) * 4 + k, b = (i - 1) * 4 + (k + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const flat = g.toNonIndexed(); flat.computeVertexNormals(); flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count * 2), 2));
    list.push(paint(flat, color)); return true;
  };
  const round = (p, n) => n.set(p.x * 0.55, Math.max(0, p.y - 1.36) * 1.7, p.z + 0.01);
  const fz = (x, y) => (body.front(x, y) ?? NaN) + GAP;
  for (const s of [-1, 1]) {
    const over = [];
    for (const z of [-0.13, -0.09, -0.05, -0.01, 0.03]) over.push([s * 0.112, (body.top(s * 0.112, z) ?? NaN) + GAP, z]);
    for (const y of [1.4, 1.35, 1.3, 1.25, 1.2]) { const x = s * (0.114 + (1.4 - y) * 0.05); over.push([x, y, fz(x, y)]); }
    const low = over.at(-1), side = (z, y) => { const x = body.side(y, z); return [s * ((x ?? NaN) + GAP), y, z]; };
    const rib = [low, [s * 0.145, 1.165, fz(s * 0.145, 1.165)], side(0.045, 1.14), side(0, 1.125), side(-0.05, 1.12), [s * 0.14, 1.12, -0.125]];
    if (!webbing(over, round, 0.044) || !webbing(rib, (p, n) => n.set(p.x, 0, p.z * 0.9), 0.036)) return null;
    list.push(paint(new THREE.TorusGeometry(0.024, 0.0055, 6, 16).toNonIndexed().rotateX(-0.12).translate(low[0], low[1], low[2] + 0.012), 0xb9bec2));
    list.push(paint(new THREE.BoxGeometry(0.05, 0.022, 0.012).toNonIndexed().translate(over[6][0], 1.36, fz(over[6][0], 1.36) + 0.008), 0x8f969b));
  }
  const chest = [-0.115, -0.07, -0.03, 0, 0.03, 0.07, 0.115].map((x) => [x, 1.315, fz(x, 1.315) + 0.002]);
  if (!webbing(chest, (p, n) => n.set(p.x * 0.4, 0, 1), 0.026)) return null;
  list.push(paint(new THREE.BoxGeometry(0.05, 0.036, 0.014).toNonIndexed().translate(0, 1.315, chest[3][2] + 0.01), 0xb9bec2));
  return merge(list);
}
function buildPack() {
  const list = [], add = (g, color) => list.push(paint(g, color));
  const box = (w, h, d, x, y, z, color, rx = 0) => add(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), color);
  // cloth over a soft container: every edge rounded
  const soft = (w, h, d, r, x, y, z, color) => {
    const shape = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r, c = r * 0.9;
    shape.moveTo(-a + c, -b); shape.lineTo(a - c, -b); shape.quadraticCurveTo(a, -b, a, -b + c); shape.lineTo(a, b - c); shape.quadraticCurveTo(a, b, a - c, b);
    shape.lineTo(-a + c, b); shape.quadraticCurveTo(-a, b, -a, b - c); shape.lineTo(-a, -b + c); shape.quadraticCurveTo(-a, -b, -a + c, -b);
    const g = new THREE.ExtrudeGeometry(shape, { depth: d - r * 2, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 3, curveSegments: 3 });
    list.push(paint(g.translate(x, y, z - d / 2 + r), color));
  };
  soft(0.31, 0.46, 0.13, 0.03, 0, 1.24, -0.2, NAVY);
  soft(0.25, 0.4, 0.07, 0.024, 0, 1.24, -0.27, 0x22345a);
  box(0.316, 0.03, 0.136, 0, 1.12, -0.2, SAFFRON);
  box(0.316, 0.03, 0.136, 0, 1.36, -0.2, SAFFRON);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const pack = new THREE.Group();
  pack.name = 'Parachute pack';
  const shell = new THREE.Mesh(merge(list), material);
  const lid = new THREE.Mesh(paint(new THREE.BoxGeometry(0.2, 0.2, 0.03).translate(0, 1.26, -0.31), SAFFRON), material);
  for (const o of [shell, lid]) { o.castShadow = true; o.frustumCulled = false; o.userData.warmOnLoad = true; o.name = 'Parachute pack'; pack.add(o); }
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.17).rotateY(Math.PI).translate(0, 1.26, -0.3265), new THREE.MeshStandardMaterial({ map: print(256, 228, labelArt), roughness: 0.75 }));
  label.name = 'Parachute pack label'; label.frustumCulled = false; label.userData.warmOnLoad = true; lid.add(label);
  pack.lid = lid;
  const straps = new THREE.Mesh(harness(DUMMY), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
  straps.castShadow = true; straps.frustumCulled = false; straps.userData.warmOnLoad = true; straps.name = 'Parachute harness'; pack.add(straps);
  /** Tighten the straps round a body, and bring the container up against its back. */
  pack.fit = (body) => {
    const next = harness(body);
    if (!next) return;
    straps.geometry.dispose(); straps.geometry = next;
    shell.position.z = lid.position.z = body.shift || 0;
  };
  pack.visible = false;
  return pack;
}
export { buildPack };
