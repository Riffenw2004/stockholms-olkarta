import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePrice, sortBars, distance, walkMinutes } from '../public/js/pricing.js';
import { openDb, createServer } from '../server/server.mjs';
const now = Date.parse('2027-01-01T12:00:00Z'), ago = d => new Date(now - d * 864e5).toISOString();
const rep = (user, price, d = 0, kind = 'price') => ({ user, kind, price, cl: 40, at: ago(d) });
const ext = { price: 60, cl: 40, sourceDate: '2025-02-18', readAt: '2026-12-30', url: 'x' };

test('inget underlag ger inget pris', () => assert.equal(resolvePrice([], [], now), null));
test('extern källa är aldrig verifierad och blir gammal', () => { const r = resolvePrice([ext], [], now); assert.equal(r.status, 'external'); assert.equal(r.old, true); });
test('källa utan datum påstår inget datum', () => assert.equal(resolvePrice([{ ...ext, sourceDate: null }], [], now).at, null));
test('färsk rapport slår extern källa', () => { const r = resolvePrice([ext], [rep(1, 72)], now); assert.equal(r.price, 72); assert.equal(r.status, 'user'); });
test('tre personer verifierar', () => assert.equal(resolvePrice([], [rep(1, 72, 5), rep(2, 72, 9), rep(3, 72, 20)], now).status, 'verified'));
test('verifiering löper ut', () => assert.equal(resolvePrice([], [rep(1, 72, 100), rep(2, 72, 100), rep(3, 72, 120)], now).status, 'user'));
test('en invändning flaggar, två tar bort externt pris', () => {
  assert.equal(resolvePrice([ext], [rep(1, 60, 0, 'dispute')], now).disputes, 1);
  assert.equal(resolvePrice([ext], [rep(1, 60, 0, 'dispute'), rep(2, 60, 0, 'dispute')], now), null);
  assert.equal(resolvePrice([{ ...ext, sourceDate: null }], [rep(1, 60, 0, 'dispute'), rep(2, 60, 0, 'dispute')], now), null);
});
test('ny prisnivå tar över när flera rapporterar den', () => assert.equal(resolvePrice([], [rep(1, 60, 80), rep(2, 60, 80), rep(3, 60, 80), rep(4, 69, 1), rep(5, 69, 1)], now).price, 69));
test('barer utan pris hamnar sist i båda riktningar', () => {
  const l = [{ name: 'a', fame: 1 }, { name: 'b', fame: 1, beer: { price: 90 } }, { name: 'c', fame: 1, beer: { price: 40 } }];
  assert.deepEqual(sortBars(l, 'cheap').map(b => b.name), ['c', 'b', 'a']); assert.deepEqual(sortBars(l, 'dear').map(b => b.name), ['b', 'c', 'a']);
});
test('avstånd', () => { const d = distance({ lat: 59.3326, lng: 18.0649 }, { lat: 59.3195, lng: 18.0722 }); assert.ok(d > 1450 && d < 1560, d); assert.equal(walkMinutes(800), 13); });

test('API: spara, ersätta, validera, begränsa', async t => {
  const srv = createServer(openDb(':memory:'), { limit: 5 }); await new Promise(r => srv.listen(0, r)); t.after(() => srv.close());
  const base = `http://localhost:${srv.address().port}`;
  const post = (b, cookie) => fetch(base + '/api/reports', { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(b) });
  const s = await (await fetch(base + '/api/state')).json(); assert.ok(s.bars.length > 300); assert.equal(s.reports.length, 0);
  const r = await post({ barId: 'kvarnen', kind: 'price', price: 89, cl: 40 }); assert.equal(r.status, 201);
  const c = r.headers.get('set-cookie').split(';')[0], uid = c.slice(4);
  const l = (await (await post({ barId: 'kvarnen', kind: 'price', price: 92, cl: 40 }, c)).json()).reports;
  assert.equal(l.length, 1); assert.equal(l[0].price, 92); assert.equal(l[0].mine, true); assert.ok(!JSON.stringify(l).includes(uid));
  assert.equal((await (await post({ barId: 'kvarnen', kind: 'price', price: 92, cl: 40 })).json()).reports.length, 2);
  for (const b of [{ barId: 'nope', kind: 'price', price: 50 }, { barId: 'kvarnen', kind: 'price', price: 5 }, { barId: 'kvarnen', kind: 'price', price: '50' }, { barId: 'kvarnen', kind: 'x', price: 50 }, null]) assert.equal((await post(b)).status, 400);
  await post({ barId: 'pelikan', kind: 'price', price: 80 }); await post({ barId: 'pelikan', kind: 'price', price: 80 });
  assert.equal((await post({ barId: 'pelikan', kind: 'price', price: 80 })).status, 429);
  assert.equal((await fetch(base + '/..%2fserver%2fserver.mjs')).status, 404); assert.equal((await fetch(base + '/%')).status, 400);
});

test('ägarens godkännande: rätt konto och rubrik krävs, senaste beslutet vinner', async () => {
  const { parseIssues, issueTitle } = await import('../public/js/store.js');
  const { resolvePrice } = await import('../public/js/pricing.js');
  const i = (title, login, at, state = 'open') => ({ title, state, user: { login }, created_at: at });
  const r = { barId: 'carmen', price: 52, cl: 40, hh: false, kind: 'price' }, now = Date.parse('2027-01-03');
  const a = parseIssues([i(issueTitle(r), 'Agaren', '2027-01-02T00:00:00Z'), i('Ölpris: carmen 45 kr', 'agaren', '2027-01-01T00:00:00Z'), i('Ölpris: carmen 15 kr', 'troll', '2027-01-03T00:00:00Z'), i('Ölpris: akkurat 20 kr', 'agaren', '2027-01-01T00:00:00Z', 'closed'), i('Annat', 'agaren', '2027-01-01T00:00:00Z')], 'agaren');
  assert.equal(a.length, 1); assert.equal(a[0].price, 52); assert.equal(a[0].cl, 40);
  const ext = [{ barId: 'carmen', price: 49, cl: null, readAt: '2026-12-30' }];
  assert.equal(resolvePrice(ext, a, now).status, 'approved'); assert.equal(resolvePrice(ext, a, now).price, 52);
  const d = parseIssues([i(issueTitle({ ...r, price: 49, cl: null, kind: 'dispute' }), 'agaren', '2027-01-02T00:00:00Z')], 'agaren');
  assert.equal(resolvePrice(ext, d, now), null);
});
