// The Kurji nala bridges on Ashok Rajpath: two parallel decks with their own railings instead of the city's crash barrier.
//
// verified: two square yellow rails between charcoal posts over a black and yellow kerb on the higher, southern deck; a
//   solid pale parapet with red painted Hindi lettering on the river side of the northern one, a low
//   bare one on its inner side (rides of 2020 and 2023).
// approx: heights and spacing, from the motorcycles beside them; the wording of the painted lines. The southern deck stands
//   higher on a masonry wall in the photographs; here both decks have nearly the same height.
import * as THREE from 'three';
import { LandmarkKit, printSheet, quadFace } from './kurji-kit.js';

const MID = [2400, -3490], N = [.879, .477];   // N: towards the river
// Barrier pieces that belong to these two decks are kept here; bridges-real.js then leaves out its own.
export const nearKurjiBridge = (x, z) => Math.hypot(x - MID[0], z - MID[1]) <= 60;
export function kurjiRailSpan(out, a, b, deck) {
  if (!nearKurjiBridge(a[0], a[2])) return false;
  const across = (x, z) => (x - MID[0]) * N[0] + (z - MID[1]) * N[1], side = across(a[0], a[2]);
  let mid = deck[0], best = Infinity;
  for (const p of deck) { const d = Math.hypot(p[0] - a[0], p[1] - a[2]); if (d < best) { best = d; mid = p; } }
  const north = across(...mid) > 1.5;   // the deck nearer the river
  out.push([a, b, !north ? 'rail' : side > across(...mid) ? 'lettered' : 'plain']);
  return true;
}

export function kurjiRails(spans, solid) {
  if (!spans.length) return [];
  const P = printSheet(1408, 128, (g, cell) => cell('line', 0, 0, 1408, 128, (w, h) => {
    g.fillStyle = '#cfc9b6'; g.fillRect(0, 0, w, h); let s = 9; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    g.font = '800 62px "Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif'; g.fillStyle = '#b32620'; g.fillText('स्वच्छ पटना  •  सुंदर पटना  •  यातायात नियमों का पालन करें', w / 2, h / 2, w - 40);
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(86,74,56,${R() * .2})`; g.fillRect(R() * w, 0, 2 + R() * 10, h * R()); }
    g.fillStyle = 'rgba(90,72,48,.35)'; g.fillRect(0, h * .82, w, h * .2);
  }));
  const k = new LandmarkKit(), [ox, , oz] = spans[0][0], oy = spans[0][0][1], [u0, v0, u1, v1] = P.regions.line;
  let run = 0, line = 0;   // the painted line runs on over the parapet alone
  for (const [a, b, kind] of spans) {
    const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (len < .05) continue;
    const tx = (b[0] - a[0]) / len, tz = (b[2] - a[2]) / len, ry = Math.atan2(-tz, tx), slope = Math.atan2(b[1] - a[1], len);
    const piece = (w, h, d, s, y, color) => k.add(new THREE.BoxGeometry(w, h, d).translate(s - len / 2, y + h / 2, 0).rotateZ(slope).rotateY(ry).translate((a[0] + b[0]) / 2 - ox, (a[1] + b[1]) / 2 - oy, (a[2] + b[2]) / 2 - oz), color);
    if (kind === 'plain') {   // towards the southern deck: a low bare parapet
      piece(len + .05, .16, .48, len / 2, -.12, 0xb8b2a1);
      piece(len + .03, .68, .22, len / 2, -.08, 0xa39d90); piece(len + .05, .09, .32, len / 2, .6, 0xb8b2a1);
    } else if (kind === 'lettered') {   // river side of the northern deck
      piece(len + .05, .16, .48, len / 2, -.12, 0xb8b2a1);   // footing: fills the strip the deck leaves for its barrier
      piece(len + .03, 1, .22, len / 2, -.1, 0xc6c0ae); piece(len + .05, .09, .32, len / 2, .9, 0xb8b2a1);
      for (let s = 0, e; s < len - .001; s = e) {   // cut where the 8.8 m print starts again
        e = Math.min(len, s + 8.8 - (line + s) % 8.8);
        for (const f of [1, -1]) {
          const n = [-tz * f, tx * f], p = (q, y) => { const t = q / len; return [a[0] + (b[0] - a[0]) * t + n[0] * .117 - ox, a[1] + (b[1] - a[1]) * t + y - oy, a[2] + (b[2] - a[2]) * t + n[1] * .117 - oz]; };
          const w0 = ((line + s) % 8.8) / 8.8, w1 = Math.min(1, w0 + (e - s) / 8.8), cut = f > 0 ? [u0 + (u1 - u0) * w0, v0, u0 + (u1 - u0) * w1, v1] : [u0 + (u1 - u0) * (1 - w1), v0, u0 + (u1 - u0) * (1 - w0), v1];
          k.print.push(f > 0 ? quadFace(cut, p(s, .06), p(e, .06), p(e, .86), p(s, .86)) : quadFace(cut, p(e, .06), p(s, .06), p(s, .86), p(e, .86)));
        }
      }
      line += len;
    } else {
      const posts = Math.max(1, Math.round(len / 2)), blocks = Math.max(1, Math.round(len / .6));
      for (let i = 0; i < posts; i++) piece(.26, 1.12, .26, (i + .5) * len / posts, 0, 0x3d3d3f);
      for (const y of [.42, .8]) piece(len + .02, .19, .15, len / 2, y, 0xdba21f);
      for (let i = 0; i < blocks; i++) piece(len / blocks, .24, .48, (i + .5) * len / blocks, -.04, (Math.round(run / .6) + i) % 2 ? 0x2c2b2a : 0xd9a522);
    }
    run += len;
  }
  const list = [];
  for (const [parts, material, name] of [[k.solid, solid, 'Kurji bridge railing'], [k.print, P.material, 'Kurji bridge parapet']]) {
    if (!parts.length) continue;
    const g = mergeAll(parts).translate(ox, oy, oz), mesh = new THREE.Mesh(g, material);
    mesh.name = name; mesh.castShadow = material === solid; mesh.receiveShadow = true; list.push(mesh);
  }
  return list;
}
function mergeAll(parts) {
  const names = Object.keys(parts[0].attributes).filter((n) => parts.every((g) => g.attributes[n])), flat = parts.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry();
  for (const n of names) { const size = flat[0].attributes[n].itemSize, all = new Float32Array(flat.reduce((t, g) => t + g.attributes[n].count * size, 0)); let at = 0; for (const g of flat) { all.set(g.attributes[n].array, at); at += g.attributes[n].count * size; } out.setAttribute(n, new THREE.BufferAttribute(all, size)); }
  out.computeBoundingSphere();
  return out;
}
