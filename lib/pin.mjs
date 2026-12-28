// One PIN for the whole site. APP_PIN and SESSION_KEY are Cloudflare secrets, never files.
// While APP_PIN is not set, the lock is off.
import { DurableObject } from 'cloudflare:workers';

const COOKIE = 'gt';
const MONTH = 30 * 24 * 3600;
const TRIES = 5;          // wrong PINs before a lock
const FIRST_LOCK = 15 * 60; // seconds; each next lock is twice as long
const MAX_LOCK = 24 * 3600;
// the browser fetches these without the cookie: the install flow and the PIN page icon
const PUBLIC_PATHS = ['/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png', '/icons/apple-touch-icon.png', '/icons/favicon-32.png', '/icons/favicon.svg'];

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

// XOR over every byte: it never stops at the first wrong character
function same(a, b) {
  const x = enc.encode(a), y = enc.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

// the key mixes in the PIN, so changing APP_PIN or SESSION_KEY signs everyone out
async function sign(env, expiry) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(env.SESSION_KEY + '|' + env.APP_PIN));
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(String(expiry))));
}

async function hasSession(request, env) {
  const match = (request.headers.get('Cookie') || '').split(';').map(c => c.trim()).find(c => c.startsWith(COOKIE + '='));
  const [expiry, signature] = (match ? match.slice(COOKIE.length + 1) : '').split('.');
  if (!/^\d+$/.test(expiry || '') || !signature || Number(expiry) < Date.now() / 1000) return false;
  return same(signature, await sign(env, expiry));
}

const guardFor = (request, env) => env.GUARD.get(env.GUARD.idFromName(request.headers.get('CF-Connecting-IP') || 'unknown'));

// `search` is the query of the first link, kept through the PIN page so a quick-add link still works after it
function lockPage(message, search) {
  const query = search.replace(/[&"<>]/g, c => `&#${c.charCodeAt(0)};`);
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#082f49">
<title>MacroTracker AI</title>
<link rel="icon" type="image/png" href="/icons/favicon-32.png">
<style>
:root { --paper: #082f49; --ink: #f8fafc; --muted: #9fb4c8; --rule: #2c5877; --accent: #38bdf8; --on-accent: #082f49; }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--paper); color: var(--ink); font: 14px/1.5 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; }
form { width: min(320px, 86vw); text-align: center; }
img { width: 72px; height: 72px; border-radius: 16px; }
h1 { font: 700 26px/1.1 -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; letter-spacing: -.015em; margin: 16px 0 20px; }
input, button { width: 100%; font: inherit; padding: 12px; border-radius: 12px; }
input { background: transparent; color: inherit; border: 1px solid var(--rule); text-align: center; font-size: 20px; letter-spacing: .3em; }
input:focus-visible, button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
button { margin-top: 12px; background: var(--accent); color: var(--on-accent); border: 1px solid var(--accent); font-weight: 600; cursor: pointer; }
p { min-height: 21px; margin: 12px 0 0; color: var(--muted); }
</style></head>
<body><form method="post" action="/api/unlock${query}">
<img src="/icons/apple-touch-icon.png" alt="">
<h1>Enter your PIN</h1>
<input type="password" name="pin" inputmode="numeric" autocomplete="off" autofocus required aria-label="PIN">
<p role="alert">${message}</p>
<button type="submit">Unlock</button>
</form></body></html>`;
  return html;
}

// every answer from the lock is never cached; the page has its own strict CSP
function answer(body, status, type, extra = {}) {
  const headers = { 'Cache-Control': 'no-store', ...extra };
  if (type === 'html') Object.assign(headers, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  });
  else if (type === 'json') headers['Content-Type'] = 'application/json';
  return new Response(body, { status, headers });
}
const page = (message, status, search) => answer(lockPage(message, search), status, 'html');
const minutes = seconds => Math.ceil(seconds / 60);
const tooMany = (seconds, search) => page(`Too many tries. Try again in ${minutes(seconds)} minutes.`, 429, search);

async function unlock(request, env, search) {
  const guard = guardFor(request, env);
  const wait = await guard.check();
  if (wait > 0) return tooMany(wait, search);
  let pin = '';
  try { pin = String((await request.formData()).get('pin') || '').trim(); } catch (e) {}
  if (!same(pin, env.APP_PIN)) {
    const { left, wait: locked } = await guard.fail();
    return locked > 0 ? tooMany(locked, search) : page(`Wrong PIN. ${left} ${left === 1 ? 'try' : 'tries'} left.`, 401, search);
  }
  await guard.reset();
  const expiry = Math.floor(Date.now() / 1000) + MONTH;
  const cookie = `${COOKIE}=${expiry}.${await sign(env, expiry)}; Path=/; Max-Age=${MONTH}; HttpOnly; Secure; SameSite=Lax`;
  return answer(null, 303, null, { Location: '/' + search, 'Set-Cookie': cookie });
}

// Runs first on every request. `next` is whatever the site would have done without the lock.
export async function lock(request, env, next) {
  if (!env.APP_PIN) return next();
  const url = new URL(request.url);
  if (request.method === 'POST' && url.pathname === '/api/unlock') return unlock(request, env, url.search);
  if (PUBLIC_PATHS.includes(url.pathname) || await hasSession(request, env)) return next();
  // 401, so a service worker never caches the PIN page
  if (request.method === 'GET' && (request.headers.get('Accept') || '').includes('text/html')) return page('', 401, url.search);
  return answer(JSON.stringify({ error: 'locked' }), 401, 'json');
}

// One per visitor (named by IP). Lives in the worker named in wrangler.toml and is bound as GUARD.
export class Guard extends DurableObject {
  async load() { return (await this.ctx.storage.get('s')) || { fails: 0, strikes: 0, until: 0 }; }
  // seconds left on the lock, 0 when open
  async check() {
    const s = await this.load();
    return Math.max(0, Math.ceil((s.until - Date.now()) / 1000));
  }
  // a wrong PIN: `left` tries before a lock, or `wait` seconds when this one caused it
  async fail() {
    const s = await this.load();
    s.fails++;
    let wait = 0;
    if (s.fails >= TRIES) {
      wait = Math.min(FIRST_LOCK * 2 ** s.strikes, MAX_LOCK);
      s.strikes++;
      s.fails = 0;
      s.until = Date.now() + wait * 1000;
    }
    await this.ctx.storage.put('s', s);
    return { left: TRIES - s.fails, wait };
  }
  async reset() { await this.ctx.storage.deleteAll(); }
}
