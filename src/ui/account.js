// The player's account: "Continue with Google" on the title, and the save that follows the player to another computer.
// Playing needs none of it. A guest's save lives in this browser, an account's as well, and is copied to the account
// (functions/api/[[path]].js) while the game runs. Without the server the game saves here and catches up later.
import { saveKey } from '../gameplay/career-save.js';
import { storyMode } from '../story/enabled.js';
import { fullscreen } from './fullscreen.js';

const KNOWN = 'patna.account', EVERY = 90000;   // ms between two copies to the account
const api = (path, options) => fetch('/api/' + path, { cache: 'no-store', signal: AbortSignal.timeout(8000), ...options });
const get = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const set = (key, value) => { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)); } catch { /* no storage: this visit only */ } };

const here = !!window.__accounts;               // the page comes from a deployment with a server (deploy/cloudflare/build.mjs)
const known = (here && get(KNOWN)) || {};       // the last answer, so that the title is right before the next one
let player = known.player?.id ? known.player : null, login = known.login === true, note = '';
let pending = null, stored = '', timer = 0, reload = false;
const listeners = new Set();
const slot = () => (player ? saveKey + '.' + player.id : saveKey);
const changed = () => { set(KNOWN, here && login ? { login, player } : null); words(); for (const listener of listeners) listener(); };

// ---------- the title ----------
function words() {
  const signIn = document.getElementById('signIn'), play = document.getElementById('playCity');
  if (!signIn || !play) return;
  const held = document.activeElement === signIn;
  signIn.hidden = !login || !!player;
  if (held && signIn.hidden) play.focus({ preventScroll: true });
  signIn.querySelector('small').textContent = note;
  if (!storyMode) {
    play.querySelector('strong').textContent = (get(slot())?.freePose ? 'Continue' : 'Play') + (login && !player ? ' as Guest' : '');
    play.querySelector('small').textContent = player?.name ?? '';
  }
}

// ---------- the save ----------
const content = (save) => JSON.stringify({ ...save, at: 0 });
async function send(keepalive = false) {
  clearTimeout(timer); timer = 0;
  if (!pending || !player) return;
  const save = pending, text = content(save);
  pending = null;
  if (text === stored) return;
  try {
    const answer = await api('save', { method: 'PUT', keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(save) });
    if (answer.ok) stored = text;
    else if (answer.status >= 500) pending ??= save;   // tried again with the next save
  } catch { pending ??= save; }
}

function adopt(answer) {
  login = answer.login === true;
  if (!login) return;                             // accounts are switched off: a known player keeps the save in this browser
  player = answer.player ?? null;
  if (!player) return;
  const mine = get(slot()), theirs = answer.save && { ...answer.save, at: answer.saved };
  if (theirs && !(mine?.at > theirs.at)) { set(slot(), theirs); stored = content(theirs); return; }
  // a new account goes on from what was played as a guest
  const save = mine ?? get(saveKey);
  if (!save) return;
  if (!mine) set(slot(), save);
  pending = { ...save, at: save.at || Date.now() }; send();
}

async function ask() {
  if (!here) return;
  try {
    const answer = await api('me');
    if (!answer.ok) throw Error(answer.status);
    adopt(await answer.json());
    changed();
  } catch { /* no line: the last answer stands */ }
}

// Google's page opens in a small window, so the city goes on loading behind it.
if (here) {
  new BroadcastChannel('patna.account').onmessage = async ({ data }) => {
    note = data === 'in' ? '' : 'Sign-in did not finish. Try again.';
    if (data === 'in') await ask();
    if (reload && player) location.reload();
    words();
  };
  document.getElementById('signIn')?.addEventListener('click', () => account.signIn());
  document.addEventListener('visibilitychange', () => { if (document.hidden) send(true); });
}

export const account = {
  get player() { return player; },
  get available() { return login || !!player; },
  get online() { return login; },   // a server answers here (feedback.js needs one as well)
  get slot() { return slot(); },
  // set while the page is on its way out of an account: nothing more is saved
  leaving: false,
  ready: Promise.race([ask(), new Promise((go) => setTimeout(go, 4000))]),
  onChange(listener) { listeners.add(listener); },
  words,
  // key: the slot the save was read from. A game begun as a guest never ends up in the account.
  keep(key, save) {
    if (!player || key !== slot()) return;
    pending = { ...save };
    timer ||= setTimeout(send, EVERY);
  },
  flush() { return send(true); },
  // inGame: the page loads again, as the city on screen belongs to the other save
  signIn(inGame = false) {
    reload = inGame; note = ''; words();
    fullscreen.leave();   // Google's window would open behind the game
    if (!open('/api/auth/start?popup=1', 'patna-sign-in', 'popup,width=480,height=680')) location.href = '/api/auth/start';
  },
  async signOut(inGame = false) {
    await send();
    try { if (!(await api('logout', { method: 'POST' })).ok) return false; } catch { return false; }
    return leave(inGame);
  },
  async remove(inGame = false) {
    try { if (!(await api('me', { method: 'DELETE' })).ok) return false; } catch { return false; }
    set(slot(), null);
    return leave(inGame);
  },
};
function leave(inGame) {
  account.leaving = inGame;
  clearTimeout(timer); timer = 0; pending = null; stored = ''; player = null;
  changed();
  if (inGame) location.reload();
  return true;
}
words();
