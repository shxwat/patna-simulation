// Drive the real career callbacks without waiting for dialogue or loading the city.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
const { browser, context } = await launch();
try {
  const { page, errors } = await openPage(context, '?storymode&debug', { shellOnly: true });
  const results = await page.evaluate(async () => {
    const { fresh, saveKey } = await import('/src/gameplay/career-save.js');
    const { createCareer } = await import('/src/ui/career.js');
    const { checkpoints } = await import('/src/story/progress.js');
    const chapter = (await import('/src/story/chapter1.js')).default;
    const actual = chapter.scenes.map((s) => s.id);
    const legacy = { id: 'patrol', i: 1, left: 123 };
    const load = () => JSON.parse(localStorage.getItem(saveKey));
    localStorage.setItem(
      saveKey,
      JSON.stringify({
        ...fresh(),
        chapter: 2,
        run: legacy,
        records: { arrival: { wins: 1, time: 100, grade: 'S' } },
      })
    );
    const starts = [];
    function play(scenes, completed) {
      const career = createCareer({
        hud: { toast() {} },
        story: {
          async play(id, opts) {
            starts.push([id, opts.resume ?? null]);
            scenes.forEach(opts.onScene);
            opts.onDone({ completed });
          },
        },
      });
      career.enterStory();
      const s = load();
      return [s.cash, s.arrivalCheckpoint?.scene ?? null, s.run, s.act1Complete === true];
    }
    const one = play(['convoy', 'twoWeeks', 'mandir', 'firstShift', 'eveningShift'], false);
    const two = play(['eveningShift', 'lastOrder', 'rideHome'], false);
    const three = play(['rideHome', 'confrontation', 'assault', 'morningAfter', 'thana'], true);
    const replay = play(actual, true);
    return { one, two, three, replay, actual, expected: [...checkpoints.keys()], starts };
  });
  const old = { id: 'patrol', i: 1, left: 123 };
  assert.deepEqual(results.actual, results.expected);
  assert.equal(results.actual.length, 21);
  assert.deepEqual(
    results.starts,
    ['convoy', 'eveningShift', 'rideHome', null].map((id) => ['arrival', id])
  );
  assert.deepEqual(results.one, [5048, 'eveningShift', old, false]);
  assert.deepEqual(results.two, [6484, 'rideHome', old, false]);
  assert.deepEqual(results.three, [6484, null, old, true]);
  assert.deepEqual(results.replay, results.three);
  assert.deepEqual(errors, []);
  console.log('PASS Act 1 checkpoints, archived job, reloads and replay balance');
} finally {
  await browser.close();
}
