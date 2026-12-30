import * as THREE from 'three';
import { A, pbrTop } from '../core/assets.js';
import { merge, paint } from '../core/geo.js';
import { SHED, SPRAY_LOTS } from './spray-lots.js';

// Drive-in garages: the car goes in, the shutter comes down, a fine mist drifts out of the vents and
// the car leaves repaired and cleaned in the very paint it came in with.
// The tins on the workbench: colours seen on cars in Patna.
const TINS = [0xe9e8e2, 0x9c1016, 0x123a7c, 0x0c0d10, 0xa7abaf, 0xb8480f, 0x174a31, 0xa58a5c, 0x3f7fa8, 0x4d0d1c, 0xc79312, 0x4a4e54];

const { W, D } = SHED, H = 4.15, WALL = 0.2, FLOOR = 0.045;
const DOOR_W = 4.2, DOOR_H = 3.35, HW = W / 2, HD = D / 2;
// The shutter runs in a plane inside the door; the workbench ends the bay at the back.
const SHUTTER = HD - 0.36, BENCH = -HD + 0.86;
// lime wash, oil paint to shoulder height, line between them, sign ground, sign lettering
const LOOKS = [
  [0xe6d3a8, 0x2f6d8c, 0xb63b28, ['#0d3f73', '#0a2a4f'], '#ffd23c'],
  [0xe8e2cf, 0x9c3a26, 0x2c4b38, ['#7a1410', '#4d0c0a'], '#fff0b8'],
  [0xcfdcc4, 0x2d6a47, 0xd0a02a, ['#0f5136', '#073322'], '#ffe14a'],
  [0xeccfa0, 0x54407c, 0xe0a41c, ['#3b2468', '#241344'], '#ffd23c'],
];
const LOWER = 1.3, SPRAY = 3.4, RAISE = 1.4;
const ON_FOOT = { L: 0.5, W: 0.5 };
const SEEN = 700;

export function sprayGarages(scene, world) {
  const garages = [];
  const materials = finishes();
  for (const site of SPRAY_LOTS) {
    const y = world.groundAt(site.x, site.z);
    if (Number.isFinite(y)) garages.push(build(scene, world, { ...site, y }, materials));
  }
  const gas = gasCloud(scene);
  let job = null, barred = null, inBay = false;

  const local = (g, p) => {
    const dx = p.x - g.x, dz = p.z - g.z;
    return [dx * g.c - dz * g.s, dx * g.s + dz * g.c];
  };
  // The whole car is clear of the shutter: it comes down behind the bumper, never through it.
  // The city map asks for the player on foot as well, who has no dims.
  function inDoorway(g, car, fullyInside) {
    if (Math.abs(car.y - g.y) > 1.6) return false;
    const [u, v] = local(g, car), a = car.yaw - g.yaw, { L: length, W: width } = car.dims || ON_FOOT;
    const long = Math.abs(Math.cos(a)) * length / 2 + Math.abs(Math.sin(a)) * width / 2;
    return Math.abs(u) < DOOR_W / 2 && v > -HD &&
      (fullyInside ? v + long < SHUTTER - 0.08 : v - long < HD);
  }
  const near = (p, r) => garages.find((g) => Math.hypot(g.x - p.x, g.z - p.z) < r) || null;
  const fits = (car) => car.dims.L < SHUTTER - BENCH - 0.35 && car.dims.W < DOOR_W - 0.5 && car.dims.H < DOOR_H - 0.1;

  return {
    list: garages,
    get busy() { return !!job && job.phase !== 'leave'; },
    get inBay() { return inBay; },
    get framing() { return !!job; },
    get phase() { return job?.phase || ''; },
    // As the chase camera takes over, the garage roof can sit between
    // the lens and the car. Keep the boom on the street side of the door.
    clearExitView(focus, eye) {
      const g = near(focus, 24);
      if (!g || focus.y < g.y || focus.y > g.y + H) return;
      const [u, v] = local(g, focus);
      if (v <= HD + .35) return;
      const [a, b] = local(g, eye);
      if (b >= HD + .35) return;
      const k = (v - HD - .35) / (v - b);
      if (Math.abs(u + (a - u) * k) > HW + .2) return;
      eye.lerp(focus, 1 - k);
      eye.y = Math.max(eye.y, focus.y + .65);
    },
    // A close wall can fall between the chase camera's obstruction samples.
    // Keep a walking player's view inside the shed, clear of the ceiling.
    keepLensInside(focus, eye, look) {
      const g = near(focus, 7);
      if (!g || focus.y < g.y || focus.y > g.y + H) return;
      const [u, v] = local(g, focus);
      if (Math.abs(u) >= HW - WALL || v <= -HD + WALL || v >= HD) return;
      const [a, b] = local(g, eye);
      // Leave the normal chase view alone when looking in through the open door.
      if (b >= HD) {
        const k = (HD - v) / (b - v);
        if (Math.abs(u + (a - u) * k) < DOOR_W / 2 - .25 &&
            focus.y + (eye.y - focus.y) * k < g.y + DOOR_H - .2) return;
      }
      const side = HW - WALL - .2;
      const x = THREE.MathUtils.clamp(a, -side, side);
      const z = THREE.MathUtils.clamp(b, -HD + WALL + .2, HD - .55);
      eye.x = g.x + x * g.c + z * g.s;
      eye.z = g.z - x * g.s + z * g.c;
      // Against a wall, lift the view rather than hiding inside the avatar.
      const lift = 1 - THREE.MathUtils.smoothstep(Math.hypot(x - u, z - v), .4, 1.6);
      eye.y = Math.min(g.y + H - .45, Math.max(eye.y, focus.y + 1.9 * lift));
      look.lerp(focus, lift * .5);
    },
    // paved plots carry no grass or litter
    pavedAt(x, z) {
      for (const g of garages) {
        if (Math.abs(x - g.x) > 14 || Math.abs(z - g.z) > 14) continue;
        const [u, v] = local(g, { x, z });
        if (Math.abs(u) < HW + 0.7 && v > -HD - 0.6 && v < HD + g.apron) return true;
      }
      return false;
    },
    nearest(p) {
      let best = null, distance = Infinity;
      for (const g of garages) {
        const d = Math.hypot(g.x - p.x, g.z - p.z);
        if (d < distance) { best = g; distance = d; }
      }
      return best;
    },
    inside: (g, car) => inDoorway(g, car, true),
    // Under the tin roof of one of the sheds: no room to lift the lens there.
    roofed: (p) => garages.some((g) => {
      if (Math.abs(p.x - g.x) > 9 || Math.abs(p.z - g.z) > 9 || p.y > g.y + H + 1) return false;
      const [u, v] = local(g, p);
      return Math.abs(u) < HW + 0.5 && Math.abs(v) < HD + 0.7;
    }),
    /** Advances the job. `on` (main.js) = { ready, sound, hint, renew(colour or null to keep it, pose), done, left } */
    update(dt, car, on) {
      gas.update(dt);
      // Keep the driver seated while crossing the doorway, including the
      // approach before the shutter starts and the drive out after service.
      const g = job?.g || (car && near(car, 16));
      inBay = !!(car && g && on.ready && fits(car) && inDoorway(g, car, false));
      if (!job) {
        if (!g) { barred = null; return; }
        const inside = inDoorway(g, car, true);
        if (barred === g) { if (!inside) barred = null; return; }
        if (!inside) {
          const [u, v] = local(g, car);
          if (Math.abs(u) < HW && v < HD + 9 && v > 0 && Math.cos(car.yaw - g.yaw) < 0) on.hint(g, fits(car) ? 'Gaadi andar le jao' : 'Itni badi gaadi andar nahi aayegi');
          return;
        }
        if (!on.ready || !fits(car) || car.speed > 3.2) return;
        job = { g, car, phase: 'lower', t: 0, puff: 0 };
        on.sound('shutter', g.door);
        return;
      }
      job.t += dt;
      if (job.phase === 'lower') {
        g.setDoor(1 - Math.min(1, job.t / LOWER) ** 1.5);
        if (job.t >= LOWER) {
          job.phase = 'spray'; job.t = 0;
          on.sound('spray', g.door);
        }
      } else if (job.phase === 'spray') {
        job.puff += dt;
        const strength = Math.min(1, job.t / 0.35) * Math.min(1, (SPRAY - job.t) / 0.7);
        while (job.puff > 0.012) {
          job.puff -= 0.012;
          if (strength > 0.05) gas.puff(g, strength);
        }
        if (!job.renewed && job.t > SPRAY * 0.45) {
          job.renewed = true;
          // The car leaves nose first, its tail a hand's breadth off the bench. No colour is passed: the paint stays.
          const back = BENCH + 0.25 + job.car.dims.L / 2;
          on.renew(null, { x: g.x + back * g.s, z: g.z + back * g.c, yaw: g.yaw, y: g.y });
          on.sound('spray', g.door);
        }
        if (job.t >= SPRAY) {
          job.phase = 'raise'; job.t = 0;
          on.sound('shutter', g.door);
        }
      } else if (job.phase === 'leave') {
        // The lens stays outside until the car has come out to it.
        if (car !== job.car || !inBay) {
          barred = g;
          job = null;
          on.left();
        }
      } else {
        g.setDoor(Math.min(1, job.t / RAISE) ** 0.8);
        if (job.t >= RAISE) {
          g.setDoor(1);
          job.phase = 'leave';
          on.done('rang wahi');
        }
      }
    },
    abort() {
      inBay = false;
      if (!job) return;
      job.g.setDoor(1);
      barred = job.g;
      job = null;
    },
    // Per drawn frame. A shed four metres high is lost among the houses long before SEEN metres.
    // While a car is inside, a fixed lens stands outside, a little to one side of the door.
    frame(camera) {
      const eye = camera.position;
      for (const g of garages) g.root.visible = Math.hypot(g.x - eye.x, g.z - eye.z) < SEEN + eye.y * 2;
      if (!job) return false;
      const { g } = job, k = g.lens;
      camera.position.set(k.x, k.y, k.z);
      camera.up.set(0, 1, 0);
      camera.lookAt(g.x + g.s * HD * 0.7, g.y + 1.75, g.z + g.c * HD * 0.7);
      if (Math.abs(camera.fov - 50) > 0.01) { camera.fov = 50; camera.updateProjectionMatrix(); }
      return true;
    },
    setNight(n) { materials.tube.emissiveIntensity = 0.7 + n * 2.6; for (const m of materials.signs) m.emissiveIntensity = 0.1 + n * 0.75; },
  };
}

function build(scene, world, site, shared) {
  const { x, y, z, yaw } = site, c = Math.cos(yaw), s = Math.sin(yaw);
  const toWorld = (u, v) => [x + u * c + v * s, z - u * s + v * c];
  const [, oil, line] = LOOKS[site.look], M = { ...shared, wall: shared.walls[site.look], sign: signBoard(site) };
  shared.signs.push(M.sign);
  const root = new THREE.Group();
  root.name = 'Spray garage ' + site.name;
  root.position.set(x, y, z);
  root.rotation.y = yaw;
  const parts = new Map();
  const add = (material, geometry) => (parts.get(material) || parts.set(material, []).get(material)).push(geometry);
  const box = (material, w, h, d, u, v0, v, color, rot) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rot) g.rotateY(rot);
    g.translate(u, v0 + h / 2, v);
    add(material, color === undefined ? g : paint(g, color));
  };
  const trim = (w, h, d, u, v0, v, color, rot) => box(M.painted, w, h, d, u, v0, v, color, rot);
  const wall = (u, v, w, d, top = H) => {
    const [wx, wz] = toWorld(u, v), o = world.addOBB(wx, wz, w / 2, d / 2, yaw);
    o.bottom = y - 0.5; o.top = y + top;
    return o;
  };

  // how far the drive runs until it meets the road
  let apron = 3;
  while (apron < 9) {
    const [px, pz] = toWorld(0, HD + apron);
    if (world.pedestrianRoadAt?.(px, pz, y)) break;
    apron += 0.5;
  }
  const slab = (w, d, u, v, lift, material) => {
    const g = new THREE.PlaneGeometry(w, d, 4, Math.ceil(d)).rotateX(-Math.PI / 2).translate(u, 0, v), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, world.groundAt(...toWorld(p.getX(i), p.getZ(i))) - y + lift);
    g.computeVertexNormals();
    add(material, g);
  };
  slab(W + 0.9, D + 0.9, 0, 0, 0.03, M.concrete);
  slab(DOOR_W + 0.5, apron + 0.6, 0, HD + apron / 2 + 0.3, 0.036, M.concrete);
  slab(W - WALL * 2, D - WALL, 0, 0, FLOOR, M.floor);

  // plastered brick shed; blue oil paint to shoulder height, as in every workshop here
  const side = HW - WALL / 2;
  for (const e of [-1, 1]) {
    box(M.wall, WALL, H, D, e * side, 0, 0);
    wall(e * side, 0, WALL, D);
    trim(0.012, 1.35, D - 0.1, e * (HW + 0.004), 0.02, 0, oil);
    trim(0.012, 1.35, D - 0.5, e * (HW - WALL - 0.004), 0.05, 0, oil);
    trim(0.014, 0.05, D - 0.1, e * (HW + 0.006), 1.37, 0, line);
    trim(0.014, 0.05, D - 0.5, e * (HW - WALL - 0.006), 1.4, 0, line);
    // gate posts and a buttress
    const jamb = (W - DOOR_W) / 2;
    box(M.wall, jamb, H, 0.34, e * (HW - jamb / 2), 0, HD - 0.17);
    wall(e * (HW - jamb / 2), HD - 0.17, jamb, 0.34);
    trim(jamb + 0.03, 1.35, 0.36, e * (HW - jamb / 2), 0.02, HD - 0.17, oil);
    for (let i = 0; i < 5; i++) trim(0.17, 0.2, 0.04, e * (DOOR_W / 2 + 0.1), 0.15 + i * 0.46, HD + 0.012, i % 2 ? 0x17181a : 0xe0a41c);
    // louvred vents near the roof: the spray leaves here
    for (const v of [-2.6, 0.4]) {
      trim(0.05, 0.62, 1.5, e * (HW + 0.02), 2.86, v, 0x23282b);
      for (let i = 0; i < 5; i++) trim(0.09, 0.03, 1.42, e * (HW + 0.05), 2.92 + i * 0.12, v, 0x8d938f);
    }
  }
  box(M.wall, W, H, WALL, 0, 0, -HD + WALL / 2);
  wall(0, -HD + WALL / 2, W, WALL);
  trim(W - 0.4, 1.35, 0.012, 0, 0.05, -HD + WALL + 0.006, oil);
  box(M.wall, DOOR_W, H - DOOR_H, 0.34, 0, DOOR_H, HD - 0.17);
  // drum housing of the shutter, guides
  trim(DOOR_W + 0.12, 0.42, 0.4, 0, DOOR_H - 0.06, HD - 0.5, 0x5d6468);
  for (const e of [-1, 1]) trim(0.07, DOOR_H, 0.1, e * (DOOR_W / 2 + 0.01), 0, SHUTTER, 0x6d7478);

  // corrugated roof on steel trusses, pitched to the back
  const tin = new THREE.PlaneGeometry(W + 0.7, D + 0.9, 88, 1), tp = tin.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setZ(i, Math.sin(tp.getX(i) * 41) * 0.028);
  tin.computeVertexNormals();
  tin.rotateX(-Math.PI / 2 - 0.045).translate(0, H + 0.36, 0.1);
  add(M.tin, tin);
  for (const v of [-3.6, -1.2, 1.2, 3.6]) trim(W - 0.2, 0.09, 0.07, 0, H - 0.06, v, 0x59402f);
  for (const v of [-HD + 0.1, HD - 0.17]) box(M.wall, W, 0.34 + v * 0.045, 0.2, 0, H - 0.02, v);
  for (const v of [-2.2, 1.9]) {
    box(M.tube, 0.05, 0.05, 1.25, 0.9, H - 0.2, v); box(M.tube, 0.05, 0.05, 1.25, -0.9, H - 0.2, v);
  }
  box(M.tube, 1.3, 0.05, 0.05, 0, DOOR_H + 0.86, HD + 0.36);
  trim(1.4, 0.03, 0.12, 0, DOOR_H + 0.92, HD + 0.36, 0xd8d8d2);

  // painted board over the door
  trim(W + 0.1, 1.12, 0.1, 0, DOOR_H + 0.08 - 0.02, HD + 0.06, 0x3a2b20);
  const board = new THREE.PlaneGeometry(W, 1.04).translate(0, DOOR_H + 0.6, HD + 0.118);
  add(M.sign, board);
  for (const [e, half] of [[-1, 0], [1, 0.5]]) {
    const notice = new THREE.PlaneGeometry(0.62, 0.92), uv = notice.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, half + uv.getX(i) * 0.5);
    add(M.notice, notice.translate(e * (HW - 0.35), 1.95, HD + 0.012));
  }

  // the working end: bench, tins of paint, compressor, tyres
  trim(3.9, 0.07, 0.62, -0.3, 0.86, -HD + 0.55, 0x6b4a30);
  wall(-0.3, -HD + 0.55, 3.9, 0.62, 1.15);
  for (const u of [-2.1, -0.3, 1.5]) trim(0.09, 0.86, 0.5, u, 0, -HD + 0.55, 0x4b3524);
  trim(3.5, 1.1, 0.04, -0.3, 1.45, -HD + WALL + 0.03, 0x8b6b45);
  for (let i = 0; i < 12; i++) trim(0.05 + (i % 3) * 0.02, 0.24 + (i * 7 % 5) * 0.06, 0.03, -1.9 + i * 0.29, 1.62 + (i % 2) * 0.3, -HD + WALL + 0.07, i % 4 ? 0x7c8387 : 0xa42c20);
  TINS.forEach((hex, i) => {
    const tinCan = new THREE.CylinderGeometry(0.085, 0.085, 0.2, 10).translate(-2 + i * 0.3, 1.03, -HD + 0.42 + (i % 2) * 0.22);
    add(M.painted, paint(tinCan, hex));
  });
  const ring = (u, v, y0, r = 0.31, up = false) => {
    const g = new THREE.TorusGeometry(r, 0.11, 7, 16);
    if (!up) g.rotateX(Math.PI / 2);
    add(M.painted, paint(g.translate(u, y0, v), 0x17181a));
  };
  for (let i = 0; i < 4; i++) ring(2.12, -3.95, 0.13 + i * 0.21);
  wall(2.12, -3.95, 0.8, 0.8, 0.9);
  for (let i = 0; i < 3; i++) ring(HW + 0.52, 2.9, 0.13 + i * 0.21);
  ring(HW + 0.24, 1.9, 0.42, 0.31, true);
  wall(HW + 0.4, 2.7, 0.8, 1.2, 0.75);
  const drum = (u, v, hex) => {
    add(M.painted, paint(new THREE.CylinderGeometry(0.29, 0.29, 0.86, 14).translate(u, 0.44, v), hex));
    for (const h of [0.3, 0.58]) add(M.painted, paint(new THREE.TorusGeometry(0.293, 0.014, 5, 14).rotateX(Math.PI / 2).translate(u, h, v), 0x2b2f31));
  };
  drum(-HW - 0.38, 3.4, 0x23506b); drum(-HW - 0.42, 2.75, 0x8c2f1d);
  wall(-HW - 0.4, 3.08, 0.7, 1.3, 0.88);
  const tank = new THREE.CylinderGeometry(0.21, 0.21, 0.95, 14).rotateX(Math.PI / 2).translate(-2.16, 0.46, -3.7);
  add(M.painted, paint(tank, 0xb3271c));
  trim(0.3, 0.26, 0.34, -2.16, 0.66, -3.6, 0x30363a);
  wall(-2.16, -3.7, 0.46, 1, 0.95);
  // oil on the floor and the drive
  for (const [u, v, r] of [[0.3, -1.4, 0.62], [-0.7, 1.9, 0.4], [0.8, 4.2, 0.31]]) {
    const spot = new THREE.CircleGeometry(r, 14).rotateX(-Math.PI / 2).scale(1, 1, 1.5).translate(u, FLOOR + 0.006, v);
    add(M.oil, spot);
  }

  for (const [material, list] of parts) {
    const mesh = new THREE.Mesh(merge(list.map((g) => (g.index ? g.toNonIndexed() : g))), material);
    mesh.castShadow = material !== M.oil && material !== M.tube && material !== M.floor && material !== M.concrete;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    root.add(mesh);
    for (const g of list) g.dispose();
  }

  // The shutter rolls up into the drum: its lower edge moves, and the slats travel with it.
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_W, 1), M.shutter);
  const rail = new THREE.Mesh(new THREE.BoxGeometry(DOOR_W, 0.09, 0.07), M.rail);
  sheet.position.z = rail.position.z = SHUTTER;
  sheet.castShadow = true; sheet.receiveShadow = true;
  root.add(sheet, rail);
  const gate = wall(0, SHUTTER, DOOR_W, 0.12);
  const doorAt = { x: x + s * HD, y: y + 1.3, z: z + c * HD };
  const setDoor = (open) => {
    const drop = (DOOR_H - 0.02) * (1 - open), uv = sheet.geometry.attributes.uv;
    sheet.visible = drop > 0.02;
    sheet.scale.y = Math.max(0.01, drop);
    sheet.position.y = DOOR_H - drop / 2;
    rail.position.y = DOOR_H - drop + 0.045;
    // the plane's first two corners are the upper ones; the lettering stays on the slats
    uv.setY(0, drop / DOOR_H); uv.setY(1, drop / DOOR_H); uv.setY(2, 0); uv.setY(3, 0);
    uv.needsUpdate = true;
    // solid only while it is low enough to stop a bumper
    gate.top = drop > DOOR_H - 1.2 ? y + H : y - 5;
  };
  setDoor(1);
  scene.add(root);
  world.lampPos?.push([...((p) => [p[0], y + 3.7, p[1]])(toWorld(0, HD + 0.5)), 0.8]);
  const [lx, lz] = toWorld(4.4, HD + 9.4);
  return {
    id: site.id, name: site.name, x, y, z, yaw, c, s, root, setDoor, apron, door: doorAt, toWorld,
    lens: { x: lx, y: Math.max(y, world.heightAt(lx, lz, y)) + 2.5, z: lz },
  };
}

function finishes() {
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const walls = LOOKS.map(([color]) => {
    const m = std({ color, roughness: 0.92 });
    if (A.tex.wall) pbrTop(m, A.tex.wall, 2, { k: 0.75, wall: true });
    return m;
  });
  const concrete = std({ color: 0x9d9990, roughness: 0.93 });
  if (A.tex.concrete) pbrTop(concrete, A.tex.concrete, 2.4, { k: 0.6, nor: 0.4 });
  const floor = std({ color: 0x6f6c66, roughness: 0.8 });
  if (A.tex.concrete) pbrTop(floor, A.tex.concrete, 1.7, { k: 0.8, nor: 0.4 });
  const slats = shutterTexture();
  return {
    walls, signs: [], concrete, floor,
    painted: std({ vertexColors: true, roughness: 0.72 }),
    tin: std({ color: 0x8f9492, roughness: 0.55, metalness: 0.45, side: THREE.DoubleSide }),
    tube: std({ color: 0xf4fbff, emissive: 0xdff2ff, emissiveIntensity: 0.7, roughness: 0.4 }),
    notice: std({ map: noticeTexture(), roughness: 0.85 }),
    oil: std({ color: 0x171512, roughness: 0.32, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    shutter: std({ map: slats, bumpMap: slats, bumpScale: 1.2, roughness: 0.55, metalness: 0.35, side: THREE.DoubleSide }),
    rail: std({ color: 0x3b4246, roughness: 0.5, metalness: 0.6 }),
  };
}

function canvas(w, h, draw) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  const paintIt = () => draw(el.getContext('2d'), w, h);
  paintIt();
  const t = new THREE.CanvasTexture(el);
  // the lettering waits for the game's own fonts
  document.fonts?.load?.('700 40px Hind', 'क').then(() => document.fonts.load('700 40px Teko')).then(() => { paintIt(); t.needsUpdate = true; }, () => {});
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const HINDI = 'Hind, "Kohinoor Devanagari", "Noto Sans Devanagari", "Nirmala UI", sans-serif';

function signBoard({ board: [name, street], look }) {
  const [, , , ground, face] = LOOKS[look];
  const map = canvas(1024, 192, (g, w, h) => {
    g.setTransform(w / 1536, 0, 0, h / 288, 0, 0);
    w = 1536; h = 288;
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, ground[0]); sky.addColorStop(1, ground[1]);
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.strokeStyle = face; g.lineWidth = 12; g.strokeRect(12, 12, w - 24, h - 24);
    // Match the pale mist coming from the bay.
    const mist = g.createLinearGradient(1130, 0, 1510, 0);
    mist.addColorStop(0, 'rgba(235,235,235,.95)');
    mist.addColorStop(1, 'rgba(235,235,235,0)');
    g.fillStyle = mist;
    g.beginPath(); g.moveTo(1130, 136); g.lineTo(1510, 26); g.lineTo(1510, 246); g.closePath(); g.fill();
    g.fillStyle = '#dfe6ea';
    g.fillRect(1036, 106, 90, 40); g.fillRect(1050, 142, 32, 76); g.fillRect(1020, 88, 52, 24);
    g.fillStyle = '#b3271c'; g.fillRect(1066, 60, 42, 48);
    g.textBaseline = 'middle';
    // hand-painted lettering: drop shade first, then the face
    const letter = (text, x, y, size, font, colour, room, align = 'left') => {
      g.textAlign = align;
      do g.font = `700 ${size}px ${font}`; while (g.measureText(text).width > room && (size -= 4) > 20);
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillText(text, x + 6, y + 7);
      g.fillStyle = colour; g.fillText(text, x, y);
    };
    letter(name, 48, 102, 118, HINDI, face, 950);
    letter('DENTING · PAINTING · ' + street, 52, 224, 62, 'Teko, "Arial Narrow", sans-serif', '#ffffff', 1130);
    letter('24 घंटे', 1486, 254, 40, HINDI, '#ffffff', 240, 'right');
    age(g, w, h, 0.05);
  });
  return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.75 });
}
function noticeTexture() {
  return canvas(512, 384, (g, w, h) => {
    const card = (x, bg, lines) => {
      g.fillStyle = bg; g.fillRect(x, 0, w / 2, h);
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 8; g.strokeRect(x + 8, 8, w / 2 - 16, h - 16);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach(([text, y, size, color]) => { g.fillStyle = color; g.font = `700 ${size}px ${HINDI}`; g.fillText(text, x + w / 4, y); });
    };
    card(0, '#f4e7c2', [['यहाँ', 70, 50, '#8c1c14'], ['डेंटिंग', 140, 54, '#0d3f73'], ['पेंटिंग', 208, 54, '#0d3f73'], ['होता है', 278, 48, '#8c1c14'], ['कारीगर: राजू जी', 338, 24, '#333333']]);
    card(w / 2, '#b3271c', [['उधार', 78, 58, '#ffe14a'], ['प्रेम की', 150, 46, '#ffffff'], ['कैंची है', 214, 50, '#ffe14a'], ['कृपया', 286, 34, '#ffffff'], ['नगद दें', 332, 36, '#ffffff']]);
    age(g, w, h, 0.07);
  });
}
function shutterTexture() {
  return canvas(1024, 1024, (g, w, h) => {
    const n = 38, s = h / n;
    for (let i = 0; i < n; i++) {
      const slat = g.createLinearGradient(0, i * s, 0, (i + 1) * s);
      slat.addColorStop(0, '#565f63'); slat.addColorStop(0.18, '#aab3b6'); slat.addColorStop(0.62, '#8f999c'); slat.addColorStop(1, '#3f474a');
      g.fillStyle = slat; g.fillRect(0, i * s, w, s);
    }
    g.globalAlpha = 0.86; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#b3271c'; g.font = `700 150px ${HINDI}`; g.fillText('काम चालू है', w / 2, h * 0.44);
    g.fillStyle = '#123a6b'; g.font = '700 108px Teko, "Arial Narrow", sans-serif'; g.fillText('PAINT IN PROGRESS', w / 2, h * 0.6);
    g.globalAlpha = 1;
    // slat joints cut through the lettering
    g.fillStyle = 'rgba(20,26,28,.5)';
    for (let i = 0; i < n; i++) g.fillRect(0, (i + 1) * s - 3, w, 3);
    const rust = g.createLinearGradient(0, h * 0.8, 0, h);
    rust.addColorStop(0, 'rgba(96,58,30,0)'); rust.addColorStop(1, 'rgba(96,58,30,.5)');
    g.fillStyle = rust; g.fillRect(0, 0, w, h);
  });
}
// dust streaks and flecks where the paint has gone
function age(g, w, h, amount) {
  for (let i = 0; i < 260; i++) {
    const a = Math.sin(i * 91.7) * 43758.5, b = Math.sin(i * 47.3) * 24634.6, x = (a - Math.floor(a)) * w, y = (b - Math.floor(b)) * h;
    g.fillStyle = `rgba(${i % 3 ? '120,96,66' : '235,228,210'},${amount * (1 + i % 4)})`;
    g.fillRect(x, y, 2 + i % 7, 4 + (i * 13) % 34);
  }
}

// One pooled batch of soft billboards for whichever garage is at work.
function gasCloud(scene) {
  const capacity = 300, geo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
  geo.setIndex(quad.index);
  geo.setAttribute('position', quad.attributes.position);
  const attribute = (name, size) => {
    const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute(name, a);
    return a;
  };
  const centres = attribute('centre', 3), shapes = attribute('shape', 3);
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, forceSinglePass: true,
    vertexShader: `
      attribute vec3 centre, shape;
      varying vec2 at; varying vec2 state;
      void main(){
        at=position.xy*2.; state=shape.yz;
        vec4 view=modelViewMatrix*vec4(centre,1.);
        view.xy+=position.xy*shape.x;
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader: `
      varying vec2 at; varying vec2 state;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
      void main(){
        // state.x = age 0..1, state.y = seed: each puff billows differently
        vec2 q=at*1.7+state.y*17.+state.x*.8;
        float n=noise(q)*.62+noise(q*2.3)*.38;
        float body=1.-smoothstep(.12,.98,length(at)+(n-.5)*.75);
        float a=body*(1.-state.x)*smoothstep(0.,.08,state.x)*.38;
        if(a<.004)discard;
        gl_FragColor=vec4(vec3(mix(.48,.78,n)),a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.name = 'Garage spray';
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = 6;
  scene.add(mesh);
  const pool = Array.from({ length: capacity }, () => ({ life: 0 }));
  let next = 0, seq = 0;
  return {
    puff(g, strength) {
      const p = pool[next++ % capacity], i = seq++, r = Math.random;
      // vents on both flanks, the gap under the shutter, the slot over the drum
      const out = i % 3;
      let u, h, v, du, dv, dy;
      if (out === 0) { u = (r() - 0.5) * DOOR_W; h = 0.12 + r() * 0.25; v = HD - 0.15; du = u * 0.35; dv = 1.8 + r() * 2.6; dy = 0.3; }
      else if (out === 1) { u = (r() - 0.5) * DOOR_W; h = DOOR_H - 0.2; v = HD + 0.05; du = u * 0.2; dv = 1.1 + r() * 1.3; dy = 0.7 + r() * 0.8; }
      else { const e = i % 2 ? 1 : -1; u = e * (HW + 0.15); h = 3 + r() * 0.4; v = (i % 4 < 2 ? -2.6 : 0.4) + (r() - 0.5) * 1.3; du = e * (1.4 + r() * 1.2); dv = 0.4; dy = 0.5 + r() * 0.6; }
      const [x, z] = g.toWorld(u, v);
      Object.assign(p, { x, y: g.y + h, z, vx: du * g.c + dv * g.s, vz: -du * g.s + dv * g.c, vy: dy, seed: r(), size: 0.9 + r() * 0.7 });
      p.life = p.max = (1.5 + r() * 1.2) * (0.55 + 0.45 * strength);
      mesh.visible = true;
    },
    update(dt) {
      if (!mesh.visible) return;
      let n = 0;
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.life <= 0) continue;
        const age = 1 - p.life / p.max, slow = Math.exp(-dt * 1.1);
        p.vx *= slow; p.vz *= slow; p.vy = p.vy * slow + 0.42 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        centres.setXYZ(n, p.x, p.y, p.z);
        shapes.setXYZ(n++, p.size * (1 + age * 2.6), age, p.seed);
      }
      mesh.visible = n > 0;
      geo.instanceCount = n;
      if (n) centres.needsUpdate = shapes.needsUpdate = true;
    },
  };
}
