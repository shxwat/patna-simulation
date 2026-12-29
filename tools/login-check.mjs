// Accounts end to end, without Google and without Cloudflare: the real server code (functions/api) on an SQLite file in memory.
//   node tools/login-check.mjs [api|title|travel|leave ...]     SHOTS=<folder> keeps pictures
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
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
  }) });
  return { prepare, batch: (list) => Promise.all(list.map((one) => one.run())), rows: (sql) => db.prepare(sql).all() };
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
const setup = () => ({ DB: database(), GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'secret' });

const areas = {
  async api() {
    const env = setup(), jar = new Map();
    const call = async (method, path, { body, origin = SITE, cookies = jar, host = SITE, on = env } = {}) => {
      const headers = { Cookie: [...cookies].map(([k, v]) => k + '=' + v).join('; '), ...(origin ? { Origin: origin } : {}) };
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
  },
  title: () => browserRun('title'),
  travel: () => browserRun('travel'),   // the save goes to another computer
  leave: () => browserRun('leave'),     // sign out, in again from inside the game, delete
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
