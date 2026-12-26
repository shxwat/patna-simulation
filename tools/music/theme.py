# The game's own music, made from nothing but arithmetic: no samples, no recordings, no quoted tune.
#   python3 tools/music/theme.py            writes assets/audio/ui/{theme,hit}.m4a (+ .captures/music/*.wav)
# theme  84 beats a minute, D with a flat second (the colour of raga Bhairav): low drums, dhol, a plucked string, brass.
#        The file holds a run-in and a run-out around the loop; src/ui/opening.js knows where the loop lies (LOOP).
# hit    the blow under the logo: a drop, the boom, a long tail of metal.
import numpy as np, subprocess, wave
from pathlib import Path
from scipy.signal import butter, sosfilt, fftconvolve
SR = 48000; BPM = 84; BEAT = 60 / BPM; S16 = BEAT / 4; BARS = 16; LOOP = BARS * 4 * BEAT; PAD = .5
R = np.random.default_rng(84)
ROOT = Path(__file__).resolve().parents[2]; WAV = ROOT / '.captures/music'; OUT = ROOT / 'assets/audio/ui'
WAV.mkdir(parents=True, exist_ok=True); OUT.mkdir(parents=True, exist_ok=True)
t_ = lambda d: np.arange(int(d * SR)) / SR
filt = lambda x, f, kind, o=2: sosfilt(butter(o, f, kind, fs=SR, output='sos'), x)
midi = lambda n: 440 * 2 ** ((n - 69) / 12)
sat = lambda x, g: np.tanh(x * g) / np.tanh(g)
fade = lambda x, a=.003, r=.02: x * np.minimum(1, np.arange(len(x)) / (a * SR)) * np.minimum(1, np.arange(len(x))[::-1] / (r * SR))

# ---- instruments (mono) ----
def boom(f=41, d=2.2, drop=2.6, drive=1.8):              # the 808 and the big war drum in one
    t = t_(d); ph = 2 * np.pi * np.cumsum(f * (1 + (drop - 1) * np.exp(-t * 26))) / SR
    x = np.sin(ph) * np.exp(-t * 1.9) + .5 * filt(R.normal(size=len(t)), 420, 'low') * np.exp(-t * 30)
    return fade(sat(x, drive), .001, .2)
def bass(n, d, slide=None):
    t = t_(d); f0, f1 = midi(n), midi(slide if slide is not None else n)
    f = f0 + (f1 - f0) * np.clip((t / d - .55) / .3, 0, 1) if slide is not None else np.full_like(t, f0)
    ph = 2 * np.pi * np.cumsum(f * (1 + .5 * np.exp(-t * 60))) / SR
    return fade(sat(np.sin(ph) + .22 * np.sin(2 * ph) * np.exp(-t * 3), 2.1) * np.exp(-t * .7 / max(d, .3)), .004, .05)
def dhol_low(v=1, f=74):                                  # bass head, struck with the bent stick: the pitch bows upward
    t = t_(.55); ph = 2 * np.pi * np.cumsum(f * (1 + .55 * np.exp(-t * 34) + .10 * np.exp(-((t - .13) / .07) ** 2))) / SR
    x = np.sin(ph) * np.exp(-t * 9) + .42 * np.sin(1.59 * ph) * np.exp(-t * 17) + .5 * filt(R.normal(size=len(t)), (260, 1500), 'band') * np.exp(-t * 85)
    return v * fade(sat(x, 1.9), .0008, .05)
def dhol_high(v=1, f=410, d=.16):                         # treble head, the thin cane: a crack with a short ring
    t = t_(d); x = sum(a * np.sin(2 * np.pi * f * k * t * (1 + .02 * np.exp(-t * 90))) * np.exp(-t * q) for k, a, q in [(1, .8, 34), (1.51, .55, 42), (2.09, .4, 55), (2.71, .25, 70)])
    x = x + .95 * filt(R.normal(size=len(t)), (1800, 7500), 'band') * np.exp(-t * 95)
    return v * fade(sat(x, 1.4), .0005, .02)
def clap(v=1):
    t = t_(.5); n = filt(R.normal(size=len(t)), (850, 5200), 'band'); e = sum(np.where(t >= o, np.exp(-(t - o) * 120), 0) for o in (0, .011, .023)) + np.where(t >= .03, .8 * np.exp(-(t - .03) * 13), 0)
    return v * fade(n * e, .001, .05)
def hat(v=1, d=.05):
    t = t_(d + .03); return v * filt(R.normal(size=len(t)), 7800, 'high', 4) * np.exp(-t * 4.2 / d)
def pluck(n, d=1.6, v=1, bright=.5):                      # Karplus-Strong string with the buzz of a flat bridge
    f = midi(n); N = int(SR / f); L = int(d * SR); buf = filt(R.uniform(-1, 1, N), 1200 + 7000 * bright, 'low'); y = np.empty(L); frac = SR / f - N
    prev = 0.
    out = np.empty(L); k = .4985
    line = list(buf)
    i = 0
    a = np.array(line)
    done = 0
    while done < L:                                        # one period at a time
        m = min(N, L - done); out[done:done + m] = a[:m]; done += m
        a = k * (a + np.concatenate(([a[-1]], a[:-1]))) * .9995
    x = out + .35 * filt(np.tanh(out * 5), 1500, 'high') * np.exp(-t_(d)[:L] * 3)
    return v * fade(filt(x, 170, 'high'), .0008, .12)
def brass(notes, d, a=.35, bright=1500, v=1):             # a wall of low horns: detuned saws under an opening filter
    t = t_(d); x = np.zeros_like(t)
    for n in notes:
        for c in (-9, -4, 3, 8):
            f = midi(n) * 2 ** (c / 1200); p = (t * f + R.random()) % 1; x += 2 * p - 1
    x /= len(notes) * 4; e = np.minimum(1, t / a) * np.minimum(1, (d - t) / .5).clip(0)
    lo, hi = filt(x, 260, 'low', 2), filt(x, bright, 'low', 2)
    return v * sat((lo * (1 - e * .75) + hi * e) * e, 2.2)
def strings(n, d, v=1):
    t = t_(d); vib = 1 + .0035 * np.sin(2 * np.pi * 5.1 * t) * np.minimum(1, t / .8); x = np.zeros_like(t)
    for c in (-11, -5, 0, 6, 12):
        ph = np.cumsum(midi(n) * 2 ** (c / 1200) * vib) / SR + R.random(); x += 2 * (ph % 1) - 1
    e = np.minimum(1, t / .5) * np.minimum(1, (d - t) / .6).clip(0)
    return v * filt(filt(x / 5, 2600, 'low'), 260, 'high') * e
def rise(d, v=1):
    t = t_(d); n = R.normal(size=len(t)); a, b = filt(n, (400, 1500), 'band'), filt(n, (2500, 9000), 'band'); u = t / d
    return v * (a * (1 - u) + b * u) * u ** 2.6
def metal(d=4, v=1, base=113):
    t = t_(d); x = sum(np.sin(2 * np.pi * base * r * t + R.random() * 6) * np.exp(-t * (.7 + .5 * i)) / (1 + .35 * i) for i, r in enumerate([1, 1.483, 2.02, 2.76, 3.41, 4.53, 5.9, 7.3]))
    return v * fade(x * .25, .002, .5)

# ---- desk: buses that wrap round the loop, so its end runs into its beginning ----
N = int(round(LOOP * SR))
bus = {k: np.zeros((N, 2)) for k in ('low', 'drum', 'dry', 'wet')}
def put(name, x, at, g=1, pan=0.):
    i = int(round((at % LOOP) * SR)); l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    idx = (i + np.arange(len(x))) % N; np.add.at(bus[name], (idx, 0), x * g * l * 1.414); np.add.at(bus[name], (idx, 1), x * g * r * 1.414)
def room(d=2.6, dark=3800):
    t = t_(d); h = np.stack([filt(R.normal(size=len(t)), dark, 'low') * np.exp(-t * 6.9 / d) for _ in range(2)], 1); h[:int(.018 * SR)] = 0; return h / np.sqrt((h ** 2).sum(0))
bar = lambda b, s=0: b * 4 * BEAT + s * S16
D2, Eb, G2, A2, Bb, C3 = 38, 39, 43, 45, 46, 48

# form: 0-3 the night (string, war drums) · 4-7 the dhol comes · 8-15 everything
roots = [D2, D2, Bb - 12, Eb] * 4
for b in range(BARS):
    full, half = b >= 8, b >= 4; root = roots[b % 16]
    put('drum', boom(41 if b % 4 != 3 else 43), bar(b), .95)
    if b % 2: put('drum', boom(41, 1.4), bar(b, 10), .6)
    if half:
        put('low', bass(root, S16 * 5.6), bar(b, 0), .62); put('low', bass(root, S16 * 2.6), bar(b, 7), .5)
        put('low', bass(root, S16 * 5, root + (1 if b % 4 == 1 else 0)), bar(b, 10), .56)
    else: put('low', bass(root, S16 * 14), bar(b), .42)
    # dhol: a swaggering kaharwa, the low head on 1, the "and" of 2 and before 4
    lows = [(0, 1), (3, .55), (6, .9), (10, .95), (11, .5)]; highs = [(2, .6), (4, 1), (5, .4), (7, .55), (8, .6), (9, .35), (12, 1), (13, .4), (14, .7), (15, .5)]
    if half:
        for s, v in lows: put('drum', dhol_low(v), bar(b, s) + R.normal() * .003, .66, -.12)
        for s, v in highs: put('drum', dhol_high(v, 410 + R.normal() * 9), bar(b, s + (.18 if s % 2 else 0)) + R.normal() * .003, .42 if full else .34, .2)
        put('drum', clap(), bar(b, 4), .30); put('drum', clap(), bar(b, 12), .34)
    if full:
        for s in range(16):
            if s % 2 == 0 or R.random() < .22: put('drum', hat(.7 + .3 * (s % 4 == 0), .035), bar(b, s), .10, .35)
        if b % 2:
            for i in range(6): put('drum', hat(.35 + i * .1, .02), bar(b, 14) + i * S16 / 3, .10, -.3)
    if b % 4 == 3 and half:                                  # the turn-round: a roll that climbs
        for i in range(8): put('drum', dhol_high(.35 + i * .08, 380 + i * 14, .1), bar(b, 12) + i * S16 / 2, .26, .1)
# the string's figure: D Eb F# G A, over and over, answered every second bar
riffs = {0: [(0, 62), (3, 63), (6, 62), (8, 66), (11, 63), (14, 62)], 1: [(0, 62), (3, 63), (6, 66), (8, 67), (10, 66), (12, 63), (14, 62)],
         2: [(0, 70), (3, 69), (6, 67), (8, 66), (11, 67), (14, 69)], 3: [(0, 63), (3, 66), (6, 63), (8, 62), (12, 61), (14, 62)]}
for b in range(BARS):
    for s, n in riffs[b % 4]:
        g = .34 if b < 4 else .27
        put('dry', pluck(n, 1.5, 1, .55), bar(b, s), g, -.18); put('wet', pluck(n, 1.3, 1, .4), bar(b, s), g * .55, .3)
        if b >= 8: put('dry', pluck(n - 12, 1.2, 1, .35), bar(b, s), g * .7, .22)
# horns: a single swell in the night, the full wall later
for b in (2, 3, 6, 7): put('wet', brass([roots[b], roots[b] + 12], 4 * BEAT, 1.1, 700), bar(b), .30)
for b in range(8, 16):
    r = roots[b]; put('dry', brass([r, r + 7, r + 12], 1.45 * BEAT, .02, 1700), bar(b), .34); put('wet', brass([r + 12, r + 19], 1.2 * BEAT, .03, 1900), bar(b, 10), .24)
tune = [(8, 0, 74, 6), (8, 6, 75, 2), (8, 8, 74, 8), (9, 0, 78, 6), (9, 6, 75, 10), (10, 0, 77, 8), (10, 8, 74, 8), (11, 0, 75, 8), (11, 8, 73, 8),
        (12, 0, 74, 6), (12, 6, 78, 2), (12, 8, 79, 8), (13, 0, 81, 10), (13, 10, 79, 6), (14, 0, 82, 8), (14, 8, 81, 4), (14, 12, 77, 4), (15, 0, 75, 8), (15, 8, 73, 8)]
for b, s, n, l in tune: put('wet', strings(n - 12, l * S16 + .35), bar(b, s), .20, .1); put('wet', strings(n, l * S16 + .35), bar(b, s), .10, -.2)
put('wet', rise(4 * BEAT), bar(3), .10); put('wet', rise(4 * BEAT), bar(7), .16); put('wet', metal(4, 1, 73.4), bar(8), .22); put('wet', metal(4, 1, 73.4), bar(0), .16)

def wrap_reverb(x, h):
    y = np.stack([fftconvolve(np.concatenate([x[-len(h):, c], x[:, c]]), h[:, c])[len(h):len(h) + len(x)] for c in (0, 1)], 1); return y
hall = room()
kick = np.abs(bus['drum']).max(1); env = np.maximum.accumulate(np.zeros(1)) if False else None
# the drums push the rest down for a moment
e = filt(np.concatenate([kick, kick]), 6, 'low')[N:]; duck = 1 / (1 + 2.2 * np.clip(e, 0, None))[:, None]
mix = bus['drum'] * 1.0 + bus['low'] * .8 * duck + (bus['dry'] + bus['wet'] * .55) * 2.5 * duck + wrap_reverb(bus['wet'] * 2.1 + bus['dry'] * .6 + bus['drum'] * .13, hall) * .95
def shelf(x, f, g):                                        # what lies below f, g times as loud
    y = np.concatenate([x, x]); return np.stack([y[:, c] - (1 - g) * filt(y[:, c], f, 'low', 1) for c in (0, 1)], 1)[-len(x):]
def master(x, peak=.89, drive=1.25):
    x = shelf(shelf(x, 95, .42), 2600, .62) if len(x) == N else x   # a laptop's speakers start where the war drum ends
    lo = np.stack([filt(np.concatenate([x[:, c], x[:, c]]), 28, 'high')[-len(x):] for c in (0, 1)], 1)
    lo /= np.percentile(np.abs(lo), 99.8); y = np.tanh(lo * drive * .9); return y / np.abs(y).max() * peak
swell = np.interp(np.arange(N) / SR, [0, .4, bar(3), bar(4), bar(7), bar(8), LOOP - .25, LOOP], [1, .62, .66, .84, .86, 1, 1, 1])[:, None]
mix = master(mix * swell)
P = int(PAD * SR); theme = np.concatenate([mix[-P:], mix, mix[:P]])

# ---- the blow ----
d = 5.2; hit = np.zeros((int(d * SR), 2))
def add(x, at, g, pan=0.):
    i = int(at * SR); x = x[:len(hit) - i]; hit[i:i + len(x), 0] += x * g * np.cos((pan + 1) * np.pi / 4) * 1.414; hit[i:i + len(x), 1] += x * g * np.sin((pan + 1) * np.pi / 4) * 1.414
add(boom(36, 4.2, 4.2, 2.6), 0, 1.0); add(boom(55, 1.2, 3), 0, .5); add(brass([26, 33, 38, 45], 3.4, .012, 1300), 0, .75); add(metal(4.8, 1, 73.4), .0, .5, .25); add(metal(4.2, 1, 97), .02, .3, -.35)
add(clap(), 0, .4); add(dhol_low(1, 62), 0, .7); add(pluck(62, 3, 1, .6), .0, .35); add(pluck(63, 2.6, 1, .6), .36, .22, .3); add(pluck(62, 3, 1, .6), .72, .25, -.2)
h = room(3.6, 3000); hit = hit + np.stack([fftconvolve(hit[:, c], h[:, c])[:len(hit)] for c in (0, 1)], 1) * .7
hit *= np.minimum(1, np.arange(len(hit))[::-1] / (1.6 * SR))[:, None]; hit = np.tanh(hit / np.percentile(np.abs(hit), 99.7) * 1.1); hit *= .92 / np.abs(hit).max()

for name, x, rate in (('theme', theme, '128k'), ('hit', hit, '112k')):
    f = WAV / (name + '.wav')
    with wave.open(str(f), 'wb') as w: w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype('<i2').tobytes())
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(f), '-c:a', 'aac', '-b:a', rate, '-movflags', '+faststart', str(OUT / (name + '.m4a'))], check=True)
    print(name, round(len(x) / SR, 4), 's', (OUT / (name + '.m4a')).stat().st_size // 1024, 'KB')
print('loop', PAD, '->', round(PAD + LOOP, 6))
