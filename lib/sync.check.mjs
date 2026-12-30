// Runs the real sync code from index.html against a fake 5 MB storage. Run: node lib/sync.check.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const from = html.indexOf('(function () {', html.indexOf('// Cloud sync via Puter KV')), code = html.slice(from, html.indexOf('</script>', from));
const PHOTO = 'x'.repeat(136534), wait = ms => new Promise(r => setTimeout(r, ms));

async function run({ hi = 0, unsent = 0, kvError, onLine = true, during }) {
  const d = {}, out = { reads: 0, sets: 0 };
  class Storage {
    getItem(k) { return d[k] ?? null; }
    removeItem(k) { delete d[k]; }
    setItem(k, v) {
      let n = v.length; for (const x in d) if (x !== k) n += d[x].length;
      if (n > 5 * 1024 * 1024) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      d[k] = String(v);
    }
  }
  const localStorage = new Storage(), badge = { style: {} }, w = {};
  const old = Array.from({ length: hi }, (_, i) => ({ id: i + 1, name: 'm', hi: 1, _t: 1 }));
  const mine = Array.from({ length: unsent }, (_, i) => ({ id: 1000 + i, name: 'p', img: PHOTO, _t: 1 }));
  d.sync_user = 'u';
  d.macro_logs = JSON.stringify({ '2026-12-01': old.slice(0, 25), '2026-12-02': old.slice(25), '2026-12-29': [{ id: 9999, name: 'new', _t: 2 }, ...mine] });
  let cloud = JSON.stringify({ logs: { '2026-12-01': old.slice(0, 25), '2026-12-02': old.slice(25) } });
  const puter = {
    auth: { isSignedIn: () => true, getUser: async () => ({ username: 'u' }) },
    kv: { get: async () => { if (kvError) throw kvError; return cloud; }, set: async (k, v) => { out.sets++; cloud = v; } },
    fs: { read: async () => { out.reads++; if (during) { during(localStorage); during = null; } return { text: async () => PHOTO }; }, write: async () => { if (unsent) throw new Error('no upload'); } },
  };
  const document = { createElement: () => badge, getElementById: () => null, body: { appendChild() {} }, addEventListener() {}, visibilityState: 'visible' };
  new Function('Storage', 'localStorage', 'document', 'puter', 'window', 'navigator', 'addEventListener', 'setInterval', 'render', 'location', 'console', code)(
    Storage, localStorage, document, puter, w, { onLine }, () => {}, () => {}, () => {}, { reload() {} }, { error() {} });
  await wait(700);
  const meals = Object.values(JSON.parse(d.macro_logs)).flat();
  return Object.assign(out, { w, badge: badge.style.display === 'block' ? badge.textContent : '', meals, photos: meals.filter(m => m.img), days: JSON.parse(cloud).logs, cloud: Object.values(JSON.parse(cloud).logs).flat() });
}

let r = await run({ hi: 10 });
assert.equal(r.badge, ''); assert.equal(r.photos.length, 10); assert.equal(r.cloud.length, 11);

r = await run({ hi: 50 }); // more photos than fit: syncs anyway, keeps every meal, drops the oldest day's photos
assert.equal(r.badge, ''); assert.equal(r.meals.length, 51); assert.equal(r.cloud.length, 51);
assert.deepEqual(r.photos.map(m => m.id), Array.from({ length: 25 }, (_, i) => i + 26));
const reads = r.reads; await r.w.syncNow(); assert.equal(r.reads, reads, 'dropped photos are not downloaded again');

r = await run({ hi: 30, unsent: 20 }); // photos that never reached Puter are kept
assert.equal(r.photos.filter(m => m.id >= 1000).length, 20); assert.equal(r.badge, '');

r = await run({ hi: 3, during: ls => { const l = JSON.parse(ls.getItem('macro_logs')); l['2026-12-29'].push({ id: 12345, name: 'saved during sync' }); ls.setItem('macro_logs', JSON.stringify(l)); } });
assert.ok(r.meals.some(m => m.id === 12345)); assert.ok(r.cloud.some(m => m.id === 12345));

// moved to another day: newer than the copy other devices still hold on the old day, not deleted, not doubled
r = await run({ hi: 3, during: ls => { const l = JSON.parse(ls.getItem('macro_logs')); l['2026-12-28'] = l['2026-12-29']; l['2026-12-29'] = []; ls.setItem('macro_logs', JSON.stringify(l)); } });
assert.deepEqual(r.days['2026-12-28'].map(m => m.id), [9999]); assert.equal(r.days['2026-12-29'], undefined);
assert.ok(r.days['2026-12-28'][0]._t > 2, 'a move gets a new time'); assert.equal(r.cloud.length, 4);

assert.match((await run({ kvError: { error: { code: 'token_auth_failed', message: 'Authentication failed.' } } })).badge, /Sync failed: Authentication failed\. — tap to retry/);
assert.match((await run({ kvError: Object.assign(new Error('q'), { name: 'QuotaExceededError' }) })).badge, /storage on this device is full/);
assert.match((await run({ kvError: new TypeError('Load failed'), onLine: false })).badge, /no internet/);
assert.match((await run({ kvError: {} })).badge, /unknown error/);
console.log('sync check: ok');
