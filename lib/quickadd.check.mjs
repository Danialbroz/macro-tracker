// Run: node lib/quickadd.check.mjs  (tests the link parser that lives in index.html)
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const src = html.slice(html.indexOf('const QUICK_ADD ='), html.indexOf('function openQuickAdd()'));
const read = new Function('todayKey', src + 'return readQuickAdd;')(() => '2026-12-30');

const ok = '?name=Chicken%20%26%20rice&kcal=520&protein=42.6&fat=12&carbs=58';
assert.deepEqual(read(ok), { food: { name: 'Chicken & rice', cal: 520, pro: 43, fat: 12, carb: 58 }, date: '2026-12-30', bad: [] });
assert.deepEqual([read(ok + '&date=2026-12-28').date, read(ok + '&date=2026-12-28').bad], ['2026-12-28', []]);
assert.equal(read(ok + '&date=2024-02-29').bad.length, 0);
for (const v of ['', '2026-12-31', '2026-02-30', '2026-13-01', '28-12-2026', '2026-1-5', 'yesterday', '1999-12-31', '<b>'])
  assert.equal(read(ok + '&date=' + encodeURIComponent(v)).bad.length, 1, 'date ' + v);
assert.equal(read(''), null);
assert.equal(read('?_=123'), null);
for (const v of ['', '-5', 'abc', '1e3', 'NaN', 'Infinity', '0x10', '10001', '5,5', '<b>1</b>'])
  assert.equal(read(ok.replace('kcal=520', 'kcal=' + encodeURIComponent(v))).bad.length, 1, v);
assert.equal(read('?name=Egg&kcal=70').bad.length, 3);
assert.equal(read(ok.replace(/name=[^&]*/, 'name=%20')).bad.length, 1);
assert.equal(read(ok.replace(/name=[^&]*/, 'name=' + 'a'.repeat(101))).bad.length, 1);
assert.equal(read('?name=Water&kcal=0&protein=0&fat=0&carbs=0').bad.length, 1);
console.log('quick add: ok');
