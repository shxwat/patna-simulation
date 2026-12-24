// Seeded keyboard fuzzing of walking, driving, entry, crashes and cameras. Keys go through the
// browser's own keydown/keyup events; the page then advances whole simulation ticks and every tick
// is checked against the same invariants. A reported seed replays the same key sequence.
// --live=seconds plays the ordinary frame loop instead, menus and map included.
//   node tools/rc-gameplay-fuzz.mjs [--seed=1] [--episodes=12] [--loc=marine-drive] [--only=name] [--base=dir] [--shots=dir]
import path from 'node:path';
import { launch, openPage } from './headless.mjs';
import { installMonitor } from './rc-gameplay-monitor.mjs';

const arg = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const seed = Number(arg('seed', 1)), episodes = Number(arg('episodes', 12));
const loc = arg('loc', 'marine-drive'), only = arg('only'), shots = arg('shots');
let state = seed >>> 0;
const random = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const live = Number(arg('live', 0));
const pick = (list) => list[Math.floor(random() * list.length)];
const between = (a, b) => a + Math.floor(random() * (b - a + 1));

const { browser, context } = await launch({ width: 640, height: 360 });
await context.addInitScript((s) => {
  let a = s >>> 0;
  Math.random = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}, seed);
const opened = await openPage(
  context,
  `?${live ? 'debug&autostart' : 'capture'}&start=drive&loc=${loc}&q=low&traffic=${arg('traffic', '44')}&simSeed=${seed}&mode=custom&hour=${arg('hour', '15')}&intro=0`,
  arg('base') ? { sourceRoot: path.resolve(arg('base')) } : {},
);
const { page, errors } = opened;
let failed = 0;
try {
  await page.waitForFunction(() => window.__advance && window.__game, null, { timeout: 300000 }).catch((error) => { throw Error(error.message + ' ' + errors.join(' | ')); });
  await page.evaluate(installMonitor);
  const held = new Set();
  const down = async (code) => { held.add(code); await page.keyboard.down(code); };
  const up = async (code) => { held.delete(code); await page.keyboard.up(code); };
  const release = async () => { for (const code of [...held]) await up(code); };
  const run = (ticks) => page.evaluate((n) => __rc.run(n), ticks);
  const tap = async (code, ticks = 2) => { await down(code); await run(ticks); await up(code); };
  const note = (text) => page.evaluate((n) => __rc.note(n), text);

  const walkKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ControlLeft', 'AltLeft', 'ArrowUp', 'ArrowDown'];
  const driveKeys = ['KeyW', 'KeyW', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space', 'ArrowLeft', 'ArrowRight'];
  // Toggle a random set of held keys and tap the discrete ones. Opposites overlap often.
  const mash = async (ticks, taps, keys) => {
    while (ticks > 0) {
      const code = pick(keys);
      if (held.has(code)) await up(code); else if (held.size < 4) await down(code);
      if (random() < .5) { const t = pick(taps); await page.keyboard.press(t); }
      const n = between(1, 25);
      await run(n);
      ticks -= n;
    }
    await release();
  };
  const camera = ['KeyC', 'KeyV'];
  const plans = {
    async footwork() {
      await page.evaluate(() => __rc.place('foot'));
      await mash(900, ['Space', 'Space', 'KeyE', 'KeyC', 'KeyV', 'KeyZ'], walkKeys);
    },
    async driving() {
      await page.evaluate(() => __rc.place('road'));
      await mash(1500, [...camera, 'KeyQ', 'KeyE', 'KeyX', 'KeyH'], driveKeys);
    },
    async crashes() {
      for (let i = 0; i < 4; i++) {
        await page.evaluate(([speed, turn]) => __rc.launch(speed, turn), [between(12, 42), (random() - .5) * 2.4]);
        await down('KeyW');
        if (random() < .5) await down(pick(['KeyA', 'KeyD']));
        await run(between(60, 200));
        if (random() < .4) await tap('KeyF', 3);
        await release();
        await run(40);
      }
      await tap('KeyR');
      await run(60);
    },
    async doors() {
      // Every side of a parked car, a random facing, and keys mashed through every phase.
      for (let i = 0; i < 3; i++) {
        await page.evaluate(([a, d]) => __rc.beside(a, d), [random() * Math.PI * 2, .55 + random() * .8]);
        await run(10);
        await page.keyboard.press('KeyF');
        await mash(between(20, 260), ['KeyF', 'KeyF', 'Escape', 'Space', ...camera, 'KeyR', 'KeyE'], [...walkKeys, 'Space']);
        await run(260);
        await page.keyboard.press('KeyF');
        await mash(between(10, 200), ['KeyF', 'Escape', ...camera], driveKeys);
        await run(240);
      }
    },
    async hijack() {
      for (let i = 0; i < 3; i++) {
        await page.evaluate((n) => __rc.nearTraffic(n), random());
        await page.keyboard.press('KeyF');
        await run(between(5, 420));
        await mash(between(20, 200), ['KeyF', 'Escape', ...camera], [...walkKeys, 'Space']);
        await run(420);
        await mash(240, camera, driveKeys);
      }
    },
    async arrest() {
      await page.evaluate((n) => __rc.wanted(n), between(1, 4));
      for (let i = 0; i < 4; i++) {
        await run(between(60, 400));
        await page.keyboard.press('KeyF');
        await mash(between(30, 260), ['KeyF', 'Escape', ...camera, 'KeyR'], walkKeys);
      }
      await run(900);
    },
    async death() {
      for (let i = 0; i < 3; i++) {
        await page.evaluate(([a, d]) => __rc.beside(a, d), [random() * Math.PI * 2, .7]);
        await page.keyboard.press('KeyF');
        await run(between(1, 230));
        await page.evaluate(() => __rc.hurt());
        await mash(between(60, 260), ['KeyF', 'Escape', 'Space', ...camera], walkKeys);
        await run(320);
      }
    },
    async wedge() {
      await page.evaluate(([a, d]) => __rc.wedge(a, d), [random() < .5, random()]);
      await mash(500, [...camera, 'KeyF'], driveKeys);
      await run(300);
    },
    async rollover() {
      await page.evaluate(([k, a]) => __rc.roll(k, a), [6 + random() * 8, random() < .5 ? -1 : 1]);
      await mash(260, ['KeyF', ...camera], driveKeys);
      await run(200);
      await tap('KeyR');
      await run(120);
    },
    async fleet() {
      for (let i = 0; i < 3; i++) {
        await page.evaluate(([n, a]) => __rc.swap(n, a), [random(), random() * 6.28]);
        await page.keyboard.press('KeyF');
        await run(420);
        await mash(420, [...camera, 'KeyH'], driveKeys);
        await down('Space'); await run(240); await up('Space');
        await page.keyboard.press('KeyF');
        await run(between(60, 260));
      }
    },
    async deck() {
      for (let i = 0; i < 3; i++) {
        await page.evaluate(([n, v, t]) => __rc.deck(n, v, t), [random(), between(10, 40), (random() - .5) * 3]);
        await mash(240, ['KeyF', ...camera], driveKeys);
      }
      await down('Space'); await run(150); await up('Space');
      await page.keyboard.press('KeyF');
      await run(300);
      await mash(300, ['Space'], walkKeys);
    },
    async walls() {
      await page.evaluate((n) => __rc.wall(n), random());
      await mash(700, ['Space', 'KeyF', 'KeyC'], walkKeys);
    },
  };
  if (live) {
    await page.waitForFunction(() => !document.getElementById('loading'), null, { timeout: 300000 });
    await page.evaluate(() => { __rc.note('live'); __rc.watch(); });
    const taps = ['KeyF', 'KeyF', 'KeyF', 'KeyC', 'KeyV', 'KeyR', 'KeyQ', 'KeyX', 'KeyE', 'KeyH', 'Space', 'Escape', 'KeyM', 'KeyM', 'KeyZ'];
    const end = Date.now() + live * 1000;
    while (Date.now() < end) {
      const code = pick([...driveKeys, 'ShiftLeft', 'ControlLeft', 'AltLeft']);
      if (held.has(code)) await up(code); else if (held.size < 4) await down(code);
      if (random() < .4) await page.keyboard.press(pick(taps));
      await page.waitForTimeout(between(20, 700));
    }
    await release();
    // Leave any screen the keys opened, then expect a settled, movable player.
    for (let i = 0; i < 3; i++) {
      const open = await page.evaluate(() => { const a = __rc.report().ticks; return new Promise((r) => { setTimeout(() => r(__rc.report().ticks === a), 700); }); });
      if (!open) break;
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
    }
    await page.waitForFunction(() => !__game.jack && !__game.police.detained, null, { timeout: 40000 })
      .catch(() => page.evaluate(() => __rc.fail('softlock', 'live: ' + (__game.jack?.phase || 'detained') + ' or paused')));
  }
  const names = only ? only.split(',') : Object.keys(plans);
  const counts = {};
  for (let e = 0; e < (live ? 0 : episodes); e++) {
    const name = names[e % names.length];
    counts[name] = (counts[name] || 0) + 1;
    await note(`${name}#${e}`);
    await release();
    await plans[name]();
    await release();
    // Whatever happened, the player ends on foot or driving, and can move.
    const end = await page.evaluate(() => __rc.quiet());
    if (end) await page.evaluate((m) => __rc.fail('softlock', m), end);
    const from = await page.evaluate(() => __rc.actor());
    if (from.free) {
      let moved = 0;
      const keys = from.mode === 'car' ? ['KeyW', 'KeyS'] : ['KeyW', 'KeyD', 'KeyS', 'KeyA'];
      for (const code of keys) {
        await down(code); await run(from.mode === 'car' ? 170 : 70); await up(code);
        moved = Math.max(moved, await page.evaluate((p) => __rc.distance(p), from));
        if (moved > .6) break;
      }
      if (moved < .3 && from.mode === 'car') {   // wedged is allowed when Reset frees the car
        await tap('KeyR'); await run(20); await down('KeyW'); await run(200); await up('KeyW');
        moved = await page.evaluate((p) => __rc.distance(p), from);
      }
      if (moved < .3) await page.evaluate(([m, f]) => __rc.fail('pinned', `${f.mode} moved ${m.toFixed(2)} m`), [moved, from]);
    }
    if (arg('verbose')) console.log(name, Math.round(performance.now() / 1000) + ' s', await page.evaluate(() => { const r = __rc.report(); return r.ticks + ' ticks ' + JSON.stringify(r.seen); }));
    if (shots) await page.screenshot({ path: path.join(shots, `${seed}-${e}-${name}.png`) });
  }
  const report = await page.evaluate(() => __rc.report());
  console.log(JSON.stringify({ seed, loc, counts, ticks: report.ticks, modes: report.modes, seen: report.seen }));
  for (const f of report.failures) console.log('FAIL', JSON.stringify(f));
  failed = report.failures.length;
} finally {
  await browser.close();
}
for (const error of errors) console.log('ERROR', error);
if (failed || errors.length) process.exitCode = 1;
else console.log('gameplay fuzz passed');
