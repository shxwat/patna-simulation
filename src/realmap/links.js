// The same mapped link graph supplies the mesh, height queries and junction boundaries.
import * as THREE from 'three';
import { atalCarriagewayWidth, roadFrame, STREET_WIDTHS } from './network.js';
import { pier } from './road.js';

const SLAB = 1.15;   // depth of an elevated link's deck slab
const BANK = 1.7;    // run per metre of fall on an earth bank
const CLEAR = 5.0;   // headroom under a link bridge over the Ganga Path

const blend=(a,b,t)=>a+(b-a)*t;
const pair=flat=>Array.from({length:flat.length/2},(_,i)=>[flat[i*2],flat[i*2+1]]);

// Stretches of a link between consecutive ground-level joins. Where the link is a street (it has a street
// class), the baked street surface covers these and the link's own ribbon is left out there. The same
// rule is applied by tools/osm/streetmesh.mjs when it adds those stretches to the street union.
export function groundSpans(joins) {
  const spans=[]; let from=-1;
  for(const [i,type] of [...joins].sort((a,b)=>a[0]-b[0])){
    if(type!=='ground'){from=-1;continue;}
    if(from>=0){ if(spans.length&&spans.at(-1)[1]===from) spans.at(-1)[1]=i; else spans.push([from,i]); }
    from=i;
  }
  return spans;
}

export function decodeLinks(records, terrainAt, bridgeHeight, mainHeight, overMain = () => null) {
  const points=new Map();
  const get=(id,p)=> {
    if(!points.has(id)) points.set(id,{p,edges:[],fixed:null,rank:0});
    return points.get(id);
  };
  const links=records.map(r=>{
    const p=pair(r.p), s=[0];
    const nodes=p.map((point,i)=>get(r.nodes?.[i]??point.join(','),point));
    const joins=r.joins||[];
    for(let i=1;i<p.length;i++){
      const d=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]);
      s.push(s[i-1]+d);
      nodes[i-1].edges.push([nodes[i],d]); nodes[i].edges.push([nodes[i-1],d]);
    }
    for(const [i,type] of joins){
      const n=nodes[i], [x,z]=p[i], rank=type==='main'?3:type==='bridge'?2:1;
      const y=type==='main'?mainHeight(x,z):type==='bridge'?bridgeHeight(x,z,r.nodes[i]):terrainAt(x,z);
      if(Number.isFinite(y)&&rank>n.rank) { n.fixed=y;n.rank=rank; }
    }
    // Embankment / bridge links meeting a raised deck node must inherit deck height so ramps don't drop below decks
    if (r.embankment || r.br) {
      for (let i = 0; i < p.length; i++) {
        const nid = r.nodes?.[i]; if (nid == null) continue;
        const bh = bridgeHeight(p[i][0], p[i][1], nid);
        if (Number.isFinite(bh) && nodes[i].rank <= 2) { nodes[i].fixed = bh; nodes[i].rank = 2; }
      }
    }
    // vertices pinned to the deck a slip road runs beside (bridges-real.js besideDeck)
    for(const [i,y] of r.pins||[]) if(nodes[i].rank<2){nodes[i].fixed=y;nodes[i].rank=2;}
    const laneWidth = Math.max(1, r.lanes) * 1.75 + 1.75;   // IRC ramps: 3.5 m lanes plus ~1.75 m paved shoulder each side
    // a one-lane way that never meets the street grid is a slip ramp even when OSM tags it a street (the Kangan
    // Ghat ramps and the short link between them): at the street's 10 m width the parallel up and down ramps
    // overlapped by a metre at different heights, and a car on one slid onto the other's kerb
    const ramp = r.embankment || (r.lanes <= 1 && !joins.some(([, type]) => type === 'ground'));
    const surfaceWidth = ramp ? 0 : (STREET_WIDTHS[r.streetClass] || 0) / 2;
    const hw = r.embankment && /^Atal Path\b/i.test(r.n || '')
      ? atalCarriagewayWidth(r.lanes) / 2 : r.w ? r.w / 2 : Math.max(laneWidth, surfaceWidth);   // w: measured
    return {...r,p,s,hw,nodes,nodeIds:r.nodes||[],junctionNodes:new Set(r.nodes),joins,mainConnection:joins.some(([,type])=>type==='main'),
      streetSpans:r.streetKey&&r.streetClass!=null&&!r.br?groundSpans(joins):[]};
  });

  // A mapped bridge link that flies over the Ganga Path without joining it (the Digha loop ramp) must
  // clear the carriageway under it: pin its nodes at the deck height plus clearance, so the approaches
  // climb to it instead of averaging down into the embankment.
  for(const l of links){
    if(!l.br||l.joins.some(([,type])=>type==='main'||type==='bridge'))continue;
    let top=-Infinity;
    for(let i=0;i+1<l.p.length;i++){
      const [ax,az]=l.p[i],[bx,bz]=l.p[i+1],L=Math.hypot(bx-ax,bz-az);
      for(let t=0;t<=L;t+=2){const y=overMain(ax+(bx-ax)*t/L,az+(bz-az)*t/L);if(y!==null&&y>top)top=y;}
    }
    if(top===-Infinity)continue;
    const y=top+CLEAR+SLAB;
    for(const n of l.nodes) if(n.rank<2){n.fixed=y;n.rank=2;}
  }

  // Fit heights across the whole connected network. A split in the OSM way never makes a
  // second ramp profile. Ground and bridge junctions only participate when the node is shared.
  for(const n of points.values()) if(n.fixed===null&&n.edges.length===1){
    const l=links.find(l=>l.nodes[0]===n||l.nodes.at(-1)===n);
    if(l) n.fixed=terrainAt(...n.p)+(l.br?Math.max(1,l.layer)*5:0);
  }
  const profile=new Map();
  for(const anchor of points.values()) if(anchor.fixed!==null){
    const seen=new Map([[anchor,0]]), queue=[anchor];
    while(queue.length){
      const q=queue.shift(), d=seen.get(q);
      if(q!==anchor&&q.fixed!==null) continue;
      for(const [n,step] of q.edges) if(d+step<(seen.get(n)??Infinity)){
        seen.set(n,d+step);queue.push(n);
      }
    }
    for(const [n,d] of seen) if(n.fixed===null){
      const w=1/Math.max(d,.1), acc=profile.get(n)||[0,0];
      acc[0]+=anchor.fixed*w;acc[1]+=w;profile.set(n,acc);
    }
  }
  // Inverse-distance weights leave each anchor flat and bend sharply where two anchors' pulls meet: at a fork two
  // branches then leave one node at very different grades (the Digha loop bridge, 0.4-0.9 m kinks). Relax the free
  // nodes to the distance-weighted mean of their neighbours (a harmonic profile: constant grade along a chain, the
  // grade shared out evenly at a fork), starting from the IDW guess.
  const free=[...points.values()].filter(n=>n.fixed===null&&n.edges.length);
  for(const n of free) n.y=profile.has(n)?profile.get(n)[0]/profile.get(n)[1]:terrainAt(...n.p);
  for(let pass=0;pass<400;pass++){
    let moved=0;
    for(const n of free){
      let s=0,w=0;
      for(const [m,d] of n.edges){const k=1/Math.max(d,.5);s+=(m.fixed??m.y)*k;w+=k;}
      const y=s/w; moved=Math.max(moved,Math.abs(y-n.y)); n.y=y;
    }
    if(moved<.002)break;
  }
  for(const l of links){
    l.y=Float64Array.from(l.nodes,n=>n.fixed??n.y??terrainAt(...n.p));
    l.endConnected=[l.nodes[0],l.nodes.at(-1)].map((n,i)=>n.edges.length>1||l.joins.some(([j])=>j===(i?l.p.length-1:0)));
    delete l.nodes;
    // A way mapped beside the carriageway that runs on its outer lane (the road from the Setu at z -5450) belongs to it
    // without a node in common: neither may put its parapet on the other one's asphalt.
    let on=0;
    if(!l.mainConnection&&!l.foot&&!l.br) for(let i=0;i+1<l.p.length&&on<3;i++){
      const [ax,az]=l.p[i],[bx,bz]=l.p[i+1],L=Math.hypot(bx-ax,bz-az)||1;
      for(let t=0;t<L;t+=3) for(const u of [-.8,0,.8]){
        const y=overMain(ax+(bx-ax)*t/L-(bz-az)/L*u*l.hw,az+(bz-az)*t/L+(bx-ax)/L*u*l.hw);
        if(y!==null&&Math.abs(y-blend(l.y[i],l.y[i+1],t/L))<.4)on++;
      }
    }
    if(on>=3)l.besideMain=l.mainConnection=true;
  }
  layerLinks(links);
  return links;
}

// Ramps that merge or cross at one level overlap. Give every pair that shares ground its own height, 7 mm apart, the
// longer way on top: with less the two asphalts trade places from pixel to pixel in the distance.
function layerLinks(links) {
  const layer = new Map(), cells = new Map(), CELL = 6, TOUCH = 1.6, order = [];   // cells: x, z, y, number of the way
  const length = (l) => l.p.reduce((s, q, i) => i ? s + Math.hypot(q[0] - l.p[i - 1][0], q[1] - l.p[i - 1][1]) : 0, 0);
  for (const l of links.filter((l) => !l.foot).map((l) => [l, length(l)]).sort((a, b) => b[1] - a[1]).map(([l]) => l)) {
    const me = order.push(l), own = [], shared = new Map(), seen = new Int32Array(me); let turn = 0;
    for (let i = 0; i + 1 < l.p.length; i++) {
      const [ax, az] = l.p[i], [bx, bz] = l.p[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 2));
      for (let k = 0; k < n; k++) for (const u of [-.9, -.45, 0, .45, .9]) {
        const t = (k + .5) / n, x = ax + (bx - ax) * t - (bz - az) / (L || 1) * u * l.hw, z = az + (bz - az) * t + (bx - ax) / (L || 1) * u * l.hw;
        const y = blend(l.y[i], l.y[i + 1], t), a1 = Math.floor((x + TOUCH) / CELL), b1 = Math.floor((z + TOUCH) / CELL); turn++;
        for (let a = Math.floor((x - TOUCH) / CELL); a <= a1; a++) for (let b = Math.floor((z - TOUCH) / CELL); b <= b1; b++) {
          const q = cells.get(a * 100003 + b);
          if (q) for (let o = 0; o < q.length; o += 4) {
            const dx = q[o] - x, dz = q[o + 1] - z;
            if (dx >= TOUCH || dx <= -TOUCH || dz >= TOUCH || dz <= -TOUCH || seen[q[o + 3]] === turn || Math.abs(q[o + 2] - y) >= .2 || Math.hypot(dx, dz) >= TOUCH) continue;
            seen[q[o + 3]] = turn; shared.set(q[o + 3], (shared.get(q[o + 3]) || 0) + 1);   // each way once per spot
          }
        }
        own.push(x, z, y);
      }
    }
    // a plain joint end to end touches in a few points only and stays level
    const taken = new Set([...shared].filter(([, n]) => n >= 6).map(([m]) => layer.get(order[m])));
    let k = 0; while (taken.has(k)) k++;
    layer.set(l, k); l.lift = .008 - Math.min(k, 3) * .007;   // all under the carriageway's 2 cm
    for (let o = 0; o < own.length; o += 3) {
      const c = Math.floor(own[o] / CELL) * 100003 + Math.floor(own[o + 1] / CELL); let q = cells.get(c);
      if (!q) cells.set(c, q = []); q.push(own[o], own[o + 1], own[o + 2], me - 1);
    }
  }
}

const allLinks = () => true;
export const vehicleLink = link => !link.foot;
export const linkAsphaltLift = link => link.lift ?? 0.008 + (link.id % 139) * 0.00005;

export class LinkIndex {
  constructor(links,cell=25) {
    this.cell=cell; this.map=new Map(); this.links=links;
    for(const l of links) for(let i=0;i+1<l.p.length;i++){
      const [ax,az]=l.p[i],[bx,bz]=l.p[i+1],pad=l.hw+16;
      const dx=bx-ax,dz=bz-az,L=Math.hypot(dx,dz);
      if(L<.05)continue;
      const seg={l,i,ax,az,dx,dz,L,inv:1/(L*L)};
      for(let gx=Math.floor((Math.min(ax,bx)-pad)/cell);gx<=Math.floor((Math.max(ax,bx)+pad)/cell);gx++)
        for(let gz=Math.floor((Math.min(az,bz)-pad)/cell);gz<=Math.floor((Math.max(az,bz)+pad)/cell);gz++){
          const key=gx*100003+gz;
          let list=this.map.get(key);
          if(!list)this.map.set(key,list=[]);
          list.push(seg);
        }
    }
  }
  candidates(x,z){return this.map.get(Math.floor(x/this.cell)*100003+Math.floor(z/this.cell));}
  sample(seg,x,z,out){
    const {l,i,ax,az,dx,dz,inv,L}=seg;
    const u=((x-ax)*dx+(z-az)*dz)*inv,t=Math.max(0,Math.min(1,u));
    const excess=(u-t)*L;
    if((i===0&&excess<-(l.endConnected?.[0]?1.6:.45))||
       (i===l.p.length-2&&excess>(l.endConnected?.[1]?1.6:.45)))return false;
    const px=ax+dx*t,pz=az+dz*t;
    out.l=l;out.i=i;out.t=t;out.px=px;out.pz=pz;out.d=Math.hypot(x-px,z-pz);
    out.y=blend(l.y[i],l.y[i+1],t);out.hw=l.hw;out.ex=Math.abs(excess);
    return true;
  }
  // Where (x,z) lies from a segment before anything is written down: 0 past an open end, 1 surely further
  // than `reach`, 2 to be measured. Most of the ramps in a cell are far off and need no more than this.
  place({l,i,ax,az,dx,dz,inv,L},x,z,reach){
    const u=((x-ax)*dx+(z-az)*dz)*inv,t=Math.max(0,Math.min(1,u)),excess=(u-t)*L;
    if((i===0&&excess<-(l.endConnected?.[0]?1.6:.45))||
       (i===l.p.length-2&&excess>(l.endConnected?.[1]?1.6:.45)))return 0;
    const ex=x-(ax+dx*t),ez=z-(az+dz*t),far=Math.max(0,reach)+1e-3;
    return ex*ex+ez*ez>far*far?1:2;
  }
  query(x,z,y,out={},allow=allLinks) {
    const segs=this.candidates(x,z); if(!segs)return null;
    const t=this.temp||={};
    let best=Infinity,passed=null;   // passed: the segment that the scratch object would hold
    for(const seg of segs){
      if(!allow(seg.l))continue;
      const place=this.place(seg,x,z,seg.l.hw+3);
      if(place<2){if(place)passed=seg;continue;}
      passed=null;
      if(!this.sample(seg,x,z,t)||t.d>t.hw+3)continue;
      const dy=y===undefined?0:Math.abs(t.y-y);
      if(dy>2.5)continue;
      // An overlapping ribbon on another level cannot win merely by being wider.
      // past a vertex the next segment of the same way carries the real height: a clamped segment end held
      // flat would win on a steep ramp and the car would drop a step at every vertex
      const score=Math.max(0,t.d-t.hw)*5+dy*1.4+t.d/(t.hw||1)*.8+t.ex*.6;
      if(score<best){best=score;Object.assign(out,t);}
    }
    if(passed)this.sample(passed,x,z,t);
    return best===Infinity?null:out;
  }
  levelAt(x,z,y,margin,skip,tolerance=.7,allow=()=>true){
    const segs=this.candidates(x,z); if(!segs)return false;
    const t=this.clearanceTemp||={}; let passed=null;
    for(const s of segs){
      if(s.l===skip)continue;
      const place=this.place(s,x,z,s.l.hw+margin);
      if(place<2){if(place)passed=s;continue;}
      passed=null;
      if(this.sample(s,x,z,t)&&t.d<t.hw+margin&&Math.abs(t.y-y)<tolerance&&allow(s.l))return true;
    }
    if(passed)this.sample(passed,x,z,t);
    return false;
  }
  intersects(x,z,r,bottom,top,skip,allow=allLinks){
    const segs=this.candidates(x,z); if(!segs)return false;
    const t=this.clearanceTemp||={}; let passed=null;
    for(const s of segs){
      if(s.l===skip||!allow(s.l))continue;
      const place=this.place(s,x,z,s.l.hw+r);
      if(place<2){if(place)passed=s;continue;}
      passed=null;
      if(this.sample(s,x,z,t)&&t.d<t.hw+r&&bottom<t.y+4.6&&top>t.y-.28)return true;
    }
    if(passed)this.sample(passed,x,z,t);
    return false;
  }
}

// Sweep a ring's island from the mapped inner kerb. The terrain grid is lower
// here, so leaving the centre open exposes the embankment as a crater.
export function roundaboutIslands(links) {
  const islands = [];
  for (const link of links) {
    if (link.br || link.p.length < 6 || link.nodeIds[0] !== link.nodeIds.at(-1)) continue;
    const ring = link.p.slice(0, -1);
    const x = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
    const z = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
    const y = link.y.reduce((sum, h) => sum + h, 0) / link.y.length;
    if (link.y.some(h => Math.abs(y - h) > 0.45)) continue;
    const frames = roadFrame(link.p);
    const edge = ring.map(([px, pz], i) => {
      const [nx, nz] = frames[i];
      const side = Math.sign((x - px) * nx + (z - pz) * nz);
      return [px + nx * side * (link.hw - 0.18), pz + nz * side * (link.hw - 0.18)];
    });
    const radius = Math.min(...edge.map(([px, pz]) => Math.hypot(x - px, z - pz)));
    if (radius > 4) islands.push({ link, x, z, y, edge, radius });
  }
  return islands;
}

function buildIsland(island, tiles, groundAt) {
  const { x, z, edge, y } = island;
  const grass = new THREE.Color(0x8d915c), concrete = new THREE.Color(0xaba79b);
  // Patna paints its golambar kerbs in black and yellow bands: uv.x = 2 asks the concrete shader for them,
  // uv.y the distance round the ring
  const top = [x, y + 0.2, z];
  let s = 0;
  for (let i = 0; i < edge.length; i++) {
    const [ax, az] = edge[i], [bx, bz] = edge[(i + 1) % edge.length];
    const a = [ax, top[1], az], b = [bx, top[1], bz], s1 = s + Math.hypot(bx - ax, bz - az);
    tiles.get(x, z, 'median').quad(top, a, b, b, [0, 1, 0], null, grass);
    tiles.get(x, z, 'conc').quad(a, b, [bx, Math.min(y, groundAt(bx, bz)), bz],
      [ax, Math.min(y, groundAt(ax, az)), az], [ax + bx - 2 * x, 0, az + bz - 2 * z], [[2, s], [2, s1], [2, s1], [2, s]], concrete);
    s = s1;
  }
}

function hull(points) {
  const turn = (a, b, c) => (b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0]);
  points.sort((a, b) => a[0] - b[0] || a[2] - b[2]);
  const half = (input) => {
    const result = [];
    for (const p of input) {
      while (result.length > 1 && turn(result.at(-2), result.at(-1), p) <= 0) result.pop();
      result.push(p);
    }
    result.pop();
    return result;
  };
  return half(points).concat(half(points.slice().reverse()));
}

// [x, z, road height] along the wall, and the asphalt up to it
const CORNERS = [
  { line: [[3490.8, -5532.8, 0], [3490.8, -5525.5, 0], [3493.9, -5509, 0]], paved: [[3489, -5526, -.01], [3490.8, -5525.5, -.01], [3493.9, -5509, -.01], [3489, -5509, -.01]] },
  { line: [[3478.5, -5061.9, 6.2], [3479.65, -5062.95, 6.15], [3484.8, -5063.5, 6.15]], paved: [[3480.3, -5068.4, 6.13], [3478.4, -5061.9, 5.9], [3479.65, -5062.95, 6.1], [3484.8, -5063.5, 6.13]] },
];

// streetSurface: the baked street union is drawn, so ground-level street stretches and the wedge fills at
// junctions with streets are left to it. streetAt(x, z) tells whether a street passes within reach.
// The earth banks that fall away from ramps on fill, as walkable triangles: a walker stepping off a ramp or
// along the foot of one stands on the bank that is drawn, not on the ground buried under it.
class BankIndex {
  constructor(cell = 16) { this.cell = cell; this.map = new Map(); }
  add(a, b, c) {
    const t = new Float32Array([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]]), k = this.cell;
    const x0 = Math.floor(Math.min(a[0], b[0], c[0]) / k), x1 = Math.floor(Math.max(a[0], b[0], c[0]) / k);
    const z0 = Math.floor(Math.min(a[2], b[2], c[2]) / k), z1 = Math.floor(Math.max(a[2], b[2], c[2]) / k);
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
      const key = gx * 100003 + gz; let list = this.map.get(key);
      if (!list) this.map.set(key, list = []);
      list.push(t);
    }
  }
  // highest bank surface at (x, z), or null
  at(x, z) {
    const list = this.map.get(Math.floor(x / this.cell) * 100003 + Math.floor(z / this.cell));
    if (!list) return null;
    let best = null;
    for (const t of list) {
      const ax = t[0], az = t[2], e0x = t[3] - ax, e0z = t[5] - az, e1x = t[6] - ax, e1z = t[8] - az;
      const det = e0x * e1z - e1x * e0z; if (Math.abs(det) < 1e-6) continue;
      const px = x - ax, pz = z - az, u = (px * e1z - e1x * pz) / det, v = (e0x * pz - px * e0z) / det;
      if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue;
      const y = t[1] + u * (t[4] - t[1]) + v * (t[7] - t[1]);
      if (best === null || y > best) best = y;
    }
    return best;
  }
}

// The low concrete walls along raised ramps, as segments that neither a walker nor a car can pass: the
// ramp's own limits hold a car on a raised deck only, and nothing held one that came from the road beside the ramp.
class WallIndex {
  constructor(cell = 16) { this.cell = cell; this.map = new Map(); }
  // `bottom`: how far down it is solid. A parapet reaches four metres down; the faces of a ramp on fill go to the ground.
  add(a, b, top, bottom = top - 4) {
    const k = this.cell, seg = [a[0], a[2], b[0], b[2], top, bottom];
    for (let gx = Math.floor((Math.min(a[0], b[0]) - 1) / k); gx <= Math.floor((Math.max(a[0], b[0]) + 1) / k); gx++)
      for (let gz = Math.floor((Math.min(a[2], b[2]) - 1) / k); gz <= Math.floor((Math.max(a[2], b[2]) + 1) / k); gz++) {
        const key = gx * 100003 + gz; let list = this.map.get(key);
        if (!list) this.map.set(key, list = []);
        list.push(seg);
      }
  }
  // whether a wall stands between two places at height y
  between(x, z, u, v, y) {
    const list = this.map.get(Math.floor(x / this.cell) * 100003 + Math.floor(z / this.cell)), side = (ax, az, bx, bz, px, pz) => (bx - ax) * (pz - az) - (bz - az) * (px - ax);
    return !!list?.some(([ax, az, bx, bz, top, bottom]) => y <= top - 0.3 && y >= bottom &&
      side(ax, az, bx, bz, x, z) * side(ax, az, bx, bz, u, v) < 0 && side(x, z, u, v, ax, az) * side(x, z, u, v, bx, bz) <= 0);
  }
  // the push that keeps a body of radius r at height y clear of every wall it overlaps, or null
  push(x, z, r, y) {
    const list = this.map.get(Math.floor(x / this.cell) * 100003 + Math.floor(z / this.cell));
    if (!list) return null;
    let px = 0, pz = 0, hit = false;
    for (const [ax, az, bx, bz, top, bottom] of list) {
      if (y > top - 0.3 || y < bottom) continue;   // stepping over a wall's top, or far below it
      const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x + px - ax) * dx + (z + pz - az) * dz) / L2));
      const qx = x + px - (ax + dx * t), qz = z + pz - (az + dz * t), d = Math.hypot(qx, qz), clear = r + 0.12;
      if (d >= clear || d < 1e-5) continue;
      px += qx / d * (clear - d); pz += qz / d * (clear - d); hit = true;
    }
    if (!hit) return null;
    const k = Math.min(1, (r + .12) / (Math.hypot(px, pz) || 1));   // in a corner the walls add up: not out through the next one
    return { x: px * k, z: pz * k };
  }
}

export function buildLinks(links, tiles, terrainAt, network, islands, { streetSurface = false, streetAt = () => false } = {}) {
  const banks = new BankIndex(), walls = new WallIndex(), columns = [];
  const asphalt = new THREE.Color(0x5d5e61), wall = new THREE.Color(0xa9a59c), dark = new THREE.Color(0x85827c);
  // outward faces (slab edges, retaining walls) in the same fair-faced concrete as the parapet: in the shade of a
  // ramp the darker soffit tint read as a black wall (the Digha loop abutments); only soffits keep it
  const face = new THREE.Color(0xb3afa5);
  // Walls are drawn when all of them are known: where one runs on into another they join, where one stops it slopes down.
  const pieces = [];
  const joins = new Map(), islandLinks = new Set(islands.map(island => island.link));
  // Ways that end on a node another way runs through (the Flyover ramps on the Digha roundabout): the through way
  // leaves its side open around that node, on the side the ramp leaves from, so the ramp is a junction, not a wall.
  const endsAt = new Map();
  for (const m of links) for (const i of [0, m.p.length - 1]) {
    const id = m.nodeIds[i]; if (id == null) continue;
    const j = i ? i - 1 : 1; if (!m.p[j]) continue;
    const dx = m.p[j][0] - m.p[i][0], dz = m.p[j][1] - m.p[i][1], L = Math.hypot(dx, dz) || 1;
    if (!endsAt.has(id)) endsAt.set(id, []);
    endsAt.get(id).push({ m, dx: dx / L, dz: dz / L });
  }
  // Where a way ends and the next one carries on, the wall goes on as well. It stops for the last metres only on the side
  // another way leaves from: a gap at every split of a mapped road looked like a parapet with pieces broken out.
  const leaving = new Map();
  for (const m of links) if (!m.foot) m.nodeIds.forEach((id, i) => {
    if (id == null || !m.p[i]) return;
    for (const j of [i - 1, i + 1]) if (m.p[j]) {
      const dx = m.p[j][0] - m.p[i][0], dz = m.p[j][1] - m.p[i][1], L = Math.hypot(dx, dz) || 1;
      if (!leaving.has(id)) leaving.set(id, []);
      leaving.get(id).push({ m, dx: dx / L, dz: dz / L });
    }
  });
  const leavesOn = (l, end, ex, ez) => {
    const out = (leaving.get(l.nodeIds[end]) || []).filter((e) => e.m !== l).map((e) => e.dx * ex + e.dz * ez).filter((d) => d > -.1);
    return out.some((d) => d > (out.length > 1 ? .2 : .5));   // a single way on this side is the same road round a bend
  };
  const sideJunctions = (l) => {
    const out = [];
    l.nodeIds.forEach((id, k) => { for (const e of endsAt.get(id) || []) if (e.m !== l && k > 0 && k < l.p.length - 1) out.push({ s: l.s[k], ...e, reach: e.m.hw * 2.5 + 6 }); });
    return out;
  };
  for (const island of islands) buildIsland(island, tiles, terrainAt);
  for (const l of links) {
    const frames = roadFrame(l.p), hw = l.hw, last = l.p.length - 1;
    const p = (i, u, y) => [l.p[i][0] + frames[i][0] * u, y, l.p[i][1] + frames[i][1] * u];
    const asphaltHeight = linkAsphaltLift(l);
    // ramps and slip roads carry edge lines and lane dashes like the carriageway they leave
    const marked = l.embankment || l.marked || l.s[last] > 60;
    // ways that stand on piers; everything else that climbs is built on fill (the "elevated road" is, too, where it
    // comes down to Digha: tools/osm/digha-links.mjs)
    const elevated = !!l.br || (!l.embankment && !l.fill && /elevated|flyover|setu|bridge/i.test(l.n || ''));
    const laneData = marked ? new THREE.Color(hw / 16, l.ow ? 0 : 1, l.lanes / 8) : asphalt;
    const onStreet = (i, j) => streetSurface && l.streetSpans.some(([a, b]) => i >= a && j <= b);
    for (const i of [0, last]) {
      const id = l.nodeIds[i];
      if (id == null || !l.endConnected[Number(i === last)]) continue;
      if (streetSurface && (onStreet(i, i) || (Math.abs(l.y[i] - terrainAt(...l.p[i])) < 0.3 && streetAt(...l.p[i])))) continue;
      if (!joins.has(id)) joins.set(id, []);
      const y = l.y[i] + 0.006;
      joins.get(id).push([p(i, -hw, y), p(i, hw, y)]);
    }
    const island = islandLinks.has(l) ? islands.find(candidate => candidate.link === l) : null;
    const sideJoins = sideJunctions(l);
    // where fill runs on into a deck it needs no opening for a turn, but an end wall
    const intoDeck = [0, last].map((k) => !!l.fill && l.joins.some(([n, type]) => n === k && type === 'bridge') && endsAt.get(l.nodeIds[k]).length < 2);
    const onMain = new Set(l.joins.filter(([, type]) => type === 'main').map(([n]) => n));
    const banked = { '-1': null, 1: null };   // the end of the bank so far on either side
    // the open end of a bank, where a wall or a deck takes over
    const closeBank = ([top, foot, g], along) => {
      tiles.get(top[0], top[2], 'conc').quad(top, foot, [top[0], g, top[2]], [top[0], g, top[2]], along, null, face);
      // solid as far down as it is higher than a step
      const reach = Math.max(0, 1 - .8 / Math.max(.8, top[1] - foot[1])), end = top.map((v, i) => v + (foot[i] - v) * reach);
      for (let k = 0; k < 3 && reach; k++) { const at = (f) => top.map((v, i) => v + (end[i] - v) * f); walls.add(at(k / 3), at((k + 1) / 3), at((k + 1) / 3)[1], g - 1); }
    };
    // the face across the road where the fill stops and a span over another way begins
    const closeFill = (x, z, nx, nz, h, g, along) => {
      const a = [x - nx * hw * 1.06, h - .02, z - nz * hw * 1.06], b = [x + nx * hw * 1.06, h - .02, z + nz * hw * 1.06];
      tiles.get(x, z, 'conc').quad(a, b, [b[0], g - .3, b[2]], [a[0], g - .3, a[2]], along, null, face);
      walls.add(a, b, h, g - 1);
    };
    // A wall that ends at a mouth ends where the ground beside it does. Its last metres stood out into the asphalt of the
    // road it opens to, across the way of whoever came round from there. Between two roads it is only cut at its open end.
    const runs = { '-1': [], 1: [] }, fromMouth = { '-1': false, 1: false };
    const putWalls = (side, toMouth) => {
      const run = runs[side];
      if (toMouth) for (let m = 0; run.at(-1)?.paved && m < 16;) m += run.pop().m;
      if (fromMouth[side]) for (let m = 0; run[0]?.paved && m < 16;) m += run.shift().m;
      for (const piece of run) piece.put();
      run.length = 0; fromMouth[side] = toMouth;
    };
    let spanning = null;   // whether the piece before this one was a span
    for (let i = 0; i < last; i++) {
      const j = i + 1, length = l.s[j] - l.s[i];
      if (length < 0.08 || onStreet(i, j)) continue;
      const y0 = l.y[i] + asphaltHeight, y1 = l.y[j] + asphaltHeight;
      const [ax, az] = l.p[i], [bx, bz] = l.p[j], mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
      const uv = marked ? [[-hw, l.s[i]], [hw, l.s[i]], [hw, l.s[j]], [-hw, l.s[j]]] : null;
      if (marked) {
        // Only interrupt paint at actual branch nodes, not every OSM way split.
        const s = (l.s[i] + l.s[j]) * .5;
        let mask = 0;
        for (const e of sideJoins) {
          if (Math.abs(s - e.s) > e.reach) continue;
          const cross = e.dx * frames[i][0] + e.dz * frames[i][1];
          if (Math.abs(cross) > .15) mask |= cross < 0 ? 2 : 4;
        }
        if ((s < hw && endsAt.get(l.nodeIds[0])?.length >= 3) ||
            (l.s[last] - s < hw && endsAt.get(l.nodeIds[last])?.length >= 3)) mask = 6;
        laneData.g = (l.ow ? 0 : 1) + mask;
      }
      tiles.get(mx, mz, marked ? 'marked' : 'link').quad(p(i, -hw, y0), p(i, hw, y0), p(j, hw, y1), p(j, -hw, y1),
        [0, 1, 0], uv, laneData);
      const steps = Math.ceil(length / 4);
      for (let k = 0; k < steps; k++) {
        const f0 = k / steps, f1 = (k + 1) / steps, mid = (f0 + f1) * 0.5;
        const x = blend(ax, bx, mid), z = blend(az, bz, mid), y = blend(y0, y1, mid);
        const ga = terrainAt(blend(ax, bx, f0), blend(az, bz, f0));
        const gb = terrainAt(blend(ax, bx, f1), blend(az, bz, f1));
        const h0 = blend(y0, y1, f0), h1 = blend(y0, y1, f1), rise = Math.max(h0 - ga, h1 - gb);
        if (rise < 0.1) continue;
        const concrete = tiles.get(x, z, 'conc');
        // A wall as long as a car would fall off the side. The Atal Path ramps come down at 1.3 %: with half a metre as the
        // limit their last 25 m had none. They keep it down to a kerb's height; elsewhere streets run in over a low edge.
        const raised = rise >= 1, walled = rise >= (l.embankment ? .2 : .5);
        const crossing = raised && !network.check(x, z, hw, (ga + gb) * 0.5 + 0.1, y - 0.3, l);
        const deck = raised && (elevated || crossing);
        if (raised && !elevated && spanning !== null && spanning !== deck) {
          const nx = blend(frames[i][0], frames[j][0], f0), nz = blend(frames[i][1], frames[j][1], f0), way = deck ? 1 : -1;
          closeFill(blend(ax, bx, f0), blend(az, bz, f0), nx, nz, h0, ga, [(bx - ax) * way, 0, (bz - az) * way]);
        }
        spanning = raised ? deck : null;
        if (raised && !deck) (l.fillAt ||= []).push(l.s[i] + mid * length);   // tools/embankment-check.mjs
        const at = (u, f, height) => [blend(ax + frames[i][0] * u, bx + frames[j][0] * u, f),
          height, blend(az + frames[i][1] * u, bz + frames[j][1] * u, f)];
        const s = l.s[i] + mid * length;
        const mouth = island || l.embankment ? -1 : l.endConnected[0] && s < 5 && !intoDeck[0] ? 0 : l.endConnected[1] && l.s[last] - s < 5 && !intoDeck[1] ? last : -1;
        // near a node: the ways that meet there
        const node = l.nodeIds.findIndex((id, n) => Math.abs(s - l.s[n]) < 5 && leaving.get(id)?.some((e) => e.m !== l));
        for (const side of [-1, 1]) {
          const edge = hw * side;
          let ex = blend(frames[i][0], frames[j][0], mid) * side, ez = blend(frames[i][1], frames[j][1], mid) * side;
          const scale = Math.hypot(ex, ez) || 1; ex /= scale; ez /= scale;
          if (island && (island.x - x) * ex + (island.z - z) * ez > 0) continue;
          const joined = (mouth >= 0 && (leavesOn(l, mouth, ex, ez) || (onMain.has(mouth) && [f0, f1].some((f) => { const q = at(edge, f, 0); return network.surfaceAt(q[0], q[2], y, l, 0.65); })))) || sideJoins.some(e => Math.abs(s - e.s) < e.reach && e.dx * ex + e.dz * ez > 0.15) ||
            // the round end of a way that leaves on the other side reaches just as far out as this edge: no reason for a gap
            (network.surfaceAt(x + ex * hw, z + ez * hw, y, l, 0.65) && (node < 0 || leaving.get(l.nodeIds[node]).some((e) => e.m !== l && e.dx * ex + e.dz * ez > .03) || network.surfaceAt(x + ex * (hw + 1.2), z + ez * (hw + 1.2), y, l, 0.65)));
          // Open towards a road that is not there: the far side of a ramp just before it runs into the Ganga Path, or
          // beside a junction. It was a drop with nothing to see in front of it, and the car stopped as at a wall.
          const brink = joined && raised && !network.inFork?.(x, z) && [.5, 1.1, 2].every((k) => { const u = x + ex * (hw + k), v = z + ez * (hw + k); return !network.trafficAt(u, v, y, 0) && terrainAt(u, v) < y - .8; });
          const open = joined && !brink;
          const top = open || !walled ? 0 : 0.86;
          const outerTop = -.012;
          // The wall is wider than the asphalt. Close the exposed slab at
          // merge openings too, with a small crossfall below adjoining lanes;
          // where their asphalt covers it, it would only show as a pale strip.
          if (!top && !network.surfaceAt(x + ex * (hw * 1.06 + .3), z + ez * (hw * 1.06 + .3), y, l, .1)) {
            concrete.quad(at(edge,f0,h0),at(edge,f1,h1),
              at(edge*1.06,f1,h1+outerTop),at(edge*1.06,f0,h0+outerTop),[0,1,0],null,face);
          }
          if (top) {
            const from = at(edge * 1.03, f0, 0), to = at(edge * 1.03, f1, 0), over = Math.min(h0, h1) + top;
            const piece = { concrete, a: at(edge, f0, h0), b: at(edge, f1, h1), c: at(edge * 1.06, f1, h1), d: at(edge * 1.06, f0, h0), n: [ex, 0, ez], top };
            runs[side].push({ m: length / steps, put: () => { walls.add(from, to, over); pieces.push(piece); },
              // asphalt of another road at this height, or not a car's width to it
              paved: [-.4, .4].every((d) => network.surfaceAt(x + ex * (hw + .5), z + ez * (hw + .5), y + d, l, 1.7)) });
          } else putWalls(side, open);
          if (deck) {
            // slab edge of a span on piers
            concrete.quad(at(edge * 1.06, f0, h0 + outerTop), at(edge * 1.06, f1, h1 + outerTop),
              at(edge * 1.06, f1, h1 - SLAB), at(edge * 1.06, f0, h0 - SLAB), [ex, 0, ez], null, face);
            continue;
          }
          // Leave the driving surface open, but retain the fill underneath.
          // A true grade-separated crossing was handled by the slab above.
          // An earth bank falls away from the road edge. Where the bank would bury another road, or the
          // way is a walled approach ramp, the side is a retaining wall instead.
          const run = (rise + 0.3) * BANK, mx = x + ex * (hw * 1.06 + run * 0.55), mz = z + ez * (hw * 1.06 + run * 0.55);
          const bank = !open && !l.embankment && network.check(mx, mz, Math.max(1, run * 0.45), terrainAt(mx, mz) + 0.1, y - rise * 0.45, l);
          if (bank) {
            // the foot is placed along each vertex's own cross-section, so neighbouring steps share it exactly
            const foot = (f, h, g) => {
              const e = at(edge * 1.06, f, h), reach = (h - g + 0.3) * BANK;
              let dx = blend(frames[i][0], frames[j][0], f) * side, dz = blend(frames[i][1], frames[j][1], f) * side;
              const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
              const fx = e[0] + dx * reach, fz = e[2] + dz * reach;
              const n = Math.hypot(1, BANK);
              return [fx, Math.min(h, terrainAt(fx, fz)) - 0.3, fz, dx / n, BANK / n, dz / n];
            };
            const bank = tiles.get(x, z, 'slope'), first = bank.count, foot0 = foot(f0, h0, ga), foot1 = foot(f1, h1, gb);
            const top0 = at(edge * 1.06, f0, h0 + outerTop), top1 = at(edge * 1.06, f1, h1 + outerTop);
            bank.quad(top0, top1, foot1, foot0, [ex, 1.5, ez]);
            banks.add(top0, top1, foot1); banks.add(top0, foot1, foot0);
            const along = [bx - ax, 0, bz - az];
            if (!banked[side] && (i || k || intoDeck[0])) closeBank([top0, foot0, ga - 0.3], along.map((v) => -v));
            banked[side] = [top1, foot1, gb - 0.3];
            if (j === last && k === steps - 1 && intoDeck[1]) closeBank(banked[side], along);
            // each cross-section has one normal, shared with the next step, so the bank is lit as a curved surface
            if (bank.count > first) [foot0, foot1, foot1, foot0].forEach((f, k) => { bank.nor[(first + k) * 3] = f[3]; bank.nor[(first + k) * 3 + 1] = f[4]; bank.nor[(first + k) * 3 + 2] = f[5]; });
          } else {
            if (banked[side]) { closeBank(banked[side], [bx - ax, 0, bz - az]); banked[side] = null; }
            concrete.quad(at(edge * 1.06, f0, h0 + outerTop), at(edge * 1.06, f1, h1 + outerTop),
              at(edge * 1.06, f1, gb - 0.3), at(edge * 1.06, f0, ga - 0.3), [ex, 0, ez], null, face);
            if (raised) walls.add(at(edge * 1.03, f0, 0), at(edge * 1.03, f1, 0), Math.min(h0, h1), Math.min(ga, gb) - 1);
          }
        }
        if (deck) concrete.quad(at(-hw * 1.06, f0, h0 - SLAB), at(hw * 1.06, f0, h0 - SLAB),
          at(hw * 1.06, f1, h1 - SLAB), at(-hw * 1.06, f1, h1 - SLAB), [0, -1, 0], null, dark);
      }
    }
    for (const side of [-1, 1]) putWalls(side, false);
    for (const e of [0, 1]) if (intoDeck[e]) {
      const k = e ? last : 0, n = e ? last - 1 : 1, [x, z] = l.p[k], g = terrainAt(x, z) - 0.3, h = l.y[k] - 0.02;
      const away = [x - l.p[n][0], 0, z - l.p[n][1]], C = tiles.get(x, z, 'conc');
      C.quad(p(k, -hw * 1.06, h), p(k, hw * 1.06, h), p(k, hw * 1.06, g), p(k, -hw * 1.06, g), away, null, face);
      if (h - g > 1.3) walls.add(p(k, -hw * 1.06, h), p(k, hw * 1.06, h), h, g - 1);
    }
    // Piers under an elevated way, spaced by distance so they do not depend on how many nodes OSM has.
    if (elevated) for (let s = 14, k = 0; s < l.s[last] - 5; s += 24) {
      while (l.s[k + 1] < s) k++;
      const u = (s - l.s[k]) / (l.s[k + 1] - l.s[k]);
      const x = blend(l.p[k][0], l.p[k + 1][0], u), z = blend(l.p[k][1], l.p[k + 1][1], u);
      const base = terrainAt(x, z) - 0.35, top = blend(l.y[k], l.y[k + 1], u) - SLAB;
      if (top - base < 2.4 || !network.support(x, z, 0.99, base, top, l)) continue;
      const nx = blend(frames[k][0], frames[k + 1][0], u), nz = blend(frames[k][1], frames[k + 1][1], u);
      columns.push(pier(tiles.get(x, z, 'conc'), x, z, Math.atan2(nx, nz), base, top, wall, dark,
        { r: Math.min(0.85, hw * 0.24), cap: Math.max(1.4, hw * 0.82), neck: Math.min(1.05, hw * 0.3), depth: 0.8, height: 1.05, pads: hw * 0.5 }));
    }
  }
  const ends = new Map(), spot = (q, i = 0, j = 0) => `${Math.floor(q[0]) + i}:${Math.floor(q[2]) + j}`;
  for (const w of pieces) for (const q of [w.a, w.b]) { const k = spot(q); if (!ends.has(k)) ends.set(k, []); ends.get(k).push([q, w]); }
  const runsOn = (q, w) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const [p, o] of ends.get(spot(q, i, j)) || []) if (o !== w && Math.abs(p[1] - q[1]) < .5 && Math.hypot(p[0] - q[0], p[2] - q[2]) < .75) return true; return false; };
  for (const w of pieces) {
    const { concrete, a, b, c, d, n, top } = w, h0 = runsOn(a, w) ? top : top * .3, h1 = runsOn(b, w) ? top : top * .3, up = (q, h) => [q[0], q[1] + h, q[2]];
    concrete.quad(a, b, up(b, h1), up(a, h0), n.map((v) => -v), null, wall);
    concrete.quad(up(d, h0), up(c, h1), up(b, h1), up(a, h0), [0, 1, 0], null, wall);
    concrete.quad(up(d, -.03), up(c, -.03), up(c, h1), up(d, h0), n, null, face);
    const along = [b[0] - a[0], 0, b[2] - a[2]];
    if (h0 < top) concrete.quad(a, d, up(d, h0), up(a, h0), along.map((v) => -v), null, face);
    if (h1 < top) concrete.quad(b, c, up(c, h1), up(b, h1), along, null, face);
  }
  // Two corners that no single way draws: beside the end of the carriageway at the turn back to the city, where the road
  // from Digha comes in 3 m narrower, and at the head of the fork before the Setu, between the slip road and the loop.
  for (const { line, paved } of CORNERS) {
    if (!links.some((l) => l.id === 1290835645)) break;
    paved.forEach((q, i) => { if (i > 1) tiles.get(q[0], q[1], 'link').quad(...[paved[0], paved[i - 1], q, q].map(([x, z, y]) => [x, y, z]), [0, 1, 0], null, asphalt); });
    for (let i = 1; i < line.length; i++) {
      const [ax, az, ay] = line[i - 1], [bx, bz, by] = line[i], L = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / L, nz = (bx - ax) / L;
      const C = tiles.get(ax, az, 'conc'), P = (x, z, y, o) => [x + nx * o, y, z + nz * o], ga = terrainAt(ax, az) - .4, gb = terrainAt(bx, bz) - .4;
      for (const o of [-.14, .14]) C.quad(P(ax, az, ga, o), P(bx, bz, gb, o), P(bx, bz, by + .87, o), P(ax, az, ay + .87, o), [nx * o, 0, nz * o], null, wall);
      C.quad(P(ax, az, ay + .87, -.14), P(bx, bz, by + .87, -.14), P(bx, bz, by + .87, .14), P(ax, az, ay + .87, .14), [0, 1, 0], null, wall);
      walls.add([ax, 0, az], [bx, 0, bz], Math.min(ay, by) + .87);
    }
  }
  // Fill the wedges between the cross-sections of ways ending on one OSM node.
  for (const sections of joins.values()) {
    if (sections.length < 2) continue;
    const ring = hull(sections.flat());
    if (ring.length < 3) continue;
    const [x, , z] = ring[0], road = tiles.get(x, z, 'link');
    for (let i = 1; i < ring.length - 1; i++) {
      road.quad(ring[0], ring[i], ring[i + 1], ring[i + 1], [0, 1, 0], null, asphalt);
    }
  }
  return { banks, walls, columns };
}
