import { drawPatrolMarkers } from '../../ui/hud.js';
import { SpatialGrid } from '../../realmap/city.js';
import { CW_IN, CW_OUT } from '../../realmap/data.js';
import { streetWidth } from '../../realmap/network.js';

// Build the static raster and spatial indexes once per world. The HUD calls
// drawMinimap each frame with the current heading, position and traffic.
export function installMinimap(W, { osm, river, allB, streets, links, RB, cws, index, ghatZones }) {
  const mapCanvas = document.createElement('canvas');
  let landCells;
  {
    // land raster as an image whose pixel x axis = world x (north) and y axis = world z (east)
    const Lw = osm.land.w,
      Lh = osm.land.h,
      src = osm.land.img.data;
    mapCanvas.width = Lh;
    mapCanvas.height = Lw;
    const g = mapCanvas.getContext('2d'),
      id = g.createImageData(Lh, Lw);
    const COLS = [
      [43, 43, 48],
      [22, 56, 74],
      [120, 108, 82],
      [44, 64, 44],
      [47, 90, 44],
      [70, 96, 52],
      [52, 70, 44],
      [56, 56, 60],
      [46, 62, 46],
    ];
    for (let r = 0; r < Lh; r++)
      for (let cI = 0; cI < Lw; cI++) {
        const cls = src[r * Lw + cI],
          col = COLS[cls] || COLS[0];
        const px = Lh - 1 - r,
          py = cI,
          o = (py * Lh + px) * 4;
        id.data[o] = col[0];
        id.data[o + 1] = col[1];
        id.data[o + 2] = col[2];
        id.data[o + 3] = 255;
      }
    g.putImageData(id, 0, 0);
    river.paintMinimap(g, osm.land); // [real-river]
    landCells = new Uint32Array(g.getImageData(0, 0, Lh, Lw).data.buffer);
  }
  // The land cells are as wide as a road, so a river bank drawn from them is a staircase. Around the player they
  // are redrawn finer: every colour is blurred by itself, and each fine pixel takes the one that weighs most there.
  const FINE = 6,
    CELLS = Math.ceil(490 / osm.land.cell),
    SIDE = CELLS * FINE,
    PAD = 3,
    ROW = CELLS + PAD * 2,
    near = document.createElement('canvas'),
    nearAt = { x: Infinity, z: Infinity, i: 0, j: 0 };
  near.width = near.height = SIDE;
  const picture = near.getContext('2d').createImageData(SIDE, SIDE),
    pixels = new Uint32Array(picture.data.buffer),
    weights = new Float32Array(SIDE * SIDE),
    cells = new Uint32Array(ROW * ROW),
    rows = new Float32Array(ROW * ROW),
    share = new Float32Array(ROW * ROW);
  function drawNear(px, pz) {
    const { cell, x0, z0, w: Lw, h: Lh } = osm.land;
    nearAt.x = px;
    nearAt.z = pz;
    nearAt.i = Math.round((px - x0) / cell - CELLS / 2);
    nearAt.j = Math.round((pz - z0) / cell - CELLS / 2);
    for (let j = 0, o = 0; j < ROW; j++)
      for (let i = 0; i < ROW; i++, o++) {
        const ci = nearAt.i + i - PAD,
          cj = nearAt.j + j - PAD;
        cells[o] = ci < 0 || cj < 0 || ci >= Lh || cj >= Lw ? 0xff302b2b : landCells[cj * Lh + ci];
      }
    weights.fill(0);
    for (const colour of new Set(cells)) {
      const has = (o) => cells[o] === colour;
      rows.fill(0);
      share.fill(0);
      for (let j = 1; j < ROW - 1; j++)
        for (let i = 1; i < ROW - 1; i++) {
          const o = j * ROW + i;
          if (!has(o)) continue;
          // a stream one cell wide would drown in its banks: it counts for more
          const l = has(o - 1),
            r = has(o + 1),
            u = has(o - ROW),
            d = has(o + ROW);
          const thin = !((u && ((l && has(o - ROW - 1)) || (r && has(o - ROW + 1)))) || (d && ((l && has(o + ROW - 1)) || (r && has(o + ROW + 1)))));
          const w = thin ? 0.14 : 1 / 16;
          rows[o] += w * 6;
          rows[o - 1] += w * 4;
          rows[o + 1] += w * 4;
          if (i > 1) rows[o - 2] += w;
          if (i < ROW - 2) rows[o + 2] += w;
        }
      for (let o = ROW * 2; o < ROW * (ROW - 2); o++)
        share[o] = (rows[o - ROW * 2] + rows[o + ROW * 2] + (rows[o - ROW] + rows[o + ROW]) * 4 + rows[o] * 6) / 16;
      // between four neighbouring cells the share is blended; most of the map has one colour there
      for (let j = PAD - 1; j < PAD + CELLS; j++)
        for (let i = PAD - 1; i < PAD + CELLS; i++) {
          const o = j * ROW + i,
            a = share[o],
            b = share[o + 1],
            c = share[o + ROW],
            d = share[o + ROW + 1];
          if (a + b + c + d === 0) continue;
          const left = (i - PAD) * FINE + FINE / 2,
            top = (j - PAD) * FINE + FINE / 2;
          for (let y = Math.max(0, top); y < Math.min(SIDE, top + FINE); y++) {
            const fy = (y - top + 0.5) / FINE;
            for (let x = Math.max(0, left); x < Math.min(SIDE, left + FINE); x++) {
              const fx = (x - left + 0.5) / FINE,
                w = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy,
                k = y * SIDE + x;
              if (w > weights[k]) {
                weights[k] = w;
                pixels[k] = colour;
              }
            }
          }
        }
    }
    near.getContext('2d').putImageData(picture, 0, 0);
  }
  const bGrid = new SpatialGrid(100);
  for (const b of allB) {
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const [x, z] of b.pts) {
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      z0 = Math.min(z0, z);
      z1 = Math.max(z1, z);
    }
    bGrid.addBox(x0, z0, x1, z1, b);
  }
  const sGrid = new SpatialGrid(100);
  for (const s of streets)
    for (let i = 0; i + 1 < s.pts.length; i++) {
      const [ax, az] = s.pts[i],
        [bx, bz] = s.pts[i + 1];
      sGrid.addBox(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), [
        ax,
        az,
        bx,
        bz,
        streetWidth(s),
      ]);
    }
  const mappedRoads = new SpatialGrid(100);
  for (const l of [...links, ...RB.decks])
    for (let i = 1; i < l.p.length; i++) {
      const [ax, az] = l.p[i - 1],
        [bx, bz] = l.p[i];
      mappedRoads.addBox(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), [
        ax,
        az,
        bx,
        bz,
        l.hw * 2,
      ]);
    }
  const mapByWidth = new Map(),
    mapSeen = new Set(),
    mapQuery = {};
  let nameTurned = false;
  W.drawMinimap = (g, S, px, pz, heading, traffic, parked) => {
    const sc = 0.6;
    g.save();
    g.clearRect(0, 0, S, S);
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#2b2b30';
    g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    g.rotate(heading);
    g.scale(-sc, -sc);
    g.translate(-px, -pz);
    g.imageSmoothingEnabled = true;
    if (Math.max(Math.abs(px - nearAt.x), Math.abs(pz - nearAt.z)) > 50) drawNear(px, pz);
    const { x0, z0, cell } = osm.land;
    g.drawImage(near, x0 + nearAt.i * cell, z0 + nearAt.j * cell, CELLS * cell, CELLS * cell);
    // one path per street width and one for all buildings: a stroke or fill per segment was most of the cost
    const reach = S / 2 / sc + 14;
    g.strokeStyle = '#666b75';
    g.lineCap = 'round';
    for (const list of mapByWidth.values()) list.length = 0;
    mapSeen.clear();
    for (const seg of sGrid.around(px, pz, reach, mapSeen)) {
      if (!mapByWidth.has(seg[4])) mapByWidth.set(seg[4], []);
      mapByWidth.get(seg[4]).push(seg);
    }
    mapByWidth.forEach((list, width) => {
      if (!list.length) return;
      g.lineWidth = width;
      g.beginPath();
      for (const [ax, az, bx, bz] of list) {
        g.moveTo(ax, az);
        g.lineTo(bx, bz);
      }
      g.stroke();
    });
    g.fillStyle = '#3c3a40';
    g.beginPath();
    mapSeen.clear();
    if (W.overview) {
      const r = W.overview.records;
      for (const i of W.overview.near(px, pz, reach, mapSeen)) {
        g.rect(r[i] / 10, r[i + 1] / 10, (r[i + 2] - r[i]) / 10, (r[i + 3] - r[i + 1]) / 10);
      }
    } else
      for (const b of bGrid.around(px, pz, reach, mapSeen)) {
        const pts = b.pts;
        g.moveTo(pts[0][0], pts[0][1]);
        for (let k = 1; k < pts.length; k++) g.lineTo(pts[k][0], pts[k][1]);
        g.closePath();
      }
    g.fill();
    g.strokeStyle = '#a4abb6';
    g.lineWidth = CW_OUT - CW_IN;
    for (let ci = 0; ci < cws.length; ci++) {
      const c = cws[ci],
        r = index.query(px, pz, 400, ci, mapQuery);
      if (!r) continue;
      g.beginPath();
      for (let i = Math.max(0, r.i - 120), k = 0; i < Math.min(c.n, r.i + 120); i++, k++) {
        const off = (CW_IN + CW_OUT) / 2;
        const x = c.x[i] + c.nx[i] * off,
          z = c.z[i] + c.nz[i] * off;
        k ? g.lineTo(x, z) : g.moveTo(x, z);
      }
      g.stroke();
    }
    g.strokeStyle = '#8b929d';
    mapSeen.clear();
    for (const [ax, az, bx, bz, width] of mappedRoads.around(px, pz, reach, mapSeen)) {
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(ax, az);
      g.lineTo(bx, bz);
      g.stroke();
    }
    g.fillStyle = '#c9ab80';
    for (const gz of ghatZones) {
      g.beginPath();
      g.arc(gz.ex, gz.ez, 12, 0, Math.PI * 2);
      g.fill();
    }
    if (traffic)
      for (const v of traffic.vehicles) {
        if (!v.active || Math.abs(v.z - pz) > 320 || Math.abs(v.x - px) > 320) continue;
        g.fillStyle =
          v.type === 'bike' ? '#c9d3e0' : v.type === 'bus' || v.type === 'truck' ? '#f0b040' : '#e8e8e8';
        g.fillRect(v.x - 1, v.z - 2, 2, 4);
      }
    g.fillStyle = '#58c4ff';
    for (const p of parked || []) g.fillRect(p.x - 1.2, p.z - 2.2, 2.4, 4.4);
    drawPatrolMarkers(g, traffic?.patrols, traffic?.age);
    g.restore();
    g.save();
    g.translate(S / 2, S / 2);
    // what the camera looks at, then the player
    const sight = g.createRadialGradient(0, 0, 4, 0, 0, 46);
    sight.addColorStop(0, 'rgba(255,255,255,.42)');
    sight.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sight;
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 46, -Math.PI / 2 - 0.46, -Math.PI / 2 + 0.46);
    g.closePath();
    g.fill();
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#000';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -9);
    g.lineTo(6, 7);
    g.lineTo(0, 3);
    g.lineTo(-6, 7);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    // north marker (the Ganga is to the north)
    g.save();
    g.translate(S / 2, S / 2);
    g.rotate(heading - Math.PI / 2);
    g.translate(0, -S / 2 + 14);
    // in the lower half the words would stand on their heads; the wide margin keeps them still along the river road
    if (nameTurned ? Math.sin(heading) > 0.3 : Math.sin(heading) < -0.5) nameTurned = !nameTurned;
    if (nameTurned) g.rotate(Math.PI);
    g.fillStyle = '#7fd0ff';
    g.font = '600 11px Hind, system-ui';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('N · GANGA', 0, 1);
    g.restore();
  };
}
