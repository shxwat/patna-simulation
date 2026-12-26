// Lists of numbers for geometry built a little at a time. A dressed street tile is a million numbers: in a plain
// array each of them is a double, every growth copies the lot in one go (a missed frame), and the garbage of one tile
// after another keeps the collector busy. These grow in single precision and hand their memory to the next tile.
const spare = new Map([[Float32Array, []], [Uint32Array, []]]);
const KEEP = 24, FIRST = 1 << 15;

export class Grow {
  constructor(Type = Float32Array) { this.Type = Type; this.a = spare.get(Type).pop() || new Type(FIRST); this.length = 0; }
  push() {
    const n = arguments.length, at = this.length;
    if (at + n > this.a.length) { const wider = new this.Type(this.a.length * 2); wider.set(this.a); this.a = wider; }
    const { a } = this;
    for (let i = 0; i < n; i++) a[at + i] = arguments[i];
    return (this.length = at + n);
  }
  view() { return this.a.subarray(0, this.length); }
  // the exact copy that goes to the graphics card
  copy(Type = this.Type) { return Type === this.Type ? this.a.slice(0, this.length) : Type.from(this.view()); }
  // the largest ones are worth most to the next tile
  free() {
    const list = spare.get(this.Type);
    if (this.a) { list.push(this.a); list.sort((p, q) => p.length - q.length); if (list.length > KEEP) list.shift(); }
    this.a = null; this.length = 0;
  }
}
