import * as THREE from 'three';

// Six int32s per box (one per building, a few for one too big to box off the roads). Only this coarse footprint index stays resident for
// map drawing, distant skylines and conservative contacts while a tile downloads.
export class DistrictOverview {
  #close = new Map();   // the boxes of a 100 m cell that come within 3 m of one 25 m quarter of it, gathered when first asked for
  constructor(records) {
    this.records = records;
    this.cells = new Map(); this.asked = [];
    for (let i = 0; i < records.length; i += 6) {
      if (records[i + 4] === 0) continue;
      for (let x = Math.floor(records[i]/1000); x <= Math.floor(records[i+2]/1000); x++)
        for (let z = Math.floor(records[i+1]/1000); z <= Math.floor(records[i+3]/1000); z++) {
          const key = x * 100003 + z;
          if (!this.cells.has(key)) this.cells.set(key, []);
          this.cells.get(key).push(i);
        }
    }
  }
  // One shared box geometry; a coarse skyline covers cold districts and swaps
  // atomically with their baked facades when the full tile is ready.
  skyline(scene, districts, material, ground, clusters) {
    // Only materialise matrices for a district within skyline range. A full
    // pair of citywide instance buffers would retain tens of MB on low GPUs.
    const geometry = new THREE.BoxGeometry(1,1,1);
    // The shared building material multiplies by a vertex colour: every block of the skyline has the same one.
    const tone = new THREE.Color(0xafa69a), count = geometry.attributes.position.count;
    geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => [tone.r, tone.g, tone.b][i % 3]), 3));
    for (const [field, r] of [['proxy',this.records], ['coarse',clusters]]) {
      const groups = new Map();
      for (let i = 0; i < r.length; i += 6) {
        if (r[i + 4] <= 0) continue;
        const code = r[i+5], key = (code >> 16) + ':' + ((code << 16) >> 16);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(i);
      }
      for (const [key, rows] of groups) {
        const tile = districts.byKey.get(key);
        if (tile) tile[field+'Rows'] = Uint32Array.from(rows);
      }
    }
    // Returns the number of blocks it wrote. A dozen districts can come into range at once when the player crosses
    // into another square, so the matrices are written straight into the buffer and the caller spreads the rest.
    districts.ensureSkyline = (tile, field) => {
      const rows = tile[field+'Rows'];
      if (!rows || tile[field]) return 0;
      const r = field === 'proxy' ? this.records : clusters;
      const mesh = new THREE.InstancedMesh(geometry,material,rows.length), m = mesh.instanceMatrix.array;
      const box = new THREE.Box3();
      const { min, max } = box;
      for (let j = 0, o = 0; j < rows.length; j++, o += 16) {
        const i = rows[j], x=(r[i]+r[i+2])/20, z=(r[i+1]+r[i+3])/20, h=r[i+4]/10;
        const w = Math.max(1,(r[i+2]-r[i])*.08), d = Math.max(1,(r[i+3]-r[i+1])*.08);
        m[o] = w; m[o+5] = h; m[o+10] = d; m[o+15] = 1;
        m[o+12] = x; m[o+13] = ground+h/2; m[o+14] = z;
        if (x-w/2 < min.x) min.x = x-w/2; if (x+w/2 > max.x) max.x = x+w/2;
        if (z-d/2 < min.z) min.z = z-d/2; if (z+d/2 > max.z) max.z = z+d/2;
        if (ground+h > max.y) max.y = ground+h;
      }
      min.y = ground;
      mesh.boundingBox = box; mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      mesh.matrixAutoUpdate = false;
      mesh.name = 'Distant district';
      mesh.userData.districtProxy = true;
      tile[field] = mesh;
      scene.add(mesh);
      return rows.length;
    };
  }
  contains(x,z,pad = 0) {
    const r = this.records, cx = Math.floor(x/100), cz = Math.floor(z/100), cell = this.cells.get(cx*100003 + cz);
    if (!cell) return false;
    let list = cell;
    if (pad <= 3 && cell.length > 8) {
      const qx = Math.floor((x - cx*100)/25), qz = Math.floor((z - cz*100)/25), key = (cx*8 + qx)*1000003 + cz*8 + qz;
      list = this.#close.get(key);
      if (!list) {
        const x0 = cx*100 + qx*25 - 3.01, z0 = cz*100 + qz*25 - 3.01;
        this.#close.set(key, list = cell.filter(i => r[i]/10 <= x0+31.02 && r[i+2]/10 >= x0 && r[i+1]/10 <= z0+31.02 && r[i+3]/10 >= z0));
      }
    }
    for (const i of list)
      if (x >= r[i]/10-pad && x <= r[i+2]/10+pad && z >= r[i+1]/10-pad && z <= r[i+3]/10+pad) return true;
    return false;
  }
  // The records in the 100 m squares around a place, each once. The minimap asks every frame and stays in the same
  // squares for seconds, so the last few answers are kept.
  near(x,z,range) {
    const x0 = Math.floor((x-range)/100), x1 = Math.floor((x+range)/100), z0 = Math.floor((z-range)/100), z1 = Math.floor((z+range)/100);
    const known = this.asked.find(q => q.x0 === x0 && q.x1 === x1 && q.z0 === z0 && q.z1 === z1);
    if (known) return known.list;
    const found = new Set();
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) for (const index of this.cells.get(i*100003+j) || []) found.add(index);
    const list = [...found];
    if (range < 60) return list;   // someone at a wall, not the map
    if (this.asked.length > 3) this.asked.shift();
    this.asked.push({ x0, x1, z0, z1, list });
    return list;
  }
}
