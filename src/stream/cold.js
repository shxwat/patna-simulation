// Cold storage for released tiles: a worker pool (./cold-worker.js) compacts their CPU arrays (quantised
// normals / colours + deflate) and expands them again when the camera heads their way.
// While a tile is cold its attribute arrays are empty, so it must not be drawn: the Streamer keeps cold tiles
// hidden and the ChunkManager restores them ahead of need. The workers only ever get copies: the tile keeps its
// arrays until the packed blob is in, and the blob until the arrays are back, so a worker that fails to
// download or dies costs memory, never a piece of the city.
const MIN_BYTES = 128 * 1024;   // smaller tiles are not worth the round trip
const MAX_PACKING = 4;          // tiles copied to the workers at once
const RESTART_MS = 3000;        // pause before a failed worker is started again

export class WorkerPool {
  constructor(url, size = Math.max(1, Math.min(3, ((navigator.hardwareConcurrency || 4) >> 2)))) {
    this.url = url; this.jobs = new Map(); this.id = 0; this.next = 0;
    this.workers = Array.from({ length: size }, () => this.start());
  }
  get busy() { return this.jobs.size; }
  start() {
    const w = new Worker(this.url, { type: 'module' });
    w.onmessage = ({ data }) => {
      const job = this.jobs.get(data.id); this.jobs.delete(data.id);
      if (data.error) job.reject(new Error(data.error)); else job.resolve(data);
    };
    w.onerror = (event) => {
      event.preventDefault?.();
      w.terminate(); w.dead = performance.now();
      for (const [id, job] of this.jobs) if (job.worker === w) { this.jobs.delete(id); job.reject(new Error(event.message || 'worker failed')); }
    };
    return w;
  }
  run(message) {
    const id = ++this.id, i = this.next++ % this.workers.length;
    if (this.workers[i].dead) {
      if (performance.now() - this.workers[i].dead < RESTART_MS) return Promise.reject(new Error('worker restarting'));
      this.workers[i] = this.start();
    }
    const worker = this.workers[i];
    return new Promise((resolve, reject) => { this.jobs.set(id, { resolve, reject, worker }); worker.postMessage({ ...message, id }); });
  }
}

export class ColdStore {
  constructor() {
    this.pool = new WorkerPool(new URL('./cold-worker.js', import.meta.url));
    this.waiting = new Set(); this.packing = 0;
    this.stats = { packed: 0, restored: 0, packMs: 0, unpackMs: 0, failed: 0 };
  }
  _attrs(g) {
    const list = Object.entries(g.attributes).map(([name, a]) => ({ name, a }));
    if (g.index) list.push({ name: '#index', a: g.index });
    return list;
  }
  park(rec) {
    if (rec.cold || rec.packing || rec.keep || rec.bytes < MIN_BYTES || rec.g.attributes.position.isInterleavedBufferAttribute) return;
    this.waiting.add(rec);
    this._next();
  }
  _next() {
    for (const rec of this.waiting) {
      if (this.packing >= MAX_PACKING) return;
      this.waiting.delete(rec);
      if (rec.resident || rec.needed) continue;   // wanted again before its turn came
      const list = this._attrs(rec.g);
      if (list.some(({ a }) => a.isInterleavedBufferAttribute || a.array.byteOffset !== 0 || a.array.byteLength !== a.array.buffer.byteLength)) continue;
      const t0 = performance.now();
      this.packing++; rec.packing = true;
      this.pool.run({ op: 'pack', attrs: list.map(({ name, a }) => ({ name, array: a.array, itemSize: a.itemSize })) }).then((r) => {
        if (rec.resident || rec.needed) return;   // came back while it was being packed: its arrays never left
        for (const { a } of list) a.array = new a.array.constructor(0);
        rec.cold = true; rec.coldList = list; rec.packed = r; rec.coldBytes = r.blob.byteLength;
        this.stats.packed++; this.stats.packMs += performance.now() - t0;
      }).catch((error) => { this.stats.failed++; this._warn(error); })
        .finally(() => { this.packing--; rec.packing = false; this._next(); });
    }
  }
  _warn(error) { if (!this.warned) { this.warned = true; console.warn('[stream] cold storage', error); } }
  // Resolves when the arrays are back, or after a pause when the worker failed: the ChunkManager plans again
  // either way and asks once more for a tile that is still cold.
  restore(rec) {
    if (!rec.cold || rec.restoring) return rec.restoring;
    const t0 = performance.now(), { blob, meta } = rec.packed;
    return (rec.restoring = this.pool.run({ op: 'unpack', blob, meta }).then(({ arrays }) => {
      rec.coldList.forEach(({ a }, i) => { a.array = arrays[i]; a.version++; });
      rec.cold = false; rec.packed = rec.coldList = null; rec.coldBytes = 0;
      this.stats.restored++; this.stats.unpackMs += performance.now() - t0;
    }).catch((error) => {
      this.stats.failed++; this._warn(error);
      return new Promise((resolve) => setTimeout(resolve, 1000));
    }).finally(() => { rec.restoring = null; }));
  }
}
