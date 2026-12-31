// Lighter versions of a shape, for slim.js: they use the same points and only a shorter list of triangles.
import { MeshoptSimplifier } from '../../lib/addons/libs/meshopt_simplifier.module.js';
import { MeshoptEncoder } from '../../lib/addons/libs/meshopt_encoder.module.js';

const STEPS = [.0015, .004, .01, .025, .06, .15, .4, 1];   // metres a surface may move
const SCALE = { Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 };

// Triangles whose points lie close together in the list cost the card less: it remembers the last points it worked out.
function arrange(index) {
  const [place, count] = MeshoptEncoder.reorderMesh(index, true, false), back = new Uint32Array(count);
  for (let i = 0; i < place.length; i++) if (place[i] < count) back[place[i]] = i;
  for (let i = 0; i < index.length; i++) index[i] = back[index[i]];
  return index;
}

// A shape that reaches far over the city is made and drawn in squares: those out of sight are left out, and the far ones take a
// lighter list than those at the player's feet. Points on the edge between two squares stay where they are.
const SQUARE = 40;          // metres
function squares(points, index) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const i of index) { const x = points[i * 3], z = points[i * 3 + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const across = Math.min(8, Math.max(1, Math.ceil((x1 - x0) / SQUARE))), along = Math.min(8, Math.max(1, Math.ceil((z1 - z0) / SQUARE))), cells = [];
  const kx = across / Math.max(x1 - x0, .001) / 3, kz = along / Math.max(z1 - z0, .001) / 3;
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const i = Math.min(across - 1, (points[a] + points[b] + points[c] - 3 * x0) * kx | 0), j = Math.min(along - 1, (points[a + 2] + points[b + 2] + points[c + 2] - 3 * z0) * kz | 0);
    const k = across < along ? j * across + (j & 1 ? across - 1 - i : i) : i * along + (i & 1 ? along - 1 - j : j);   // back and forth, so that neighbours in the list are neighbours in the city
    (cells[k] ||= []).push(index[t], index[t + 1], index[t + 2]);
  }
  return cells.filter(Boolean).map((list) => Uint32Array.from(list));
}
function box(points, index) {
  const out = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (const i of index) for (let k = 0; k < 3; k++) { const v = points[i * 3 + k]; if (v < out[k]) out[k] = v; if (v > out[k + 3]) out[k + 3] = v; }
  return out;
}

export function slim({ count, index, position, others, blended, wide }) {
  const read = ({ array, size, stride, offset, normalized }) => {
    const out = new Float32Array(count * size), by = normalized ? 1 / SCALE[array.constructor.name] : 1;
    for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) out[i * size + k] = array[i * stride + offset + k] * by;
    return out;
  };
  const points = read(position), columns = [];
  // How far apart two surfaces are that look different: a turned normal or another colour counts like a shift, and the more
  // the smaller the shift that is allowed.
  for (const other of others) {
    const values = read(other); let least = Infinity, most = -Infinity;
    for (const v of values) { if (v < least) least = v; if (v > most) most = v; }
    if (most > least) for (let k = 0; k < other.size; k++) columns.push({ values, k, size: other.size, soft: other.soft });
  }
  const width = Math.min(columns.length, 24), beside = new Float32Array(count * width);
  for (let c = 0; c < width; c++) { const { values, k, size } = columns[c]; for (let i = 0; i < count; i++) beside[i * width + c] = values[i * size + k]; }
  const extent = MeshoptSimplifier.getScale(points, 3), whole = index ? Uint32Array.from(index) : Uint32Array.from({ length: count }, (_, i) => i);
  const cells = wide && !blended ? squares(points, whole) : [whole];
  let locks = null;
  if (cells.length > 1) {   // points at one place count as one here, whatever else they carry
    const same = MeshoptSimplifier.generatePositionRemap(points, 3), owner = new Int16Array(count).fill(-1), shared = new Uint8Array(count);
    cells.forEach((cell, c) => { for (const i of cell) { const at = same[i]; if (owner[at] < 0) owner[at] = c; else if (owner[at] !== c) shared[at] = 1; } });
    locks = Uint8Array.from({ length: count }, (_, i) => shared[same[i]]);
  }
  // Lengths are told to the simplifier in parts of the shape's size: here of the square's, which may lose its outermost points.
  const reach = (list) => { if (cells.length < 2) return extent; const [a, b, c, d, e, f] = box(points, list); return Math.max(d - a, e - b, f - c); };
  const lighter = (list) => {
    const lists = [blended ? list : arrange(list.slice())], errors = [0]; let last = list, moved = 0;
    if (!blended) for (const step of STEPS) {
      const extent = last.length < 60 ? 0 : reach(last);
      if (step > extent * .25) break;
      const weights = columns.slice(0, width).map(({ soft }) => soft ? Math.min(.5, 3 * step / extent) : 1);
      const [next, error] = width || locks
        ? MeshoptSimplifier.simplifyWithAttributes(last, points, 3, width ? beside : new Float32Array(count), Math.max(1, width), width ? weights : [0], locks, 0, step / extent, ['Prune', ...(cells.length > 1 ? ['Sparse'] : [])])
        : MeshoptSimplifier.simplify(last, points, 3, 0, step / extent, ['Prune']);
      if (next.length > last.length * .75) continue;
      moved += Math.max(error * extent, step * .5);
      if (!next.length && cells.length < 2) break;
      last = next.slice(); lists.push(last.length ? arrange(last.slice()) : last); errors.push(moved);
    }
    return { lists, errors };
  };
  const parts = cells.map(lighter), depth = Math.max(...parts.map(({ lists }) => lists.length));
  const all = new (count > 65535 ? Uint32Array : Uint16Array)(parts.reduce((sum, { lists }) => sum + lists.reduce((n, list) => n + list.length, 0), 0));
  const out = parts.map(({ lists: { length } }) => ({ levels: Array(length) }));
  let at = 0;
  // all squares of one weight after each other: neighbours that take the same are drawn in one go
  for (let level = 0; level < depth; level++) parts.forEach(({ lists, errors }, c) => {
    if (level >= lists.length) return;
    all.set(lists[level], at); out[c].levels[level] = { start: at, count: lists[level].length, error: errors[level] }; at += lists[level].length;
  });
  return { index: all, levels: out[0].levels, cells: cells.length > 1 ? out.map(({ levels }, c) => ({ levels, box: box(points, cells[c]) })) : null };
}

const ready = Promise.all([MeshoptSimplifier.ready, MeshoptEncoder.ready]);
globalThis.onmessage = async ({ data }) => {
  await ready;
  let made = null; try { made = slim(data); } catch (error) { made = { failed: String(error) }; }
  postMessage({ id: data.id, ...made }, made.index ? [made.index.buffer] : []);
};
