// Runs inside the page (serialised by page.evaluate). Shared by the gameplay fuzz driver and the
// regression check: `run` advances real simulation ticks and tests the invariants after each one.
export async function installMonitor() {
  const { circleOBB, vehicleBox, sameLevel, boxesOverlap } = await import('/src/core/collision.js');
  const { TYPES } = await import('/src/vehicles/vehicles.js');
  const { locations } = await import('/tools/fixtures/places.js');
  const { AI_TAKE_SPEED } = await import('/src/gameplay/interactions.js');
  const g = window.__game, { world, walker, interactions: jobs, traffic, camera, camS } = g;
  const failures = [], seen = {}, modes = {}, timers = {}, recent = [];
  let ticks = 0, label = '', drawIn = 0, lastDraw = 0, teleported = -999;
  for (const type of ['keydown', 'keyup']) addEventListener(type, (e) => {
    recent.push(`${ticks}${type === 'keydown' ? '+' : '-'}${e.code}`);
    if (recent.length > 26) recent.shift();
  }, true);
  const r2 = (v) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : String(v));
  const at = (o) => [r2(o.x), r2(o.y), r2(o.z), r2(o.yaw)];
  const fail = (id, detail) => {
    seen[id] = (seen[id] || 0) + 1;
    if (seen[id] > 3) return;
    failures.push({ id, detail, label, tick: ticks, mode: g.mode, phase: g.jack?.phase, cam: camS.mode, car: at(g.car),
      type: g.car.variant, walker: at(walker), camera: [r2(camera.position.x), r2(camera.position.y), r2(camera.position.z)], keys: recent.join(' ') });
  };
  // A condition must hold for `limit` ticks in a row, so one frame of contact is not reported.
  const lasting = (id, bad, limit, detail) => {
    timers[id] = bad ? (timers[id] || 0) + 1 : 0;
    if (timers[id] === limit) fail(id, detail());
  };
  const finite = (id, values) => { if (!values.every(Number.isFinite)) fail('nonfinite-' + id, values.map(String).join(',')); };
  const near = (o, r, y, height) => world.near(o.z).find((w) => !w.kerb && circleOBB(o.x, o.z, r, w, undefined, y, height));

  function check() {
    const car = g.car, j = g.jack, mode = g.mode, p = camera.position, foot = mode === 'foot';
    modes[mode] = (modes[mode] || 0) + 1;
    for (const v of g.parked) finite('vehicle', [v.x, v.y, v.z, v.yaw, v.vx, v.vz, v.speed, v.steer, v.pitch, v.roll, ...v.group.quaternion.toArray(), ...v.chassis.quaternion.toArray()]);
    finite('walker', [walker.x, walker.y, walker.z, walker.yaw, walker.vx, walker.vz, walker.speed, ...walker.group.quaternion.toArray(), ...walker.group.position.toArray()]);
    finite('camera', [p.x, p.y, p.z, camera.fov, ...camera.quaternion.toArray()]);
    if (!['foot', 'car'].includes(mode)) fail('mode', mode);
    if (!g.parked.includes(car)) fail('orphan-car', car.variant);
    if (car.driven !== (mode === 'car')) lasting('driven-mismatch', true, 3, () => `driven ${car.driven}`);
    else timers['driven-mismatch'] = 0;
    // heights
    const ground = world.heightAt(car.x, car.z, car.y + .5), up = car.rigid?.up ?? 1;
    lasting('car-underground', car.y < ground - .65 && up > .7, 12, () => `${r2(car.y - ground)} m`);
    lasting('car-sky', car.y > ground + 7, 5, () => `${r2(car.y - ground)} m, vy ${r2(car.rigid?.vy)}`);
    if (foot && !j && !g.police.detained) {
      const floor = (world.walkAt || world.heightAt)(walker.x, walker.z, walker.y);
      lasting('walker-underground', walker.y < floor - .35, 12, () => `${r2(walker.y - floor)} m`);
      lasting('walker-sky', walker.y > floor + 3.2, 5, () => `${r2(walker.y - floor)} m`);
      lasting('walker-in-wall', near(walker, .16, walker.y + .25, 1.2), 40, () => JSON.stringify(near(walker, .16, walker.y + .25, 1.2), (k, v) => k === 'footprint' ? undefined : v));
      const body = [...g.parked, ...traffic.near(walker.x, walker.z, 9), ...world.parked].find((v) => v.dims && sameLevel(walker.y, 1.6, v) && circleOBB(walker.x, walker.z, .16, vehicleBox(v)));
      lasting('walker-in-vehicle', body, 40, () => body.variant);
      if (walker.speed > 6.2) fail('walker-speed', r2(walker.speed));
      const s = walker.group.scale;
      if (Math.abs(s.x - 1) > .01) lasting('walker-scale', true, 3, () => r2(s.x)); else timers['walker-scale'] = 0;
    }
    // speed, spin
    const limit = (car.spec?.maxV ?? 45) * 1.25 + 6;
    if (Math.hypot(car.vx, car.vz) > limit) fail('car-speed', `${r2(Math.hypot(car.vx, car.vz))} of ${r2(limit)}`);
    if (Math.abs(car.rigid?.vy || 0) > 26) fail('car-vertical-speed', r2(car.rigid.vy));
    if (car.rigid && car.rigid.omega.length() > 22) fail('car-spin', r2(car.rigid.omega.length()));
    // deep, lasting overlap with scenery and other vehicles
    if (up > .85) {
      const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), r = car.dims.W * .28;
      let wall;
      for (const k of [-1, 0, 1]) { const o = k * (car.dims.L / 2 - r - .35 - Math.max(0, (k > 0 ? car.crush?.front : car.crush?.rear) || 0)); wall ||= near({ x: car.x + fx * o, z: car.z + fz * o }, r, car.y + .3, car.dims.H - .3); }
      lasting('car-in-wall', wall, 90, () => JSON.stringify(wall, (k, v) => k === 'footprint' ? undefined : v));
      const shrink = (v) => { const b = vehicleBox(v); b.hw -= .3; b.hl -= .55;   // the box spans the mirrors; panels may fold
      return b; };
      const other = [...g.parked, ...traffic.near(car.x, car.z, 14), ...world.parked].find((v) => v !== car && v.dims && !v.gone && sameLevel(car.y, car.dims.H, v) && boxesOverlap(shrink(car), shrink(v)));
      lasting('car-in-vehicle', other, 120, () => other.variant + ' ' + at(other));
    }
    // interaction state machine
    if (j && j.age > 25 && !j.arrest) lasting('interaction-stuck', true, 1, () => `${j.phase} for ${r2(j.age)} s`);
    if (!j) {
      const left = g.parked.find((v) => v.interaction);
      lasting('interaction-leak', left, 5, () => left.variant);
      const jacked = traffic.vehicles.find((v) => v.active && (v.jacked || v.interaction));
      lasting('jacked-leak', jacked, 5, () => jacked.variant);
      if (!g.police.arrest?.source) {
        const owned = g.parked.find((v) => [-1, 1].some((s) => v.getDoor(s)?.owner));
        lasting('door-leak', owned, 5, () => owned.variant);
      }
    }
    // camera
    const floor = world.heightAt(p.x, p.z, p.y + .6);   // further above the lens it is a deck overhead
    lasting('camera-underground', p.y < floor + .04 && floor - p.y < 1.5, 4, () => `${r2(p.y - floor)} m`);
    const actor = mode === 'car' ? car : walker;
    if (camS.mode < 2 && (camS.arm ?? 1) > .24) {   // fully squeezed, the lens may sit in the panel behind the player and look out
      const reach = Math.hypot(p.x - actor.x, p.y - actor.y, p.z - actor.z);
      if (ticks - teleported > 90) lasting('camera-lost', reach > 40, 10, () => `${r2(reach)} m away`);
      const w = world.near(p.z).find((o) => !o.kerb && circleOBB(p.x, p.z, .03, o, undefined, p.y, .02));
      lasting('camera-in-wall', w, 30, () => JSON.stringify(w, (k, v) => k === 'footprint' ? undefined : v));
      const body = [...g.parked, ...traffic.near(p.x, p.z, 9), ...world.parked].find((v) => v.dims && p.y > v.y + .1 && p.y < v.y + v.dims.H * .9 && circleOBB(p.x, p.z, .02, vehicleBox(v)));
      lasting('camera-in-vehicle', body, 20, () => body.variant + (body === car ? ' (own)' : ''));
    }
  }
  const run = (n) => {
    while (n-- > 0) {
      // Every eighth tick goes through the drawn path too, so streaming and the interpolated poses run.
      if (++drawIn % 8) window.__advance(1 / 60); else g.frame(1 / 60);
      ticks++;
      check();
    }
  };
  // ---- fixtures: they only set where things are, never how the game responds ----
  const points = locations(world);
  const spots = [...['junction', 'dak', 'bailey', 'market', 'maidan', 'boring', 'canal', 'west', 'hospital', 'east', 'fraser', 'ghat', 'driveWest'].map((k) => points[k]).filter(Boolean)];
  const rand = (n) => Math.floor(Math.random() * n);
  const drop = () => { teleported = ticks; camS.init = false; camS.py = undefined; };
  const still = (v) => {
    Object.assign(v, { vx: 0, vz: 0, spin: 0, speed: 0, vf: 0, steer: 0, steerAngle: 0, pedal: 0, reverseTime: 0, slope: 0, pitch: 0, roll: 0, pitchV: 0, rollV: 0, yawRate: 0, rigid: null, tipped: 0, lean: 0, condition: null });
  };
  const setMode = (mode) => {
    if (jobs.active) jobs.finish(jobs.active, false);
    if (g.mode !== mode) jobs.complete(g.car, mode === 'foot');
    walker.group.scale.setScalar(1);
    g.police.clear(); g.hp = 100;
  };
  const poseCar = (p, clear = true) => {
    const car = g.car;
    still(car);
    Object.assign(car, { x: p.x, z: p.z, y: p.y ?? world.heightAt(p.x, p.z), yaw: p.yaw ?? 0 });
    if (clear) for (const v of traffic.vehicles) if (v.active && Math.hypot(v.x - car.x, v.z - car.z) < 26) traffic.hide(v);
    for (const v of g.parked) if (v !== car && Math.hypot(v.x - car.x, v.z - car.z) < 9) { still(v); v.x += Math.sin(car.yaw) * 22; v.z += Math.cos(car.yaw) * 22; v.y = world.heightAt(v.x, v.z, car.y); }
    car.groundVisuals(world, true);
    drop();
  };
  const roadPose = () => {
    if (Math.random() < .5 || !spots.length) return world.spawn(new URLSearchParams('s=' + (400 + rand(5200))));
    const p = spots[rand(spots.length)], pose = { x: p.x, y: p.y, z: p.z, yaw: p.yaw ?? 0, dims: g.car.dims };
    world.resetPose(pose);
    return pose;
  };
  const poseWalker = (x, z, y, yaw = Math.random() * 6.28) => {
    Object.assign(walker, { x, z, y: (world.walkAt || world.heightAt)(x, z, y), yaw, vx: 0, vz: 0, vy: 0, speed: 0, ground: true, _px: x, stumble: 0 });
    camS.yaw = yaw; camS.uYaw = 0;
    drop();
  };
  const clearAt = (x, z, y, r = .46) => !near({ x, z }, r, y) && !world.bounds?.(x, z, r, true, x, y);
  const footBeside = (v, angle, gap) => {
    // gap metres from the body, in the direction `angle` round it, looking at the vehicle
    for (let i = 0; i < 24; i++) {
      const a = angle + i * .27, lx = Math.sin(a), lz = Math.cos(a);
      const k = Math.min((v.dims.W / 2 + gap) / Math.max(1e-3, Math.abs(lx)), (v.dims.L / 2 + gap) / Math.max(1e-3, Math.abs(lz)));
      const x = v.x + lx * k * Math.cos(v.yaw) + lz * k * Math.sin(v.yaw), z = v.z - lx * k * Math.sin(v.yaw) + lz * k * Math.cos(v.yaw);
      if (!clearAt(x, z, v.y)) continue;
      poseWalker(x, z, v.y, Math.atan2(v.x - x, v.z - z));
      return true;
    }
    return false;
  };
  const { A, VARIANTS } = await import('/src/core/assets.js');
  const { vehicleType, vehicleVariants } = await import('/src/vehicles/catalog.js');
  const typeOf = (name) => vehicleType(name) ?? Object.keys(VARIANTS).find((k) => VARIANTS[k].includes(name));
  const fleet = [...new Set([...vehicleVariants(), ...Object.keys(A.veh)])].map((name) => ({ name, type: typeOf(name) })).filter((k) => k.type);
  const addVehicle = (kind, pose) => {
    const v = new g.car.constructor(g.scene, kind.type, kind.name, { detailed: false });
    still(v);
    Object.assign(v, { x: pose.x, z: pose.z, y: world.heightAt(pose.x, pose.z, pose.y), yaw: pose.yaw });
    while (g.parked.length > 5) {
      const old = g.parked.find((q) => q !== g.car && !q.interaction);
      if (!old) break;
      old.npc?.avatar.dispose(); old.dispose();
      g.parked.splice(g.parked.indexOf(old), 1);
    }
    g.parked.push(v);
    return v;
  };
  window.__rc = {
    fleet, addVehicle,
    // A vehicle of another model on the road, with the player on foot at its side.
    swap(n, side) {
      setMode('foot');
      const pose = roadPose();
      poseCar(pose);
      const kind = fleet[Math.floor(n * fleet.length)];
      const v = addVehicle(kind, { x: pose.x + Math.sin(pose.yaw) * 14, z: pose.z + Math.cos(pose.yaw) * 14, y: pose.y, yaw: pose.yaw });
      footBeside(v, side, .7);
      label = label.split(' ')[0] + ' ' + kind.name;
    },
    // Fast along or across an elevated deck.
    deck(n, speed, turn) {
      setMode('car');
      const at = ['rajpath-upper', 'rajpath-lower', 'jp-setu', 'atal-path'][Math.floor(n * 4)];
      poseCar(world.spawn(new URLSearchParams({ at })));
      const car = g.car;
      car.yaw += turn; car.vx = Math.sin(car.yaw) * speed; car.vz = Math.cos(car.yaw) * speed;
    },
    g, run, fail, near, still, poseCar, poseWalker, footBeside, setMode, roadPose, at, failures, camS,
    // Ordinary play: check the previous tick each time the game's own loop starts a new one.
    watch() {
      const { physics } = traffic, begin = physics.begin;
      physics.begin = function (...args) { ticks++; check(); return begin.apply(this, args); };
    },
    note(text) { label = text; },
    place(kind) {
      setMode(kind === 'foot' ? 'foot' : 'car');
      poseCar(roadPose());
      if (kind === 'foot') footBeside(g.car, Math.random() * 6.28, 1 + Math.random() * 3);
      run(5);
    },
    launch(speed, turn) {
      setMode('car');
      poseCar(roadPose(), false);
      const car = g.car;
      speed = Math.min(speed, (car.spec?.maxV ?? 45) * .95);
      car.yaw += turn; car.vx = Math.sin(car.yaw) * speed; car.vz = Math.cos(car.yaw) * speed;
    },
    beside(angle, gap) {
      setMode('foot');
      if (Math.random() < .4 || !g.car) poseCar(roadPose());
      const lot = world.parked.filter((v) => v.dims && v.parked && !v.gone);
      const v = Math.random() < .5 && lot.length ? lot[rand(lot.length)] : g.parked[rand(g.parked.length)];
      footBeside(v, angle, gap);
    },
    nearTraffic(n) {
      setMode('foot');
      const list = traffic.vehicles.filter((v) => v.active && v.dims && v.speed < AI_TAKE_SPEED + 5 && Math.hypot(v.x - g.car.x, v.z - g.car.z) < 900);
      const v = list[Math.floor(n * list.length)];
      if (!v) return;
      if (v.speed > 4) v.speed = 3;
      footBeside(v, n * 40, .7);
    },
    wanted(level) {
      setMode(Math.random() < .5 ? 'car' : 'foot');
      poseCar(roadPose());
      if (g.mode === 'foot') footBeside(g.car, Math.random() * 6.28, .8);
      g.police.report('patrol', level);
    },
    hurt() { g.hp = 0; const c = g.crowd.update; g.crowd.update = function (...a) { g.crowd.update = c; return [...c.apply(this, a), { type: 'hitPlayer', dmg: 100, from: { x: walker.x + 1, z: walker.z } }]; }; g.hp = 5; },
    wedge(vehicles, n) {
      setMode('car');
      poseCar(roadPose());
      const car = g.car, s = Math.sin(car.yaw), c = Math.cos(car.yaw);
      if (vehicles) {
        for (const [i, side] of [[0, -1], [1, 1]]) {
          const v = g.parked.filter((q) => q !== car)[i] || new car.constructor(g.scene, 'suv', 'Fortuner');
          if (!g.parked.includes(v)) g.parked.push(v);
          still(v);
          const off = car.dims.W / 2 + v.dims.W / 2 + .06;
          Object.assign(v, { x: car.x + side * off * c, z: car.z - side * off * s, y: car.y, yaw: car.yaw + (n - .5) * .3 });
        }
      } else {
        const walls = world.obbs.filter((o) => (o.hw > 2 || o.hl > 2) && !o.kerb && Math.hypot(o.x - car.x, o.z - car.z) < 200);
        const w = walls[Math.floor(n * walls.length)];
        if (w) {
          const side = w.hw + car.dims.W / 2 - .15, x = w.x + side * w.c, z = w.z - side * w.s;
          poseCar({ x, z, y: world.heightAt(x, z, car.y), yaw: Math.atan2(w.s, w.c) });
        }
      }
    },
    roll(kick, side) {
      setMode('car');
      poseCar(roadPose());
      const car = g.car;
      car.vx = Math.sin(car.yaw) * 14; car.vz = Math.cos(car.yaw) * 14;
      window.__advance(1 / 60);
      const b = car.rigid;
      if (!b) return;
      b.vy += 3;
      const roll = b.omega.clone().set(Math.sin(car.yaw), 0, Math.cos(car.yaw)).multiplyScalar(kick * side * .45);
      b.momentum.add(roll.multiplyScalar(b.inertia.z));
    },
    wall(n) {
      setMode('foot');
      const base = roadPose();
      const walls = world.obbs.filter((o) => (o.hw > 1 || o.hl > 1) && !o.kerb && Math.hypot(o.x - base.x, o.z - base.z) < 160);
      const w = walls[Math.floor(n * walls.length)];
      if (!w) return;
      const side = w.hw + .6, x = w.x + side * w.c, z = w.z - side * w.s;
      const y = world.heightAt(x, z, base.y);
      if (clearAt(x, z, y)) poseWalker(x, z, y, Math.atan2(w.x - x, w.z - z));
    },
    // Hands off the keys: any interaction, arrest or knock-out must finish by itself.
    quiet() {
      for (let i = 0; i < 1500 && (g.jack || g.police.detained || g.police.level); i++) { run(1); if (i > 1000) g.police.clear(); }
      run(210);
      if (g.jack) return `interaction ${g.jack.phase} after ${r2(g.jack.age)} s`;
      return '';
    },
    actor() {
      const a = g.mode === 'car' ? g.car : walker;
      return { x: a.x, z: a.z, mode: g.mode, free: !g.jack && !g.police.detained && !(g.mode === 'car' && (g.car.condition?.health === 0)) };
    },
    distance(p) { const a = g.mode === 'car' ? g.car : walker; return g.mode === p.mode ? Math.hypot(a.x - p.x, a.z - p.z) : 9; },
    report: () => ({ ticks, modes, seen, failures }),
  };
}
