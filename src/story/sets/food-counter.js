// A roadside kitchen's order counter on the promenade: a steel-topped counter with a painted front, a glass case of
// snacks, pots on a stove, packed parcels and a tarpaulin with a bulb. Raghu collects a delivery here.
import * as THREE from 'three';
import { StageLight } from '../lights.js';
import { Batch, DEVA, LATIN, box, canvasTex, cyl, place, rbox, rng, rod, tint, wispTex } from './kit.js';

const PI = Math.PI;
export const orderPaper = (own) => own.std({ roughness: .92, map: own.tex(canvasTex(256, 320, (g, w, h) => {
  const R = rng(12);
  g.fillStyle = '#c6935c'; g.fillRect(0, 0, w, h);
  for (let k = 0; k < 900; k++) { g.fillStyle = `rgba(${R() < .5 ? '90,58,28' : '240,205,150'},${R() * .1})`; g.fillRect(R() * w, R() * h, 1 + R() * 9, 1); }
  for (const y of [.13, .6]) { g.fillStyle = 'rgba(70,42,18,.28)'; g.fillRect(0, h * y, w, 2); g.fillStyle = 'rgba(255,230,190,.25)'; g.fillRect(0, h * y + 2, w, 2); }
  for (let k = 0; k < 7; k++) { g.strokeStyle = `rgba(80,50,24,${.06 + R() * .1})`; g.beginPath(); g.moveTo(R() * w, R() * h); g.lineTo(R() * w, R() * h); g.stroke(); }
})) });
// A kraft carry bag hanging from its two twisted handles; the origin is where a hand holds them.
export function orderBag(own, company) {
  const bag = new THREE.Group(), paper = orderPaper(own);
  const add = (geo, mat) => { const m = new THREE.Mesh(own.geo(geo), mat); m.castShadow = m.receiveShadow = true; bag.add(m); return m; };
  const body = new THREE.BoxGeometry(.235, .27, .13, 6, 8, 3), q = body.attributes.position;
  for (let i = 0; i < q.count; i++) {
    const t = q.getY(i) / .27 + .5, x = q.getX(i), z = q.getZ(i);
    // gussets draw in and the mouth closes toward the handles; the food inside fills the lower half
    const pinch = Math.max(0, t - .45) / .55;
    q.setX(i, x * (1 + .03 * Math.sin(t * PI)) - Math.sign(x) * (Math.abs(x) > .11 && Math.abs(z) < .03 ? .018 * pinch : 0));
    q.setZ(i, z * (1.06 - .42 * pinch) + Math.sin(x * 38 + t * 5) * .0022);
  }
  body.computeVertexNormals();
  add(body.translate(0, -.225, 0), paper);
  const cord = own.std({ color: 0x8c6336, roughness: .95 });
  for (const side of [-1, 1]) {
    const arc = new THREE.CatmullRomCurve3([[-.055, -.1, .026], [-.05, -.045, .018], [-.028, -.006, .005], [0, .004, .003], [.028, -.006, .005], [.05, -.045, .018], [.055, -.1, .026]].map(([x, y, z]) => new THREE.Vector3(x, y, z * side)));
    add(new THREE.TubeGeometry(arc, 28, .0032, 7), cord);
  }
  const label = own.tex(canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#0d6b64'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold 96px ${LATIN}`; g.fillText(company, w / 2, h * .42); g.font = `600 34px ${LATIN}`; g.fillText('HOT  •  FRESH  •  SEALED', w / 2, h * .78);
  }));
  const front = new THREE.PlaneGeometry(.13, .065, 6, 2), sticker = own.std({ map: label, roughness: .6, side: THREE.DoubleSide });
  for (const side of [-1, 1]) add(front.clone().rotateY(side < 0 ? PI : 0).translate(0, -.262, side * .0735), sticker).castShadow = false;
  front.dispose();
  return bag;
}

// at: { x, y, z, yaw } of the counter's middle, its front along local +z
export function buildFoodCounter({ own, scene, world, at, hindi, latin, company, night = false }) {
  const group = new THREE.Group();
  group.name = 'story:food-counter'; group.position.set(at.x, at.y, at.z); group.rotation.y = at.yaw;
  const B = new Batch(), R = rng(77), paint = tint;
  const matte = own.std({ vertexColors: true, roughness: .84 }), gloss = own.std({ vertexColors: true, roughness: .42 });
  const steel = own.std({ color: 0xbfc4c8, metalness: .82, roughness: .34 }), alloy = own.std({ color: 0xa9aaa8, metalness: .7, roughness: .5 });
  const glass = own.std({ color: 0xe6f2f2, roughness: .08, transparent: true, opacity: .2, depthWrite: false });
  const lathe = (pts, x, y, z, seg = 24) => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg).translate(x, y, z);
  const W = 1.7, D = .66, TOP = .9;

  // painted sheet-metal body on a timber frame
  const body = own.std({ roughness: .62, map: own.tex(canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = '#8f2f22'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${R() < .5 ? '40,14,8' : '235,170,130'},${R() * .09})`; g.fillRect(R() * w, R() * h, 2 + R() * 26, 1 + R() * 3); }
    for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(70,34,18,${.2 + R() * .35})`; const x = R() * w; g.fillRect(x, h * (.82 + R() * .1), 2 + R() * 9, h * .2); }
    const dirt = g.createLinearGradient(0, h * .55, 0, h); dirt.addColorStop(0, 'rgba(62,46,30,0)'); dirt.addColorStop(1, 'rgba(62,46,30,.55)'); g.fillStyle = dirt; g.fillRect(0, 0, w, h);
  })) });
  B.add(body, box(W - .06, TOP - .12, D - .06, 0, TOP / 2 + .03, 0));
  for (const x of [-W / 2 + .03, W / 2 - .03]) for (const z of [-D / 2 + .03, D / 2 - .03]) B.add(matte, paint(box(.055, TOP - .02, .055, x, TOP / 2, z), 0x4d2f1a));
  B.add(steel, place(rbox(W + .08, .034, D + .1, .012), 0, TOP - .017, 0), box(W + .08, .05, .012, 0, TOP - .045, D / 2 + .046));
  // painted board on the front
  const board = own.tex(canvasTex(1024, 384, (g, w, h) => {
    g.fillStyle = '#f0e2bf'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8f2f22'; g.lineWidth = 12; g.strokeRect(16, 16, w - 32, h - 32);
    g.textAlign = 'center'; g.fillStyle = '#8f1f18'; g.font = `bold 138px ${DEVA}`; g.fillText(hindi, w / 2, 172, w - 90);
    g.fillStyle = '#1d3f3a'; g.font = `bold 62px ${LATIN}`; g.fillText(latin.toUpperCase(), w / 2, 262, w - 100);
    g.fillStyle = '#4a3320'; g.font = `600 40px ${LATIN}`; g.fillText('PURI SABZI  •  LITTI CHOKHA  •  THALI', w / 2, 326, w - 120);
    for (let k = 0; k < 520; k++) { g.fillStyle = `rgba(${k % 3 ? '60,40,20' : '255,250,235'},${.03 + R() * .08})`; g.fillRect(R() * w, R() * h, 2 + R() * 14, 1 + R() * 5); }
  }));
  B.add(own.std({ map: board, roughness: .6 }), box(1.3, .487, .016, 0, .5, D / 2 - .018));

  // glass case: trays of samosa and litti
  const cx = -.47, cw = .62, ch = .34, cd = .4;
  for (const y of [0, ch]) for (const z of [-cd / 2, cd / 2]) B.add(alloy, box(cw, .014, .014, cx, TOP + .007 + y, z));
  for (const y of [0, ch]) for (const x of [-cw / 2, cw / 2]) B.add(alloy, box(.014, .014, cd, cx + x, TOP + .007 + y, 0));
  for (const x of [-cw / 2, cw / 2]) for (const z of [-cd / 2, cd / 2]) B.add(alloy, box(.014, ch, .014, cx + x, TOP + ch / 2, z));
  B.add(glass, box(cw, ch, .004, cx, TOP + ch / 2, cd / 2), box(.004, ch, cd, cx - cw / 2, TOP + ch / 2, 0), box(.004, ch, cd, cx + cw / 2, TOP + ch / 2, 0), box(cw, .004, cd, cx, TOP + ch, 0));
  B.add(steel, box(cw - .03, .008, cd - .03, cx, TOP + .03, 0), box(cw - .03, .006, cd - .06, cx, TOP + .185, 0));
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
    const g = new THREE.ConeGeometry(.041, .062, 4, 1); g.scale(1, 1, .7);
    B.add(matte, paint(place(g, cx - .24 + i * .096 + (R() - .5) * .012, TOP + .062, -.13 + j * .087, (R() - .5) * .3, R() * 3, (R() - .5) * .3), [0xb9772f, 0xc88a3c, 0xa9682a][(R() * 3) | 0]));
  }
  for (let i = 0; i < 7; i++) for (let j = 0; j < 4; j++) B.add(matte, paint(place(new THREE.SphereGeometry(.033, 12, 9).scale(1, .84, 1), cx - .245 + i * .081 + (R() - .5) * .01, TOP + .216, -.12 + j * .078), [0xa77b4c, 0x94683c, 0xb58a58][(R() * 3) | 0]));

  // two big pots on a low stove behind the parcels, with their lids
  B.add(steel, place(rbox(.5, .05, .28, .012), .58, TOP + .025, -.17));
  const pot = (x, z, r, h, tilt) => {
    B.add(alloy, lathe([[0, 0], [r * .78, 0], [r * .98, h * .22], [r, h * .55], [r * .9, h * .9], [r * 1.05, h], [r * 1.05, h + .008], [r * .86, h * .93], [0, h * .9]], x, TOP + .05, z));
    B.add(steel, place(lathe([[0, .038], [.016, .036], [.016, .018], [r * .6, .014], [r, 0], [0, 0]], 0, 0, 0), x, TOP + .056 + h, z, tilt, 0, tilt * .6));
  };
  pot(.45, -.17, .12, .17, 0); pot(.72, -.17, .1, .14, .12);

  // packed parcels: foil boxes in stacks, a roll of paper bags and the bill pad
  const foil = own.std({ color: 0xd4d7da, metalness: .75, roughness: .38 });
  for (const [x, z, n, turn] of [[.3, .16, 3, .1], [.49, .2, 2, -.12]]) for (let k = 0; k < n; k++) {
    B.add(foil, place(rbox(.165, .04, .12, .008), x + (R() - .5) * .008, TOP + .022 + k * .05, z, 0, turn + (R() - .5) * .08));
    B.add(matte, paint(place(rbox(.17, .006, .125, .002), x, TOP + .046 + k * .05, z, 0, turn), 0xf2efe6));
  }
  for (let k = 0; k < 5; k++) B.add(matte, paint(box(.1, .003, .15, .72, TOP + .002 + k * .003, .18, k * .05), k % 2 ? 0xf0ead8 : 0xe4dcc4));
  B.add(gloss, paint(rod([.69, TOP + .019, .15], [.75, TOP + .019, .23], .004, 6), 0x1f4fa0));

  // four poles and a blue tarpaulin that sags between them
  const cloth = own.std({ roughness: .9, side: THREE.DoubleSide, map: own.tex(canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#2c5f93'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { g.fillStyle = 'rgba(10,26,48,.14)'; g.fillRect(0, y, w, 1); }
    for (let k = 0; k < 1700; k++) { g.fillStyle = `rgba(${R() < .6 ? '20,30,46' : '215,226,236'},${R() * .07})`; g.fillRect(R() * w, R() * h, 2 + R() * 30, 1 + R() * 3); }
    g.fillStyle = '#d9dcd6'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
  })) });
  const px = W / 2 + .12, back = -1.25, front = .5;
  for (const x of [-px, px]) for (const [z, h] of [[back, 2.62], [front, 2.36]]) B.add(matte, paint(cyl(.02, .025, h, 10, x, h / 2, z), 0x8f7443));
  for (const [z, y] of [[back, 2.62], [front, 2.36]]) B.add(matte, paint(rod([-px - .16, y, z], [px + .16, y, z], .016, 8), 0x86693a));
  const sheet = new THREE.PlaneGeometry(2 * px + .3, 2.15, 24, 20), q = sheet.attributes.position;
  for (let i = 0; i < q.count; i++) {
    const u = q.getX(i), t = (q.getY(i) + 1.075) / 2.15, sag = Math.sin(t * PI) ** 2 * .05 + Math.cos(u * 4.1) * .012 + Math.abs(u) ** 4 * .02;
    q.setXYZ(i, u, 2.665 - t * .32 - sag * .8, -1.45 + t * 2.15);
  }
  sheet.computeVertexNormals();
  const edge = new THREE.PlaneGeometry(2 * px + .3, .16, 44, 2), e = edge.attributes.position;
  for (let i = 0; i < e.count; i++) { const u = e.getX(i), d = .08 - e.getY(i); e.setXYZ(i, u, 2.345 - Math.cos(u * 4.1) * .01 - Math.abs(u) ** 4 * .016 - d * (1 + .14 * Math.cos(u * 23)), .7 + Math.sin(u * 16) * .08 * d); }
  edge.computeVertexNormals();
  B.add(cloth, sheet, edge);
  B.add(matte, paint(rod([.05, 2.5, -.3], [.05, 2.14, -.3], .004, 5), 0x1b1b1b), paint(cyl(.016, .018, .045, 10, .05, 2.12, -.3), 0x1b1b1b));
  const bulb = own.mat(new THREE.MeshBasicMaterial({ color: night ? 0xffe2a6 : 0xe9e4d6 }));
  B.add(bulb, new THREE.SphereGeometry(.034, 14, 10).translate(.05, 2.068, -.3));
  if (night) { const lamp = new StageLight(0xffd6a0, 9, 6); lamp.position.set(.05, 2, .1); group.add(lamp); }
  // water can and a bin beside the counter
  B.add(gloss, paint(cyl(.14, .14, .4, 20, 1.08, .2, -.5), 0x3f86c2), paint(cyl(.05, .09, .07, 16, 1.08, .435, -.5), 0x3f86c2), paint(cyl(.04, .04, .05, 14, 1.08, .49, -.5), 0xe7ecef));
  B.add(gloss, paint(lathe([[0, 0], [.13, 0], [.16, .34], [.172, .35], [.15, .34], [0, .3]], -1.07, 0, .05), 0x275f45));
  B.build(group, own, { name: 'food counter' });

  const order = orderBag(own, company);
  order.position.set(.06, TOP + .36, .12); order.rotation.y = .18;
  group.add(order);

  const steamMap = own.tex(wispTex(4)), puffs = [0, 1, 2, 3].map((i) => {
    const s = new THREE.Sprite(own.mat(new THREE.SpriteMaterial({ map: steamMap, transparent: true, opacity: 0, depthWrite: false, rotation: (i % 3 - 1) * .3 })));
    group.add(s); return s;
  });
  const c = Math.cos(at.yaw), s = Math.sin(at.yaw);
  own.obb(world, at.x, at.z, W / 2 + .04, D / 2 + .05, at.yaw, at.y, 1.3);
  const pitch = { x: at.x - s * .3, z: at.z - c * .3, r: 4 };   // the promenade's own stalls keep off it
  if (world) world.clearStalls = pitch;
  scene.add(group);
  return {
    group, order,
    spot: (x, z, turn = 0) => ({ x: at.x + x * c + z * s, y: at.y, z: at.z - x * s + z * c, yaw: at.yaw + turn }),
    tick(time) {
      puffs.forEach((p, i) => {
        const k = (time * .28 + i / 4) % 1;
        p.position.set((i % 2 ? .72 : .45) + Math.sin(time * .9 + i * 2) * .03 * (1 + k), TOP + .26 + k * .42, -.17);
        p.scale.set(.12 + k * .18, .2 + k * .36, 1); p.material.opacity = .3 * Math.sin(PI * k);
      });
    },
    dispose() { if (world?.clearStalls === pitch) world.clearStalls = null; group.removeFromParent(); },
  };
}
