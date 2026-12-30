import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as g from '../server/game.mjs';
import { createServer } from '../server/server.mjs';
import { timeline } from '../public/js/reveal.js';

const ballots = (yes, no) => Object.fromEntries([...Array(yes + no)].map((_, i) => [`p${i}`, i < yes]));

test('the rule: any disagreement exposes exactly one, always from the smaller side', () => {
  for (let n = 3; n <= 20; n++) for (let yes = 0; yes <= n; yes++) for (let k = 0; k < 5; k++) {
    const v = ballots(yes, n - yes), r = g.judge(v); assert.equal(r.yes, yes); assert.equal(r.no, n - yes);
    if (yes === 0 || yes === n) assert.equal(r.outlierId, null); else { assert.ok(r.outlierId in v); if (yes * 2 !== n) assert.equal(v[r.outlierId], yes * 2 < n, `${yes}-${n - yes}`); }
  }
});
test('the pick: everyone in the minority can be hit, and those already exposed are spared first', () => {
  const v = ballots(2, 3), hit = new Set(Array.from({ length: 80 }, () => g.judge(v).outlierId)); assert.deepEqual([...hit].sort(), ['p0', 'p1']);
  for (let i = 0; i < 30; i++) { assert.equal(g.judge(v, false, { p0: 1 }).outlierId, 'p1'); assert.equal(g.judge(ballots(1, 4), false, { p0: 9 }).outlierId, 'p0'); }
});
test('fewer than three votes never reveal anything', () => { for (const [y, n] of [[1, 1], [2, 0], [0, 1], [0, 0]]) assert.deepEqual(g.judge(ballots(y, n)), { void: true, yes: 0, no: 0, outlierId: null }); });

test('questions: enough, unique, every mode has every heat level', () => {
  assert.ok(g.QUESTIONS.length >= 150); assert.equal(g.CATEGORIES.length, 5);
  assert.equal(new Set(g.QUESTIONS.map(q => q.id)).size, g.QUESTIONS.length); assert.equal(new Set(g.QUESTIONS.map(q => q.text)).size, g.QUESTIONS.length);
  for (const q of g.QUESTIONS) { assert.ok(q.text.endsWith('?'), q.text); assert.ok(q.text.length <= 100, q.text); }
  for (const c of g.CATEGORIES) for (const l of [1, 2, 3, 4]) assert.ok(g.QUESTIONS.filter(q => q.category === c && q.level === l).length >= 7);
});
test('heat climbs from 1 to 4', () => { for (const n of [10, 15, 25]) { const l = Array.from({ length: n }, (_, i) => g.targetLevel(i + 1, n)); assert.equal(l[0], 1); assert.equal(l.at(-1), 4); assert.deepEqual(l, [...l].sort()); } });

test('reveal timeline shows the exact totals, with a lone card last', () => {
  for (let n = 3; n <= 20; n++) for (let y = 0; y <= n; y++) for (let r = 1; r <= 25; r++) {
    const o = y === 1 || n - y === 1, t = timeline({ yes: y, no: n - y, outlier: y && n - y ? {} : null }, r); assert.equal(t.scenes.length, !y || y === n ? 2 : o ? 4 : 5);
    assert.equal(t.cards.filter(Boolean).length, y); if (o) assert.equal(t.cards.at(-1), y === 1);
  }
});

function room(n, settings) {
  const r = g.createRoom('TEST', settings, 0), ps = [...Array(n)].map((_, i) => g.addPlayer(r, `P${i}`, 0).player);
  for (const p of ps.slice(1)) g.act(r, p, { type: 'ready', ready: true }, 0);
  const vote = (...v) => v.forEach((y, i) => g.act(r, ps[i], { type: 'vote', yes: !!y, ballot: r.ballot }, 0));
  return { r, ps, vote, next: () => g.act(r, ps[0], { type: 'next', ballot: r.ballot }, 0), do: (i, a) => g.act(r, ps[i], a, 0) };
}
const throws = (f, m) => assert.throws(f, m);

test('starting needs two players, everyone ready, and the host', () => {
  const a = room(1); throws(() => a.do(0, { type: 'start' }), /at least 2/);
  const b = room(3); throws(() => b.do(1, { type: 'start' }), /host/); b.do(1, { type: 'ready', ready: false }); throws(() => b.do(0, { type: 'start' }), /ready/);
  b.do(1, { type: 'ready', ready: true }); b.do(0, { type: 'start' }); assert.equal(b.r.phase, 'question');
});

test('votes: no duplicates, no late votes, no votes from outsiders, nothing leaks before or after', () => {
  const x = room(7); x.do(0, { type: 'start' });
  x.vote(1, 1, 1); throws(() => x.vote(0), /locked/); throws(() => x.do(3, { type: 'vote', yes: 'x', ballot: x.r.ballot }), /yes or no/);
  const late = g.addPlayer(x.r, 'Late', 0).player; throws(() => g.act(x.r, late, { type: 'vote', yes: true, ballot: x.r.ballot }, 0), /next question/);
  // Same people voting the opposite way must give byte for byte the same view to everyone.
  const seen = () => x.r.players.map(p => JSON.stringify(g.view(x.r, p, 0))), before = seen();
  for (const id in x.r.votes) x.r.votes[id] = !x.r.votes[id]; assert.deepEqual(seen(), before); for (const id in x.r.votes) x.r.votes[id] = !x.r.votes[id];
  assert.equal(g.view(x.r, x.ps[0], 0).result, null);
  const ballot = x.r.ballot; for (const i of [3, 4]) x.do(i, { type: 'vote', yes: true, ballot }); for (const i of [5, 6]) x.do(i, { type: 'vote', yes: false, ballot });
  { const o = x.r.result.outlier, i = x.ps.findIndex(p => p.id === o.id); assert.deepEqual([x.r.result.yes, x.r.result.no, o.vote], [5, 2, 'no']); assert.ok(i === 5 || i === 6); const other = x.ps[11 - i]; for (const p of x.ps) { const v = g.view(x.r, p, 0); assert.ok(!JSON.stringify([v.result, v.question, v.trial, v.you.id === other.id ? 0 : v.you]).includes(other.name)); } } assert.deepEqual(x.r.votes, {});
  throws(() => x.do(0, { type: 'vote', yes: true, ballot }), /closed/);
  for (const v of seen()) assert.ok(!/"votes"|"key"|"ballots"/.test(v));
  x.next(); throws(() => x.do(0, { type: 'vote', yes: true, ballot }), /closed/); // a late tap never counts for the next question
});

test('two players: agreeing exposes nobody, disagreeing puts one of them on trial by chance', () => {
  const picked = new Set();
  for (let i = 0; i < 60; i++) { const x = room(2); x.do(0, { type: 'start' }); assert.equal(g.view(x.r, x.ps[1], 0).duel, true); x.vote(1); assert.equal(g.view(x.r, x.ps[1], 0).result, null); x.do(1, { type: 'vote', yes: false, ballot: x.r.ballot });
    const o = x.r.result.outlier; assert.equal(o.vote, o.name === 'P0' ? 'yes' : 'no'); picked.add(o.name); x.do(o.name === 'P0' ? 0 : 1, { type: 'explained' }); x.do(o.name === 'P0' ? 0 : 1, { type: 'choose', choice: 'answer' });
    x.next(); x.vote(1, 1); assert.equal(x.r.result.outlier, null); assert.equal(x.r.result.void, false); }
  assert.equal(picked.size, 2);
});
test('6-1 exposes the right person in both directions', () => {
  for (const lone of [0, 3, 6]) for (const way of [true, false]) { const x = room(7); x.do(0, { type: 'start' }); x.vote(...x.ps.map((_, i) => (i === lone) === way)); assert.deepEqual(x.r.result.outlier, { id: x.ps[lone].id, name: `P${lone}`, vote: way ? 'yes' : 'no' }); }
});

test('the penalty: a question or a drink that follows how rough the vote was, one step more when alone', () => {
  const deal = (level, votes, settings, glasses = {}) => { const x = room(votes.length, settings); x.do(0, { type: 'start' }); x.r.question = { ...x.r.question, level }; for (const i of Object.keys(glasses)) x.r.glasses[x.ps[i].id] = 1; x.vote(...votes); return x; };
  for (const [level, pair, alone] of [[1, 1, 2], [2, 2, 3], [3, 3, 4], [4, 4, 4]]) {
    assert.equal(deal(level, [1, 1, 0, 0, 0]).r.trial.amount, pair); const t = deal(level, [1, 0, 0, 0, 0]).r.trial; assert.equal(t.amount, alone); assert.equal(t.targetName, 'P0'); assert.ok(!('P0' in t.asks)); const asks = Object.values(t.asks); assert.equal(asks.length, 4); assert.equal(new Set(asks).size, 4);
  }
  assert.equal(deal(1, [1, 0]).r.trial.amount, 1); // with two players both stand alone, so nobody pays extra for it
  assert.equal(deal(4, [1, 0, 0, 0], {}, { 0: 1 }).r.trial.amount, 3); // never a second whole glass
  const dry = deal(4, [1, 0, 0, 0], { drinks: false }).r.trial; assert.equal(dry.amount, 0); assert.ok(g.PENALTIES.dares.includes(dry.dare)); assert.equal(dry.twist, null);
  assert.equal(deal(2, [1, 1, 1]).r.trial, null);
  const twists = new Set(); for (let i = 0; i < 300; i++) { twists.add(deal(1, [1, 1, 0, 0, 0]).r.trial.twist); assert.notEqual(deal(1, [1, 0, 0]).r.trial.twist, 'allies'); assert.equal(deal(4, [1, 1, 0, 0, 0]).r.trial.twist, null); } assert.deepEqual([...twists].map(String).sort(), ['allies', 'null', 'point']);
});
test('everyone but the exposed player gets one idea for a question, and sees only their own', () => {
  const x = room(5); x.do(0, { type: 'start' }); x.vote(1, 0, 0, 0, 0); assert.ok(x.ps.every(p => g.view(x.r, p, 0).trial.ask === null)); x.do(0, { type: 'explained' }); const v = x.ps.map(p => g.view(x.r, p, 0).trial); assert.equal(v[0].ask, null); assert.equal(new Set(v.map(t => t.ask)).size, 5); assert.ok(v.every(t => !('asks' in JSON.parse(JSON.stringify(t)))));
});
test('the choice: only the exposed chooses, once, and may always pass', () => {
  for (const choice of ['answer', 'drink', 'pass']) {
    const x = room(4); x.do(0, { type: 'start' }); x.r.question = { ...x.r.question, level: 4 }; x.vote(1, 0, 0, 0); throws(() => x.do(0, { type: 'choose', choice }), /Explain/); throws(() => x.do(1, { type: 'explained' }), /exposed/); x.do(0, { type: 'explained' }); throws(() => x.do(1, { type: 'choose', choice }), /exposed/); throws(() => x.do(0, { type: 'choose', choice: 'x' }), /Unknown/);
    x.do(0, { type: 'choose', choice }); assert.equal(x.r.phase, 'done'); assert.equal(x.r.trial.outcome, choice); assert.equal(!!x.r.glasses[x.ps[0].id], choice === 'drink'); throws(() => x.do(0, { type: 'choose', choice }), /passed/); assert.equal(x.r.log[0].hid, choice !== 'answer');
  }
});
test('penalty texts: ten questions per level, all different', () => { const all = Object.values(g.PENALTIES.questions).flat(); assert.equal(all.length, 40); assert.equal(new Set(all).size, 40); for (const q of all) assert.ok(q.length <= 90, q); });

test('dropping out: votes stand, the missing are excluded after a while, the host role moves on', () => {
  const x = room(5); x.do(0, { type: 'start' }); x.do(4, { type: 'vote', yes: false, ballot: x.r.ballot }); g.setOnline(x.r, x.ps[4], false, 0); g.setOnline(x.r, x.ps[0], false, 0);
  for (const i of [1, 2, 3]) x.do(i, { type: 'vote', yes: true, ballot: x.r.ballot });
  assert.equal(g.sweep(x.r, 1000), false); assert.equal(x.r.phase, 'question');
  assert.equal(g.sweep(x.r, g.AWAY_MS), true); assert.equal(x.r.phase, 'reveal'); assert.equal(x.r.result.outlier.name, 'P4'); assert.equal(x.r.hostId, x.ps[1].id);
  const y = room(4); y.do(0, { type: 'start' }); y.vote(1); g.setOnline(y.r, y.ps[1], false, 0); g.setOnline(y.r, y.ps[2], false, 0); y.do(3, { type: 'vote', yes: false, ballot: y.r.ballot }); y.do(0, { type: 'without' }); assert.deepEqual(y.r.result, { duel: false, void: true, yes: 0, no: 0, outlier: null }); assert.equal(y.r.log.length, 0);
  const z = room(4); z.do(0, { type: 'start' }); z.vote(1, 1, 1, 0); z.do(3, { type: 'leave' }); z.next(); assert.equal(z.r.phase, 'question');
});

test('a full game: no repeats, skipping keeps the round number, correct statistics', () => {
  const x = room(5, { rounds: 10 }); x.do(0, { type: 'start' }); x.next(); assert.equal(x.r.round, 1);
  const rounds = [[1, 1, 1, 1, 0], [0, 0, 0, 0, 0], [1, 1, 0, 0, 0], [1, 1, 1, 1, 0], [0, 1, 1, 1, 1], ...Array(5).fill([1, 1, 1, 1, 1])];
  rounds.forEach((v, i) => { x.vote(...v); if (i === 4) { x.do(0, { type: 'explained' }); x.do(0, { type: 'choose', choice: 'drink' }); } x.next(); });
  assert.equal(x.r.phase, 'end'); const s = x.r.stats; assert.equal(new Set(x.r.used).size, 11);
  assert.equal(s.rounds, 10); assert.equal(s.exposures, 4); assert.ok(s.mostExposed.names.includes('P4')); assert.equal(s.mostExposed.count, 2); assert.deepEqual(s.mostToHide, { names: ['P0'], count: 1 }); assert.equal(s.biggestOutlier.against, 4); assert.equal(s.mostUnanimous.count, 5); assert.equal(s.mostDivided.yes, 2);
  x.do(0, { type: 'again' }); assert.equal(x.r.phase, 'lobby'); assert.ok(x.r.players.every(p => !p.ready));
});

/* ---------- over the network ---------- */
async function up(t, opt = {}) {
  const srv = createServer({ graceMs: 30, sweepMs: 20, ...opt }); await new Promise(r => srv.listen(0, r));
  const base = `http://localhost:${srv.address().port}`, ctls = [];
  const post = async (p, body, token) => { const r = await fetch(`${base}/api/rooms${p}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  const listen = async (code, token) => { // a phone: keeps every raw message it was ever sent
    const ctl = new AbortController(), phone = { raw: [], state: null, close: () => ctl.abort() }; ctls.push(ctl);
    const r = await fetch(`${base}/api/rooms/${code}/stream`, { headers: { authorization: `Bearer ${token}` }, signal: ctl.signal });
    (async () => { let b = ''; const d = new TextDecoder(); try { for await (const c of r.body) { b += d.decode(c, { stream: true }); let i; while ((i = b.indexOf('\n\n')) >= 0) { const m = b.slice(0, i); b = b.slice(i + 2); if (m.startsWith('data: ')) { phone.raw.push(m); phone.state = JSON.parse(m.slice(6)); } } } } catch { /* closed */ } })();
    phone.until = async f => { for (let i = 0; i < 200; i++) { if (phone.state && f(phone.state)) return phone.state; await new Promise(r => setTimeout(r, 10)); } throw new Error('timeout'); };
    return phone;
  };
  const close = async () => { ctls.forEach(c => c.abort()); srv.closeAllConnections(); await new Promise(r => srv.close(r)); };
  if (!opt.manual) t.after(close);
  return { srv, base, post, listen, close };
}
async function party(s, n) {
  const a = await s.post('', { name: 'P0', settings: { rounds: 10 } }), all = [a]; for (let i = 1; i < n; i++) all.push(await s.post(`/${a.code}/join`, { name: `P${i}` }));
  const phones = await Promise.all(all.map(p => s.listen(a.code, p.token))), act = (i, x) => s.post(`/${a.code}/act`, x, all[i].token);
  for (let i = 1; i < n; i++) await act(i, { type: 'ready', ready: true });
  return { code: a.code, all, phones, act };
}

test('network: seven phones vote at once, one name at most, always from the minority, and no message leaks a vote early', async t => {
  const s = await up(t), p = await party(s, 7); assert.equal((await p.act(0, { type: 'start' })).status, 200);
  for (const yes of [6, 1, 5, 4, 7, 0]) {
    const st = await p.phones[0].until(x => x.phase === 'question' && !x.players.some(q => q.voted)); p.phones.forEach(x => { x.raw.length = 0; });
    for (let i = 0; i < 6; i++) await p.act(i, { type: 'vote', yes: i < yes, ballot: st.ballot });
    await p.phones[3].until(x => x.players.filter(q => q.voted).length === 6);
    for (const x of p.phones) for (const m of x.raw) { const v = JSON.parse(m.slice(6)); assert.equal(v.result, null); assert.ok(!/"yes"|"no"|true,"yes/.test(m)); assert.deepEqual(Object.keys(v.players[0]).sort(), ['host', 'id', 'name', 'online', 'ready', 'voted', 'voter']); }
    const twice = await Promise.all([p.act(6, { type: 'vote', yes: 6 < yes, ballot: st.ballot }), p.act(6, { type: 'vote', yes: 6 >= yes, ballot: st.ballot })]); assert.deepEqual(twice.map(r => r.status).sort(), [200, 409]);
    if (twice[0].status === 200) for (const x of p.phones) { const r = (await x.until(v => v.phase === 'reveal')).result; assert.equal(r.yes, yes); if (yes % 7 === 0) assert.equal(r.outlier, null); else assert.equal(+r.outlier.name.slice(1) < yes, yes < 3.5); assert.deepEqual(r, p.phones[0].state.result); }
    await p.act(0, { type: 'next', ballot: st.ballot });
  }
});
test('network: reconnecting restores the same player, dropping shows as offline, tokens guard the room', async t => {
  const s = await up(t), p = await party(s, 3); p.phones[2].close();
  await p.phones[0].until(x => !x.players[2].online); const back = await s.listen(p.code, p.all[2].token); assert.equal((await back.until(x => x.you)).you.name, 'P2'); await p.phones[0].until(x => x.players[2].online);
  assert.equal((await s.post(`/${p.code}/act`, { type: 'start' }, 'wrong')).status, 401); assert.equal((await fetch(`${s.base}/api/rooms/${p.code}/stream`)).status, 401); assert.equal((await fetch(`${s.base}/api/rooms/${p.code}`)).status, 401);
  assert.equal((await s.post(`/${p.code}/join`, { name: ' p1 ' })).status, 409); assert.equal((await s.post(`/${p.code}/join`, { name: '  ' })).status, 400);
  await p.act(0, { type: 'kick', id: p.phones[0].state.players[1].id }); assert.equal((await p.act(1, { type: 'ping' })).status, 401);
  for (const f of ['/server/game.mjs', '/..%2fdata%2fquestions.json', '/data/questions.json', '/%']) assert.ok([400, 404].includes((await fetch(s.base + f)).status)); assert.match(await (await fetch(`${s.base}/${p.code}`)).text(), /The Verdict/);
});
test('network: guessing room codes is throttled', async t => { const s = await up(t, { missesPer10Min: 5 }); for (let i = 0; i < 5; i++) assert.equal((await s.post('/AAAA/join', { name: 'x' })).status, 404); assert.equal((await s.post('/AAAA/join', { name: 'x' })).status, 429); });
test('network: a game survives a server restart, locked votes included', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'verdict-')), dbFile = path.join(dir, 'v.db'); t.after(() => fs.rmSync(dir, { recursive: true }));
  const a = await up(t, { dbFile, manual: true }), p = await party(a, 3); await p.act(0, { type: 'start' }); const { ballot } = await p.phones[0].until(x => x.phase === 'question'); await p.act(0, { type: 'vote', yes: true, ballot }); await a.close();
  const b = await up(t, { dbFile }); const phones = await Promise.all(p.all.map(x => b.listen(p.code, x.token))); assert.equal((await phones[0].until(x => x.you.voted)).phase, 'question');
  for (const i of [1, 2]) await b.post(`/${p.code}/act`, { type: 'vote', yes: false, ballot }, p.all[i].token); assert.equal((await phones[1].until(x => x.phase === 'reveal')).result.outlier.name, 'P0');
});
