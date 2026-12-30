import { BufferAttribute } from 'three';
import { mergeVertices } from '../../lib/addons/BufferGeometryUtils.js';

// The traffic builder owns these freshly merged triangle lists. Match Three's
// 1e-5 quantization and first occurrence order, without string keys or a clone
// of every attribute. Never apply this to shared, indexed or animated geometry.
// pieces: what the list was merged from, in order: { count, ids }, with ids the index each piece had before it was
// unrolled, if any. A vertex met before by its number needs no second look at its values.
export function weldVehicle(g, pieces = null) {
  if (!g || g.index) return g;
  const attributes = Object.values(g.attributes);
  const n = g.attributes.position.count;
  if (Object.keys(g.morphAttributes).length || attributes.some(a =>
    a.isInterleavedBufferAttribute || a.normalized || a.isFloat16BufferAttribute || a.count !== n)) {
    const merged = mergeVertices(g, 1e-5);
    if (merged.attributes.position.count >= n * .9) return g;
    g.dispose();
    return merged;
  }
  const width = attributes.reduce((sum, a) => sum + a.itemSize, 0);
  const table = new Uint32Array(2 ** Math.ceil(Math.log2(n * 2 || 1)));
  const mask = table.length - 1;
  const keys = new Int32Array(n * width);
  const first = new Uint32Array(n);
  const index = new Uint32Array(n);
  let unique = 0, piece = -1, till = 0, from = 0, ids = null, met = null;
  for (let i = 0; i < n; i++) {
    if (pieces) {
      while (i === till) {
        from = till; till += pieces[++piece].count; ids = pieces[piece].ids; met = null;
        if (ids) { let top = 0; for (let k = 0; k < ids.length; k++) if (ids[k] > top) top = ids[k]; met = new Uint32Array(top + 1); }
      }
      if (met && met[ids[i - from]]) { index[i] = met[ids[i - from]] - 1; continue; }
    }
    const start = unique * width;
    let at = start, hash = 2166136261;
    for (let j = 0; j < attributes.length; j++) {
      const { array, itemSize } = attributes[j];
      for (let k = i * itemSize, end = k + itemSize; k < end; k++) {
        const value = (array[k] * 100000 + .5) | 0;
        keys[at++] = value;
        hash = Math.imul(hash ^ value, 16777619);
      }
    }
    let slot = (hash ^ (hash >>> 16)) & mask;
    while (table[slot]) {
      const candidate = (table[slot] - 1) * width;
      let k = 0;
      while (k < width && keys[start+k] === keys[candidate+k]) k++;
      if (k === width) break;
      slot = (slot + 1) & mask;
    }
    if (!table[slot]) {
      first[unique++] = i;
      table[slot] = unique;
    }
    index[i] = table[slot] - 1;
    if (met) met[ids[i - from]] = table[slot];
  }
  if (unique >= n * .9) return g;
  for (const [name, attr] of Object.entries(g.attributes)) {
    const { array, itemSize } = attr;
    const compact = new array.constructor(unique * itemSize);
    for (let i = 0; i < unique; i++) {
      const offset = first[i] * itemSize;
      for (let k = 0; k < itemSize; k++) compact[i*itemSize+k] = array[offset+k];
    }
    g.setAttribute(name, new attr.constructor(compact, itemSize));
  }
  g.setIndex(new BufferAttribute(unique < 65536 ? new Uint16Array(index) : index, 1));
  return g;
}
