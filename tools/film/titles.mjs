// Titles of the film as transparent frames: node tools/film/titles.mjs outDir [onlyTime]
import fs from 'node:fs'; import path from 'node:path';
import { launch, ROOT } from '../headless.mjs';
const out = path.resolve(process.argv[2]), only = process.argv[3]?.split(',').map(Number);
fs.mkdirSync(out, { recursive: true });
// Teko (OFL) with its Devanagari glyphs: the game ships only a Latin subset of it
const face = (name, file) => `@font-face{font-family:${name};font-weight:300 900;src:url(data:font/ttf;base64,${fs.readFileSync(path.join(ROOT, file)).toString('base64')})}`;
export const END = 121.5;   // as in cut.py and score.py
// Two titles only: the welcome over the boat, and the name.
export const CARDS = [
  { a: .7, b: 4.75, kind: 'welcome', t: 'स्वागत है आपका|पटना में' },
  { a: 108, b: 116.4, kind: 'title', t: 'PATNA|SIMULATION' }];
if (process.argv[1].endsWith('titles.mjs')) {
  const { browser, context } = await launch({ width: 2560, height: 1440 });
  const page = await context.newPage();
  const faces = face('TKB', '.captures/film/fonts/Teko.ttf') + face('HN', 'assets/fonts/NotoSansDevanagari.ttf') + face('WEL', '.captures/film/fonts/RozhaOne-Regular.ttf');
  await page.setContent(`<style>${faces}
    *{margin:0;box-sizing:border-box}body{width:2560px;height:1440px;overflow:hidden;background:transparent;color:#fff;font-family:TKB}
    #c{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;white-space:nowrap}
    .line{font:600 150px HN;color:#f6efe2}.quiet{font:600 92px HN;letter-spacing:.02em;text-shadow:0 2px 26px #000a,0 0 4px #0008}
    .big{font:700 640px TKB;line-height:1;text-shadow:0 10px 90px #0009}
    .word{font:600 270px TKB;line-height:1;text-shadow:0 6px 60px #000c,0 2px 8px #0009}
    .slam{font:700 480px TKB;line-height:1;color:#f6efe2}
    .place{position:absolute;left:150px;bottom:262px;font:600 150px TKB;line-height:1;text-shadow:0 3px 30px #000c,0 1px 5px #000a}
    .t1{font:700 560px TKB;line-height:.86;padding-top:40px;background:linear-gradient(180deg,#fff 12%,#ffe7bd 48%,#f0a63c 82%);-webkit-background-clip:text;color:transparent}
    .t2{font:600 210px TKB;line-height:.8;color:#fff}
    .welcome{position:absolute;left:0;width:1720px;top:232px}.w1{font:132px WEL;color:#fff4de;padding:14px 60px 0;text-shadow:0 0 34px #ffb45a66,0 2px 18px #4a1c2e88}.w2{font:344px/1.25 WEL;margin-top:-34px;padding:0 60px;background:linear-gradient(#fffdf6 30%,#ffe2ad 62%,#ffbe62 88%);-webkit-background-clip:text;color:transparent}
  </style><div id=c></div>`);
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
  await page.evaluate((cards) => {
    const c = document.getElementById('c'), cl = (x) => Math.max(0, Math.min(1, x)), out3 = (x) => 1 - (1 - cl(x)) ** 3, out5 = (x) => 1 - (1 - cl(x)) ** 5;
    window.at = (T) => {
      const k = cards.find((k) => T >= k.a && T < k.b); c.innerHTML = ''; if (!k) return false;
      const u = T - k.a, left = k.b - T, d = document.createElement('div'); d.className = k.kind; c.append(d);
      if (k.kind === 'title') {
        const [p, s] = k.t.split('|'), sc = 1 + .55 * (1 - out5(u / .32)) + u * .006;
        d.innerHTML = `<div class=t1>${p}</div><div class=t2>${s}</div>`; d.style.transform = `translateY(-45px) scale(${sc})`; d.style.opacity = Math.min(cl(u / .07), cl(left / 1.1));
        d.style.filter = u < .32 ? `blur(${(1 - out5(u / .32)) * 14}px)` : ''; d.children[0].style.letterSpacing = '.02em'; d.children[1].style.letterSpacing = `${.235 + .01 * out3(u / 5)}em`; d.children[1].style.marginRight = '-.24em';
        return true;
      }
      if (k.kind === 'welcome') {   // light runs along the letters once, then they hold and go
        const [p, q] = k.t.split('|'); d.innerHTML = `<div class=w1>${p}</div><div class=w2>${q}</div>`; d.style.transform = `scale(${1 + u * .008})`; d.style.filter = 'drop-shadow(0 3px 22px #4a1c2e99)';
        [[d.children[0], 0], [d.children[1], .45]].forEach(([e, from]) => { const v = out3((u - from) / 1.5), x = v * 130; e.style.opacity = cl(left / .7); e.style.webkitMaskImage = `linear-gradient(100deg,#000 ${x - 30}%,transparent ${x}%)`; e.style.filter = v < 1 ? `blur(${(1 - v) * 5}px)` : ''; });
        return true;
      }
      d.textContent = k.t;
      if (k.kind === 'quiet') { d.style.opacity = Math.min(cl(u / .7), cl(left / .6)); d.style.transform = `translateY(410px) scale(${1 + u * .012})`; }
      if (k.kind === 'line') { d.style.opacity = Math.min(cl(u / .06), cl(left / .06)); d.style.transform = `scale(${1 + u * .03})`; }
      if (k.kind === 'big') { d.style.opacity = Math.min(cl(u / .5), cl(left / .3)); d.style.transform = `scale(${1.0 + u * .035})`; d.style.letterSpacing = '.01em'; }
      if (k.kind === 'word' || k.kind === 'slam') { d.style.opacity = Math.min(cl(u / .05), cl(left / .06)); d.style.transform = `translateY(${k.kind === 'word' ? 330 : 0}px) scale(${1 + .4 * (1 - out5(u / .22)) + u * .02})`; if (u < .2) d.style.filter = `blur(${(1 - out5(u / .2)) * 10}px)`; }
      if (k.kind === 'place') { const e = out5(u / .3); d.style.opacity = Math.min(cl(u / .1), cl(left / .1)); d.style.clipPath = `inset(-20% ${(1 - e) * 100}% -20% -5%)`; d.style.transform = `translateX(${(1 - e) * -40 + u * 10}px)`; }
      return true;
    };
  }, CARDS);
  const frames = only ? only.map((t) => Math.round(t * 30)) : Array.from({ length: Math.round(END * 30) }, (_, i) => i).filter((f) => CARDS.some((k) => f / 30 >= k.a && f / 30 < k.b));
  for (const f of frames) { await page.evaluate((T) => window.at(T), f / 30); await page.screenshot({ path: path.join(out, String(f).padStart(5, '0') + '.png'), omitBackground: true, scale: 'device' }); }
  if (!only) {   // the cut reads one picture a frame: every frame without a title is one shared empty picture
    const all = Math.round(END * 30), name = (f) => path.join(out, String(f).padStart(5, '0') + '.png'), shown = new Set(frames), empty = path.join(out, 'empty.png');
    await page.evaluate(() => window.at(-1)); fs.rmSync(empty, { force: true }); await page.screenshot({ path: empty, omitBackground: true, scale: 'device' });
    for (let f = 0; f < all; f++) if (!shown.has(f)) { fs.rmSync(name(f), { force: true }); fs.linkSync(empty, name(f)); }
    for (let f = all; fs.existsSync(name(f)); f++) fs.rmSync(name(f));
  }
  console.log(frames.length + ' title frames'); await browser.close();
}
