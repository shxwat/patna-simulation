import * as THREE from 'three';
import { A } from '../core/assets.js';
import { merge, paint } from '../core/geo.js';
import { ENV } from '../env/env.js';
import { Avatar } from '../people/avatar.js';
import { buildPack, createSkydive, fallDamage } from './parachute.js';

// Biscomaun Bhawan: a yellow marker at the gate takes the player straight to the terrace round the revolving
// restaurant, where the parachutes are kept, and another one brings him back down. realmap/maidan-landmarks.js
// raises the building with a doorway in the frame given by W.biscomaun.entry:
// u runs along the front (to the right of someone facing the door), v out of it, metres from the doorway.
const HOUSE_V = -10.6, DOOR_W = 1.24, DOOR_H = 2.1, PARAPET = 0.9;   // the stair head on the terrace
const GATE = { u: 0, v: 1.05 }, REACH = 0.95;                        // the marker on the porch
const HINDI = 'Hind, "Kohinoor Devanagari", "Noto Sans Devanagari", "Nirmala UI", sans-serif';
const LATIN = 'Teko, "Arial Narrow", sans-serif';
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;

/** `game` = { walker, reducedMotion, traffic, parked, crowd, sound, hurt(amount), toast(text, seconds), gaze(who, ground), cheer(who), get t, get touch } */
export function biscomaunTower(scene, world, game) {
  const site = world.biscomaun;
  if (!site?.entry) return null;
  const { walker } = game;
  const { x: ox, z: oz, yaw, floor: ground, deck, ring, centre } = site.entry;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const toWorld = (u, v) => [ox + u * c + v * s, oz - u * s + v * c];
  const lu = (x, z) => (x - ox) * c - (z - oz) * s, lv = (x, z) => (x - ox) * s + (z - oz) * c;
  const RISE = deck - ground;

  const M = finishes();
  const roof = group('Biscomaun terrace'), porch = group('Biscomaun porch');
  function group(name) {
    const g = new THREE.Group();
    g.name = name; g.position.set(ox, ground, oz); g.rotation.y = yaw;
    scene.add(g);
    return g;
  }
  const solid = (u, v, w, d, y0, y1, turn = 0) => {
    const [x, z] = toWorld(u, v);
    return world.addOBB(x, z, w / 2, d / 2, yaw + turn, ground + y0, y1 - y0);
  };
  buildPorch(porch, M, solid);
  const launch = buildRoof(roof, M, solid, { RISE, ring, centre, lu, lv, toWorld, world, ground });
  const down = launch.foot(3.1, -3.6), landing = launch.foot(6.2, -0.9);
  const markers = [
    { u: GATE.u, v: GATE.v, y: ground, to: { at: toWorld(landing.u, landing.v), y: deck, yaw: Math.atan2(launch.out.nu * c + launch.out.nv * s, launch.out.nv * c - launch.out.nu * s) } },
    { u: down.u, v: down.v, y: deck, to: { at: toWorld(0, 4.4), y: null, yaw } },
  ];
  for (const m of markers) { m.model = buildMarker(); { const [x, z] = toWorld(m.u, m.v); m.model.root.position.set(x, m.y, z); } scene.add(m.model.root); }
  // the rack keeps three packs; one is taken at a time and another is folded for the next jumper
  const spare = buildPack();
  spare.visible = true;
  spare.position.set(launch.hang.u, RISE + 0.24, launch.hang.v); spare.rotation.y = launch.hang.turn;
  roof.add(spare);
  const casters = [];
  roof.traverse((o) => { if (o.isMesh && o.castShadow) casters.push(o); });
  let roofShade = true;
  const packs = [spare];
  for (const du of [-0.95, 0.15]) {
    const p = spare.clone(), [u, v] = launch.hang.slot(du);
    p.position.x = u; p.position.z = v; roof.add(p); packs.push(p);
  }
  const guard = seatGuard(porch);

  const dive = createSkydive(scene, world, {
    walker, reducedMotion: game.reducedMotion, wind: () => ENV.wind || [0, 0], vehicles: game.vehicles,
  });

  // ---------- where one can stand ----------
  function insideRing(x, z, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, zi] = pts[i], [xj, zj] = pts[j];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    }
    return inside;
  }
  function floorAt(x, z, y) {
    if (y === undefined || Math.abs(x - centre.x) > 27 || Math.abs(z - centre.z) > 27) return null;
    if (y > deck - 1.7) {
      const step = launch.surface(x, z, y);
      if (step !== null) return step;
      return insideRing(x, z, launch.edge) ? deck : null;
    }
    if (y > ground + 2.6 || y < ground - 1.6) return null;
    return porchFloor(lu(x, z), lv(x, z), ground);
  }
  const walk = world.walkAt, bounds = world.bounds;
  // Rooftops: only for somebody well above the street, so ordinary queries cost one comparison more.
  function roofAt(x, z, y) {
    const base = world.terrainAt(x, z);
    if (!(y > base + 2.4)) return null;
    let best = null;
    const house = world.buildingAt?.(x, z);
    if (house) { const h = base + house.h; if (h < y + 0.75) best = h; }
    for (const o of world.near(z)) {
      if (!o.footprint || !(o.top > base + 2.4) || o.top > y + 0.75 || o.top < (best ?? -Infinity)) continue;
      const dx = x - o.x, dz = z - o.z;
      if (Math.abs(dx) < o.hw + o.hl && Math.abs(dz) < o.hw + o.hl && insideRing(x, z, o.footprint)) best = o.top + 0.02;
    }
    return best;
  }
  world.walkAt = (x, z, y, g) => {
    const own = floorAt(x, z, y);
    if (own !== null) return own;
    const h = walk(x, z, y, g);
    if (y === undefined || y < h + 2.2) return h;
    const r = roofAt(x, z, y);
    return r !== null && r > h ? r : h;
  };
  // A wall only pushes somebody beside it, not somebody standing on top of it.
  world.bounds = (x, z, r, foot, px, y = 0) => {
    if (foot && y > ground + 1.6) {
      if (y > deck - 2 && floorAt(x, z, y) !== null) return null;
      const top = roofAt(x, z, y);
      if (top !== null && y > top - 0.25 && y < top + 1.2) return null;
    }
    return bounds(x, z, r, foot, px, y);
  };

  // ---------- play ----------
  let prompt = '', label = null, jumpLabel = null, hinted = false, wasNear = false, stuckOnRoof = 0, trip = null, armed = false, clock = 0, landings = 0, gazeIn = 0.5, fingers = false, glideTime = 0;
  const veil = document.createElement('div');
  veil.style.cssText = 'position:fixed;inset:0;background:#05070b;opacity:0;pointer-events:none;z-index:14;transition:opacity .32s';
  document.body.append(veil);
  const chip = airChip();
  // Under the tube lamps the player answers with a brighter albedo after dark, so no light is added.
  const skin = [];
  walker.group?.traverse((o) => { if (o.isMesh && o.material.color && !skin.some((e) => e.m === o.material)) skin.push({ m: o.material, base: o.material.color.clone() }); });
  let night = 0, lit = 1;
  const lightPlayer = (dt, share) => {
    const k = lit + (1 + night * 3.2 * share - lit) * (1 - Math.exp(-dt * 6));
    if (Math.abs(k - lit) < 1e-4) return;
    lit = k;
    for (const e of skin) e.m.color.copy(e.base).multiplyScalar(k);
  };
  const at = () => { const u = lu(walker.x, walker.z), v = lv(walker.x, walker.z); return [u, v]; };
  const airCalls = {
    sound: (event, strength) => game.sound(event, null, strength),
    wind: () => windVoice(game.audio),
    bump(speed) { game.sound('crash', walker, 0.3); game.hurt(Math.max(0, speed - 6) * 1.6); },
    landed(r) {
      landings++;
      game.sound('land', walker, r.soft ? 0.7 : 1.2);
      if (r.hop) return;
      if (r.canopy) game.sound('flap', walker, 0.9);
      const strong = game.hurt(r.hurt);
      if (r.canopy && !strong) {
        game.cheer(walker);
        game.toast(r.water ? 'Water landing! Swim to the bank' : r.vehicle ? 'Landed on a vehicle!' : r.soft ? 'Smooth landing!' : 'Hard landing · Flare before you touch down', 3);
      } else if (!strong && r.hurt > 0) game.toast('Careful!', 2);
      return strong;
    },
  };

  // Out of sight for a moment, and there: `to` = { at: [x, z], y, yaw }, y null for the street.
  function travel(to, words) {
    trip = { to, words, t: 0, done: false };
    veil.style.opacity = 1;
    game.sound('handle', walker, 0.8);
  }
  // Stepping into a marker is enough. The one he arrives beside waits until he has been outside it.
  function onMarker() {
    const [u, v] = at();
    const hit = markers.find((m) => Math.abs(walker.y - m.y) < 0.9 && Math.hypot(u - m.u, v - m.v) < REACH);
    if (!hit) armed = true;
    return armed && walker.ground ? hit : null;
  }
  const nearRack = () => {
    if (walker.y < deck - 0.5 || dive.wearing) return false;
    return Math.hypot(lu(walker.x, walker.z) - launch.rack.u, lv(walker.x, walker.z) - launch.rack.v) < 2.1;
  };
  // Landed on some rooftop: a door and stairs lead down, wherever the map has only a slab.
  function roofExit() {
    if (!walker.ground || walker.y > deck - 1 && floorAt(walker.x, walker.z, walker.y) !== null) return false;
    const r = roofAt(walker.x, walker.z, walker.y);
    return r !== null && Math.abs(walker.y - r) < 0.5 && r - world.terrainAt(walker.x, walker.z) > 2.4;
  }
  function openGround(x0, z0) {
    for (let r = 2; r < 60; r += 1.5) for (let k = 0; k < 16; k++) {
      const a = k * Math.PI / 8 + r, x = x0 + Math.cos(a) * r, z = z0 + Math.sin(a) * r, y = walk(x, z, world.terrainAt(x, z));
      if (world.buildingAt?.(x, z) || world.containsBuilding?.(x, z, 0.5) || world.waterDepth?.(x, z, y) > 0.2 || bounds(x, z, 0.6, true, x, y)) continue;
      if (world.near(z).some((o) => (o.top ?? 99) > y + 0.2 && Math.hypot(o.x - x, o.z - z) < o.hw + o.hl + 0.8 && hits(o, x, z))) continue;
      return { x, y, z };
    }
    return null;
  }
  const hits = (o, x, z) => {
    if (o.footprint) return insideRing(x, z, o.footprint);
    const dx = x - o.x, dz = z - o.z;
    return Math.abs(dx * o.c - dz * o.s) < o.hw + 0.6 && Math.abs(dx * o.s + dz * o.c) < o.hl + 0.6;
  };

  function control(dt, on) {
    prompt = ''; label = jumpLabel = null; fingers = on.touch;
    if (dive.phase && !on.free) { dive.abort(); chip.show(false); }
    if (trip) {
      trip.t += dt;
      if (trip.t > 0.4 && !trip.done) {
        trip.done = true; armed = false;
        const { at: [x, z], y, yaw: facing } = trip.to;
        Object.assign(walker, { x, z, y: y ?? world.walkAt(x, z, world.terrainAt(x, z)), yaw: facing ?? walker.yaw, vx: 0, vz: 0, vy: 0, speed: 0, ground: true });
        on.resetCamera(facing);
        if (trip.words) game.toast(trip.words, 4);
        veil.style.opacity = 0;
      }
      if (trip.t > 0.72) trip = null;
      return { hold: true };
    }
    if (!on.free) return null;
    if (dive.phase) {
      const canOpen = dive.phase === 'fall' && dive.wearing, gliding = dive.phase === 'canopy' && dive.inflated > 0.9;
      jumpLabel = canOpen ? 'Open' : dive.phase === 'canopy' ? 'Flare' : null;
      glideTime = gliding ? glideTime + dt : 0;
      if (canOpen) prompt = on.touch ? 'Open · Open the parachute' : 'Space · Open the parachute';
      // Asked for when it works: brakes pulled any higher are spent before the ground is there.
      else if (gliding && dive.air.altitude < Math.max(7.5, -dive.velocity.y * 1.6)) prompt = on.touch ? 'Flare · Now!' : 'S / Space · Flare now!';
      else if (gliding && glideTime < 6) prompt = on.touch ? 'Stick · Turn, forward faster, back slower' : 'A / D · Turn   W · Dive   S · Slow down';
      return { used: true };
    }
    if (on.wasted) return null;
    const marker = onMarker();
    if (marker) {
      travel(marker.to, marker !== markers[0] ? '' : dive.wearing ? 'Biscomaun rooftop · Jump from the parapet' : 'Biscomaun rooftop · Take a parachute, then jump');
      return { hold: true };
    }
    if (nearRack()) {
      prompt = 'F · Put on the parachute'; label = 'Pack';
      if (on.use) {
        dive.wear(true);
        game.sound('seat', walker, 1);
        game.toast(on.touch ? 'Jump from the parapet · Open to deploy' : 'Jump from the parapet · Space to open', 4);
        return { used: true };
      }
    } else if (roofExit()) {
      stuckOnRoof += dt;
      if (stuckOnRoof > 0.4) { prompt = 'F · Take the stairs down'; label = 'Down'; }
      if (prompt && on.use) {
        const p = openGround(walker.x, walker.z);
        if (p) { travel({ at: [p.x, p.z], y: p.y }, ''); return { used: true }; }
      }
    } else stuckOnRoof = 0;
    // the parapet is chest-high for a jump: Space in front of it climbs up
    if (on.jump && walker.ground && !on.crouch && launch.climb(walker)) { walker.climb = 5.75; jumpLabel = 'Climb'; }
    const [u, v] = at(), close = Math.abs(u) < 26 && v > 0 && v < 34 && Math.abs(walker.y - ground) < 3;
    if (close && !wasNear && !hinted) { hinted = true; game.toast('Biscomaun · Step into the yellow marker to go to the roof', 4); }
    wasNear = close;
    return null;
  }

  const underLamp = () => {
    if (Math.abs(walker.y - deck) > 1.5) return false;
    const [u, v] = at();
    return Math.hypot(u - launch.rack.u, v - launch.rack.v) < 4.5;
  };
  const onPorch = () => { const [u, v] = at(); return Math.abs(walker.y - ground) < 0.6 && porchFloor(u, v, ground) !== null; };
  const api = {
    ground, deck, toWorld, dive, markers, rack: launch.rack, launch, floorAt,
    get prompt() { return fingers ? prompt.replace(/^F · /, '') : prompt; },
    get useLabel() { return label; },
    get jumpLabel() { return jumpLabel; },
    get travelling() { return !!trip; },
    get airborne() { return !!dive.phase; },
    get landings() { return landings; },
    entrance: { ...(([x, z]) => ({ x, z }))(toWorld(0, 4.5)), y: ground },
    control,
    /** True while the fall or the canopy moves the player this tick. */
    drive(dt, input) {
      const edge = walker.y > deck - 0.5 ? dive.edgeAhead() : null;
      if (edge) dive.leap(airCalls, edge.x, edge.z);
      else if (dive.shouldTake()) dive.begin(airCalls);
      else dive.floatOff();
      if (!dive.phase) { dive.runOut(dt, input); return false; }
      dive.update(dt, input);
      if (dive.phase && (gazeIn -= dt) < 0) { gazeIn = 0.9; game.gaze(walker, world.terrainAt(walker.x, walker.z)); }
      return true;
    },
    after(dt) {
      dive.settleBody(dt);
      dive.fitPack();
      guard?.(dt, walker);
    },
    /** Per drawn frame, after the ordinary camera. */
    frame(camera, camS, dt, shake, onFoot) {
      const p = camera.position, d = Math.hypot(p.x - ox, p.z - oz);
      clock += dt;
      for (const m of markers) m.model.update(clock, game.reducedMotion, night, p.distanceTo(m.model.root.position), onFoot);
      porch.visible = d < 360;
      roof.visible = d < 900;
      const up = p.y > deck - 14;
      if (up !== roofShade) { roofShade = up; for (const o of casters) o.castShadow = up; }
      packs[1].visible = packs[2].visible = p.y > deck - 6 && d < 90;
      spare.visible = packs[1].visible && !dive.wearing;
      dive.setPackVisible(onFoot);   // on his back it goes out of sight with him
      chip.show(!!dive.phase && dive.phase !== 'swim' && dive.phase !== 'out');
      if (dive.phase) chip.set(dive.air.height, dive.air.speed);
      lightPlayer(dt, !onFoot || dive.phase ? 0 : underLamp() || onPorch() ? 0.5 : 0);
      dive.tidy(dt);
      if (!onFoot) return;
      dive.frame(camera, camS, dt, shake);
    },
    abort() { if (dive.phase) dive.abort(); },
    setNight(n) { night = n; M.setNight(n); dive.setNight(n); },
  };
  return api;
}
export { fallDamage };

const STEPS = 4, TREAD = 0.32, PORCH_D = 2.3, PORCH_W = 7.4;
function porchFloor(u, v, ground) {
  const reach = PORCH_D + STEPS * TREAD;
  if (Math.abs(u) > PORCH_W / 2 || v < 0 || v > reach) return null;
  return v < PORCH_D ? ground : ground - (Math.floor((v - PORCH_D) / TREAD) + 1) * (0.7 / (STEPS + 1));
}

// ---------- building kit ----------
function kit(root) {
  const parts = new Map();
  const add = (material, g, color) => {
    if (material.vertexColors) g = paint(g, color ?? 0xffffff, {}, true); else if (g.index) g = g.toNonIndexed();
    (parts.get(material) || parts.set(material, []).get(material)).push(g);
  };
  const box = (m, w, h, d, u, y, v, color, ry = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (ry) g.rotateY(ry);
    add(m, g.translate(u, y + h / 2, v), color);
  };
  const cyl = (m, r0, r1, h, u, y, v, color, seg = 16) => add(m, new THREE.CylinderGeometry(r1, r0, h, seg).translate(u, y + h / 2, v), color);
  const rod = (m, a, b, r, color) => {
    const from = new THREE.Vector3(...a), way = new THREE.Vector3(...b).sub(from), L = way.length();
    add(m, new THREE.CylinderGeometry(r, r, L, 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.divideScalar(L))).translate(...from.addScaledVector(way, L / 2).toArray()), color);
  };
  // a printed panel facing +v (turn = 0), +u (PI/2), -u (-PI/2) or -v (PI)
  const panel = (m, w, h, u, y, v, turn = 0) => add(m, new THREE.PlaneGeometry(w, h).rotateY(turn).translate(u, y, v));
  const tiled = (m, w, d, u, y, v, size, flip) => {
    const g = new THREE.PlaneGeometry(w, d).rotateX(flip ? Math.PI / 2 : -Math.PI / 2).translate(u, y, v), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / size, uv.getY(i) * d / size);
    add(m, g);
  };
  const done = (shadow = true) => {
    for (const [material, list] of parts) {
      const mesh = new THREE.Mesh(merge(list), material);
      mesh.name = root.name; mesh.castShadow = shadow && !material.transparent && !material.userData.flat; mesh.receiveShadow = true;
      mesh.userData.warmOnLoad = true;
      mesh.matrixAutoUpdate = false;
      root.add(mesh);
      for (const g of list) g.dispose();
    }
    parts.clear();
  };
  return { add, box, cyl, rod, panel, tiled, done };
}

function buildPorch(root, M, solid) {
  const k = kit(root), W = PORCH_W;
  // platform and steps in red-oxide cement with a pale nosing
  k.box(M.painted, W, 0.75, PORCH_D + 0.1, 0, -0.75, PORCH_D / 2 - 0.05, 0xb9b2a4);
  k.tiled(M.mosaic, W, PORCH_D, 0, 0.004, PORCH_D / 2, 2.4);
  const h = 0.7 / (STEPS + 1);
  for (let i = 1; i <= STEPS; i++) {
    k.box(M.painted, W, 0.78 - i * h, TREAD, 0, -0.78, PORCH_D + (i - 0.5) * TREAD, 0x9a4a35);
    k.box(M.painted, W, 0.03, 0.05, 0, -i * h - 0.03, PORCH_D + i * TREAD - 0.022, 0xd8cfb9);
  }
  k.box(M.painted, W, 0.03, 0.05, 0, -0.028, PORCH_D - 0.02, 0xd8cfb9);
  // cheek walls with planters
  for (const e of [-1, 1]) {
    k.box(M.painted, 0.4, 0.98, PORCH_D + STEPS * TREAD, e * (W / 2 + 0.2), -0.75, (PORCH_D + STEPS * TREAD) / 2, 0xece7db);
    k.box(M.painted, 0.5, 0.08, PORCH_D + STEPS * TREAD + 0.08, e * (W / 2 + 0.2), 0.23, (PORCH_D + STEPS * TREAD) / 2, 0x1f7a4a);
    solid(e * (W / 2 + 0.2), (PORCH_D + STEPS * TREAD) / 2, 0.42, PORCH_D + STEPS * TREAD, -0.9, 0.3);
    for (const v of [0.5, 1.5, 3.2]) {
      k.cyl(M.painted, 0.13, 0.19, 0.28, e * (W / 2 + 0.2), 0.31, v, 0xa9502f, 12);
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4, r = 0.1 + (i % 3) * 0.05;
        k.add(M.painted, new THREE.IcosahedronGeometry(0.12, 0).scale(0.6, 1.5, 0.35).rotateY(a).translate(e * (W / 2 + 0.2) + Math.cos(a) * r, 0.72 + (i % 4) * 0.07, v + Math.sin(a) * r), i % 2 ? 0x3f7a35 : 0x5b8f42);
      }
    }
    // round columns of the canopy
    k.cyl(M.painted, 0.2, 0.18, 3.25, e * 2.95, 0, 1.95, 0xf1eee6, 20);
    k.cyl(M.painted, 0.25, 0.25, 0.32, e * 2.95, 0, 1.95, 0x1f7a4a, 20);
    k.cyl(M.painted, 0.2, 0.3, 0.16, e * 2.95, 3.1, 1.95, 0xf1eee6, 20);
    solid(e * 2.95, 1.95, 0.42, 0.42, 0, 3.2);
  }
  // cantilevered canopy, the curved front edge of the seventies
  k.box(M.painted, 8.6, 0.26, 3.3, 0, 3.22, 1.6, 0xf4f1e9);
  k.box(M.painted, 8.7, 0.1, 3.36, 0, 3.46, 1.62, 0x1f7a4a);
  k.box(M.painted, 8.6, 0.07, 0.1, 0, 3.17, 3.2, 0x1f7a4a);
  k.panel(M.board, 7.6, 1.02, 0, 4.12, 3.0);
  k.box(M.painted, 7.8, 1.2, 0.08, 0, 3.52, 2.95, 0x213a5c);
  for (const u of [-3, 0, 3]) k.box(M.painted, 0.05, 1, 0.9, u, 3.5, 2.45, 0x6b7074);
  for (const u of [-2, 2]) k.box(M.tube, 1.2, 0.05, 0.07, u, 3.13, 1.6);
  // doorway: green frames and dark glass, two closed leaves with brass pulls, a fanlight over them
  const DW = 2.5, DH = 2.35, OPEN = 5.5;
  const frame = (w, hh, d, u, y, v) => k.box(M.painted, w, hh, d, u, y, v, 0x1c5a3a);
  k.box(M.pane, OPEN, 3.2, 0.02, 0, 0, -0.14);
  frame(OPEN + 0.05, 0.12, 0.24, 0, DH, -0.12); frame(OPEN + 0.05, 0.12, 0.24, 0, 3.1, -0.12);
  for (const u of [-OPEN / 2, -DW / 2 - 0.05, DW / 2 + 0.05, OPEN / 2]) frame(0.1, 3.2, 0.24, u, 0, -0.12);
  for (const e of [-1, 1]) {
    const mid = e * (DW + OPEN) / 4 + e * 0.02, w = (OPEN - DW) / 2 - 0.1, leaf = e * DW / 4;
    k.box(M.painted, w, 0.55, 0.16, mid, 0, -0.12, 0xd9d3c4);
    frame(0.05, DH, 0.08, mid, 0, -0.12); frame(w, 0.05, 0.1, mid, 1.45, -0.12);
    for (const [y, h] of [[0, 0.16], [1.0, 0.09], [DH - 0.12, 0.12]]) frame(DW / 2 - 0.02, h, 0.07, leaf, y, -0.1);
    for (const u of [e * 0.045, e * (DW / 2 - 0.05)]) frame(0.07, DH, 0.07, u, 0, -0.1);
    k.box(M.metal, 0.035, 0.5, 0.05, e * 0.15, 0.92, -0.04, 0xc9a24b);
  }
  for (const u of [-1.8, -0.6, 0.6, 1.8]) frame(0.05, 0.65, 0.08, u, DH + 0.1, -0.12);
  k.add(M.pool, new THREE.PlaneGeometry(9, 5).rotateX(-Math.PI / 2).translate(0, 0.02, 1.6));
  // guard's corner
  k.box(M.painted, 0.44, 0.04, 0.42, 2.1, 0.42, 0.75, 0x7b4a2c);
  k.box(M.painted, 0.44, 0.5, 0.035, 2.1, 0.5, 0.55, 0x7b4a2c);
  for (const [a, b] of [[-0.19, -0.18], [0.19, -0.18], [-0.19, 0.18], [0.19, 0.18]]) k.box(M.painted, 0.035, 0.42, 0.035, 2.1 + a, 0, 0.75 + b, 0x5c3620);
  k.box(M.painted, 0.5, 0.03, 0.34, 2.95, 0.72, 0.72, 0x6b4126); k.box(M.painted, 0.05, 0.72, 0.3, 2.95, 0, 0.72, 0x6b4126);
  k.box(M.painted, 0.3, 0.03, 0.22, 2.95, 0.75, 0.72, 0x274b7a); k.cyl(M.painted, 0.035, 0.035, 0.24, 3.12, 0.75, 0.62, 0x9fc3d8, 10);
  solid(2.1, 0.75, 0.46, 0.5, 0, 1.3);   // his chair, with him on it
  solid(2.95, 0.72, 0.52, 0.36, 0, 0.8);
  // A-board for the jump
  for (const e of [-1, 1]) k.add(M.poster, new THREE.PlaneGeometry(0.78, 1.12).rotateX(-0.16 * e).rotateY(e < 0 ? Math.PI : 0).translate(-2.1, 0.58, 1.35 + e * 0.1));
  solid(-2.1, 1.35, 0.8, 0.3, 0, 1.1);
  k.done();
}

function buildRoof(root, M, solid, { RISE, ring, centre, lu, lv, world, ground }) {
  const k = kit(root), y = RISE;
  // parapet round the footprint, in the root's frame
  const grow = 0.3, pts = ring.map(([x, z]) => {
    const d = Math.hypot(x - centre.x, z - centre.z);
    return [x + ((x - centre.x) / d) * grow, z + ((z - centre.z) / d) * grow];
  });
  const local = pts.map(([x, z]) => [lu(x, z), lv(x, z)]);
  const T = 0.3;
  const edges = local.map((p, i) => {
    const q = local[(i + 1) % local.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    return { u: (p[0] + q[0]) / 2, v: (p[1] + q[1]) / 2, L, tu: (q[0] - p[0]) / L, tv: (q[1] - p[1]) / L };
  });
  const [mu, mv] = [lu(centre.x, centre.z), lv(centre.x, centre.z)];
  for (const e of edges) {
    e.nu = -e.tv; e.nv = e.tu;
    if ((e.u - mu) * e.nu + (e.v - mv) * e.nv < 0) { e.nu *= -1; e.nv *= -1; }
    e.turn = Math.atan2(-e.tv, e.tu);
    k.box(M.painted, e.L + 0.1, PARAPET, T, e.u, y, e.v, 0xeeeae0, e.turn);
    k.box(M.painted, e.L + 0.2, 0.07, T + 0.1, e.u, y + PARAPET - 0.03, e.v, 0xcfc9bb, e.turn);
    k.box(M.painted, e.L, 0.24, T + 0.02, e.u, y + 0.02, e.v, 0x8c9a86, e.turn);
    if (e !== edges[1]) solid(e.u, e.v, e.L, T, RISE, RISE + PARAPET - 0.03, e.turn);
    else for (const s of [-1, 1]) {   // open where the steps to the plank cross it
      const w = e.L / 2 - 0.8, d = s * (0.8 + w / 2);
      solid(e.u + e.tu * d, e.v + e.tv * d, w, T, RISE, RISE + PARAPET - 0.03, e.turn);
    }
  }
  // the terrace itself: weathered lime concrete with a tar joint grid
  {
    const shape = new THREE.Shape(local.map(([u, v]) => new THREE.Vector2(u, -v)));
    const g = new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y + 0.012, 0), uv = g.attributes.uv, p = g.attributes.position;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 6, p.getZ(i) / 6);
    k.add(M.terrace, g);
  }
  // the restaurant drum, its overhanging floor and the crown are solid
  const disc = (r, y0, y1) => {
    const o = world.addOBB(centre.x, centre.z, r, r, 0, ground + RISE + y0, y1 - y0);
    o.footprint = Array.from({ length: 24 }, (_, i) => [centre.x + Math.cos(i * Math.PI / 12) * r, centre.z + Math.sin(i * Math.PI / 12) * r]);
  };
  disc(10.9, -0.4, 3); disc(13.5, 3, 8.6); disc(6.8, 8.6, 13.5);
  const core = world.addOBB(-306, 63.5, 4.5, 3.25, 0, ground + RISE - 0.2, 4.5);
  core.footprint = [[-310.5, 60.25], [-301.5, 60.25], [-301.5, 66.75], [-310.5, 66.75]];

  // the stair head, its steel door towards the terrace
  const cu = 6.4, hu0 = 4.85, hu1 = 7.95, hv0 = HOUSE_V - 1.45, hv1 = HOUSE_V + 1.45, H = 3.5;
  const face = (w, h, d, u, y0, v) => k.box(M.painted, w, h, d, u, y + y0, v, 0xe9e4d6);
  const g0 = HOUSE_V - DOOR_W / 2, g1 = HOUSE_V + DOOR_W / 2;
  face(0.2, H, hv1 - hv0, hu1, 0, (hv0 + hv1) / 2); face(hu1 - hu0, H, 0.2, (hu0 + hu1) / 2, 0, hv0); face(hu1 - hu0, H, 0.2, (hu0 + hu1) / 2, 0, hv1);
  face(0.2, H, g0 - hv0, hu0, 0, (hv0 + g0) / 2); face(0.2, H, hv1 - g1, hu0, 0, (g1 + hv1) / 2); face(0.2, H - DOOR_H, DOOR_W, hu0, DOOR_H, HOUSE_V);
  k.box(M.painted, hu1 - hu0 + 0.7, 0.18, hv1 - hv0 + 0.7, (hu0 + hu1) / 2, y + H, (hv0 + hv1) / 2, 0xd3cdbf);
  for (const e of [-1, 1]) k.box(M.metal, 0.36, DOOR_H, 0.08, hu0 + 0.1, y, HOUSE_V + e * (DOOR_W / 2 + 0.04), 0x8f9595);
  k.box(M.metal, 0.36, 0.1, DOOR_W + 0.16, hu0 + 0.1, y + DOOR_H, HOUSE_V, 0x8f9595);
  k.box(M.painted, 1.2, 0.09, hv1 - hv0 + 0.3, hu0 - 0.55, y + 2.72, (hv0 + hv1) / 2, 0x1f7a4a);
  k.box(M.tube, 0.05, 0.05, 1.1, hu0 - 0.12, y + 2.62, HOUSE_V);
  k.box(M.metal, 0.05, DOOR_H, DOOR_W, hu0, y, HOUSE_V, 0x55656a); k.box(M.metal, 0.06, 0.05, 0.16, hu0 - 0.04, y + 1.02, HOUSE_V + 0.42, 0xc4c9c8);
  k.panel(M.stairs, 0.9, 0.24, hu0 - 0.108, y + 3.05, HOUSE_V, -Math.PI / 2);
  solid(cu, HOUSE_V, hu1 - hu0 + 0.2, hv1 - hv0 + 0.2, RISE, RISE + H);
  // louvre and ladder on the machine room, tanks on top
  for (let i = 0; i < 6; i++) k.box(M.metal, 0.05, 0.05, 1.1, hu1 + 0.12, y + 1.6 + i * 0.13, (hv0 + hv1) / 2, 0x6c7473);
  for (const e of [-0.2, 0.2]) k.box(M.metal, 0.04, H + 0.7, 0.04, cu + 0.6 + e, y, hv1 + 0.22, 0x8a4a2a);
  for (let i = 0; i < 12; i++) k.box(M.metal, 0.4, 0.03, 0.03, cu + 0.6, y + 0.3 + i * 0.32, hv1 + 0.22, 0x8a4a2a);
  const tank = (u, y0, v, r, h, color = 0x17191b) => {
    k.cyl(M.painted, r, r, h, u, y0, v, color, 22); k.cyl(M.painted, r, r * 0.35, h * 0.16, u, y0 + h, v, color, 22); k.cyl(M.painted, r * 0.34, r * 0.34, 0.09, u, y0 + h * 1.16, v, color, 14);
    for (let i = 1; i < 6; i++) k.add(M.painted, new THREE.TorusGeometry(r, 0.022, 5, 22).rotateX(Math.PI / 2).translate(u, y0 + (h * i) / 6, v), 0x26292c);
  };
  tank(cu - 0.65, y + H + 0.18, -11.1, 0.62, 1.35); tank(cu + 0.75, y + H + 0.18, -10.1, 0.62, 1.35, 0x2b5d8c);

  // around the drum: tanks on a steel stand, pipes, dish, aerials, cooling units
  const free = (a, r) => [mu + Math.cos(a) * r, mv + Math.sin(a) * r];
  const at = (a, r) => { const [u, v] = free(a, r); return { u, v, turn: -a }; };
  for (const [a, r] of [[2.5, 15.2], [2.72, 15.2]]) {
    const p = at(a, r);
    for (const [e, f] of [[-0.55, -0.55], [0.55, -0.55], [-0.55, 0.55], [0.55, 0.55]]) k.box(M.metal, 0.08, 1.1, 0.08, p.u + e, y, p.v + f, 0x59605f);
    k.box(M.metal, 1.4, 0.08, 1.4, p.u, y + 1.1, p.v, 0x59605f); tank(p.u, y + 1.18, p.v, 0.68, 1.6);
    solid(p.u, p.v, 1.4, 1.4, RISE, RISE + 3);
  }
  for (const [a, r] of [[-2.55, 14.6], [-2.35, 14.6], [3.05, 14.8]]) {
    const p = at(a, r);
    k.box(M.metal, 0.95, 1.05, 0.95, p.u, y + 0.12, p.v, 0xc3c6c1, p.turn); k.add(M.metal, new THREE.TorusGeometry(0.33, 0.03, 6, 20).rotateX(Math.PI / 2).translate(p.u, y + 1.18, p.v), 0x565c5c);
    k.cyl(M.metal, 0.3, 0.3, 0.02, p.u, y + 1.17, p.v, 0x2c3132, 16);
    solid(p.u, p.v, 1, 1, RISE, RISE + 1.2, p.turn);
  }
  {
    const p = at(1.9, 15.4), dish = new THREE.SphereGeometry(1.5, 22, 8, 0, Math.PI * 2, 0, 0.74).rotateX(-Math.PI / 2 - 0.62).rotateY(1.1);
    k.add(M.dish, dish.translate(p.u, y + 2.7, p.v), 0xd6d8d4);
    k.cyl(M.metal, 0.08, 0.08, 1.7, p.u, y, p.v, 0x7b8180, 10); k.box(M.painted, 0.9, 0.16, 0.9, p.u, y, p.v, 0x9f9a8e); solid(p.u, p.v, 0.9, 0.9, RISE, RISE + 2);
  }
  const yagi = (a, r, h) => {
    const p = at(a, r);
    k.cyl(M.metal, 0.03, 0.022, h, p.u, y, p.v, 0x9aa1a3, 6);
    k.box(M.metal, 1.5, 0.025, 0.025, p.u, y + h - 0.2, p.v, 0xb3b9bb);
    for (let i = 0; i < 7; i++) k.box(M.metal, 0.015, 0.015, 0.95 - i * 0.08, p.u - 0.7 + i * 0.23, y + h - 0.2, p.v, 0xb3b9bb);
  };
  yagi(1.55, 16.4, 3.4); yagi(-2.9, 16.4, 4.2); yagi(0.75, 16.4, 3);
  // pipes that follow the drum
  for (const [r, h, color] of [[11.3, 0.12, 0xb8bdbb], [11.5, 0.12, 0x2f6d8c], [11.42, 0.3, 0x8f5a39]])
    k.add(M.metal, new THREE.TorusGeometry(r, 0.05, 6, 44, Math.PI * 1.05).rotateX(Math.PI / 2).rotateY(-2.1).translate(mu, y + h, mv), color);
  // plastic chairs and a carrom-board table where the staff take tea
  {
    const p = at(-0.9, 14.6);
    k.box(M.painted, 0.75, 0.04, 0.75, p.u, y + 0.66, p.v, 0xb98a52); for (const [e, f] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) k.box(M.painted, 0.04, 0.66, 0.04, p.u + e, y, p.v + f, 0x6b4a30);
    solid(p.u, p.v, 0.78, 0.78, RISE, RISE + 0.7);
    for (const [e, color] of [[-1, 0x9c1e22], [1, 0x1f5c94]]) {
      k.box(M.painted, 0.44, 0.04, 0.44, p.u + e * 0.8, y + 0.42, p.v, color); k.box(M.painted, 0.04, 0.45, 0.44, p.u + e * 1.01, y + 0.45, p.v, color);
      for (const [f, g] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) k.box(M.painted, 0.04, 0.42, 0.04, p.u + e * 0.8 + f, y, p.v + g, color);
    }
    k.cyl(M.painted, 0.1, 0.09, 0.2, p.u + 0.1, y + 0.7, p.v, 0x9aa1a3, 12); k.cyl(M.painted, 0.03, 0.035, 0.06, p.u - 0.16, y + 0.7, p.v + 0.12, 0xc5a071, 8);
  }

  // The jump: steps up to the parapet on the corner that looks across to the Maidan, and a plank beyond it.
  const e = edges[1], inU = -e.nu, inV = -e.nv, turn = e.turn, foot = (d, side = 0) => [e.u + inU * d + e.tu * side, e.v + inV * d + e.tv * side];
  const STEP = 1.5;
  for (const [d, h, depth] of [[0.4, 0.6, 0.5], [0.85, 0.3, 0.9]]) {
    const [u, v] = foot(d); k.box(M.painted, STEP, h, depth, u, y, v, 0xb4ab9a, turn); k.box(M.painted, STEP + 0.02, 0.04, 0.06, ...(([a, b]) => [a, y + h - 0.02, b])(foot(d + depth / 2 - 0.02)), 0xe0b21c, turn);
  }
  { const [u, v] = foot(-0.55); k.box(M.painted, 1.2, 0.06, 1.7, u, y + PARAPET + 0.04, v, 0x9c7a50, turn); }
  for (const s of [-0.38, 0.38]) { const [u, v] = foot(-0.52, s); k.box(M.painted, 0.09, 0.1, 1.6, u, y + PARAPET - 0.06, v, 0x6f5232, turn); }   // joists it lies on
  for (let i = 0; i < 5; i++) { const [u, v] = foot(-1.32, -0.42 + i * 0.21); k.box(M.painted, 0.2, 0.012, 0.14, u, y + PARAPET + 0.092, v, i % 2 ? 0xf2efe6 : 0xc0221c, turn); }
  for (const s of [-0.78, 0.78]) {
    const [u, v] = foot(0.05, s); k.cyl(M.metal, 0.03, 0.03, 1.05, u, y + PARAPET, v, 0xd0b03a, 8);
    const [a, b] = foot(0.95, s); k.cyl(M.metal, 0.03, 0.03, 1.4, a, y, b, 0xd0b03a, 8);
    // the handrail from post to post, and on along the plank
    k.rod(M.metal, [a, y + 1.38, b], [u, y + PARAPET + 1.03, v], 0.024, 0xd0b03a);
    const [o, p] = foot(-1.1, s * 0.72); k.cyl(M.metal, 0.03, 0.03, 1.05, o, y + PARAPET, p, 0xd0b03a, 8);
    k.rod(M.metal, [u, y + PARAPET + 1.03, v], [o, y + PARAPET + 1.03, p], 0.024, 0xd0b03a);
  }
  // windsock
  { const [u, v] = foot(0.45, -6.4); k.cyl(M.metal, 0.03, 0.025, 3.2, u, y, v, 0xe6e4dc, 8); for (let i = 0; i < 5; i++) k.add(M.painted, new THREE.CylinderGeometry(0.16 - i * 0.018, 0.178 - i * 0.018, 0.26, 12, 1).rotateZ(Math.PI / 2 + 0.25).translate(u - 0.16 - i * 0.25, y + 3.1 - i * 0.064, v), i % 2 ? 0xf4f1ea : 0xf07a22); }
  // rack and stall of the parachute club
  const [ru, rv] = foot(3.1, 3.4), face2 = Math.atan2(e.tu * -1, e.tv * -1);
  const rot = (du, dv) => [ru + du * Math.cos(face2) + dv * Math.sin(face2), rv - du * Math.sin(face2) + dv * Math.cos(face2)];
  const stall = (w, h, d, du, y0, dv, color, m = M.painted) => { const [u, v] = rot(du, dv); k.box(m, w, h, d, u, y + y0, v, color, face2); };
  stall(2.5, 0.12, 0.95, 0, 0, 0, 0x6b4a30);
  for (const s of [-1.18, 1.18]) { stall(0.07, 2.35, 0.07, s, 0, -0.4, 0x7a5737); stall(0.07, 2.2, 0.07, s, 0, 0.42, 0x7a5737); }
  // a hook on the bar for each pack, and the loop it hangs by
  for (const du of [-0.95, -0.4, 0.15]) { stall(0.022, 0.022, 0.5, du, 1.79, -0.12, 0xb9bec2, M.metal); stall(0.022, 0.05, 0.022, du, 1.8, 0.12, 0xb9bec2, M.metal); for (const s of [-0.03, 0.03]) stall(0.022, 0.13, 0.012, du + s, 1.68, 0.075, 0xe8761e); stall(0.082, 0.02, 0.03, du, 1.8, 0.075, 0xe8761e); }
  stall(2.45, 0.06, 0.06, 0, 1.72, -0.36, 0x7a5737); stall(2.45, 1.0, 0.03, 0, 0.12, -0.4, 0x8a6440);
  for (const [i, color] of [0xf47b20, 0xf3f1ea, 0x12803a].entries()) { const [u, v] = rot(-0.87 + i * 0.87, 0); k.add(M.painted, new THREE.BoxGeometry(0.87, 0.025, 1.25).rotateX(0.13).rotateY(face2).translate(u, y + 2.36, v), color); }
  { const [u, v] = rot(0, 0.66); k.add(M.poster2, new THREE.PlaneGeometry(2.3, 0.42).rotateY(face2).translate(u, y + 2.14, v)); }
  stall(0.7, 0.42, 0.5, 0.82, 0.12, 0.1, 0x3c5c43); stall(0.72, 0.05, 0.52, 0.82, 0.54, 0.1, 0x2c4632);
  solid(ru, rv, 2.5, 0.95, RISE, RISE + 1.4, face2);
  // tube lamps for the evening jumpers: over the counter, over the stair door, on the rail
  stall(1.2, 0.05, 0.06, 0, 2.2, 0.38, undefined, M.tube);
  k.box(M.tube, 0.05, 0.05, 0.9, 4.76, y + 2.62, HOUSE_V);
  for (const [u, v, d] of [[...rot(0, 0.9), 7], [3.4, HOUSE_V, 6.5], [...foot(1.6, 0), 5]])
    k.add(M.pool, new THREE.PlaneGeometry(d, d).rotateX(-Math.PI / 2).translate(u, y + 0.03, v));
  k.done();

  // surfaces of the steps, the parapet and the plank
  const near = (x, z) => { const du = lu(x, z) - e.u, dv = lv(x, z) - e.v; return [du * inU + dv * inV, du * e.tu + dv * e.tv]; };
  const deck = ground + RISE;
  function edgeDistance(x, z) {
    const u = lu(x, z), v = lv(x, z);
    let best = Infinity;
    for (const o of edges) {
      const a = (u - o.u) * o.tu + (v - o.v) * o.tv;
      if (Math.abs(a) < o.L / 2 + 0.1) best = Math.min(best, Math.abs((u - o.u) * o.nu + (v - o.v) * o.nv));
    }
    return best;
  }
  const [pu, pv] = rot(-0.1, 1.1), [hu, hv] = rot(-0.4, -0.12);
  return {
    edge: pts, rack: { u: pu, v: pv }, hang: { u: hu, v: hv, turn: face2 + Math.PI, slot: (du) => rot(du, -0.12) },
    plank: { d: -1.2 }, foot: (d, side) => { const [u, v] = foot(d, side); return { u, v }; }, out: { nu: e.nu, nv: e.nv },
    surface(x, z, y0) {
      const [d, side] = near(x, z);
      if (Math.abs(side) < 0.78 && d > -1.42 && d < 1.35) {
        if (Math.abs(side) < 0.56 || d > -0.2) {
          if (d < 0.31) return y0 > deck + 0.35 ? deck + PARAPET + 0.1 : d > -0.2 ? deck : null;
          return d < 0.65 ? deck + 0.6 : deck + 0.3;
        }
      }
      if (y0 > deck + PARAPET - 0.3 && edgeDistance(x, z) < T / 2 + 0.12) return deck + PARAPET;
      return null;
    },
    climb(w) {
      if (Math.abs(w.y - deck) > 0.2) return false;
      const x = w.x + Math.sin(w.yaw) * 0.7, z = w.z + Math.cos(w.yaw) * 0.7;
      return edgeDistance(x, z) < 0.75;
    },
  };
}

// The way in: a ring on the floor, a fading column of light and an arrow that points into it.
function buildMarker() {
  const gold = 0xffc21c, root = new THREE.Group();
  root.name = 'Biscomaun marker';
  const fade = canvas(4, 128, (g, w, h) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, 'rgba(255,255,255,0)'); f.addColorStop(0.55, 'rgba(255,255,255,.22)'); f.addColorStop(1, 'rgba(255,255,255,.95)'); g.fillStyle = f; g.fillRect(0, 0, w, h); });
  const light = new THREE.MeshBasicMaterial({ map: fade, color: gold, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
  const ringMat = new THREE.MeshBasicMaterial({ color: gold, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const solidMat = new THREE.MeshStandardMaterial({ color: gold, emissive: 0xff9d00, emissiveIntensity: 0.55, roughness: 0.35 });
  const column = new THREE.Mesh(new THREE.CylinderGeometry(REACH, REACH, 1.15, 40, 1, true).translate(0, 0.6, 0), light);
  const ring = new THREE.Mesh(merge([new THREE.RingGeometry(REACH - 0.13, REACH, 48), new THREE.RingGeometry(REACH * 0.5, REACH * 0.5 + 0.05, 40)]).rotateX(-Math.PI / 2).translate(0, 0.03, 0), ringMat);
  const arrow = new THREE.Mesh(merge([new THREE.ConeGeometry(0.34, 0.52, 4).rotateX(Math.PI).toNonIndexed(), new THREE.BoxGeometry(0.22, 0.36, 0.22).rotateY(Math.PI / 4).translate(0, 0.42, 0).toNonIndexed()]), solidMat);
  for (const o of [column, ring, arrow]) { o.name = 'Biscomaun marker'; o.userData.warmOnLoad = true; root.add(o); }
  arrow.castShadow = true;
  return {
    root,
    update(t, still, night, distance, shown) {
      root.visible = shown && distance < 260;
      if (!root.visible) return;
      const beat = still ? 0 : Math.sin(t * 3);
      arrow.position.y = 2.35 + beat * 0.12; arrow.rotation.y = still ? 0 : t * 1.7;
      light.opacity = 0.72 + beat * 0.12;
      column.scale.y = 1 + beat * 0.06;
      solidMat.emissiveIntensity = 0.5 + night * 0.7;
    },
  };
}

// The watchman dozes on his chair and looks up when somebody walks past.
function seatGuard(root) {
  let avatar = null, tried = false, rest = 0;
  const hip = new THREE.Vector3();
  return (dt, player) => {
    if (avatar === null) {
      if (tried) return;
      const tpl = (A.templates || A.people).find((p) => p.checkpoint) || (A.people.length > 3 ? A.people[3] : null);
      if (!tpl) return;
      tried = true;
      avatar = new Avatar(tpl);
      avatar.shadow(true); avatar.root.name = 'Biscomaun guard';
      avatar.root.traverse((o) => { if (o.isMesh) o.userData.warmOnLoad = true; });
      root.add(avatar.root);
    }
    root.updateWorldMatrix(true, false);
    const dx = player.x - root.position.x, dz = player.z - root.position.z, d = Math.hypot(dx, dz);
    avatar.root.visible = d < 130 && Math.abs(player.y - root.position.y) < 30;
    if (!avatar.root.visible || (rest += dt) < (d < 25 ? 1 / 30 : 0.25)) return;
    avatar.root.position.set(2.1, 0, 0.74); avatar.root.rotation.set(0, 0, 0);
    avatar.move(0, rest, 'idle', 'walk2', 0, { lockFeet: false });
    root.localToWorld(hip.set(2.1, 0.5, 0.74));
    avatar.seatPose('car', 1, hip, 0.1 + Math.sin(avatar.gt * 0.7) * 0.03, 0, d < 7 ? clamp(Math.atan2(-dx, dz) * 0.4, -0.6, 0.6) : 0);
    rest = 0;
  };
}

// One loop of filtered noise, louder and brighter with speed.
function windVoice(audio) {
  const ctx = audio?.ctx;
  if (!audio?.on || !audio.outside || ctx?.state !== 'running') return null;
  if (!windVoice.buffer) {
    const n = ctx.sampleRate * 2, b = (windVoice.buffer = ctx.createBuffer(1, n, ctx.sampleRate)), a = b.getChannelData(0);
    let low = 0;
    for (let i = 0; i < n; i++) { low += (Math.random() * 2 - 1 - low) * 0.22; a[i] = low; }
    for (let i = 0; i < 4000; i++) a[n - 1 - i] = lerp(a[4000 - i], a[n - 1 - i], i / 4000);   // close the loop
  }
  const source = ctx.createBufferSource(), band = ctx.createBiquadFilter(), gain = ctx.createGain();
  source.buffer = windVoice.buffer; source.loop = true;
  band.type = 'bandpass'; band.Q.value = 0.5; gain.gain.value = 0;
  source.connect(band).connect(gain).connect(audio.outside);
  source.start();
  return {
    set(level, speed) {
      gain.gain.setTargetAtTime(level * level * 1.5 + level * 0.25, ctx.currentTime, 0.12);
      band.frequency.setTargetAtTime(260 + speed * 22, ctx.currentTime, 0.12);
    },
    stop() {
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
      source.stop(ctx.currentTime + 0.7);
      source.onended = () => { source.disconnect(); band.disconnect(); gain.disconnect(); };
    },
  };
}

// Sits where the speedometer sits in a car, so the canopy and its name stay clear.
function airChip() {
  const el = document.createElement('div');
  el.id = 'airChip';
  el.style.display = 'none';
  const cell = (name, unit) => `<span><b></b><small> ${unit}</small><em>${name}</em></span>`;
  el.innerHTML = cell('Height', 'm') + cell('Speed', 'km/h');
  (document.getElementById('hud') || document.body).append(el);
  const [h, v] = el.querySelectorAll('b');
  let shown = false, a = '', b = '';
  return {
    show(on) { if (on !== shown) { shown = on; el.style.display = on ? 'flex' : 'none'; } },
    set(height, speed) {
      const x = String(Math.round(height)), y = String(Math.round(speed * 3.6));
      if (x !== a) h.textContent = a = x;
      if (y !== b) v.textContent = b = y;
    },
  };
}

// ---------- finishes ----------
function finishes() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const print = (w, h, draw, o = {}) => { const map = canvas(w, h, draw); return std({ map, roughness: 0.75, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.12, ...o }); };
  const floor = mosaicTexture();
  const lit = {
    board: print(1536, 208, boardArt), poster: print(384, 552, posterArt, { side: THREE.DoubleSide }), poster2: print(1024, 188, rackArt),
    stairs: print(512, 136, stairArt),
  };
  const tube = std({ color: 0xf4fbff, emissive: 0xe4f3ff, emissiveIntensity: 1.6, roughness: 0.4 });
  const pane = std({ color: 0x15211f, roughness: 0.1, metalness: 0.35, emissive: 0xffdca0, emissiveIntensity: 0 });
  tube.userData.flat = true;
  // lamp light on the floor below a tube, only after dark
  const spill = canvas(128, 128, (g, w) => {
    const f = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.45, 'rgba(255,255,255,.42)'); f.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = f; g.fillRect(0, 0, w, w);
  });
  const pool = new THREE.MeshBasicMaterial({ map: spill, color: 0xdfeaf5, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const M = {
    ...lit, pool, tube, pane,
    painted: std({ vertexColors: true, roughness: 0.82 }),
    metal: std({ vertexColors: true, roughness: 0.42, metalness: 0.55 }),
    dish: std({ vertexColors: true, roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide }),
    mosaic: std({ map: floor, roughness: 0.55 }),
    terrace: std({ map: terraceTexture(), roughness: 0.95 }),
    setNight(n) {
      pool.opacity = n * 0.34;
      tube.emissiveIntensity = 1.2 + n * 2.4;
      pane.emissiveIntensity = n * 0.16;
      for (const m of Object.values(lit)) m.emissiveIntensity = 0.1 + n * 0.42;
    },
  };
  M.setNight(0);
  return M;
}
function canvas(w, h, draw) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  const paintIt = () => { const g = el.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); draw(g, w, h); };
  paintIt();
  const t = new THREE.CanvasTexture(el);
  document.fonts?.load?.('700 40px Hind', 'क').then(() => document.fonts.load('700 40px Teko')).then(() => { paintIt(); t.needsUpdate = true; }, () => {});
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const rnd = (i) => { const a = Math.sin(i * 91.7 + 13.1) * 43758.5; return a - Math.floor(a); };
function write(g, text, x, y, size, color, { font = HINDI, weight = 700, align = 'center', shade, max } = {}) {
  g.font = `${weight} ${size}px ${font}`; g.textAlign = align; g.textBaseline = 'middle';
  if (shade) { g.fillStyle = shade; g.fillText(text, x + size * 0.05, y + size * 0.06, max); }
  g.fillStyle = color; g.fillText(text, x, y, max);
}
function wear(g, w, h, amount, seed = 1) {
  for (let i = 0; i < 220; i++) {
    g.fillStyle = `rgba(${i % 3 ? '104,72,44' : '240,232,214'},${amount * (1 + i % 4)})`;
    g.fillRect(rnd(i + seed) * w, rnd(i * 3 + seed) * h, 2 + i % 6, 3 + (i * 13) % 26);
  }
}
function mosaicTexture() {
  const t = canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#cfc4a8'; g.fillRect(0, 0, w, h);
    const chips = ['#8f6a4c', '#5b5650', '#e8dfc8', '#a34a34', '#b8a884', '#3f3b38', '#d8c79c'];
    for (let i = 0; i < 5200; i++) {
      const x = rnd(i) * w, y = rnd(i * 1.7 + 5) * h, r = 1.2 + rnd(i * 2.3) * 3.6;
      g.fillStyle = chips[i % chips.length]; g.beginPath();
      g.moveTo(x - r, y - r * 0.4); g.lineTo(x + r * 0.6, y - r); g.lineTo(x + r, y + r * 0.5); g.lineTo(x - r * 0.3, y + r); g.fill();
    }
    // brass strips and an oxide-red border square
    g.strokeStyle = '#7f3325'; g.lineWidth = 20; g.strokeRect(40, 40, w - 80, h - 80);
    g.strokeStyle = 'rgba(66,52,34,.75)'; g.lineWidth = 4; g.strokeRect(0, 0, w, h);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function terraceTexture() {
  const t = canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#b5aea0'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${i % 2 ? '84,78,68' : '214,208,196'},${0.05 + rnd(i) * 0.1})`; const r = 2 + rnd(i * 3) * 13; g.fillRect(rnd(i * 5) * w, rnd(i * 7) * h, r, r * 0.7); }
    for (let i = 0; i < 9; i++) { const x = rnd(i * 11) * w, y = rnd(i * 17) * h, r = 30 + rnd(i) * 70, s = g.createRadialGradient(x, y, 2, x, y, r); s.addColorStop(0, 'rgba(58,54,44,.34)'); s.addColorStop(1, 'rgba(58,54,44,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
    g.strokeStyle = 'rgba(38,35,32,.7)'; g.lineWidth = 5; for (const p of [0, w / 2]) { g.beginPath(); g.moveTo(p, 0); g.lineTo(p, h); g.moveTo(0, p); g.lineTo(w, p); g.stroke(); }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function boardArt(g, w, h) {
  const base = g.createLinearGradient(0, 0, 0, h);
  base.addColorStop(0, '#1b4f8f'); base.addColorStop(1, '#123a6d');
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#f0ead8'; g.lineWidth = 7; g.strokeRect(11, 11, w - 22, h - 22);
  write(g, 'बिस्कोमान भवन', w * 0.27, h * 0.44, 104, '#fbf7ea', { shade: '#0a2446' });
  write(g, 'BISCOMAUN BHAWAN', w * 0.735, h * 0.45, 98, '#fbf7ea', { font: LATIN, shade: '#0a2446', max: w * 0.47 });
  write(g, 'पश्चिमी गाँधी मैदान, पटना', w * 0.27, h * 0.81, 32, '#f3d98a');
  write(g, 'WEST GANDHI MAIDAN · PATNA 800001', w * 0.735, h * 0.82, 36, '#f3d98a', { font: LATIN, weight: 500 });
  // chipped enamel at the screws
  for (const [x, y] of [[26, 26], [w - 26, 26], [26, h - 26], [w - 26, h - 26]]) { g.fillStyle = '#4a2b1b'; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.fillStyle = 'rgba(110,60,30,.5)'; g.fillRect(x - 3, y, 6, 24); }
  wear(g, w, h, 0.025);
}
function posterArt(g, w, h) {
  g.fillStyle = '#f6edd2'; g.fillRect(0, 0, w, h);
  ['#f07a22', '#ffffff', '#12803a'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.moveTo(w / 2, 210); const a0 = Math.PI + i * Math.PI / 3; g.arc(w / 2, 210, 140, a0, a0 + Math.PI / 3); g.fill(); g.strokeStyle = '#2a2a2a'; g.lineWidth = 3; g.stroke(); });
  g.strokeStyle = '#333'; g.lineWidth = 2; for (const a of [-140, -70, 0, 70, 140]) { g.beginPath(); g.moveTo(w / 2 + a, 210); g.lineTo(w / 2, 300); g.stroke(); }
  g.fillStyle = '#22314f'; g.fillRect(w / 2 - 9, 300, 18, 34);
  write(g, 'पैराशूट कूद', w / 2, 388, 68, '#b3271c', { shade: '#e7cf92' });
  write(g, 'सीधा छत पर · पीला निशान', w / 2, 446, 34, '#1d3557');
  write(g, 'ROOFTOP JUMP ↑', w / 2, 504, 52, '#12803a', { font: LATIN });
  g.strokeStyle = '#b3271c'; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
  wear(g, w, h, 0.02, 4);
}
function rackArt(g, w, h) {
  g.fillStyle = '#fbf3d9'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#b3271c'; g.fillRect(0, 0, w, 12); g.fillRect(0, h - 12, w, 12);
  write(g, 'पैराशूट यहाँ से लें', w * 0.3, h * 0.53, 84, '#b3271c', { max: w * 0.55 });
  write(g, 'PARACHUTE', w * 0.79, h * 0.42, 88, '#1d3557', { font: LATIN });
  write(g, 'पहले पहनें, फिर कूदें', w * 0.79, h * 0.78, 32, '#12803a');
  wear(g, w, h, 0.02, 9);
}
function stairArt(g, w, h) {
  g.fillStyle = '#1b4f8f'; g.fillRect(0, 0, w, h); write(g, 'सीढ़ी', w * 0.27, h * 0.54, 66, '#ffffff'); write(g, 'STAIRS', w * 0.68, h * 0.55, 84, '#ffffff', { font: LATIN });
  wear(g, w, h, 0.02, 6);
}
