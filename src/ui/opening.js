// The sound of the title: the blow when the title is opened, the game's theme under the menu and the loading slides,
// and the two small sounds of the menu. A browser lets nothing sound before the first key or click, which is why the
// title waits for one (index.html). Everything is made by tools/music/theme.py.
import { settings } from '../core/settings.js';

const LOOP = [.5, 46.214286];          // seconds in theme.m4a; before and behind lies the same music, so the seam is silent
const file = (name) => new URL('../../assets/audio/ui/' + name + '.m4a', import.meta.url);
const loading = document.getElementById('loading'), words = document.getElementById('modes');
let ctx = null, out = null, music = null, ended = false, begun = false;

const audible = () => settings.sound && !document.hidden;
const gain = () => (settings.sound ? .84 * settings.volume : 0);
// decoded without a sounding context, so that the blow is ready when the key goes down
const store = {};
const fetched = (name) => store[name] ||= fetch(file(name)).then((r) => { if (!r.ok) throw Error(name + ' ' + r.status); return r.arrayBuffer(); })
  .then((data) => new OfflineAudioContext(2, 1, 48000).decodeAudioData(data)).catch(() => { store[name] = null; return null; });

function open() {
  if (ctx || ended || !(window.AudioContext && window.OfflineAudioContext)) return !!ctx;
  try { ctx = new AudioContext({ latencyHint: 'interactive' }); } catch { return false; }
  out = ctx.createGain(); out.gain.value = gain(); out.connect(ctx.destination);
  if (!audible()) ctx.suspend().catch(() => {});
  return true;
}
async function play(name, { level = 1, loop = false, rise = 0 } = {}) {
  const buffer = await fetched(name);
  if (!buffer || !ctx || ended) return null;
  const node = ctx.createBufferSource(), amp = ctx.createGain(), now = ctx.currentTime;
  node.buffer = buffer;
  if (loop) { node.loop = true; [node.loopStart, node.loopEnd] = LOOP; }
  amp.gain.setValueAtTime(rise ? .0001 : level, now);
  if (rise) amp.gain.exponentialRampToValueAtTime(level, now + rise);
  node.connect(amp).connect(out);
  node.start(now, loop ? LOOP[0] : 0);
  return { node, amp };
}
async function begin(blow) {
  if (begun || ended || loading.dataset.failed || !open()) return;
  begun = true;
  if (audible()) ctx.resume().catch(() => {});
  if (blow) play('hit', { level: .95 });
  music = await play('theme', { level: .62, loop: true, rise: blow ? 3.2 : 1.5 });
}
// a tick when the bar moves, a low knock when a word is taken
function tap(from, to, seconds, level) {
  if (!ctx || ended || ctx.state !== 'running') return;
  const osc = ctx.createOscillator(), amp = ctx.createGain(), now = ctx.currentTime;
  osc.type = 'triangle'; osc.frequency.setValueAtTime(from, now); osc.frequency.exponentialRampToValueAtTime(to, now + seconds);
  amp.gain.setValueAtTime(level, now); amp.gain.exponentialRampToValueAtTime(.0001, now + seconds);
  osc.connect(amp).connect(out); osc.start(now); osc.stop(now + seconds);
}

export const theme = {
  get playing() { return !!music && !ended; },
  // the settings have changed
  level() { if (ctx && !ended) { out.gain.setTargetAtTime(gain(), ctx.currentTime, .05); if (audible()) ctx.resume().catch(() => {}); } },
  // the drive begins: the music goes, and its context with it
  end(seconds = 2.5) {
    if (ended) return;
    ended = true;
    if (!ctx) return;
    const now = ctx.currentTime;
    out.gain.cancelScheduledValues(now); out.gain.setValueAtTime(out.gain.value, now); out.gain.linearRampToValueAtTime(0, now + seconds);
    setTimeout(() => { ctx.close().catch(() => {}); ctx = music = null; }, seconds * 1000 + 200);
  },
};
window.__theme = theme;

if (loading?.dataset.landing || loading?.dataset.entering) {
  fetched('hit'); setTimeout(() => fetched('theme'), 900);
  // index.html opens the title; a key before this module was there has already done so
  if (window.__titleOpened) begin(performance.now() - window.__titleOpened < 1200);
  else addEventListener('title-open', () => begin(true), { once: true });
  // WebKit starts a context only inside a gesture, and a second try of a crashed start had none at all
  const wake = () => { if (ended) { removeEventListener('pointerdown', wake); removeEventListener('keydown', wake); return; }
    if (window.__titleOpened || loading.dataset.entering) begin(false); if (ctx && audible() && ctx.state !== 'running') ctx.resume().catch(() => {}); };
  addEventListener('pointerdown', wake); addEventListener('keydown', wake);
  let held = null;
  words?.addEventListener('focusin', (event) => { if (held && held !== event.target) tap(1250, 780, .045, .10); held = event.target; });
  words?.addEventListener('click', () => tap(190, 52, .28, .55));
  document.addEventListener('visibilitychange', () => { if (ctx && !ended) (audible() ? ctx.resume() : ctx.suspend()).catch(() => {}); });
}
