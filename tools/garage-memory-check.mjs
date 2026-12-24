import { launch, openPage } from './headless.mjs';
import assert from 'node:assert/strict';
const { browser, context } = await launch({ width: 800, height: 360, mobile: true });
try {
  const { page, errors } = await openPage(
    context,
    '?capture&start=drive&loc=marine-drive&q=low&traffic=44&intro=0&mode=custom&hour=15',
  );
  await page.waitForFunction(() => window.__game?.career, null, { timeout: 150000 });
  const report = await page.evaluate(() => {
    const g = __game,
      c = g.career;
    const click = (key) => document.querySelector('#career [data-do="' + key + '"]').click();
    c.continueWorld();
    const ids = new Set(),
      counts = [];
    for (let i = 0; i < 30; i++) {
      for (const name of ['Swift', 'Fortuner']) {
        c.toggle();
        // with the story on, the vehicles sit behind the second tab
        document.querySelector('#career [data-do="tab1"]')?.click();
        click('ride-' + name);
        if (c.open) c.toggle();
        if (g.car.variant !== name) throw Error('Swap failed ' + name);
        g.draw();
      }
      const plate = g.car.body.getObjectByName('plate_front');
      ids.add(plate.geometry.id);
      if (i % 5 === 4) counts.push({ ...g.renderer.info.memory });
    }
    return { counts, plateGeometries: ids.size };
  });
  console.log(JSON.stringify(report));
  assert.deepEqual(errors, []);
  assert.equal(report.plateGeometries, 1);
  assert.ok(report.counts.at(-1).geometries <= report.counts[3].geometries + 2, 'swaps keep growing the scene');
} finally {
  await browser.close();
}
