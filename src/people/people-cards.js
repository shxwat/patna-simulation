import * as THREE from 'three';
import * as SkeletonUtils from '../../lib/addons/SkeletonUtils.js';
import { portraitShader, portraitFor } from '../pedestrians/portraits.js';
import { faceShader } from '../pedestrians/officer-face.js';
import { clothOf, clothShader, clothKey, lowerOf, undyed, INK, SKIN_TONE } from '../pedestrians/clothes.js';
import { FAR_SCAN } from '../pedestrians/scan-review.js';
import { soleLift } from './avatar.js';
import { getBones } from './rig.js';

// The cheapest crowd tier: one camera-facing card per person, cut from that person's own rig. Every template
// the crowd can draw (base cast, streamed cast, district rigs) owns one row of the atlas, rendered here from the
// same meshes and materials as its avatar, so a person keeps body, clothes and colours when the avatar is released.
// A row holds these poses, each seen from the front, the left side (mirrored for the right) and the back.
const STILL = ['idle', 'sitC', 'sitG', 'crouch'], WALK = 8, RUN = 6;
const POSES = STILL.length + WALK + RUN, VIEWS = 3;
const TALL = 2.2, WIDE = 1.1, RUN_WIDE = 1.5, BELOW = .03;   // metres covered by a cell
// Wardrobe texels are stored at full alpha, everything else at PLAIN. The atlas is premultiplied, so colour stays
// right under filtering and the alpha also tells the tint where the clothes are.
const PLAIN = INK.plain;
const SHEEN = .06, SKIN_SHEEN = .14;
const SPARE = 1;   // rows kept for a rig a district registers later
// A cell is 58 px to the metre: enough for clothes, but a face in it is a brown smear as soon as a crowd uses up the
// rigs and cards begin 10 m from the camera. So the square around the head is drawn once more, larger, in an atlas
// of its own: one picture for each still pose, one for all of the walk and one for all of the run, placed by the
// height and lean the head has in the pose at hand.
const HEAD = .42, HEADS = STILL.length + 2;   // metres covered; pictures per template
const HEAD_FROM = new Map([...STILL.map((_, k) => [k, k]), [STILL.length + 2, STILL.length], [POSES - 1, STILL.length + 1]]);

function cardMaterial(source, tpl) {
  const cloth = clothOf(tpl, source.name), garment = cloth && cloth.cut !== 'skin';
  const wardrobe = garment || source.name === 'NPC_Wardrobe', base = wardrobe && tpl.palettes?.[0];
  const material = new THREE.MeshLambertMaterial({
    map: source.map, color: source.color, side: source.side, vertexColors: source.vertexColors,
    normalMap: source.normalMap || null, normalScale: source.normalScale,
    alphaTest: source.alphaTest || (source.transparent ? .35 : 0), blending: THREE.NoBlending,
  });
  if (base && !cloth) material.color.multiply(new THREE.Color(base));
  const portrait = portraitFor(source), face = source.name === 'NPC_Skin' && tpl.faceMap;
  material.onBeforeCompile = (shader) => {
    if (portrait) portraitShader(shader, portrait, new THREE.Vector3());
    if (face) faceShader(shader, face);
    if (cloth) clothShader(shader, cloth, new THREE.Color(tpl.palettes[0]), true);
    shader.uniforms.cardInk = { value: wardrobe ? 1 : PLAIN };
    // Surfaces that turn away from the eye are darker, as they are on a rig in almost any light: without it a flat card
    // reads as cut out of paper.
    shader.fragmentShader = 'uniform float cardInk;\n' + shader.fragmentShader
      // fine stripes would alias into blotches at this size
      .replace('#include <map_fragment>', garment ? THREE.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, 1.5 )') : '#include <map_fragment>')
      .replace('#include <opaque_fragment>', 'outgoingLight *= .62 + .47 * abs(normal.z);\n#include <opaque_fragment>')
      .replace('#include <dithering_fragment>', cloth ? 'gl_FragColor = vec4(gl_FragColor.rgb * clothInk, clothInk);' : 'gl_FragColor = vec4(gl_FragColor.rgb * cardInk, cardInk);');
  };
  material.customProgramCacheKey = () => 'card-bake' + (portrait ? '-portrait' : '') + (face ? '-face' : '') + (cloth ? clothKey(cloth) : '');
  return material;
}

export class PeopleCards {
  constructor(scene, templates, capacity, { low = false } = {}) {
    this.templates = templates;   // live, like the avatar pool's list
    this.capacity = capacity;
    this.rows = [];               // per template: { ready, tall }
    this.queue = [];
    this.inks = [];
    this.cell = low ? 48 : 64;
    this.stats = { ms: 0, worst: 0, renders: 0 };
    this.tints = new Map(); this.lowers = new Map();
    this.slots = new THREE.Vector2(POSES * VIEWS, 1);
    this.headSlots = new THREE.Vector2(HEADS * VIEWS, 1);
    this.mesh = this.buildMesh();
    scene.add(this.mesh);
  }

  buildMesh() {
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0);
    const attribute = (size) => new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('cardCell', this.cells = attribute(2));
    geo.setAttribute('cardTint', this.tint = attribute(3));
    geo.setAttribute('cardLower', this.lower = attribute(4));   // trousers over the baked grey, skin tone
    geo.setAttribute('cardHead', this.head = attribute(3));     // where the head is, in the card's own metres
    this.atlas = { value: null }; this.headAtlas = { value: null };
    this.sun = { value: new THREE.Vector3(0, 1, 0) };   // towards the scene's main light, as the shader's light 0
    const mat = new THREE.MeshStandardMaterial({ alphaTest: .34, alphaToCoverage: true, roughness: .9 });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.cardAtlas = this.atlas;
      shader.uniforms.cardSlots = { value: this.slots };
      shader.uniforms.headAtlas = this.headAtlas;
      shader.uniforms.headSlots = { value: this.headSlots };
      shader.uniforms.cardSun = this.sun;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec2 cardCell; attribute vec3 cardTint, cardHead; attribute vec4 cardLower;
          uniform vec2 cardSlots; uniform vec3 cardSun; varying vec3 vPrint;
          varying vec2 vCard, vHead; flat varying vec2 vHeadCell; varying vec3 vCardTint; varying vec4 vCardLower;`)
        .replace('#include <uv_vertex>', `
          vec3 cardAt = instanceMatrix[3].xyz;
          vec2 toEye = normalize(cameraPosition.xz - cardAt.xz);
          float cardScale = length(instanceMatrix[1].xyz);
          // which side of the body faces the camera
          float ahead = dot(toEye, instanceMatrix[2].xz) / cardScale, left = dot(toEye, instanceMatrix[0].xz) / cardScale;
          float cardView = ahead > .7 ? 0. : ahead < -.7 ? 2. : 1.;
          vec2 cardUv = uv;
          if (cardView == 1. && left < 0.) cardUv.x = 1. - cardUv.x;
          cardUv = mix(vec2(.012, .006), vec2(.988, .994), cardUv);
          vCard = (vec2(cardCell.x * ${VIEWS}. + cardView, cardCell.y) + cardUv) / cardSlots;
          float cardWidth = cardCell.x >= ${(STILL.length + WALK).toFixed(1)} ? ${RUN_WIDE} : ${WIDE};
          vHead = .5 + (vec2((cardUv.x - .5) * cardWidth, cardUv.y * ${TALL} - ${BELOW}) - vec2(cardView == 0. ? cardHead.x : cardView == 1. ? -cardHead.z : -cardHead.x, cardHead.y)) / ${HEAD};
          float headPose = cardCell.x < ${STILL.length}. ? cardCell.x : cardCell.x < ${STILL.length + WALK}. ? ${STILL.length}. : ${STILL.length + 1}.;
          vHeadCell = vec2(headPose * ${VIEWS}. + cardView, cardCell.y);
          float weave = floor(cardLower.w + .001);
          vCardTint = cardTint * (weave == 2. ? .76 : weave == 1. ? .69 : 1.); vPrint = vec3((cardUv.x - .5) * cardWidth, cardUv.y * ${TALL}, weave); vCardLower = vec4(cardLower.rgb, cardLower.w - weave);`)
        // A body is round: across its width the sun side, the shaded side and the lit rim average to what the
        // avatar shows. Shading the card itself that way splits it down the middle under a side sun, so the card
        // gets one normal that catches that average, and the renderer's own lights and shadows do the rest.
        .replace('#include <beginnormal_vertex>', `
          vec3 cardFront = normalize(vec3(toEye.x, .2, toEye.y)), cardSide = vec3(toEye.y, 0., -toEye.x);
          // the body's normals are cardFront turned sideways by up to 50 degrees: average their sun term, then turn
          // cardFront sideways (the least way) to the angle that receives that much
          float sunAhead = dot(cardFront, cardSun), sunSide = dot(cardSide, cardSun), cardLit = 0.;
          for (int i = 0; i < 8; i++) { float s = (float(i) - 3.5) * .34; cardLit += max(0., (sunAhead + s * sunSide) * inversesqrt(1. + s * s)) / 8.; }
          float sunAt = atan(sunSide, sunAhead), turn = acos(clamp(cardLit / max(length(vec2(sunAhead, sunSide)), 1e-4), -1., 1.));
          float turnA = mod(sunAt + turn + PI, PI2) - PI, turnB = mod(sunAt - turn + PI, PI2) - PI;
          float cardTurn = abs(turnA) < abs(turnB) ? turnA : turnB;
          vec3 cardNormal = cardFront * cos(cardTurn) + cardSide * sin(cardTurn);
          vec3 objectNormal = transpose(mat3(instanceMatrix)) * cardNormal;`)
        .replace('#include <begin_vertex>', `
          vec3 transformed = vec3(position.x * cardWidth * toEye.y, position.y * ${TALL} - ${BELOW}, -position.x * cardWidth * toEye.x) * cardScale;`)
        .replace('#include <project_vertex>', `
          vec4 mvPosition = viewMatrix * modelMatrix * vec4(cardAt + transformed, 1.0);
          gl_Position = projectionMatrix * mvPosition;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D cardAtlas, headAtlas; uniform vec2 headSlots; varying vec3 vPrint;
          varying vec2 vCard, vHead; flat varying vec2 vHeadCell; varying vec3 vCardTint; varying vec4 vCardLower;
          // The colour at a point. Each texel is dyed for what it shows before the four of them are mixed: skin next to a
          // shirt would otherwise filter to the code of trousers, and the pale baked cloth would shine through as a white
          // rim. A texel on the outline is part nothing, in quarters: the four garment codes
          // stay apart even then. In the smaller mip levels a mixed texel is taken for skin beside a shirt, much the commonest case.
          float cardButi;   // how much of a printed flower covers this point: clothShader draws the same on the bodies
          vec4 cardLook(sampler2D atlas, vec2 at, float size) {
            int level = int(max(0., log2(size)));
            vec2 spot = at * vec2(textureSize(atlas, level)) - .5, part = fract(spot);
            ivec2 here = ivec2(floor(spot));
            vec4 four[4]; float solid = 0.; vec4 sum = vec4(0.);
            for (int i = 0; i < 4; i++) { four[i] = texelFetch(atlas, here + ivec2(i & 1, i >> 1), level); solid = max(solid, four[i].a); }
            for (int i = 0; i < 4; i++) {
              vec4 card = four[i];
              float kind = card.a < .1 ? 1. : level == 0 ? card.a / (ceil(card.a * 4. - .06) * .25) : card.a > .79 ? card.a : solid > .79 ? solid : 1.;
              vec3 skin = ${SKIN_TONE('vCardLower.w')}, wear = mix(vec3(1.), skin, smoothstep(.82, .85, kind));
              if (abs(kind - .9333) < .01) wear = vCardLower.rgb;
              else wear = mix(wear, mix(skin, vCardTint, clamp((kind - .8667) / .1333, 0., 1.)), step(.88, kind));
              float cover = min(1., card.a / kind), share = ((i & 1) == 1 ? part.x : 1. - part.x) * (i > 1 ? part.y : 1. - part.y) * cover;
              vec3 dyed = card.rgb / max(card.a, .02) * wear;
              if (cardButi > 0. && kind > .96) dyed = mix(dyed, mod(vPrint.z, 2.) == 1. ? vec3(.62, .42, .13) : dyed * .25 + .5, cardButi);
              // The sky's sheen on a rounded body takes some of the colour away, most of all on skin.
              dyed = mix(dyed, vec3(dot(dyed, vec3(.2126, .7152, .0722))), abs(kind - .867) < .02 ? ${SKIN_SHEEN} : ${SHEEN});
              sum += vec4(dyed, 1.) * share;
            }
            return sum;   // premultiplied
          }`)
        .replace('#include <map_fragment>', `
          vec2 cardSize = vec2(textureSize(cardAtlas, 0)), headSize = vec2(textureSize(headAtlas, 0)) / headSlots;
          vec2 print = vPrint.xy / .045, printFine = fwidth(print); print.x += .5 * mod(floor(print.y), 2.);
          cardButi = vPrint.z < 2.5 || vPrint.z > 4.5 && vPrint.y > .98 ? 0. : smoothstep(.24, .14, length(fract(print) - .5)) * (1. - smoothstep(.2, .6, printFine.y)) * .85;
          vec4 card = cardLook(cardAtlas, vCard, max(length(dFdx(vCard) * cardSize), length(dFdy(vCard) * cardSize)));
          float headFine = max(length(dFdx(vHead) * headSize), length(dFdy(vHead) * headSize));
          vec2 headIn = smoothstep(vec2(0.), vec2(.08), vHead) * (1. - smoothstep(vec2(.92), vec2(1.), vHead));
          // the last smoothstep: once the larger picture is four times too fine, the cell's own mip levels do as well
          float headed = headIn.x * headIn.y * (1. - smoothstep(3., 4.5, headFine));
          if (headed > 0.) card = mix(card, cardLook(headAtlas, (vHeadCell + vHead) / headSlots, headFine), headed);
          diffuseColor.rgb *= card.rgb / max(card.a, .02);
          diffuseColor.a = card.a;`)
        // Folds and limbs shade part of a sunlit body and catch some sun on a backlit one; a flat card has neither.
        // Values fitted to the avatars seen from four sides of the sun.
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.directDiffuse *= .68;
          #if NUM_DIR_LIGHTS > 0
            reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * RECIPROCAL_PI * .02;
          #endif`);
    };
    mat.customProgramCacheKey = () => 'crowdCard';
    const mesh = new THREE.InstancedMesh(geo, mat, this.capacity);
    mesh.frustumCulled = false; mesh.count = 0;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.name = 'crowd cards';
    mesh.onBeforeRender = (renderer, scene) => {
      // three puts the shadow-casting directional light first; that is the sun by day and the moon by night
      if (this.light?.parent !== scene) this.light = scene.children.find((o) => o.isDirectionalLight && o.castShadow) || null;
      if (!this.light) return;
      const m = this.light.matrixWorld.elements, t = this.light.target.matrixWorld.elements;
      this.sun.value.set(m[12] - t[12], m[13] - t[13], m[14] - t[14]).normalize();
    };
    return mesh;
  }

  // ---------- drawing ----------
  isReady(id) { return !!this.rows[id]?.ready; }
  // Can this person be drawn as themselves? Otherwise their row moves to the front of the bake.
  has(id) {
    if (this.isReady(id)) return true;
    const k = this.queue.findIndex((job) => job.id === id);
    if (k > 0 && !this.queue[0].root) this.queue.unshift(...this.queue.splice(k, 1));
    return false;
  }
  set(n, matrix, id, pose, palette) {
    this.mesh.setMatrixAt(n, matrix);
    this.cells.setXY(n, pose, id);
    const { r, g, b } = this.tintOf(id, palette);
    this.tint.setXYZ(n, r, g, b);
    const lower = this.lowerOf(id, palette);
    this.lower.setXYZW(n, lower.x, lower.y, lower.z, lower.w);
    const head = this.rows[id].heads[pose];
    this.head.setXYZ(n, head.x, head.y, head.z);
  }
  // Rows are baked in the template's first palette; the instance carries the change from it.
  tintOf(id, palette) {
    const key = id + ':' + palette;
    let tint = this.tints.get(key);
    if (!tint) {
      const base = new THREE.Color(this.templates[id].palettes?.[0] || 0xffffff);
      tint = new THREE.Color(palette || 0xffffff);
      tint.setRGB(tint.r / base.r, tint.g / base.g, tint.b / base.b);
      this.tints.set(key, tint);
    }
    return tint;
  }
  lowerOf(id, palette) {
    const key = id + ':' + palette;
    let lower = this.lowers.get(key);
    if (!lower) this.lowers.set(key, lower = lowerOf(this.templates[id], palette));
    return lower;
  }
  static pose(p) {
    if (p.mode === 'sit') return p.act === 'sitG' ? 2 : 1;
    const phase = p.phase ?? p.ph ?? 0;
    if (p.animSpeed > 2.55) return STILL.length + WALK + Math.floor(phase * RUN) % RUN;
    if (p.animSpeed > .095) return STILL.length + Math.floor(phase * WALK) % WALK;
    return p.act === 'crouch' ? 3 : 0;
  }
  commit(n) {
    this.mesh.count = n;
    if (!n) return;
    for (const attribute of [this.mesh.instanceMatrix, this.cells, this.tint, this.lower, this.head]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, n * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  // ---------- baking ----------
  // Called ahead of a scene render. `ms` bounds the CPU time spent; Infinity (under the loading screen) bakes all.
  bake(renderer, ms) {
    for (let id = this.rows.length; id < this.templates.length; id++) { this.rows.push({ ready: false, tall: 1, heads: [] }); this.queue.push({ id, pose: 0 }); }
    if (!this.queue.length) return false;
    const start = performance.now(), target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), autoClear = renderer.autoClear;
    if (!this.target) this.open(renderer);
    renderer.setClearColor(0, 0);
    if (this.templates.length > this.limit) this.reserve(renderer);
    const done = [];
    let finished = false;
    while (this.queue.length) {
      const job = this.queue[0];
      if (!job.root) this.pose(job);
      this.shoot(renderer, job);
      const w = this.cell, pose = job.pose++, last = job.pose === POSES;
      // Mip levels cover the whole atlas: build them once per finished batch, with its last copy.
      const mips = last && (this.queue.length === 1 || performance.now() - start > ms || ms < Infinity);
      this.copy(renderer, this.target, pose * VIEWS * w, job.id * w * 2, VIEWS * w, w * 2, 1, mips);
      if (HEAD_FROM.has(pose)) {
        this.shootHead(renderer, job);
        this.copy(renderer, this.headTarget, HEAD_FROM.get(pose) * VIEWS * w, job.id * w, VIEWS * w, w, .5, mips);
      }
      if (last) { this.queue.shift(); this.close(job); done.push(job.id); }
      if (mips) { for (const id of done.splice(0)) this.rows[id].ready = true; finished = true; }
      if (performance.now() - start > ms) break;
    }
    renderer.autoClear = autoClear; renderer.setClearColor(clear, alpha);
    renderer.setRenderTarget(target, face, mip);
    if (!this.queue.length) { this.scratch.dispose(); this.scratch = null; }
    const spent = performance.now() - start;
    this.stats.ms += spent; this.stats.worst = Math.max(this.stats.worst, spent);
    return finished;
  }

  open(renderer) {
    const w = this.cell, h = w * 2;
    this.studio = new THREE.Scene();
    this.studio.matrixWorldAutoUpdate = false;
    // Even light: the card holds the surface colour and the game's own sun and sky light it.
    const sky = new THREE.HemisphereLight(0xffffff, 0x807c76, Math.PI * 1.26);
    this.studio.add(sky); sky.updateMatrixWorld();
    this.cameras = [[0, 1], [1, 0], [0, -1]].map(([x, z], k) => {
      const camera = new THREE.OrthographicCamera(-.5, .5, 1, 0, .5, 7);
      camera.position.set(x * 4, 0, z * 4); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
      camera.viewport = new THREE.Vector4(k * w * 2, 0, w * 2, h * 2);
      return camera;
    });
    this.rig = new THREE.ArrayCamera(this.cameras);
    this.printer = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { source: { value: null }, halve: { value: false }, part: { value: new THREE.Vector2(1, 1) } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
      vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      // The studio picture is twice as large. The garment that most of the four texels show gives
      // the colour: an average of two garments would carry the code of a third.
      fragmentShader: `uniform sampler2D source; uniform bool halve; uniform vec2 part; varying vec2 at;
        void main() {
          if (!halve) { gl_FragColor = texture2D(source, at); return; }
          ivec2 from = 2 * ivec2(at * part * vec2(textureSize(source, 0)) * .5);
          vec4 four[4]; float cover = 0., most = 0., kind = 0.;
          for (int i = 0; i < 4; i++) { four[i] = texelFetch(source, from + ivec2(i & 1, i >> 1), 0); cover += step(.4, four[i].a) * .25; }
          for (int i = 0; i < 4; i++) { float votes = four[i].a * .01; for (int j = 0; j < 4; j++) votes += step(abs(four[i].a - four[j].a), .02) * step(.4, four[i].a); if (votes > most) { most = votes; kind = four[i].a; } }
          vec3 colour = vec3(0.); float n = 0.;
          for (int i = 0; i < 4; i++) if (abs(four[i].a - kind) < .02) { colour += four[i].rgb; n++; }
          gl_FragColor = vec4(colour / max(n, 1.) * cover, kind * cover);
        }`,
    }));
    this.printer.frustumCulled = false;
    this.flat = new THREE.Camera();
    this.reserve(renderer);
    // A lost context takes the atlas contents with it; everything is drawn again from the rigs.
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      for (const job of this.queue) if (job.root) this.close(job);
      this.queue = []; this.rows = [];
    });
  }

  // The atlases hold the rigs known so far. When the cast arrives they grow, keeping the rows already drawn.
  reserve(renderer) {
    const w = this.cell;
    this.limit = this.templates.length + SPARE;
    this.target = this.grow(renderer, this.target, POSES * VIEWS * w, this.limit * w * 2);
    this.headTarget = this.grow(renderer, this.headTarget, HEADS * VIEWS * w, this.limit * w);
    this.atlas.value = this.target.texture; this.headAtlas.value = this.headTarget.texture;
    this.slots.y = this.headSlots.y = this.limit;
  }
  grow(renderer, old, width, height) {
    const { source, halve } = this.printer.material.uniforms;
    const target = new THREE.WebGLRenderTarget(width, height, {
      colorSpace: THREE.SRGBColorSpace, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4,
    });
    if (old) {
      source.value = old.texture; halve.value = false;
      target.viewport.set(0, 0, old.width, old.height);
      renderer.autoClear = false;
      renderer.setRenderTarget(target);
      renderer.render(this.printer, this.flat);
      old.dispose();
      source.value = this.scratch?.texture || null;
    }
    return target;
  }

  pose(job) {
    const tpl = this.templates[job.id], root = job.root = SkeletonUtils.clone(tpl.root);
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.setScalar(1);
    job.materials = new Map();
    const drop = [];
    root.traverse((mesh) => {
      if (!mesh.isMesh) return;
      mesh.visible = !(tpl.scan && mesh.name !== FAR_SCAN) && !(tpl.adults && mesh.userData.crowdDetail === 1);
      if (!mesh.visible) { drop.push(mesh); return; }
      mesh.frustumCulled = false;
      const source = undyed(mesh.material);
      if (!job.materials.has(source)) job.materials.set(source, cardMaterial(source, tpl));
      mesh.material = job.materials.get(source);
    });
    for (const mesh of drop) if (!mesh.children.length) mesh.removeFromParent();
    root.updateMatrixWorld(true);
    // a porter's load stands above the usual frame
    const top = Math.max(0, ...this.loads(root).map((mesh) => new THREE.Box3().setFromObject(mesh).max.y));
    this.rows[job.id].tall = Math.max(1, (top + .08) / (TALL - BELOW));
    job.mixer = new THREE.AnimationMixer(root); job.head = getBones(root).Head;
    this.scratch ??= new THREE.WebGLRenderTarget(VIEWS * this.cell * 2, this.cell * 4, { colorSpace: THREE.SRGBColorSpace });
    this.printer.material.uniforms.source.value = this.scratch.texture;
  }
  loads(root) { const out = []; root.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && o.visible) out.push(o); }); return out; }

  shoot(renderer, job) {
    const { clips, gaits } = this.templates[job.id], k = job.pose, { mixer, root } = job;
    const running = k >= STILL.length + WALK, moving = k >= STILL.length;
    const name = running ? ['run', 'sprint', 'walk'].find((key) => clips[key]) : moving ? 'walk' : STILL[k];
    const clip = clips[name] || (k === 2 && clips.sitC) || clips.idle;
    // Moving cards step through whole frames, so take the middle of each, in the stride phase the avatar uses.
    const step = running ? (k - STILL.length - WALK + .5) / RUN : (k - STILL.length + .5) / WALK;
    const time = moving ? (step + (gaits?.[name]?.offset || 0)) % 1 * clip.duration : Math.min(.68, clip.duration * .4);
    root.position.y = soleLift(this.templates[job.id], Object.keys(clips).find((key) => clips[key] === clip), root, mixer);
    mixer.stopAllAction(); mixer.clipAction(clip).reset().play().time = time; mixer.update(0);
    root.updateMatrixWorld(true);
    const { tall } = this.rows[job.id], width = (running ? RUN_WIDE : WIDE) * tall / 2;
    for (const camera of this.cameras) {
      camera.left = -width; camera.right = width; camera.bottom = -BELOW * tall; camera.top = (TALL - BELOW) * tall;
      camera.updateProjectionMatrix();
    }
    // The bone is where the skull sits on the neck. Without one the card keeps its small head: no point of it is near this.
    const head = job.head ? job.head.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, -99, 0);
    head.y += .1; job.at = head;
    this.rows[job.id].heads[k] = head.clone().divideScalar(tall);
    this.expose(renderer, root);
  }
  // The same pose again, close to the head.
  shootHead(renderer, job) {
    const w = this.cell, { at, root } = job, half = HEAD * this.rows[job.id].tall / 2;
    this.cameras.forEach((camera, k) => {
      const side = k === 0 ? at.x : k === 1 ? -at.z : -at.x;
      camera.left = side - half; camera.right = side + half; camera.bottom = at.y - half; camera.top = at.y + half;
      camera.updateProjectionMatrix();
      camera.viewport.set(k * w * 2, 0, w * 2, w * 2);
    });
    this.expose(renderer, root);
    this.cameras.forEach((camera, k) => camera.viewport.set(k * w * 2, 0, w * 2, w * 4));
  }
  expose(renderer, root) {
    this.studio.add(root);
    renderer.autoClear = true;
    renderer.setRenderTarget(this.scratch);
    renderer.render(this.studio, this.rig);
    this.studio.remove(root);
    this.stats.renders++;
  }
  copy(renderer, target, x, y, width, height, part, mips) {
    const { halve, part: used } = this.printer.material.uniforms;
    halve.value = true; used.value.set(1, part);
    target.texture.generateMipmaps = mips;
    target.viewport.set(x, y, width, height);
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(this.printer, this.flat);
  }
  close(job) {
    job.mixer.stopAllAction(); job.mixer.uncacheRoot(job.root);
    // Materials stay: releasing the last user of a program would compile it again for the next rig.
    this.inks.push(...job.materials.values());
    const skeletons = new Set(); job.root.traverse((o) => { if (o.skeleton) skeletons.add(o.skeleton); });
    for (const skeleton of skeletons) skeleton.dispose();
    job.root = null;
  }
  bytes() { return [this.target, this.headTarget].reduce((sum, t) => sum + (t ? Math.round(t.width * t.height * 4 * 4 / 3) : 0), 0); }
}
