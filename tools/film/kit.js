// In-page tools for the film: sky, lens, picture cars, motion blur, stills and takes.
(() => {
  const $ = window.__in, G = window.__game, THREE = $('THREE'), F = window.F ||= {};
  F.THREE = THREE;
  const canvas = G.renderer.domElement, W = canvas.width, H = canvas.height;
  F.size = [W, H];
  // full resolution, no frame-time savings
  $('quality').budget = 0; $('renderScale=1'); $('applyRenderScale(true)'); G.post.setScale(1); G.post.lens = 0;
  if (!F.big) { F.big = true; const s = G.sun.shadow; s.mapSize.set(4096, 4096); s.map?.dispose(); s.map = null; $('shadowTexel = 2 * shadowHalf / 4096'); }
  // ---------- accumulator: averages sub-frames in linear light, then the film finish ----------
  {
    F.gl?.getExtension('WEBGL_lose_context')?.loseContext();
    const c = F.acc = document.createElement('canvas'); c.width = W; c.height = H;
    const gl = F.gl = c.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false, alpha: false });
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend'); gl.getExtension('EXT_color_buffer_half_float');
    const prog = (fs) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, '#version 300 es\nout vec2 uv;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);uv=p;gl_Position=vec4(p*2.-1.,0,1);}'], [gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;in vec2 uv;out vec4 o;' + fs]]) {
        const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh)); gl.attachShader(p, sh);
      }
      gl.linkProgram(p); return p;
    };
    F.addP = prog('uniform sampler2D s;uniform float w;void main(){vec3 c=texture(s,uv).rgb;o=vec4(pow(c,vec3(2.2))*w,1.);}');
    F.endP = prog(`uniform sampler2D s;uniform float t,gain,vig,grain,sat,con,lift,fade,flash;uniform vec3 shade,light;uniform vec2 px;
      float h(vec2 p){p=fract(p*vec2(443.897,441.423));p+=dot(p,p.yx+19.19);return fract((p.x+p.y)*p.x);}
      void main(){vec2 d=uv-.5;d.x*=px.y/px.x;float r=dot(d,d);
        vec2 ca=(uv-.5)*r*.0016;                                         // a trace of lens fringing towards the edge
        vec3 c=vec3(texture(s,uv+ca).r,texture(s,uv).g,texture(s,uv-ca).b);
        c*=gain;vec3 glow=vec3(0.);for(int i=0;i<12;i++){float a=float(i)*.5236,k=(i%2==0)?14.:34.;glow+=max(texture(s,uv+vec2(cos(a),sin(a))*k*px*vec2(1.6,.8)).rgb-.62,0.);}
        c+=glow/12.*vec3(.42,.30,.24);                                   // halation: highlights bleed warm into the film
        c=pow(max(c,0.),vec3(1./2.2));
        float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(vec3(l),c,sat);
        c=mix(c,c*c*(3.-2.*c),con);
        c*=mix(shade,light,smoothstep(.12,.72,l));
        c=c*(1.-lift)+lift*vec3(.055,.07,.085)*(1.-l);
        c*=1.-vig*smoothstep(.12,1.75,r);
        c+=(h(uv*917.+t)-.5)*grain*(1.-.55*l);
        c=mix(c,vec3(1.),flash);c*=1.-fade;
        c+=(h(uv*1331.+t*1.7)-.5)/255.;
        o=vec4(c,1.);}`);
    const tex = (int, fmt, type) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, int, W, H, 0, fmt, type, null); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return t; };
    F.src = tex(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); F.sum = tex(gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
    F.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, F.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, F.sum, 0);
    gl.viewport(0, 0, W, H); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    F.grain = 0;
  }
  const gl = F.gl;
  F.clear = () => { gl.bindFramebuffer(gl.FRAMEBUFFER, F.fb); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); };
  F.add = (weight) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, F.fb); gl.useProgram(F.addP); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    gl.bindTexture(gl.TEXTURE_2D, F.src); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.uniform1f(gl.getUniformLocation(F.addP, 'w'), weight); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND);
  };
  F.looks = {
    dawn: { shade: [.86, .97, 1.14], light: [1.06, 1, .94], sat: 1.12, con: .40 },
    gold: { shade: [.86, .96, 1.10], light: [1.07, 1.01, .93], sat: 1.22, con: .44 },
    day: { shade: [.92, .99, 1.07], light: [1.04, 1.005, .95], sat: 1.18, con: .40 },
    night: { shade: [.82, .96, 1.18], light: [1.07, 1, .92], sat: 1.12, con: .30 },
    rain: { shade: [.80, .97, 1.16], light: [1.02, 1, .97], sat: .92, con: .36 },
  };
  F.look = { ...F.looks.day };
  F.finish = () => {
    const p = F.endP, k = { vig: .34, grain: .026, lift: .05, gain: 1.12, fade: 0, flash: 0, ...F.look }, u = (n) => gl.getUniformLocation(p, n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(p); gl.bindTexture(gl.TEXTURE_2D, F.sum);
    for (const n of ['gain', 'vig', 'grain', 'sat', 'con', 'lift', 'fade', 'flash']) gl.uniform1f(u(n), k[n]);
    gl.uniform1f(u('t'), (F.grain = (F.grain + .137) % 7)); gl.uniform3fv(u('shade'), k.shade); gl.uniform3fv(u('light'), k.light); gl.uniform2f(u('px'), 1 / W, 1 / H);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const blob = (q = .95) => new Promise((r) => F.acc.toBlob(r, 'image/jpeg', q));
  const send = async (what, query, body = '') => { await fetch('http://game.local/__film/' + what + '?' + new URLSearchParams(query), { method: 'POST', body }); };

  // ---------- sky ----------
  F.sky = (o) => { window.__sky = { hour: 16, rain: 0, cloud: .2, fog: 0, temp: 27, wind: 2.4, wet: 0, puddle: 0, ...window.__sky, ...o }; };
  F.clearSky = (hour, o) => { window.__sky = null; F.sky({ hour, ...o }); };
  // ---------- lens ----------
  const V = (p) => new THREE.Vector3(...p);
  F.V = V; F.lerp = THREE.MathUtils.lerp; F.clamp = THREE.MathUtils.clamp; F.smooth = (x, a = 0, b = 1) => THREE.MathUtils.smoothstep(x, a, b);
  F.ease = (x) => x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
  F.path = (points) => { const c = new THREE.CatmullRomCurve3(points.map(V), false, 'centripetal'); return (t) => c.getPoint(F.clamp(t, 0, 1)); };
  // hand-held: three slow sines per axis, never repeating within a shot
  F.shake = (t, s, k = 0) => (Math.sin(t * 5.1 + k) * .5 + Math.sin(t * 8.7 + k * 2.3) * .3 + Math.sin(t * 13.9 + k * 4.1) * .2) * s;
  F.mm = (mm) => 2 * Math.atan(10.3 / mm) * 180 / Math.PI;   // vertical angle, super-35 at 2.35:1 crop
  // lens(t) -> { p, look, mm, roll, shake, focus, flare }
  F.lens = null; F.t = 0; F.jitter = [0, 0];
  window.__lens = (camera) => {
    if (!F.lens) return;
    const s = F.lens(F.t); if (!s) return;
    const p = s.p.isVector3 ? s.p : V(s.p), l = s.look.isVector3 ? s.look : V(s.look), k = s.shake || 0;
    camera.position.copy(p); camera.up.set(0, 1, 0); camera.lookAt(l);
    if (k) { camera.rotateX(F.shake(F.t, k * .006, 1)); camera.rotateY(F.shake(F.t, k * .006, 5)); camera.rotateZ(F.shake(F.t, k * .004, 9)); }
    if (s.roll) camera.rotateZ(s.roll);
    camera.near = s.near || .12; camera.fov = F.mm(s.mm || 35);
    camera.updateProjectionMatrix();
    camera.projectionMatrix.elements[8] += F.jitter[0] * 2 / W; camera.projectionMatrix.elements[9] += F.jitter[1] * 2 / H;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    camera.updateMatrixWorld(true);
    F.focusAt = s.focus || 0; F.flareK = s.flare || 0;
  };
  F.focus = (x, z, y) => G.setSceneryFocus({ x, z, y: y ?? G.world.heightAt(x, z) });
  // ---------- picture cars ----------
  F.cars ||= []; const tq = new THREE.Quaternion(), te = new THREE.Euler(0, 0, 0, 'YXZ'), tv = new THREE.Vector3();
  // The close-up models of everything the film puts in front of the lens. The street loads them only as they come near.
  F.cast = () => Promise.all(['ScorpioS11', 'Scorpio', 'Fortuner', 'Thar', 'Roxx', 'Innova', 'Creta', 'M800', 'AmbyTaxi', 'Auto', 'Erick', 'Bus'].map((n) => $('loadHi')(n)));
  F.car = (variant, type, hex, o = {}) => {
    const PV = $('PlayerVehicle'), police = o.police, colour = new THREE.Color(hex);
    let v, unit = null;
    if (police) { unit = G.police.createUnit('film'); v = unit.model; }
    else { v = new PV(G.scene, type, variant, { traffic: !o.hero, contact: true, paint: colour }); if (o.hero) v.setDriven?.(true); else if (type !== 'bike') G.police.seatParty(v, F.party = (F.party || 0) + 1); }
    v.group.visible = true;
    const pic = { v, unit, dims: v.dims, pcol: unit ? unit.pcol : colour, distance: 0, speed: 0, accel: 0, steer: 0, type: v.type, variant, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, film: true,
      set(pose) { Object.assign(pic, pose); return pic; },
      show(t) {
        const ground = pic.floor ? { driveSurfaceAt: pic.floor } : G.world;
        if (o.hero) { v.x = pic.x; v.y = pic.y; v.z = pic.z; v.yaw = pic.yaw; v.slope = pic.pitch || 0; v.speed = pic.speed; v.groundVisuals?.(ground); }
        // every tyre is set on the surface that is drawn below it: a lane's own height is up to 5 cm off it, and the game fits its cars only within 26 m
        else if (v.wheels.length && !pic.air) { v.x = pic.x; v.y = pic.y; v.z = pic.z; v.yaw = pic.yaw; v.slope = pic.pitch || 0; const only = v.trafficOnly; v.trafficOnly = false; v.groundVisuals(ground); v.trafficOnly = only; }
        v.showTraffic(pic, G.traffic.lights ?? G.traffic.night, t);
        if (v.contact) v.contact.visible = !pic.tumble;   // nothing dark under a car in the air
        if (o.hero && o.lamps !== false) v.driven = true;
        if (unit) { const n = Math.floor(t * 12 + (o.phase || 0)) % 12, s = 2.2 + G.traffic.night * 5; unit.lights[0].emissiveIntensity = n < 4 && n !== 1 ? s : .15; unit.lights[1].emissiveIntensity = n > 5 && n < 10 && n !== 7 ? s : .15; if (pic.silent) unit.lights[0].emissiveIntensity = unit.lights[1].emissiveIntensity = .15; }
        if (pic.tumble) { const q = pic.tumble, g = v.group, h = pic.dims.H * .5; g.rotation.set(0, pic.yaw, 0); g.quaternion.multiply(tq.setFromEuler(te.set(q[0], q[1], q[2]))); tv.set(0, h, 0).applyQuaternion(g.quaternion); g.position.set(pic.x - tv.x, pic.y + h - tv.y, pic.z - tv.z); }
        else if (pic.tumbled) { v.group.rotation.set(0, pic.yaw, 0); }
        F.lampsShow(pic);
      },
      remove() { v.group.visible = false; for (const h of [...pic.heads || [], ...pic.beacons || []]) { h.removeFromParent(); h.material.dispose(); } if (!unit) v.dispose?.(); F.cars.splice(F.cars.indexOf(pic), 1); } };
    if (!o.dark && !o.hero) F.lampsOf(pic);
    F.cars.push(pic); return pic;
  };
  F.wipe = () => { for (const c of F.cars.slice()) c.remove(); F.act = null; F.lens = null; };
  // lamp glow: soft halo plus a thin anamorphic streak, brighter when the lamp faces the lens
  F.glowMap ||= (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'), d = g.createImageData(512, 128);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 512; x++) { const u = (x - 256) / 64, v = (y - 64) / 64, r = Math.hypot(u, v), halo = Math.max(0, 1 - r) ** 3 * .55 + Math.exp(-r * r * 90), streak = Math.exp(-v * v * 1500) * Math.max(0, 1 - Math.abs(u) / 4) ** 2.2 * .34, a = Math.min(1, halo + streak) * 255, i = (y * 512 + x) * 4; d.data[i] = d.data[i + 1] = d.data[i + 2] = a; d.data[i + 3] = 255; }
    g.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  F.glow = (parent, x, y, z, hex, size) => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: F.glowMap, color: hex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })); m.position.set(x, y, z); m.scale.set(size * 4, size, 1); m.renderOrder = 50; parent.add(m); m.size = size; m.hex = new THREE.Color(hex); return m; };
  const eye = new THREE.Vector3(), nose = new THREE.Vector3();
  // Halos sit on the lamp glass itself: head lamps where the model has its low-beam bulbs (v.lampAt, src/vehicles/vehicle-lamps.js),
  // beacons in the middle of their own domes.
  F.lampsOf = (pic) => {
    const { v, unit, dims: { W } } = pic, box = new THREE.Box3(), inv = new THREE.Matrix4(); pic.lampK = 1;
    pic.heads = v.lampAt.map((at) => F.glow(v.body, ...at, 0xffe9c8, W > 1.55 ? 1.15 : .8));
    if (unit) {
      v.group.updateMatrixWorld(true); inv.copy(v.body.matrixWorld).invert();
      pic.beacons = unit.lights.map((mat, i) => { box.makeEmpty(); v.body.traverse((o) => { if (o.isMesh && o.material === mat) box.union(o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox)).applyMatrix4(o.matrixWorld).applyMatrix4(inv); }); box.getCenter(eye); return F.glow(v.body, eye.x, eye.y, eye.z, i ? 0x2f66ff : 0xff1f2c, 1.9); });
    }
    for (const h of [...pic.heads, ...pic.beacons || []]) h.at = h.position.clone();
  };
  // A halo is drawn a hand's width nearer on the line from its lamp to the lens: it stays dead centre on the glass
  // from every angle, and neither the lamp's own housing nor the bumper cuts into it.
  const onGlass = (h, near) => { h.parent.worldToLocal(eye.copy(G.camera.position)).sub(h.at); h.position.copy(h.at).addScaledVector(eye, Math.min(.5, near / eye.length())); };
  F.lampGain = 1;
  F.lampsShow = (pic) => {
    if (!pic.heads) return;
    pic.v.group.updateMatrixWorld(true); const dead = pic.condition?.blown || pic.v.condition?.blown;
    nose.set(Math.sin(pic.yaw), 0, Math.cos(pic.yaw));
    for (const h of pic.heads) { eye.copy(G.camera.position).sub(pic.v.group.position); const d = eye.length(), k = Math.max(0, eye.divideScalar(d).dot(nose)) ** 3; h.material.color.copy(h.hex).multiplyScalar(k * 2.6 * F.lampGain * pic.lampK); onGlass(h, .1); h.scale.set(h.size * 4 * (.6 + d * .012), h.size * (.6 + d * .012), 1); h.visible = !dead && k * pic.lampK > .02; }
    pic.beacons?.forEach((b, i) => { const on = pic.unit.lights[i].emissiveIntensity > 1, d = G.camera.position.distanceTo(pic.v.group.position); b.material.color.copy(b.hex).multiplyScalar(on ? 6 * F.lampGain : pic.silent ? 0 : .05); onGlass(b, .2); if (dead) b.visible = false; b.scale.set(b.size * 4 * (.7 + d * .016), b.size * (.7 + d * .016), 1); });
  };
  // the lane is sampled at both axles so that a long car neither snaps in bends nor floats on a crest
  F.on = (lane, s, side = 0, L = 2.7) => {
    const a = lane.sample(s - L / 2, {}), b = lane.sample(s + L / 2, {}), yaw = Math.atan2(b.x - a.x, b.z - a.z);
    return { x: (a.x + b.x) / 2 + Math.cos(yaw) * side, z: (a.z + b.z) / 2 - Math.sin(yaw) * side, y: (a.y + b.y) / 2, yaw, pitch: -Math.atan2(b.y - a.y, L) };
  };
  // The floor of a building or a box underpass lies some centimetres above the ground the game's surface query knows:
  // a car on it is set on the drawn mesh instead. root: the group that holds the floor
  F.floor = (root) => {
    const ray = new THREE.Raycaster(), from = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0); ray.far = .9; let meshes = null;
    return (x, z, y) => { if (!meshes?.length) { meshes = []; root()?.traverse((o) => { if (o.isMesh && !o.material.transparent) meshes.push(o); }); } ray.set(from.set(x, y + .45, z), down); const hit = ray.intersectObjects(meshes, false)[0]; return Math.max(G.world.driveSurfaceAt(x, z, y), hit ? hit.point.y : -1e9); };
  };
  // people the film places itself: [{ x, z, y, yaw, sit }], kept where they stand
  F.extras = (list) => {
    const folk = list.map(({ x, z, y, yaw, sit, act, tpl }) => { const p = { zone: 'film', ar: 'film', x, z, y: y ?? G.world.walkAt(x, z), yaw, look: yaw, mode: sit ? 'sit' : 'stand', act: act || (sit ? 'sitC' : 'idle'), timer: 1e9, spd: 0, v: 1.2, path: [], hp: 3, tpl }; G.crowd.clamp = null; try { G.crowd.initPerson(p); } finally { delete G.crowd.clamp; } p.at = [p.x, p.y, p.z, yaw]; G.crowd.people.push(p); return p; });
    const drop = () => { G.crowd.people = G.crowd.people.filter((p) => !folk.includes(p)); };
    return { folk, drop, hold: () => { for (const p of folk) { [p.x, p.y, p.z, p.yaw] = p.at; p.timer = 1e9; p.spd = 0; if (!G.crowd.people.includes(p)) G.crowd.people.push(p); } } };
  };
  F.lanes = (name, min = 300) => G.traffic.paths.filter((p) => (p.name || '').match(name) && p.len > min);
  // keep ordinary traffic out of the picture cars' way
  F.part = (r = 45, all = false) => { for (const c of F.cars) for (const v of G.traffic.near(c.x, c.z, r, [])) if (Math.abs(v.y - c.y) < 3 && (all || Math.cos(v.yaw - c.yaw) > 0)) G.traffic.hide(v); };
  // coloured light thrown on the wet road by the two nearest beacons, and one lamp for fire; made once so shaders stay put
  if (!F.spill) { F.spill = [0xff1826, 0x1f4bff, 0xff7a24].map((c) => { const l = new THREE.PointLight(c, 0, 46, 1.6); G.scene.add(l); return l; }); }
  F.fire = null;
  F.light = () => {
    const eyeAt = G.camera.position; let best = null, d0 = 1e9;
    for (const c of F.cars) if (c.beacons && c.v.group.visible) { const d = eyeAt.distanceTo(c.v.group.position); if (d < d0) { d0 = d; best = c; } }
    F.spill.forEach((l, i) => { l.intensity = 0; if (i < 2 && best) { l.position.copy(best.v.group.position); l.position.y += best.dims.H + .7; l.position.x += (i ? .6 : -.6) * Math.cos(best.yaw); l.intensity = best.unit.lights[i].emissiveIntensity > 1 ? (F.spillGain || 0) : 0; } });
    if (F.low) { F.low.headlight.spot.intensity *= .16; F.low.beamMat.opacity *= .35; }
    for (const l of $('lampLights')) l.intensity *= (l.userData.fire ? F.blaze : F.dim) ?? 1;   // the film's exposure is brighter than the game's
    if (F.fire) { F.spill[2].position.set(...F.fire.at); F.spill[2].intensity = F.fire.k; F.spill[2].color.set(F.fire.hex ?? 0xff7a24); }
  };
  // sparks: short bright lines that fall and bounce once
  if (!F.sparkMesh) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(400 * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(400 * 6), 3)); F.sparkMesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: true })); F.sparkMesh.frustumCulled = false; F.sparkMesh.visible = false; G.scene.add(F.sparkMesh); }
  F.sparkList = [];
  F.sparks = (x, y, z, vx, vz, n = 40, up = 3) => { for (let i = 0; i < n; i++) { const r = () => Math.random() - .5; F.sparkList.push({ x, y: y + r() * .2, z, vx: vx * (.5 + Math.random()) + r() * 7, vy: Math.random() * up + r() * 2, vz: vz * (.5 + Math.random()) + r() * 7, l: .35 + Math.random() * .55, f: y - .55 }); } };
  F.sparkStep = (dt) => {
    const a = F.sparkMesh.geometry.attributes, p = a.position.array, c = a.color.array; let n = 0;
    F.sparkList = F.sparkList.filter((s) => (s.l -= dt) > 0).slice(-400);
    for (const s of F.sparkList) { s.vy -= 9.8 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; if (s.y < s.f) { s.y = s.f; s.vy *= -.35; } const k = Math.min(1, s.l * 4) * 9, q = .028; p.set([s.x, s.y, s.z, s.x - s.vx * q, s.y - s.vy * q, s.z - s.vz * q], n * 6); c.set([k, k * .62, k * .22, k * .5, k * .2, k * .04], n * 6); n++; }
    a.position.needsUpdate = a.color.needsUpdate = true; F.sparkMesh.geometry.setDrawRange(0, n * 2); F.sparkMesh.visible = n > 0;
  };
  // nobody and nothing walks through the lens, and picture cars own their road
  F.partR = 0;
  F.guard = () => {
    const e = G.camera.position;
    for (const v of G.traffic.near(e.x, e.z, 11, [])) if (Math.abs(v.y - e.y) < 5) G.traffic.hide(v);
    if (F.clearOf !== 0) for (const p of G.crowd.people) if (Math.hypot(p.x - e.x, p.z - e.z) < (F.clearOf || 3)) { p.x += 90; p.z += 90; }
    if (F.partR) F.part(F.partR, true);
  };
  // ---------- running ----------
  F.keys = [];
  F.tick = (dt, draw) => { F.t += dt; F.act?.(F.t, dt); for (const c of F.cars) c.show(F.t); F.guard(); window.__step(dt, F.keys, false, draw); F.sparkStep(dt); F.light(); };
  F.draw = () => {
    const f = F.lens?.(F.t), at = f?.flareAt;
    G.post.cinematic({ shot: { grade: { tint: [1, 1, 1], saturation: 1 } }, dof: F.focusAt, flare: F.flareK, flareAt: at || new THREE.Vector2(.5, .5) }, G.camera);
    G.renderer.shadowMap.needsUpdate = true;
    window.__game.draw();
  };
  F.settle = async (seconds = 3, hz = 30) => {   // stream, compile and let traffic and people find their places
    const t = F.t, n = Math.round(seconds * hz);
    for (let i = 0; i < n; i++) { window.__step(1 / hz, F.keys, false, i % 6 === 0); F.act?.(F.t, 0); for (const c of F.cars) c.show(F.t); F.guard(); if (i % 6 === 0) { F.draw(); await new Promise((r) => setTimeout(r, 12)); } }
    F.t = t;
  };
  F.still = async (name, t = F.t, sub = 6) => {
    const at = F.t; if (t > at) { const n = Math.ceil((t - at) * 60); for (let i = 0; i < n; i++) F.tick((t - at) / n, false); }
    F.clear();
    for (let i = 0; i < sub; i++) { F.jitter = [((i + .5) / sub - .5), ((i * .618) % 1 - .5)]; F.tick(1 / 48 / sub, true); F.draw(); F.add(1 / sub); }
    F.jitter = [0, 0]; F.finish(); await send('still', { name }, await blob(.9)); return name;
  };
  // speed(t) scales the action: below 1 is slow motion, with the shutter to match
  F.take = async (name, seconds, { fps = 30, sub = 6, speed = 1, shutter = .5, look } = {}) => {
    await send('begin', { name, fps });
    const n = Math.round(seconds * fps); F.t = 0;
    for (let f = 0; f < n; f++) {
      const k = typeof speed === 'function' ? speed(f / fps) : speed, dt = k / fps;
      if (look) Object.assign(F.look, look(f / fps));
      F.clear();
      for (let i = 0; i < sub; i++) { F.jitter = [((i + .5) / sub - .5), ((i * .618) % 1 - .5)]; F.tick(dt * shutter / sub, true); F.draw(); F.add(1 / sub); }
      F.jitter = [0, 0];
      F.finish(); await send('frame', { name }, await blob(.96));
      const rest = dt * (1 - shutter), m = Math.max(1, Math.ceil(rest * 60)); for (let i = 0; i < m; i++) F.tick(rest / m, false);
    }
    await send('end', { name }); return name + ' ' + n;
  };
})();
// The kafila: police in front and behind, black SUVs two abreast around the boss's Fortuner.
(() => {
  const F = window.F;
  F.near = (l, x, z) => { let b = [1e9, 0]; for (let s = 0; s < l.len; s += 3) { const p = l.sample(s, {}), d = Math.hypot(p.x - x, p.z - z); if (d < b[0]) b = [d, s]; } return b; };
  F.kafila = (left, right, s0, speed = 17, plan) => {
    const K = 0x07080a, Wh = 0xf1f1ee;
    plan ||= [
      ['P', 0, 0], ['P', 1, -5],
      ['ScorpioS11', 0, -14, K], ['ScorpioS11', 1, -17, K],
      ['Scorpio', 0, -24, K], ['Fortuner', 1, -27, K],
      ['Fortuner', 0, -35, Wh, 'boss'], ['ScorpioS11', 1, -37, K],
      ['ScorpioS11', 0, -46, K], ['Fortuner', 1, -48, K], ['Fortuner', 0, -56, K], ['Scorpio', 1, -58, K],
      ['Scorpio', 0, -66, K], ['ScorpioS11', 1, -69, K], ['ScorpioS11', 0, -77, K], ['Scorpio', 1, -79, K],
      ['Fortuner', 0, -87, K], ['ScorpioS11', 1, -89, K], ['P', 0, -98], ['P', 1, -101]];
    const cars = plan.map(([variant, side, back, hex, role], i) => {
      const lane = side ? right : left, c = variant === 'P' ? F.car('Bolero', 'suv', Wh, { police: true, phase: i * 5 }) : F.car(variant, 'suv', hex);
      c.lane = lane; c.back = back; c.role = role; c.k = i; c.off = F.near(lane, ...(({ x, z }) => [x, z])(left.sample(s0, {})))[1]; return c;
    });
    const kaf = { cars, s: 0, speed, at: (t) => cars.forEach((c) => {
      const drift = Math.sin(t * .4 + c.k * 1.9) * .3, s = c.off + c.back + speed * t + drift, side = Math.sin(t * .35 + c.k * 2.7) * .035;
      const now = F.on(c.lane, s, side, c.dims.L * .6), next = F.on(c.lane, s + 5, side);
      let turn = next.yaw - now.yaw; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      c.set({ ...now, speed, steer: F.clamp(turn * .8, -.3, .3), distance: s, accel: Math.sin(t * .5 + c.k) * .06, braking: false });
    }) };
    kaf.boss = cars.find((c) => c.role === 'boss') || cars[0];
    // the heading of the road under a car, evened out over 24 m, so that a lens tied to it glides
    const even = (lane, s) => { let x = 0, z = 0; for (let k = -12; k <= 12; k += 3) { const y = lane.sample(s + k, {}).yaw; x += Math.cos(y); z += Math.sin(y); } return Math.atan2(z, x); };
    kaf.yaw = (c) => even(c.lane, F.near(c.lane, c.x, c.z)[1]);
    // a point carried along with the convoy: metres ahead of s0, metres to the right, metres up
    kaf.pt = (t, ahead, side, up) => { const m = cars[0].off + speed * t + ahead, p = left.sample(m, {}), yaw = even(left, m); return new F.THREE.Vector3(p.x + Math.cos(yaw) * side, p.y + up, p.z - Math.sin(yaw) * side); };
    F.act = (t) => { kaf.at(t); };
    kaf.at(0); return kaf;
  };
})();
