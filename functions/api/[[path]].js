// Player accounts on Cloudflare Pages Functions: "Continue with Google" and the save that follows the player.
//
//   GET    /api/me             { login, player: { id, name } | null, save, saved }
//   GET    /api/auth/start     to Google (?popup=1 from the title's small window)
//   GET    /api/auth/callback  back from Google
//   PUT    /api/save           the save as JSON, with the time it was made in `at`
//   POST   /api/logout
//   DELETE /api/me             the account and everything stored with it
//   POST   /api/feedback       a message from anybody who plays (src/ui/feedback.js)
//   GET    /api/feedback       the messages, newest first, ?before=<id> for older ones  } only for the owner's own
//   PATCH  /api/feedback       { id, done }                                             } account (feedback.html)
//   DELETE /api/feedback       { id }                                                   }
//
// Bindings of the Pages project: DB (D1, deploy/cloudflare/login/schema.sql), GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
// and OWNER_GOOGLE, the Google account number that may read the feedback.
// Without them /api/me answers login: false and the title offers no sign-in. Playing never needs any of this.
const HOSTS = ['patnasimulation.site', 'stage.patnasimulation.site', 'localhost'];   // those named to Google as redirect addresses
const SESSION = '__Host-patna', FLOW = '__Host-patna-flow';
const DAYS = 180, DAY = 86400000, SAVE_MAX = 16384;
const A_DAY = 5, ALL_A_DAY = 1000;   // feedback messages from one connection, and from everybody

const encoder = new TextEncoder();
const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (bytes = 32) => base64url(crypto.getRandomValues(new Uint8Array(bytes)));
const sha256 = async (text) => base64url(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
const cookie = (name, value, seconds) => `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${seconds}`;
const readCookie = (request, name) => (request.headers.get('Cookie') || '').split(/;\s*/).find((part) => part.startsWith(name + '='))?.slice(name.length + 1);
const SAFE = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };

function respond(body, { status = 200, type = 'application/json', cookies = [], headers = {} } = {}) {
  const response = new Response(body, { status, headers: { ...SAFE, ...(body == null ? {} : { 'Content-Type': type }), ...headers } });
  for (const value of cookies) response.headers.append('Set-Cookie', value);
  return response;
}
const json = (value, options) => respond(JSON.stringify(value), options);

async function signedIn(request, env) {
  const token = readCookie(request, SESSION);
  if (!token) return null;
  return env.DB.prepare('SELECT players.* FROM sessions JOIN players ON players.id = sessions.player WHERE sessions.token = ? AND sessions.expires > ?')
    .bind(await sha256(token), Date.now()).first();
}

// ---------- Google ----------
const redirectAddress = (url) => url.origin + '/api/auth/callback';

async function start(url, env) {
  const state = random(), nonce = random(), verifier = random(48), popup = url.searchParams.get('popup') === '1' ? '1' : '0';
  const to = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  to.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: redirectAddress(url), response_type: 'code', scope: 'openid profile',
    state, nonce, code_challenge: await sha256(verifier), code_challenge_method: 'S256', prompt: 'select_account',
  });
  return respond(null, { status: 302, headers: { Location: to.href }, cookies: [cookie(FLOW, [state, nonce, verifier, popup].join('.'), 600)] });
}

// The answer comes straight from Google over TLS, so its claims are checked and its signature is not (OpenID Connect Core 3.1.3.7).
async function identity(code, verifier, nonce, url, env) {
  const answer = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: redirectAddress(url), grant_type: 'authorization_code', code_verifier: verifier }),
  });
  if (!answer.ok) throw Error('token ' + answer.status);
  const part = (await answer.json()).id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0))));
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss) || claims.aud !== env.GOOGLE_CLIENT_ID ||
    claims.nonce !== nonce || !(claims.exp * 1000 > Date.now()) || !claims.sub) throw Error('claims');
  return claims;
}

const page = (ok, popup) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Patna Simulation</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b1218;color:#fff;font:600 18px system-ui}</style>
<p>${ok ? 'Signed in. You can close this window.' : 'Sign-in did not finish. You can close this window and try again.'}</p>
<script>new BroadcastChannel('patna.account').postMessage('${ok ? 'in' : 'failed'}');${popup ? 'close()' : "location.replace('/')"}</script></html>`;

async function callback(request, url, env) {
  const [state, nonce, verifier, popup] = (readCookie(request, FLOW) || '').split('.');
  const done = (ok, cookies = []) => respond(page(ok, popup === '1'), {
    status: ok ? 200 : 400, type: 'text/html; charset=utf-8', cookies: [cookie(FLOW, '', 0), ...cookies],
    headers: { 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'" },
  });
  const code = url.searchParams.get('code');
  if (!state || !code || url.searchParams.get('state') !== state) return done(false);
  let claims;
  try { claims = await identity(code, verifier, nonce, url, env); }
  catch (error) { console.error('[login]', error.message); return done(false); }
  const now = Date.now(), name = String(claims.given_name || claims.name || 'Player').trim().slice(0, 40) || 'Player';
  const player = await env.DB.prepare('INSERT INTO players (id, google, name, created) VALUES (?, ?, ?, ?) ON CONFLICT (google) DO UPDATE SET name = excluded.name RETURNING id')
    .bind(random(12), claims.sub, name, now).first();
  const token = random();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    env.DB.prepare('INSERT INTO sessions (token, player, expires) VALUES (?, ?, ?)').bind(await sha256(token), player.id, now + DAYS * DAY),
    ...tidy(env, now),
  ]);
  return done(true, [cookie(SESSION, token, DAYS * 86400)]);
}

// ---------- the save ----------
async function save(request, env, player) {
  const text = await request.text();
  if (text.length > SAVE_MAX) return json({ error: 'too large' }, { status: 413 });
  let at;
  try { const value = JSON.parse(text); at = value && !Array.isArray(value) && value.at; } catch { /* answered below */ }
  if (!Number.isSafeInteger(at) || at <= 0) return json({ error: 'not a save' }, { status: 400 });
  at = Math.min(at, Date.now());   // a clock that runs ahead must not lock out later saves
  // the later one stays, whichever computer's arrives last
  const { meta } = await env.DB.prepare('UPDATE players SET save = ?, saved = ? WHERE id = ? AND saved <= ?').bind(text, at, player.id, at).run();
  return json({ stored: meta.changes > 0 });
}

// ---------- feedback ----------
// what the privacy page promises: the connection is forgotten after its day, the message after a year
const tidy = (env, now) => [
  env.DB.prepare("UPDATE feedback SET sender = '' WHERE sender != '' AND created < ?").bind(Math.floor(now / DAY) * DAY),
  env.DB.prepare('DELETE FROM feedback WHERE created < ?').bind(now - 365 * DAY),
];
const text = (value, most) => (typeof value === 'string' ? value.trim().slice(0, most) : '');
async function receive(request, env) {
  const body = await request.text();
  let sent = null;
  if (body.length <= 12000) try { sent = JSON.parse(body); } catch { /* answered below */ }
  const message = text(sent?.message, 2000), info = JSON.stringify(sent?.info ?? {});
  if (message.length < 5 || !['bug', 'idea', 'other'].includes(sent.kind) || info.length > 1500) return json({ error: 'not a message' }, { status: 400 });
  // The connection is counted for one day under a name that nobody can turn back into its address.
  const now = Date.now(), day = Math.floor(now / DAY);
  const sender = await sha256([env.GOOGLE_CLIENT_SECRET, day, request.headers.get('CF-Connecting-IP')].join());
  const count = await env.DB.prepare('SELECT count(*) AS everybody, coalesce(sum(sender = ?), 0) AS mine FROM feedback WHERE created >= ?').bind(sender, day * DAY).first();
  if (count.mine >= A_DAY || count.everybody >= ALL_A_DAY) return json({ error: 'enough for today' }, { status: 429 });
  await env.DB.batch([
    env.DB.prepare('INSERT INTO feedback (created, kind, message, contact, info, sender) VALUES (?, ?, ?, ?, ?, ?)').bind(now, sent.kind, message, text(sent.contact, 120), info, sender),
    ...tidy(env, now),
  ]);
  return json({}, { status: 201 });
}
async function read(request, url, env) {
  if (request.method === 'GET') {
    const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
    const { results } = await env.DB.prepare('SELECT id, created, kind, message, contact, info, done FROM feedback WHERE id < ? ORDER BY id DESC LIMIT 100').bind(before).all();
    return json({ messages: results });
  }
  const { id, done } = await request.json().catch(() => ({}));
  if (!Number.isSafeInteger(id)) return json({ error: 'which one' }, { status: 400 });
  if (request.method === 'DELETE') await env.DB.prepare('DELETE FROM feedback WHERE id = ?').bind(id).run();
  else await env.DB.prepare('UPDATE feedback SET done = ? WHERE id = ?').bind(done ? 1 : 0, id).run();
  return json({});
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url), route = request.method + ' ' + url.pathname;
  const login = !!(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) && HOSTS.includes(url.hostname);
  try {
    if (!login) return route === 'GET /api/me' ? json({ login: false, player: null }) : json({ error: 'no accounts here' }, { status: 404 });
    if (route === 'GET /api/auth/start') return await start(url, env);
    if (route === 'GET /api/auth/callback') return await callback(request, url, env);
    // another site can neither save nor delete in the player's name
    if (request.method !== 'GET' && request.headers.get('Origin') !== url.origin) return json({ error: 'origin' }, { status: 403 });
    if (route === 'POST /api/logout') {
      const token = readCookie(request, SESSION);
      if (token) await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(await sha256(token)).run();
      return json({}, { cookies: [cookie(SESSION, '', 0)] });
    }
    if (route === 'POST /api/feedback') return await receive(request, env);
    const reading = ['GET /api/feedback', 'PATCH /api/feedback', 'DELETE /api/feedback'].includes(route);
    if (!reading && !['GET /api/me', 'DELETE /api/me', 'PUT /api/save'].includes(route)) return json({ error: 'not found' }, { status: 404 });
    const player = await signedIn(request, env);
    if (route === 'GET /api/me')
      return json(player ? { login, player: { id: player.id, name: player.name }, save: player.save ? JSON.parse(player.save) : null, saved: player.saved } : { login, player: null });
    if (!player) return json({ error: 'signed out' }, { status: 401 });
    if (route === 'PUT /api/save') return await save(request, env, player);
    if (reading) return env.OWNER_GOOGLE && player.google === env.OWNER_GOOGLE ? await read(request, url, env) : json({ error: 'private' }, { status: 403 });
    await env.DB.batch([
      env.DB.prepare('DELETE FROM sessions WHERE player = ?').bind(player.id),
      env.DB.prepare('DELETE FROM players WHERE id = ?').bind(player.id),
    ]);
    return json({}, { cookies: [cookie(SESSION, '', 0)] });
  } catch (error) {
    console.error('[api]', route, error);
    return json({ error: 'try again later' }, { status: 503 });
  }
}
