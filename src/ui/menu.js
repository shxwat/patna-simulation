// The pause menu: the frozen game fills the screen, a list of large words stands at its left edge and one white
// bar runs from the edge to the word in hand. Settings and controls open in the same place. While it is open the
// simulation waits (main.js checks menu.open); a change to the picture draws the frozen frame once more.
//
// createMenu({ settings, save, apply, quality, actions: { map, progress, reset, restart, exit, status }, onToggle })
//   apply(settings)  pushes the live settings (bloom, grain, volume, ...) into the running game
//   quality          the preset running now ('low' | 'balanced' | 'performance' | 'high' | 'ultra'); a different
//                    choice needs a reload, which the menu offers
//   actions.status() { place, vehicle, time } for the corner of the first page
// Mouse, touch, keyboard (arrows, Enter, Esc) and a gamepad (menu.pad, once a frame) all move the same focus.
import { trapFocus } from './focus.js';
import { account } from './account.js';
import { fullscreen } from './fullscreen.js';
import { sendFeedback, KINDS } from './feedback.js';

const PRESETS = [['auto', 'Auto'], ['low', 'Low'], ['balanced', 'Balanced'], ['performance', '120 FPS'], ['high', 'High'], ['ultra', 'Ultra']];
const NOTES = {
  auto: 'Picks a preset for this device.',
  low: 'For phones and older laptops: no post-processing, shorter view.',
  balanced: 'Adaptive contact shadows, bloom and wet roads. Targets 60 FPS.',
  performance: 'For 120 Hz screens. Lowers resolution when needed and simplifies people and vehicles sooner.',
  high: 'Everything on. Resolution adapts to keep frames smooth.',
  ultra: 'Sharpest shadows, most people and trees; resolution adapts to hold the frame rate.',
};
const percent = (value) => Math.round(value * 100) + '%';
// key, name, what it does, and for a slider its range
const SETTINGS = {
  graphics: ['Graphics', [
    ...(fullscreen.available ? [['fullscreen', 'Fullscreen', 'The city fills the screen when you play. Alt + Enter changes it at any time.']] : []),
    ['even', 'Even frames', 'On a fast screen, shows every picture for the same time. Off: as many pictures as possible. The 120 FPS preset always does that.'],
    ['laptop', 'Laptop mode', 'Runs cooler and quieter, with a smaller crowd. For Low and Balanced.'],
    ['ao', 'Ambient occlusion', 'Soft shade where things meet: under cars, along walls, in corners.'],
    ['bloom', 'Bloom', 'How far bright lights glow, most of all at night.', 0, 1.6, .05],
    ['grain', 'Film grain and vignette', 'A light grain and darker edges, as in a film.'],
    ['estimatedBuildings', 'Estimated buildings', 'Fills the gaps in the map with houses. Seen as new areas load.'],
  ]],
  camera: ['Camera', [
    ['sensitivity', 'Look sensitivity', 'How fast the view turns with the mouse or your finger.', .3, 2.2, .05],
    ['shake', 'Camera motion', 'Sway and shake from speed, bumps and crashes.', 0, 1, .05],
  ]],
  sound: ['Sound', [
    ['sound', 'Sound', 'Engines, horns, people and the river.'],
    ['volume', 'Volume', 'Everything at once.', 0, 1, .02],
  ]],
  account: ['Account', []],   // filled by accountRows
};
const CONTROLS = {
  driving: ['Driving', [['W S', 'Gas, brake and reverse'], ['A D', 'Steer'], ['Space', 'Hand brake'], ['F', 'Get out'], ['H', 'Horn'], ['Q E', 'Indicators'],
    ['X', 'Hazard lights'], ['R', 'Put the vehicle back on the road'], ['K', 'Repair']]],
  foot: ['On foot', [['W A S D', 'Walk'], ['Shift', 'Sprint'], ['Alt', 'Jog'], ['Ctrl', 'Crouch'], ['Space', 'Jump'], ['F', 'Get in or take a vehicle'],
    ['E', 'Punch'], ['1 – 6', 'Gestures'], ['K', 'First aid']]],
  general: ['General', [['Mouse', 'Look around'], ['C', 'Change camera'], ['V', 'First person'], ['M', 'Map'], ['G', 'Time and weather panel'], ['T', 'Day, sunset, night'],
    ['Y', 'Weather'], ['N', 'Sound on or off'], ['Tab', 'Show the keys while playing'],
    ...(fullscreen.available ? [['Alt + Enter', 'Fullscreen or window']] : [])]],
  gamepad: ['Gamepad', [['Left stick', 'Steer or walk'], ['RT', 'Gas'], ['LT', 'Brake and reverse'], ['X', 'Get in or out'], ['A', 'Jump'], ['Start', 'Pause']]],
};
const TOUCH_CONTROLS = { touch: ['Touch', [
  ['Wheel', 'Hold to drive, turn to steer'], ['Brake', 'Brake and reverse'], ['Hand brake', 'Slide, or hold on a slope'],
  ['← △ →', 'Indicators and hazard lights'], ['Get in / out', 'Enter or leave a vehicle'], ['Move', 'Walk, push to the edge to run'],
  ['Jump', 'Also Punch and Crouch on foot'], ['Drag', 'Look around'], ['Camera', 'Change view'], ['Map', 'Tap the round map'],
  ['Dot by the clock', 'Time and weather'],
]] };

const settingRow = ([key, name, about, min, max, step]) => `<label class="row" data-about="${about}"><span>${name}</span>${step
  ? `<input type="range" min="${min}" max="${max}" step="${step}" data-key="${key}"><output></output>`
  : `<span class="switch"><input type="checkbox" data-key="${key}"><i aria-hidden="true">Off</i><i aria-hidden="true">On</i></span>`}</label>`;
const presetRow = `<div class="row" data-about=""><span>Quality</span><div class="seg" role="group" aria-label="Graphics preset">${
  PRESETS.map(([value, label]) => `<button data-value="${value}">${label}</button>`).join('')}</div></div>`;
const keyRow = ([keys, action]) => `<div class="row"><span>${action}</span><span class="caps">${
  (/^[A-Z ]+$/.test(keys) ? keys.split(' ') : [keys]).map((key) => `<kbd>${key}</kbd>`).join('')}</span></div>`;
const tabs = (pages) => Object.entries(pages).map(([id, [name]]) => `<button data-tab="${id}">${name}</button>`).join('');

export function createMenu({ settings, save, apply, quality, automaticQuality = quality, laptop = false, actions, onToggle }) {
  const root = document.createElement('div');
  root.id = 'pause'; root.className = 'hidden'; root.tabIndex = -1;
  root.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Paused">
      <header><button class="back" data-act="back" aria-label="Back"></button><h2>Paused</h2><p class="when"></p></header>
      <nav data-for="home">
        <button data-act="resume">Resume</button>
        <button data-act="map">Map</button>
        <button data-act="progress">Progress &amp; Garage</button>
        <button data-act="settings">Settings</button>
        <button data-act="controls">Controls</button>
        <button data-act="reset">Reset to road</button>
        <button data-act="feedback">Feedback</button>
        <button data-act="leave">Main menu</button>
        <button data-act="exit">Exit game</button>
      </nav>
      <nav data-for="settings">${tabs(SETTINGS)}</nav>
      <nav data-for="controls"></nav>
      <nav data-for="feedback">${tabs(KINDS)}</nav>
      <nav data-for="leave">
        <button data-act="back">Stay in the city</button>
        <button data-act="restart">Go to main menu</button>
      </nav>
      <nav data-for="exit">
        <button data-act="back">Back to the game</button>
        <button data-act="restart">Main menu</button>
      </nav>
      <section class="pane" data-pane="settings">
        ${Object.entries(SETTINGS).map(([id, [, rows]]) => `<div class="rows" data-tab="${id}">${id === 'graphics' ? presetRow : ''}${rows.map(settingRow).join('')}</div>`).join('')}
        <p class="about" data-note></p>
      </section>
      <section class="pane" data-pane="controls"></section>
      <section class="pane" data-pane="feedback">
        <div class="rows">
          <label class="row" data-about=""><textarea maxlength="2000" aria-label="Your message"></textarea></label>
          <label class="row" data-about=""><input type="text" maxlength="120" autocomplete="off" placeholder="Email or phone, only if you want an answer" aria-label="Email or phone, optional"></label>
          <button class="row apply" data-act="send" data-about=""><span>Send</span></button>
        </div>
        <p class="about" role="status"></p>
      </section>
      <section class="pane" data-pane="exit"><p role="status"></p></section>
      <div class="here"><strong></strong><span></span></div>
      <footer><p class="hints"></p><a class="legal" href="./legal.html" target="_blank" rel="noopener">Legal notice and credits</a></footer>
    </div>`;
  document.body.append(root);
  const $ = (selector) => root.querySelector(selector), all = (selector) => [...root.querySelectorAll(selector)];
  const note = $('[data-note]'), graphics = $('.rows[data-tab="graphics"]'), heading = $('h2');
  const shown = (el) => !el.disabled && el.getClientRects().length > 0;
  let open = false, title = false, page = 'home', device = 'keys';
  const nav = () => $(`nav[data-for="${page}"]`), pane = () => $(`.pane[data-pane="${page}"]`);

  // ---------- settings ----------
  let chosePreset = false, requestedLaptop = laptop;
  const presetName = (value) => PRESETS.find(([id]) => id === value)?.[1] ?? value;
  function sync() {
    for (const input of all('input[data-key]')) {
      const value = settings[input.dataset.key];
      if (input.type === 'checkbox') { input.checked = !!value; continue; }
      input.value = value;
      input.style.setProperty('--at', (input.value - input.min) / (input.max - input.min));
      input.nextElementSibling.textContent = percent(input.value);
    }
    for (const button of all('.seg button')) {
      const on = button.dataset.value === settings.quality;
      button.classList.toggle('on', on); button.setAttribute('aria-pressed', on);
    }
    const chosen = settings.quality, target = chosen === 'auto' ? (chosePreset ? automaticQuality : quality) : chosen;
    const laptopSwitch = $('[data-key="laptop"]');
    laptopSwitch.checked = requestedLaptop;
    laptopSwitch.disabled = target !== 'balanced' && target !== 'performance' && target !== 'low';
    $('[data-key="ao"]').disabled = quality === 'low';
    const differs = target !== quality || (!laptopSwitch.disabled && laptopSwitch.checked !== laptop);
    const reload = $('[data-act="reload"]');
    if (differs && !reload) graphics.insertAdjacentHTML('beforeend', '<button class="row apply" data-act="reload" data-about="The city loads again with the new setting."><span>Reload to apply</span></button>');
    else if (!differs) reload?.remove();
    $('.seg').parentElement.dataset.about = NOTES[chosen] + (chosen === 'auto' && !differs ? ` Now using ${presetName(quality)}.` : '');
    describe();
  }
  // ---------- account ----------
  let sure = false, trouble = '';
  function accountRows() {
    const rows = $('.rows[data-tab="account"]'), at = document.activeElement?.closest?.('.rows') === rows ? document.activeElement.dataset.act : null;
    const about = trouble || (account.player ? 'Your progress is saved to your account and follows you to any computer.' : 'Keeps your progress and brings it to any computer.');
    const word = (act, text, more = about) => `<button class="row" data-act="${act}" data-about="${more}"><span>${text}</span></button>`;
    rows.innerHTML = account.player
      ? '<div class="row"><span>Signed in with Google</span><b></b></div>' + word('signOut', 'Sign out') +
        word('forget', sure ? 'Delete it for good' : 'Delete account', trouble || 'Deletes your account and the progress saved with it. This cannot be undone.')
      : word('signIn', 'Continue with Google');
    if (account.player) rows.querySelector('b').textContent = account.player.name;
    $('nav [data-tab="account"]').hidden = !account.available;
    if (at) (rows.querySelector(`[data-act="${at}"]`) ?? rows.querySelector('button')).focus();
  }
  account.onChange(accountRows);
  async function accountAct(act) {
    const inGame = !title;
    trouble = '';
    if (act === 'signIn') return account.signIn(inGame);
    if (act === 'forget' && !sure) { sure = true; return accountRows(); }
    sure = false;
    if (!await (act === 'forget' ? account.remove(inGame) : account.signOut(inGame))) trouble = 'No connection. Try again in a moment.';
    accountRows(); describe();
  }
  // ---------- feedback ----------
  let kind = 'bug', sending = false;
  const told = (text = 'Sent along: your place in the city, vehicle, frame rate, graphics, browser and game version. Please leave out passwords and other private things.') => {
    $('[data-pane="feedback"] .about').textContent = text;
  };
  async function send() {
    const message = $('textarea'), contact = $('.pane input[type="text"]');
    if (sending) return;
    if (message.value.trim().length < 5) { told('Write a few words first.'); message.focus(); return; }
    sending = true; told('Sending');
    const problem = await sendFeedback({ kind, message: message.value.trim(), contact: contact.value.trim(), info: actions.report?.() ?? {} });
    sending = false;
    if (problem) { told(problem); return; }
    message.value = '';
    told('Thank you! Your feedback has arrived.');
  }
  let row = null;
  const describe = () => { note.textContent = (row?.isConnected ? row : $('.row[data-about]')).dataset.about; };

  // ---------- pages ----------
  function tab(id) {
    for (const button of nav().children) button.toggleAttribute('aria-current', button.dataset.tab === id);
    if (page === 'feedback') { kind = id; $('textarea').placeholder = KINDS[id][1]; return; }
    for (const rows of pane().querySelectorAll('.rows')) rows.hidden = rows.dataset.tab !== id;
    pane().scrollTop = 0;
    row = pane().querySelector('.rows:not([hidden]) [data-about]');
    if (page === 'settings') describe();
  }
  function hints() {
    const keys = device === 'pad' ? ['D-pad', 'A', 'B'] : ['↑ ↓', 'Enter', 'Esc'];
    const out = page !== 'home' && page !== 'exit' && !title ? 'Back' : title ? 'Close' : 'Resume';
    $('.hints').innerHTML = [[keys[0], 'Move'], ...(page === 'settings' ? [[device === 'pad' ? 'D-pad' : '← →', 'Change']] : []), ...(page === 'controls' ? [] : [[keys[1], 'Select']]), [keys[2], out]]
      .map(([key, text]) => `<span>${key.split(' ').map((cap) => `<kbd>${cap}</kbd>`).join('')}${text}</span>`).join('');
  }
  const TITLES = { home: 'Paused', feedback: 'Feedback', settings: 'Settings', controls: 'Controls', leave: 'Leave the city?', exit: 'See you soon' };
  function show(next, focus = null) {
    page = root.dataset.page = next;
    heading.textContent = TITLES[page]; $('.sheet').setAttribute('aria-label', TITLES[page]);
    if (page === 'controls') {
      // built when shown: a hybrid device becomes a touch device on its first touch
      const pages = document.body.classList.contains('touch') ? TOUCH_CONTROLS : CONTROLS;
      nav().innerHTML = tabs(pages);
      pane().innerHTML = Object.entries(pages).map(([id, [, rows]]) => `<div class="rows" data-tab="${id}">${rows.map(keyRow).join('')}</div>`).join('');
    }
    if (page === 'feedback') told();
    if (pane() && page !== 'exit') tab(nav().firstElementChild.dataset.tab);
    hints();
    (focus && shown(focus) ? focus : first()).focus({ preventScroll: true });
  }
  const first = () => [...nav().children].find(shown);
  // A page may close only a tab that a script opened, or an installed game its own window: everywhere else the last
  // step is the player's, and with the screen filled there is no tab to be seen.
  function exit() {
    const kept = actions.exit();
    $('[data-pane="exit"] p').textContent = kept ? 'Your game is saved. You can close this tab now.'
      : 'This browser keeps no saves, so this game ends when you close the tab.';
    show('exit');
    fullscreen.leave();
    if (kept) window.close();
  }
  function back() {
    const from = page;
    if (title || page === 'home' || page === 'exit') toggle(false); else show('home', $(`nav[data-for="home"] [data-act="${from}"]`));
  }
  // fromTitle: the page to open there, with the way back to the title
  function toggle(next = !open, fromTitle = false) {
    if (next === open) return open;
    open = next; root.classList.toggle('hidden', !open);
    if (open) {
      title = !!fromTitle; root.classList.toggle('title', title);
      $('[data-act="progress"]').hidden = !actions.canProgress?.();
      $('nav [data-act="feedback"]').hidden = !account.online;
      $('[data-act="reset"]').hidden = actions.canReset?.() === false;
      const now = title ? null : actions.status?.();
      $('.here strong').textContent = now?.place ?? ''; $('.here span').textContent = now?.vehicle ?? '';
      $('.when').textContent = now?.time ?? '';
      sync(); sure = false; trouble = ''; accountRows();
      if (document.pointerLockElement) document.exitPointerLock?.();
      show(title ? (fromTitle === 'feedback' ? 'feedback' : 'settings') : 'home');
    } else if (root.contains(document.activeElement)) document.activeElement.blur();   // a hidden button would still take the next key
    onToggle?.(open);
    return open;
  }

  // ---------- input ----------
  root.addEventListener('input', (event) => {
    const input = event.target.closest('input[data-key]'); if (!input) return;
    settings[input.dataset.key] = input.type === 'checkbox' ? input.checked : Number(input.value);
    if (input.dataset.key === 'fullscreen') { fullscreen.choose(input.checked); return; }
    if (input.dataset.key === 'laptop') requestedLaptop = input.checked; else apply(settings);
    save(); sync();
  });
  root.addEventListener('click', (event) => {
    const preset = event.target.closest('.seg button');
    if (preset) { chosePreset = true; settings.quality = preset.dataset.value; save(); sync(); return; }
    const chosen = event.target.closest('nav [data-tab]');
    // Enter goes on into the list; the mouse is on its way there anyway
    if (chosen) { tab(chosen.dataset.tab); if (!event.detail) enter(); return; }
    const act = event.target.closest('[data-act]')?.dataset.act;
    if (act === 'resume') toggle(false);
    else if (act === 'back') back();
    else if (act === 'settings' || act === 'controls' || act === 'leave' || act === 'feedback') show(act);
    else if (act === 'send') send();
    else if (act === 'map' || act === 'progress') { toggle(false); actions[act](); }
    else if (act === 'reset') { actions.reset(); toggle(false); }
    else if (act === 'restart') actions.restart();
    else if (act === 'exit') exit();
    else if (act === 'reload') actions.reload(chosePreset);
    else if (act === 'signIn' || act === 'signOut' || act === 'forget') accountAct(act);
  });
  root.addEventListener('focusin', (event) => {
    row = event.target.closest('[data-about]') || row; if (page === 'settings') describe();
    // the list keeps the bar on the last word while the focus is among the settings
    const word = event.target.closest('nav button');
    if (word) for (const button of nav().children) button.classList.toggle('at', button === word);
  });
  // the mouse takes the focus with it, but only when it really moves
  root.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse' || event.buttons || !(event.movementX || event.movementY)) return;
    use('keys');
    if (page === 'feedback') return;   // the text keeps the keyboard
    const over = event.target.closest('nav button:not([data-tab]), .row[data-about]');
    if (!over || over.contains(document.activeElement)) return;
    target(over)?.focus({ preventScroll: true });
  });
  const use = (next) => { if (device !== next) { device = next; hints(); } };
  const target = (el) => el.matches('button') ? el : el.querySelector('.seg .on, input:enabled, textarea');
  const rows = () => [...pane().querySelectorAll('.rows:not([hidden]) [data-about]')].filter((el) => shown(el) && target(el));
  function enter() { const to = pane() && rows()[0]; if (to) target(to).focus(); }
  function step(list, from, by) { return list[from < 0 ? 0 : (from + by + list.length) % list.length]; }
  // returns false when the browser should handle the key itself
  function press(key) {
    const at = document.activeElement, inPane = !!pane()?.contains(at);
    if (key === 'back') { if (inPane && !title) nav().querySelector('[aria-current]').focus(); else back(); return true; }
    if (key === 'up' || key === 'down') {
      const by = key === 'up' ? -1 : 1;
      if (inPane) {
        const list = rows(), to = target(step(list, list.indexOf(at.closest('[data-about]')), by));
        to.focus(); to.closest('.row').scrollIntoView({ block: 'nearest' });
      } else {
        const list = [...nav().children].filter(shown), to = step(list, list.indexOf(at), by);
        to.focus(); to.scrollIntoView({ block: 'nearest', inline: 'nearest' }); if (to.dataset.tab) tab(to.dataset.tab);
      }
      return true;
    }
    if (key === 'left' || key === 'right') {
      const by = key === 'left' ? -1 : 1;
      if (!inPane) { if (by > 0 && (page === 'settings' || page === 'feedback')) enter(); return true; }
      if (at.type === 'checkbox') { if (at.checked !== by > 0) at.click(); }
      else if (at.type === 'range') {
        at.value = Number(at.value) + by * Math.max(at.step, (at.max - at.min) / 20);
        at.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (at.closest('.seg')) { const to = by < 0 ? at.previousElementSibling : at.nextElementSibling; to?.focus(); to?.click(); }
      return true;
    }
    if (key === 'select') { if (at.matches?.('#pause :is(button, input[type="checkbox"])')) at.click(); return true; }
    return false;
  }
  const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Escape: 'back', Enter: 'select' };
  // keys typed in the menu stay in the menu
  root.addEventListener('keydown', (event) => {
    event.stopPropagation(); use('keys');
    // letters and arrows belong to the text; Esc still goes back
    if (event.target.matches('textarea, input[type="text"]') && event.code !== 'Escape') return;
    const key = KEYS[event.code];
    if (!key || event.metaKey || event.ctrlKey || event.altKey || event.target.matches('a') && key === 'select') return;
    event.preventDefault();
    if (event.repeat && (key === 'back' || key === 'select')) return;
    press(key);
  });
  root.addEventListener('keyup', (event) => event.stopPropagation());

  // the gamepad: a held direction repeats
  let held = null, again = 0;
  function pad(state, now = performance.now()) {
    const down = (i) => state?.buttons[i]?.pressed, x = state?.axes[0] ?? 0, y = state?.axes[1] ?? 0;
    const key = !state ? null : down(0) ? 'select' : down(1) ? 'back' : down(12) || y < -.6 ? 'up' : down(13) || y > .6 ? 'down' : down(14) || x < -.6 ? 'left' : down(15) || x > .6 ? 'right' : null;
    // a button held since before the menu opened is not a choice
    if (!open) { held = key; again = Infinity; return; }
    if (key === held && (!key || now < again || key === 'select' || key === 'back')) return;
    again = now + (key === held ? 90 : 380); held = key;
    if (key) { use('pad'); press(key); }
  }

  trapFocus(root, () => open);
  return { toggle, back, pad, get open() { return open; } };
}
