// The painted sheets of the facade atlas become the pixels of its three textures: a colour sheet with the red of a mask
// in its alpha. Runs in atlas-worker.js, or on the page where a worker cannot be had.
const sheet = (n) => typeof document === 'undefined' ? new OffscreenCanvas(n, n) : Object.assign(document.createElement('canvas'), { width: n, height: n });

// The pixels of a sheet, n by n: a canvas of the size is read as it is, anything else is drawn to it first.
function read(from, n) {
  let g = from.width === n ? from.getContext?.('2d') : null;
  if (!g) { g = sheet(n).getContext('2d', { willReadFrequently: true }); g.drawImage(from, 0, 0, n, n); }
  return g.getImageData(0, 0, n, n).data;
}

function pack(colour, mask) {
  const n = colour.width, c = read(colour, n), m = read(mask, n);
  const to = new Uint32Array(c.buffer, c.byteOffset, n * n), from = new Uint32Array(m.buffer, m.byteOffset, n * n);
  for (let i = 0; i < to.length; i++) to[i] = to[i] & 0xffffff | from[i] << 24;   // alpha = the red of the mask
  return { data: new Uint8Array(c.buffer, c.byteOffset, c.byteLength), width: n, height: n };
}

// emissive alpha = room mask (interior mapping behind the glass, see patchWalls)
export const packAtlas = ({ C, M, E, I, S, H }) => ({ map: pack(C, M), emissive: pack(E, I), surf: pack(S, H) });
