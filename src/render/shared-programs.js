import { dissect, distance, join } from './shader-merge.js';
// Several shader programs in one. On a Mac the browser draws through ANGLE's Metal layer, which remembers the last 96
// pipelines (a program with the layout of its vertices and its blending). A street here took 160 to 240 in one picture: every
// one was thrown away and built anew in every picture, and that took the browser's drawing process longer than all the rest.
// Until play begins, programs are therefore only noted down when three.js asks for them; gather() puts those that read the same
// vertices together and has the card translate the few that come out of it. Three.js goes on seeing separate programs.
const LIMIT = { variants: 100, samplers: 16, varyings: 28, words: 9000 };   // of one group

export function sharedPrograms(renderer) {
  const gl = renderer.getContext(), P = Object.getPrototypeOf(gl), parallel = gl.getExtension('KHR_parallel_shader_compile');
  if (!parallel) return null;
  const DONE = parallel.COMPLETION_STATUS_KHR, native = (name) => P[name].bind(gl), use = native('useProgram'), ask = native('getProgramParameter');
  const waiting = new Map(), members = new WeakMap(), parts = new WeakMap(), texts = new WeakMap(), spare = new Map();   // spare: a unit nobody else uses for every kind of sampler
  const stats = { groups: 0, programs: 0, alone: 0, failed: [], odd: [] };
  let collecting = true, bound = null;
  const SAMPLERS = { [gl.SAMPLER_2D]: [gl.TEXTURE_2D], [gl.SAMPLER_CUBE]: [gl.TEXTURE_CUBE_MAP], [gl.SAMPLER_2D_SHADOW]: [gl.TEXTURE_2D, true], [gl.SAMPLER_2D_ARRAY]: [gl.TEXTURE_2D_ARRAY], [gl.SAMPLER_3D]: [gl.TEXTURE_3D] };

  function alone(program) {
    waiting.delete(program); members.delete(program); stats.alone++;
    for (const shader of parts.get(program)) P.compileShader.call(gl, shader);
    P.linkProgram.call(gl, program);
  }
  // The group a program is in, once it can be used. Whoever needs it earlier gets it by itself.
  function member(program) {
    if (!program) return null;
    const me = members.get(program);
    if (me?.shared.ready) return me;
    if (me || waiting.has(program)) alone(program);
    return null;
  }
  gl.shaderSource = (shader, text) => { texts.set(shader, text); P.shaderSource.call(gl, shader, text); };
  gl.attachShader = (program, shader) => { if (!parts.has(program)) parts.set(program, []); parts.get(program).push(shader); P.attachShader.call(gl, program, shader); };
  gl.compileShader = (shader) => { if (!collecting) P.compileShader.call(gl, shader); };
  gl.linkProgram = (program) => { if (collecting) waiting.set(program, parts.get(program)); else P.linkProgram.call(gl, program); };
  gl.deleteProgram = (program) => { waiting.delete(program); P.deleteProgram.call(gl, program); };
  gl.useProgram = (program) => {
    const me = member(program), real = me ? me.shared.program : program;
    if (bound !== real) { use(real); bound = real; }
    if (!me || me.shared.index === me.index) return;
    const { shared } = me;
    shared.index = me.index; P.uniform4ui.call(gl, shared.which, ...[0, 1, 2, 3].map((i) => me.index >> 5 === i ? 1 << (me.index & 31) >>> 0 : 0));
    // what this one doesn't read rests on its spare unit: no two kinds of texture may share one, nor may the picture being drawn be there
    for (const sampler of shared.samplers) if (!me.reads.has(sampler.name)) rest(sampler);
  };
  function rest(sampler) {
    const { cache, spare: units } = sampler;
    if (cache[0] === units[0]) return;
    if (units.length > 1) P.uniform1iv.call(gl, sampler.location, units); else P.uniform1i.call(gl, sampler.location, units[0]);
    for (let i = 0; i < units.length; i++) cache[i] = units[i];
  }
  gl.getProgramParameter = (program, what) => {
    if (what === DONE && (waiting.has(program) || members.has(program))) return !!members.get(program)?.shared.ready;
    const me = member(program);
    return !me ? ask(program, what) : what === gl.ACTIVE_UNIFORMS ? me.uniforms.length : ask(me.shared.program, what);
  };
  gl.getActiveUniform = (program, i) => { const me = member(program); return me ? me.uniforms[i] : P.getActiveUniform.call(gl, program, i); };
  for (const name of ['getActiveAttrib', 'getAttribLocation', 'getProgramInfoLog', 'getUniformLocation']) gl[name] = (program, ...more) => P[name].call(gl, member(program)?.shared.program ?? program, ...more);

  const list = (program, count, read) => Array.from({ length: ask(program, count) }, (_, i) => { const { name, size, type } = P[read].call(gl, program, i); return { name, size, type }; });
  function spareUnit(type) {
    if (spare.has(type)) return spare.get(type);
    const [target, compare] = SAMPLERS[type], unit = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) - 1 - spare.size, before = gl.getParameter(gl.ACTIVE_TEXTURE);
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, gl.createTexture());
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    if (compare) { gl.texParameteri(target, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texStorage2D(target, 1, gl.DEPTH_COMPONENT24, 1, 1); }
    else if (target === gl.TEXTURE_2D || target === gl.TEXTURE_CUBE_MAP) gl.texStorage2D(target, 1, gl.RGBA8, 1, 1);
    else gl.texStorage3D(target, 1, gl.RGBA8, 1, 1, 1);
    gl.activeTexture(before); spare.set(type, unit);
    return unit;
  }

  // ---------------------------------------------------------------- putting them together
  const read = new Map(), dissected = (text) => { let shader = read.get(text); if (!shader) read.set(text, shader = dissect(text)); return shader; };
  function known(program, shaders) {
    const [vertex, fragment] = shaders.map((shader) => dissected(texts.get(shader))), of = (shader, kind) => [...shader.reach].filter((name) => shader.items.get(name).kind === kind);
    const samplers = new Map(), reads = new Set();
    for (const shader of [vertex, fragment]) for (const name of of(shader, 'uniform')) {
      const { type, size } = shader.items.get(name); reads.add(name);
      if (!/sampler/.test(type)) continue;
      if (!/^sampler(2D|Cube|2DShadow|2DArray|3D)$/.test(type)) throw new Error(type);
      samplers.set(name, parseInt(size.slice(1)) || 1);
    }
    const key = [of(vertex, 'in').map((name) => name + vertex.items.get(name).type).sort(), fragment.discards, fragment.depth, fragment.macros.has('OPAQUE')].join('|');
    return { program, vertex, fragment, samplers, reads, key, varyings: of(fragment, 'in') };
  }
  function groups(all) {
    const classes = new Map(), out = [];
    for (const one of all) (classes.get(one.key) || classes.set(one.key, []).get(one.key)).push(one);
    for (const left of classes.values()) while (left.length) {
      const some = [left.shift()], samplers = new Map(some[0].samplers), varyings = new Set(some[0].varyings);
      const apart = new Map(left.map((one) => [one, 0]));   // the most a program differs from anyone in the group
      while (some.length < LIMIT.variants) {
        let best = null, least = LIMIT.words;
        for (const one of left) {
          const far = Math.max(apart.get(one), distance(one.vertex, some.at(-1).vertex) + distance(one.fragment, some.at(-1).fragment)); apart.set(one, far);
          if (far >= least) continue;
          let units = 0; for (const size of new Map([...samplers, ...one.samplers]).values()) units += size;
          if (units > LIMIT.samplers || new Set([...varyings, ...one.varyings]).size > LIMIT.varyings) continue;
          least = far; best = one;
        }
        if (!best) break;
        left.splice(left.indexOf(best), 1); some.push(best);
        for (const [name, size] of best.samplers) samplers.set(name, size); for (const name of best.varyings) varyings.add(name);
      }
      out.push(some);
    }
    return out;
  }
  // Three.js remembers what it last sent for every uniform. Programs that share one share that memory as well.
  function remember(uniform, path, shared) {
    if (uniform.seq) { for (const part of uniform.seq) remember(part, `${path}.${part.id}`, shared); return; }
    if (shared.memory.has(path)) uniform.cache = shared.memory.get(path); else shared.memory.set(path, uniform.cache);
  }
  // `breath` is waited for now and then, so that the page stays alive. With `last` whatever comes later is translated at once.
  async function gather(breath = async () => {}, last = false) {
    const known_ = [], made = [];
    if (last) collecting = false;
    for (const [program, shaders] of [...waiting]) {
      try { known_.push(known(program, shaders)); } catch (error) { stats.odd.push(error.message); alone(program); }
      await breath();
    }
    for (const some of groups(known_.filter(({ program }) => waiting.has(program)))) {
      if (some.length < 2) { alone(some[0].program); continue; }
      const program = gl.createProgram(), shared = { program, some, ready: false, index: -1, memory: new Map(), shaders: [] };
      for (const [type, part] of [[gl.VERTEX_SHADER, 'vertex'], [gl.FRAGMENT_SHADER, 'fragment']]) {
        const shader = gl.createShader(type); P.shaderSource.call(gl, shader, join(some.map((one) => one[part]))); P.compileShader.call(gl, shader); P.attachShader.call(gl, program, shader); shared.shaders.push(shader);
      }
      gl.bindAttribLocation(program, 0, 'position'); P.linkProgram.call(gl, program);
      some.forEach((one, index) => { waiting.delete(one.program); members.set(one.program, { shared, index, reads: one.reads, uniforms: [] }); });
      made.push(shared);
      await breath();
    }
    read.clear();
    const { debug } = renderer, asks = debug.checkShaderErrors;
    for (const shared of made) {
      const { program, some, shaders } = shared;
      while (!gl.isContextLost() && !ask(program, DONE)) await new Promise((done) => setTimeout(done, 4));
      if (gl.isContextLost()) return stats;
      if (!ask(program, gl.LINK_STATUS)) {
        stats.failed.push([P.getProgramInfoLog.call(gl, program), ...shaders.map((shader) => gl.getShaderInfoLog(shader))].join(' ').trim().slice(0, 400));
        for (const one of some) if (members.has(one.program)) alone(one.program);
        gl.deleteProgram(program); continue;
      }
      for (const shader of shaders) gl.deleteShader(shader);
      const uniforms = list(program, gl.ACTIVE_UNIFORMS, 'getActiveUniform'), at = (name) => P.getUniformLocation.call(gl, program, name), entries = new Map(renderer.info.programs.map((entry) => [entry.program, entry]));
      shared.which = at('sharedVariant');
      shared.samplers = uniforms.filter((u) => SAMPLERS[u.type]).map((u) => ({ name: u.name.replace('[0]', ''), location: at(u.name), spare: Array(u.size).fill(spareUnit(u.type)), cache: [] }));
      for (const sampler of shared.samplers) shared.memory.set('.' + sampler.name, sampler.cache);
      shared.ready = true;
      const before = bound; use(program);
      for (const sampler of shared.samplers) rest(sampler);
      use(before);
      debug.checkShaderErrors = false;
      for (const one of some) {
        const me = members.get(one.program); if (!me) continue;
        me.uniforms = uniforms.filter((u) => me.reads.has(u.name.match(/^\w+/)[0]));
        const entry = entries.get(one.program); if (entry) remember(entry.getUniforms(), '', shared);
      }
      debug.checkShaderErrors = asks;
      stats.groups++; stats.programs += some.length;
      await breath();
    }
    return stats;
  }
  return { gather, stats };
}
