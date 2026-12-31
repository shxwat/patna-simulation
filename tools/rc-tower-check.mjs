// Biscomaun Bhawan end to end with real key presses: into the marker at the gate, straight to the roof, take a
// parachute, climb the parapet, jump, open, steer, flare and land; the marker back down; then the ways it can go
// wrong (no parachute, late opening, the wall, being moved away in mid air) and that nothing piles up.
// node tools/rc-tower-check.mjs [sourceRoot]
import assert from 'node:assert/strict';
import path from 'node:path';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch({ width: 960, height: 540 });
try {
  const { page, errors } = await openPage(context,
    '?capture&start=foot&loc=marine-drive&mode=custom&hour=15&weather=clear&q=balanced&traffic=20&simSeed=5',
    process.argv[2] ? { sourceRoot: path.resolve(process.argv[2]) } : {});
  page.on('console', (m) => { if (/shader|WebGLProgram/i.test(m.text()) && m.type() === 'error') errors.push(m.text()); });
  await page.waitForFunction(() => window.__step && window.__game, null, { timeout: 180000 });
  await page.exposeFunction('press', (code) => page.keyboard.press(code));
  const result = await page.evaluate(async () => {
    const g = window.__game, W = g.world, w = g.walker, T = W.tower;
    if (!T) throw Error('Biscomaun has no way in');
    const dive = T.dive, passed = [];
    const check = (ok, text) => { if (!ok) throw Error(text); passed.push(text.split(':')[0]); };
    const tick = (n, keys = []) => { for (let i = 0; i < n; i++) window.__step(1 / 60, keys, false); };
    const put = (x, z, y) => {
      Object.assign(w, { x, z, y: W.walkAt(x, z, y), vx: 0, vz: 0, vy: 0, speed: 0, ground: true });
      g.camS.init = false; tick(4);
    };
    // walk to a spot in the building's own frame, steering with the camera as a player does
    const walk = (u, v, limit = 900, stop = null) => {
      const [x, z] = T.toWorld(u, v);
      for (let i = 0; i < limit; i++) {
        if (stop?.()) return true;
        const dx = x - w.x, dz = z - w.z;
        if (Math.hypot(dx, dz) < 0.28) return true;
        g.camS.yaw = Math.atan2(dx, dz); g.camS.uYaw = 0;
        window.__step(1 / 60, ['KeyW'], false);
      }
      return false;
    };
    const steps = async (n) => { for (let i = 0; i < n; i++) { window.__step(1 / 60, [], i % 30 === 0); if (i % 30 === 0) await new Promise((r) => setTimeout(r, 4)); } };
    const hold = () => { g.hp = 100; };
    const outward = () => { const [a, b] = T.toWorld(0, 0), [c, d] = T.toWorld(T.launch.out.nu, T.launch.out.nv); return Math.atan2(c - a, d - b); };
    const foot = (d, side) => { const p = T.launch.foot(d, side); return T.toWorld(p.u, p.v); };

    // 1. the marker at the gate, by walking into it
    put(T.entrance.x, T.entrance.z);
    check(Math.abs(w.y - T.ground) < 1.2, 'street in front of the porch: ' + w.y);
    check(!T.travelling, 'nothing happens outside the marker');
    const ride = (m) => { walk(m.u, m.v, 2200, () => T.travelling); check(T.travelling, 'the marker takes him'); for (let i = 0; i < 90 && T.travelling; i++) tick(1, ['KeyW']); };
    const [gate, back] = T.markers;
    ride(gate);
    check(Math.abs(w.y - T.deck) < 0.05 && w.ground, 'the gate leads to the roof: ' + (w.y - T.deck));
    tick(180); check(Math.abs(w.y - T.deck) < 0.05 && !T.travelling, 'he stays there');

    // 2. the marker on the roof leads back, and neither sends him round in circles
    ride(back);
    check(Math.abs(w.y - T.ground) < 1.2, 'the roof marker leads to the street: ' + (w.y - T.ground));
    tick(180); check(Math.abs(w.y - T.ground) < 1.2 && !T.travelling, 'he stays on the street');
    { const x = w.x, z = w.z; tick(90, ['KeyW']); check(Math.hypot(w.x - x, w.z - z) > 0.8, 'and can walk on: ' + Math.hypot(w.x - x, w.z - z)); }

    // 3. the front is shut: nobody walks through the doors
    { const [x, z] = T.toWorld(1.5, 0.9); put(x, z, T.ground); g.camS.yaw = Math.atan2(T.toWorld(1.5, -5)[0] - x, T.toWorld(1.5, -5)[1] - z); for (let i = 0; i < 90; i++) { g.camS.uYaw = 0; tick(1, ['KeyW']); }
      const [a, b] = T.toWorld(0, 0), [c, d] = T.toWorld(0, 1); check(w.y > T.deck - 1 || (w.x - a) * (c - a) + (w.z - b) * (d - b) > 0.1, 'the doors hold'); }
    put(T.entrance.x, T.entrance.z); tick(5); ride(gate);
    check(Math.abs(w.y - T.deck) < 0.05, 'up again');

    // 4. no parachute: a small hop is free, the parapet holds, the fall kills
    g.hp = 100; await window.press('Space'); tick(60); check(g.hp === 100, 'an ordinary jump costs nothing: ' + g.hp);
    const rack = T.rack;
    check(walk(rack.u, rack.v, 1500), 'reaches the parachute rack');
    check(/parachute/.test(T.prompt), 'rack prompt: ' + T.prompt);
    const jump = async () => {
      const [px, pz] = foot(-1.1, 0); put(px, pz, T.deck + 1); tick(20);
      check(w.y > T.deck + 0.8, 'stands on the plank: ' + (w.y - T.deck));
      g.camS.yaw = outward(); g.camS.uYaw = 0; tick(12, ['KeyW']);
      for (let i = 0; i < 90 && !dive.phase; i++) { g.camS.yaw = outward(); tick(1, ['KeyW']); }
      check(dive.phase === 'fall', 'falls free');
    };
    hold(); await jump();
    check(!dive.wearing, 'no pack yet');
    window.__press('Space'); tick(2); check(dive.phase === 'fall', 'nothing opens without a pack');
    for (let i = 0; i < 700 && dive.phase; i++) tick(1);
    check(!dive.phase && g.hp === 0, 'a fall from the roof is fatal: ' + g.hp);
    tick(420); check(g.hp > 0 && w.ground, 'recovers on the street');

    // 5. climb the parapet anywhere
    const at = (u, v) => put(...T.toWorld(u, v), T.deck);
    at(rack.u, rack.v); await window.press('KeyF'); tick(3);
    check(dive.wearing && dive.phase === '', 'puts the parachute on');
    { const [x, z] = foot(1.0, 6); put(x, z, T.deck); g.camS.yaw = outward(); w.yaw = outward(); tick(30, ['KeyW']); window.__press('Space'); tick(26, ['KeyW']); tick(4);
      check(w.y > T.deck + 0.7 || dive.phase, 'Space climbs the parapet: ' + (w.y - T.deck)); dive.abort(); }

    // 6. five full jumps
    const count = () => { let n = 0; g.scene.traverse(() => n++); return n; };
    const own = () => { let n = 0; g.scene.traverse((o) => { if (/^(Biscomaun|Parachute)/.test(o.name)) n++; }); return n; }, mine = own();
    const memory = () => [g.renderer.info.memory.geometries, g.renderer.info.memory.textures, g.renderer.info.programs.length];
    let soft = 0, turned = 0; const landings = [];
    for (let run = 0; run < 5; run++) {
      hold(); at(rack.u, rack.v);
      if (!dive.wearing) { await window.press('KeyF'); tick(2); }
      check(dive.wearing, 'pack is there for jump ' + (run + 1));
      await jump(); tick(1);
      check(Math.abs(+document.querySelector('#airChip b').textContent - (T.deck - T.ground)) < 6, 'the height shown is above the street: ' + document.querySelector('#airChip b').textContent);
      tick(24);
      await window.press('Space'); tick(1);
      check(dive.phase === 'canopy', 'Space opens the canopy');
      await steps(75);
      check(dive.inflated === 1 && dive.velocity.y > -7 && dive.velocity.y < -3, 'canopy carries: ' + dive.velocity.y);
      const yaw = w.yaw; if (run === 3) tick(180, ['KeyA']); else tick(40, ['KeyD']);
      turned = Math.atan2(Math.sin(w.yaw - yaw), Math.cos(w.yaw - yaw));
      check(Math.abs(turned) > 0.35, 'steers: ' + turned);
      const speed = Math.hypot(dive.velocity.x, dive.velocity.z); check(speed > 5 && speed < 15, 'glides forward: ' + speed);
      while (dive.phase && dive.air.altitude > 3.6) tick(1);
      for (let i = 0; i < 900 && dive.phase; i++) tick(1, ['KeyS']);
      check(!dive.wearing, 'the pack is off his back');
      check(!dive.phase && w.ground, 'lands'); if (g.hp >= 99) soft++; landings.push([g.hp, w.x, w.y, w.z].map((n) => +n.toFixed(1)).join(' '));
      if (run === 3) {   // down on the neighbour's roof: a way to the street is offered
        check(w.y > T.ground + 6, 'lands on a roof: ' + w.y);
        tick(40); check(/stairs down/.test(T.prompt), 'stairs from the roof: ' + T.prompt);
        await window.press('KeyF'); await steps(90);
        check(Math.abs(w.y - W.terrainAt(w.x, w.z)) < 1.2, 'stairs lead to the street: ' + w.y);
      }
      if (run === 0) {   // S still held from the flare is no wish to walk backwards; a new key counts at once
        const yaw = w.yaw, x = w.x, z = w.z; tick(20, ['KeyS']);
        check((w.x - x) * Math.sin(yaw) + (w.z - z) * Math.cos(yaw) > 0.3, 'the glide runs out in steps: ' + Math.hypot(w.x - x, w.z - z));
        tick(20); const px = w.x, pz = w.z; tick(40, ['KeyW']); check(Math.hypot(w.x - px, w.z - pz) > 0.5, 'walks at once: ' + Math.hypot(w.x - px, w.z - pz));
        await steps(110);
        const cloth = g.scene.getObjectByName('Parachute canopy'), p = cloth.geometry.attributes.position; cloth.updateWorldMatrix(true, false);
        let high = 0; for (let i = 1; i < p.array.length; i += 3) high = Math.max(high, p.array[i] + cloth.matrixWorld.elements[13] - w.y);
        check(high < 1.2, 'the canopy lies down: ' + high);
      }
      await steps(620);
      check(!dive.canopyVisible, 'the dropped canopy is gone');
    }
    check(soft >= 4, 'a flare lands softly: ' + soft + ' of 5 (health x y z): ' + landings.join(' | '));
    check(own() === mine, `the jumps leave no parts of their own: ${mine} ${own()}`);
    // The same jump again and again in one place, so that streamed tiles do not count.
    const cycle = async () => {
      hold(); at(rack.u, rack.v); if (!dive.wearing) { await window.press('KeyF'); tick(2); }
      await jump(); tick(10); window.__press('Space'); tick(1); await steps(40); T.abort(); at(rack.u, rack.v); await steps(600);
    };
    await cycle(); await cycle();
    // the streets flown over before are still loading: begin to count when they have settled
    for (let i = 0, before = -1; i < 8 && before !== count(); i++) { before = count(); await steps(240); await new Promise((r) => setTimeout(r, 400)); }
    // A leak grows in every round; a street that arrives late does so once.
    const growth = []; let still = false;
    for (let round = 0; round < 6 && !still; round++) {
      const nodes = count(), held = memory();
      for (let i = 0; i < 4; i++) await cycle();
      const end = memory(), more = [count() - nodes, ...end.map((n, i) => n - held[i])];
      still = Math.abs(more[0]) < 12 && more[1] < 8 && more[2] < 4 && more[3] < 2; growth.push(more.join(' '));
    }
    check(still, 'nothing piles up: ' + growth.join(' | '));

    // brakes held all the way down are slow, not dangerous
    hold(); at(rack.u, rack.v); await window.press('KeyF'); tick(2); await jump(); tick(20); window.__press('Space'); tick(80);
    while (dive.phase) tick(1, ['KeyS']);
    check(g.hp >= 85, 'S held from the top forgives: ' + g.hp);

    // 7. no flare hurts a little; opening too late hurts a lot
    hold(); at(rack.u, rack.v); await window.press('KeyF'); tick(2); await jump(); tick(20); window.__press('Space'); tick(1);
    while (dive.phase) tick(1);
    const bump = g.hp; check(bump > 60 && bump < 100, 'landing without a flare costs a little: ' + bump);
    hold(); at(rack.u, rack.v); await window.press('KeyF'); tick(2); await jump();
    while (dive.phase === 'fall' && dive.air.altitude > 9) tick(1);
    window.__press('Space'); while (dive.phase) tick(1);
    check(g.hp < bump - 15, 'opening late is dangerous: ' + g.hp);
    tick(420); hold();

    // Flying at the front above the door: the wall holds, although a room is cut out of the building behind it.
    { hold(); at(rack.u, rack.v); if (!dive.wearing) { await window.press('KeyF'); tick(2); }
      const [x, z] = T.toWorld(1, 20), [a, b] = T.toWorld(1, 0);
      Object.assign(w, { x, z, y: T.ground + 40, yaw: Math.atan2(a - x, b - z), vx: 0, vz: 0, vy: -3, ground: false });
      tick(3); window.__press('Space');
      let deepest = 9;
      const [ox, oz] = T.toWorld(0, 0), nx = (x - a) / 20, nz = (z - b) / 20;
      for (let i = 0; i < 1500 && dive.phase; i++) { tick(1); if (w.y > T.ground + 4) deepest = Math.min(deepest, (w.x - ox) * nx + (w.z - oz) * nz); }
      check(!dive.phase && deepest > -0.1, 'the front wall holds a glider: ' + deepest); tick(420); hold(); }

    // No pose follows another from one tick to the next: opening early and late, and jumping off instead of walking off.
    const marks = ['LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'Head'], spot = w.group.position.clone();
    const limbs = () => { w.group.updateMatrixWorld(true); return marks.map((n) => { w.av.bones[n].getWorldPosition(spot); return [spot.x - w.x, spot.y - w.y, spot.z - w.z]; }); };
    const step = (keys) => { const was = limbs(); tick(1, keys); return Math.max(...limbs().map((p, i) => Math.hypot(p[0] - was[i][0], p[1] - was[i][1], p[2] - was[i][2]))); };
    const pack = async () => { hold(); at(rack.u, rack.v); if (!dive.wearing) { await window.press('KeyF'); tick(2); } };
    for (const wait of [1, 15, 60]) {
      await pack(); await jump(); tick(wait); window.__press('Space');
      let far = 0; for (let i = 0; i < 40; i++) far = Math.max(far, step([]));
      check(dive.phase === 'canopy' && far < 0.15, `the opening pulls him up smoothly: ${wait} ${far}`); T.abort();
    }
    { await pack(); const [x, z] = foot(-1.1, 0); put(x, z, T.deck + 1); g.camS.yaw = w.yaw = outward(); g.camS.uYaw = 0; tick(20);
      window.__press('Space'); let far = 0; for (let i = 0; i < 60; i++) far = Math.max(far, step(['KeyW']));
      check(dive.phase === 'fall' && far < 0.15, 'a jump runs over into the fall: ' + far); T.abort(); }

    // First person: seen from outside he wears the pack, and stays in sight until the lens is back at his eyes.
    { await pack(); g.camS.mode = 5; await jump(); tick(20); window.__press('Space'); tick(80);
      let worn = null; g.scene.traverse((o) => { if (o.name === 'Parachute pack' && o.isGroup && o.parent?.isBone) worn = o; });
      check(worn?.visible && w.group.visible, 'the pack is on his back in the first-person flight');
      while (dive.phase) tick(1, dive.air.altitude < 4.5 ? ['KeyS'] : []);
      let lost = 0; for (let i = 0; i < 70; i++) { tick(1); w.av.bones.Head.getWorldPosition(spot); if (!w.group.visible && spot.distanceTo(g.camera.position) > 1) lost++; }
      check(!lost && !w.group.visible, 'he does not vanish before the lens has reached him: ' + lost); g.camS.mode = 0; tick(420); hold(); }

    // A fatal fall onto a car: he lies on the roof, comes round there and only then jumps down.
    { const car = [...g.parked, ...W.parked].find((v) => v.dims?.L > 3 && v.dims.H < 2.1), top = car.y + car.dims.H;
      tick(260); hold(); dive.wear(false); Object.assign(w, { x: car.x, z: car.z, y: top + 38, vx: 0, vz: 0, vy: -20, ground: false });
      for (let i = 0; i < 300 && g.hp > 0; i++) tick(1);
      let low = 9; for (let i = 0; i < 170; i++) { tick(1); low = Math.min(low, w.y - top); if (i === 60) { w.group.updateMatrixWorld(true); w.av.bones.Head.getWorldPosition(spot); } }
      check(g.hp === 0 && low > -0.05 && spot.y < top + 0.5, `knocked out he stays on the roof: ${g.hp} ${low} ${spot.y - top}`);
      tick(200); check(g.hp > 0 && !dive.phase && w.ground && w.y < top - 0.8, 'then he gets down: ' + (w.y - top)); }

    // 8. taken out of the air by something else (arrest, story): back on a surface, able to walk
    at(rack.u, rack.v); if (!dive.wearing) { await window.press('KeyF'); tick(2); } await jump(); tick(20); window.__press('Space'); tick(40);
    T.abort(); tick(5);
    check(!dive.phase && Math.abs(w.y - W.walkAt(w.x, w.z, w.y)) < 0.6, 'an interrupted jump ends on the ground');

    // 9. down on somebody else's roof: F leads to open ground, where he can walk
    let roof = null;
    for (let r = 34; r < 90 && !roof; r += 4) for (let k = 0; k < 24 && !roof; k++) {
      const x = T.entrance.x + Math.cos(k * Math.PI / 12) * r, z = T.entrance.z + Math.sin(k * Math.PI / 12) * r, y = W.walkAt(x, z, T.deck - 5);
      if (y > W.terrainAt(x, z) + 6 && y < T.deck - 10 && [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([i, j]) => Math.abs(W.walkAt(x + i, z + j, T.deck - 5) - y) < 0.3)) roof = { x, y, z };
    }
    check(roof, 'there is a roof nearby');
    put(roof.x, roof.z, roof.y); tick(40);
    check(Math.abs(w.y - roof.y) < 0.3 && /stairs down/.test(T.prompt), 'a way off the roof is offered: ' + T.prompt);
    await window.press('KeyF'); tick(90);
    check(!T.travelling && w.y < roof.y - 4 && Math.abs(w.y - W.terrainAt(w.x, w.z)) < 1.2, 'and it leads to the ground: ' + (w.y - W.terrainAt(w.x, w.z)));
    { let best = 0; for (const yaw of [0, 1.57, 3.14, 4.71]) { const x = w.x, z = w.z; for (let i = 0; i < 60; i++) { g.camS.yaw = yaw; g.camS.uYaw = 0; tick(1, ['KeyW']); } best = Math.max(best, Math.hypot(w.x - x, w.z - z)); }
      check(best > 0.8, 'he is not stuck there: ' + best); }

    return { passed: passed.length, turned, bump, soft, growth };
  });
  console.log(result);
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
