// Titles of the film as transparent frames: node tools/film/titles.mjs outDir [onlyTime]
import fs from 'node:fs'; import path from 'node:path';
import { launch, ROOT } from '../headless.mjs';
const out = path.resolve(process.argv[2]), only = process.argv[3]?.split(',').map(Number);
fs.mkdirSync(out, { recursive: true });
// Teko (OFL) with its Devanagari glyphs: the game ships only a Latin subset of it
const face = (name, file) => `@font-face{font-family:${name};font-weight:300 900;src:url(data:font/ttf;base64,${fs.readFileSync(path.join(ROOT, file)).toString('base64')})}`;
const X = 12;   // the five extra bars of city (score.py)
export const CARDS = [
  { a: 1.5, b: 4.5, kind: 'quiet', t: 'गंगा किनारे एक शहर है' },
  { a: 12.1, b: 14.2, kind: 'place', t: 'बोरिंग रोड' }, { a: 19.3, b: 21.4, kind: 'place', t: 'पटना जंक्शन' }, { a: 22.9, b: 25, kind: 'place', t: 'कुर्जी' }, { a: 26.5, b: 28.6, kind: 'place', t: 'दीघा हाट' }, { a: 31.3, b: 32.35, kind: 'place', t: 'मरीन ड्राइव' },
  { a: 20.5 + X, b: 21.55 + X, kind: 'slam', t: 'रास्ता छोड़ो' },
  { a: 38.6 + X, b: 40.1 + X, kind: 'word', t: 'टूटी गाड़ी अंदर' }, { a: 44.1 + X, b: 45.5 + X, kind: 'word', t: 'नई गाड़ी बाहर' },
  { a: 50.5 + X, b: 52.1 + X, kind: 'word', t: 'पुलिस पीछे है' },
  { a: 59.5 + X, b: 62.2 + X, kind: 'quiet', t: 'शहर की सबसे ऊँची छत' },
  { a: 72.0 + X, b: 80.4 + X, kind: 'title', t: 'PATNA|SIMULATION', s: 'अब पटना तुम्हारा है', n: 'पूरी फ़िल्म असली गेम के अंदर शूट हुई है' }];
if (process.argv[1].endsWith('titles.mjs')) {
  const { browser, context } = await launch({ width: 2560, height: 1440 });
  const page = await context.newPage();
  const faces = face('TKB', '.captures/film/fonts/Teko.ttf') + face('HN', 'assets/fonts/NotoSansDevanagari.ttf');
  await page.setContent(`<style>${faces}
    *{margin:0;box-sizing:border-box}body{width:2560px;height:1440px;overflow:hidden;background:transparent;color:#fff;font-family:TKB}
    #c{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;white-space:nowrap}
    .quiet{font:500 70px HN;letter-spacing:.02em;text-shadow:0 2px 26px #000a,0 0 4px #0008}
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
      if (k.kind === 'big') { d.style.opacity = Math.min(cl(u / .5), cl(left / .3)); d.style.transform = `scale(${1.0 + u * .035})`; d.style.letterSpacing = '.01em'; }
      if (k.kind === 'word' || k.kind === 'slam') { d.style.opacity = Math.min(cl(u / .05), cl(left / .06)); d.style.transform = `translateY(${k.kind === 'word' ? 330 : 0}px) scale(${1 + .4 * (1 - out5(u / .22)) + u * .02})`; if (u < .2) d.style.filter = `blur(${(1 - out5(u / .2)) * 10}px)`; }
      if (k.kind === 'place') { const e = out5(u / .3); d.style.opacity = Math.min(cl(u / .1), cl(left / .1)); d.style.clipPath = `inset(-20% ${(1 - e) * 100}% -20% -5%)`; d.style.transform = `translateX(${(1 - e) * -40 + u * 10}px)`; }
      return true;
    };
  }, CARDS);
  const frames = only ? only.map((t) => Math.round(t * 30)) : Array.from({ length: Math.round((80.4 + X) * 30) }, (_, i) => i).filter((f) => CARDS.some((k) => f / 30 >= k.a && f / 30 < k.b));
  for (const f of frames) { await page.evaluate((T) => window.at(T), f / 30); await page.screenshot({ path: path.join(out, String(f).padStart(5, '0') + '.png'), omitBackground: true, scale: 'device' }); }
  console.log(frames.length + ' title frames'); await browser.close();
}
