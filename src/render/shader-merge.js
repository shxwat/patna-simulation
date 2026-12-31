// Puts several GLSL programs together into one. What they have in common stands there once; where they differ, a number says
// whose lines run. Every program keeps doing exactly what it did. Used by shared-programs.js.
const TOKEN = /[A-Za-z_]\w*|0[xX][0-9a-fA-F]+[uU]?|(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?[uUfF]?|&&|\|\||<<|>>|\+\+|--|[-+*/<>=!]=|\S/g;
const TYPE = /^(?:float|u?int|bool|[biu]?vec[234]|mat[234](?:x[234])?)$/, NAME = /^[A-Za-z_]/, PRECISION = /^(?:highp|mediump|lowp)$/;

// ---------------------------------------------------------------- the preprocessor
function expand(tokens, macros, hidden = null) {
  let out = null;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i], macro = macros.get(token);
    if (!macro || hidden?.has(token) || macro.args && tokens[i + 1] !== '(') { out?.push(token); continue; }
    out ||= tokens.slice(0, i);
    let body = macro.tokens;
    if (macro.args) {
      const args = [[]]; let depth = 0;
      for (i++; i < tokens.length; i++) {
        const t = tokens[i];
        if (t === '(' && depth++ === 0) continue;
        if (t === ')' && --depth === 0) break;
        if (t === ',' && depth === 1) args.push([]); else args.at(-1).push(t);
      }
      const values = args.map((arg) => expand(arg, macros, hidden));
      body = body.flatMap((t) => { const at = macro.args.indexOf(t); return at < 0 ? [t] : values[at]; });
    }
    for (const t of expand(body, macros, new Set([...hidden || [], token]))) out.push(t);
  }
  return out || tokens;
}
const ORDER = [['||'], ['&&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
const APPLY = { '||': (a, b) => +(a || b), '&&': (a, b) => +(a && b), '==': (a, b) => +(a === b), '!=': (a, b) => +(a !== b), '<': (a, b) => +(a < b), '>': (a, b) => +(a > b), '<=': (a, b) => +(a <= b), '>=': (a, b) => +(a >= b), '<<': (a, b) => a << b, '>>': (a, b) => a >> b, '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => a / b, '%': (a, b) => a % b };
function truth(text, macros) {
  const tokens = expand(text.replace(/defined\s*\(\s*(\w+)\s*\)|defined\s+(\w+)/g, (_, a, b) => macros.has(a || b) ? '1' : '0').match(TOKEN) || [], macros);
  let at = 0;
  const single = () => {
    const token = tokens[at++];
    if (token === '(') { const value = level(0); at++; return value; }
    if (token === '!') return +!single();
    if (token === '-') return -single();
    if (token === undefined) throw new Error('#if ' + text);
    return NAME.test(token) ? 0 : parseFloat(token);
  };
  const level = (n) => {
    if (n === ORDER.length) return single();
    let left = level(n + 1);
    while (ORDER[n].includes(tokens[at])) { const sign = tokens[at++]; left = APPLY[sign](left, level(n + 1)); }
    return left;
  };
  return level(0);
}
function preprocess(source) {
  const macros = new Map([['GL_ES', { tokens: ['1'] }], ['__VERSION__', { tokens: ['300'] }], ['GL_FRAGMENT_PRECISION_HIGH', { tokens: ['1'] }]]), out = [], extensions = new Set(), branches = [];
  let on = true, waiting = [];
  const flush = () => { for (const token of expand(waiting, macros)) out.push(token); waiting = []; };
  for (const raw of source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\\\r?\n/g, ' ').split('\n')) {
    const cut = raw.indexOf('//'), line = (cut < 0 ? raw : raw.slice(0, cut)).trim();
    if (!line) continue;
    if (line[0] !== '#') { if (on) for (const token of line.match(TOKEN)) waiting.push(token); continue; }
    const [, word, rest] = line.match(/^#\s*(\w+)\s*(.*)$/) || [];
    if (word === 'if' || word === 'ifdef' || word === 'ifndef') {
      const yes = on && !!(word === 'if' ? truth(rest, macros) : macros.has(rest.match(/^\w+/)[0]) === (word === 'ifdef'));
      branches.push({ outer: on, taken: yes }); on = yes;
    } else if (word === 'elif' || word === 'else') {
      const branch = branches.at(-1);
      on = branch.outer && !branch.taken && (word === 'else' || !!truth(rest, macros));
      branch.taken ||= on;
    } else if (word === 'endif') on = branches.pop().outer;
    else if (!on) continue;
    else if (word === 'define') { flush(); const [, name, args, body] = rest.match(/^(\w+)(\([^)]*\))?(.*)$/); macros.set(name, { args: args && args.slice(1, -1).split(',').map((a) => a.trim()), tokens: body.match(TOKEN) || [] }); }
    else if (word === 'undef') { flush(); macros.delete(rest.trim()); }
    else if (word === 'extension') extensions.add(line);
    else if (word !== 'version' && word !== 'pragma') throw new Error('#' + word);
  }
  flush();
  if (branches.length) throw new Error('unbalanced #if');
  return { tokens: out, extensions, macros };
}

// ---------------------------------------------------------------- the parts of a shader
const spread = (tokens, from = 0, to = tokens.length) => {   // pieces between commas that stand in no bracket
  const parts = [[]]; let depth = 0;
  for (let i = from; i < to; i++) { const t = tokens[i]; if (t === '(' || t === '[' || t === '{') depth++; else if (t === ')' || t === ']' || t === '}') depth--; if (t === ',' && !depth) parts.push([]); else parts.at(-1).push(t); }
  return parts;
};
// A shader taken apart: `items` by name (uniforms, inputs, outputs, structs, constants, functions), and the statements of main
export function dissect(source) {
  const { tokens, extensions, macros } = preprocess(source), items = new Map(), precision = new Set();
  let main = null;
  const add = (name, item) => { const before = items.get(name); if (!before) items.set(name, item);
    else if (before.text.includes(item.text)) return;
    else if (before.kind === 'function' && item.kind === 'function') { before.tokens = [...before.tokens, ...item.tokens]; before.text += ' ' + item.text; }   // one name for several kinds of arguments
    else throw new Error('two of ' + name);
  };
  for (let i = 0; i < tokens.length;) {
    let end = i, depth = 0, brace = false, equals = false;
    for (; end < tokens.length; end++) {
      const t = tokens[end];
      if (t === '(' || t === '{' || t === '[') { depth++; if (t === '{') brace = true; } else if (t === ')' || t === ']') depth--;
      else if (t === '}') { if (--depth === 0 && !equals && tokens[i] !== 'struct') break; }
      else if (!depth && t === '=') equals = true; else if (!depth && t === ';') break;
    }
    if (end === tokens.length) throw new Error('no end');
    const part = tokens.slice(i, end + 1), text = part.join(' '); i = end + 1;
    if (part[0] === ';') continue;
    if (part[0] === 'precision') { precision.add(text); continue; }
    if (part[0] === 'struct') { add(part[1], { kind: 'struct', tokens: part, text, fields: fields(part), built: false }); continue; }
    if (brace && !equals) {
      const at = part.indexOf('('), name = part[at - 1];
      if (name === 'main') main = part.slice(part.indexOf('{') + 1, -1); else add(name, { kind: 'function', tokens: part, text });
      continue;
    }
    let at = 0, io = null, place = [];
    if (part[0] === 'layout') { at = part.indexOf(')') + 1; place = part.slice(0, at); }
    for (; /^(?:uniform|in|out|flat|smooth|centroid|const|invariant|highp|mediump|lowp)$/.test(part[at]); at++) { place.push(part[at]); if (/^(?:uniform|in|out)$/.test(part[at])) io = part[at]; }
    const type = part[at++];
    if (!NAME.test(type) || part[at] === '(') throw new Error('what is ' + text.slice(0, 60));
    if (!io && part[at + 1] === '(') continue;   // announces a function
    for (const piece of spread(part, at, part.length - 1)) {
      const one = [...place, type, ...piece, ';'];
      add(piece[0], { kind: io || 'global', type, size: piece.slice(1).join(''), tokens: one, text: one.join(' '), flat: place.includes('flat') });
    }
  }
  if (!main) throw new Error('no main');
  if (main.includes('return')) throw new Error('main has a return');
  const statements = split(main), shader = { items, precision, extensions, macros, statements, discards: false, depth: false };
  // what main reaches, directly or through others
  const reach = new Set(), words = shader.words = new Set(), visit = (list) => { for (let i = 0; i < list.length; i++) { const t = list[i]; if (list[i - 1] !== '.') words.add(t); if (t === 'discard') shader.discards = true; if (t === 'gl_FragDepth') shader.depth = true; if (list[i + 1] === '(' && items.get(t)?.kind === 'struct') items.get(t).built = true; if (items.has(t) && list[i - 1] !== '.' && !reach.has(t)) { reach.add(t); visit(items.get(t).tokens); } } };
  visit(main);
  shader.reach = reach; shader.keys = new Map(); shader.locals = new Map();
  for (const statement of statements) for (const { type, name } of declared(statement, items)?.names || []) shader.locals.set(name, type);
  shader.marks = new Map();   // what is said, and how long it is: two shaders are alike when they share much of it
  for (const name of reach) if (items.get(name).kind === 'function') shader.marks.set(name + key(shader, name), items.get(name).tokens.length);
  for (const statement of statements) shader.marks.set(said(shader, statement), statement.length);
  return shader;
}
function fields(struct) {   // by name, with their types
  const map = new Map(); let from = struct.indexOf('{') + 1;
  for (let i = from; i < struct.length && struct[i] !== '}'; i++) if (struct[i] === ';') { const [first, ...more] = spread(struct, from, i), at = first.findIndex((t) => !PRECISION.test(t)), type = first[at]; for (const [name, ...size] of [first.slice(at + 1), ...more]) map.set(name, [type, ...size].join(' ')); from = i + 1; }
  return map;
}
function split(main) {
  const list = []; let from = 0, depth = 0;
  for (let i = 0; i < main.length; i++) {
    const t = main[i];
    if (t === '(' || t === '{' || t === '[') depth++; else if (t === ')' || t === ']' || t === '}') depth--;
    if (depth || (t !== ';' && t !== '}') || main[i + 1] === 'else' || t === '}' && main[i + 1] === ';') continue;
    if (i > from || t !== ';') list.push(main.slice(from, i + 1));
    from = i + 1;
  }
  if (from < main.length) throw new Error('a loose end in main');
  return list;
}
// `vec3 a = b, c;` as { names, sets }, or null if it is no declaration
function declared(statement, items) {
  let at = 0; while (statement[at] === 'const' || PRECISION.test(statement[at])) at++;
  const type = statement[at];
  if (!(TYPE.test(type) || items.get(type)?.kind === 'struct') || !NAME.test(statement[at + 1] || '')) return null;
  const names = [], sets = [];
  for (const piece of spread(statement, at + 1, statement.length - 1)) {
    const equals = piece.indexOf('='), before = equals < 0 ? piece : piece.slice(0, equals);
    names.push({ name: piece[0], type: [type, ...before.slice(1)].join(' ') });
    if (equals >= 0) sets.push([piece[0], ...piece.slice(equals), ';']);
  }
  return { names, sets };
}
// A name for what an item says, everything it uses included
function key(shader, name) {
  let value = shader.keys.get(name); if (value !== undefined) return value;
  const item = shader.items.get(name);
  if (item.kind !== 'function' && item.kind !== 'global') value = '';
  else { shader.keys.set(name, '?'); value = number(said(shader, item.tokens, name)); }
  shader.keys.set(name, value);
  return value;
}
const said = (shader, tokens, self) => { let text = ''; for (let i = 0; i < tokens.length; i++) { const t = tokens[i]; text += t; if (t !== self && shader.items.has(t) && tokens[i - 1] !== '.') text += '`' + key(shader, t); text += ' '; } return text; };
const numbers = new Map(), number = (text) => { let n = numbers.get(text); if (n === undefined) numbers.set(text, n = numbers.size + 1); return n; };

// ---------------------------------------------------------------- together
// How much two shaders differ, in words. Infinity: they can't be put together.
export function distance(a, b) {
  for (const name of a.reach) {
    const mine = a.items.get(name), its = b.reach.has(name) && b.items.get(name);
    if (its && mine.kind !== its.kind) return Infinity;
    if (its && mine.kind === 'struct') {   // one with the parts of both, unless somebody lists its parts in order
      if (mine.text !== its.text && (mine.built || its.built)) return Infinity;
      for (const [field, type] of mine.fields) if (its.fields.has(field) && its.fields.get(field) !== type) return Infinity;
    } else if (its && mine.kind !== 'function' && mine.kind !== 'global' && mine.text !== its.text) return Infinity;
    if (!its && b.words.has(name)) return Infinity;   // the other means something else by it
  }
  for (const name of b.reach) if (!a.reach.has(name) && a.words.has(name)) return Infinity;
  for (const [name, type] of a.locals) if (b.locals.has(name) && b.locals.get(name) !== type) return Infinity;
  let sum = 0;
  for (const [mark, size] of a.marks) if (!b.marks.has(mark)) sum += size;
  for (const [mark, size] of b.marks) if (!a.marks.has(mark)) sum += size;
  return sum;
}
function align(sequence, texts, who) {   // the longest common row of statements stays common
  const n = sequence.length, m = texts.length, best = new Uint16Array((n + 1) * (m + 1)), w = m + 1;
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) best[i * w + j] = sequence[i].text === texts[j].text ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
  const out = [];
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && sequence[i].text === texts[j].text) { sequence[i].who |= who; out.push(sequence[i++]); j++; }
    else if (j >= m || i < n && best[(i + 1) * w + j] >= best[i * w + j + 1]) out.push(sequence[i++]);
    else out.push({ ...texts[j++], who });
  }
  return out;
}
// Whether the program that runs is one of these: every one has a bit of its own in sharedVariant
function among(who) {
  const parts = [];
  for (let i = 0; who; i++, who >>= 32n) if (who & 0xffffffffn) parts.push(`(sharedVariant.${'xyzw'[i]} & ${who & 0xffffffffn}u)`);
  return `(${parts.join(' | ')}) != 0u`;
}
export function join(shaders) {
  const all = (1n << BigInt(shaders.length)) - 1n, names = new Map(), written = new Set(), body = [];
  for (const shader of shaders) for (const name of shader.reach) { const list = names.get(name) || names.set(name, []).get(name), value = key(shader, name); if (!list.includes(value)) list.push(value); }
  const as = (shader, name) => { const list = names.get(name); return list.length < 2 ? name : `${name}_${list.indexOf(key(shader, name))}v`; };
  const rename = (shader, tokens) => tokens.map((t, i) => names.has(t) && shader.reach.has(t) && tokens[i - 1] !== '.' ? as(shader, t) : t);
  const write = (shader, name) => {
    const own = as(shader, name); if (written.has(own)) return; written.add(own);
    const item = shader.items.get(name);
    for (let i = 0; i < item.tokens.length; i++) { const t = item.tokens[i]; if (t !== name && shader.reach.has(t) && item.tokens[i - 1] !== '.') write(shader, t); }
    if (item.kind === 'struct') {
      const parts = new Map(shaders.flatMap((other) => other.reach.has(name) ? [...other.items.get(name).fields] : []));
      for (const other of shaders) for (const type of other.items.get(name)?.fields.values() || []) { const used = type.split(' ')[0]; if (other.reach.has(used)) write(other, used); }
      body.push(`struct ${name} { ${[...parts].map(([field, type]) => { const [word, ...size] = type.split(' '); return `${word} ${field}${size.join('')};`; }).join(' ')} };`);
      return;
    }
    body.push(rename(shader, item.tokens).join(' '));
  };
  for (const shader of shaders) for (const name of shader.items.keys()) if (shader.reach.has(name)) write(shader, name);
  let sequence = [];
  shaders.forEach((shader, i) => { sequence = align(sequence, shader.statements.map((statement) => { const tokens = rename(shader, statement); return { tokens, text: tokens.join(' '), shader }; }), 1n << BigInt(i)); });
  const hoisted = new Map(), lines = [];
  let who = all;
  for (const { tokens, text, shader, who: whose } of sequence) {
    if (whose !== who) { if (who !== all) lines.push('}'); if (whose !== all) lines.push(`if (${among(whose)}) {`); who = whose; }
    const types = { get: (t) => shader.items.get(t) }, found = whose !== all && declared(tokens, types);
    if (!found) { lines.push(text); continue; }
    for (const { name, type } of found.names) hoisted.set(name, type);
    for (const set of found.sets) lines.push(set.join(' '));
  }
  if (who !== all) lines.push('}');
  return ['#version 300 es', ...new Set(shaders.flatMap((s) => [...s.extensions])), ...new Set(shaders.flatMap((s) => [...s.precision])), 'uniform highp uvec4 sharedVariant;', ...body,
    'void main() {', ...[...hoisted].map(([name, type]) => { const [word, ...size] = type.split(' '); return `${word} ${name}${size.join('')};`; }), ...lines, '}'].join('\n');
}
