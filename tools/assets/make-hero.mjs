// Keep one skinned primitive for runtime grounding and facial animation.
//   node tools/assets/make-hero.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CROWD = path.join(ROOT, 'assets/models/crowd');
const SHIRT = [0xd9, 0xd5, 0xcb];   // off-white cotton, which the sun does not burn out
const TRIM = [0x1c, 0x2b, 0x47];    // navy cuffs and button placket
const ATLAS = 2049;                 // divisible cleanly by 3 -> 683 px per tile
const T = ATLAS / 3;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(),
  'draco3d.encoder': await draco3d.createEncoderModule(),
});

const body = await io.read(path.join(CROWD, 'man_pattern.glb'));
const face = await io.read(path.join(CROWD, 'man_plain.glb'));
const tex = (doc, name) => doc.getRoot().listTextures().find((t) => t.getName() === name);

async function decodeTileAtlas(t, w, h, isNormal = false) {
  const { data } = await sharp(Buffer.from(t.getImage()))
    .resize(w, h, { kernel: isNormal ? sharp.kernel.cubic : sharp.kernel.lanczos3 })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), w, h };
}

function clampByte(v) { return v < 0 ? 0 : v > 255 ? 255 : Math.round(v); }
function hash2(x, y) {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
}
function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

// Color tone mean inside a tile sub-region (for skin matching between man_plain face and man_pattern body)
function skinMean(img, c, r, tileSize, x0 = 0, x1 = 1, y0 = 0, y1 = 1) {
  const sum = [0, 0, 0]; let n = 0;
  for (let y = Math.floor((r + y0) * tileSize); y < (r + y1) * tileSize; y++) {
    for (let x = Math.floor((c + x0) * tileSize); x < (c + x1) * tileSize; x++) {
      const i = (y * img.w + x) * 4, R = img.data[i], G = img.data[i + 1], B = img.data[i + 2];
      if (R > 90 && R > G * 1.08 && G > B * 1.05 && R - B > 30) { sum[0] += R; sum[1] += G; sum[2] += B; n++; }
    }
  }
  return sum.map((s) => s / Math.max(n, 1));
}

const albedo = await decodeTileAtlas(tex(body, 'Albedo'), ATLAS, ATLAS);
const normal = await decodeTileAtlas(tex(body, 'Normal'), ATLAS, ATLAS, true);
const surface = await decodeTileAtlas(tex(body, 'Surface'), ATLAS, ATLAS, true);
const fAlbedo = await decodeTileAtlas(tex(face, 'Albedo'), ATLAS, Math.round(ATLAS * 682 / 1024));
const fNormal = await decodeTileAtlas(tex(face, 'Normal'), ATLAS, Math.round(ATLAS * 682 / 1024), true);

const wantSkin = skinMean(albedo, 1, 0, T, .25, .75, .25, .75);
const haveSkin = skinMean(fAlbedo, 1, 0, T, .25, .75, .25, .75);
const gain = wantSkin.map((v, k) => v / haveSkin[k]);

const addBump = (i, dx, dy) => {
  normal.data[i] = clampByte(normal.data[i] + dx);
  normal.data[i + 1] = clampByte(normal.data[i + 1] + dy);
  const nx = (normal.data[i] - 128) / 127, ny = (normal.data[i + 1] - 128) / 127;
  normal.data[i + 2] = clampByte(128 + 127 * Math.sqrt(Math.max(0.15, 1 - nx * nx - ny * ny)));
};

for (let y = 0; y < ATLAS; y++) {
  const row = Math.min(2, Math.floor(y / T));
  const ly = (y - row * T) / T;
  for (let x = 0; x < ATLAS; x++) {
    const col = Math.min(2, Math.floor(x / T));
    const lx = (x - col * T) / T;
    const i = (y * ATLAS + x) * 4;

    if (col === 0 && row === 0) {
      // ---- Body / Arms / Hands / Nails skin ----
      // Subtle skin pore & organic tone variation (breaks up airbrushed smoothness)
      const pore = (hash2(x * 0.7, y * 0.7) - 0.5) * 2.0 + (hash2(x * 0.25, y * 0.25) - 0.5) * 3.0;
      albedo.data[i] = clampByte(albedo.data[i] * 1.01 + pore);
      albedo.data[i + 1] = clampByte(albedo.data[i + 1] * 0.995 + pore * 0.7);
      albedo.data[i + 2] = clampByte(albedo.data[i + 2] * 0.985 + pore * 0.5);
      const pGx = Math.sin(x * 1.45 + Math.cos(y * 0.5) * 1.5) * 4.2 + (hash2(x, y) - 0.5) * 3.2;
      const pGy = Math.cos(y * 1.45 + Math.sin(x * 0.5) * 1.5) * 4.2 + (hash2(x + 9, y + 3) - 0.5) * 3.2;
      addBump(i, pGx, pGy);
      // Warm soft skin sheen (R=AO 255, G=Roughness, B=Metalness 0)
      surface.data[i] = 255;
      surface.data[i + 1] = clampByte(142 + (hash2(x * 0.4, y * 0.4) - 0.5) * 18);
      surface.data[i + 2] = 0;
    } else if (col === 1 && row === 0) {
      // ---- Face, Beard & Scalp Hair ----
      const sy = Math.min(fAlbedo.h - 1, y);
      const j = (sy * fAlbedo.w + x) * 4;
      const r0 = fAlbedo.data[j], g0 = fAlbedo.data[j + 1], b0 = fAlbedo.data[j + 2];
      const lum = (r0 + g0 + b0) / 765;
      const inOuterScalp = Math.max(
        smoothstep(0.77, 0.86, ly),
        Math.max(smoothstep(0.29, 0.20, lx), smoothstep(0.71, 0.80, lx)) * smoothstep(0.55, 0.68, ly)
      );
      const hairLumMask = smoothstep(0.28, 0.14, lum);
      const hairW = inOuterScalp * hairLumMask;
      const skinMix = smoothstep(0.12, 0.37, lum);

      if (hairW > 0.01) {
        // Softly blended crown/sideburns/nape hair with directional strand sheen & zero square seam
        const flowAngle = lx < 0.5 ? 0.22 : -0.22;
        const coordA = x * Math.cos(flowAngle) + y * Math.sin(flowAngle);
        const coordB = -x * Math.sin(flowAngle) + y * Math.cos(flowAngle);
        const strand = Math.sin(coordA * 1.6 + Math.sin(coordB * 0.08) * 3.0);
        const fine = (hash2(Math.floor(coordA * 0.8), Math.floor(coordB * 0.14)) - 0.5);
        const hairTone = 0.72 + 0.28 * (0.5 + 0.5 * strand) + fine * 0.22;
        const hr = clampByte(17 * hairTone + r0 * 0.28);
        const hg = clampByte(14 * hairTone + g0 * 0.26);
        const hb = clampByte(12 * hairTone + b0 * 0.24);
        const sr = clampByte(Math.min(255, r0 * (1 + (gain[0] - 1) * skinMix)));
        const sg = clampByte(Math.min(255, g0 * (1 + (gain[1] - 1) * skinMix)));
        const sb = clampByte(Math.min(255, b0 * (1 + (gain[2] - 1) * skinMix)));
        albedo.data[i] = clampByte(sr * (1 - hairW) + hr * hairW);
        albedo.data[i + 1] = clampByte(sg * (1 - hairW) + hg * hairW);
        albedo.data[i + 2] = clampByte(sb * (1 - hairW) + hb * hairW);
        normal.data[i] = clampByte(fNormal.data[j] + hairW * Math.cos(coordA * 1.6) * 18);
        normal.data[i + 1] = clampByte(fNormal.data[j + 1] + hairW * Math.sin(coordB * 0.22) * 7);
        normal.data[i + 2] = fNormal.data[j + 2];
        surface.data[i] = 255;
        surface.data[i + 1] = clampByte(152 * (1 - hairW) + (192 + fine * 20) * hairW);
        surface.data[i + 2] = 0;
      } else {
        // Face, facial stubble, brows, ears, neck: matched skin tone + pore micro-bump + zone roughness
        let r = Math.min(255, r0 * (1 + (gain[0] - 1) * skinMix));
        let g = Math.min(255, g0 * (1 + (gain[1] - 1) * skinMix));
        let b = Math.min(255, b0 * (1 + (gain[2] - 1) * skinMix));
        // Clean away occasional bright specular bake flecks inside ear hollows smoothly
        if (lx > 0.36 && lx < 0.64 && ly > 0.35 && ly < 0.65 && lum > 0.78) {
          const drop = smoothstep(0.78, 0.92, lum) * 0.14;
          r *= 1 - drop; g *= 1 - drop * 1.1; b *= 1 - drop * 1.2;
        }
        // Softly feathered stubble grain ONLY inside dark facial hair pixels (not nostril shadows)
        const beardW = smoothstep(0.27, 0.13, lum) * smoothstep(0.28, 0.36, ly) * smoothstep(0.75, 0.66, ly);
        const micro = (hash2(x * 0.9, y * 0.9) - 0.5) * (3.2 + beardW * 12.0);
        albedo.data[i] = clampByte(r + micro);
        albedo.data[i + 1] = clampByte(g + micro * 0.88);
        albedo.data[i + 2] = clampByte(b + micro * 0.78);
        normal.data[i] = fNormal.data[j];
        normal.data[i + 1] = fNormal.data[j + 1];
        normal.data[i + 2] = fNormal.data[j + 2];
        const nBump = 4.2 + beardW * 8.0;
        addBump(i, (hash2(x, y) - 0.5) * nBump, (hash2(x + 7, y + 11) - 0.5) * nBump);
        // Forehead / nose bridge / cheek / lip T-zone gets slight natural lipid glow (~0.40-0.46), beard matte (~0.84)
        const centerFace = smoothstep(0.62, 0.38, Math.hypot((lx - 0.5) * 1.4, (ly - 0.48) * 1.2));
        const baseSkinR = 148 - centerFace * 34;
        surface.data[i] = 255;
        surface.data[i + 1] = clampByte(baseSkinR * skinMix + 215 * (1 - skinMix));
        surface.data[i + 2] = 0;
      }
    } else if ((col === 2 && row === 0) || (col === 0 && row === 1)) {
      // ---- Eyes (Tiles 2,0 and 0,1): keep bottom lash strip intact, crisp sclera & iris on eyeball ----
      if (ly > 0.76) {
        // Keep original scanned eyelash & brow strand texture intact (with slightly deeper contrast)
        albedo.data[i] = clampByte(albedo.data[i] * 0.85);
        albedo.data[i + 1] = clampByte(albedo.data[i + 1] * 0.82);
        albedo.data[i + 2] = clampByte(albedo.data[i + 2] * 0.80);
        surface.data[i] = 255; surface.data[i + 1] = 175; surface.data[i + 2] = 0;
      } else {
        const cx = 0.5015, cy = 0.3957; // exact iris/pupil pole scanned in man_pattern
        const dx = lx - cx, dy = ly - cy;
        const dist = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
        if (dist < 0.048) {
          // Crisp deep pupil
          albedo.data[i] = 2; albedo.data[i + 1] = 2; albedo.data[i + 2] = 3;
          normal.data[i] = 128; normal.data[i + 1] = 128; normal.data[i + 2] = 255;
          surface.data[i] = 255; surface.data[i + 1] = 105; surface.data[i + 2] = 0;
        } else if (dist < 0.138) {
          // Deep warm espresso-brown iris with delicate inner striations & dark limbal outer border
          const tIris = (dist - 0.048) / (0.138 - 0.048);
          const ray = Math.sin(ang * 38 + Math.sin(ang * 7) * 2.2) * 0.5 + 0.5;
          const limbal = 1 - smoothstep(0.62, 1.0, tIris) * 0.76;
          const innerWarm = (1 - smoothstep(0.0, 0.55, tIris)) * 0.20;
          const v = (0.30 + 0.20 * ray + innerWarm) * limbal;
          albedo.data[i] = clampByte(48 * v);
          albedo.data[i + 1] = clampByte(24 * v);
          albedo.data[i + 2] = clampByte(12 * v);
          normal.data[i] = 128; normal.data[i + 1] = 128; normal.data[i + 2] = 255;
          surface.data[i] = 255; surface.data[i + 1] = 112; surface.data[i + 2] = 0;
        } else {
          // Natural human sclera shaded calmly so bright sun doesn't blow out eyeballs white
          const shade = 1 - smoothstep(0.19, 0.44, dist) * 0.34;
          const veinZone = smoothstep(0.24, 0.40, dist);
          const veinWave = Math.max(0, 1 - Math.abs(Math.sin(ang * 14 + Math.sin(dist * 24) * 1.4)) * 22) * veinZone * 0.14;
          albedo.data[i] = clampByte(166 * shade + veinWave * 20);
          albedo.data[i + 1] = clampByte(156 * shade - veinWave * 26);
          albedo.data[i + 2] = clampByte(152 * shade - veinWave * 30);
          normal.data[i] = 128; normal.data[i + 1] = 128; normal.data[i + 2] = 255;
          surface.data[i] = 255; surface.data[i + 1] = 124; surface.data[i + 2] = 0;
        }
      }
    } else if (col === 0 && row === 2) {
      // ---- Tailored Polo Shirt (Tile 0,2): crisp cotton piqué weave, clamped UV-border normals (zero seam sparkles!) ----
      let nx = (normal.data[i] - 128) / 127;
      let ny = (normal.data[i + 1] - 128) / 127;
      let nz = (normal.data[i + 2] - 128) / 127;
      // Sanitize UV-island padding borders where raw normal baker exported extreme sideways vectors
      const magXY = Math.hypot(nx, ny);
      if (nz < 0.45 || magXY > 0.72) {
        const s = 0.35 / (magXY || 1);
        nx *= s; ny *= s; nz = Math.sqrt(Math.max(0.25, 1 - nx * nx - ny * ny));
        normal.data[i] = clampByte(128 + nx * 127);
        normal.data[i + 1] = clampByte(128 + ny * 127);
        normal.data[i + 2] = clampByte(128 + nz * 127);
      }
      const fold = 0.80 + 0.22 * nz + ny * 0.08;
      const cx = Math.floor(x * 0.9), cy = Math.floor(y * 0.9);
      const pique = ((cx + (cy & 1)) & 1) ? 0.045 : -0.045;
      const thread = Math.sin(x * 2.1) * Math.sin(y * 2.1) * 0.025;
      const shade = fold + pique + thread + (hash2(x, y) - 0.5) * 0.02;
      albedo.data[i] = clampByte(SHIRT[0] * shade);
      albedo.data[i + 1] = clampByte(SHIRT[1] * shade);
      albedo.data[i + 2] = clampByte(SHIRT[2] * shade);
      addBump(i, Math.cos(x * 2.1) * 7.5, Math.sin(y * 2.1) * 7.5);
      surface.data[i] = 255;
      surface.data[i + 1] = clampByte(228 + pique * 90);
      surface.data[i + 2] = 0;
    } else if (col === 1 && row === 1) {
      // ---- Indigo Denim Jeans (Tile 1,1): crisp 45-deg twill weave + fold AO ----
      // Sample cleanly away from extreme edge UV stretch if near very bottom strip
      const twill = Math.sin((x + y) * 1.95) * 0.5 + 0.5;
      const weave = (twill - 0.5) * 8.5 + (hash2(x, y) - 0.5) * 4.0;
      const R = albedo.data[i], G = albedo.data[i + 1], B = albedo.data[i + 2];
      // Desaturate any stray edge noise & darken slightly to crisp indigo wash
      albedo.data[i] = clampByte(R * 0.58 + weave * .8);
      albedo.data[i + 1] = clampByte(G * 0.60 + weave * .8);
      albedo.data[i + 2] = clampByte(B * 0.68 + weave * .9);
      addBump(i, Math.cos((x + y) * 1.95) * 8.0, Math.cos((x + y) * 1.95) * 8.0);
      surface.data[i] = 255;
      surface.data[i + 1] = clampByte(216 + (twill - 0.5) * 18);
      surface.data[i + 2] = 0;
    } else if (col === 2 && row === 1) {
      // ---- Leather & Rubber Sneakers (Tile 2,1): crisp pebble leather grain vs matte rubber sole ----
      const R = albedo.data[i], G = albedo.data[i + 1], B = albedo.data[i + 2];
      const lum = (R + G + B) / 765;
      const isSole = lum > 0.72;
      if (isSole) {
        // Off-white rubber sole (realistic warm white instead of blown out 255)
        const rubberGrain = (hash2(x * 0.8, y * 0.8) - 0.5) * 5;
        albedo.data[i] = clampByte(222 + rubberGrain);
        albedo.data[i + 1] = clampByte(220 + rubberGrain);
        albedo.data[i + 2] = clampByte(214 + rubberGrain);
        addBump(i, rubberGrain * 1.2, rubberGrain * 1.2);
        surface.data[i] = 255; surface.data[i + 1] = 212; surface.data[i + 2] = 0;
      } else {
        // Rich dark cognac-brown pebbled leather sneaker upper
        const grain = Math.sin(x * 1.8) * Math.sin(y * 1.8) * 5 + (hash2(x * 0.7, y * 0.7) - 0.5) * 8;
        albedo.data[i] = clampByte(R * 0.86 + grain);
        albedo.data[i + 1] = clampByte(G * 0.82 + grain * 0.85);
        albedo.data[i + 2] = clampByte(B * 0.78 + grain * 0.7);
        addBump(i, Math.cos(x * 1.8) * 10 + (hash2(x, y) - 0.5) * 6, Math.cos(y * 1.8) * 10 + (hash2(x + 3, y) - 0.5) * 6);
        surface.data[i] = 255; surface.data[i + 1] = clampByte(116 + grain * 1.5); surface.data[i + 2] = 0;
      }
    }
  }
}

// Hand islands in the man_pattern skin tile. Coordinates run from the
// nail centre toward the knuckle, in pixels at the native 683px tile size.
function nail(x, y, dx, dy, width, length) {
  const len = Math.hypot(dx, dy);
  for (let j = -8; j <= 22; j++) for (let i = -22; i <= 22; i++) {
    const o = ((y + j) * ATLAS + x + i) * 4;
    const u = (i * dy - j * dx) / len / width;
    const v = (i * dx + j * dy) / len;
    const r = Math.hypot(u, v / length);
    const bed = 1 - smoothstep(.72, 1.12, r);
    const rim = Math.exp(-(((r - 1.1) * 4) ** 2));
    const edge = bed * (1 - smoothstep(-.85, -.5, v / length));
    const fold = Math.abs(u) < 1.1 ? Math.exp(-(((v - 2.2 * length + .7 * u * u) / .86) ** 2)) : 0;
    const shade = 28 * edge - 19 * rim - 23 * fold;
    for (let c = 0; c < 3; c++) albedo.data[o+c] = clampByte(albedo.data[o+c] + shade + bed * (c === 0 ? 28 : 19));
    surface.data[o+1] = clampByte(surface.data[o+1] - 62 * bed);
  }
}
nail(101, 431, -2, 5, 3.7, 4.6);
nail(57, 408, 1, 5, 2.8, 3.9);
nail(30, 415, 3, 4, 2.9, 4);
nail(25, 428, 4, 5, 2.9, 3.9);
nail(18, 450, 5, 3, 2.1, 3);
nail(407, 142, 2, 5, 3.7, 4.6);
nail(451, 119, -1, 5, 2.8, 3.9);
nail(478, 127, -3, 4, 2.9, 4);
nail(483, 138, -4, 5, 2.9, 3.9);
nail(490, 161, -5, 3, 2.1, 3);

// Shallow flexion creases on the two mirrored palms.
for (const left of [false, true]) {
  for (let y = 30; y < 79; y++) for (let x = 37; x < 78; x++) {
    const o = ((left ? y : y + 300) * ATLAS + (left ? 526 - x : x)) * 4;
    const fade = smoothstep(37, 45, x) * (1 - smoothstep(68, 78, x));
    const crease = (v) => Math.exp(-((v / 1.15) ** 2));
    const shade = .4 * fade * (24 * crease(y - 59 - .01 * (x - 43) ** 2) +
      18 * crease(y - 51 + .32 * (x - 56)) + 19 * crease(x - 62 - .021 * (y - 47) ** 2));
    for (let k = 0; k < 3; k++) albedo.data[o+k] = clampByte(albedo.data[o+k] - shade);
  }
}

// ---------- Mesh enhancement: weld crown seams, precompute vertex tangents ----------
const mesh = body.getRoot().listMeshes()[0];
const srcPrim = mesh.listPrimitives()[0];
const posAcc = srcPrim.getAttribute('POSITION');
const normAcc = srcPrim.getAttribute('NORMAL');
const uvAcc = srcPrim.getAttribute('TEXCOORD_0');
const idxAcc = srcPrim.getIndices();

// A trim figure: the scan has a belly that stands out further than the chest. Everything he wears follows.
for (let i = 0; i < posAcc.getCount(); i++) {
  const [x, y, z] = posAcc.getElement(i, []);
  if (Math.abs(x) > .24) continue;
  const waist = smoothstep(.80, .95, y) * (1 - smoothstep(1.06, 1.22, y)), chest = smoothstep(1.16, 1.27, y) * (1 - smoothstep(1.36, 1.44, y));
  posAcc.setElement(i, [x * (1 - .055 * waist + .035 * chest), y, z > 0 ? z * (1 - .24 * waist + .05 * chest) : z]);
}

// The navy trim of the shirt, found by where each texel lies on the body.
{
  const at = [[], [], []], uv = [[], [], []];
  for (let t = 0; t < idxAcc.getCount(); t += 3) {
    for (let k = 0; k < 3; k++) { const v = idxAcc.getScalar(t + k); posAcc.getElement(v, at[k]); uvAcc.getElement(v, uv[k]); }
    if (uv.some(([u, v]) => u > 1 / 3 || v < 2 / 3)) continue;
    const [A, B, C] = uv.map(([u, v]) => [u * ATLAS, v * ATLAS]), area = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
    if (!area) continue;
    for (let y = Math.floor(Math.min(A[1], B[1], C[1])) - 2; y <= Math.max(A[1], B[1], C[1]) + 2; y++) for (let x = Math.floor(Math.min(A[0], B[0], C[0])) - 2; x <= Math.max(A[0], B[0], C[0]) + 2; x++) {
      if (x < 0 || x >= T || y < 2 * T || y >= ATLAS) continue;
      const b = ((x - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (y - A[1])) / area, c = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / area, a = 1 - b - c;
      if (Math.min(a, b, c) < -.12) continue;
      const [px, py, pz] = [0, 1, 2].map((k) => a * at[0][k] + b * at[1][k] + c * at[2][k]), ax = Math.abs(px);
      const cuff = ax > .297 || (ax > .284 && ax < .289);
      const placket = pz > .02 && py > 1.31 && py < 1.46 && ax > .014 && ax < .0175;
      const button = pz > .02 && [1.34, 1.385, 1.43].some((v) => Math.hypot(px, py - v) < .0052);
      if (!cuff && !placket && !button) continue;
      const i = (y * ATLAS + x) * 4;
      if (albedo.data[i + 3] === 254) continue;   // painted already by the triangle beside it
      const shade = albedo.data[i + 1] / SHIRT[1];
      for (let k = 0; k < 3; k++) albedo.data[i + k] = clampByte(TRIM[k] * shade);
      albedo.data[i + 3] = 254;
    }
  }
}

// Weld vertex normals across split UV seams on head / hair (removes angular polygon crest above brow)
{
  const posCount = posAcc.getCount();
  const posArr = new Float32Array(posCount * 3);
  const normArr = new Float32Array(posCount * 3);
  for (let i = 0; i < posCount; i++) {
    const p = posAcc.getElement(i, [0, 0, 0]);
    const n = normAcc.getElement(i, [0, 0, 0]);
    posArr.set(p, i * 3);
    normArr.set(n, i * 3);
  }
  const byPos = new Map();
  for (let i = 0; i < posCount; i++) {
    if (posArr[i * 3 + 1] < 1.50) continue; // head & hair only
    const key = `${Math.round(posArr[i * 3] * 5000)},${Math.round(posArr[i * 3 + 1] * 5000)},${Math.round(posArr[i * 3 + 2] * 5000)}`;
    let g = byPos.get(key);
    if (!g) byPos.set(key, g = []);
    g.push(i);
  }
  for (const g of byPos.values()) {
    if (g.length < 2) continue;
    let nx = 0, ny = 0, nz = 0;
    for (const i of g) { nx += normArr[i * 3]; ny += normArr[i * 3 + 1]; nz += normArr[i * 3 + 2]; }
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    for (const i of g) {
      // Only weld vertices whose original normals weren't opposite (keeps eyelid / ear folds intact)
      if (normArr[i * 3] * nx + normArr[i * 3 + 1] * ny + normArr[i * 3 + 2] * nz > 0.35) {
        normArr[i * 3] = nx; normArr[i * 3 + 1] = ny; normArr[i * 3 + 2] = nz;
      }
    }
  }
  for (let i = 0; i < posCount; i++) normAcc.setElement(i, [normArr[i * 3], normArr[i * 3 + 1], normArr[i * 3 + 2]]);
}

// Precompute smooth orthonormal vertex tangents (VEC4) across all indexed triangles
{
  const nVerts = posAcc.getCount();
  const tan1 = new Float32Array(nVerts * 3);
  const tan2 = new Float32Array(nVerts * 3);
  const pA = [0, 0, 0], pB = [0, 0, 0], pC = [0, 0, 0];
  const uA = [0, 0], uB = [0, 0], uC = [0, 0];
  const nCount = idxAcc.getCount();
  for (let t = 0; t < nCount; t += 3) {
    const ia = idxAcc.getScalar(t), ib = idxAcc.getScalar(t + 1), ic = idxAcc.getScalar(t + 2);
    posAcc.getElement(ia, pA); posAcc.getElement(ib, pB); posAcc.getElement(ic, pC);
    uvAcc.getElement(ia, uA); uvAcc.getElement(ib, uB); uvAcc.getElement(ic, uC);
    const x1 = pB[0] - pA[0], x2 = pC[0] - pA[0];
    const y1 = pB[1] - pA[1], y2 = pC[1] - pA[1];
    const z1 = pB[2] - pA[2], z2 = pC[2] - pA[2];
    const s1 = uB[0] - uA[0], s2 = uC[0] - uA[0];
    const t1 = uB[1] - uA[1], t2 = uC[1] - uA[1];
    const denom = s1 * t2 - s2 * t1;
    if (Math.abs(denom) < 1e-10) continue;
    const r = 1 / denom;
    const sx = (t2 * x1 - t1 * x2) * r, sy = (t2 * y1 - t1 * y2) * r, sz = (t2 * z1 - t1 * z2) * r;
    const tx = (s1 * x2 - s2 * x1) * r, ty = (s1 * y2 - s2 * y1) * r, tz = (s1 * z2 - s2 * z1) * r;
    for (const idx of [ia, ib, ic]) {
      tan1[idx * 3] += sx; tan1[idx * 3 + 1] += sy; tan1[idx * 3 + 2] += sz;
      tan2[idx * 3] += tx; tan2[idx * 3 + 1] += ty; tan2[idx * 3 + 2] += tz;
    }
  }
  const tangents = new Float32Array(nVerts * 4), nV = [0, 0, 0];
  for (let i = 0; i < nVerts; i++) {
    normAcc.getElement(i, nV);
    const nx = nV[0], ny = nV[1], nz = nV[2];
    const tx = tan1[i * 3], ty = tan1[i * 3 + 1], tz = tan1[i * 3 + 2];
    const dot = nx * tx + ny * ty + nz * tz;
    let ox = tx - nx * dot, oy = ty - ny * dot, oz = tz - nz * dot;
    const l = Math.hypot(ox, oy, oz);
    if (l > 1e-6) { ox /= l; oy /= l; oz /= l; } else { ox = 1; oy = 0; oz = 0; }
    const cx = ny * tz - nz * ty, cy = nz * tx - nx * tz, cz = nx * ty - ny * tx;
    const w = (cx * tan2[i * 3] + cy * tan2[i * 3 + 1] + cz * tan2[i * 3 + 2]) < 0 ? -1 : 1;
    tangents[i * 4] = ox; tangents[i * 4 + 1] = oy; tangents[i * 4 + 2] = oz; tangents[i * 4 + 3] = w;
  }
  const tanAcc = body.createAccessor('hero_tangents').setType('VEC4').setArray(tangents).setBuffer(posAcc.getBuffer());
  srcPrim.setAttribute('TANGENT', tanAcc);
}

const encode = (img, quality) => sharp(img.data, { raw: { width: img.w, height: img.h, channels: 4 } }).removeAlpha().webp({ quality }).toBuffer();
tex(body, 'Albedo').setImage(await encode(albedo, 90));
tex(body, 'Normal').setImage(await encode(normal, 92));
tex(body, 'Surface').setImage(await encode(surface, 90));
for (const m of body.getRoot().listMaterials()) m.setRoughnessFactor(1).setMetallicFactor(0);
fs.writeFileSync(path.join(CROWD, 'hero.glb'), await io.writeBinary(body));
console.log('hero.glb', fs.statSync(path.join(CROWD, 'hero.glb')).size, 'bytes; skin gain', gain.map((g) => g.toFixed(2)).join(' '));
