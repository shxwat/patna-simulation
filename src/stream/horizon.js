// Occlusion for a flat, dense city, worked out on the CPU before anything is submitted.
//
// Houses stand on the ground, so along one compass direction a wall hides everything beyond it that stays below the
// line from the eye over its top. For the columns of the picture this keeps, for a few distances, how high the walls
// nearer than that reach. A box is hidden when in every column it covers its top stays under the walls in front of it.
// The walls are the ones the street tiles really draw (their own quads, read back from the mesh), so nothing is
// hidden by a house that is not on the screen. Whatever cannot be decided counts as visible.
import * as THREE from 'three';

const COLUMNS = 1536;       // across the picture: finer than a pixel up to that width
const REACH = 420;          // metres: walls further away hide too little to be worth looking at
const CELL = 60;            // metres: the walls are kept in squares of this size
const STEPS = [6, 12, 20, 30, 42, 58, 80, 110, 150, 205, 290, REACH];   // the distances a horizon is kept for
const GROUP = 32;           // columns whose lowest wall is kept too, so that a wide box asks one number for all of them
const SLACK = .35;          // metres a wall counts as lower, and a box as higher, than it is
const LOW = -1e9;
const READ = 6000;          // wall corners read back per frame while a new tile comes in

export class Horizon {
  constructor() {
    this.enabled = true; this.on = false;
    this.owners = new Map();   // tile key -> the cells it filled
    this.cells = new Map();    // cell -> [{ owner, walls: number[] }], six numbers a wall: ax az bx bz base top
    this.reading = [];
    this.h = Array.from({ length: STEPS.length }, () => new Float32Array(COLUMNS));
    this.low = Array.from({ length: STEPS.length }, () => new Float32Array(COLUMNS / GROUP));
    this.stats = { walls: 0, drawn: 0, ms: 0 };
    this.forward = new THREE.Vector3();
  }

  // The house walls of a tile that has just been shown. They count from the frame they are all read.
  add(key, meshes) {
    this.remove(key);
    const list = meshes.filter((m) => m.geometry.index && m.geometry.attributes.normal);
    if (list.length) this.reading.push({ key, list, at: 0, found: new Map() });
  }
  remove(key) {
    this.reading = this.reading.filter((job) => job.key !== key);
    const owned = this.owners.get(key);
    if (!owned) return;
    this.owners.delete(key);
    for (const [cell, walls] of owned) {
      const left = this.cells.get(cell).filter((w) => w !== walls);
      if (left.length) this.cells.set(cell, left); else this.cells.delete(cell);
      this.stats.walls -= walls.length / 6;
    }
  }

  // extrude() writes a wall as four corners in a row: a and b at the foot, b and a at the top, one flat normal.
  _read() {
    const job = this.reading[0];
    if (!job) return;
    const { position: P, normal: N } = job.list[0].geometry.attributes, p = P.array, n = N.array;
    const end = Math.min(P.count - 3, job.at + READ);
    let i = job.at;
    while (i < end) {
      const k = i * 3, flat = n[k + 1] === 0 && n[k] === n[k + 9] && n[k + 2] === n[k + 11];
      const wall = flat && p[k] === p[k + 9] && p[k + 2] === p[k + 11] && p[k + 3] === p[k + 6] && p[k + 5] === p[k + 8] &&
        p[k + 1] === p[k + 4] && p[k + 7] === p[k + 10] && p[k + 7] - p[k + 1] > 3;
      if (!wall) { i++; continue; }
      let ax = p[k], az = p[k + 2], bx = p[k + 3], bz = p[k + 5];
      // keep the outer side on the left of a -> b, so a wall seen from inside can be told
      if ((bz - az) * n[k] - (bx - ax) * n[k + 2] < 0) [ax, az, bx, bz] = [bx, bz, ax, az];
      const cell = Math.floor((ax + bx) / 2 / CELL) * 100003 + Math.floor((az + bz) / 2 / CELL);
      let walls = job.found.get(cell); if (!walls) job.found.set(cell, walls = []);
      walls.push(ax, az, bx, bz, p[k + 1], p[k + 7]);
      i += 4;
    }
    job.at = i;
    if (i < P.count - 3) return;
    job.list.shift(); job.at = 0;
    if (job.list.length) return;
    this.reading.shift();
    this.owners.set(job.key, job.found);
    for (const [cell, walls] of job.found) {
      const packed = Float32Array.from(walls);
      job.found.set(cell, packed);
      this.cells.set(cell, [...this.cells.get(cell) || [], packed]);
      this.stats.walls += packed.length / 6;
    }
  }

  // Once per drawn picture, before the first question.
  begin(camera) {
    this.on = false;
    this._read();
    if (!this.enabled || !this.cells.size || !camera.isPerspectiveCamera) return;
    const start = performance.now(), e = camera.matrixWorld.elements, p = camera.projectionMatrix.elements;
    const f = this.forward.set(-e[8], -e[9], -e[10]).normalize(), flat = Math.hypot(f.x, f.z);
    // Looking steeply up or down the picture takes in every direction at once: leave such views alone.
    const ty = 1 / p[5], tx = 1 / p[0], pitch = Math.atan2(Math.abs(f.y), flat);
    if (pitch + Math.atan(ty) > 1.2) return;
    this.x = e[12]; this.y = e[13]; this.z = e[14];
    // the picture's corners lean outwards when the camera is tilted
    const half = Math.atan2(tx, Math.cos(pitch) - ty * Math.sin(pitch)) + .01;
    if (!(half > 0 && half < 1.45)) return;
    // columns are even steps of the tangent across the view, as on the screen
    this.fx = f.x / flat; this.fz = f.z / flat; this.wide = Math.tan(half); this.scale = COLUMNS / (2 * this.wide);
    const { fx, fz, x: ex, y: ey, z: ez, scale, wide, h } = this;
    for (const line of h) line.fill(LOW);
    let drawn = 0;
    const cx = Math.floor(ex / CELL), cz = Math.floor(ez / CELL), span = Math.ceil(REACH / CELL);
    for (let i = cx - span; i <= cx + span; i++) for (let j = cz - span; j <= cz + span; j++) {
      const lists = this.cells.get(i * 100003 + j);
      if (!lists) continue;
      const mx = (i + .5) * CELL - ex, mz = (j + .5) * CELL - ez, ahead = mx * fx + mz * fz, side = Math.abs(mx * fz - mz * fx);
      if (ahead < -CELL || side - ahead * wide > CELL * 1.5 * Math.hypot(1, wide)) continue;
      for (const w of lists) for (let k = 0; k < w.length; k += 6) {
        const ax = w[k] - ex, az = w[k + 1] - ez, bx = w[k + 2] - ex, bz = w[k + 3] - ez;
        // only a wall whose outer side is seen: from inside a house its walls are not drawn
        if (ax * (bz - az) - az * (bx - ax) >= 0) continue;
        if (w[k + 4] > ey) continue;   // from an underpass one looks beneath it
        let da = ax * fx + az * fz, db = bx * fx + bz * fz;
        if (da < .5 && db < .5) continue;
        let sa = az * fx - ax * fz, sb = bz * fx - bx * fz;
        if (da < .5) { const t = (.5 - da) / (db - da); sa += (sb - sa) * t; da = .5; }
        else if (db < .5) { const t = (.5 - db) / (da - db); sb += (sa - sb) * t; db = .5; }
        let ua = (sa / da + wide) * scale, ub = (sb / db + wide) * scale, ia = 1 / da, ib = 1 / db;
        if (ua > ub) { let t = ua; ua = ub; ub = t; t = ia; ia = ib; ib = t; }
        // the columns whose middle the wall covers: neighbours share a corner and leave no crack between them
        const u0 = Math.max(0, Math.ceil(ua - .5)), u1 = Math.min(COLUMNS - 1, Math.ceil(ub - .5) - 1);
        if (u1 < u0) continue;
        drawn++;
        const slope = (ib - ia) / (ub - ua), rise = w[k + 5] - SLACK - ey;
        for (let u = u0; u <= u1; u++) {
          // depth along the view here; heights are kept over that depth, so no root is needed
          const inv = ia + (u + .5 - ua) * slope, depth = 1 / inv;
          let s = 0; while (s < STEPS.length && STEPS[s] < depth) s++;
          if (s === STEPS.length) continue;
          const line = h[s], v = rise * inv;
          if (v > line[u]) line[u] = v;
        }
      }
    }
    for (let s = 1; s < STEPS.length; s++) { const a = h[s - 1], b = h[s]; for (let u = 0; u < COLUMNS; u++) if (a[u] > b[u]) b[u] = a[u]; }
    for (let s = 0; s < STEPS.length; s++) { const line = h[s], low = this.low[s]; for (let g = 0, u = 0; g < low.length; g++) { let least = Infinity; for (const end = u + GROUP; u < end; u++) if (line[u] < least) least = line[u]; low[g] = least; } }
    this.on = true; this.stats.drawn = drawn;
    this.stats.ms = performance.now() - start;
  }

  // Whether nothing of this upright box can be seen. Outside the picture it answers no: the frustum decides there.
  hides(x0, y1, z0, x1, z1) {
    if (!this.on) return false;
    const { x, z, fx, fz, wide, scale } = this;
    let near = Infinity, far = 0, left = Infinity, right = -Infinity;
    for (let c = 0; c < 4; c++) {
      const dx = (c & 1 ? x1 : x0) - x, dz = (c & 2 ? z1 : z0) - z, d = dx * fx + dz * fz;
      if (d < STEPS[0]) return false;   // beside or around the eye
      const u = (dz * fx - dx * fz) / d;
      if (d < near) near = d; if (d > far) far = d; if (u < left) left = u; if (u > right) right = u;
    }
    const u0 = Math.max(0, Math.floor((left + wide) * scale) - 1), u1 = Math.min(COLUMNS - 1, Math.ceil((right + wide) * scale) + 1);
    if (u1 < u0) return false;
    let s = STEPS.length - 1; while (STEPS[s] > near) s--;
    const line = this.h[s], low = this.low[s], rise = y1 + SLACK - this.y, top = rise > 0 ? rise / near : rise / far;
    for (let u = u0; u <= u1; u++) {
      if (u % GROUP === 0 && low[u / GROUP] >= top) u += GROUP - 1;
      else if (line[u] < top) return false;
    }
    return true;
  }
  hidesBox({ min, max }) { return this.on && this.hides(min.x, max.y, min.z, max.x, max.z); }
  hidesBall(x, y, z, r) { return this.on && this.hides(x - r, y + r, z - r, x + r, z + r); }
}
export const horizon = new Horizon();
if (new URLSearchParams(location.search).get('occlude') === '0') horizon.enabled = false;   // to compare
