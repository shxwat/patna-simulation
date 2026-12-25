// Titles of the film as transparent frames: node tools/film/titles.mjs outDir [onlyTime]
import fs from 'node:fs'; import path from 'node:path';
import { launch, ROOT } from '../headless.mjs';
const out = path.resolve(process.argv[2]), only = process.argv[3]?.split(',').map(Number);
fs.mkdirSync(out, { recursive: true });
// Teko (OFL) with its Devanagari glyphs: the game ships only a Latin subset of it
const face = (name, file) => `@font-face{font-family:${name};font-weight:300 900;src:url(data:font/ttf;base64,${fs.readFileSync(path.join(ROOT, file)).toString('base64')})}`;
export const END = 108.6;   // as in cut.py and score.py
// One thread holds the film: three mistakes, counted down, and a fourth that is kept for after the name.
export const CARDS = [
  { a: 0.9, b: 3.7, kind: 'quiet', t: 'पटना में सब चलता है।' }, { a: 5.1, b: 8.0, kind: 'quiet', t: 'बस तीन ग़लतियाँ मत करना।' },
  { a: 12.1, b: 14.2, kind: 'place', t: 'पटना जंक्शन' }, { a: 16.3, b: 18.4, kind: 'place', t: 'दीघा हाट' }, { a: 18.7, b: 20.3, kind: 'place', t: 'कुर्जी चौक' }, { a: 21.7, b: 23.8, kind: 'place', t: 'बोरिंग रोड' }, { a: 24.1, b: 26.1, kind: 'place', t: 'जेपी सेतु' },
  { a: 27.8, b: 29.8, kind: 'place', t: 'दीघा घाट' }, { a: 30.3, b: 32.2, kind: 'place', t: 'मरीन ड्राइव' },
  { a: 32.45, b: 33.55, kind: 'slam', t: 'पहली ग़लती' }, { a: 39.1, b: 41.3, kind: 'word', t: 'काफ़िले के सामने आना' },
  { a: 55.3, b: 56.9, kind: 'word', t: 'गाड़ी बदल लो' }, { a: 60.4, b: 62.3, kind: 'word', t: 'क़िस्मत नहीं बदलेगी' },
  { a: 66.1, b: 67.15, kind: 'word', t: 'दूसरी ग़लती' }, { a: 69.7, b: 71.35, kind: 'word', t: 'पुलिस को पीछे लगाना' },
  { a: 78.3, b: 80.3, kind: 'quiet', t: 'तीसरी ग़लती...' }, { a: 81.3, b: 83.7, kind: 'quiet', t: 'नीचे देखना।' },
  { a: 93.6, b: 102, kind: 'title', t: 'PATNA|SIMULATION', s: 'शहर तुम्हारा। ग़लतियाँ भी।', n: 'पूरी फ़िल्म असली गेम के अंदर शूट हुई है' },
  { a: 102.5, b: 103.6, kind: 'line', t: 'चौथी ग़लती?' }, { a: 103.75, b: 104.95, kind: 'line', t: 'वो तुम करोगे।' }];
if (process.argv[1].endsWith('titles.mjs')) {
  const { browser, context } = await launch({ width: 2560, height: 1440 });
  const page = await context.newPage();
  const faces = face('TKB', '.captures/film/fonts/Teko.ttf') + face('HN', 'assets/fonts/NotoSansDevanagari.ttf');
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
    .tag{font:500 66px HN;color:#ffe3b4;margin-top:56px}.note{position:absolute;bottom:232px;left:0;right:0;text-align:center;font:400 34px HN;color:#fffa}
  </style><div id=c></div>`);
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
  await page.evaluate((cards) => {
    const c = document.getElementById('c'), cl = (x) => Math.max(0, Math.min(1, x)), out3 = (x) => 1 - (1 - cl(x)) ** 3, out5 = (x) => 1 - (1 - cl(x)) ** 5;
    window.at = (T) => {
      const k = cards.find((k) => T >= k.a && T < k.b); c.innerHTML = ''; if (!k) return false;
      const u = T - k.a, left = k.b - T, d = document.createElement('div'); d.className = k.kind; c.append(d);
      if (k.kind === 'title') {
        const [p, s] = k.t.split('|'), sc = 1 + .55 * (1 - out5(u / .32)) + u * .006;
        d.innerHTML = `<div class=t1>${p}</div><div class=t2>${s}</div><div class=tag>${k.s}</div>`; d.style.transform = `translateY(-45px) scale(${sc})`; d.style.opacity = Math.min(cl(u / .07), cl(left / 1.1));
        d.style.filter = u < .32 ? `blur(${(1 - out5(u / .32)) * 14}px)` : ''; d.children[0].style.letterSpacing = '.02em'; d.children[1].style.letterSpacing = `${.235 + .01 * out3(u / 5)}em`; d.children[1].style.marginRight = '-.24em';
        const g = cl((u - 2.4) / .5); d.children[2].style.opacity = g; d.children[2].style.transform = `translateY(${(1 - out3(g)) * 24}px)`;
        const n = document.createElement('div'); n.className = 'note'; n.textContent = k.n; n.style.opacity = Math.min(cl((u - 3.6) / .6), cl(left / 1.1)); c.append(n); return true;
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
