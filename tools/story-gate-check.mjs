// Sample the actual streamed house, including the cut from outside the gate.
// A projected actor can still be invisible behind a wall.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launch, openPage } from './headless.mjs';
const out = process.argv[2] || '/tmp/story-gate';
mkdirSync(out, { recursive: true });
const { browser, context } = await launch({ width: 1100, height: 640 });
try {
  const { page, errors } = await openPage(
    context,
    '?story=arrival&scene=mamaArrival&loc=marine-drive&debug&live=0&q=balanced&mode=custom&hour=14'
  );
  await page.waitForFunction(() => window.__game?.story?.current?.id === 'mamaArrival', null, {
    timeout: 120000,
  });
  const blocked = [],
    held = [];
  for (const t of [
    1, 2, 3, 4, 5, 7, 9, 11, 12, 13, 14, 15, 16, 17, 18, 20, 21, 22, 23, 23.5, 24, 24.5, 25, 26, 27, 30, 35, 40,
    45,
  ]) {
    await page.waitForFunction((t) => __game.story.clock >= t, t, { timeout: 60000 });
    const row = await page.evaluate(async (t) => {
      const { story, camera, scene } = __game;
      const T = await import('three');
      const a = story.actors.get('raghu');
      if (t <= 25 && story.actors.get('mamaji')?.group.visible) throw Error('Mamaji visible before his entrance');
      const target = a.body.bone('Head').getWorldPosition(new T.Vector3());
      target.y += 0.08;
      // Leave room for the top of the head below the cinematic bars.
      const crown = target
        .clone()
        .add(new T.Vector3(0, 0.13, 0))
        .project(camera);
      const dir = target.clone().sub(camera.position);
      const ray = new T.Raycaster(camera.position, dir.clone().normalize(), camera.near, dir.length() - 0.35);
      const meshes = [];
      scene.traverseVisible((m) => {
        if (m.isMesh && !m.isSkinnedMesh && !m.material.transparent && m.material.visible !== false)
          meshes.push(m);
      });
      const hit = ray.intersectObjects(meshes, false)[0];
      return {
        held: a.props.has('chaiCup') ? 'tea' : a.props.has('cigarette') ? 'smoke' : null,
        crown: crown.y,
        screen: target.clone().project(camera).toArray(),
        t: story.clock,
        at: camera.position.toArray(),
        actor: target.toArray(),
        hit: hit && [hit.object.name, hit.object.parent?.name, hit.distance, hit.point.toArray()],
      };
    }, t);
    if (row.held && held.at(-1) !== row.held) held.push(row.held);
    console.log(t, JSON.stringify(row));
    await page.screenshot({ path: out + '/' + t + '-gate.jpg' });
    if (
      t >= 16 &&
      t <= 28 &&
      (row.hit || row.crown > 0.68 || row.screen.some((v) => !Number.isFinite(v) || Math.abs(v) > 1))
    )
      blocked.push(row);
  }
  assert.deepEqual(held, ['tea', 'smoke']);
  assert.deepEqual(blocked, []);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
