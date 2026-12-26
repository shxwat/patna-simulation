// deck-foliage-check.mjs [out.json] : every tree and bush of the whole map against every deck, ramp and road, with height.
// A plant is the outline of its own mesh (how low and how high it reaches at each distance from its stem), so a tree that
// stands clear under a high deck passes and one whose crown comes up through the asphalt does not. The trees of the
// streamed districts are put through the game's own onInstall, tile by tile, without loading the tile.
// `--strict` exits with 1 when anything touches a carriageway, a deck or a ramp.
import fs from 'node:fs';
import { launch, openPage } from './headless.mjs';

const args = process.argv.slice(2), strict = args.includes('--strict'), file = args.find((a) => !a.startsWith('--'));
const { browser, context } = await launch({ width: 320, height: 200 });
try {
  const { page, errors } = await openPage(context, 'index.html?capture&debug&intro=0&mode=custom&weather=clear&q=balanced&hour=10&loc=marine-drive&start=drive&car=Fortuner&traffic=0&simSeed=7');
  await page.waitForFunction(() => window.__step && window.__game, null, { timeout: 90000 });
  const result = await page.evaluate(async () => {
    const THREE = await import('three'), { BOTANY } = await import('/src/realmap/botany.js'), { TREE_KINDS } = await import('/src/realmap/tree-impostor.js');
    const { CW_IN, CW_OUT, PARAPET } = await import('/src/realmap/data.js'), { underJunctionSpan } = await import('/src/realmap/junction-spans.js');
    const metro = await import('/src/realmap/city-metro.js');
    const { scene, world: W } = __game, { linkIndex, links } = W.bridges, RINGS = 6, TURNS = 10;
    // ---- outline of a plant: [radius, lowest, highest] in rings
    const outline = (geometries, tree = false) => {
      let R = 0; const each = (f) => { for (const g of geometries) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) f(Math.hypot(p.getX(i), p.getZ(i)), p.getY(i)); } };
      each((r) => { R = Math.max(R, r); }); R *= .94;   // the outermost card corners are empty
      const lo = new Array(RINGS).fill(1e9), hi = new Array(RINGS).fill(-1e9);
      each((r, y) => { const k = Math.min(RINGS - 1, Math.floor(r / R * RINGS)); if (k && y < 1 && tree) return; lo[k] = Math.min(lo[k], y); hi[k] = Math.max(hi[k], y); });
      return { R, lo, hi };
    };
    const trees = TREE_KINDS.map((k) => { const g = BOTANY[k].build(BOTANY[k].seed); return outline([g.wood, g.leaves], true); });
    // ---- the surfaces over and under one point: { what, y, bottom, raised }
    const q = {}, t = {};
    const surfaces = (x, z) => {
      const out = [], ground = W.terrainAt(x, z);
      for (let ci = 0; ci < 2; ci++) {
        const r = W.index.query(x, z, 30, ci, q); if (!r) continue;
        const gap = r.c.gap[r.i], lo = gap > 14 ? CW_IN - .5 : -gap; if (r.u < lo || r.u > PARAPET + .15) continue;
        if (r.i === 0 && r.along < 0 || r.i === r.c.n - 1 && r.along > 0) continue;
        const y = r.c.elevation(r.i, r.along), lane = r.u >= CW_IN && r.u <= CW_OUT;
        out.push({ what: lane ? 'Ganga Path' : 'Ganga Path edge', lane, y, bottom: r.c.b[r.i] === 1 ? y - 2.6 : -1e9 });
      }
      const best = new Map();
      for (const seg of linkIndex.candidates(x, z) || []) if (linkIndex.sample(seg, x, z, t) && t.d <= t.hw - .1 && !(best.get(seg.l)?.d < t.d)) best.set(seg.l, { d: t.d, y: t.y });
      for (const [l, { y }] of best) out.push({ what: l.foot ? 'footbridge' : y - ground > 1.2 ? 'deck or ramp' : 'link at street level', lane: true, y, bottom: y - ground > 1.2 ? y - 1.15 : y, id: l.id });
      if (underJunctionSpan(x, z, 0)) { const y = W.deckAt(x, z, ground + 8); if (y != null && y - ground > 1.2) out.push({ what: 'station deck', lane: true, y, bottom: y - 1.2 }); }
      const rail = metro.metroOver?.(x, z); if (rail != null) out.push({ what: 'metro', lane: true, y: ground + rail, bottom: ground + rail - 2.05 });
      if (W.streetCls(x, z, -.35) >= 0) out.push({ what: 'street', lane: true, y: ground, bottom: ground });
      return out;
    };
    // ---- one plant
    const found = [], count = {}, sources = {};
    const test = (source, shape, x, y, z, sx, sy) => {
      sources[source] = (sources[source] || 0) + 1;
      const R = shape.R * sx, near = W.index.query(x, z, R + 24, -1, q), l = linkIndex.candidates(x, z);
      if (!near && !l && !underJunctionSpan(x, z, 4) && W.streetCls(x, z, R) < 0 && metro.metroOver?.(x, z, R) == null) return;
      const hit = new Map();
      for (let k = 0; k < RINGS; k++) {
        if (shape.lo[k] > shape.hi[k]) continue;
        const low = y + shape.lo[k] * sy, high = y + shape.hi[k] * sy, r = k ? (k + .5) / RINGS * R : 0;
        for (let a = 0; a < (k ? TURNS : 1); a++) {
          const px = x + Math.cos(a * 6.2832 / TURNS + k) * r, pz = z + Math.sin(a * 6.2832 / TURNS + k) * r;
          for (const s of surfaces(px, pz)) {
            let kind = null;
            if (s.what === 'street' || s.what === 'link at street level') { if (!k && high > s.y + .3 && low < s.y + 3) kind = 'stem on ' + s.what; else if (k && low < s.y + 2.6 && high > s.y + .3) kind = 'hangs low over ' + s.what; }
            else if (high > (s.lane ? s.bottom : s.y) + .1 && low < s.y + (s.lane ? 4.6 : -.3)) kind = high > s.y + .05 ? (low < s.y - .5 ? 'comes up through ' : 'over the lane of ') + s.what : 'pushes into the underside of ' + s.what;
            if (kind) hit.set(kind, (hit.get(kind) || 0) + 1);
          }
        }
      }
      for (const [kind, points] of hit) { (count[kind] ||= {})[source] = (count[kind][source] || 0) + 1; found.push([kind, source, +x.toFixed(1), +y.toFixed(1), +z.toFixed(1), +sx.toFixed(2), points]); }
    };
    const M = new THREE.Matrix4(), P = new THREE.Vector3(), S = new THREE.Vector3(), Q = new THREE.Quaternion(), shapes = new Map();
    const mesh = (o, source) => {
      const kind = o.geometry.attributes.treeKind?.array;
      if (!kind && !shapes.has(o.geometry.attributes.position)) shapes.set(o.geometry.attributes.position, outline([o.geometry]));
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, M); M.premultiply(o.matrixWorld).decompose(P, Q, S); if (S.y > .01) test(source, kind ? trees[kind[i]] : shapes.get(o.geometry.attributes.position), P.x, P.y, P.z, S.x, S.y); }
    };
    // Wait for the start tiles, then take the near meshes back, so that every tree is on its card
    const T = W.streetTiles, pause = (ms) => new Promise((r) => setTimeout(r, ms));
    W.treeFocus(1e6, 1e6); scene.updateMatrixWorld(true);
    const leafy = (o) => o.isInstancedMesh && (o.geometry.attributes.treeKind || !o.geometry.attributes.fade && /^(neemLeaf|cardLeaf)/.test(o.material.customProgramCacheKey?.() || ''));
    const fixed = []; scene.traverse((o) => { if (leafy(o) && o.name !== 'District tree impostors') fixed.push(o); else if (leafy(o)) fixed.push(o); });
    for (const o of fixed) mesh(o, o.name || 'bushes');
    // ---- the streamed districts
    const load = async (tile) => { const r = await fetch(new URL(tile.high, T.base)); return new Float32Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); };
    const list = T.tiles.filter((t) => !t.published), cards = scene.getObjectByName('tree impostors');
    let tiles = 0; const data = []; for (let i = 0; i < list.length; i += 40) data.push(...await Promise.all(list.slice(i, i + 40).map((t) => t.high ? load(t).catch(() => new Float32Array()) : new Float32Array())));
    for (let i = 0; i < list.length; i++) {
      const tile = { x: list[i].x, z: list[i].z, key: 'check', real: list[i].key }, rows = [], seen = new Set(cards.children); tile.key = list[i].key;
      for (let k = 0; k < data[i].length; k += 20) rows.push(data[i].slice(k, k + 20));
      T.onInstall(tile, [], rows); tiles++;
      for (const o of cards.children) if (!seen.has(o)) mesh(o, 'district trees');
      T.onDrop(tile, []);
      if (i % 60 === 0) await pause(0);
    }
    return { count, sources, found, tiles, links: links.length };
  });
  const total = (test) => result.found.filter((f) => test.test(f[0])).length, places = (test) => new Set(result.found.filter((f) => test.test(f[0])).map((f) => f.slice(2, 5).join())).size;
  console.log('plants looked at', Object.values(result.sources).reduce((a, b) => a + b, 0), JSON.stringify(result.sources), 'tiles', result.tiles);
  for (const [kind, by] of Object.entries(result.count).sort()) console.log(String(Object.values(by).reduce((a, b) => a + b, 0)).padStart(6), kind, JSON.stringify(by));
  const deck = /Ganga|deck|ramp|footbridge|metro/, stem = /^stem/, low = /^hangs/;
  console.log(`plants in a deck, ramp or the Ganga Path: ${places(deck)}   stems on a street: ${places(stem)}   hanging low over a street: ${places(low)}   (${total(/./)} findings)`, errors);
  if (file) fs.writeFileSync(file, JSON.stringify(result.found));
  if (strict && (places(deck) || places(stem) || errors.length)) process.exitCode = 1;
} finally { await browser.close(); }
