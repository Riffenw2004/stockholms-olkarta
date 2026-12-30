import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as g from '../server/game.mjs';
import { createServer } from '../server/server.mjs';
import { timeline } from '../public/js/reveal.js';

const ballots = (yes, no) => Object.fromEntries([...Array(yes + no)].map((_, i) => [`p${i}`, i < yes]));

test('the rule: the controversial few are all exposed, for every split from 3 to 20 players', () => {
  for (let n = 3; n <= 20; n++) for (let yes = 0; yes <= n; yes++) for (const bad of ['yes', 'no']) {
    const r = g.judge(ballots(yes, n - yes), bad), sinners = bad === 'yes' ? yes : n - yes;
    assert.equal(r.exposed.length, sinners < n / 2 ? sinners : 0, `${yes}-${n - yes} ${bad}`); assert.equal(r.yes, yes); assert.equal(r.no, n - yes);
    for (const id of r.exposed) assert.equal(+id.slice(1) < yes, bad === 'yes');
  }
});
test('the rule: 3 yes against 4 no exposes all three, 5 yes against 2 no exposes nobody', () => {
  assert.deepEqual(g.judge(ballots(3, 4), 'yes').exposed, ['p0', 'p1', 'p2']); assert.deepEqual(g.judge(ballots(5, 2), 'yes').exposed, []); assert.deepEqual(g.judge(ballots(6, 1), 'yes').exposed, []); assert.deepEqual(g.judge(ballots(2, 2), 'yes').exposed, []);
});
test('fewer than three votes never reveal anything', () => { for (const [y, n] of [[1, 1], [2, 0], [0, 1], [0, 0]]) assert.deepEqual(g.judge(ballots(y, n), 'yes'), { void: true, yes: 0, no: 0, exposed: [] }); });

test('questions: enough, unique, every mode has every heat level', () => {
  assert.ok(g.QUESTIONS.length >= 150); assert.equal(g.CATEGORIES.length, 5);
  assert.equal(new Set(g.QUESTIONS.map(q => q.id)).size, g.QUESTIONS.length); assert.equal(new Set(g.QUESTIONS.map(q => q.text)).size, g.QUESTIONS.length);
  for (const q of g.QUESTIONS) { assert.ok(q.text.endsWith('?'), q.text); assert.ok(['yes', 'no'].includes(q.bad), q.text); assert.ok(q.text.length <= 100, q.text); }
  for (const c of g.CATEGORIES) for (const l of [1, 2, 3, 4]) assert.ok(g.QUESTIONS.filter(q => q.category === c && q.level === l).length >= 7);
});
test('heat climbs from 1 to 4', () => { for (const n of [10, 15, 25]) { const l = Array.from({ length: n }, (_, i) => g.targetLevel(i + 1, n)); assert.equal(l[0], 1); assert.equal(l.at(-1), 4); assert.deepEqual(l, [...l].sort()); } });

test('reveal timeline shows the exact totals, with the exposed cards last', () => {
  for (let n = 2; n <= 20; n++) for (let y = 0; y <= n; y++) for (const bad of ['yes', 'no']) for (let r = 1; r <= 25; r++) {
    const exposed = g.judge(ballots(y, n - y), bad, n === 2).exposed, t = timeline({ yes: y, no: n - y, bad, exposed }, r);
    assert.equal(t.cards.filter(Boolean).length, y); assert.equal(t.scenes.length, exposed.length ? 4 : 2); for (const c of t.cards.slice(n - exposed.length)) if (exposed.length) assert.equal(c, bad === 'yes');
  }
});

function room(n, settings, bad = 'yes') { // bad: the controversial answer to every question in this test
  const r = g.createRoom('TEST', settings, 0), ps = [...Array(n)].map((_, i) => g.addPlayer(r, `P${i}`, 0).player);
  for (const p of ps.slice(1)) g.act(r, p, { type: 'ready', ready: true }, 0);
  const vote = (...v) => { r.question = { ...r.question, bad }; v.forEach((y, i) => g.act(r, ps[i], { type: 'vote', yes: !!y, ballot: r.ballot }, 0)); };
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
  assert.deepEqual(x.r.result, { duel: false, void: false, yes: 5, no: 2, bad: 'yes', exposed: [] }); assert.deepEqual(x.r.votes, {});
  throws(() => x.do(0, { type: 'vote', yes: true, ballot }), /closed/);
  for (const v of seen()) assert.ok(!/"votes"|"key"|"ballots"/.test(v));
  x.next(); throws(() => x.do(0, { type: 'vote', yes: true, ballot }), /closed/); // a late tap never counts for the next question
});

test('two players: agreeing exposes nobody, disagreeing exposes the controversial one', () => {
  for (const bad of ['yes', 'no']) {
    const x = room(2, {}, bad), me = bad === 'yes' ? 0 : 1; x.do(0, { type: 'start' }); assert.equal(g.view(x.r, x.ps[1], 0).duel, true); x.vote(1); assert.equal(g.view(x.r, x.ps[1], 0).result, null); x.do(1, { type: 'vote', yes: false, ballot: x.r.ballot });
    assert.deepEqual(x.r.result.exposed.map(p => p.name), [`P${me}`]); x.do(me, { type: 'plea', plea: 'defend' }); x.do(me, { type: 'rest' }); x.do(1 - me, { type: 'sentence', pick: 'acquit' }); assert.equal(x.r.trial.outcome, 'acquitted');
    x.next(); x.vote(1, 1); assert.deepEqual(x.r.result.exposed, []); assert.equal(x.r.result.void, false);
  }
});
test('the right people are exposed, and an uncontroversial minority stays anonymous', () => {
  for (const bad of ['yes', 'no']) { const x = room(7, {}, bad), out = [1, 4, 6]; x.do(0, { type: 'start' }); x.vote(...x.ps.map((_, i) => out.includes(i) === (bad === 'yes'))); assert.deepEqual(x.r.result.exposed, out.map(i => ({ id: x.ps[i].id, name: `P${i}` })));
    x.next(); x.vote(...x.ps.map((_, i) => (i !== 3) === (bad === 'yes'))); assert.deepEqual(x.r.result.exposed, []); for (const p of x.ps) assert.ok(!/P3/.test(JSON.stringify(g.view(x.r, p, 0).result))); }
});
test('several exposed: one speaks for all, none of them judges, and they sentence together after a challenge', () => {
  const x = room(5); x.do(0, { type: 'start' }); x.vote(1, 1, 0, 0, 0); throws(() => x.do(2, { type: 'plea', plea: 'defend' }), /exposed/); x.do(1, { type: 'plea', plea: 'defend' }); assert.deepEqual(x.r.trial.targetNames, ['P0', 'P1']); x.do(0, { type: 'rest' });
  throws(() => x.do(1, { type: 'sentence', pick: 'acquit' }), /no say/); for (const i of [2, 3, 4]) x.do(i, { type: 'sentence', pick: 1 }); x.do(1, { type: 'consequence', done: true }); assert.equal(x.r.trial.outcome, 'served');
  x.next(); x.vote(1, 1, 0, 0, 0); x.do(0, { type: 'plea', plea: 'challenge' }); throws(() => x.do(0, { type: 'blame', id: x.ps[1].id }), /someone else/); x.do(1, { type: 'blame', id: x.ps[3].id }); x.do(0, { type: 'sentence', pick: 0 }); assert.equal(x.r.phase, 'sentencing'); x.do(1, { type: 'leave' }); assert.equal(x.r.phase, 'consequence'); x.do(3, { type: 'consequence', done: true }); assert.equal(x.r.trial.outcome, 'served');
});
test('defend: the jury can acquit or convict, ties acquit, the accused has no vote', () => {
  for (const [picks, phase, outcome] of [[['acquit', 'acquit', 0], 'done', 'acquitted'], [['acquit', 1, 1], 'consequence', undefined], [[2, 2, 2], 'consequence', undefined]]) {
    const x = room(4, {}, 'no'); x.do(0, { type: 'start' }); x.vote(0, 1, 1, 1);
    throws(() => x.do(1, { type: 'plea', plea: 'accept' }), /exposed/); x.do(0, { type: 'plea', plea: 'defend' }); x.do(0, { type: 'rest' });
    throws(() => x.do(0, { type: 'sentence', pick: 'acquit' }), /no say/);
    picks.forEach((pick, i) => x.do(i + 1, { type: 'sentence', pick })); assert.equal(x.r.phase, phase); assert.equal(x.r.trial.outcome, outcome);
    if (phase === 'consequence') { assert.ok(x.r.trial.card.text); throws(() => x.do(2, { type: 'consequence', done: true }), /sentenced/); x.do(0, { type: 'consequence', done: false }); assert.equal(x.r.trial.outcome, 'passed'); }
  }
  const t = room(3, { consequences: [] }, 'no'); t.do(0, { type: 'start' }); t.vote(0, 1, 1); t.do(0, { type: 'plea', plea: 'defend' }); t.do(0, { type: 'rest' });
  t.do(1, { type: 'sentence', pick: 'guilty' }); t.do(2, { type: 'sentence', pick: 'acquit' }); assert.equal(t.r.trial.outcome, 'acquitted');
});
test('nobody who just defended themselves is sentenced to explain again', () => { for (let i = 0; i < 30; i++) { const x = room(3, {}, 'no'); x.do(0, { type: 'start' }); x.vote(0, 1, 1); x.do(0, { type: 'plea', plea: 'defend' }); x.do(0, { type: 'rest' }); assert.ok(x.r.trial.cards.length === 3 && x.r.trial.cards.every(c => c.kind !== 'explain')); } });
test('challenge: the outlier alone sentences someone else, or lets everyone go', () => {
  const x = room(4, {}, 'no'); x.do(0, { type: 'start' }); x.vote(1, 1, 0, 1); x.do(2, { type: 'plea', plea: 'challenge' });
  throws(() => x.do(2, { type: 'blame', id: x.ps[2].id }), /someone else/); x.do(2, { type: 'blame', id: x.ps[1].id });
  throws(() => x.do(0, { type: 'sentence', pick: 0 }), /no say/); x.do(2, { type: 'sentence', pick: 0 }); x.do(1, { type: 'consequence', done: true }); assert.equal(x.r.trial.outcome, 'served');
  x.next(); x.vote(1, 1, 0, 1); x.do(2, { type: 'plea', plea: 'challenge' }); x.do(2, { type: 'blame', id: null }); assert.equal(x.r.trial.outcome, 'peace');
});
test('consequences: host settings are respected, drinking is off by default and never without an alternative', () => {
  assert.ok(!room(3).r.settings.consequences.includes('drink')); for (const c of g.CONSEQUENCES.drink) assert.match(c, /alkoholfri|vatten|bestämmer ni själva/i);
  for (const consequences of [['dare'], ['dare', 'story'], []]) { const x = room(3, { consequences }, 'no'); x.do(0, { type: 'start' }); x.vote(0, 1, 1); x.do(0, { type: 'plea', plea: 'accept' }); if (!consequences.length) assert.equal(x.r.trial.outcome, 'accepted'); else { assert.equal(x.r.trial.cards.length, 3); assert.ok(x.r.trial.cards.every(c => consequences.includes(c.kind))); } }
});

test('dropping out: votes stand, the missing are excluded after a while, the host role moves on', () => {
  const x = room(5); x.do(0, { type: 'start' }); x.r.question = { ...x.r.question, bad: 'no' }; x.do(4, { type: 'vote', yes: false, ballot: x.r.ballot }); g.setOnline(x.r, x.ps[4], false, 0); g.setOnline(x.r, x.ps[0], false, 0);
  for (const i of [1, 2, 3]) x.do(i, { type: 'vote', yes: true, ballot: x.r.ballot });
  assert.equal(g.sweep(x.r, 1000), false); assert.equal(x.r.phase, 'question');
  assert.equal(g.sweep(x.r, g.AWAY_MS), true); assert.equal(x.r.phase, 'reveal'); assert.equal(x.r.result.exposed[0].name, 'P4'); assert.equal(x.r.hostId, x.ps[1].id);
  const y = room(4); y.do(0, { type: 'start' }); y.vote(1); g.setOnline(y.r, y.ps[1], false, 0); g.setOnline(y.r, y.ps[2], false, 0); y.do(3, { type: 'vote', yes: false, ballot: y.r.ballot }); y.do(0, { type: 'without' }); assert.deepEqual(y.r.result, { duel: false, void: true, yes: 0, no: 0, bad: null, exposed: [] }); assert.equal(y.r.log.length, 0);
  const z = room(4, {}, 'no'); z.do(0, { type: 'start' }); z.vote(1, 1, 1, 0); z.do(3, { type: 'plea', plea: 'defend' }); z.do(3, { type: 'leave' }); assert.equal(z.r.trial.outcome, 'escaped');
});

test('a full game: no repeats, skipping keeps the round number, correct statistics', () => {
  const x = room(5, { rounds: 10 }, 'no'); x.do(0, { type: 'start' }); x.next(); assert.equal(x.r.round, 1);
  const rounds = [[1, 1, 1, 1, 0], [0, 0, 0, 0, 0], [1, 1, 0, 0, 0], [1, 1, 1, 1, 0], [0, 1, 1, 1, 1], ...Array(5).fill([1, 1, 1, 1, 1])];
  rounds.forEach((v, i) => { x.vote(...v); if (i === 4) { x.do(0, { type: 'plea', plea: 'defend' }); x.do(0, { type: 'rest' }); for (const j of [1, 2, 3, 4]) x.do(j, { type: 'sentence', pick: 0 }); } x.next(); });
  assert.equal(x.r.phase, 'end'); const s = x.r.stats; assert.equal(new Set(x.r.used).size, 11);
  assert.equal(s.rounds, 10); assert.equal(s.exposures, 3); assert.deepEqual(s.mostExposed, { names: ['P4'], count: 2 }); assert.deepEqual(s.mostControversial, { names: ['P0'], count: 4 }); assert.equal(s.biggestOutlier.against, 4); assert.equal(s.mostUnanimous.count, 5); assert.equal(s.mostDivided.yes, 2);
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

test('network: seven phones vote at once, only the controversial few are named, and no message leaks a vote early', async t => {
  const s = await up(t), p = await party(s, 7); assert.equal((await p.act(0, { type: 'start' })).status, 200);
  for (const yes of [6, 1, 5, 4, 3, 7, 0]) {
    const st = await p.phones[0].until(x => x.phase === 'question' && !x.players.some(q => q.voted)); p.phones.forEach(x => { x.raw.length = 0; }); const { bad } = s.srv.rooms.get(p.code).question, out = [...Array(7).keys()].filter(i => (i < yes) === (bad === 'yes')), named = out.length < 3.5 ? out.map(i => `P${i}`) : [];
    for (let i = 0; i < 6; i++) await p.act(i, { type: 'vote', yes: i < yes, ballot: st.ballot });
    await p.phones[3].until(x => x.players.filter(q => q.voted).length === 6);
    for (const x of p.phones) for (const m of x.raw) { const v = JSON.parse(m.slice(6)); assert.equal(v.result, null); assert.ok(!/"yes"|"no"|"bad"/.test(m)); assert.deepEqual(Object.keys(v.players[0]).sort(), ['host', 'id', 'name', 'online', 'ready', 'voted', 'voter']); }
    const twice = await Promise.all([p.act(6, { type: 'vote', yes: 6 < yes, ballot: st.ballot }), p.act(6, { type: 'vote', yes: 6 >= yes, ballot: st.ballot })]); assert.deepEqual(twice.map(r => r.status).sort(), [200, 409]);
    if (twice[0].status === 200) for (const x of p.phones) { const r = (await x.until(v => v.phase === 'reveal')).result; assert.equal(r.yes, yes); assert.deepEqual(r.exposed.map(e => e.name), named); }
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
  const b = await up(t, { dbFile }), { bad } = b.srv.rooms.get(p.code).question; const phones = await Promise.all(p.all.map(x => b.listen(p.code, x.token))); assert.equal((await phones[0].until(x => x.you.voted)).phase, 'question');
  for (const i of [1, 2]) await b.post(`/${p.code}/act`, { type: 'vote', yes: false, ballot }, p.all[i].token); assert.equal((await phones[1].until(x => x.phase === 'reveal')).result.exposed.length, bad === 'yes' ? 1 : 0);
});
