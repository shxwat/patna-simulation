// Is it still the same city? Writes a fingerprint of everything the start builds, or compares two of them.
//   node tools/benchmarks/world-digest.mjs <build> <file.json> [--at=attached] [--query=...] [--late=<pattern>]
// --late: files whose name fits come four seconds late, to see that nothing is made without them.
//   node tools/benchmarks/world-digest.mjs --compare <a.json> <b.json> [<a again.json>]
// A second print of the first build shows what differs from start to start by itself (textures still on their way).
// Taken at one point of the start (a boot mark in src/main.js), before anything depends on the clock: every object of the scene
// with its geometry, instances, material and textures, the collision and lane data, and the ground heights at 40000 places.
import { readFileSync, writeFileSync } from 'node:fs';
import { serve, visit, QUERY } from './startup-host.mjs';

const args = process.argv.slice(2), option = (name, or) => args.find((a) => a.startsWith('--' + name + '='))?.slice(name.length + 3) ?? or;
if (args[0] === '--compare') {
  const [a, b, again = a] = args.slice(1).map((file) => JSON.parse(readFileSync(file, 'utf8')));
  let wrong = 0, same = 0, restless = 0;
  for (const part of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const x = a[part] || {}, y = b[part] || {};
    for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
      if (JSON.stringify(x[key]) === JSON.stringify(y[key])) { same++; continue; }
      if (JSON.stringify(x[key]) !== JSON.stringify(again[part]?.[key])) { restless++; continue; }
      if (wrong++ < 40) console.log('DIFFERENT', part, key, '\n   ', JSON.stringify(x[key])?.slice(0, 300), '\n   ', JSON.stringify(y[key])?.slice(0, 300));
    }
  }
  console.log(wrong ? `${wrong} differences, ${same} equal` : `PASS the same city: ${same} fingerprints equal, ${restless} differ between two starts of the first build too`);
  process.exit(wrong ? 1 : 0);
}

const at = option('at', 'attached');
function install() {
  let s = 20261229;   // the few textures and trims that roll dice get the same dice
  const roll = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  window.__uuidDice = Math.random; Math.random = roll;
  const numbers = new Float64Array(1), words = new Uint32Array(numbers.buffer);
  const mix = (h, v) => Math.imul(h ^ v, 16777619) ^ (h >>> 13);
  const text = (h, t) => { if (t.startsWith('http')) t = t.replace(location.origin, ''); for (let i = 0; i < t.length; i++) h = mix(h, t.charCodeAt(i)); return h; };
  const number = (h, n) => { numbers[0] = n; return mix(mix(h, words[0]), words[1]); };
  const bytes = (h, a) => {
    const whole = a.byteOffset % 4 === 0 ? new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2) : null;
    if (whole) for (let i = 0; i < whole.length; i++) h = mix(h, whole[i]);
    const rest = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    for (let i = whole ? whole.length * 4 : 0; i < rest.length; i++) h = mix(h, rest[i]);
    return mix(h, a.length);
  };
  const SKIP = /^(uuid|id|version|manager|parent|children|_listeners|scene|camera|renderer|manager|canvas|ctx|programs?|at|time|ms|now|last|clock|t0|phases|maxMs|serial|retryAt|lastArrival|startedAt|uploadBytes)$|(Ms|At)$/;
  const hexed = (h) => (h >>> 0).toString(16);
  const pictures = new Map();
  const picture = (texture) => {
    if (pictures.has(texture)) return pictures.get(texture);
    const image = texture.image; let h = text(1, [texture.wrapS, texture.wrapT, texture.magFilter, texture.minFilter, texture.anisotropy, texture.colorSpace, texture.flipY, texture.format, texture.type, texture.repeat?.x, texture.repeat?.y, texture.offset?.x, texture.offset?.y].join());
    pictures.set(texture, 0);
    if (image?.data) h = bytes(h, image.data);
    else if (image instanceof HTMLCanvasElement) {
      h = text(h, image.width + 'x' + image.height);
      { const g = image.getContext('2d'); if (g) h = bytes(h, new Uint8Array(g.getImageData(0, 0, image.width, image.height).data.buffer)); }
    }
    pictures.set(texture, h); return h;
  };
  const materials = new Map();
  const material = (m) => {
    if (materials.has(m)) return materials.get(m);
    materials.set(m, 0);
    let h = text(7, m.type + m.name + (m.customProgramCacheKey?.() ?? ''));
    for (const key of Object.keys(m).sort()) {
      const v = m[key];
      if (/^(uuid|id|version|name|_listeners|userData)$/.test(key)) continue;
      if (v?.isTexture) h = mix(text(h, key), picture(v)); else if (v?.isColor) h = number(number(number(text(h, key), v.r), v.g), v.b);
      else if (typeof v === 'number') h = number(text(h, key), v); else if (typeof v === 'boolean' || typeof v === 'string') h = text(h, key + v);
      else if (v?.isVector2) h = number(number(text(h, key), v.x), v.y);
    }
    materials.set(m, h); return h;
  };
  const shapes = new Map();
  const shape = (g) => {
    if (shapes.has(g)) return shapes.get(g);
    let h = text(3, g.type);
    for (const key of Object.keys(g.attributes).sort()) { const a = g.attributes[key], data = a.array ?? a.data?.array; h = text(h, key + a.itemSize + a.normalized + a.count); if (data) h = bytes(h, data); }
    if (g.index) h = bytes(text(h, 'index'), g.index.array);
    h = text(h, JSON.stringify(g.groups) + g.drawRange.start + ':' + g.drawRange.count);
    if (g.boundingSphere) { const { center: c, radius } = g.boundingSphere; h = number(number(number(number(h, c.x), c.y), c.z), radius); }
    shapes.set(g, h); return h;
  };
  // plain data, however deep: numbers bit for bit
  const deep = (root, borders, limit = 2e7) => {
    const seen = new Map(borders.map((b, i) => [b, -1 - i])); seen.delete(root); let left = limit;
    const walk = (h, v, depth) => {
      if (left-- < 0) return h;
      if (typeof v === 'number') return number(h, v);
      if (v === null || typeof v === 'boolean' || v === undefined) return text(h, String(v));
      if (typeof v === 'string') return text(h, v);
      if (typeof v !== 'object') return h;
      if (seen.has(v)) return mix(h, seen.get(v));
      seen.set(v, seen.size);
      if (ArrayBuffer.isView(v)) return bytes(h, v);
      if (v.isTexture) return mix(h, picture(v)); if (v.isMaterial) return mix(h, material(v)); if (v.isBufferGeometry) return mix(h, shape(v));
      if (v.isObject3D) return text(h, v.type + v.name); if (v instanceof Node || v instanceof Promise || v instanceof AbortController || v instanceof Worker) return h;
      if (depth > 14) return h;
      if (Array.isArray(v)) { h = mix(h, v.length); for (let i = 0; i < v.length; i++) h = walk(h, v[i], depth + 1); return h; }
      if (v instanceof Map) { h = mix(h, v.size); for (const [k, x] of v) { h = walk(h, k, depth + 1); h = walk(h, x, depth + 1); } return h; }
      if (v instanceof Set) { h = mix(h, v.size); for (const x of v) h = walk(h, x, depth + 1); return h; }
      for (const key of Object.keys(v)) if (!SKIP.test(key)) { let x; try { x = v[key]; } catch { continue; } h = walk(text(h, key), x, depth + 1); }
      return h;
    };
    return hexed(walk(11, root, 0)) + (left < 0 ? ' cut' : '');
  };
  window.__digest = ({ scene, world, traffic, own }) => {
    const objects = {}, data = {}, places = {}, names = new Map();
    let count = 0;
    scene.traverse((o) => {
      count++;
      let h = text(5, o.type + o.name + [o.visible, o.castShadow, o.receiveShadow, o.renderOrder, o.frustumCulled, o.layers.mask, o.matrixAutoUpdate, o.count, o.children.length].join());
      for (const e of o.matrix.elements) h = number(h, e);
      for (const p of [o.position, o.scale]) h = number(number(number(h, p.x), p.y), p.z);
      if (o.geometry) h = mix(h, shape(o.geometry));
      if (o.material) for (const m of [o.material].flat()) h = mix(h, material(m));
      for (const extra of [o.instanceMatrix, o.instanceColor]) if (extra) h = bytes(h, extra.array);
      let path = o.name || o.type; for (let p = o.parent; p && p !== scene; p = p.parent) path = (p.name || p.type) + '/' + path;
      const n = names.get(path) || 0; names.set(path, n + 1);
      objects[path + '#' + n] = hexed(h);
    });
    data.count = count;
    for (const [name, root] of [['world', world], ['traffic', traffic], ['own', own]]) for (const key of Object.keys(root || {}))
      if (!SKIP.test(key) && typeof root[key] !== 'function') {
        const value = root[key], borders = [world, traffic, own?.crowd, own?.life, own?.layout, world.streetTiles, world.chunks, world.osm, world.houses, world.river].filter(Boolean);
        // the big ones a level deeper, to see where a difference is
        if (value && typeof value === 'object' && !borders.slice(0, 1).includes(value) && /^(osm|streetTiles|crowd|life|layout|location|houses|river)$/.test(key)) {
          for (const inner of Object.keys(value)) if (!SKIP.test(inner) && typeof value[inner] !== 'function') data[name + '.' + key + '.' + inner] = value[inner] === world || value[inner] === traffic ? 'the city' : deep(value[inner], borders);
        } else data[name + '.' + key] = deep(value, borders);
      }
    const xs = world.cws ? world.cws.flatMap((c) => [...c.x]) : [0], zs = world.cws ? world.cws.flatMap((c) => [...c.z]) : [0];
    const ask = ['heightAt', 'walkAt', 'terrainAt', 'driveSurfaceAt', 'overheadAt', 'streetCls', 'landClassAt', 'dividerAt', 'zoneAt'].filter((f) => typeof world[f] === 'function');
    const points = [];
    let q = 77; const dice = () => (q = Math.imul(q ^ (q >>> 15), 2246822519) + 1 >>> 0) / 4294967296;
    for (let i = 0; i < 20000; i++) { const k = Math.floor(dice() * xs.length); points.push([xs[k] + (dice() - .5) * 120, zs[k] + (dice() - .5) * 120]); }
    const box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    for (let i = 0; i < 20000; i++) points.push([box[0] - 1500 + dice() * (box[1] - box[0] + 3000), box[2] - 1500 + dice() * (box[3] - box[2] + 3000)]);
    for (const f of ask) for (const y of [undefined, 6, 14]) {
      let h = 1; const parts = [];
      points.forEach(([x, z], i) => { let v; try { v = world[f](x, z, y); } catch (e) { v = String(e); } h = typeof v === 'number' ? number(h, v) : text(h, JSON.stringify(v) ?? ''); if (i % 4000 === 3999) { parts.push(hexed(h)); h = 1; } });
      places[f + '@' + y] = parts.join(' ');
    }
    return { objects, data, places };
  };
}

const late = option('late') && new RegExp(option('late'));
const server = await serve(args[0], { late: (path) => late?.test(path) ? 4000 : 0, transform(path, source) {
  if (/three\.module\.min\.js$/.test(path)) return source.replace(/function (\w+)\(\)\{const t=4294967295\*Math\.random\(\)\|0,e=4294967295\*Math\.random\(\)\|0,n=4294967295\*Math\.random\(\)\|0,i=4294967295\*Math\.random\(\)/, (all) => all.replaceAll('Math.random', '(globalThis.__uuidDice||Math.random)'));
  if (!/\/main\.js$/.test(path)) return source;
  const mark = `bootMark('${at}');`;
  if (!source.includes(mark)) throw Error('no ' + mark);
  return source.replace(mark, `${mark} window.__print = __digest({ scene, world, traffic, own: typeof realLife === 'undefined' ? null : realLife });`);
} });
const context = await visit();
try {
  await context.addInitScript(install);
  const page = await context.newPage();
  page.on('pageerror', (e) => console.log('pageerror', String(e).slice(0, 300)));
  await page.goto(server.origin + '?' + option('query', QUERY), { waitUntil: 'commit' });
  await page.waitForFunction(() => window.__print, null, { timeout: 240000, polling: 200 });
  const print = await page.evaluate(() => window.__print);
  writeFileSync(args[1], JSON.stringify(print));
  console.log(args[1], Object.keys(print.objects).length, 'objects', Object.keys(print.data).length, 'tables', Object.keys(print.places).length, 'samplings');
} finally { await context.close(); server.close(); }
