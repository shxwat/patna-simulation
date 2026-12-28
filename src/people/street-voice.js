import { A } from '../core/assets.js';

// THE SOUND IS SWITCHED OFF at the owner's wish: people still react and turn, but nobody is heard, and the recording is
// not downloaded. To bring it back, take the comment marks off the bank, load() and the end of say().
//
// Short Hindi lines called out in the street. One recording holds them all: [start, seconds, spoken by a woman].
const LINES = {
  fear: [[0, .93, 0], [1.05, 1.013, 0], [2.183, .981, 1], [3.284, .972, 1], [4.376, .668, 0], [5.164, 1.012, 1]],
  fire: [[6.295, 1.485, 0], [7.901, 1.299, 1]],
  help: [[9.32, 1.697, 0], [11.137, 2.085, 1], [13.341, 1.147, 0]],
  police: [[14.608, 1.257, 0], [15.985, 1.238, 1]],
  scold: [[17.343, 1.647, 0], [19.11, .86, 0], [20.09, 1.321, 1], [21.531, 1.988, 0], [23.639, 1.36, 0]],
  bump: [[25.119, 1.899, 0], [27.138, 1.595, 1], [28.853, 1.094, 0]],
  stare: [[30.067, 1.11, 0], [31.297, 1.142, 0], [32.559, .953, 1]],
  calm: [[33.631, 1.826, 0], [35.577, 1.589, 0]],
  driver: [[37.286, 2.147, 0], [39.552, 1.652, 0], [41.325, 2.115, 0]],
  side: [[43.559, 1.503, 0]],
  vendor: [[45.182, 1.425, 0], [46.727, 2.1, 0], [48.947, 1.535, 0]],
  hello: [[50.602, .974, 0], [51.696, .842, 0], [52.657, .91, 1]],
  thief: [[53.688, 1.441, 0], [55.248, 1.02, 0]],
  cop: [[56.388, 1.206, 0], [57.714, .944, 0], [58.779, 1.731, 0]],
};
// Seconds before the same kind of line may be heard again.
const REST = { fear: .9, side: 6, vendor: 9, stare: 3, calm: 3, hello: 4, cop: 3.5 };
const FAR = 26;

// let loading = null;
// const bank = new Map();
let turn = 0;
// function load(ctx) {
//   return (loading ||= fetch('assets/audio/street/voices.ogg').then((r) => r.ok ? r.arrayBuffer() : Promise.reject(new Error(`street voices ${r.status}`)))
//     .then((data) => ctx.decodeAudioData(data)).then((all) => {
//       const from = all.getChannelData(0), rate = all.sampleRate;
//       for (const key in LINES) bank.set(key, LINES[key].map(([start, length]) => {
//         const n = Math.floor(length * rate), clip = ctx.createBuffer(1, n, rate), at = Math.floor(start * rate);
//         clip.copyToChannel(from.subarray(at, at + n), 0);
//         return clip;
//       }));
//     }).catch((error) => console.warn('Street voices unavailable:', error)));
// }

const women = new Map();
export function isWoman(who) {
  if (!women.has(who)) {
    const model = A.pedestrians?.[who - A.castBase];
    women.set(who, model ? model.gender === 0 : who === 2 || who === 4);
  }
  return women.get(who);
}

// `who` is anyone standing at x, y, z with a template. Returns whether they were given the word.
export function say(crowd, who, key, strength = .7, urgent = false) {
  const sound = crowd.sound, v = (crowd.voices ||= { at: 0, rest: {}, count: 0, last: null });
  const t = crowd.street.t;
  if (t < (v.rest[key] || 0) || (!urgent && t < v.at)) return false;
  const ears = sound?.ears;
  if (ears && Math.hypot(ears.x - who.x, ears.z - who.z) > FAR) return false;
  const list = LINES[key], woman = isWoman(who.visualTpl ?? who.tpl) ? 1 : 0;
  let pick = -1;
  for (let i = 0; i < list.length; i++) { const k = (turn + i) % list.length; if (list[k][2] === woman) { pick = k; break; } }
  if (pick < 0) return false;
  turn++;
  v.at = t + .45; v.rest[key] = t + (REST[key] || 1.6); v.count++; v.last = key;
  // if (!sound?.ctx) return true;
  // const clip = bank.get(key)?.[pick];
  // if (!clip) { load(sound.ctx); return true; }
  // const at = (v.point ||= { x: 0, y: 0, z: 0 });
  // at.x = who.x; at.y = (who.y || 0) + 1.5; at.z = who.z;
  // sound.play('voice', at, strength * 1.5, clip);
  return true;
}
