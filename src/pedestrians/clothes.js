import * as THREE from 'three';

// The cast came with one blue sports shirt drawn on half its bodies, and a tint over blue is still blue. Here a
// person's palette colour becomes the cloth itself: the texture gives folds, seams and wear, the colour comes from
// this list, and the same colour also settles the weave, the trousers and the skin tone. Near bodies, instanced
// bodies and distant cards all run this code, so nobody changes clothes as you walk up to them.
// Three washes of each colour: the wash also changes what the person wears it with.
const shades = (list) => [1, .9, 1.07].flatMap((wash) => list.map((c) => '#' + [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(c.slice(i, i + 2), 16) * wash)).toString(16).padStart(2, '0')).join('')));
const MEN = shades(['#d2ccbf', '#8fb0c9', '#2d3f63', '#7a2a33', '#3f5a44', '#b98a3c', '#6d7076', '#3a3b40', '#6f6a45', '#7b563f', '#a797bd', '#d9a583', '#3f7f86', '#9c4a2f', '#c9d6de', '#d8c48f']);
const LADIES = shades(['#d6cdc2', '#b0324a', '#e0a13a', '#2f7a6d', '#7a3f8c', '#d8738f', '#2f5aa0', '#5f8f3c', '#c65a2c', '#8a2f5f', '#4fa3b5', '#e3c25a', '#a33c2e', '#7f8fc4', '#38465f', '#c98fb0']);
const SUITS = shades(['#8d8a84', '#2f333b', '#3b4256', '#5a4a3f', '#6f7378', '#8f8468', '#4b5a52', '#b7ab95']);
const OLDER = shades(['#e2ddd2', '#d9cfb6', '#c2cbd2', '#b59f7c', '#8f8f8a', '#7f6a58', '#a9b7a4', '#c9b7b0']);
// ref: how bright the cloth's own texture is (linear luminance), so that a palette colour comes out as written
const tee = (palettes, more) => ({ palettes, cloth: { NPC_Wardrobe: { cut: 'tee', ref: .1, weave: true } }, ...more });
const worn = (palettes, ref, weave = false, more) => ({ palettes, cloth: { NPC_Wardrobe: { cut: 'jeans', ref, weave } }, ...more });
const SUIT = { cut: 'kurti', ref: .5, print: true };
const kurta = (ref, cut, more) => ({ palettes: LADIES, salwar: true, cloth: { NPC_Wardrobe: { cut, ref, print: true }, NPC_Suit: SUIT }, ...more });
export const CLOTHES = {
  'campus-cyclist': tee(MEN), 'campus-reader': tee(LADIES), 'campus-runner': tee(LADIES),
  'riverfront-walker': tee(MEN), 'snack-vendor': tee(MEN), 'neighbourhood-parent': worn(MEN, .05), 'tea-vendor': worn(MEN, .034),
  'retired-clerk': worn(OLDER, .6, true), 'office-commuter': { palettes: SUITS, cloth: { NPC_Wardrobe: { cut: 'suit', ref: .021 } }, leather: true },
  // the women in a salwar suit (suits.js): the shirt is the bodice of the kurta, whatever is below it the salwar
  'market-shopper': kurta(.1, 'tee', { leggings: true }), 'office-associate': kurta(.1, 'tee'), 'retired-teacher': kurta(.1, 'tee'),
  'office-administrator': kurta(.05, 'jeans', { leggings: true }),
  'patna-clerk': { palettes: MEN, cloth: { NPC_Wardrobe: { cut: 'all', ref: .125 }, NPC_Trousers: { cut: 'legs', ref: 1 } } },
  'patna-vendor': { palettes: OLDER, cloth: { NPC_Wardrobe: { cut: 'all', ref: .22 }, NPC_Lungi: { cut: 'legs', ref: .06 } }, lungi: true },
  'patna-shop-worker': { palettes: LADIES, salwar: true, cloth: { NPC_Trousers: { cut: 'legs', ref: .5 }, NPC_Wardrobe: { cut: 'all', ref: .125, print: true }, NPC_Suit: SUIT } },
  'patna-saree-shopper': { palettes: LADIES, cloth: { NPC_Wardrobe: { cut: 'all', ref: .026 }, NPC_Saree: { cut: 'border', ref: .07, print: true }, NPC_Pallu: { cut: 'border', ref: .07, print: true } } },
};
export function clothOf(tpl, name) {
  if (!tpl.clothes) return null;
  if (tpl.clothOf?.[name] !== undefined) return tpl.clothOf[name];
  const { cloth, leggings = false, salwar = leggings, lungi = false, leather = false, sleeve = null } = tpl.clothes;
  const own = cloth[name] || (name === 'NPC_Skin' ? { cut: 'skin' } : name === 'NPC_Shoes' ? { cut: 'shoes' } : null);
  return (tpl.clothOf ||= {})[name] = own && { ...own, leggings, salwar, lungi, leather, ...(sleeve && /^(skin|tee|jeans|all)$/.test(own.cut) && { sleeve, print: true }) };
}
export const clothKey = (cloth) => '-cloth-' + cloth.cut + (cloth.ref || '') + (cloth.weave ? 'w' : '') + (cloth.leggings ? 'l' : '') + (cloth.salwar ? 's' : '') + (cloth.lungi ? 'g' : '') + (cloth.leather ? 'h' : '') + (cloth.print ? 'p' : '') + (cloth.sleeve ? cloth.sleeve.map((v) => v.toFixed(3)).join() : '');

// The same choice in the shader and here (the cards need it): no sines, so both round alike.
const PICK = [[37.17, 61.73, 23.39], [53.11, 17.91, 71.27]];
const BELOW = [[.34, [.075, .118, .2]], [.52, [.032, .045, .075]], [.68, [.115, .118, .125]], [.84, [.30, .225, .135]], [1, [.03, .03, .032]]];
const LUNGI = [[.3, [.03, .12, .085]], [.55, [.045, .07, .13]], [.75, [.16, .035, .04]], [1, [.13, .10, .075]]];
const LEG = .16;   // the cards bake every trouser leg in this grey
const vec = (v) => 'vec3(' + v.map((n) => n.toFixed(4)).join(', ') + ')';
export const INK = { plain: .8, skin: .867, legs: .933, cloth: 1 };   // how the card atlas tells them apart, in alpha
export function lowerOf(tpl, palette, out = new THREE.Vector4()) {
  if (!tpl.clothes || !palette) return out.set(1, 1, 1, .8);
  const { r, g, b } = new THREE.Color(palette), [x, y] = PICK.map((p) => { const v = r * p[0] + g * p[1] + b * p[2]; return v - Math.floor(v); });
  const c = (tpl.clothes.leggings || tpl.clothes.salwar) ? (x < .45 ? [.62, .58, .50] : [r * .3, g * .3, b * .3]) : (tpl.clothes.lungi ? LUNGI : BELOW).find((row) => y < row[0])[1];
  // w: the skin tone, plus 1 or 2 for a checked or striped shirt, which a card shows as its average, or 3 or 4 for
  // cloth printed with small gold or pale flowers, and 5 or 6 where that is only the skirt of a saree
  const weave = tpl.clothes.cloth.NPC_Wardrobe?.weave ? x < .22 ? 1 : x < .42 ? 2 : 0 : (tpl.clothes.salwar || tpl.clothes.cloth.NPC_Saree) && x < .6 ? (x < .3 ? 3 : 4) + (tpl.clothes.cloth.NPC_Saree ? 2 : 0) : 0;
  return out.set(c[0] / LEG, c[1] / LEG, c[2] / LEG, Math.min(.99, y) + weave);
}

const LOWER = (cloth) => cloth.salwar ? '(vPick.x < .45 ? vec3(.62, .58, .50) : vCloth * .3)'
  : '(' + (cloth.lungi ? LUNGI : BELOW).map(([to, c], i, all) => (i < all.length - 1 ? `vPick.y < ${to} ? ` : '') + vec(c)).join(' : ') + ')';

const TOP = {
  // royal blue shirt with orange piping, over blue denim that is far less pure
  tee: 'float top = 1. - smoothstep(.09, .16, ink.r / max(ink.b, .004)) + piping;',
  jeans: 'float top = 1. - smoothstep(1.35, 1.75, ink.b / max(ink.r, .004));',
  suit: 'float top = 1. - smoothstep(.09, .2, inkLight);',
  border: 'float top = 1. - smoothstep(4.4, 6., ink.r / max(ink.b, .004));',
  kurti: 'float top = 1. - smoothstep(1.35, 1.75, ink.b / max(ink.r, .004)), gold = smoothstep(4.4, 6., ink.r / max(ink.b, .004));',
  all: 'float top = 1.;', legs: 'float top = 0.;',
};
// a sleeve down to the elbow, on the skin of the arm: where the arm starts, its direction, how far the cloth goes, and
// how far forward the arm lies
const onArm = ([x, y, dx, dy]) => `vec2 onArm = vec2(abs(vRest.x), vRest.y) - vec2(${x.toFixed(4)}, ${y.toFixed(4)});
      float down = dot(onArm, vec2(${dx.toFixed(4)}, ${dy.toFixed(4)})), across = onArm.x * ${dy.toFixed(4)} - onArm.y * ${dx.toFixed(4)};`;
// The small flowers of the cloth. They go round the body, and round each arm on its own: the shirt's cuff and the sleeve
// that goes on below it carry one pattern, and where the two meet nothing shows.
const printOf = (cloth) => `vec2 at = vec2(atan(vRest.x, vRest.z + .02) * .2, vRest.y) / .045;
      ${cloth.sleeve ? `if (down > .0 && abs(across) < .075) at = vec2(atan(across, vRest.z - ${cloth.sleeve[5].toFixed(4)}) * .95493, down / .045);` : ''}
      at.x += .5 * mod(floor(at.y), 2.);
      float buti = smoothstep(.24, .14, length(fract(at) - .5)) * (1. - smoothstep(.2, .6, fwidth(at.y)));
      ${cloth.sleeve ? 'if (abs(across) < .08) buti *= smoothstep(.0, .022, abs(down));   // no half flowers along the armhole' : ''}
      if (vPick.x < .6) dye = mix(dye, vPick.x < .3 ? vec3(.62, .42, .13) : dye * .25 + .5, buti * .85);`;
const sleeveOf = (cloth, card) => `
      float sleeve = step(.03, down) * step(down, ${cloth.sleeve[4].toFixed(4)}) * step(abs(across), .1);
      vec3 dye = vCloth; ${card ? '' : printOf(cloth)}
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(dye * .9, vCloth * .55, step(${(cloth.sleeve[4] - .014).toFixed(4)}, down)), sleeve); clothInk = mix(clothInk, ${INK.cloth.toFixed(1)}, sleeve);`;
export const SKIN_TONE = (pick) => `mix(vec3(.66, .60, .56), vec3(1.10, 1.08, 1.06), ${pick})`;
export function clothShader(shader, cloth, colour, card = false) {   // colour: a THREE.Color, or null for one per instance
  if (colour) shader.uniforms.clothColour = { value: colour };
  shader.vertexShader = `${colour ? 'uniform vec3 clothColour;' : ''} flat varying vec3 vCloth; flat varying vec2 vPick; varying vec3 vRest;\n` +
    shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      vCloth = ${colour ? 'clothColour' : 'instanceColor'}; vRest = position;
      vPick = fract(vec2(dot(vCloth, ${vec(PICK[0])}), dot(vCloth, ${vec(PICK[1])})));`);
  const lower = card ? `vec3(${LEG})` : LOWER(cloth), trousers = ['tee', 'jeans', 'legs', 'kurti'].includes(cloth.cut);
  const ink = `
      #ifdef USE_MAP
        vec3 ink = sampledDiffuseColor.rgb;
      #else
        vec3 ink = vec3(.5);
      #endif
      float inkLight = dot(ink, vec3(.2126, .7152, .0722)), piping = smoothstep(1.4, 2.2, ink.r / max(ink.b, .004));`;
  const code = cloth.cut === 'skin' ? `
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.2126, .7152, .0722))), diffuseColor.rgb, .8);
      ${card ? '' : `diffuseColor.rgb *= ${SKIN_TONE('vPick.y')};`}
      float clothInk = ${INK.skin};
      ${cloth.leggings ? `float leg = (1. - smoothstep(.77, .79, vRest.y)) * smoothstep(.135, .15, vRest.y) * (1. - step(.3, abs(vRest.x)));
      diffuseColor.rgb = mix(diffuseColor.rgb, ${lower}, leg); clothInk = mix(clothInk, ${INK.legs}, step(.5, leg));` : ''}${cloth.sleeve ? onArm(cloth.sleeve) + sleeveOf(cloth, card) : ''}`
    : cloth.cut === 'shoes' ? `${ink}
      // the orange pair becomes ordinary leather; cards are baked in one colour for all, dark brown
      vec3 hide = ${card ? 'vec3(.042, .028, .021)' : `vPick.x < .4 ? vec3(.022, .02, .02) : vPick.x < .75 ? vec3(.065, .034, .02) : vec3(.17, .10, .055)`};
      diffuseColor.rgb = mix(ink, hide * clamp(inkLight / ${cloth.leather ? '.4' : '.12'}, .3, 1.8), ${cloth.leather ? '1.' : 'smoothstep(2., 3.5, ink.r / max(ink.b, .004))'});
      float clothInk = ${INK.plain};` : `${ink}
      ${TOP[cloth.cut]}
      ${cloth.sleeve ? onArm(cloth.sleeve) : ''}
      ${cloth.cut === 'tee' && cloth.salwar ? `// under a kurta there is no waistband: all of it above the legs is one cloth, without the sports shirt's stripes
      top = smoothstep(.80, .83, vRest.y);` : cloth.cut === 'tee' ? `// stitching and scuffs on the jeans are as orange as the shirt's piping, and the badge on the chest is shirt too
      top = max((top - piping * (1. - smoothstep(.96, .99, vRest.y))) * smoothstep(.80, .83, vRest.y), smoothstep(1.04, 1.06, vRest.y));` : cloth.cut === 'jeans' && !cloth.leggings ? 'top *= smoothstep(.70, .74, vRest.y);' : ''}
      vec3 dye = vCloth;
      ${cloth.weave && !card ? `vec2 yarn = vec2(atan(vRest.x, vRest.z + .02) * .17, vRest.y) / .034, haze = fwidth(yarn);
      vec2 soft = .04 + haze * .3, line = mix(smoothstep(.26 + soft, .26 - soft, abs(fract(yarn) - .5)), vec2(.52), smoothstep(.35, .8, haze));   // far off, the average of the weave
      if (vPick.x < .22) dye *= 1. - .30 * line.x - .30 * line.y;
      else if (vPick.x < .42) dye = mix(dye, dye * .42, line.x * .8);` : ''}
      ${cloth.print && !card ? printOf(cloth) : ''}
      vec3 made = dye * clamp(inkLight / ${cloth.ref.toFixed(4)}, ${cloth.cut === 'tee' ? .55 : .2}, 1.7);
      ${cloth.cut !== 'tee' ? '' : cloth.salwar ? 'made = mix(dye, made, smoothstep(.16, .09, ink.r / max(ink.b, .004)));' : 'made = mix(made, vCloth * .55, piping);'}
      vec3 below = ${trousers ? `${lower} * mix(1., clamp(inkLight / ${cloth.cut === 'legs' || cloth.cut === 'kurti' ? cloth.ref.toFixed(2) : '.16'}, .3, 1.7), ${cloth.salwar ? '.22' : '.65'})` : 'ink'};
      ${cloth.cut === 'kurti' ? 'made = mix(made, ink * .8, gold);' : ''}
      diffuseColor.rgb = mix(below, made, clamp(top, 0., 1.));
      float clothInk = top > .5 ? 1. : ${trousers ? INK.legs : INK.plain};`;
  // stands in for the plain multiplication by the instance or vertex colour
  shader.fragmentShader = 'flat varying vec3 vCloth; flat varying vec2 vPick; varying vec3 vRest;\n' + shader.fragmentShader.replace('#include <color_fragment>', code);
}

// One material per garment and colour, shared by everyone near who wears it.
const made = new WeakMap(), undyedOf = new WeakMap();
// The warm-up before the first frame dresses the templates in such copies while the cards are baked from them. A copy
// has no portrait on record, and the whole crowd was baked without eyes, brows and moustaches: bake from the original.
export const undyed = (material) => undyedOf.get(material) || material;
export function dressedMaterial(base, cloth, palette) {
  let all = made.get(base); if (!all) made.set(base, all = new Map());
  if (!all.has(palette)) {
    const material = base.clone(), colour = new THREE.Color(palette);
    undyedOf.set(material, base);
    if (!cloth || cloth.cut !== 'skin') material.color.multiply(colour);
    if (!cloth) { all.set(palette, material); return material; }
    const before = base.onBeforeCompile, key = base.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => { before.call(material, shader, renderer); clothShader(shader, cloth, colour); };
    material.customProgramCacheKey = () => key + clothKey(cloth);
    all.set(palette, material);
  }
  return all.get(palette);
}

// Three of the cast had a fringe that covered an eye like a visor. They wear someone else's haircut, set by the eyes.
const HAIRCUT = { 'riverfront-walker': 'office-commuter', 'snack-vendor': 'tea-vendor', 'office-associate': 'market-shopper' };
export function cutHair(cast) {
  const part = (tpl, name) => { let found; tpl?.root.traverse((m) => { if (m.isSkinnedMesh && m.material.name === name) found ||= m; }); return found; };
  const eyes = (tpl) => { const { geometry } = part(tpl, 'NPC_Eyes'); geometry.computeBoundingBox(); return geometry.boundingBox.getCenter(new THREE.Vector3()); };
  for (const [name, from] of Object.entries(HAIRCUT)) {
    const tpl = cast.find((t) => t.name === name), donor = cast.find((t) => t.name === from), hair = part(tpl, 'NPC_Hair'), other = part(donor, 'NPC_Hair');
    if (!hair || !other || !part(tpl, 'NPC_Eyes') || !part(donor, 'NPC_Eyes')) continue;
    const head = hair.skeleton.bones.findIndex((b) => /Head$/.test(b.name)); if (head < 0) continue;
    const move = eyes(tpl).sub(eyes(donor)), g = other.geometry.clone().translate(move.x, move.y, move.z), n = g.attributes.position.count;
    // long hair also lies on the neck and the back: keep every strand with its own bone
    const bone = other.skeleton.bones.map((b) => { const i = hair.skeleton.bones.findIndex((own) => own.name === b.name); return i < 0 ? head : i; });
    const from4 = other.geometry.attributes.skinIndex, joints = new Uint16Array(n * 4);
    for (let i = 0; i < n * 4; i++) joints[i] = bone[from4.getComponent(i >> 2, i & 3)];
    g.setAttribute('skinIndex', new THREE.BufferAttribute(joints, 4));
    hair.geometry = g; hair.material = other.material;
  }
}

// The vendor's shirt hangs over the top of the lungi and came through it at the back in torn patches: tuck it in.
const TUCK = [.945, .985];
export function tuckShirt(cast) {
  cast.find((t) => t.name === 'patna-vendor')?.root.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material.name !== 'NPC_Wardrobe') return;
    const at = mesh.geometry.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const x = at.getX(i), y = at.getY(i); if (y > TUCK[1] || Math.abs(x) > .25) continue;
      const k = 1 - .2 * Math.min(1, (TUCK[1] - y) / (TUCK[1] - TUCK[0]));
      at.setXYZ(i, x * k, y, .03 + (at.getZ(i) - .03) * k);
    }
    at.needsUpdate = true;
  });
  for (const tpl of cast) if (/^(patna-(clerk|saree-shopper|traffic-officer)|tea-vendor)$/.test(tpl.name)) insetSkin(tpl, tpl.name === 'patna-traffic-officer' ? { shoulders: 1.5 } : {});
  const officer = cast.find((t) => t.name === 'patna-traffic-officer'); if (officer) centreSleeves(officer);
}

// The forearms of her shirt hung beside the arms, and the wrists stood out through the side of the sleeve: the cloth is
// moved over, more and more towards the cuff, until the arm is in the middle of it.
function centreSleeves(tpl) {
  const { smoothstep } = THREE.MathUtils, shirts = [], skins = [], v = new THREE.Vector3();
  tpl.root.traverse((m) => { if (m.isSkinnedMesh) (m.material.name === 'NPC_Wardrobe' ? shirts : m.material.name === 'NPC_Skin' ? skins : []).push(m); });
  for (const side of ['Left', 'Right']) for (const shirt of shirts) {
    const skin = skins.find((m) => m.userData.crowdDetail === shirt.userData.crowdDetail); if (!skin) continue;
    const joint = (name) => new THREE.Vector3().setFromMatrixPosition(shirt.skeleton.boneInverses[shirt.skeleton.bones.findIndex((b) => b.name.replace(/^mixamorig:?/, '').replace(/_\d+$/, '') === side + name)].clone().invert()).applyMatrix4(shirt.bindMatrixInverse);
    const elbow = joint('ForeArm'), way = joint('Hand').sub(elbow), length = way.length(); way.divideScalar(length);
    // of every corner near the forearm: how far along it is, and where it lies beside the line from elbow to wrist
    const each = (m, fn) => { const at = m.geometry.attributes.position; for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).sub(elbow); const t = v.dot(way); v.addScaledVector(way, -t); if (t > 0 && t < length * 1.25 && v.length() < .13) fn(i, t / length, v, at); } };
    const middle = (m) => { const box = new THREE.Box3(); each(m, (i, t, off) => { if (t > .78 && t < 1.02) box.expandByPoint(off); }); return box.isEmpty() ? null : box.getCenter(new THREE.Vector3()); };
    const arm = middle(skin), cuff = middle(shirt); if (!arm || !cuff) continue;
    const move = arm.sub(cuff), at = shirt.geometry.attributes.position.clone();
    each(shirt, (i, t) => { const k = smoothstep(t, .1, .8); at.setXYZ(i, at.getX(i) + move.x * k, at.getY(i) + move.y * k, at.getZ(i) + move.z * k); });
    shirt.geometry.setAttribute('position', at);
    // and the arm in it a little thinner, up to the cuff
    const own = skin.geometry.attributes.position.clone();
    each(skin, (i, t, off) => { const k = .011 * smoothstep(t, .2, .35) * (1 - smoothstep(t, .82, .95)) / (off.length() || 1); own.setXYZ(i, own.getX(i) - off.x * k, own.getY(i) - off.y * k, own.getZ(i) - off.z * k); });
    skin.geometry.setAttribute('position', own);
  }
}

// A bare shoulder or knee cut through the clothes in pale chips, worst on the compact bodies with their few corners.
// Under the cloth, from the collar to above the short cuff and down the legs, the skin steps back.
export function insetSkin(tpl, { legs = 1, shoulders = 1 } = {}) {
  const { smoothstep } = THREE.MathUtils, skins = []; let eyes;
  tpl.root.traverse((m) => { if (m.isMesh && m.material.name === 'NPC_Eyes') eyes = m; else if (m.isMesh && m.material.name === 'NPC_Skin') skins.push(m); });
  if (!eyes) return;
  eyes.geometry.computeBoundingBox();
  const top = eyes.geometry.boundingBox.getCenter(new THREE.Vector3()).y;
  for (const { geometry } of skins) {
    const { position, normal } = geometry.attributes, at = position.clone();
    for (let i = 0; i < at.count; i++) {
      const x = Math.abs(at.getX(i)), y = at.getY(i), drop = top - y;
      const inset = legs * .014 * smoothstep(y, .14, .2) * (1 - smoothstep(y, .86, .95)) * (x < .3 ? 1 : 0)
        + shoulders * .018 * smoothstep(x, .049, .08) * (1 - smoothstep(x, .19, .23)) * smoothstep(drop, .09, .125) * (1 - smoothstep(drop, .36, .46));
      if (inset) at.setXYZ(i, at.getX(i) - inset * normal.getX(i), y - inset * normal.getY(i), at.getZ(i) - inset * normal.getZ(i));
    }
    geometry.setAttribute('position', at);
  }
}
