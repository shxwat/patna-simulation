// Plays a seamless film N times over from one copy of its pictures: node tools/film/repeat.mjs in.mp4 out.mp4 [12]
// A browser's own loop is a seek that the page has to ask for, and while the city is being built the page has no time
// for up to two seconds: the film stood still at its seam. Here the tables of the file name every picture N times, so
// nothing has to be asked for, and the file grows by the tables only. One video track, no sound, whole-file tables.
import fs from 'node:fs';
const [from, to, times = '12'] = process.argv.slice(2), N = +times, file = fs.readFileSync(from);
const PARENTS = new Set(['moov', 'trak', 'edts', 'mdia', 'minf', 'stbl']);
const parse = (start, end) => {
  const boxes = [];
  for (let at = start; at < end;) {
    const size = file.readUInt32BE(at), type = file.toString('latin1', at + 4, at + 8);
    if (size < 8 || at + size > end) throw Error('box ' + type + ' of ' + size + ' bytes at ' + at);
    boxes.push(PARENTS.has(type) ? { type, at, kids: parse(at + 8, at + size) } : { type, at, body: Buffer.from(file.subarray(at + 8, at + size)) });
    at += size;
  }
  return boxes;
};
const pack = (boxes) => Buffer.concat(boxes.map(({ type, kids, body }) => {
  const inside = kids ? pack(kids) : body, head = Buffer.alloc(8);
  head.writeUInt32BE(inside.length + 8); head.write(type, 4, 'latin1');
  return Buffer.concat([head, inside]);
}));
const top = parse(0, file.length), moov = top.find((b) => b.type === 'moov'), data = top.find((b) => b.type === 'mdat');
if (top.indexOf(moov) > top.indexOf(data)) throw Error('needs -movflags +faststart');
const find = (type, boxes = moov.kids) => { for (const b of boxes) { const hit = b.type === type ? b : b.kids && find(type, b.kids); if (hit) return hit; } };
if (moov.kids.filter((b) => b.type === 'trak').length !== 1) throw Error('one track only');
const longer = (type, v0, v1 = v0) => { const { body } = find(type); if (body[0] !== 0) throw Error(type + ' version ' + body[0]); body.writeUInt32BE(body.readUInt32BE(v0) * N, v1); };
longer('mvhd', 16); longer('tkhd', 20); longer('mdhd', 16);
const edit = find('elst'); if (edit) { if (edit.body.readUInt32BE(4) !== 1) throw Error('one edit only'); longer('elst', 8); }
// a table: version and flags, [a fixed size,] a count, then entries
const rows = (type, head, width, change) => {
  const box = find(type); if (!box) return 0;
  const count = box.body.readUInt32BE(head - 4), one = box.body.subarray(head, head + count * width), all = [];
  if (one.length !== count * width) throw Error(type + ' is cut short');
  for (let n = 0; n < N; n++) { const copy = Buffer.from(one); if (change) for (let i = 0; i < count; i++) change(copy, i * width, n); all.push(copy); }
  const start = Buffer.from(box.body.subarray(0, head)); start.writeUInt32BE(count * N, head - 4);
  box.body = Buffer.concat([start, ...all]);
  return count;
};
if (find('stsz').body.readUInt32BE(4)) throw Error('pictures of one size');
if (find('co64')) throw Error('64-bit offsets');
const add = (by) => (b, at, n) => b.writeUInt32BE(b.readUInt32BE(at) + by * n, at);
const pictures = find('stsz').body.readUInt32BE(8), chunks = find('stco').body.readUInt32BE(4);
rows('stsz', 12, 4); rows('stts', 8, 8); rows('ctts', 8, 8); rows('stss', 8, 4, add(pictures)); rows('stsc', 8, 12, add(chunks)); rows('stco', 8, 4);
// sdtp and sbgp (which pictures lean on others) are hints for seeking; they would have to be as long as the rest
const stbl = find('stbl'); stbl.kids = stbl.kids.filter((b) => !['sdtp', 'sbgp', 'sgpd'].includes(b.type));
const before = (boxes) => pack(boxes.slice(0, boxes.indexOf(data))).length, shift = before(top) - data.at, offsets = find('stco').body;
for (let at = 8; at < offsets.length; at += 4) offsets.writeUInt32BE(offsets.readUInt32BE(at) + shift, at);
fs.writeFileSync(to, pack(top));
console.log(to, pictures + ' pictures, ' + N + ' times, ' + fs.statSync(to).size + ' bytes (+' + (fs.statSync(to).size - file.length) + ')');
