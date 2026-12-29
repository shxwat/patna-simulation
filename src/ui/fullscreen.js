// Fullscreen: Play fills the screen, Alt + Enter and the switch under Settings, Graphics change it.
// Chrome and Edge let the game keep Esc for its menu while it is fullscreen; held down it still leaves. In other
// browsers Esc leaves fullscreen and pauses, and Resume fills the screen again.
import { settings, saveSettings } from '../core/settings.js';

const Q = new URLSearchParams(location.search), root = document.documentElement;
const available = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
// tools and test visits keep their window
const automatic = available && (Q.has('fullscreen') || !['debug', 'capture', 'autostart'].some((name) => Q.has(name)));
const on = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
let ours = false, escape = false;   // ours: the game itself is leaving; escape: the browser leaves Esc to the game

// Only a click or a key may ask for it. A refusal (a gamepad, a browser's own rule) leaves the window as it is.
async function enter() {
  if (!available || on()) return;
  try {
    await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen());
    if (navigator.keyboard?.lock) { await navigator.keyboard.lock(['Escape']); escape = true; }
  } catch { /* stays a window */ }
}
async function leave() {
  if (!on()) return;
  ours = true;
  try { await (document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen()); } catch { ours = false; }
}
function choose(value) {
  settings.fullscreen = value; saveSettings();
  return value ? enter() : leave();
}
for (const type of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(type, () => {
  if (on()) return;
  navigator.keyboard?.unlock?.();
  // Esc held down on purpose: the player wants the window, and Resume must not take it away again
  if (!ours && escape) { settings.fullscreen = false; saveSettings(); }
  ours = escape = false;
});
addEventListener('keydown', (event) => {
  if (event.code !== 'Enter' || !event.altKey || event.ctrlKey || event.metaKey || !available) return;
  event.preventDefault(); event.stopImmediatePropagation();
  if (!event.repeat) choose(!on());
}, true);
document.getElementById('modes')?.addEventListener('click', (event) => {
  if (event.target.closest('#playCity, #playStory')) fullscreen.resume();
}, true);

export const fullscreen = {
  available, choose, leave,
  get on() { return on(); },
  // back into the game: what the player chose, if the browser took it away
  resume() { if (automatic && settings.fullscreen) enter(); },
};
