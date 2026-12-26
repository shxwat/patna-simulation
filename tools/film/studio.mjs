// Film studio: keeps one game page open and runs scripts in it. The game source is untouched: hooks for the camera,
// sky and exposure are patched into the copy served to this page only.
//   node tools/film/studio.mjs [port] [query]     then POST a script body to http://127.0.0.1:<port>/
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { launch, openPage, ROOT } from '../headless.mjs';

const port = +(process.argv[2] || 8901), extra = process.argv[3] || '';
const OUT = path.resolve(ROOT, process.env.FILM_OUT || '.captures/film');   // FILM_OUT: another folder with stills/ and shots/, so that scouting never touches the finished takes
// The film ports shoot at full size in ultra; any other port is for looking around, smaller and in balanced
// (FILM_SIZE=1600x900 and FILM_Q=ultra change that): the full one took over 9 GB of memory.
const film = port === 8901 || port === 8902, Q = process.env.FILM_Q || (film ? 'ultra' : 'balanced');
const [W, H] = (process.env.FILM_SIZE || (film ? '2560x1088' : '1440x810')).split('x').map(Number);
const swap = (text, from, to) => { if (!text.includes(from)) throw Error('film hook not found: ' + from); return text.replace(from, () => to); };
const transform = (name, text) => {
  // the film calls the timetable train in when the camera is ready for it
  if (name === 'src/locations/patna-junction/rail.js') return swap(text, 'const update = (dt, t) => { trains.update(dt, t); };', 'window.__trains = trains; const update = (dt, t) => { trains.update(dt, t); };');
  if (name !== 'src/main.js') return text;
  text = swap(text, 'if (cameraInStep && !captureFocus) { updateCamera(dt); garages?.frame(camera); tower?.frame(camera, camS, dt, motionAmount, mode === \'foot\'); }',
    'if (cameraInStep) { if (!captureFocus) { updateCamera(dt); garages?.frame(camera); tower?.frame(camera, camS, dt, motionAmount, mode === \'foot\'); } window.__lens?.(camera, dt); }');
  text = swap(text, 'envCore.updateEnv(dt);\n  applyNight();', 'envCore.updateEnv(dt, window.__sky);\n  applyNight();\n  if (window.__expo) renderer.toneMappingExposure *= window.__expo;');
  return text + '\nwindow.__in = (code) => eval(code);\n';
};
const { browser, context } = await launch({ width: W, height: H });
const { page, errors } = await openPage(context, '?capture&debug&intro=0&mode=custom&weather=clear&q=' + Q + '&loc=marine-drive&start=foot&hour=16&simSeed=5&traffic=76' + extra, { transform });
page.on('console', (m) => { if (m.type() === 'log' && m.text().startsWith('film')) console.log(m.text()); });
await page.waitForFunction(() => window.__step && window.__in, null, { timeout: 300000 });
let encoder = null;
await page.route('http://game.local/__film/**', async (route) => {
  const url = new URL(route.request().url()), body = route.request().postDataBuffer(), what = url.pathname.split('/').pop(), name = url.searchParams.get('name');
  if (what === 'still') fs.writeFileSync(path.join(OUT, 'stills', name + '.jpg'), body);
  else if (what === 'begin') {
    const file = path.join(OUT, 'shots', name + '.mp4');
    encoder = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', url.searchParams.get('fps'), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '11', '-pix_fmt', 'yuv420p', file], { stdio: ['pipe', 'inherit', 'inherit'] });
    encoder.closed = new Promise((r) => encoder.on('close', r));
  } else if (what === 'frame') { if (!encoder.stdin.write(body)) await new Promise((r) => encoder.stdin.once('drain', r)); }
  else if (what === 'end') { encoder.stdin.end(); await encoder.closed; encoder = null; }
  await route.fulfill({ status: 200, body: 'ok' });
});
const kit = path.join(ROOT, 'tools/film/kit.js');
const load = async () => { for (const f of [kit, ...['shots.js', 'loading.js', 'placement-check.js'].map((n) => path.join(ROOT, 'tools/film', n))]) await page.evaluate(fs.readFileSync(f, 'utf8')); };
await load();
http.createServer((q, s) => {
  const parts = []; q.on('data', (d) => parts.push(d)); q.on('end', async () => {
    const code = Buffer.concat(parts).toString();
    if (q.url === '/quit') { s.end('bye'); await browser.close(); process.exit(0); }
    try {
      if (q.url === '/kit') await load();
      const n = errors.length, r = await page.evaluate(`(async()=>{const F=window.F,THREE=F.THREE,G=window.__game,$=window.__in;${code}\n})()`);
      s.end(JSON.stringify(r ?? null) + (errors.length > n ? '\nERRORS ' + errors.slice(n, n + 4).join('\n') : ''));
    } catch (e) { s.statusCode = 500; s.end(String(e.stack || e).slice(0, 1500)); }
  });
}).listen(port, '127.0.0.1', () => console.log('studio ready on ' + port));
