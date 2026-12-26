// Render the menu's still and the link preview with the real scene. Requires ffmpeg.
// The film of the loading screen is shot in the studio: tools/film/loading.js, put together by tools/film/loading.sh.
import { launch, openPage } from './headless.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
const out = 'assets/ui/loading/';
const { browser, context } = await launch({ width: 1600, height: 900 });
try {
  const { page, errors } = await openPage(
    context,
    '?capture&loc=marine-drive&q=high&time=sunset&s=3000&mode=custom&weather=clear&traffic=12',
  );
  await page.waitForFunction(() => window.__step, null, { timeout: 180000 });
  await page.evaluate(() => {
    for (let i = 0; i < 50; i++) __step(1 / 60, [], true);
    window.shot = (t, poster, left = 295) => {
      const g = __game,
        c = g.car,
        cam = g.camera;
      const phase = 0.5 - 0.5 * Math.cos(2 * Math.PI * t);
      const a = c.yaw - 0.48 - 0.28 * phase,
        d = 8 - 0.78 * phase;
      cam.position.set(c.x + Math.sin(a) * d, c.y + 1 + 0.4 * phase, c.z + Math.cos(a) * d);
      cam.lookAt(c.x, c.y + 1.54, c.z);
      cam.fov = 35;
      cam.setViewOffset(1600, 900, -left, 0, 1600, 900);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
      g.draw();
      return g.renderer.domElement
        .toDataURL(poster ? 'image/webp' : 'image/jpeg', poster ? 0.9 : 0.95)
        .split(',')[1];
    };
    for (let i = 0; i < 5; i++) window.shot(0, true);
  });
  fs.writeFileSync(out + 'kurji.webp', Buffer.from(await page.evaluate(() => window.shot(0, true)), 'base64'));
  // The link preview (og-image.jpg): the car nearer the middle, cut to 1200 x 630.
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-i', '-', '-vf', 'crop=1600:840:0:50,scale=1200:630', '-q:v', '3', 'og-image.jpg'], {
    input: Buffer.from(await page.evaluate(() => window.shot(0.35, false, 130)), 'base64'),
  });
  process.exitCode = errors.length ? 1 : 0;
} finally {
  await browser.close();
}
