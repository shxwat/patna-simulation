// node tools/rc-city-check.mjs [sourceRoot]: the street dressing of the near house tiles. Boards must be there and
// carry invented names, goods must be solid without standing on a carriageway, a garage lot or a walking route, their
// colliders must go with their tile, the three heritage landmarks must clear the lanes, and far barriers stay light.
import { launch, openPage } from './headless.mjs';

const sourceRoot = process.argv[2], { browser, context } = await launch({ width: 480, height: 270 });
let failed = 0;
const say = (ok, name, detail) => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };
try {
  const { page, errors } = await openPage(context, '?capture&intro=0&mode=custom&weather=clear&q=balanced&loc=marine-drive&start=foot&hour=11&simSeed=5', sourceRoot ? { sourceRoot } : {});
  await page.waitForFunction(() => window.__game?.walker && window.__advance, null, { timeout: 200000 });
  const r = await page.evaluate(async () => {
    const g = window.__game, W = g.world, wait = (ms) => new Promise((done) => setTimeout(done, ms)), out = { spots: [] };
    const settle = async (x, z) => {
      const y = W.heightAt(x, z) + 1.7, c = g.camera, k = g.walker; k.x = x; k.z = z; k.y = y - 1.7;
      g.setSceneryFocus({ x, y, z, yaw: 0 });
      for (let n = 0, ok = 0; n < 500 && ok < 12; n++) {
        c.position.set(x, y, z); c.updateMatrixWorld();
        W.updateScenery(c, 1 / 60, { x, y, z }); W.chunks.update(c, 1 / 60); W.streetTiles?.update(W.chunks.focus, { x, z, y });
        await wait(16);
        const near = W.houses.tiles.filter((t) => Math.hypot(t.x - x, t.z - z) < 200);
        ok = n > 30 && near.length && near.every((t) => t.meshes) && W.streetTiles.coreReady(c.position, { x, z, y }) ? ok + 1 : 0;
      }
    };
    const lots = await import('/src/gameplay/spray-lots.js').then((m) => m.onSprayLot, () => () => false);
    for (const [name, x, z] of [['Boring Road', -464, -2537], ['Exhibition Road', -611, 408], ['Kankarbagh lane', -2166, 2407], ['Ashok Rajpath', 0, 2016], ['Fraser Road', -782, -90]]) {
      await settle(x, z);
      const live = W.houses.tiles.filter((t) => t.meshes), solids = live.flatMap((t) => t.solid || []);
      const signs = live.flatMap((t) => t.meshes).filter((m) => m.material.name === 'street signs');
      const bad = [];
      for (const o of solids) for (const [a, b] of [[0, 0], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const px = o.x + o.c * o.hw * a + o.s * o.hl * b, pz = o.z - o.s * o.hw * a + o.c * o.hl * b;
        if (W.streetCls(px, pz, 0) >= 0) { bad.push(['road', px | 0, pz | 0]); break; }
        if (lots(px, pz, .5)) { bad.push(['garage', px | 0, pz | 0]); break; }
      }
      out.spots.push({ name, boards: signs.reduce((n, m) => n + m.geometry.index.count / 6, 0), solids: solids.length, bad: bad.slice(0, 5), badCount: bad.length, missing: solids.filter((o) => !W.obbs.includes(o)).length });
      if (name === 'Boring Road') out.first = solids;
    }
    out.stale = out.first.filter((o) => W.obbs.includes(o) || [...W.grid.values()].some((row) => row.includes(o))).length;
    out.firstCount = out.first.length; delete out.first;
    out.heritage = ['Patna Secretariat clock tower', 'Patna Museum', 'Takht Sri Harmandir Ji Patna Sahib'].map((n) => {
      const m = g.scene.getObjectByName(n) || (() => { let f; g.scene.traverse((o) => { if (o.name === n) f = o; }); return f; })();
      if (!m) return [n, 'absent'];
      const walls = W.obbs.filter((o) => Math.hypot(o.x - m.position.x, o.z - m.position.z) < 40 && Math.abs((o.top ?? 0) - m.position.y - 13.5) < .6), over = [];
      for (const o of walls) for (let a = -1; a <= 1; a += .25) for (const b of [-1, 0, 1]) { const px = o.x + o.c * o.hw * a + o.s * o.hl * b, pz = o.z - o.s * o.hw * a + o.c * o.hl * b; if (W.streetCls(px, pz, 0) >= 0) over.push([px | 0, pz | 0]); }
      return [n, walls.length, over.length, over.slice(0, 3)];
    });
    const runs = []; g.scene.traverse((o) => { if (o.isInstancedMesh && o.name.startsWith('Jersey')) runs.push(o); });
    const far = runs.filter((o) => (o.boundingBox || o.computeBoundingBox() || o.boundingBox).distanceToPoint(g.camera.position) > 100);
    out.barriers = { runs: runs.length, far: far.length, heavy: far.filter((o) => o.geometry.index.count / 3 > 20).length };
    const art = await import('/src/realmap/sign-art.js').catch(() => null);
    out.names = art ? [['JAN SURAJ OFFICE', 'office', 'political_party'], ['Bata', 'shop', 'shoes'], ['HDFC Bank', 'amenity', 'bank'], ['PW Only IAS', 'amenity', 'prep_school']].filter(([n, k, v]) => art.boardForPoi({ n, k, v }, 1) < 0).map((a) => a[0]) : ['no sign art'];
    out.kept = art ? [['Khuda Bakhsh Oriental Public Library', 'amenity', 'library'], ['Raj Bhavan', 'office', 'government']].filter(([n, k, v]) => art.boardForPoi({ n, k, v }, 1) >= 0).map((a) => a[0]) : [];
    return out;
  });
  for (const s of r.spots) {
    say(s.boards > 40, `boards ${s.name}`, `${s.boards} sign faces`);
    say(s.solids > 5 && !s.badCount && !s.missing, `goods ${s.name}`, `${s.solids} solid, ${s.badCount} on a road or lot ${JSON.stringify(s.bad)}, ${s.missing} without a collider`);
  }
  say(r.firstCount > 0 && r.stale === 0, 'colliders leave with their tile', `${r.stale} of ${r.firstCount} left behind`);
  for (const [n, walls, over, where] of r.heritage) say(walls > 0 && !over, `landmark ${n}`, `${walls} colliders, ${over} samples on a street ${JSON.stringify(where)}`);
  say(r.barriers.far > 20 && !r.barriers.heavy, 'far barrier runs are light', JSON.stringify(r.barriers));
  say(!r.names.length && !r.kept.length, 'real brands and parties are not printed', `printed: ${r.names} | wrongly renamed: ${r.kept}`);
  say(!errors.length, 'no page errors', errors.slice(0, 3).join(' | '));
} finally { await browser.close(); }
process.exitCode = failed ? 1 : 0;
