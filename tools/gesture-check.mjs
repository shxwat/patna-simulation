import { launch, openPage } from './headless.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
const out = process.argv[2];
if (out) mkdirSync(out, { recursive: true });
const { browser, context } = await launch({ width: 640, height: 480 });
try {
  const { page, errors } = await openPage(
    context,
    '?capture&loc=marine-drive&q=balanced&mode=custom&hour=10&live=0'
  );
  page.on('pageerror', (e) => console.log(e.message));
  await page.waitForFunction(() => window.__game?.walker, null, { timeout: 120000 });
  const results = await page.evaluate(async (capture) => {
    const T = await import('three'),
      g = __game,
      w = g.walker,
      results = [];
    const step = (n, keys = []) => {
      for (let i = 0; i < n; i++) __step(1 / 60, keys, false);
    };
    step(25);
    if (g.mode === 'car') {
      __press('KeyF');
      step(240);
    }
    if (g.mode !== 'foot') throw Error('No walker');
    for (let i = 1; i <= 6; i++) {
      __press('Digit' + i);
      step(60);
      g.draw();
      const views = {};
      if (capture) {
        const parked = g.car.group;
        const visible = parked.visible;
        // The parked vehicle sits between the portrait camera and the walker.
        parked.visible = false;
        const snap = (name, fov, focus, x, z) => {
          const cam = new T.PerspectiveCamera(fov, 640 / 480, 0.03, 100);
          cam.position.set(x, 0, z).applyQuaternion(w.group.quaternion).add(focus);
          cam.lookAt(focus);
          g.renderer.render(g.scene, cam);
          views[name] = g.renderer.domElement.toDataURL('image/jpeg', 0.96).split(',')[1];
        };
        try {
          snap(w.gesture.kind, 52, w.group.position.clone().add(new T.Vector3(0, 1.32, 0)), -0.16, 1.49);
          if (i === 2) {
            const focus = w.av.bones.RightHand.getWorldPosition(new T.Vector3());
            focus.y += 0.092;
            snap('palm', 30, focus, 0, 0.55);
            snap('side', 30, focus, 0.38, 0.55);
            snap('back', 30, focus, 0, -0.55);
          }
        } finally {
          parked.visible = visible;
        }
      }
      const hand = (side) =>
        w.group.worldToLocal(w.av.bones[side + 'Hand'].getWorldPosition(new T.Vector3())).toArray();
      const gaps = [];
      if (i === 2) {
        const tips = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'].map((finger) =>
          w.av.bones['RightHand' + finger + '3'].getWorldPosition(new T.Vector3())
        );
        for (let n = 1; n < tips.length; n++) gaps.push(tips[n].distanceTo(tips[n - 1]));
      }
      results.push({
        gaps,
        kind: w.gesture?.kind,
        clip: w.av.cur,
        left: hand('Left'),
        right: hand('Right'),
        views,
      });
      step(145);
      if (w.gesture) throw Error('Gesture stuck');
    }
    __press('KeyZ');
    step(15);
    if (w.gesture?.kind !== 'greet') throw Error('Cycle');
    step(2, ['KeyW']);
    if (w.gesture) throw Error('Walking did not cancel');
    return results;
  }, Boolean(out));
  for (const { views, ...data } of results) {
    console.log(data);
    for (const [name, img] of Object.entries(views))
      writeFileSync(out + '/' + name + '.jpg', Buffer.from(img, 'base64'));
  }
  assert.deepEqual(
    results.map((x) => x.kind),
    ['greet', 'wave', 'cheer', 'stretch', 'fold', 'akimbo']
  );
  const [thumb, ...fingers] = results[1].gaps;
  assert.ok(thumb > 0.065 && fingers.every((gap) => gap > 0.022 && gap < 0.055), 'Wave finger spacing');
  assert.equal(results[4].clip, 'fold');
  assert.ok(results[1].right[1] > 1.5 && results[3].left[1] > 1.5);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
