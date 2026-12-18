// Run real director cleanup after an interrupted set, performance or end hook.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch({ width: 800, height: 450 });
try {
  const { page, errors } = await openPage(
    context,
    '?capture&intro=0&loc=marine-drive&q=low&traffic=0&hour=14'
  );
  await page.waitForFunction(() => window.__step, null, { timeout: 120000 });
  const result = await page.evaluate(async () => {
    const rows = [];
    for (const hook of ['run', 'end', 'setup']) {
      let failure,
        completed = false;
      const scene = {
        id: 'test',
        [hook]() {
          throw Error('Interrupted ' + hook);
        },
      };
      try {
        await __game.playStory(
          { id: 'test', scenes: [scene] },
          {
            onDone: (r) => {
              completed = r.completed;
            },
          }
        );
      } catch (e) {
        failure = e.message;
      }
      rows.push([failure, completed, __game.story.active, __game.mode]);
    }
    if (!__game.story.active) {
      for (const action of ['skipScene', 'stop']) {
        let skipped = false;
        const scene = {
          id: action,
          run(ctx) {
            const waiting = ctx.wait(60);
            __game.story[action]();
            return waiting;
          },
          end(ctx, status) {
            skipped = status.skipped;
          },
        };
        const res = await __game.playStory({ id: action, scenes: [scene] });
        rows.push([action, res.completed, skipped, __game.story.active]);
      }
      const retry = await __game.playStory({ id: 'retry', scenes: [{ id: 'clean' }] });
      rows.push([retry.completed, __game.story.active]);
    }
    return rows;
  });
  console.log(result);
  assert.deepEqual(result, [
    ...['run', 'end', 'setup'].map((hook) => ['Interrupted ' + hook, false, false, 'foot']),
    ['skipScene', true, true, false],
    ['stop', false, false, false],
    [true, false],
  ]);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
