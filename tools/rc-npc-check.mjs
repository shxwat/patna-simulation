// People and drivers in the street: how they take danger, a crash, threats and an ordinary minute.
//   node tools/rc-npc-check.mjs [scenario,...] [--seed=77] [--base=dir] [--report]
// Every scenario plays on one loaded page at Boring Road with the real fixed step.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const flags = Object.fromEntries(process.argv.slice(2).filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const names = process.argv.slice(2).filter((a) => !a.startsWith('--')).flatMap((a) => a.split(','));
const seed = Number(flags.seed || 77);

// Runs in the page. Each scenario returns { fail: [...], ...numbers }.
async function play({ names, x, z }) {
  const g = window.__game, { traffic, crowd, living, world, police, walker } = g;
  const { circleOBB, vehicleBox } = await import('/src/core/collision.js');
  const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), people = () => crowd.people;
  const deed = (p) => p.deed || null, count = (list, f) => list.reduce((n, p) => n + (f(p) ? 1 : 0), 0);
  // Nobody may jump: the longest step anyone near takes in one tick, away from a blow or a dive.
  const last = new Map();
  let jumps = [];
  let look = 0;
  const watch = () => {
    look++;
    for (const p of people()) {
      const seen = last.get(p), at = seen?.look === look - 1 ? seen : null;   // away from the crowd meanwhile (lifting a bike, a ride) is no jump
      if (at && p.av && !p.kx && !p.kz && p.mode !== 'dodge' && p.mode !== 'getup' && p.mode !== 'down' && Math.hypot(p.x - at.x, p.z - at.z) > .5)
        {
        const c = g.car, a = c.yaw, dx = at.x - c.x, dz = at.z - c.z;
        const side = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)) - c.dims.W / 2, along = Math.abs(dx * Math.sin(a) + dz * Math.cos(a)) - c.dims.L / 2;
        jumps.push(`${p.zone} ${p.mode}/${p.deed} ${Math.hypot(p.x - at.x, p.z - at.z).toFixed(1)} m, the car ${side.toFixed(2)} beside ${along.toFixed(2)} along at ${(c.speed || 0).toFixed(1)}, was ${at.mode}/${at.deed}`);
      }
      if (seen) Object.assign(seen, { x: p.x, z: p.z, mode: p.mode, deed: p.deed, look }); else last.set(p, { x: p.x, z: p.z, mode: p.mode, deed: p.deed, look });
    }
  };
  let ticks = 0;
  const run = (seconds, each, keys = []) => {
    for (let i = 0, n = Math.round(seconds * 60); i < n; i++) {
      const draw = ++ticks % 30 === 0;
      window.__step(1 / 60, keys, draw, draw);
      watch();
      if (each?.(i / 60) === false) return i / 60;
    }
    return seconds;
  };
  const stand = (mode, at) => {
    const v = mode === 'car' ? g.car : walker;
    if (g.mode !== mode) window.__npcMode(mode);
    Object.assign(v, { vx: 0, vz: 0, speed: 0, y: world.heightAt(at.x, at.z), ...at });
    v.av?.root.position.set(v.x, v.y, v.z);
    last.clear();
  };
  const settle = async () => { for (let i = 0; i < 150; i++) { window.__step(1 / 60, [], i % 5 === 0, i % 5 === 0); if (i % 5 === 0) await new Promise(requestAnimationFrame); } last.clear(); };
  const free = (px, pz, y, r = .35) => !world.bounds(px, pz, r, true, px, y) && !world.near(pz).some((o) => circleOBB(px, pz, r, o, {}, y)) &&
    !traffic.near(px, pz, 8, []).some((v) => circleOBB(px, pz, r + .2, vehicleBox(v, {}), {}));
  const calm = () => people().filter((p) => p.mode === 'stand' && !p.deed && !p.service && !p.exDriver && p.role !== 'police' && p.zone !== 'keeper' && p.zone !== 'follow' && !(p.wary > living.t) && !(p.sated > living.t))
    .sort((a, b) => D(a, walker) - D(b, walker));
  const face = (p, d) => {
    for (let k = 0; k < 12; k++) {
      const a = p.yaw + k * .52, px = p.x + Math.sin(a) * d, pz = p.z + Math.cos(a) * d;
      if (Math.abs(world.heightAt(px, pz, p.y) - p.y) < .3 && free(px, pz, p.y)) { stand('foot', { x: px, z: pz, y: p.y, yaw: Math.atan2(p.x - px, p.z - pz) }); return true; }
    }
    return false;
  };
  const drivers = (at, far = 95) => traffic.vehicles.filter((v) => v.active && !v.parked && !v.wreck && !v.jacked && !v.condition && !['bike', 'bus', 'truck'].includes(v.type) && v.seats.some((s) => s.driver) && D(v, at) < far)
    .sort((a, b) => D(a, at) - D(b, at));
  const quiet = () => { police.clear(); for (const p of people()) { p.wary = p.sated = 0; } };

  const all = {
    // An ordinary half minute: what people are busy with, and who they are with.
    life() {
      const fail = [], states = new Set(), acts = new Set(), gestures = new Set();
      run(32, (s) => {
        if (Math.round(s * 60) % 30) return;
        for (const p of people()) {
          if (p.mind) states.add(p.mind.state);
          if (p.mode === 'stand' && D(p, walker) < 70) { acts.add(p.act); if (p.gesture?.kind) gestures.add(p.gesture.kind); }
        }
      });
      const pairs = people().filter((p) => p.companion), together = count(pairs, (p) => D(p, p.lead) < 2.4);
      const busy = ['shop', 'phone', 'watch', 'rest', 'call for help', 'order', 'bargain'].filter((k) => states.has(k));
      if (!busy.length) fail.push('nobody shops, phones, rests or watches');
      if (pairs.length < 4) fail.push(`only ${pairs.length} people out with somebody`);
      if (together < pairs.length * .8) fail.push(`only ${together} of ${pairs.length} pairs are together`);
      if (acts.size < 5) fail.push('idle people do only ' + [...acts]);
      return { fail, busy, pairs: pairs.length, together, acts: [...acts], gestures: [...gestures], honks: living.roadside?.stats.honks };
    },
    // Fists up at somebody bold, then at somebody timid.
    threat() {
      const fail = [], out = {};
      for (const bold of [true, false]) {
        const p = calm().find((q) => (crowd.street ? crowd.street.nerve(q) > .6 : crowd.hashOf(q, 41) > .5) === bold && D(q, walker) < 150 && face(q, 1.7));
        if (!p) { fail.push('nobody to threaten'); continue; }
        p.timer = 20; p.look = Math.atan2(walker.x - p.x, walker.z - p.z);
        const seen = new Set();
        run(4, () => { walker.alert = 1; seen.add(deed(p) || p.mode); });
        walker.alert = 0;
        out[bold ? 'bold' : 'timid'] = [...seen];
        if (bold ? !(seen.has('scold') || seen.has('fight')) : !(seen.has('easy') || seen.has('flee'))) fail.push(`${bold ? 'bold' : 'timid'} person only ${[...seen]}`);
        run(1.5);
      }
      return { fail, ...out };
    },
    // A punch: no star until somebody has had time to ring, and the one on the ground gets help.
    assault() {
      quiet();
      const fail = [], p = calm().find((q) => count(people(), (o) => o !== q && o.mode !== 'down' && D(o, q) < 20) > 2 && face(q, .9));
      if (!p) return { fail: ['nobody to hit'] };
      crowd.hit(p, walker.x, walker.z, 1, true); (police.complaint ? police.complaint('fight', walker) : police.report('fight'));
      const level = police.level, seen = police.officerSees?.(walker);
      if (!seen && level) fail.push('a star with no officer in sight and no call');
      const called = run(14, () => (police.level ? false : undefined));
      if (!police.level) fail.push('nobody rang the police');
      p.hp = 1; crowd.hit(p, walker.x, walker.z, 3, true);
      let tended = false, look = 0;
      run(20, () => { tended ||= !!p.tended; look = Math.max(look, count(people(), (o) => deed(o) === 'look' && D(o, p) < 12)); });
      if (!tended) fail.push('nobody helped the injured person');
      return { fail, called, tended, look };
    },
    // Rolling along the footpath at somebody, slowly.
    footpath() {
      quiet();
      const fail = [];
      for (const p of calm()) {
        const n = p.sidewalk;
        if (!n?.next || p.mate) continue;
        const yaw = Math.atan2(n.next.x - n.x, n.next.z - n.z);
        let clear = true;
        for (let k = 2; k < 11 && clear; k++) clear = free(p.x - Math.sin(yaw) * k, p.z - Math.cos(yaw) * k, p.y, 1);
        // Not on top of anybody else either: the car would push them out of itself.
        if (!clear || people().some((q) => q !== p && !q.away && Math.abs(q.y - p.y) < 1.5 && D(q, { x: p.x - Math.sin(yaw) * 5.5, z: p.z - Math.cos(yaw) * 5.5 }) < 5)) continue;
        stand('car', { x: p.x - Math.sin(yaw) * 7, z: p.z - Math.cos(yaw) * 7, yaw });
        p.timer = 20;
        const car = g.car, seen = new Set(), hp = p.hp;
        run(4.5, () => { car.vx = Math.sin(yaw) * 1.6; car.vz = Math.cos(yaw) * 1.6; car.speed = 1.6; seen.add(deed(p) || p.mode); });
        run(3, () => { seen.add(deed(p) || p.mode); }, ['Space']);
        if (!seen.has('aside')) fail.push('did not step out of the way: ' + [...seen]);
        if (!seen.has('scold')) fail.push('had nothing to say to the driver');
        if (p.hp < hp) fail.push('was run over at walking pace');
        return { fail, seen: [...seen] };
      }
      return { fail: ['no footpath to drive on'] };
    },
    // Running into the back of cars until a driver of the kind that gets out has been met.
    crash() {
      quiet();
      const fail = [], tried = [];
      const kind = () => drivers(g.car).filter((q) => { const a = living.driver(q).traits; return a.fear < .75 && a.compliance > .3 && q.speed < 8; }).slice(0, 4);
      run(60, () => !kind().length);   // the road can be empty just then: wait for traffic
      for (const v of kind()) {
        const s = Math.sin(v.yaw), c = Math.cos(v.yaw), back = (v.dims.L + g.car.dims.L) / 2 + 2.5, sp = v.speed + 6.5, seats = v.seats.length;
        stand('car', { x: v.x - s * back, z: v.z - c * back, y: v.y, yaw: v.yaw, vx: s * sp, vz: c * sp, speed: sp });
        const seen = new Set();
        let out = false;
        run(48, (t) => {
          const job = living.roadside?.jobs.get(v);
          if (job) seen.add(job.phase);
          if (v.vacant) out = true;
          if (t > 7 && !out && !job || out && !v.vacant) return false;
        }, ['Space']);
        tried.push([...seen].join('>') || 'stayed in');
        if (!out) continue;
        if (!v.active) fail.push('the car left without its driver');
        else if (v.vacant && !(v.mech?.drivable === false || v.condition?.health === 0)) fail.push('the driver never got back in');
        else if (!v.vacant && v.seats.length !== seats) fail.push('a seat is still empty');
        return { fail, tried };
      }
      return { fail: ['no driver got out'], tried };
    },
    // A car on fire among people, and then the tank.
    fire() {
      quiet();
      const fail = [], me = g.mode === 'car' ? g.car : walker, v = drivers(me, 130).filter((q) => q.seats.length > 1 && q.speed < 6).sort((a, b) => count(people(), (p) => D(p, b) < 22) - count(people(), (p) => D(p, a) < 22))[0];
      if (!v) return { fail: ['no car'] };
      const seats = v.seats.length, spot = { x: v.x, z: v.z };
      stand('foot', { x: v.x + 26, z: v.z + 4, yaw: 0 });
      v.condition = { health: 0, burnUntil: living.t + 9 }; traffic.smoking.add(v);
      run(7.5);
      const left = v.seats.length, fled = people().filter((p) => p.exDriver && D(p, v) < 60), close = count(fled, (p) => D(p, v) < 3);
      if (left) fail.push(`${left} of ${seats} still sit in the burning car`);
      if (close) fail.push(`${close} people from the car stand right beside it: ` + fled.filter((p) => D(p, v) < 3).map((p) => `${p.mode}/${deed(p)} ${D(p, v).toFixed(1)} m, ${(p.spd || 0).toFixed(1)} m/s, car ${v.speed.toFixed(1)} m/s`));
      const before = new Map(people().map((p) => [p, p.mode + deed(p)])), at = new Map(), kinds = {};
      run(8, (s) => {
        for (const p of people()) {
          const k = deed(p) || p.mode;
          if (s < 1.4 || at.has(p) || D(p, spot) > 34 || !['flee', 'cower', 'shock', 'down'].includes(k) || before.get(p) === p.mode + deed(p)) continue;
          at.set(p, Math.round(s * 60)); kinds[k] = (kinds[k] || 0) + 1;
        }
      });
      const moments = new Set(at.values()).size;
      if (at.size < 4) fail.push(`only ${at.size} people took notice of the blast`);
      if (moments < Math.min(5, at.size * .5)) fail.push(`${at.size} people reacted on only ${moments} ticks`);
      if (Object.keys(kinds).length < 2) fail.push('everybody reacted the same way');
      let ring = 0;
      const acts = new Set();
      run(24, () => { const w = people().filter((p) => deed(p) === 'look' && D(p, spot) < 24); ring = Math.max(ring, w.length); for (const p of w) acts.add(p.act); });
      if (ring < 4) fail.push(`only ${ring} came to look`);
      if (acts.size < 3) fail.push('onlookers all do ' + [...acts]);
      run(38);
      const still = count(people(), (p) => deed(p) === 'look' && D(p, spot) < 24);
      if (still > ring / 2) fail.push(`${still} of ${ring} still stand there after a minute`);
      return { fail, seats, reacted: at.size, moments, kinds, ring, acts: [...acts], still };
    },
    // A patrol close by, the player runs: the officer comes after them on foot and gets whoever stops, but not
    // somebody twenty metres above.
    chase() {
      const fail = [], { arrest } = police;
      quiet();
      stand('foot', { x, z, yaw: 0 });
      run(1);
      police.report('vehicle', 3);
      let put = 0;
      const out = run(60, () => {
        const u = police.active.filter((v) => v.active).sort((a, b) => D(a, walker) - D(b, walker))[0];
        if (u && D(u, walker) > 40 && put < 5) {
          for (const [ahead, side] of [[20, 4], [20, -4], [20, 3], [20, -3], [26, 4], [26, -4], [26, 0]]) {
            const px = u.x + Math.sin(u.yaw) * ahead + Math.cos(u.yaw) * side, pz = u.z + Math.cos(u.yaw) * ahead - Math.sin(u.yaw) * side;
            if (free(px, pz, u.y)) { put++; stand('foot', { x: px, z: pz, y: u.y, yaw: u.yaw }); break; }
          }
        }
        return !arrest.source || walker.tumble > 0;   // on his back he cannot run
      });
      if (!arrest.source) return { fail: ['no officer got out in a minute'], put };
      const o = arrest.officer.root.position, from = { x: o.x, z: o.z };
      g.camS.yaw = Math.atan2(walker.x - o.x, walker.z - o.z);
      let chased = 0, was = null, leap = 0;
      run(9, (t) => {
        if (police.status === 'Foot chase') chased++;
        if (was && arrest.source && t > 1.5) leap = Math.max(leap, Math.hypot(o.x - was.x, o.z - was.z));
        was = { x: o.x, z: o.z };
        if (walker.speed < 1 && Math.round(t * 60) % 30 === 29) g.camS.yaw += .9;
        return !police.detained;
      }, ['KeyW']);
      const ran = Math.hypot(o.x - from.x, o.z - from.z), gap = arrest.source ? D(o, walker) : null;
      if (chased < 120) fail.push(`chased on foot for only ${(chased / 60).toFixed(1)} s`);
      if (leap > .35) fail.push(`the officer leaps ${leap.toFixed(2)} m in a tick`);
      if (!police.detained && arrest.source) {
        const up = { x: o.x + 1, y: o.y + 20, z: o.z };
        let end = false;
        for (let i = 0; i < 60 * 20 && !end; i++) end = arrest.pursue(1 / 60, up);
        if (end !== 'lost') fail.push('an officer below ends the chase of somebody 20 m up with ' + end);
        arrest.stuck = 0;
      }
      const held = police.detained ? 0 : run(20, () => !police.detained);
      if (!police.detained) fail.push('nobody was arrested after stopping');
      const kept = { fail, out: +out.toFixed(1), chased: +(chased / 60).toFixed(1), ran: +ran.toFixed(1), gap: gap && +gap.toFixed(1), leap: +leap.toFixed(2), held: +held.toFixed(1) };
      const freed = run(40, () => police.detained);
      if (police.detained) fail.push('still held after ' + freed + ' s');
      return kept;
    },
  };
  await settle();
  stand('foot', { x, z, yaw: 0 });
  await settle();
  const results = {};
  for (const name of names.length ? names : Object.keys(all)) {
    jumps = [];
    if (name === 'crash' && g.mode !== 'car') { const p = traffic.vehicles.filter((v) => v.active).sort((a, b) => D(a, walker) - D(b, walker))[0]; stand('car', { x: p.x - Math.sin(p.yaw) * 14, z: p.z - Math.cos(p.yaw) * 14, yaw: p.yaw }); run(2, null, ['Space']); }
    results[name] = await all[name]();
    if (jumps.length) results[name].fail.push(`${jumps.length} jumps: ${[...new Set(jumps)].slice(0, 4).join(', ')}`);
    // Let the last one die down before the next.
    run(2);
    await new Promise(requestAnimationFrame);
  }
  return results;
}

const { browser, context } = await launch({ width: 640, height: 360 });
let failed = 0;
try {
  const { page, errors } = await openPage(context, `?capture&intro=0&mode=custom&q=balanced&loc=marine-drive&weather=clear&hour=17&simSeed=${seed}`, { sourceRoot: flags.base });
  await page.evaluate((n) => { Math.random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296); }, seed);
  await page.waitForFunction(() => window.__step && window.__game, null, { timeout: 500000 });
  const { installMonitor } = await import('./rc-gameplay-monitor.mjs');
  await page.evaluate(installMonitor);
  await page.evaluate(() => { window.__npcMode = (mode) => window.__rc.setMode(mode); });
  const results = await page.evaluate(play, { names, x: -464, z: -2537 });
  for (const [name, { fail, ...rest }] of Object.entries(results)) {
    failed += fail.length;
    console.log(fail.length ? 'FAIL' : 'PASS', name, JSON.stringify(rest), fail.length ? '\n  ' + fail.join('\n  ') : '');
  }
  const bad = errors.filter((e) => e.startsWith('pageerror'));
  if (bad.length) { failed += bad.length; console.log('FAIL page errors\n  ' + bad.slice(0, 5).join('\n  ')); }
} finally { await browser.close(); }
if (!flags.report && !('report' in flags)) assert.equal(failed, 0, `${failed} street behaviour faults`);
console.log(failed ? `${failed} faults` : 'Street behaviour checks passed');
