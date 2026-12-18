// Controlled, fixed-step browser sweep. SHOTS writes the actual rendered frames.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { launch, openPage } from './headless.mjs';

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
              'if (unified) career=createCareer(window.testCareer={parked,'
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
    const { vehicleVariants, vehicleType } = await import('/src/vehicles/catalog.js');
    const g = __game;
    g.police.indexRoutes(Infinity);
    const { path, s } = g.police.closestRoute(g.car, g.car.yaw);
    window.basePose = path.sample(s, {});
    return [...vehicleVariants()].filter((id) => vehicleType(id) !== 'bike');
  });
  const failures = [];
  for (const id of ids) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(id)) continue;
    const rows = await page.evaluate(
      async ({ id, capture, passenger }) => {
        const { vehicleType } = await import('/src/vehicles/catalog.js');
        const { loadHi, A, occupants } = await import('/src/core/assets.js');
        const T = await import('three');
        await loadHi(id);
        const g = __game,
          w = g.walker,
          jobs = g.interactions;
        const car = testCareer.replace(id, basePose),
          rows = [];
        const camera = g.camera.clone();
        if (passenger && !window.blockDriver) {
          // Simulate an unavailable driver-side approach, leaving sweep and
          // collision checks active on the opposite side.
          const access = jobs.access;
          jobs.access = function (v, side, ...args) {
            return side < 0 ? null : access.call(this, v, side, ...args);
          };
          window.blockDriver = true;
        }
        const type = vehicleType(id),
          dims = A.veh[id];
        function run(action) {
          const prev = {},
            phases = {},
            row = { action, peak: 0, angle: 0, wrist: 0 };
          for (let i = 0; i < 900; i++) {
            __step(1 / 60, [], false);
            const j = g.jack;
            if (!j) break;
            row.side = j.side;
            const phase = j.phase;
            phases[phase] = (phases[phase] || 0) + 1;
            for (const name of ['LeftHand', 'RightHand', 'LeftForeArm', 'RightForeArm']) {
              const b = w.av.bones[name],
                p = b.getWorldPosition(new T.Vector3()),
                q = b.getWorldQuaternion(new T.Quaternion());
              if (prev[name]) {
                const d = prev[name].p.distanceTo(p),
                  a = q.angleTo(prev[name].q);
                if (d > row.peak) Object.assign(row, { peak: d, where: [phase, i, name] });
                if (a > row.angle) Object.assign(row, { angle: a, turn: [phase, i, name] });
              }
              prev[name] = { p, q };
            }
            if (phase === 'vacate' && j.pv.npc) {
              for (const name of ['LeftHand', 'RightHand']) {
                const hand = j.pv.npc.avatar.bones[name];
                const last = prev['driver' + name];
                if (last) {
                  const angle = hand.quaternion.angleTo(last);
                  if (angle > row.wrist) Object.assign(row, { wrist: angle, at: [name, j.elapsed] });
                }
                prev['driver' + name] = hand.quaternion.clone();
              }
            }
            const frame = phase === 'transfer' ? Math.round(j.progress * 100) : phases[phase];
            if (
              capture &&
              action !== 'exit2' &&
              {
                reach: [10],
                open: [17],
                vacate: [32, 82, 119, 166],
                transfer: [48, 49, 50, 51, 52],
                close: [12],
              }[phase]?.includes(frame)
            ) {
              if (phase === 'transfer' && row.seenTransfer) continue;
              if (phase === 'transfer') row.seenTransfer = true;
              const v = j.pv;
              for (const angle of [-0.84, 0, 0.84]) {
                const a = v.yaw + (j.side * Math.PI) / 2 + angle;
                const target = new T.Vector3(
                  v.x + Math.cos(v.yaw) * j.side,
                  v.y + 1,
                  v.z - Math.sin(v.yaw) * j.side
                );
                camera.position.set(
                  target.x + 3.8 * Math.sin(a),
                  v.y + (angle ? 2.35 : 1.35),
                  target.z + 3.8 * Math.cos(a)
                );
                camera.lookAt(target);
                camera.fov = 40;
                camera.updateProjectionMatrix();
                g.renderer.render(g.scene, camera);
                const data = g.renderer.domElement.toDataURL('image/jpeg', 0.84).split(',')[1];
                console.log(
                  'FRAME ' + [id, action, phase, phases[phase], Math.sign(angle) + 1].join('-') + ' ' + data
                );
              }
            }
          }
          row.phases = phases;
          row.ok =
            !g.jack &&
            g.mode === (action.startsWith('exit') ? 'foot' : 'car') &&
            row.peak < 0.15 &&
            row.angle < 0.7 &&
            row.wrist < 0.42 &&
            !!phases.transfer &&
            (!passenger || row.side === 1) &&
            (action !== 'hijack' || !!phases.vacate) &&
            !g.car.doors.get(row.side)?.angle;
          rows.push(row);
          return row.ok;
        }
        for (const action of ['exit', 'enter', 'exit2']) {
          __press('KeyF');
          if (!run(action)) return rows;
        }
        const parked = testCareer.parked;
        parked.splice(parked.indexOf(car), 1);
        car.group.visible = false;
        const staged = {
          ...basePose,
          type,
          variant: id,
          dims,
          speed: 0,
          active: true,
          seats: occupants(id, type, dims, 3),
          id: 123,
        };
        g.traffic.reindex(staged);
        if (!jobs.start({ kind: 'ai', v: staged })) return [...rows, { action: 'start', ok: false }];
        run('hijack');
        car.dispose();
        return rows;
      },
      { id, capture: !!shots, passenger: process.argv.includes('--passenger') }
    );
    console.log(id, JSON.stringify(rows));
    if (rows.some((row) => !row.ok)) failures.push(id);
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
