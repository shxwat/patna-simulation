import * as THREE from 'three';

// Vehicle smoke, flames and explosions. One instanced billboard batch in a bounded pool, drawn back to front with
// premultiplied alpha, so a single puff can start as additive fire and end as opaque soot. The billow texture is
// computed once at start-up; nothing is downloaded.
const PALE = 0, SOOT = 1, FLAME = 2, BALL = 3, SPARK = 4, DUST = 5, FLASH = 6;
const TAU = Math.PI * 2, clamp = THREE.MathUtils.clamp;

// Tileable gradient noise: r = rounded billows (cauliflower), g = fine turbulence, ba = slope of the billows.
function billows(size = 256) {
  const hash = (x, y, s) => { const n = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return (n - Math.floor(n)) * TAU; };
  const noise = (x, y, cells, seed) => {
    const X = Math.floor(x), Y = Math.floor(y), u = x - X, v = y - Y, s = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    const g = (i, j) => { const a = hash((X + i) % cells, (Y + j) % cells, seed); return Math.cos(a) * (u - i) + Math.sin(a) * (v - j); };
    const a = g(0, 0) + (g(1, 0) - g(0, 0)) * s(u), b = g(0, 1) + (g(1, 1) - g(0, 1)) * s(u);
    return (a + (b - a) * s(v)) * 1.5;
  };
  const round = new Float32Array(size * size), fine = new Float32Array(size * size);
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    let a = 0, b = 0, w = 1, sum = 0;
    for (let o = 0, c = 4; o < 4; o++, c *= 2, w *= .52) {
      const n = noise(x / size * c, y / size * c, c, o + 1);
      a += w * (1 - Math.abs(n) * 2.1); b += w * n; sum += w;
    }
    round[i] = clamp(a / sum, 0, 1); fine[i] = clamp(.5 + b / sum * 1.1, 0, 1);
  }
  const data = new Uint8Array(size * size * 4), at = (x, y) => round[((y + size) % size) * size + (x + size) % size];
  for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
    data[i * 4] = round[i] * 255; data[i * 4 + 1] = fine[i] * 255;
    data[i * 4 + 2] = clamp(128 + (at(x - 2, y) - at(x + 2, y)) * 300, 0, 255);
    data[i * 4 + 3] = clamp(128 + (at(x, y - 2) - at(x, y + 2)) * 300, 0, 255);
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const VERTEX = /* glsl */`
  attribute vec4 place;   // centre, height of the ground below
  attribute vec4 shape;   // width, height, age 0..1, kind
  attribute vec4 look;    // seed, turn, heat, opacity
  attribute vec3 motion;  // world velocity, for sparks
  varying vec2 vLocal; varying vec4 vShape, vLook; varying float vNear, vGround, vHigh;
  void main() {
    vHigh = place.y - place.w;
    vShape = shape; vLook = look; vLocal = position.xy * 2.;
    vec4 view = viewMatrix * vec4(place.xyz, 1.);
    vec2 corner = position.xy * shape.xy;
    if (shape.w > 3.5 && shape.w < 4.5) {
      vec2 dir = (viewMatrix * vec4(motion, 0.)).xy;
      float run = length(dir); dir = run > .01 ? dir / run : vec2(0., 1.);
      corner = dir * position.y * (shape.y * run + shape.x) + vec2(-dir.y, dir.x) * position.x * shape.x;
    }
    view.xy += corner;
    float high = place.y + dot(vec3(viewMatrix[1][0], viewMatrix[1][1], viewMatrix[1][2]), vec3(corner, 0.)) - place.w;
    vGround = high / max(.12, min(1.1, shape.x * .3));
    vNear = smoothstep(.5, 2.6, -view.z);
    gl_Position = projectionMatrix * view;
  }`;
const FRAGMENT = /* glsl */`
  uniform sampler2D billow; uniform vec3 sunDir, sunColor, skyColor, bounce; uniform float clock;
  varying vec2 vLocal; varying vec4 vShape, vLook; varying float vNear, vGround, vHigh;
  // soot glows deep red first, then orange, then nearly white
  vec3 glow(float t) {
    t = clamp(t, 0., 1.3);
    return vec3(smoothstep(0., .34, t), .37 * pow(smoothstep(.04, 1.1, t), 1.5), .065 * pow(smoothstep(.55, 1.4, t), 2.)) * (.3 + 2.25 * t * t);
  }
  void main() {
    vec2 p = vLocal; float age = vShape.z, kind = vShape.w, seed = vLook.x, heat = vLook.z, r = length(p);
    vec3 color = vec3(0.); float cover = 0., opaque = 1.;
    if (kind > 5.5) {                       // the first instant: light scattered in the air around it
      float f = max(0., 1. - r); color = vec3(1., .62, .3) * heat * f * f * f; cover = 1.; opaque = 0.;
    } else if (kind > 3.5 && kind < 4.5) {  // burning fragment, drawn along its path
      float f = max(0., 1. - abs(p.x)) * smoothstep(1., .2, abs(p.y)); color = glow(heat) * f; cover = 1.; opaque = 0.;
    } else if (kind > 1.5 && kind < 2.5) {  // a licking flame
      vec2 q = vec2(p.x * .2 + seed, p.y * .26 - clock * .62 + seed * 3.7);
      float n = texture2D(billow, q).g, m = texture2D(billow, q * 2.3 + .31).g, h = p.y * .5 + .5;
      float x = p.x + (n - .5) * (.35 + 1.5 * h);
      float body = 1. - abs(x) / (.62 * (1. - h * .72) * smoothstep(-.02, .2, h) + .02);
      float f = body - h * .75 + (m - .5) * 1.5 * (.35 + h);
      float a = smoothstep(0., .5, f) * smoothstep(1., .82, h) * smoothstep(1., .55, age) * smoothstep(0., .1, age);
      color = glow(.16 + f * .62 * heat); cover = a * vLook.w; opaque = .22;
    } else {                                // rolling smoke, dust, and the fireball that turns into it
      float s = sin(vLook.y), c = cos(vLook.y); mat2 turn = mat2(c, s, -s, c); vec2 q = turn * p;
      float grown = kind > 2.5 && kind < 3.5 ? .34 : .27;
      vec4 a = texture2D(billow, q * grown + seed + vec2(0., age * .06));
      vec4 b = texture2D(billow, q * grown * 2.15 + seed * 1.7 - vec2(age * .09, age * .05));
      float puff = a.r * .68 + b.r * .32;
      float edge = 1. - r + (puff - .62) * mix(1.15, .8, smoothstep(.15, .5, age)) - .07;
      float wear = smoothstep(.55, 1., age) * .7;                                  // thins from the hollows
      float d = smoothstep(wear * .8, wear * .8 + mix(.3, .5, age), edge + (puff - .5) * wear);
      if (d < .004) discard;
      vec3 n = normalize(vec3(p * .95 + (((a.ba - .5) + (b.ba - .5) * .6) * turn) * 1.35, sqrt(max(.12, 1. - r * r))));
      float shade = clamp(dot(n, sunDir) * .62 + .38, 0., 1.), hollow = .35 + .75 * smoothstep(.35, .85, puff);
      vec3 albedo = kind < .5 ? vec3(.5) : kind > 4.5 ? vec3(.36, .29, .21) : vec3(.036, .034, .033);
      color = albedo * hollow * (sunColor * shade + skyColor * (.65 + .35 * n.y)) + albedo * bounce * max(0., .45 - n.y * .7) * exp(-vHigh * .55);
      // soot takes little of the light's own colour
      if (kind > .5 && kind < 4.) color = mix(color, vec3(dot(color, vec3(.3, .59, .11))) * vec3(1.06, 1., .95), .6);
      // heat sits in the cracks between the billows; the skin cools to soot first
      float t = heat + (.66 - puff) * 1.25 * smoothstep(-.1, .5, heat) - r * .32 + (a.g - .5) * .5;
      if (heat > .001) color += glow(t);
      cover = d * vLook.w; opaque = kind > 2.5 && kind < 3.5 ? .55 + .45 * smoothstep(.9, .1, t) : 1.;
      cover *= kind > 4.5 ? smoothstep(-.2, 1., vGround) : 1.;
    }
    cover *= vNear * (kind > 5.5 ? 1. : smoothstep(0., .8, vGround + .15));
    gl_FragColor = vec4(color, 1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4(gl_FragColor.rgb * cover, cover * opaque);
  }`;

export function engineFire(scene, { low = false, floorAt = null, lights = null } = {}) {
  const capacity = low ? 230 : 460;
  const geo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
  geo.setIndex(quad.index);
  geo.setAttribute('position', quad.attributes.position);
  const field = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * n), n).setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
  const place = field('place', 4), shape = field('shape', 4), look = field('look', 4), motion = field('motion', 3);
  const uniforms = {
    billow: { value: billows(low ? 128 : 256) }, clock: { value: 0 }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
    sunColor: { value: new THREE.Color(1, 1, 1) }, skyColor: { value: new THREE.Color(.5, .5, .5) }, bounce: { value: new THREE.Color(0, 0, 0) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, forceSinglePass: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'Engine smoke and flame';
  mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 6; mesh.userData.noReflect = mesh.userData.warmOnLoad = true;
  geo.instanceCount = 1;   // one empty quad, so that the program is ready before the first fire
  let eye = null;
  mesh.onBeforeRender = (_r, _s, camera) => {
    eye = camera;
    if (!lights) return;
    uniforms.sunDir.value.copy(lights.sun.position).sub(lights.sun.target.position).normalize().transformDirection(camera.matrixWorldInverse);
  };
  scene.add(mesh);

  // Torn panels and trim: thin bent sheets that tumble, skid and stay on the road for a while.
  const bits = Array.from({ length: low ? 18 : 46 }, () => ({ life: 0 }));
  const sheet = new THREE.PlaneGeometry(1, 1, 3, 3);
  for (let i = 0, p = sheet.attributes.position; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    p.setXYZ(i, x + Math.sin(i * 5.1) * .11, y + Math.cos(i * 3.7) * .11, .16 * Math.sin(x * 4.2 + 1) + .13 * Math.cos(y * 5.3) + .07 * Math.sin(i * 9.7));
  }
  sheet.computeVertexNormals();
  const scrap = new THREE.InstancedMesh(sheet, new THREE.MeshStandardMaterial({ name: 'Torn panel', side: THREE.DoubleSide, roughness: .74, metalness: .3 }), bits.length);
  scrap.name = 'Blast debris'; scrap.count = 1; scrap.setMatrixAt(0, new THREE.Matrix4().makeScale(0, 0, 0)); scrap.userData.warmOnLoad = true; scrap.visible = false; scrap.frustumCulled = false; scrap.castShadow = true;
  scrap.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scrap.setColorAt(0, new THREE.Color(1, 1, 1));
  scene.add(scrap);

  // The burnt patch it leaves on the road.
  const marks = [], CELLS = low ? 8 : 12, ROW = CELLS + 1, markGeo = new THREE.PlaneGeometry(1, 1, CELLS, CELLS).rotateX(-Math.PI / 2);
  const markMat = new THREE.ShaderMaterial({
    uniforms: { billow: uniforms.billow, gain: { value: .93 } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D billow; uniform float gain; varying vec2 u;
      void main(){ float r = length(u), a = atan(u.y, u.x), n = texture2D(billow, u * .4 + .2).g, s = texture2D(billow, vec2(a * .3183099 + r * .12, r * .16)).g, f = texture2D(billow, u * 1.7).g;
        float d = smoothstep(1., .3, r + (n - .5) * .8 + (f - .5) * .3 + (s - .5) * .42 * r) * (.75 + .5 * f) * (1. - smoothstep(.72, 1., r)); gl_FragColor = vec4(vec3(.006, .005, .004), d * gain); }`,
  });
  for (let i = 0; i < 4; i++) {
    const m = marks[i] = new THREE.Mesh(i ? markGeo.clone() : markGeo, markMat);
    m.renderOrder = 1; m.name = 'Scorched road'; m.visible = false; m.userData.noReflect = m.userData.warmOnLoad = true; scene.add(m);
  }
  let markNext = 0;
  function mark(x, y, z, size) {
    const m = marks[markNext]; m.visible = true;
    markNext = (markNext + 1) % 4;
    // It lies on whatever is there: road, kerb and footpath each at their own height.
    const turn = markNext * 2.1, c = Math.cos(turn) * size, n = Math.sin(turn) * size, a = m.geometry.attributes.position, base = floorAt?.(x, z, y) ?? y, high = [];
    for (let i = 0; i < a.count; i++) {
      const h = floorAt?.(x + a.getX(i) * c + a.getZ(i) * n, z - a.getX(i) * n + a.getZ(i) * c, y) ?? base;
      high.push(Math.abs(h - base) < 1.5 ? h : base);
    }
    for (let i = 0; i < a.count; i++) {   // beside a kerb the lower corner comes up too, or the edge of the stone would cut through
      let top = high[i];
      for (const k of [i % ROW ? i - 1 : i, i % ROW < CELLS ? i + 1 : i, i - ROW, i + ROW]) if (high[k] - high[i] > .07 && high[k] - high[i] < .35) top = Math.max(top, high[k]);
      a.setY(i, top - base + .03);
    }
    a.needsUpdate = true; m.geometry.computeBoundingSphere();
    m.position.set(x, base, z); m.rotation.y = turn; m.scale.set(size, 1, size);
  }

  const pool = Array.from({ length: capacity }, () => ({ life: 0 })), order = [];
  // the light the fire throws: read by the game, which lends it a real lamp
  const flare = { x: 0, y: 0, z: 0, power: 0, kick: 0, base: 0 };
  let next = 0, seq = 0, clock = 0;
  const rnd = () => { const n = Math.sin(++seq * 91.345) * 47453.545; return n - Math.floor(n); };
  function put(car, kind, x, y, z, life, size) {
    const p = pool[next++ % capacity];
    mesh.visible = true;
    p.kind = kind; p.x = x; p.y = y; p.z = z; p.life = p.max = life; p.size = size; p.stretch = 1; p.grow = 0; p.swell = 0;
    p.dx = p.dy = p.dz = 0; p.drag = 1; p.rise = 0; p.fall = 0; p.heat = 0; p.cool = 1; p.alpha = 1; p.delay = 0;
    p.seed = rnd(); p.turn = rnd() * TAU; p.roll = (rnd() - .5) * .7; p.floor = car.y; p.owner = car; p.condition = car.condition;
    return p;
  }
  // a point in the vehicle: along (-.5 .. .5 of its length), across, up (0 .. 1 of its height)
  function spot(car, along, across, up) {
    const s = Math.sin(car.yaw), c = Math.cos(car.yaw), a = along * car.dims.L, b = across * car.dims.W;
    return [car.x + s * a + c * b, car.y + up * car.dims.H, car.z + c * a - s * b];
  }
  const drift = (car, k) => [(car.wreck?.vx ?? car.vx ?? Math.sin(car.yaw) * (car.speed || 0)) * k, (car.wreck?.vz ?? car.vz ?? Math.cos(car.yaw) * (car.speed || 0)) * k];

  function smoke(car, state) {
    const wreck = state === 'wreck', nose = car.type === 'bike' ? 0 : .33;
    const [x, y, z] = wreck ? spot(car, (rnd() - .5) * .75, (rnd() - .5) * .4, .75) : spot(car, nose + (rnd() - .5) * .08, (rnd() - .5) * .42, .56), v = drift(car, .12);
    const dark = state !== 'smoke', big = wreck ? 1.7 : state === 'fire' ? 1.15 : .8;
    const p = put(car, dark ? SOOT : PALE, x, y, z, (dark ? 3.2 : 2) * (wreck ? 1.75 : 1) * (.8 + rnd() * .45), big * (.55 + rnd() * .3));
    p.grow = big * (.72 + rnd() * .4); p.swell = dark ? big * .7 : 0; p.dx = v[0] + (rnd() - .5) * .8 + .35; p.dz = v[1] + (rnd() - .5) * .8; p.dy = 1.1 + rnd() * .8; p.rise = wreck ? 1.5 : .5; p.drag = .5;
    p.alpha = state === 'smoke' ? .3 : state === 'heavy' ? .55 : .82; p.lit = state === 'fire' || wreck ? 1 : 0;
  }
  function lick(car, wreck) {
    const nose = car.type === 'bike' ? 0 : .33, a = wreck ? (rnd() - .5) * .8 : nose + (rnd() - .5) * .14, b = (rnd() - .5) * (wreck ? .72 : .6);
    const size = (wreck ? 1.45 : .7) * (.6 + rnd() * .8), [x, y, z] = spot(car, a, b, wreck ? .3 + rnd() * .42 : .5), v = drift(car, .3);
    const p = put(car, FLAME, x, y + size * .75, z, .42 + rnd() * .42, size);
    p.stretch = 2 + rnd() * .7; p.dx = v[0]; p.dz = v[1]; p.dy = .8 + rnd() * .9; p.heat = .8 + rnd() * .5; p.alpha = .95; p.lift = size;
  }
  function throwBits(car, strength) {
    const tint = car.debrisTint ?? 0x1a1816;
    for (let i = 0, n = bits.length * (low ? .7 : .62) | 0; i < n; i++) {
      const b = bits[(throwBits.at = ((throwBits.at ?? -1) + 1)) % bits.length], [x, y, z] = spot(car, (rnd() - .5) * .8, (rnd() - .5) * .8, .35 + rnd() * .6);
      const a = rnd() * TAU, out = (2.5 + rnd() * rnd() * 15) * strength, big = i < 4 ? .46 + rnd() * .36 : .07 + rnd() * rnd() * .36;
      Object.assign(b, { x, y, z, vx: Math.cos(a) * out, vz: Math.sin(a) * out, vy: (4 + rnd() * 9.5) * strength * (i < 4 ? 1.05 : 1), a: rnd() * TAU, b: rnd() * TAU, spin: rnd() * TAU, wa: (rnd() - .5) * 26 * (i < 4 ? .45 : 1), wb: (rnd() - .5) * 19 * (i < 4 ? .45 : 1),
        w: big * (.7 + rnd() * .7), h: big * (.5 + rnd() * .6), floor: car.y, life: 26 + rnd() * 14, burning: i < (low ? 2 : 6) ? 1 + rnd() * .8 : 0, trail: 0, rest: false, shown: false,
        tint: i % 4 === 0 ? 0x4a4744 : i % 3 === 0 ? tint : [0x0c0b0a, 0x1b1714, 0x2a211b][i % 3], owner: car });
    }
    scrap.visible = true;
  }

  const white = new THREE.Color(), pose = new THREE.Object3D(), color = new THREE.Color();
  return {
    flare,
    source(car, state, dt) {
      const fire = state === 'fire', wreck = state === 'wreck', hot = fire || wreck;
      car.plumeTime = (car.plumeTime || 0) + dt;
      const rate = (hot ? .045 : state === 'heavy' ? .1 : .15) * (low ? 1.7 : 1);
      if (car.plumeTime < rate) return;
      car.plumeTime %= rate;
      const fade = wreck ? car.condition?.embers ?? 1 : 1;   // a wreck burns down
      const tick = car.plumeTick = (car.plumeTick || 0) + 1;
      if (!hot || tick % 2 === 0) smoke(car, state);
      if (hot) {
        if (rnd() < fade * 1.1) lick(car, wreck);
        if (rnd() < fade) lick(car, wreck);
        if (wreck && rnd() < fade * .8) lick(car, wreck);
        if (rnd() < .22 * fade) { const [x, y, z] = spot(car, (rnd() - .5) * .6, (rnd() - .5) * .5, .8), p = put(car, SPARK, x, y, z, .7 + rnd() * .8, .022); p.dy = 2.4 + rnd() * 2.6; p.dx = (rnd() - .5) * 1.8; p.dz = (rnd() - .5) * 1.8; p.heat = .8; p.stretch = .035; p.drag = .6; }
        const d = (car.x - flare.x) ** 2 + (car.z - flare.z) ** 2;
        if (flare.kick < .05 || d < 40) { flare.x = car.x; flare.y = car.y + car.dims.H + 1.5; flare.z = car.z; flare.base = Math.max(flare.base, (wreck ? 1 : .6) * fade); }
      }
    },
    // The tank going. A white flash, a fireball that bursts out and is dragged to a stop, rolls upward as it cools
    // from the outside, and hangs as soot; torn panels, sparks, and dust driven along the road.
    burst(car, strength) {
      const k = strength, n = low ? .55 : 1, [cx, cy, cz] = spot(car, -.12, 0, .5);
      const glare = put(car, FLASH, cx, cy + .8, cz, .13, 26 * k); glare.heat = 1.5; glare.flash = true;
      for (let i = 0; i < 40 * n; i++) {
        const a = rnd() * TAU, up = rnd() ** .75, side = Math.sqrt(1 - up * up * .82), v = (6 + rnd() * 13) * k, core = i < 12 * n;
        const p = put(car, BALL, cx + (rnd() - .5) * 1.2, cy + rnd() * .5, cz + (rnd() - .5) * 1.2, (core ? 3.4 : 2) + rnd() * 1.9, .5);
        p.dx = Math.cos(a) * side * v * (core ? .45 : 1); p.dz = Math.sin(a) * side * v * (core ? .45 : 1); p.dy = up * v * (core ? 1.05 : .72); p.drag = 4.4; p.rise = 2.3 + rnd() * 2.4;
        p.swell = (core ? 3.7 : 2.4 + rnd() * 1.5) * k; p.grow = .75; p.heat = 1.42 + rnd() * .3; p.cool = 1.15 + rnd() * .75; p.alpha = .96;
      }
      for (let i = 0; i < 9 * n; i++) {   // tongues that outrun the ball
        const a = rnd() * TAU, v = (16 + rnd() * 11) * k, p = put(car, BALL, cx, cy + .3, cz, .75 + rnd() * .5, .3);
        p.dx = Math.cos(a) * v; p.dz = Math.sin(a) * v; p.dy = 3 + rnd() * 9; p.drag = 3.4; p.fall = 5; p.swell = 1.5 * k; p.grow = .6; p.heat = 1.5; p.cool = 2; p.alpha = .9;
      }
      for (let i = 0; i < 26 * n; i++) {  // the column that follows it up
        const p = put(car, SOOT, cx + (rnd() - .5) * 2.4, cy + .4 + rnd(), cz + (rnd() - .5) * 2.4, 5.5 + rnd() * 3.5, .7);
        p.delay = .12 + i * .045 / n; p.dy = 3.5 + rnd() * 3; p.dx = (rnd() - .5) * 2.4 + .3; p.dz = (rnd() - .5) * 2.4; p.drag = .75; p.rise = 1.5; p.swell = 2.9 * k; p.grow = 1.05; p.alpha = .97; p.lit = 1; p.heat = i < 10 ? .5 : 0; p.cool = 1.1;
      }
      for (let i = 0; i < 26 * n; i++) {  // dust along the ground
        const a = i / (26 * n) * TAU + rnd() * .3, v = (15 + rnd() * 8) * k, p = put(car, DUST, cx + Math.cos(a) * 1.4, car.y + .35, cz + Math.sin(a) * 1.4, 1.5 + rnd() * 1.4, .7);
        p.dx = Math.cos(a) * v; p.dz = Math.sin(a) * v; p.dy = .5; p.drag = 3.1; p.swell = 1.5; p.grow = .9; p.alpha = .4;
      }
      for (let i = 0; i < 90 * n; i++) {
        const a = rnd() * TAU, v = (5 + rnd() * 21) * k, p = put(car, SPARK, cx, cy + .4, cz, .6 + rnd() * rnd() * 2.2, .03 + rnd() * .025);
        p.dx = Math.cos(a) * v; p.dz = Math.sin(a) * v; p.dy = 2 + rnd() * 15 * k; p.drag = .55; p.fall = 9.8; p.heat = 1.25; p.stretch = .026; p.hop = true;
      }
      throwBits(car, k);
      if (!car.airborne) mark(cx, car.y, cz, 9 * k);
      Object.assign(flare, { x: cx, y: cy + 3.6, z: cz, kick: k * 1.25 });
    },
    update(dt) {
      clock += dt; uniforms.clock.value = clock % 512;
      flare.kick *= Math.exp(-dt * (flare.kick > .45 ? 5 : 1.9)); flare.base *= Math.exp(-dt * 4);
      flare.power = flare.kick * 6 + flare.base * (.8 + .22 * Math.sin(clock * 23) + .16 * Math.sin(clock * 37.7));
      if (flare.power < .01) flare.power = 0;
      if (scrap.visible) {
        let count = 0;
        for (const b of bits) {
          if (b.life <= 0 || (b.life -= dt) <= 0) continue;
          if (!b.rest) {
            b.vy -= 9.81 * dt; const slow = Math.exp(-dt * .35); b.vx *= slow; b.vz *= slow;
            b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.a += b.wa * dt; b.b += b.wb * dt;
            const floor = b.vy < 0 && b.y < b.floor + 1.5 ? (floorAt?.(b.x, b.z, b.floor + .5) ?? b.floor) : b.floor - 50, lie = floor + .03 + Math.min(b.w, b.h) * .12;
            if (b.y < lie) {
              b.y = lie; b.vy = -b.vy * .3; b.vx *= .58; b.vz *= .58; b.wa *= .5; b.wb *= .5;
              if (Math.abs(b.vy) < .7 && Math.hypot(b.vx, b.vz) < .7) { b.rest = true; b.flatA = Math.round((b.a - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2 + .07; b.flatB = Math.round(b.b / Math.PI) * Math.PI; b.settle = .5; }
            }
            if (b.burning > 0) {
              const gap = low ? .045 : .02; b.burning -= dt; b.trail += dt;
              for (; b.trail > gap; b.trail -= gap) {
                const back = b.trail, p = put(b.owner, BALL, b.x - b.vx * back, b.y - b.vy * back, b.z - b.vz * back, .55 + rnd() * .35, .24 + b.w * .45);
                p.heat = 1; p.cool = 3.4; p.grow = 1.05; p.alpha = .62; p.drag = 2; p.rise = 1; p.floor = b.floor; p.dx = b.vx * .12; p.dy = b.vy * .12; p.dz = b.vz * .12;
              }
            }
          }
          if (b.rest && b.settle > 0) { const e = 1 - Math.exp(-dt * 14); b.settle -= dt; b.a += (b.flatA - b.a) * e; b.b += (b.flatB - b.b) * e; }
          const s = Math.min(1, b.life * .7);
          pose.position.set(b.x, b.y, b.z); pose.rotation.set(b.a, b.b, b.spin); pose.scale.set(b.w * s, b.h * s, Math.min(b.w, b.h) * s); pose.updateMatrix();
          scrap.setMatrixAt(count, pose.matrix); scrap.setColorAt(count++, color.setHex(b.tint));
        }
        scrap.count = count; scrap.visible = count > 0; scrap.instanceMatrix.needsUpdate = scrap.instanceColor.needsUpdate = true;
      }
      if (!mesh.visible) return;
      if (lights) {
        const { sun, hemi } = lights;
        uniforms.sunColor.value.copy(sun.color).multiplyScalar(sun.intensity * .62);
        uniforms.skyColor.value.copy(hemi.color).multiplyScalar(hemi.intensity * .5).add(white.copy(hemi.groundColor).multiplyScalar(hemi.intensity * .18));
      }
      uniforms.bounce.value.setRGB(1, .36, .09).multiplyScalar(Math.min(9, flare.power * 5.5));
      order.length = 0;
      for (const p of pool) {
        if (p.life <= 0) continue;
        if (p.delay > 0) { p.delay -= dt; continue; }
        p.life -= dt;
        if (p.life <= 0 || p.owner.condition !== p.condition) { p.life = 0; p.owner = p.condition = null; continue; }
        const slow = Math.exp(-dt * p.drag), age = 1 - p.life / p.max;
        p.dx *= slow; p.dz *= slow; p.dy = p.dy * slow + (p.rise * p.drag * .8 - p.fall) * dt;
        p.x += p.dx * dt; p.y += p.dy * dt; p.z += p.dz * dt; p.turn += p.roll * dt * (1.4 - age);
        if (p.hop && p.y < p.floor + .04 && p.dy < 0) { p.dy *= -.36; p.dx *= .6; p.dz *= .6; p.y = p.floor + .04; }
        p.near = eye ? -((p.x - eye.matrixWorld.elements[12]) * eye.matrixWorld.elements[8] + (p.y - eye.matrixWorld.elements[13]) * eye.matrixWorld.elements[9] + (p.z - eye.matrixWorld.elements[14]) * eye.matrixWorld.elements[10]) : 0;
        order.push(p);
      }
      if (eye) order.sort((a, b) => b.near - a.near);
      let n = 0;
      for (const p of order) {
        const run = p.max - p.life, age = run / p.max;
        const size = p.kind === FLASH ? p.size : p.size + p.swell * (1 - Math.exp(-run * 8)) + p.grow * run;
        const heat = p.kind === FLASH ? p.heat * (1 - age) ** 2 : p.kind === SPARK ? p.heat * (1 - age * .75) : p.kind === FLAME ? p.heat : Math.max(0, p.heat - p.cool * run);
        const fadeIn = p.kind === SOOT || p.kind === PALE || p.kind === DUST ? Math.min(1, run * 5) : 1;
        place.setXYZW(n, p.x, p.y, p.z, p.kind === FLAME ? p.floor - 9 : p.floor);
        shape.setXYZW(n, size, p.kind === SPARK || p.kind === FLAME ? size * (p.kind === SPARK ? p.stretch / size : p.stretch) : size, age, p.kind);
        look.setXYZW(n, p.seed, p.turn, heat, p.alpha * fadeIn);
        motion.setXYZ(n++, p.dx, p.dy, p.dz);
      }
      mesh.visible = n > 0 || pool.some((p) => p.life > 0);
      geo.instanceCount = n;
      if (n) for (const a of [place, shape, look, motion]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    },
  };
}
