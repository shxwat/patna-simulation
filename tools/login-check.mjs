// Accounts end to end, without Google and without Cloudflare: the real server code (functions/api) on an SQLite file in memory.
//   node tools/login-check.mjs [api|title|travel|leave|feedback ...]     SHOTS=<folder> keeps pictures
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { launch, openPage } from './headless.mjs';
import { fresh, saveKey } from '../src/gameplay/career-save.js';
import { onRequest } from '../functions/api/[[path]].js';

const SITE = 'https://stage.patnasimulation.site', GAME = 'https://game.local';
// D1's interface over SQLite
function database() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(new URL('../deploy/cloudflare/login/schema.sql', import.meta.url), 'utf8'));
  const prepare = (sql) => ({ bind: (...values) => ({
    first: async () => db.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...values) }),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
  }) });
  return { prepare, batch: (list) => Promise.all(list.map((one) => one.run())), rows: (sql) => db.prepare(sql).all(), exec: (sql) => db.exec(sql) };
}
// Google: whoever is named in `who` signs in
let who = { sub: '1001', given_name: 'Asha' }, spoil = null, lastNonce = '';
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (String(input) !== 'https://oauth2.googleapis.com/token') return realFetch(input, init);
  const sent = init.body;
  if (sent.get('code') !== 'good' || !sent.get('code_verifier') || sent.get('client_secret') !== 'secret') return new Response('{}', { status: 400 });
  const claims = { iss: 'https://accounts.google.com', aud: 'client', exp: Date.now() / 1000 + 3600, nonce: lastNonce, ...who, ...spoil };
  return new Response(JSON.stringify({ id_token: ['e30', Buffer.from(JSON.stringify(claims)).toString('base64url'), 'x'].join('.') }));
};
const setup = () => ({ DB: database(), GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret', OWNER_GOOGLE: '7' });

const areas = {
  async api() {
    const env = setup(), jar = new Map();
    const call = async (method, path, { body, origin = SITE, cookies = jar, host = SITE, on = env, ip = '10.0.0.1' } = {}) => {
      const headers = { 'CF-Connecting-IP': ip, Cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '), ...(origin ? { Origin: origin } : {}) };
      const answer = await onRequest({ request: new Request(host + path, { method, headers, body }), env: on });
      for (const line of answer.headers.getSetCookie()) {
        assert.match(line, /^__Host-.*Path=\/; Secure; HttpOnly; SameSite=Lax/);
        const [, name, value] = line.match(/^([^=]+)=([^;]*)/); if (/Max-Age=0/.test(line)) cookies.delete(name); else cookies.set(name, value);
      }
      return answer;
    };
    const me = async (options) => (await call('GET', '/api/me', options)).json();
    const signIn = async (cookies = jar, change = {}) => {
      const to = new URL((await call('GET', '/api/auth/start?popup=1', { cookies })).headers.get('Location')).searchParams;
      assert.equal(to.get('redirect_uri'), SITE + '/api/auth/callback'); assert.equal(to.get('scope'), 'openid profile');
      lastNonce = to.get('nonce');
      return call('GET', '/api/auth/callback?' + new URLSearchParams({ code: 'good', state: to.get('state'), ...change }), { cookies });
    };
    assert.deepEqual(await me({ on: {} }), { login: false, player: null });
    assert.deepEqual(await me({ host: 'https://elsewhere.example' }), { login: false, player: null });
    assert.deepEqual(await me(), { login: true, player: null });
    // a forged or broken answer signs nobody in
    assert.equal((await signIn(jar, { state: 'other' })).status, 400);
    assert.equal((await signIn(jar, { code: 'bad' })).status, 400);
    for (spoil of [{ aud: 'other app' }, { iss: 'https://evil.example' }, { nonce: 'old' }, { exp: 1 }]) assert.equal((await signIn()).status, 400);
    spoil = null;
    assert.equal(jar.has('__Host-patna'), false); assert.equal(env.DB.rows('SELECT * FROM players').length, 0);

    assert.equal((await signIn()).status, 200);
    const asha = await me(); assert.equal(asha.player.name, 'Asha'); assert.equal(asha.save, null);
    const put = (value, more) => call('PUT', '/api/save', { body: typeof value === 'string' ? value : JSON.stringify(value), ...more });
    assert.deepEqual(await (await put({ cash: 10, at: 2000 })).json(), { stored: true });
    assert.deepEqual(await (await put({ cash: 5, at: 1000 })).json(), { stored: false });      // the older one arrives late
    assert.equal((await me()).save.cash, 10);
    assert.equal((await put('nonsense')).status, 400); assert.equal((await put({ cash: 1 })).status, 400);
    assert.equal((await put({ at: 3000, pad: 'x'.repeat(20000) })).status, 413);
    assert.equal((await put({ cash: 0, at: 9000 }, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await put({ cash: 0, at: 9000 }, { origin: null })).status, 403);
    assert.equal((await put({ cash: 0, at: 9000 }, { cookies: new Map() })).status, 401);
    await put({ cash: 11, at: Date.now() + 1e9 }); assert.ok((await me()).saved <= Date.now());

    // another player sees nothing of it, and the first one signs in again to the same account
    const other = new Map(); who = { sub: '1002', given_name: '<b>Ravi</b>' };
    await signIn(other); assert.equal((await me({ cookies: other })).save, null);
    who = { sub: '1001', given_name: 'Asha' };
    const laptop = new Map(); await signIn(laptop);
    assert.equal((await me({ cookies: laptop })).player.id, asha.player.id); assert.equal((await me({ cookies: laptop })).save.cash, 11);
    assert.equal(env.DB.rows('SELECT * FROM players').length, 2);
    assert.ok(!JSON.stringify(env.DB.rows('SELECT * FROM sessions')).includes(jar.get('__Host-patna')));
    const kept = new Map(jar);
    await call('POST', '/api/logout'); assert.equal((await me()).player, null); assert.equal((await me({ cookies: kept })).player, null);
    assert.ok((await me({ cookies: laptop })).player);
    assert.equal((await call('DELETE', '/api/me', { cookies: laptop, origin: 'https://evil.example' })).status, 403);
    await call('DELETE', '/api/me', { cookies: laptop });
    assert.deepEqual(env.DB.rows('SELECT name FROM players').map((r) => r.name), ['<b>Ravi</b>']); assert.equal(env.DB.rows('SELECT * FROM sessions').length, 1);
    assert.equal((await call('GET', '/api/other')).status, 404);

    // ---------- feedback ----------
    const nobody = new Map(), write = (value, more) => call('POST', '/api/feedback', { cookies: nobody, body: typeof value === 'string' ? value : JSON.stringify(value), ...more });
    const good = { kind: 'bug', message: ' <img src=x onerror=alert(1)> stuck in a wall ', contact: '', info: { place: 'Digha' } };
    const written = () => env.DB.rows('SELECT * FROM feedback ORDER BY id');
    for (const bad of ['nonsense', 'null', '[]', '{}', { ...good, message: 'hi' }, { ...good, message: 5 }, { ...good, kind: 'spam' }, { ...good, info: 'x'.repeat(1600) }, { ...good, pad: 'x'.repeat(13000) }])
      assert.equal((await write(bad)).status, 400);
    for (const origin of ['https://evil.example', null]) assert.equal((await write(good, { origin })).status, 403);
    assert.equal(written().length, 0);
    assert.equal((await write({ ...good, message: 'y'.repeat(3000), contact: 'c'.repeat(300) })).status, 201);
    assert.deepEqual([written()[0].message.length, written()[0].contact.length], [2000, 120]);
    for (let i = 0; i < 4; i++) assert.equal((await write(good)).status, 201);
    assert.equal((await write(good)).status, 429); assert.equal((await write(good, { ip: '10.0.0.2' })).status, 201);
    assert.ok(!JSON.stringify(written()).includes('10.0.0.'));
    // yesterday's connection is forgotten, last year's message is gone
    env.DB.exec(`UPDATE feedback SET created = created - 86400000 * 30 WHERE id = 2; UPDATE feedback SET created = created - 86400000 * 366 WHERE id = 1`);
    assert.equal((await write(good, { ip: '10.0.0.3' })).status, 201);
    assert.deepEqual(written().map((r) => [r.id, !!r.sender]), [[2, false], [3, true], [4, true], [5, true], [6, true], [7, true]]);
    // only the owner reads
    const owner = new Map(); who = { sub: '7', given_name: 'Owner' }; await signIn(owner);
    for (const method of ['GET', 'PATCH', 'DELETE']) {
      const body = method === 'GET' ? undefined : '{"id":3,"done":true}';
      assert.equal((await call(method, '/api/feedback', { cookies: nobody, body })).status, 401); assert.equal((await call(method, '/api/feedback', { cookies: other, body })).status, 403);
      assert.equal((await call(method, '/api/feedback', { cookies: owner, body, on: { ...env, OWNER_GOOGLE: undefined } })).status, 403);
      if (body) assert.equal((await call(method, '/api/feedback', { cookies: owner, body, origin: 'https://evil.example' })).status, 403);
    }
    const list = async (query = '') => (await (await call('GET', '/api/feedback' + query, { cookies: owner })).json()).messages;
    assert.deepEqual((await list()).map((m) => m.id), [7, 6, 5, 4, 3, 2]); assert.deepEqual((await list('?before=4')).map((m) => m.id), [3, 2]);
    assert.equal((await list())[0].message, good.message.trim()); assert.equal('sender' in (await list())[0], false);
    await call('PATCH', '/api/feedback', { cookies: owner, body: '{"id":3,"done":true}' }); await call('DELETE', '/api/feedback', { cookies: owner, body: '{"id":4}' });
    assert.deepEqual((await list()).map((m) => [m.id, m.done]), [[7, 0], [6, 0], [5, 0], [3, 1], [2, 0]]);
    env.DB.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000) INSERT INTO feedback (created, kind, message, contact, info, sender) SELECT " + Date.now() + ", 'bug', 'spam', '', '{}', i FROM n");
    assert.equal((await write(good, { ip: '10.0.0.9' })).status, 429); assert.equal((await list()).length, 100);
  },
  title: () => browserRun('title'),
  travel: () => browserRun('travel'),   // the save goes to another computer
  leave: () => browserRun('leave'),     // sign out, in again from inside the game, delete
  feedback: () => browserRun('feedback'),   // written on the title and in the game, read on the private page
};

async function browserRun(part) {
  const shellOnly = part === 'title';
  const env = setup(), shots = process.env.SHOTS; let down = false;
  who = { sub: '1001', given_name: 'Asha' };
  const computer = async (save) => {
    const { browser, context } = await launch({ width: 1280, height: 720 });
    await context.addInitScript(([key, value]) => {
      window.__accounts = true;
      if (value && !localStorage.getItem('seeded')) { localStorage.setItem('seeded', '1'); localStorage.setItem(key, value); }
    }, [saveKey, save ? JSON.stringify(save) : '']);
    const open = async (query = '') => {
      const opened = await openPage(context, '?debug&live=0&q=low&loc=marine-drive' + query, { secure: true, shellOnly });
      opened.page.setDefaultTimeout(shellOnly ? 15000 : 120000); return opened;
    };
    await context.route(GAME + '/api/**', async (route) => {
      if (down) return route.abort();
      const asked = route.request(), headers = await asked.allHeaders(), url = asked.url().replace(GAME, SITE);
      const answer = await onRequest({ env, request: new Request(url, { method: asked.method(), body: asked.postData() ?? undefined,
        headers: { Cookie: headers.cookie ?? '', ...(headers.origin ? { Origin: headers.origin.replace(GAME, SITE) } : {}) } }) });
      const out = Object.fromEntries(answer.headers); if (answer.headers.getSetCookie().length) out['set-cookie'] = answer.headers.getSetCookie().join('\n');
      if (answer.status !== 302) return route.fulfill({ status: answer.status, headers: out, body: await answer.text() });
      // Google's page: whoever it is agrees at once
      const to = new URL(out.location).searchParams; lastNonce = to.get('nonce'); delete out.location;
      const back = GAME + '/api/auth/callback?' + new URLSearchParams({ code: 'good', state: to.get('state') });
      return route.fulfill({ status: 200, headers: { ...out, 'content-type': 'text/html' }, body: `<script>location.replace(${JSON.stringify(back)})</script>` });
    });
    return { browser, context, open };
  };
  const word = (page) => page.locator('#playCity strong').textContent();
  const is = (page, text) => page.waitForFunction((text) => document.querySelector('#playCity strong').textContent === text, text);
  const signIn = async (page, button) => { const popup = page.waitForEvent('popup'); await button.click(); const window = await popup; if (!window.isClosed()) await window.waitForEvent('close'); };
  const playing = (page) => page.waitForFunction(() => window.__game && !document.getElementById('loading'));
  const stored = () => JSON.parse(env.DB.rows('SELECT save FROM players')[0]?.save ?? 'null');

  async function feedback(first, others) {
    const { page, errors } = await first.open();
    const says = (text) => page.waitForFunction((text) => document.querySelector('[data-pane="feedback"] .about').textContent.includes(text), text);
    const field = page.locator('#pause textarea'), contact = page.locator('#pause .pane input[type="text"]'), written = () => env.DB.rows('SELECT * FROM feedback ORDER BY id');
    const shot = async (name, of = page) => { if (shots) { await of.waitForTimeout(300); await of.screenshot({ path: `${shots}/${name}.png` }); } };
    assert.equal(await page.locator('#watchFilm, #filmPlayer').count(), 0);
    await page.locator('#titleFeedback').click(); await field.waitFor(); await shot('feedback-title');
    await field.click(); await page.keyboard.type('hi'); await page.locator('[data-act="send"]').click(); await says('Write a few words'); assert.equal(written().length, 0);
    // letters, arrows and Enter that steer the menu elsewhere are text here
    await field.fill(''); await page.keyboard.type('was d e m swap'); await page.keyboard.press('ArrowLeft'); await page.keyboard.type('X'); await page.keyboard.press('Enter');
    assert.equal(await field.inputValue(), 'was d e m swaX\np');
    down = true; await page.locator('[data-act="send"]').click(); await says('No connection'); assert.equal(await field.inputValue(), 'was d e m swaX\np'); down = false;
    await page.locator('[data-act="send"]').click(); await says('Thank you'); assert.equal(await field.inputValue(), '');
    assert.equal(written()[0].kind, 'bug'); assert.equal(JSON.parse(written()[0].info).place, 'Title');
    await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => document.activeElement.id), 'titleFeedback'); await shot('title-ready');

    await page.locator('#playCity').click(); await playing(page); await page.waitForTimeout(3000);
    await page.keyboard.press('Escape'); await page.locator('#pause [data-act="feedback"]').waitFor(); await shot('pause');
    await page.locator('#pause nav [data-act="feedback"]').click(); await page.locator('#pause nav[data-for="feedback"] [data-tab="idea"]').click();
    assert.match(await field.getAttribute('placeholder'), /better/);
    const stood = await page.evaluate(() => [__game.walker.x, __game.walker.z]);
    await field.click(); await page.keyboard.type('More tea stalls, wwwww please <b>now</b>'); await page.keyboard.press('Tab'); await page.keyboard.type('+91 00000 00000');
    assert.equal(await contact.inputValue(), '+91 00000 00000'); await shot('feedback-game');
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await says('Thank you'); await shot('feedback-sent');
    const info = JSON.parse(written()[1].info); assert.equal(written()[1].kind, 'idea'); assert.equal(written()[1].contact, '+91 00000 00000');
    assert.ok(info.place && info.place !== 'Title' && info.vehicle === 'on foot' && info.fps > 0 && Math.abs(info.x - stood[0]) < 2, JSON.stringify(info));
    for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('pause').classList.contains('hidden'));
    assert.deepEqual(await page.evaluate(() => [__game.walker.x, __game.walker.z]).then(([x, z]) => Math.hypot(x - stood[0], z - stood[1]) < .5), true);

    // the private page: a stranger, then the owner
    const second = await computer(null); others.push(second.browser);
    const read = await second.context.newPage(); read.on('pageerror', (e) => errors.push(e.message));
    await read.route(GAME + '/feedback.html', (route) => route.fulfill({ contentType: 'text/html', body: fs.readFileSync(new URL('../feedback.html', import.meta.url)) }));
    await read.goto(GAME + '/feedback.html'); await read.getByText('Sign in with the owner').waitFor(); assert.equal(await read.locator('nav').isVisible(), false);
    who = { sub: '1001', given_name: 'Asha' }; await signIn(read, read.locator('#in')); await read.getByText('This page is private.').waitFor(); assert.equal(await read.locator('article').count(), 0);
    await second.context.clearCookies(); await read.reload();
    who = { sub: '7', given_name: 'Owner' }; await signIn(read, read.locator('#in')); await read.locator('article').nth(1).waitFor(); await shot('feedback-page', read);
    assert.match(await read.locator('article').first().innerText(), /Suggestion[^]*wwwww please <b>now<\/b>[^]*Answer to: \+91/);
    await read.locator('article').first().getByRole('button', { name: 'Done' }).click(); await read.waitForFunction(() => document.querySelectorAll('article').length === 1);
    read.on('dialog', (d) => d.accept()); await read.locator('article').getByRole('button', { name: 'Delete' }).click(); await read.getByText('Nothing here yet.').waitFor();
    assert.deepEqual(written().map((r) => [r.kind, r.done]), [['idea', 1]]);
    assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []);
  }

  const first = await computer({ ...fresh(), cash: 4200 }), others = [];
  try {
    if (shellOnly) {
      const { page, errors } = await first.open();
      await page.locator('#signIn').waitFor({ timeout: 20000 }); assert.equal(await word(page), 'Play as Guest');
      assert.deepEqual(await page.locator('#modes button:visible strong').allTextContents().then((all) => all.slice(0, 2)), ['Continue with Google', 'Play as Guest']);
      if (shots) await page.screenshot({ path: shots + '/title-guest.png' });
      await signIn(page, page.locator('#signIn')); await is(page, 'Play');
      assert.equal(await page.locator('#signIn').isVisible(), false); assert.equal(await page.locator('#playCity small').textContent(), 'Asha');
      assert.equal(await page.evaluate(() => document.activeElement.id), 'playCity');
      if (shots) { await page.waitForTimeout(400); await page.screenshot({ path: shots + '/title-player.png' }); }
      await page.waitForTimeout(300); assert.equal(stored().cash, 4200);   // a guest's progress comes along
      await page.reload(); await is(page, 'Play'); assert.equal(await page.locator('#signIn').isVisible(), false);
      // without a line the last answer stands
      down = true; await page.reload(); await is(page, 'Play'); assert.equal(await page.locator('#playCity small').textContent(), 'Asha'); down = false;
      assert.deepEqual(errors.filter((e) => !/Failed to load resource/.test(e)), []);
      return;
    }
    if (part === 'feedback') return await feedback(first, others);
    const { page, errors } = await first.open();
    await page.locator('#signIn').waitFor({ timeout: 20000 }); await signIn(page, page.locator('#signIn')); await is(page, 'Play');
    await page.locator('#playCity').click(); await playing(page);
    if (part === 'travel') {
      const from = await page.evaluate(() => [__game.walker.x, __game.walker.z]);
      await page.keyboard.down('s'); await page.waitForFunction(([x, z]) => Math.hypot(__game.walker.x - x, __game.walker.z - z) > 3, from); await page.keyboard.up('s');
      await page.waitForFunction(() => __game.walker.speed < .1);
      const stood = await page.evaluate(() => [__game.walker.x, __game.walker.z]);
      await page.evaluate(() => dispatchEvent(new Event('pagehide')));   // Playwright cannot answer a page that is really gone
      for (let i = 0; i < 40 && !stored()?.freePose; i++) await new Promise((go) => setTimeout(go, 100));
      assert.ok(Math.hypot(stored().freePose.x - stood[0], stored().freePose.z - stood[1]) < .5); assert.equal(stored().cash, 4200);

      // the other computer, first as a guest
      const second = await computer(null); others.push(second.browser);
      const { page: other, errors: errors2 } = await second.open();
      await other.waitForFunction(() => document.getElementById('loading').dataset.choosing); assert.equal(await word(other), 'Play as Guest');
      await signIn(other, other.locator('#signIn')); await is(other, 'Continue');
      await other.locator('#playCity').click(); await playing(other);
      const woke = await other.evaluate(() => [__game.walker.x, __game.walker.z, __game.career.state.cash]);
      assert.ok(Math.hypot(woke[0] - stood[0], woke[1] - stood[1]) < .5); assert.equal(woke[2], 4200);
      assert.deepEqual([...errors, ...errors2], []);
      return;
    }
    await page.waitForFunction(() => Object.entries(localStorage).some(([key, value]) => key.startsWith('patna.career.v1.') && JSON.parse(value).freePose));
    const account = async () => { await page.keyboard.press('Escape'); await page.locator('#pause [data-act="settings"]').click(); await page.locator('#pause nav [data-tab="account"]').click(); };
    await account(); assert.match(await page.locator('.rows[data-tab="account"]').innerText(), /Asha\s+Sign out\s+Delete account/);
    if (shots) await page.screenshot({ path: shots + '/account.png' });
    await page.locator('[data-act="signOut"]').click();
    await page.waitForFunction(() => !window.__game && document.querySelector('#playCity strong')?.textContent === 'Play as Guest');
    assert.equal(env.DB.rows('SELECT * FROM players').length, 1);
    // in again from inside the game, then the account goes for good
    await page.locator('#playCity').click(); await playing(page); await account();
    await signIn(page, page.locator('#pause [data-act="signIn"]')); await page.waitForFunction(() => !window.__game); await is(page, 'Continue');
    await page.waitForFunction(() => document.getElementById('loading')?.dataset.choosing); await page.locator('#titleSettings').click(); await page.locator('#pause nav [data-tab="account"]').click();
    await page.locator('[data-act="forget"]').click(); assert.equal(env.DB.rows('SELECT * FROM players').length, 1);
    await page.locator('[data-act="forget"]').click(); await is(page, 'Continue as Guest');
    assert.equal(env.DB.rows('SELECT * FROM players').length + env.DB.rows('SELECT * FROM sessions').length, 0);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('patna.career.v1.')).length), 0);
    assert.deepEqual(errors, []);
  } finally { await Promise.all([first.browser, ...others].map((browser) => browser.close())); }
}

for (const name of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(areas)) { const from = Date.now(); await areas[name](); console.log('PASS', name, Math.round((Date.now() - from) / 1000) + ' s'); }
