import { DrivetrainSound, powertrain } from '../audio/powertrains.js';

// The instruments of the HUD: the bars of health and engine, and the dial of whatever is being driven. The dial is
// drawn in fixed units and scaled to the size the page gives it.
const RAD = Math.PI / 180, TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const toward = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));

// A canvas that follows its CSS size and the density of the screen. Returns its width in pixels, or 0 while hidden.
// The size comes from an observer: asking the page for it in every drawing makes the browser lay the HUD out again.
function follow(canvas) {
  canvas.size = canvas.clientWidth;
  new ResizeObserver(([entry]) => { canvas.size = entry.contentRect.width; }).observe(canvas);
}
function fit(canvas) {
  const density = Math.min(2, window.devicePixelRatio || 1), px = Math.round(canvas.size * density);
  if (!px) return 0;
  if (canvas.width !== px) { canvas.width = canvas.height = px; canvas.fresh = true; }
  return px;
}

const HEART = 'M12 21C5 15.4 2 12 2 7.9 2 5 4.2 3 6.8 3 8.9 3 10.9 4.1 12 6c1.1-1.9 3.1-3 5.2-3C19.8 3 22 5 22 7.9 22 12 19 15.4 12 21Z';
const MOTOR = 'M7 4h7v2h-2.3v2H15l2 2.3h2V8.5h3v9h-3v-1.8h-1.6L15 19H8.5L6 16.5H4.2V19H2v-8.5h2.2V13H6v-3l2-2h1.3V6H7Z';

// Health, and the engine of the car being driven, as two bars in the top corner. What was just lost stays pale for a
// moment, then runs out. Words appear only when there is something to say.
export class Vitals {
  constructor(root) {
    const row = (kind, icon) => `<div class="vital" data-kind="${kind}"><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icon}"/></svg><p><i></i><i></i></p></div>`;
    root.insertAdjacentHTML('afterbegin', row('health', HEART) + row('engine', MOTOR));
    this.rows = [...root.querySelectorAll('.vital')].map((el) => { const [was, now] = el.querySelectorAll('i'); return { el, label: el.querySelector('span'), was, now, value: 100, tail: 100, hold: 0, text: '', shown: '' }; });
    this.rows.forEach(({ el }) => { el.setAttribute('role', 'meter'); el.setAttribute('aria-label', el.dataset.kind === 'health' ? 'Health' : 'Engine'); });
  }
  show(index, on) { const { el } = this.rows[index]; if (el.hidden === on) { el.hidden = !on; this.rows[index].tail = 0; } }
  set(index, value, text = '') {
    const row = this.rows[index];
    if (value < row.value - .4) row.hold = .55;
    row.value = value;
    if (row.text !== text) { row.text = text; row.label.textContent = text; }
  }
  update(dt) {
    for (const row of this.rows) {
      if (row.tail <= row.value) row.tail = row.value;
      else if (row.hold > 0) row.hold -= dt; else row.tail = Math.max(row.value, row.tail - dt * 55);
      const now = Math.ceil(row.value), was = Math.ceil(row.tail), key = now + ':' + was;
      if (key === row.shown) continue;
      row.shown = key; row.now.style.width = now + '%'; row.was.style.width = was + '%';
      row.el.dataset.level = now <= 25 ? 'low' : now <= 55 ? 'half' : ''; row.el.setAttribute('aria-valuenow', now);
    }
  }
}

// ---------- the dial ----------
const FROM = 135, SWEEP = 270;
// What the scale of this vehicle reads: thousands of revs with its own red zone, or the power drawn from a battery.
function scaleOf(p) {
  if (!p.cylinders) return { electric: true, max: 100, red: Infinity, step: 20, unit: '% POWER' };
  // buses and trucks turn slowly: their scale is finer
  if (p.limit < 2900) return { max: Math.ceil(p.limit * 1.22 / 500) * 500, red: p.limit * .95, step: 500, per: 100, unit: 'RPM ×100' };
  const max = Math.ceil(p.limit * 1.22 / 1000) * 1000, wide = max > 9000;
  return { max: wide ? Math.ceil(max / 2000) * 2000 : max, red: p.recording === 'fortuner-diesel' ? 3400 : p.limit * .95, step: wide ? 2000 : 1000, unit: 'RPM ×1000' };
}

export class Dial {
  constructor(root) {
    this.root = root; this.canvas = root.querySelector('canvas'); this.g = this.canvas.getContext('2d'); follow(this.canvas);
    this.gearEl = root.querySelector('#gear'); this.lamps = Object.fromEntries([...root.querySelectorAll('[data-lamp]')].map((el) => [el.dataset.lamp, el]));
    this.face = document.createElement('canvas'); this.drive = new DrivetrainSound(); this.needle = this.aim = 0; this.drawn = -1; this.key = '';
  }
  lamp(name, on) { const el = this.lamps[name]; if (el && el._on !== on) { el._on = on; el.classList.toggle('on', on); } }

  update(dt, car, engine, wait) {
    const p = powertrain(car);
    if (this.car !== car) { this.car = car; this.scale = scaleOf(p); this.drive = new DrivetrainSound(); this.key = ''; this.needle = this.aim = 0; }
    const dead = engine === 'disabled' || engine === 'fire', d = this.drive.update(car, p, dt), scale = this.scale;
    const reading = dead ? 0 : scale.electric ? 100 * clamp(d.load * (d.speed > .4 || car.pedal > .1 ? 1 : 0)) : d.rpm;
    // eased twice, so that the hand also starts softly when a gear changes; a dead engine lets it sink
    const rate = scale.electric ? 14 : 24;
    this.aim = dead ? 0 : toward(this.aim, clamp(reading / scale.max), rate, dt);
    this.needle = toward(this.needle, this.aim, dead ? 2.5 : rate, dt);
    // two and three wheelers have no parking lock
    const still = d.speed < .3, park = car.handbrake && car.type !== 'bike' && car.type !== 'auto';
    const gear = dead ? 'N' : car.reversing || d.reverse ? 'R' : still && car.pedal < .05 ? (park ? 'P' : 'N') : scale.electric || p.ratios === 'cvt' ? 'D' : String(d.gear + 1);
    if (this.gearEl._text !== gear) { this.gearEl._text = gear; this.gearEl.textContent = gear; this.gearEl.dataset.gear = gear; }
    const side = car.hazard ? 2 : car.indicator?.side || 0, lit = side !== 0 && ((performance.now() / 1000 - (car.indicator?.since || 0)) * 1.5 % 1) < .5;
    this.lamp('left', lit && side > 0); this.lamp('right', lit && (side < 0 || side === 2));
    this.lamp('engine', engine !== 'ok' || (car.condition?.health ?? 100) <= 55); this.lamp('brake', Boolean(car.handbrake));

    const now = performance.now();
    if (now - this.drawn < wait) return;
    const px = fit(this.canvas);
    if (!px) return;
    const key = px + ':' + Math.round(this.needle * 900);
    if (key === this.key && !this.canvas.fresh) return;
    if (this.canvas.fresh || this.faceOf !== scale) { this.faceOf = scale; this.drawFace(px); }
    this.key = key; this.canvas.fresh = false; this.drawn = now;
    this.draw(px);
  }

  drawFace(px) {
    const face = this.face, g = face.getContext('2d'), { max, red, step, unit, electric, per = electric ? 1 : 1000 } = this.scale, k = px / 220, small = this.canvas.size < 130;
    face.width = face.height = px; g.setTransform(k, 0, 0, k, px / 2, px / 2);
    const at = (v) => (FROM + SWEEP * v / max) * RAD;
    // smoked glass, darkest in the middle where the figures are
    let shade = g.createRadialGradient(0, -18, 8, 0, 0, 106);
    shade.addColorStop(0, 'rgba(6,10,14,.86)'); shade.addColorStop(.62, 'rgba(8,13,18,.74)'); shade.addColorStop(.93, 'rgba(10,17,24,.60)'); shade.addColorStop(1, 'rgba(3,6,9,.86)');
    g.beginPath(); g.arc(0, 0, 106, 0, TAU); g.fillStyle = shade; g.fill();
    // a turned metal rim, lit from above
    shade = g.createLinearGradient(0, -107, 0, 107);
    shade.addColorStop(0, '#eef4f8'); shade.addColorStop(.28, '#8b98a3'); shade.addColorStop(.55, '#39434c'); shade.addColorStop(.8, '#77838d'); shade.addColorStop(1, '#c4ced6');
    g.beginPath(); g.arc(0, 0, 106, 0, TAU); g.lineWidth = small ? 4 : 2.4; g.strokeStyle = shade; g.stroke();
    g.beginPath(); g.arc(0, 0, 102.6, 0, TAU); g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke();
    // the scale
    const rim = small ? 90 : 95;
    g.beginPath(); g.arc(0, 0, rim, at(0), at(Math.min(red, max))); g.lineWidth = small ? 9 : 3; g.strokeStyle = 'rgba(255,255,255,.24)'; g.stroke();
    if (red < max) { g.beginPath(); g.arc(0, 0, rim, at(red), at(max)); g.lineWidth = small ? 9 : 6; g.strokeStyle = '#f2382c'; g.stroke(); }
    if (small) return;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const fine = step / 5;
    for (let i = 0; i <= Math.round(max / fine); i++) {
      const v = i * fine, major = i % 5 === 0, a = at(v), c = Math.cos(a), s = Math.sin(a), inner = major ? 82 : 89, hot = v >= red;
      g.beginPath(); g.moveTo(c * inner, s * inner); g.lineTo(c * 97, s * 97);
      g.lineWidth = major ? 2.6 : 1.2; g.strokeStyle = hot ? '#ff6a5c' : major ? '#fff' : 'rgba(255,255,255,.55)'; g.stroke();
      if (!major) continue;
      g.font = '500 19px Teko, sans-serif'; g.fillStyle = hot ? '#ff7b6e' : '#e9f0f5';
      g.fillText(String(v / per), c * 71, s * 71 + 1.5);
    }
    g.font = '600 9px Hind, sans-serif'; g.fillStyle = 'rgba(233,240,245,.78)'; g.fillText(unit, 0, -53);
  }

  draw(px) {
    const g = this.g, k = px / 220, a = FROM + SWEEP * this.needle, small = this.canvas.size < 130, hot = this.needle * this.scale.max >= this.scale.red;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, px, px); g.drawImage(this.face, 0, 0);
    g.setTransform(k, 0, 0, k, px / 2, px / 2);
    const rim = small ? 90 : 95;
    if (this.needle > .002) {
      g.beginPath(); g.arc(0, 0, rim, FROM * RAD, a * RAD); g.lineWidth = small ? 9 : 4.6; g.strokeStyle = hot ? '#ff5a45' : '#bfeaff'; g.stroke();
      if (!small) { g.beginPath(); g.arc(0, 0, rim - 6, FROM * RAD, a * RAD); g.lineWidth = 9; g.strokeStyle = hot ? 'rgba(255,90,69,.16)' : 'rgba(127,214,255,.13)'; g.stroke(); }
    }
    if (small) return;
    g.rotate(a * RAD);
    g.beginPath(); g.moveTo(80, -3.4); g.lineTo(100, -1.3); g.lineTo(100, 1.3); g.lineTo(80, 3.4); g.closePath();
    g.shadowColor = 'rgba(255,60,30,.85)'; g.shadowBlur = 9 * k; g.fillStyle = '#ff5535'; g.fill(); g.shadowBlur = 0;
    g.beginPath(); g.moveTo(81, -1); g.lineTo(98, -.4); g.lineTo(98, .4); g.lineTo(81, 1); g.closePath(); g.fillStyle = '#ffd9cc'; g.fill();
  }
}
