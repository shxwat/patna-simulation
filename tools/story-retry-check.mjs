// Controlled persistence check. Substitute the chapter loader only, keeping
// the real career state, DOM and localStorage across attempts.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch();
try {
  const { page, errors } = await openPage(context, '?debug', { shellOnly: true });
  const result = await page.evaluate(async () => {
    const { createCareer } = await import('/src/ui/career.js');
    const { fresh, saveKey } = await import('/src/gameplay/career-save.js');
    const zero = [0];
    const world = {
      spawn: () => ({ x: 0, z: 0 }),
      heightAt: () => 0,
      index: { nearestOn: () => 0 },
      cws: [null, { x: zero, z: zero, nx: zero, nz: zero, tx: zero, tz: zero, elevation: () => 0 }],
    };
    const resume = [];
    const game = {
      world,
      hud: { toast() {} },
      story: {
        async play(id, options) {
          resume.push(options.resume);
          if (resume.length === 1) throw Error('Injected network failure');
          options.onScene('walkToAuto');
          options.onDone({ completed: resume.length === 3 });
        },
      },
    };
    localStorage.setItem(
      saveKey,
      JSON.stringify({ ...fresh(), run: { id: 'arrival', i: 0, left: 0, scene: 'arrival' } })
    );
    const career = createCareer(game);
    const stages = [];
    for (let i = 0; i < 3; i++) {
      career.enterStory();
      await new Promise((resolve) => setTimeout(resolve, 0));
      const data = JSON.parse(localStorage.getItem(saveKey));
      stages.push([data.chapter, data.run?.scene ?? null, data.records.arrival?.wins ?? 0]);
    }
    return { resume, stages };
  });
  console.log(result);
  assert.deepEqual(result.stages, [
    [0, 'arrival', 0],
    [0, 'walkToAuto', 0],
    [1, null, 1],
  ]);
  assert.deepEqual(result.resume, ['arrival', 'arrival', 'walkToAuto']);
  assert.deepEqual(
    errors.filter((e) => !e.includes('Injected network failure')),
    []
  );
} finally {
  await browser.close();
}
