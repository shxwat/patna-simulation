// node tools/impact-matrix.mjs [screenshot-directory]
// Isolated browser fixture. One solver contact per case, normal speed in m/s.
// Use the actual vehicle models, inertia, event bus, condition and GPU dent path.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch, openPage } from './headless.mjs';

const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const { browser, context } = await launch();
try {
  const { page, errors } = await openPage(context, '?debug', {
    shellOnly: true,
    transform: (file, code) =>
      file === 'src/core/assets.js' ? code + '\nexport {loadPeople,loadVehicles}' : code,
  });
  const results = await page.evaluate(async (capture) => {
    const { A, loadPeople, loadVehicles } = await import('/src/core/assets.js');
    const T = await import('three');
    const { PlayerVehicle } = await import('/src/gameplay/player.js');
    const { resolveVehicles, shellWidth, kinetic } = await import('/src/vehicles/vehicle-contact.js');
    const { promoteCrash } = await import('/src/vehicles/rigid-body.js');
    const { PhysicsEvents } = await import('/src/physics/events.js');
    const { recordImpact } = await import('/src/gameplay/vehicle-condition.js');
    const { syncDents, flushDents, dentClock, repair } = await import('/src/vehicles/damage.js');
    await Promise.all([loadPeople(), loadVehicles({}, 'Fortuner')]);
    A.shadows = new Map();
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(36, 1.5, 0.1, 50),
      renderer = new T.WebGLRenderer({ antialias: true });
    renderer.setSize(720, 480);
    scene.background = new T.Color(0xaab4c0);
    const sun = new T.DirectionalLight(0xffebdb, 3);
    sun.position.set(4, 6, 4);
    scene.add(sun, new T.HemisphereLight(0xffffff, 0xa8a8b8, 2));
    const vehicles = {};
    for (const [type, name] of [
      ['suv', 'Fortuner'],
      ['hatch', 'Swift'],
      ['bike', 'Motorbike_02'],
      ['truck', 'Truck'],
      ['suv', 'Scorpio'],
    ]) {
      const v = (vehicles[name] = new PlayerVehicle(scene, type, name, { detailed: true }));
      v.group.visible = false;
    }
    const a = vehicles.Fortuner;
    a.group.visible = true;
    const rows = [],
      images = {};
    for (const [id, model, speed, offset = 0, slide = 0] of [
      ['tap', 'Swift', 2],
      ['crawl', 'Swift', 5],
      ['bike', 'Motorbike_02', 14],
      ['hatch', 'Swift', 14],
      ['suv', 'Scorpio', 14],
      ['truck', 'Truck', 14],
      ['offset', 'Scorpio', 14, 0.72],
      ['glance', 'Scorpio', 2, 0, 22],
      ['severe', 'Swift', 26],
      ['equal', 'Fortuner', 26],
    ]) {
      const b =
        model === 'Fortuner' ? new PlayerVehicle(scene, 'suv', 'Fortuner', { detailed: true }) : vehicles[model];
      b.group.visible = false;
      for (const v of [a, b]) {
        repair(v);
        Object.assign(v, {
          rigid: null,
          condition: null,
          x: 0,
          y: 0,
          z: 0,
          yaw: v === a ? 0 : Math.PI,
          impact: 0,
          wreck: { vx: v === a ? slide : 0, vz: v === a ? speed : 0, w: 0, t: 0 },
        });
        if (v.type !== 'bike') promoteCrash(v);
      }
      b.x = offset * (shellWidth(a) + shellWidth(b));
      b.z = (a.dims.L + b.dims.L) / 2 - 0.015;
      const events = new PhysicsEvents();
      events.begin(1);
      let hp = 100,
        deltaV,
        otherDeltaV;
      events.on('impact', (e) => {
        hp = Math.max(0, hp - recordImpact(a, e));
        recordImpact(b, e);
        deltaV = e.dvA;
        otherDeltaV = e.dvB;
      });
      const before = kinetic(a) + kinetic(b);
      if (!resolveVehicles(a, b, events) || events.totals.impact !== 1) throw Error('Missing impact ' + id);
      const after = kinetic(a) + kinetic(b);
      if (!(after <= before + 1)) throw Error('Energy gain ' + id);
      // Display at the origin after recording the impulse for identical camera angles.
      a.group.position.set(0, 0, 0);
      a.group.updateMatrixWorld(true);
      syncDents(a);
      let passes = 0;
      do {
        flushDents(null, Infinity);
        camera.position.set(3.8, 2.2, 6);
        camera.lookAt(0, 0.86, 1.1);
        renderer.render(scene, camera);
        if (++passes > 120) throw Error('Dent work stuck ' + id);
      } while (dentClock.busy);
      if (capture) {
        images[id] = renderer.domElement.toDataURL('image/jpeg', 0.95);
        camera.position.set(0, 1.6, 6);
        camera.lookAt(0, 0.88, 1);
        renderer.render(scene, camera);
        images[id + '-front'] = renderer.domElement.toDataURL('image/jpeg', 0.95);
      }
      let movement = 0;
      for (const [mesh, source] of a.damage || []) {
        const pos = mesh.geometry.attributes.position,
          base = source.attributes.position;
        const scale = mesh.matrixWorld.getMaxScaleOnAxis();
        for (let i = 0; i < base.count; i++)
          movement = Math.max(
            movement,
            scale * Math.hypot(pos.getX(i) - base.getX(i), pos.getY(i) - base.getY(i), pos.getZ(i) - base.getZ(i))
          );
      }
      rows.push({
        id,
        model,
        speed,
        deltaV,
        otherDeltaV,
        hp,
        engine: a.condition?.health ?? 100,
        otherEngine: b.condition?.health ?? 100,
        crush: a.crush?.front || 0,
        movement,
        panels: a.panelHits?.length || 0,
      });
      if (b !== vehicles[model]) b.dispose();
    }
    renderer.dispose();
    return { rows, images };
  }, Boolean(out));
  console.table(results.rows);
  if (out) {
    for (const [id, url] of Object.entries(results.images))
      writeFileSync(out + '/' + id + '.jpg', Buffer.from(url.split(',')[1], 'base64'));
    writeFileSync(out + '/measurements.json', JSON.stringify(results.rows, null, 2));
  }
  assert.deepEqual(errors, []);
  const { tap, crawl, bike, hatch, suv, truck, offset, glance, severe, equal } = Object.fromEntries(
    results.rows.map((r) => [r.id, r])
  );
  for (const r of [tap, glance]) {
    assert.equal(r.panels, 0, r.id);
    assert.equal(r.engine, 100, r.id);
    assert.equal(r.hp, 100, r.id);
    assert.equal(r.movement, 0, r.id);
  }
  assert.ok(crawl.movement < 0.02 && crawl.hp === 100);
  assert.ok(bike.crush < hatch.crush && hatch.crush < suv.crush && suv.crush < truck.crush);
  assert.ok(bike.engine >= hatch.engine && hatch.engine >= suv.engine && suv.engine > truck.engine);
  assert.ok(bike.hp === 100 && truck.hp < bike.hp);
  assert.ok(offset.deltaV < suv.deltaV && offset.crush < suv.crush);
  assert.ok(severe.movement > hatch.movement && severe.engine < hatch.engine);
  assert.ok(equal.hp < suv.hp && equal.engine < suv.engine);
  for (const r of results.rows) assert.ok(Number.isFinite(r.movement) && r.movement <= 0.57, r.id);
  console.log('PASS contact matrix');
} finally {
  await browser.close();
}
