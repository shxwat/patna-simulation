// A few filtered resonances and bursts, rendered once per variation on first use.
// [body Hz, grit Hz, seconds, gain, number of mechanical contacts]
const events = {
  land: [67, 880, .26, .43, 2],
  handle: [390, 2680, .09, .35, 3],
  hinge: [335, 1250, .32, .22, 6],
  close: [89, 1380, .26, .52, 2],
  mount: [103, 1320, .21, .34, 3],
  seat: [105, 520, .19, .25, 3],
  shock: [71, 1270, .19, .43, 3],
  startle: [285, 910, .21, .21, 3],
  shift: [134, 1970, .14, .23, 2],
  ignition: [83, 820, .43, .33, 5],
  shutdown: [85, 790, .37, .28, 4],
  electric: [679, 1820, .21, .18, 2],
  spray: [2100, 5200, 1.5, .3, 1],
  shutter: [118, 1480, 1.3, .42, 15],
  canopy: [47, 760, 1.1, .95, 5],
  flap: [96, 2100, .62, .5, 7],
  crash: [56, 1200, .51, .70, 7],
  kitchen: [490, 2890, .28, .21, 5],
};

// Sole contact followed by a quieter toe scuff. Loose surfaces spread
// the contact over more time and soften the initial tap.
const footsteps = {
  step:   { cutoff: 900, heel: .012, scuff: .019, texture: .24 },
  pavers: { cutoff: 1050, heel: .009, scuff: .015, texture: .21 },
  sand:   { cutoff: 920,  heel: .021, scuff: .032, texture: .76 },
  grass:  { cutoff: 1050, heel: .018, scuff: .030, texture: .65 },
};

function footstep(surface, context, variation) {
  const rate = 24000;
  const buffer = context.createBuffer(1, Math.ceil(rate * .19), rate);
  const samples = buffer.getChannelData(0);
  const cutoff = surface.cutoff * (.90 + variation * .07);
  const filter = -Math.expm1(-2 * Math.PI * cutoff / rate);
  const bassFilter = -Math.expm1(-2 * Math.PI * 270 / rate);
  const toeDelay = .027 + variation * .004;
  let seed = 9741 * (variation + 1), filtered = 0, bass = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    filtered += (seed / 2147483648 - filtered) * filter;
    bass += (filtered - bass) * bassFilter;
    const heel = Math.min(1, t / .003) * Math.exp(-t / surface.heel);
    const toe = Math.max(0, t - toeDelay);
    const scuff = Math.min(1, toe / .010) * Math.exp(-toe / surface.scuff);
    samples[i] = ((.46 * bass + .12 * (filtered - bass)) * heel + .09 * filtered * surface.texture * scuff)
      * Math.min(1, (samples.length - 1 - i) / 120);
  }
  return buffer;
}

// A fuel tank going: the crack, a boom whose pitch falls away, the roar of the fireball closing down from bright to
// dull, the rumble coming back off the buildings, and torn metal landing on the road.
function blast(context, variation) {
  const rate = 24000, length = 4.6, n = Math.round(rate * length);
  const buffer = context.createBuffer(1, n, rate), out = buffer.getChannelData(0), dry = new Float32Array(n);
  let seed = 7717 * (variation + 3), phase = 0, a = 0, b = 0, c = 0, d = 0, deep = 0, deeper = 0;
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) / 2147483648;
  const pitch = 1 + (variation - 1.5) * .05;
  for (let i = 0; i < n; i++) {
    const t = i / rate, w = noise();
    phase += 2 * Math.PI * pitch * (31 + 74 * Math.exp(-t * 10)) / rate;
    const boom = Math.tanh(2.6 * Math.sin(phase) * Math.exp(-t * 2.7)) * .8;
    const open = -Math.expm1(-2 * Math.PI * (190 + 4200 * Math.exp(-t * 5.2)) / rate);
    a += open * (w - a); b += open * (a - b);
    c += .012 * (w - c); d += .012 * (c - d);
    deep += .0065 * (w - deep); deeper += .0065 * (deep - deeper);
    const roar = b * 2.1 * Math.exp(-t * 2.3) * (.8 + .2 * Math.sin(t * 41 + 3 * Math.sin(t * 13)));
    dry[i] = w * Math.exp(-t * 70) * .75 + boom + roar + d * 5.5 * (1 - Math.exp(-t * 9)) * Math.exp(-t * 1.15) + deeper * 9 * Math.exp(-t * .75) * (1 - Math.exp(-t * 4));
  }
  const echoes = [[.17, .3], [.31, .2], [.52, .15], [.83, .08]].map(([at, gain]) => [Math.round(at * (1 + variation * .06) * rate), gain, 0]);
  for (let i = 0; i < n; i++) {
    let v = dry[i];
    for (const e of echoes) if (i >= e[0]) { e[2] += .11 * (dry[i - e[0]] - e[2]); v += e[2] * e[1]; }
    out[i] = Math.tanh(v * 1.25);
  }
  for (let k = 0; k < 16; k++) {
    const at = Math.round((.75 + 1.9 * Math.abs(noise())) * rate), f = 900 + 3600 * Math.abs(noise()), g = .02 + .07 * Math.abs(noise());
    for (let i = 0; i < 2600 && at + i < n; i++) out[at + i] += g * Math.exp(-i / 420) * (Math.sin(i * f * 2 * Math.PI / rate) + .6 * Math.sin(i * f * 2.76 * 2 * Math.PI / rate) + .3 * noise());
  }
  for (let i = 0; i < n; i++) out[i] = Math.max(-1, Math.min(1, out[i])) * .96 * Math.min(1, (n - 1 - i) / 9000);
  return buffer;
}

export function foley(event, context, variation) {
  if (event === 'blast') return blast(context, variation);
  if (footsteps[event]) return footstep(footsteps[event], context, variation);
  const [body, detail, duration, volume, ticks] = events[event] || events.land;
  const rate = 24000, n = Math.round(duration * rate);
  const buffer = context.createBuffer(1, n, rate), a = buffer.getChannelData(0);
  let random = 9741 * (variation + 1), fast = 0, slow = 0;
  const high = Math.exp(-2 * Math.PI * detail / rate);
  const low = Math.exp(-2 * Math.PI * body / rate);
  const strikes = Array.from({ length: ticks }, (_, i) => i * duration / (ticks + 2) * (.65 + variation * .075));
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    random = (Math.imul(random, 1664525) + 1013904223) | 0;
    const noise = random / 2147483648;
    fast = high * fast + (1 - high) * noise;
    slow = low * slow + (1 - low) * noise;
    let value = 0;
    for (let k = 0; k < ticks && strikes[k] <= t; k++) {
      const local = t - strikes[k];
      const decay = Math.exp(-local * (9 + 18 * k / ticks) / Math.max(.55, duration * 5));
      const tone = Math.sin(2 * Math.PI * body * (1 + variation * .035 + k * .21) * local) * Math.exp(-local * 37);
      const texture = (fast - slow) * .7 + slow * .3;
      value += (texture + tone * (event === 'electric' ? .7 : .23)) * decay * Math.min(1, local * 1200) / (1 + k * .47);
    }
    a[i] = value * volume * Math.min(1, (n - 1 - i) / 512);
  }
  return buffer;
}
