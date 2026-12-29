// Where the police stations of the game stand: node tools/osm/place-police-stations.mjs
// The points are the mapped ones (OpenStreetMap, ODbL; Overture Maps places, CDLA-Permissive-2.0). For each of them this
// looks for the nearest plot that opens on a street, leaves every carriageway free and takes the fewest houses, and
// writes src/realmap/police-plots.js. Run it again after the streets or the houses of the city were baked anew.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { launch, openPage, ROOT } from '../headless.mjs';
import { cityFrame } from '../../src/locations/geography.js';

const STATIONS = [   // id, name, Hindi name, lat, lon, source ('near': no mapped point, only an address)
  ['kotwali', 'Kotwali', 'कोतवाली', 25.61091, 85.13425, 'overture'],
  ['gandhi-maidan', 'Gandhi Maidan', 'गांधी मैदान', 25.615637, 85.148475, 'osm'],
  ['pirbahore', 'Pirbahore', 'पीरबहोर', 25.619931, 85.15543, 'osm'],
  ['kadamkuan', 'Kadamkuan', 'कदमकुआँ', 25.60694, 85.168024, 'osm'],
  ['kankarbagh', 'Kankarbagh', 'कंकड़बाग', 25.598358, 85.155974, 'osm'],
  ['patrakar-nagar', 'Patrakar Nagar', 'पत्रकार नगर', 25.589719, 85.159813, 'osm'],
  ['agam-kuan', 'Agam Kuan', 'अगमकुआँ', 25.589705, 85.169508, 'osm'],
  ['bahadurpur', 'Bahadurpur', 'बहादुरपुर', 25.606182, 85.175865, 'overture'],
  ['sultanganj', 'Sultanganj', 'सुल्तानगंज', 25.61595, 85.18235, 'overture'],
  ['khajekalan', 'Khajekalan', 'खाजेकलाँ', 25.59996, 85.222175, 'overture'],
  ['chowk', 'Patna City Chowk', 'पटना सिटी चौक', 25.597, 85.232468, 'overture'],
  ['malsalami', 'Malsalami', 'मालसलामी', 25.588306, 85.237885, 'overture'],
  ['mehdiganj', 'Mehdiganj', 'मेहदीगंज', 25.589216, 85.207436, 'overture'],
  ['bypass', 'Bypass', 'बाईपास', 25.580595, 85.220749, 'overture'],
  ['ram-krishna-nagar', 'Ram Krishna Nagar', 'रामकृष्ण नगर', 25.57918, 85.143478, 'overture'],
  ['jakkanpur', 'Jakkanpur', 'जक्कनपुर', 25.595173, 85.136406, 'overture'],
  ['gardanibagh', 'Gardanibagh', 'गर्दनीबाग', 25.595648, 85.117401, 'overture'],
  ['sachivalaya', 'Sachivalaya', 'सचिवालय', 25.59968, 85.12218, 'overture'],
  ['shastri-nagar', 'Shastri Nagar', 'शास्त्री नगर', 25.609278, 85.096573, 'overture'],
  ['sk-puri', 'Sri Krishna Puri', 'श्रीकृष्णापुरी', 25.618831, 85.109695, 'osm'],
  ['buddha-colony', 'Buddha Colony', 'बुद्धा कॉलोनी', 25.623434, 85.125937, 'near'],
  ['patliputra', 'Patliputra', 'पाटलिपुत्र', 25.629579, 85.101616, 'osm'],
  ['nehru-nagar', 'Nehru Nagar', 'नेहरू नगर', 25.627351, 85.114366, 'osm'],
  ['rajiv-nagar', 'Rajiv Nagar', 'राजीव नगर', 25.6269, 85.084778, 'overture'],
  ['digha', 'Digha', 'दीघा', 25.647118, 85.081218, 'osm'],
  ['beur', 'Beur', 'बेउर', 25.572847, 85.097681, 'osm'],
  ['phulwari', 'Phulwari Sharif', 'फुलवारी शरीफ', 25.576517, 85.068169, 'overture'],
  ['danapur', 'Danapur', 'दानापुर', 25.638729, 85.049438, 'overture'],
  ['khagaul', 'Khagaul', 'खगौल', 25.578068, 85.047425, 'osm'],
].map(([id, n, hi, lat, lon, src]) => ({ id, n, hi, src, ...cityFrame.project(lat, lon) }));

// every house within reach of a station, from the tiles the game loads
const base = ROOT + '/assets/osm/', files = new Map();
for (const folder of ['chunks', 'city/buildings'])
  for (const { x, z, buildings } of JSON.parse(fs.readFileSync(`${base}${folder}/index.json`)).tiles) files.set(x + ':' + z, buildings && `${base}${folder}/${buildings}`);
for (const s of STATIONS) {
  s.houses = [];
  for (let i = Math.floor((s.x - 200) / 500); i <= Math.floor((s.x + 200) / 500); i++) for (let j = Math.floor((s.z - 200) / 500); j <= Math.floor((s.z + 200) / 500); j++) {
    const file = files.get(i + ':' + j);
    if (file) for (const b of JSON.parse(gunzipSync(fs.readFileSync(file)))) if (Math.hypot(b.pts[0][0] - s.x, b.pts[0][1] - s.z) < 240) s.houses.push({ pts: b.pts, name: b.name });
  }
}

const { browser, context } = await launch({ width: 640, height: 360 });
const { page } = await openPage(context, '?capture&q=low&map=real');
await page.waitForFunction(() => window.__game?.world?.streets, null, { timeout: 180000 });
const plots = await page.evaluate(async (stations) => {
  const W = __game.world, { streetWidth, streetFootpath } = await import('/src/realmap/network.js');
  const within = (pts, x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [a, b] = pts[i], [e, f] = pts[j]; if ((b > z) !== (f > z) && x < (e - a) * (z - b) / (f - b) + a) c = !c; } return c; };
  const area = (p) => Math.abs(p.reduce((s, [a, b], i) => { const [e, f] = p[(i + 1) % p.length]; return s + a * f - e * b; }, 0) / 2);
  const mean = (p) => p.reduce(([x, z], [a, b]) => [x + a / p.length, z + b / p.length], [0, 0]);
  return stations.map((s) => {
    let best = null, tried = 0;
    const houses = s.houses.map((h) => ({ ...h, area: area(h.pts), at: mean(h.pts) }));
    for (const st of W.streets) {
      if (st.br || st.cls > 5) continue;
      const half = streetWidth(st) / 2 + streetFootpath(st);
      for (let i = 1; i < st.pts.length; i++) {
        const [ax, az] = st.pts[i - 1], [bx, bz] = st.pts[i], len = Math.hypot(bx - ax, bz - az);
        if (len < 6 || Math.min(ax, bx) > s.x + 170 || Math.max(ax, bx) < s.x - 170 || Math.min(az, bz) > s.z + 170 || Math.max(az, bz) < s.z - 170) continue;
        const tx = (bx - ax) / len, tz = (bz - az) / len;
        for (const side of [1, -1]) for (let d = 3; d < len - 2; d += 2) {
          const ox = -tz * side, oz = tx * side, px = ax + tx * d, pz = az + tz * d;   // o: from the street into the plot
          for (const w of [22, 18, 15]) for (const back of [.6, 2.2]) {
            const depth = w > 20 ? 20 : 17, gx = px + ox * (half + back), gz = pz + oz * (half + back);   // the middle of the gate
            const cx = gx + ox * depth / 2, cz = gz + oz * depth / 2, far = Math.hypot(cx - s.x, cz - s.z);
            const small = (22 - w) * 1.6 + back;
            let cost = far + small + (st.cls >= 4 ? 8 : 0) + (streetWidth(st) < 5 ? 14 : 0);
            if (far > 150 || best && cost >= best.cost) continue;
            tried++;
            const at = (a, b) => [gx + tx * a + ox * b, gz + tz * a + oz * b];
            let ok = true; const y = W.terrainAt(gx, gz);
            for (let a = -w / 2 - .4; a <= w / 2 + .5 && ok; a += 1.4) for (let b = -.2; b <= depth + .5; b += 1.4) {
              const [x, z] = at(a, b);
              if (W.streetCls(x, z, .3) >= 0 || W.overheadAt?.(x, z) != null || W.waterDepth(x, z, y) > .05 || Math.abs(W.terrainAt(x, z) - y) > .5 || W.pedestrianRoadAt?.(x, z, W.terrainAt(x, z))) { ok = false; break; }
            }
            if (!ok) continue;
            const clear = [];
            for (const h of houses) {
              if (Math.hypot(h.at[0] - cx, h.at[1] - cz) > 90) continue;
              let hit = h.pts.some(([x, z]) => { const a = (x - gx) * tx + (z - gz) * tz, b = (x - gx) * ox + (z - gz) * oz; return Math.abs(a) < w / 2 + .5 && b > -.5 && b < depth + .5; });
              for (let a = -w / 2; a <= w / 2 && !hit; a += 1.5) for (let b = 0; b <= depth; b += 1.5) if (within(h.pts, ...at(a, b))) { hit = true; break; }
              if (!hit) continue;
              if (h.name && !/thana|police/i.test(h.name) || h.area > 900) { ok = false; break; }
              // a house on the mapped point itself is the station: it gives way for nothing
              cost += within(h.pts, s.x, s.z) || /thana|police/i.test(h.name || '') ? 0 : 3 + h.area * .07;
              clear.push(h);
            }
            if (!ok || best && cost >= best.cost) continue;
            best = { cost, x: gx, z: gz, yaw: Math.atan2(-ox, -oz), w, depth, far, street: st.name || '', cls: st.cls, clear: clear.map((h) => [h.at[0], h.at[1], Math.round(h.area), Math.max(...h.pts.map(([x, z]) => Math.hypot(x - h.at[0], z - h.at[1])))]) };
          }
        }
      }
    }
    return { id: s.id, tried, best };
  });
}, STATIONS);
await browser.close();

const r1 = (v) => +v.toFixed(1), rows = [];
for (const { id, best } of plots) {
  const s = STATIONS.find((q) => q.id === id);
  if (!best) { console.log(id.padEnd(18), 'NO PLOT', Math.round(s.x), Math.round(s.z), s.houses.length + ' houses near'); continue; }
  console.log(id.padEnd(18), `${best.far.toFixed(0)} m off`.padEnd(9), `w${best.w}`, 'cost', best.cost.toFixed(0), 'clears', best.clear.length, JSON.stringify(best.clear.map((c) => c[2])), 'on', best.street || 'lane', 'cls', best.cls);
  rows.push(`  { id: '${id}', n: '${s.n}', hi: '${s.hi}', x: ${r1(best.x)}, z: ${r1(best.z)}, yaw: ${+best.yaw.toFixed(4)}, w: ${best.w}, d: ${best.depth}, src: '${s.src}', clear: ${JSON.stringify(best.clear.map((c) => [r1(c[0]), r1(c[1]), r1(c[3])]))} },`);
}
fs.writeFileSync(ROOT + '/src/realmap/police-plots.js', `// Made by tools/osm/place-police-stations.mjs. City frame metres: (x, z) is the middle of the gate, the plot reaches \`d\` metres
// behind it and is \`w\` wide, yaw turns the model's +z to the street. \`clear\`: centres of the mapped houses that give way, and how far each of them reaches.
// Points from OpenStreetMap ('osm', ODbL) and Overture Maps ('overture'); 'near' stands by its street address only.
// Pure data: landmark-patch.js reads it inside the street worker.
export const POLICE_PLOTS = [
${rows.join('\n')}
];
`);
