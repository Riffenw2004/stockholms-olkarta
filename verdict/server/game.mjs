// Game rules. Pure functions over a plain JSON room, so a room can be stored and restored as is.
// Secrets (tokens, votes) live only in the room object. view() is the single way out to a client.
import fs from 'node:fs';
import { randomInt, randomBytes, randomUUID, createHash } from 'node:crypto';

const load = f => JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
export const QUESTIONS = load('questions.json');
export const PENALTIES = load('penalties.json');
export const CATEGORIES = [...new Set(QUESTIONS.map(q => q.category))];
export const MIN_PLAYERS = 2, MIN_GROUP = 3, MAX_PLAYERS = 20;
export const AWAY_MS = 60_000; // offline this long: sits out the open vote, and loses the host role
const LENGTHS = [10, 15, 25];
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels: no accidental words, nothing to confuse with digits

export class GameError extends Error { constructor(message, status = 409) { super(message); this.status = status; } }
const fail = (m, s) => { throw new GameError(m, s); };
const pick = a => a[randomInt(a.length)];
const hash = t => createHash('sha256').update(String(t)).digest('hex');
export const newCode = () => Array.from({ length: 4 }, () => pick(LETTERS)).join('');

/** The core rule. If the room disagrees, exactly one person is exposed: somebody from the smaller side, or from anyone when the sides are equal.
    `times` is how often each player has been exposed already; the least exposed go first, and chance settles the rest. */
export function judge(votes, duel = false, times = {}) {
  const ids = Object.keys(votes), yes = ids.filter(i => votes[i] === true), no = ids.filter(i => votes[i] === false);
  if (ids.length < MIN_GROUP && !(duel && ids.length === 2)) return { void: true, yes: 0, no: 0, outlierId: null };
  const pool = !yes.length || !no.length ? [] : yes.length === no.length ? ids : yes.length < no.length ? yes : no;
  const least = Math.min(...pool.map(i => times[i] || 0)), next = pool.filter(i => (times[i] || 0) === least);
  return { void: false, yes: yes.length, no: no.length, outlierId: next.length ? pick(next) : null };
}

export function cleanSettings(s, old = { modes: ['wild-card'], rounds: 15, drinks: true }) {
  const out = { ...old };
  if (Array.isArray(s?.modes)) {
    const m = CATEGORIES.filter(c => s.modes.includes(c));
    out.modes = !m.length || s.modes.includes('wild-card') || m.length === CATEGORIES.length ? ['wild-card'] : m;
  }
  if (LENGTHS.includes(s?.rounds)) out.rounds = s.rounds;
  if (typeof s?.drinks === 'boolean') out.drinks = s.drinks;
  return out;
}

export function createRoom(code, settings, now) {
  return { code, rev: 0, createdAt: now, touched: now, settings: cleanSettings(settings), players: [], hostId: null, phase: 'lobby', phaseAt: now,
    round: 0, ballot: 0, question: null, voters: [], votes: {}, result: null, trial: null, log: [], used: [], usedCards: [], glasses: {}, stats: null };
}

export function addPlayer(room, rawName, now) {
  const name = String(rawName ?? '').normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim();
  if (!name || [...name].length > 14) fail('Pick a nickname with 1 to 14 characters.', 400);
  if (room.players.length >= MAX_PLAYERS) fail('This room is full.');
  if (room.players.some(p => p.name.toLocaleLowerCase('sv') === name.toLocaleLowerCase('sv'))) fail('Someone in the room already has that name.');
  const token = randomBytes(24).toString('base64url');
  const p = { id: randomUUID().slice(0, 8), name, key: hash(token), ready: false, online: true, offlineSince: null };
  room.players.push(p); room.hostId ??= p.id; room.touched = now;
  return { token, player: p };
}
export const findPlayer = (room, token) => { const k = hash(token); return room.players.find(p => p.key === k); };

const byId = (room, id) => room.players.find(p => p.id === id);
const setPhase = (room, phase, now) => { room.phase = phase; room.phaseAt = now; };

/** Heat climbs from 1 to 4 across the game. */
export const targetLevel = (round, total) => Math.min(4, 1 + Math.floor((round - 1) / total * 4));
function drawQuestion(room) {
  const { modes, rounds } = room.settings, want = targetLevel(room.round, rounds);
  const all = QUESTIONS.filter(q => modes.includes('wild-card') || modes.includes(q.category));
  let left = all.filter(q => !room.used.includes(q.id));
  if (!left.length) { room.used = room.used.filter(id => !all.some(q => q.id === id)); left = all; }
  const near = Math.min(...left.map(q => Math.abs(q.level - want)));
  const q = pick(left.filter(x => Math.abs(x.level - want) === near));
  room.used.push(q.id);
  return q;
}

function startRound(room, now, skip = false) {
  const online = room.players.filter(p => p.online);
  if (online.length < MIN_PLAYERS) fail(`You need at least ${MIN_PLAYERS} players who are online.`);
  if (!skip) room.round++;
  room.ballot++; // identifies one specific vote, so a late tap can never land on the next question
  Object.assign(room, { question: drawQuestion(room), voters: online.map(p => p.id), duel: online.length === 2, votes: {}, result: null, trial: null });
  setPhase(room, 'question', now);
}

function closeRoundIfDone(room, now) {
  if (room.phase !== 'question' || !room.voters.every(id => id in room.votes)) return;
  const times = {}; for (const e of room.log) if (e.outlier) times[e.outlier.id] = (times[e.outlier.id] || 0) + 1;
  const r = judge(room.votes, room.duel, times), o = r.outlierId && byId(room, r.outlierId);
  room.result = { duel: !!room.duel, void: r.void, yes: r.yes, no: r.no, outlier: o ? { id: o.id, name: o.name, vote: room.votes[o.id] ? 'yes' : 'no' } : null };
  room.votes = {}; // the individual votes are gone for good once the count is made
  if (!r.void) room.log.push({ text: room.question.text, level: room.question.level, yes: r.yes, no: r.no, outlier: o ? { id: o.id, name: o.name } : null, hid: false });
  if (o) room.trial = penalty(room, o);
  setPhase(room, 'reveal', now);
}

const WHOLE_GLASS = 4;
/** The exposed player always explains the vote first. Then everyone gets to ask one more question. Refusing those to answer means drinking. The amount follows how rough the vote was: 1 two sips, 2 four sips, 3 half a glass, 4 the whole glass.
    Standing completely alone costs one step more. Nobody is dealt a second whole glass in the same game. */
export function penalty(room, target) {
  const { yes, no } = room.result, { level } = room.question, { drinks } = room.settings, side = room.result.outlier.vote === 'yes' ? yes : no;
  const deal = list => { let left = list.filter(t => !room.usedCards.includes(t)); if (!left.length) { room.usedCards = room.usedCards.filter(t => !list.includes(t)); left = list; } const t = pick(left); room.usedCards.push(t); return t; };
  let amount = Math.min(WHOLE_GLASS, level + (side === 1 && !room.duel ? 1 : 0));
  if (amount === WHOLE_GLASS && room.glasses[target.id]) amount--;
  // Now and then a surprise: the silent ones on the same side drink too, or the drink can be handed to someone else. Never with a whole glass at stake.
  const twist = drinks && amount < WHOLE_GLASS && randomInt(5) === 0 ? (side > 1 && !room.duel && randomInt(2) ? 'allies' : 'point') : null;
  // Each of the others gets an idea for a question: every second one about the vote, every second one simply awkward.
  const asks = Object.fromEntries(room.players.filter(p => p.id !== target.id).map((p, i) => [p.id, deal(i % 2 ? PENALTIES.questions[level] : PENALTIES.why)]));
  return { targetId: target.id, targetName: target.name, explained: false, asks, amount: drinks ? amount : 0, dare: drinks ? null : deal(PENALTIES.dares), twist, outcome: null };
}

/** Built only from what the whole room has already seen, so it can never leak a secret vote. */
export function buildStats(log) {
  const tally = new Map();
  for (const r of log) if (r.outlier) {
    const s = tally.get(r.outlier.id) || { name: r.outlier.name, exposed: 0, hid: 0 };
    s.exposed++; s.hid += r.hid; tally.set(r.outlier.id, s);
  }
  const people = [...tally.values()], max = (a, f) => a.reduce((b, x) => !b || f(x) > f(b) ? x : b, null);
  const leaders = key => { const v = Math.max(0, ...people.map(p => p[key])); return v ? { names: people.filter(p => p[key] === v).map(p => p.name), count: v } : null; };
  const lone = max(log.filter(r => r.outlier && Math.min(r.yes, r.no) === 1), r => r.yes + r.no), same = max(log.filter(r => !r.yes || !r.no), r => (r.yes + r.no) * 10 + r.level);
  const split = max(log.filter(r => Math.min(r.yes, r.no) > 1), r => Math.min(r.yes, r.no) / (r.yes + r.no));
  return { rounds: log.length, exposures: log.filter(r => r.outlier).length, mostExposed: leaders('exposed'), mostToHide: leaders('hid'),
    biggestOutlier: lone && { name: lone.outlier.name, against: lone.yes + lone.no - 1, text: lone.text },
    mostUnanimous: same && { text: same.text, answer: same.yes ? 'yes' : 'no', count: same.yes + same.no },
    mostDivided: split && { text: split.text, yes: split.yes, no: split.no } };
}

export function removePlayer(room, id, now) {
  room.players = room.players.filter(p => p.id !== id);
  room.voters = room.voters.filter(v => v !== id); delete room.votes[id];
  if (room.hostId === id) room.hostId = (room.players.find(p => p.online) || room.players[0])?.id ?? null;
  settle(room, now);
}
const settle = closeRoundIfDone;

/** Presence. Called when a phone connects or drops, and from a regular sweep. Returns true if anything changed. */
export function setOnline(room, p, online, now) {
  if (p.online === online) return false;
  p.online = online; p.offlineSince = online ? null : now; settle(room, now);
  return true;
}
export function sweep(room, now) {
  const away = room.players.filter(p => !p.online && now - p.offlineSince >= AWAY_MS).map(p => p.id);
  let changed = false;
  if (away.includes(room.hostId)) { const next = room.players.find(p => p.online); if (next) { room.hostId = next.id; changed = true; } }
  if (room.phase === 'question') {
    const stay = room.voters.filter(id => id in room.votes || !away.includes(id));
    if (stay.length !== room.voters.length) { room.voters = stay; changed = true; closeRoundIfDone(room, now); }
  }
  return changed;
}

export function act(room, me, a, now) {
  const host = () => me.id === room.hostId || fail('Only the host can do that.', 403);
  const inPhase = (...ps) => ps.includes(room.phase) || fail('That moment has passed.');
  const isOutlier = () => room.result?.outlier?.id === me.id || fail('Only the exposed player can do that.', 403);
  room.touched = now;
  switch (a?.type) {
    case 'ready': inPhase('lobby'); me.ready = !!a.ready; break;
    case 'settings': host(); inPhase('lobby'); room.settings = cleanSettings(a.settings, room.settings); break;
    case 'start': {
      host(); inPhase('lobby');
      if (room.players.some(p => p.online && p.id !== me.id && !p.ready)) fail('Not everyone is ready yet.');
      Object.assign(room, { round: 0, log: [], glasses: {}, stats: null }); startRound(room, now); break;
    }
    case 'vote':
      if (room.phase !== 'question' || a.ballot !== room.ballot) fail('This vote is closed.');
      if (!room.voters.includes(me.id)) fail('You join from the next question.', 403);
      if (me.id in room.votes) fail('Your vote is already locked.');
      if (typeof a.yes !== 'boolean') fail('Vote yes or no.', 400);
      room.votes[me.id] = a.yes; closeRoundIfDone(room, now); break;
    case 'without': { // host: carry on without players who dropped off before voting
      host(); inPhase('question');
      room.voters = room.voters.filter(id => id in room.votes || byId(room, id).online); closeRoundIfDone(room, now); break;
    }
    case 'explained': inPhase('reveal'); isOutlier(); room.trial.explained = true; break;
    case 'choose': {
      inPhase('reveal'); isOutlier(); if (!['answer', 'drink', 'pass'].includes(a.choice)) fail('Unknown choice.', 400);
      if (!room.trial.explained) fail('Explain your vote first.');
      const t = room.trial; t.outcome = a.choice; room.log.at(-1).hid = a.choice !== 'answer';
      if (a.choice === 'drink' && t.amount === WHOLE_GLASS && t.twist !== 'point') room.glasses[me.id] = 1;
      setPhase(room, 'done', now); break;
    }
    case 'next':
      host(); if (['lobby', 'end'].includes(room.phase)) fail('No game is running.');
      if (a.ballot !== room.ballot) fail('The game has already moved on.');
      if (room.phase === 'question') startRound(room, now, true); // skip: same round, new question
      else if (room.round >= room.settings.rounds) endGame(room, now); else startRound(room, now);
      break;
    case 'end': host(); if (['lobby', 'end'].includes(room.phase)) fail('No game is running.'); endGame(room, now); break;
    case 'again': host(); inPhase('end'); for (const p of room.players) p.ready = false; Object.assign(room, { round: 0, result: null, trial: null, question: null }); setPhase(room, 'lobby', now); break;
    case 'kick': host(); if (a.id === me.id || !byId(room, a.id)) fail('No such player.', 400); removePlayer(room, a.id, now); break;
    case 'leave': removePlayer(room, me.id, now); break;
    default: fail('Unknown action.', 400);
  }
}
function endGame(room, now) { room.votes = {}; room.voters = []; room.trial = null; room.stats = buildStats(room.log); setPhase(room, 'end', now); }

/** Everything one player may know right now. Nothing about who voted what is ever included. */
export function view(room, me, now) {
  const q = room.question, t = room.trial, voting = room.phase === 'question';
  const inGame = !['lobby', 'end'].includes(room.phase);
  return {
    code: room.code, rev: room.rev, phase: room.phase, age: now - room.phaseAt, round: room.round, ballot: room.ballot, settings: room.settings,
    you: { id: me.id, name: me.name, host: me.id === room.hostId, ready: me.ready,
      voter: voting && room.voters.includes(me.id), voted: voting && me.id in room.votes },
    players: room.players.map(p => ({ id: p.id, name: p.name, host: p.id === room.hostId, ready: p.ready, online: p.online,
      ...(voting ? { voter: room.voters.includes(p.id), voted: p.id in room.votes } : {}) })),
    duel: voting && !!room.duel,
    question: inGame && q ? { text: q.text, category: q.category, level: q.level } : null,
    result: inGame && !voting ? room.result : null,
    trial: inGame && !voting && t ? { ...t, asks: undefined, ask: t.explained ? t.asks[me.id] ?? null : null } : null,
    stats: room.phase === 'end' ? room.stats : null,
  };
}
