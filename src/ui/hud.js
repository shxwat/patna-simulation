import * as C from '../core/config.js';
import { Dial } from './gauges.js';

const $ = (id) => document.getElementById(id);
// "F  Get out · S/Space  Flare" and "K · Repair": what a key does, the key first
const KEY = '(?:[A-Z\\d]|Space|Tab|Esc|Enter)', KEYS = `(${KEY}(?: ?/ ?${KEY})*)`;
const KEYED = new RegExp(`(^| · )${KEYS} · (?=\\S)`, 'g'), ACTION = new RegExp(`^${KEYS}\\s{2,}(.+)$`);

export function drawPatrolMarkers(g, units, time) {
  const flash = Math.floor(time * 3) % 2;
  for (const unit of units || []) {
    g.save();
    g.translate(unit.x, unit.z);
    g.rotate(-unit.yaw);
    g.fillStyle = '#101824';
    g.fillRect(-5, -6, 10, 12);
    g.fillStyle = flash ? '#ff4942' : '#439dff';
    g.fillRect(-4, -5, 4, 10);
    g.fillStyle = flash ? '#439dff' : '#ff4942';
    g.fillRect(0, -5, 4, 10);
    g.restore();
  }
}

export class HUD {
  constructor() {
    this.map = $('minimap'); this.mg = this.map.getContext('2d');
    // drawn in CSS pixels on a backing store at the display's density, so it is sharp on retina screens
    this.mapSize = this.map.width;
    const density = Math.min(2, window.devicePixelRatio || 1);
    this.map.width = this.map.height = Math.round(this.mapSize * density); this.mg.scale(density, density);
    this.zoneEl = $('zone'); this.zoneSub = $('zoneSub'); this.speedEl = $('spd'); this.speedoEl = $('speedo');
    this.dial = new Dial(this.speedoEl);
    this.clockEl = $('clock'); this.promptEl = $('prompt'); this.toastEl = $('toast'); this.modeEl = $('vehName');
    this.wantedEl = $('wanted'); this.wantedState = $('wantedState'); this.wantedStars = [...$('wantedStars').children];
    this.wantedProgress = $('wantedProgress');
    this.wantedDetail = $('wantedDetail');
    this.wantedReason = $('wantedReason'); this.checkWarning = $('checkWarning');
    this.lastZone = ''; this.zoneT = 0; this.toastT = 0;
    // env-core: the clock shows the environment's IST time (the same instant that places the sun)
    this.clockTime = $('clockTime'); this.envBtn = $('envBtn'); this.lastClock = ''; this.lastBadge = '';
    this.onEnvButton = null;
    this.envBtn?.addEventListener('click', (e) => { e.stopPropagation(); this.onEnvButton?.(); });
  }
  envBadge(b) {
    const key = b.cls + b.text + b.detail;
    if (key === this.lastBadge || !this.envBtn) return;
    this.lastBadge = key; this.envBtn.textContent = b.text; this.envBtn.dataset.state = b.cls; this.envBtn.title = b.detail + ' · G: environment';
  }
  zone(name, dt) {
    if (name !== this.lastZone) {
      this.lastZone = name; this.zoneT = 4.5;
      this.zoneEl.textContent = name; this.zoneSub.textContent = this.place || 'J.P. Ganga Path · Patna';
    }
    this.zoneT -= dt;
    this.fade(this.zoneEl.parentElement, this.zoneT > 0 ? Math.min(1, this.zoneT) : 0);
  }
  toast(msg, t = 2.2) {
    // touch players open the map by tapping it and leave with the Get out button
    if (document.body.classList.contains('touch')) msg = msg.replace('M →', 'Map →').replace('exit with F', 'tap Get out').replace('Press F to escape', 'Tap Get out');
    // a key stays on the line of what it does
    this.text(this.toastEl, msg.replace(/(^|· )([A-Z]|WASD) (?=\S)/g, '$1$2\u00a0')); this.toastT = t;
  }
  tick(dt) { this.toastT -= dt; this.fade(this.toastEl, this.toastT > 0 ? Math.min(1, this.toastT * 2) : 0); }
  // The DOM is only touched when a shown value changes: these run every simulation tick.
  fade(el, opacity) {
    const value = Math.round(opacity * 50) / 50;
    if (el._opacity !== value) { el._opacity = value; el.style.opacity = value; }
  }
  text(el, value) { if (el._text !== value) { el._text = value; el.textContent = value; } }
  // The speedometer belongs to the car: on foot it is hidden.
  speedo(on) { if (this.speedoEl._on !== on) { this.speedoEl._on = on; this.speedoEl.style.display = on ? '' : 'none'; } }
  speed(kmh, label) {
    this.text(this.speedEl, Math.round(kmh));
    this.text(this.modeEl, label);
  }
  // `wait`: the least time between two drawings, in ms. The hands are eased by simulation time in between.
  instruments(dt, car, engine, wait) {
    if (car) this.dial.update(dt, car, engine, wait);
  }
  clock(label) {
    if (label === this.lastClock) return;
    this.lastClock = label; (this.clockTime || this.clockEl).textContent = label;
  }
  // Every key named in the text is drawn as a key.
  keyed(el, text) {
    el.replaceChildren(...text.replace(/\s{3,}/g, ' · ').replace(KEYED, '$1$2  ').split(' · ').filter(Boolean).flatMap((part, i) => {
      const [, keys, action] = part.match(ACTION) || [];
      if (!keys) return [(i ? ' · ' : '') + part];
      const caps = keys.split('/').map((key) => { const cap = document.createElement('kbd'); cap.textContent = key.trim(); return cap; });
      caps[0].classList.toggle('next', i > 0);
      return [...caps, '  ' + action];
    }));
  }
  prompt(text) {
    // touch players have an In · Out button, not an F key
    if (text && document.body.classList.contains('touch')) text = text.replace(/^F\s+(.)/, (_, c) => c.toUpperCase());
    if (this.promptEl._text !== (text || '')) {
      this.promptEl._text = text || '';
      this.keyed(this.promptEl, text || '');
    }
    this.fade(this.promptEl, text ? 1 : 0);
  }

  wanted(level, status, progress, reason = '', warning = '', detail = '') {
    const value = progress == null ? null : Math.round(Math.max(0, Math.min(1, progress)) * 25) * 4;
    if (value !== this.lastPoliceProgress) {
      this.lastPoliceProgress = value;
      this.wantedProgress.hidden = value == null;
      if (value != null) this.wantedProgress.value = value;
    }
    this.text(this.wantedDetail,detail);
    if (this.lastWanted===level && this.lastPoliceStatus===status && this.lastReason===reason && this.lastWarning===warning) return;
    this.lastReason=reason; this.lastWarning=warning;
    this.wantedEl.dataset.alert = level ? 'on' : 'off';
    this.wantedReason.textContent = level ? reason : '';
    this.checkWarning.textContent = warning.replace(/(\d) (?=km|m\b)/g, '$1\u00a0');
    this.lastWanted=level; this.lastPoliceStatus=status;
    this.wantedEl.classList.toggle('hidden',!level && !status && !warning);
    this.wantedEl.dataset.state = status;
    this.wantedStars.forEach((star,i)=>star.classList.toggle('lit',i<level));
    this.wantedState.textContent = status === 'Police stop' ? 'Stay stopped' : status;
    this.wantedEl.setAttribute('aria-label',level ? `${level} wanted ${level===1?'star':'stars'}. ${status}. ${reason} ${warning}` : status || warning);
  }

  minimap(px, pz, heading, traffic, parked, walker, police = []) {
    const g = this.mg, S = this.mapSize, sc = 0.6; // px per metre
    g.save();
    g.clearRect(0, 0, S, S);
    g.beginPath(); g.arc(S / 2, S / 2, S / 2 - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#1d2a1f'; g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2);
    g.rotate(heading);             // heading-up
    g.scale(-sc, -sc);             // world +x to the left so the map matches the view
    g.translate(-px, -pz);
    // river
    g.fillStyle = '#16384a'; g.fillRect(26, pz - 400, 600, 800);
    g.fillStyle = '#5f5a4c'; g.fillRect(12.5, pz - 400, 9.5, 800);
    // city blocks
    g.fillStyle = '#2b2b30'; g.fillRect(-400, pz - 400, 375, 800);
    // carriageways
    g.fillStyle = '#5b5e66';
    g.fillRect(-12.5, -C.ROAD_END, 25, C.ROAD_END * 2);
    for (const cz of [-C.ZEND, C.ZEND]) {
      g.beginPath(); g.arc(0, cz, C.RING_OUT, 0, Math.PI * 2); g.fill();
      g.fillRect(-11, cz + Math.sign(cz) * C.RING_OUT - (cz > 0 ? 4 : C.stubLength(cz) - 4), 22, C.stubLength(cz));
    }
    // JP Setu + Atal Path off the Digha roundabout, Gandhi Setu over Gai Ghat
    g.fillRect(C.RING_OUT - 2, -C.ZEND - C.JP_HW, C.JP_END + 400, C.JP_HW * 2);
    g.fillRect(C.ATAL_END - 400, -C.ZEND - C.ATAL_HW, -C.ATAL_END + 400 - C.RING_OUT + 2, C.ATAL_HW * 2);
    g.strokeStyle = '#777773'; g.lineWidth = C.PMCH_RAMP.halfWidth * 2;
    g.beginPath(); g.moveTo(C.PMCH_RAMP.from,C.PMCH_RAMP.z);
    for (let x = -18; x >= C.PMCH_RAMP.end; x -= 6) g.lineTo(x,C.pmchZ(x));
    g.stroke();
    g.fillStyle = '#7a7466'; g.fillRect(C.SETU_FOOT - 400, C.SETU_Z - 10, 3000, 20);
    g.fillStyle = '#2f5a2c';
    g.fillRect(-1.5, -C.MEDIAN_END, 3, C.MEDIAN_END * 2);
    for (const cz of [-C.ZEND, C.ZEND]) { g.beginPath(); g.arc(0, cz, C.RING_IN, 0, Math.PI * 2); g.fill(); }
    // ghats
    g.fillStyle = '#c9ab80'; for (const gh of C.GHATS) g.fillRect(22, gh.z - gh.len / 2, 12, gh.len);
    // traffic
    for (const v of traffic.vehicles) {
      if (!v.active || Math.abs(v.z - pz) > 320) continue;
      g.fillStyle = v.type === 'bike' ? '#c9d3e0' : v.type === 'bus' || v.type === 'truck' ? '#f0b040' : '#e8e8e8';
      g.fillRect(v.x - 1, v.z - 2, 2, 4);
    }
    g.fillStyle = '#58c4ff';
    for (const p of parked) g.fillRect(p.x - 1.2, p.z - 2.2, 2.4, 4.4);
    drawPatrolMarkers(g, police, traffic.age);
    g.restore();
    // player arrow (always up)
    g.save(); g.translate(S / 2, S / 2);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, -9); g.lineTo(6, 7); g.lineTo(0, 3); g.lineTo(-6, 7); g.closePath(); g.fill(); g.stroke();
    g.restore();
    // north-ish marker: river direction
    g.save(); g.translate(S / 2, S / 2); g.rotate(heading - Math.PI / 2);
    g.fillStyle = '#7fd0ff'; g.font = 'bold 11px system-ui'; g.textAlign = 'center'; g.fillText('GANGA', 0, -S / 2 + 16);
    g.restore();
    void walker;
  }
}
