// On-screen controls for phones and tablets, plus the first touch on hybrid devices. They feed the same input
// the keyboard and gamepad do: main.js reads touch.state every tick and receives one-shot presses
// through `press(code)` with the key code the action already has (KeyF, KeyC, ...).
//
// Left thumb: hold the wheel to drive, or use a floating stick to walk.
// Right thumb: brakes or on-foot actions.
// Dragging anywhere else looks around, which main.js already handles for any pointer.
import { viewportPoint } from '../core/game-viewport.js';

const STICK = 62;   // px the thumb travels for full deflection

const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${path}"/></svg>`;
const ICONS = {
  left: icon('M2 12 12 3v5h10v8H12v5Z'), right: icon('M22 12 12 3v5H2v8h10v5Z'), hazard: icon('M12 2.5 23 21.5H1ZM12 7.4 5.2 19.2h13.6Z'),
  camera: icon('M8.6 4.5h6.8L17 7h3.5A1.5 1.5 0 0 1 22 8.5V18a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 18V8.5A1.5 1.5 0 0 1 3.5 7H7ZM12 8.7a4.3 4.3 0 1 0 0 8.6 4.3 4.3 0 0 0 0-8.6Zm0 2a2.3 2.3 0 1 1 0 4.6 2.3 2.3 0 0 1 0-4.6Z'),
  horn: icon('M2 9.5h3.5L14 4.5v15l-8.5-5H2ZM16.5 8.2a5 5 0 0 1 0 7.6l-1.2-1.5a3 3 0 0 0 0-4.6ZM19 5.2a9 9 0 0 1 0 13.6l-1.3-1.5a7 7 0 0 0 0-10.6Z'),
  pause: icon('M6 4h4.2v16H6ZM13.8 4H18v16h-4.2Z'),
};

export function createTouch({ enabled, press, onFirstTouch }) {
  const state = { active: false, x: 0, y: 0, gas: 0, brake: 0, hand: false, crouch: false };
  let root = null, mode = 'car', stick = null, knob = null, base = null, visible = false, labels = {};
  const held = new Map();
  let wheel, grip;
  function throttle() {
    state.gas = grip && !state.brake && !state.hand ? 1 : 0;
  }
  function releaseWheel(event) {
    if (!grip || (event && event.pointerId !== grip.id)) return;
    grip = null;
    state.x = 0;
    throttle();
    wheel.classList.remove('engaged');
    wheel.firstElementChild.style.transform = '';
  }
  function reset() {
    releaseWheel();
    stick = null;
    state.x = state.y = state.gas = state.brake = 0;
    state.hand = false;
    base?.classList.add('hidden');
    for (const button of held.keys()) button.classList.remove('down');
    held.clear();
  }

  function build() {
    root = document.createElement('div');
    root.id = 'touch';
    root.classList.toggle('hidden', !visible);
    root.innerHTML = `
      <button type="button" class="wheel" aria-label="Hold to drive, turn to steer">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="51" fill="#10172044" stroke="#ced5da" stroke-width="16"/>
          <circle cx="60" cy="60" r="51" fill="none" stroke="#171d25" stroke-width="13"/>
          <path d="M10 48L46 50H74L110 48V58L75 67L66 110H54L45 67L10 58Z" fill="#abb4bb" stroke="#202833" stroke-width="3"/>
          <circle cx="60" cy="60" r="20" fill="#19212c" stroke="#707882" stroke-width="2"/>
          <path d="M60 2V16" stroke="#7fd6ff" stroke-width="6"/>
        </svg>
        <span>Hold</span>
      </button>
      <div class="zone"><span>Move</span></div>
      <div class="base hidden"><i></i></div>
      <div class="pedals">
        <button data-hold="hand" class="small">Brake<br>hand</button>
        <button data-hold="brake" class="mid">Brake</button>
        <button data-hold="jump" class="big">Jump</button>
      </div>
      <div class="signals" role="group" aria-label="Turn signals">
        <button type="button" data-tap="KeyQ" aria-label="Left indicator">${ICONS.left}</button>
        <button type="button" data-tap="KeyX" aria-label="Hazard lights">${ICONS.hazard}</button>
        <button type="button" data-tap="KeyE" aria-label="Right indicator">${ICONS.right}</button>
      </div>
      <div class="taps">
        <button data-tap="KeyF">Get out</button>
        <button data-tap="KeyC" aria-label="Change camera">${ICONS.camera}</button>
        <button data-tap="KeyH" aria-label="Horn">${ICONS.horn}</button>
        <button data-tap="Pause" aria-label="Pause">${ICONS.pause}</button>
      </div>`;
    document.body.append(root);
    document.body.classList.add('touch');
    base = root.querySelector('.base'); knob = base.firstElementChild;
    labels = { use: root.querySelector('[data-tap="KeyF"]'), jump: root.querySelector('[data-hold="jump"]'), brake: root.querySelector('[data-hold="brake"]'), hand: root.querySelector('[data-hold="hand"]') };
    wheel = root.querySelector('.wheel');
    wheel.addEventListener('pointerdown', event => {
      if (grip || mode === 'foot') return;
      event.preventDefault();
      wheel.setPointerCapture(event.pointerId);
      const rect = wheel.getBoundingClientRect();
      const center = viewportPoint({ clientX: rect.left + rect.width / 2, clientY: rect.top + rect.height / 2 });
      const { x, y } = viewportPoint(event);
      const dx = x - center.x, dy = y - center.y;
      grip = { id: event.pointerId, center, start: x, radius: rect.width / 2, turn: 0,
        hub: Math.hypot(dx, dy) < rect.width * .29, angle: Math.atan2(dy, dx) };
      wheel.classList.add('engaged');
      throttle();
    });
    wheel.addEventListener('pointermove', event => {
      if (event.pointerId !== grip?.id) return;
      const { x, y } = viewportPoint(event);
      const lock = Math.PI * .58;
      if (grip.hub) grip.turn = (x - grip.start) / (grip.radius * .9) * lock;
      else {
        const dx = x - grip.center.x, dy = y - grip.center.y;
        if (Math.hypot(dx, dy) < grip.radius * .24) { grip.angle = null; return; }
        const angle = Math.atan2(dy, dx);
        if (grip.angle !== null) {
          const delta = angle - grip.angle;
          grip.turn += Math.atan2(Math.sin(delta), Math.cos(delta));
        }
        grip.angle = angle;
      }
      grip.turn = Math.max(-lock, Math.min(lock, grip.turn));
      state.x = Math.abs(grip.turn) < .04 ? 0 : grip.turn / lock;
      wheel.firstElementChild.style.transform = `rotate(${state.x * lock}rad)`;
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) wheel.addEventListener(type, releaseWheel);
    addEventListener('blur', reset);
    document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); });
    relabel();

    const zone = root.querySelector('.zone');
    zone.addEventListener('pointerdown', (event) => {
      if (stick) return;
      zone.setPointerCapture(event.pointerId);
      const p = viewportPoint(event);
      stick = { id: event.pointerId, x: p.x, y: p.y };
      base.classList.remove('hidden'); base.style.left = p.x + 'px'; base.style.top = p.y + 'px';
      knob.style.transform = '';
    });
    zone.addEventListener('pointermove', (event) => {
      if (!stick || event.pointerId !== stick.id) return;
      const p = viewportPoint(event);
      let dx = (p.x - stick.x) / STICK, dy = (p.y - stick.y) / STICK;
      const length = Math.hypot(dx, dy);
      if (length > 1) { dx /= length; dy /= length; }
      state.x = dx; state.y = dy;
      knob.style.transform = `translate(${dx * STICK}px, ${dy * STICK}px)`;
    });
    const release = (event) => {
      if (!stick || event.pointerId !== stick.id) return;
      stick = null; state.x = state.y = 0; base.classList.add('hidden');
    };
    zone.addEventListener('pointerup', release); zone.addEventListener('pointercancel', release);
    zone.addEventListener('lostpointercapture', release);

    for (const button of root.querySelectorAll('[data-hold]')) {
      const key = button.dataset.hold;
      const set = (down) => (event) => {
        event.preventDefault();
        if (down) {
          if (held.has(button)) return;
          button.setPointerCapture(event.pointerId);
          held.set(button, event.pointerId);
        } else {
          if (held.get(button) !== event.pointerId) return;
          held.delete(button);
        }
        button.classList.toggle('down', down);
        // on foot the pedals are one-shot actions
        if (mode === 'foot') { if (down) { if (key === 'hand') state.crouch = !state.crouch; else press(key === 'jump' ? 'Space' : 'KeyE'); } return; }
        state[key] = key === 'hand' ? down : down ? 1 : 0;
        throttle();
      };
      button.addEventListener('pointerdown', set(true));
      button.addEventListener('pointerup', set(false)); button.addEventListener('pointercancel', set(false));
      button.addEventListener('lostpointercapture', set(false));
    }
    for (const button of root.querySelectorAll('[data-tap]')) button.addEventListener('pointerdown', (event) => { event.preventDefault(); press(button.dataset.tap); });
    root.addEventListener('contextmenu', (event) => event.preventDefault());
  }
  function relabel() {
    if (!root) return;
    root.querySelector('.signals').hidden = mode === 'foot';
    root.classList.toggle('driving', mode !== 'foot');
    root.querySelector('.zone').hidden = labels.jump.hidden = mode !== 'foot';
    wheel.hidden = mode === 'foot';
    root.querySelector('[data-tap="KeyF"]').textContent = mode === 'foot' ? 'Get in' : 'Get out';
    labels.brake.textContent = mode === 'foot' ? 'Punch' : 'Brake';
    labels.hand.innerHTML = mode === 'foot' ? 'Crouch' : 'Hand<br>brake';
  }

  function activate() {
    if (state.active) return;
    state.active = true; build(); onFirstTouch?.();
  }
  if (enabled) activate();
  else addEventListener('touchstart', activate, { passive: true, once: true });

  return {
    state,
    reset,
    setDriveIn(seated) {
      if (root && labels.use.hidden !== seated) labels.use.hidden = seated;
    },
    setMode(next) { if (next !== mode) { reset(); mode = next; state.crouch = false; relabel(); } },
    // what the two on-foot buttons do right now, when it is not the usual thing
    setActions(use, jump) {
      if (!root || mode !== 'foot') return;
      const a = use || 'Get in', b = jump || 'Jump';
      if (labels.use.textContent !== a) labels.use.textContent = a;
      if (labels.jump.textContent !== b) labels.jump.textContent = b;
    },
    show(value) { visible = value; root?.classList.toggle('hidden', !visible); if (!visible) reset(); },
  };
}
