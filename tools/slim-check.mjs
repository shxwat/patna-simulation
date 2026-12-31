// Lighter shapes (src/render/slim.js) must not be seen. The same pictures with and without them, all around the player, from
// above and from close to the ground: node tools/slim-check.mjs [folder for the pictures that differ most]
import { launch, openPage } from './headless.mjs';
import { writeFileSync } from 'node:fs';

// PLACE='loc=...&at=...' looks at one place more, Q=low|high|ultra with another preset
const PLACES = process.env.PLACE ? [process.env.PLACE] : ['loc=marine-drive&hour=17', 'loc=marine-drive&hour=21', 'loc=boring-road&hour=12', 'loc=patna-junction&hour=16&weather=rain'];
// SOURCE=<another checkout> takes the game's src/ from there
const only = process.env.ONLY, views = process.env.VIEWS?.split(','), sourceRoot = process.env.SOURCE, folder = process.argv[2];
let failed = 0;
for (const place of PLACES) {
  if (only && !place.includes(only)) continue;
  const { browser, context } = await launch({ width: 1200, height: 700 });
  try {
    const { page, errors } = await openPage(context, `?capture&live=0&mode=custom&simSeed=7&q=${process.env.Q || 'balanced'}&${place.includes('weather=') ? '' : 'weather=clear&'}${place}`, sourceRoot ? { sourceRoot } : {});
    await page.waitForFunction(() => window.__game?.frame && window.__boot?.ready, null, { timeout: 90000 });
    // STAND=x,z puts the player somewhere else on the map first
    if (process.env.STAND) await page.evaluate(async ([x, z]) => {
      const g = __game, { walker, world } = g, until = performance.now() + 25000; g.interactions.active = null;
      do { walker.x = x; walker.z = z; walker.y = world.walkAt(x, z, world.terrainAt(x, z)); g.camS.init = false; for (let i = 0; i < 10; i++) g.frame(1 / 60); await new Promise((next) => setTimeout(next, 100)); } while (performance.now() < until);
    }, process.env.STAND.split(',').map(Number));
    await page.evaluate(async () => { for (let i = 0; i < 90; i++) { __game.frame(1 / 60); if (i % 3 === 0) await new Promise(requestAnimationFrame); } });
    // The cards of distant people are drawn once, while loading. A row left empty is a kind of person nobody sees from afar.
    const empty = await page.evaluate(() => {
      const { crowd: { cards }, renderer } = __game, gl = renderer.getContext(), { target, cell } = cards, row = new Uint8Array(target.width * cell * 2 * 4), bare = [];
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      cards.rows.forEach(({ ready }, id) => { if (!ready) return; renderer.readRenderTargetPixels(target, 0, id * cell * 2, target.width, cell * 2, row); let n = 0; for (let i = 3; i < row.length; i += 4) if (row[i] > 30) n++; if (n < 2000) bare.push(id); });
      return { bare, ready: cards.rows.filter((r) => r.ready).length };
    });
    if (empty.bare.length || !empty.ready) { failed++; console.log(`FAIL ${place}: no picture for ${empty.bare.length} of ${empty.ready} kinds of distant people`); } else console.log(`ok   ${place}: ${empty.ready} kinds of distant people have their picture`);
    for (const [name, up, pitch] of [['eye', 0, -.05], ['above', 28, -.5], ['low', -.9, .12]]) for (let turn = 0; turn < 4; turn++) {
      if (views && !views.includes(name)) continue;
      const result = await page.evaluate(async ([up, pitch, yaw]) => {
        const { camera, slim, renderer } = __game, gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, home = window.__home ||= camera.position.clone();
        const draw = () => { camera.position.set(home.x, home.y + up, home.z); camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.updateMatrixWorld(); __game.draw(); };
        const take = () => { for (let i = 0; i < 3; i++) draw(); const b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b); return b; };
        slim.on = true;
        const until = performance.now() + 40000;   // every shape in sight has to have its lighter lists, or the pictures prove nothing
        for (let i = 0; i < 60 || slim.waiting && performance.now() < until; i++) { draw(); await new Promise((next) => setTimeout(next, i < 60 ? 0 : 60)); }
        const unready = slim.waiting;
        const light = take(); slim.on = false; const full = take(), again = take(); slim.on = true;
        const count = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 60) n++; return n / (w * h) * 100; };
        // a square of 1/20 of the picture's height that has changed all over is a thing gone or moved, however few they are
        const S = Math.round(h / 20); let worst = 0, at = null, shade = 0, where = null;
        for (let y = 0; y + S <= h; y += S) for (let x = 0; x + S <= w; x += S) { let n = 0, before = 0, after = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const k = ((y + j) * w + x + i) * 4; before += full[k] + full[k + 1] + full[k + 2]; after += light[k] + light[k + 1] + light[k + 2]; if (Math.abs(light[k] - full[k]) + Math.abs(light[k + 1] - full[k + 1]) + Math.abs(light[k + 2] - full[k + 2]) > 60) n++; } if (n > worst) { worst = n; at = [x / w, 1 - (y + S) / h]; }
          // and how much lighter or darker it is as a whole: a dark thing gone from a dark night is no change of colour to speak of
          const other = Math.abs(after - before) / (before + S * S * 12); if (other > shade) { shade = other; where = [x / w, 1 - (y + S) / h]; } }
        return { changed: count(light, full), noise: count(full, again), square: worst / (S * S) * 100, at, shade: shade * 100, where, unready };
      }, [up, pitch, turn * Math.PI / 2]);
      const bad = result.changed > .6 + result.noise * 2 || result.square > 45 || result.shade > 15 || result.unready > 0; if (bad) failed++;
      console.log(`${bad ? 'FAIL' : 'ok  '} ${place} ${name} ${turn * 90}°: ${result.changed.toFixed(3)} % of the picture differs (noise ${result.noise.toFixed(3)}), worst square ${result.square.toFixed(0)} % at ${result.at?.map((v) => v.toFixed(2))}, ${result.unready ? `${result.unready} shapes not ready, ` : ''}worst shade ${result.shade.toFixed(1)} % at ${result.where?.map((v) => v.toFixed(2))}`);
      if (folder && (bad || result.square > +(process.env.KEEP ?? 25))) for (const on of [false, true]) {
        await page.evaluate(([on, up, pitch, yaw]) => { const { camera, slim } = __game, home = __home; slim.on = on; for (let i = 0; i < 3; i++) { camera.position.set(home.x, home.y + up, home.z); camera.rotation.set(pitch, yaw, 0, 'YXZ'); camera.updateMatrixWorld(); __game.draw(); } slim.on = true; }, [on, up, pitch, turn * Math.PI / 2]);
        writeFileSync(`${folder}/slim-${place.replace(/\W+/g, '-')}-${name}-${turn}-${on ? 'on' : 'off'}.png`, await page.screenshot());
      }
    }
    if (errors.length) { failed++; console.log('ERRORS', errors.slice(0, 4).join('\n')); }
  } finally { await browser.close(); }
}
console.log(failed ? `${failed} failed` : 'lighter shapes can not be told from the full ones');
process.exitCode = failed ? 1 : 0;
