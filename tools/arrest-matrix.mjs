// Browser regression sweep. --impacts rotates the patrol at 45° intervals
// on a fixed clear approach. --stop runs the whole handbrake-to-release
// sequence. --all-cameras isolates each exit using six initial camera modes,
// alternating the blocked side. ONLY=Swift,Erick limits a local rerun.
import { launch, openPage } from './headless.mjs';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const { browser, context } = await launch({ width: 800, height: 450 });
try {
  const { page, errors } = await openPage(
    context,
    '?capture&intro=0&loc=marine-drive&q=balanced&traffic=0&car=Fortuner&hour=14',
    {
      transform: (file, src) =>
        file === 'src/main.js'
          ? src.replace(
              'if (unified) career=createCareer({',
              'if (unified) career=createCareer(window.testCareer={updateCamera,'
            )
          : src,
    }
  );
  await page.waitForFunction(() => window.__step, null, { timeout: 120000 });
  const shots = process.env.SHOTS;
  if (shots) {
    fs.mkdirSync(shots, { recursive: true });
    page.on('console', (msg) => {
      const match = /^FRAME ([\w-]+) (.+)$/.exec(msg.text());
      if (match) fs.writeFileSync(shots + '/' + match[1] + '.jpg', Buffer.from(match[2], 'base64'));
    });
  }
  const ids = await page.evaluate(async () => {
    const { VARIANTS, A } = await import('/src/core/assets.js');
    const { vehicleVariants } = await import('/src/vehicles/catalog.js');
    const g = __game,
      p = g.police;
    await p.arrest.preload();
    p.indexRoutes(Infinity);
    const { path, s } = p.closestRoute(g.car, g.car.yaw);
    window.basePose = path.sample(s, {});
    const ids = [...new Set([...vehicleVariants(), ...Object.values(VARIANTS).flat()])];
    return ids.map((v) => [v, !!A.veh[v]]);
  });
  assert.ok(
    ids.every(([, available]) => available),
    'Missing vehicle asset'
  );
  const failures = [];
  const stop = process.argv.includes('--stop');
  const angles = process.argv.includes('--impacts');
  const modes = process.argv.includes('--all-cameras') ? [0, 1, 2, 3, 4, 5] : [0, 5];
  for (const [id, available] of ids) {
    if (!available || (process.env.ONLY && !process.env.ONLY.split(',').includes(id))) continue;
    if (angles || stop) {
      const results = await page.evaluate(
        async ({ id, stop }) => {
          const g = __game,
            p = g.police;
          const rows = [];
          const unit = p.units[0] ?? p.createUnit();
          const { path, s } = p.closestRoute(basePose, basePose.yaw);
          for (let i = 0; i < (stop ? 1 : 8); i++) {
            p.clear();
            p.nextDispatch = Infinity;
            Object.assign(unit, basePose, { path, s, active: true, speed: 0, accel: 0, stuck: 0 });
            unit.model.group.visible = true;
            unit.model.showTraffic(unit, 0);
            p.active.push(unit);
            unit.yaw = basePose.yaw - (i * Math.PI) / 4;
            unit.model.showTraffic(unit, 0);
            const yaw = basePose.yaw,
              dx = Math.sin(yaw),
              dz = Math.cos(yaw);
            const car = testCareer.replace(id, { ...basePose, yaw });
            const gap =
              car.dims.L / 2 +
              (i % 4 === 0
                ? unit.dims.L / 2
                : i % 2 === 0
                  ? unit.dims.W / 2
                  : ((unit.dims.L + unit.dims.W) * Math.SQRT1_2) / 2) +
              0.65;
            Object.assign(car, {
              x: unit.x - dx * gap,
              z: unit.z - dz * gap,
              vx: dx * 7,
              vz: dz * 7,
              speed: 7,
              vf: 7,
            });
            car.render(0, 0);
            for (let n = 0; n < 40 && !p.level; n++) __step(1 / 60, [], false);
            if (stop && p.reason === 'Patrol collision') {
              p.nextDispatch = Infinity;
              let seen = false;
              for (let n = 0; n < 650 && !p.detained; n++) {
                __step(1 / 60, ['Space'], false);
                if (seen && (p.arrest.source !== unit || !p.arrest.officer.root.visible))
                  throw Error(id + ' lost officer on approach');
                if (p.arrest.source === unit && !unit.seat.visible) seen = true;
              }
              if (!seen || !p.detained) {
                rows.push(['not stopped', car.speed, p.status, p.arrest.elapsed]);
                continue;
              }
              for (let n = 0; n < 450 && p.detained; n++) __step(1 / 60, [], false);
              if (p.detained || g.mode !== 'foot' || g.jack) {
                rows.push('failed release');
                continue;
              }
            }
            rows.push(
              (stop ? g.mode === 'foot' : p.reason === 'Patrol collision') ? 'hit' : p.reason || 'miss'
            );
          }
          return rows;
        },
        { id, stop }
      );
      console.log(id, JSON.stringify(results));

      if (results.some((hit) => hit !== 'hit')) failures.push(id);
      continue;
    }
    const results = await page.evaluate(
      async ({ id, modes, capture }) => {
        const { loadHi } = await import('/src/core/assets.js');
        await loadHi(id);
        const { shoeGap } = await import('/src/people/shoe-contact.js');
        const g = __game,
          p = g.police,
          a = p.arrest,
          w = g.walker,
          j = g.interactions,
          dt = 1 / 60;
        const rows = [];
        for (const view of modes) {
          const side = view % 2 ? -1 : 1;
          p.clear();
          const car = testCareer.replace(id, basePose);
          Object.assign(g.camS, { init: false, mode: view, uYaw: (view * Math.PI) / 3, yaw: car.yaw });
          const angle = car.yaw + (side * Math.PI) / 2;
          const source = {
            x: car.x + 3 * Math.sin(angle),
            y: car.y,
            z: car.z + 3 * Math.cos(angle),
            yaw: angle + Math.PI,
          };
          const access = j.access;
          j.access = function (v, s, ...args) {
            return s === side ? access.call(this, v, s, ...args) : null;
          };
          let ready = false;
          try {
            for (let n = 0; n < 360 && !ready; n++) {
              ready = a.approach(dt, source, car, true);
              testCareer.updateCamera(dt);
            }
          } finally {
            j.access = access;
          }
          if (!ready) {
            rows.push({ side, error: 'no approach' });
            continue;
          }
          p.peak = 3;
          p.reason = 'Patrol collision';
          a.detain(p);
          const row = {
            view,
            side,
            door: !!a.zone.door,
            pull: a.pulled,
            cabin: car.hasCabinDoors,
            max: 0,
            ground: 1,
          };
          const prev = {};
          row.clipped = 0;
          row.closest = 10;
          row.contactTicks = 0;
          const camera = g.camera.clone();
          for (let n = 0; n < 430 && p.detained; n++) {
            j.update(dt, g.mode, car, {}, car.yaw, []);
            p.time += dt;
            if (!p.detained) break;
            a.update(dt, p, g.mode === 'car');
            testCareer.updateCamera(dt);
            g.camera.updateMatrixWorld(true);
            w.group.updateMatrixWorld(true);
            if (row.pull && g.mode === 'car') {
              const limb = side < 0 ? 'Right' : 'Left';
              const hand = a.officer.bones[limb + 'Hand'].getWorldPosition(w.group.position.clone());
              const arm = w.av.bones[
                limb + (['Bus', 'Truck'].includes(id) ? 'ForeArm' : 'Arm')
              ].getWorldPosition(w.group.position.clone());
              const gap = hand.distanceTo(arm);
              row.closest = Math.min(row.closest, gap);
              if (gap < 0.17) row.contactTicks++;
            }
            if (
              (capture && [0, 24, 35, 48, 64, 96, 149, 201].includes(n)) ||
              (capture && ['Bus', 'Truck'].includes(id) && [84, 105, 114].includes(n))
            ) {
              const angle = car.yaw + (side * Math.PI) / 2 + (Math.floor(view / 2) - 1) * 0.84;
              const offset = ['Bus', 'Truck'].includes(id) ? car.driver.position.z : 0;
              const center = car.group.position
                .clone()
                .set(
                  car.x + side * Math.cos(car.yaw) * 1.4 + offset * Math.sin(car.yaw),
                  car.y + 0.94,
                  car.z - side * Math.sin(car.yaw) * 1.4 + offset * Math.cos(car.yaw)
                );
              camera.position.set(
                center.x + 4 * Math.sin(angle),
                car.y + 2.2,
                center.z + 4 * Math.cos(angle)
              );
              camera.lookAt(center);
              camera.fov = 41;
              camera.updateProjectionMatrix();
              g.renderer.render(g.scene, camera);
              const data = g.renderer.domElement.toDataURL('image/jpeg', 0.86).split(',')[1];
              console.log('FRAME ' + id + '-' + view + '-' + n + ' ' + data);
            }
            if (!a.officer.root.visible) throw Error(id + ' officer disappeared');
            if (!w.group.visible) throw Error(id + ' driver disappeared');
            const screen = w.av.bones.Hips.getWorldPosition(w.group.position.clone()).project(g.camera);
            if (Math.max(Math.abs(screen.x), Math.abs(screen.y), Math.abs(screen.z)) > 1) row.clipped++;
            for (const name of ['Head', 'LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'Hips']) {
              const pos = w.av.bones[name].getWorldPosition(w.group.position.clone());
              const step = prev[name]?.distanceTo(pos) || 0;
              if (step > row.max) {
                row.max = step;
                row.joint = name;
                row.frame = n;
              }
              prev[name] = pos;
            }
            if (g.mode === 'foot')
              for (const i of [0, 1]) row.ground = Math.min(row.ground, shoeGap(w.av, i, g.world, w.y));
          }
          row.landed = a.landed;
          row.mode = g.mode;
          row.max = +row.max.toFixed(3);
          row.ground = +row.ground.toFixed(4);
          rows.push(row);
        }
        return rows;
      },
      { id, modes, capture: !!shots }
    );
    console.log(id, JSON.stringify(results));
    for (const row of results)
      if (
        row.error ||
        row.mode !== 'foot' ||
        row.ground < -0.001 ||
        row.clipped ||
        (row.cabin && (!row.door || !row.pull)) ||
        row.max > 0.18 ||
        (row.pull && (!row.landed || !row.contactTicks))
      )
        failures.push([id, row]);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
