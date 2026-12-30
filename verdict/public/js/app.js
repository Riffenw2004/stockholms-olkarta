import { h, patch } from './dom.js';
import { call, connect } from './net.js';
import { timeline, sceneAt, nextMoment, spinAt } from './reveal.js';

const MODES = {
  'after-dark': ['After Dark', 'Dating, sex, cheating'], 'no-filter': ['No Filter', 'Secrets and confessions'], 'party-animals': ['Party Animals', 'Nights that went too far'],
  'moral-dilemma': ['Moral Dilemma', 'No right answers'], 'dirty-minds': ['Dirty Minds', 'Explicit. You were warned.'], 'wild-card': ['Wild Card', 'All of it, at random'],
};
const KINDS = { explain: 'Explain your vote', story: 'Embarrassing story', followup: 'Follow-up question', group: 'The group asks', dare: 'Dare', point: 'Drag someone else in', drink: 'Drink' };
const LENGTHS = [[10, 'Quick'], [15, 'Classic'], [25, 'Long night']];
const DEFENSE_MS = 60_000;
const store = { get: () => { try { return JSON.parse(localStorage.getItem('verdict')); } catch { return null; } }, set: v => { try { v ? localStorage.setItem('verdict', JSON.stringify(v)) : localStorage.removeItem('verdict'); } catch { /* private mode: the session lives until the tab closes */ } } };

const ui = { screen: 'home', session: store.get(), name: store.get()?.name || '', code: '', settings: { modes: ['wild-card'], rounds: 15 }, sheet: null, s: null, start: 0, live: true, busy: false, confirm: null };
let stop = null, clock = 0, timer = 0, lock = null, buzzed = '';
const $app = document.getElementById('app'), $toast = document.getElementById('toast');
const age = () => performance.now() - ui.start;
const toast = m => { $toast.textContent = m; $toast.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(() => { $toast.className = ''; }, 3200); };
const buzz = p => { try { navigator.vibrate?.(p); } catch { /* not allowed yet */ } };

/* ---------- pieces ---------- */
const logo = (big) => h`<div class="logo ${big ? 'big' : ''}" role="img" aria-label="The Verdict"><span class="the">The</span><span class="row">${[...'VERDICT'].map((c, i) => h`<b class="${c === 'I' ? 'lone' : ''}" style="--i:${i}">${c}</b>`)}</span></div>`;
const heat = l => h`<span class="heat" role="img" aria-label="Heat ${l} of 4">${[1, 2, 3, 4].map(i => h`<i class="${i <= l ? 'on' : ''}"></i>`)}</span>`;
const btn = (a, label, cls = '', extra = '') => h`<button type="button" class="btn ${cls}" data-a="${a}" ${extra} ${ui.busy ? h`disabled` : ''}>${label}</button>`;
const arg = v => h`data-v="${v}"`;
const size = t => t.length < 42 ? 'xl' : t.length < 72 ? 'l' : 'm';
const fit = n => h`style="--n:${Math.max(4, [...n].length)}"`; // giant nicknames scale to their length
const people = (list, note) => h`<ul class="people">${list.map(p => h`<li class="${p.on ? 'on' : ''} ${p.off ? 'off' : ''}"><span>${p.name}</span>${note(p)}</li>`)}</ul>`;
const host = s => s.players.find(p => p.host)?.name || 'the host';
const list = names => names.length < 2 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

const settingsForm = (v, full) => h`
  <fieldset><legend>Pick your poison</legend><div class="modes">${Object.entries(MODES).map(([k, [n, d]]) => h`<button type="button" class="mode" data-a="mode" ${arg(k)} aria-pressed="${String(v.modes.includes(k))}"><b>${n}</b><span>${d}</span></button>`)}</div></fieldset>
  <fieldset><legend>Questions</legend><div class="seg">${LENGTHS.map(([n, d]) => h`<button type="button" data-a="rounds" ${arg(n)} aria-pressed="${String(v.rounds === n)}"><b>${n}</b> ${d}</button>`)}</div></fieldset>
  ${full && h`<fieldset><legend>Consequences</legend><div class="chips">${Object.entries(KINDS).map(([k, n]) => h`<button type="button" data-a="kind" ${arg(k)} aria-pressed="${String(v.consequences.includes(k))}">${n}</button>`)}</div>
  <p class="note">Every consequence can be passed. Drink cards always have an alcohol-free option. Switch everything off to play without consequences.</p></fieldset>`}`;

// Shown from the start page, the lobby and the menu during a game. Keep in step with server/game.mjs.
const RULES = [
  ['Målet', 'Hamna inte i minoriteten. Alla svarar i hemlighet, men är ni oense åker någon dit.'],
  ['Kom igång', 'En person skapar rummet och är värd. Resten skannar QR-koden eller skriver in rumskoden och trycker på ”I am ready”. Ni kan vara 2 till 20, var och en på sin egen mobil.'],
  ['1. Rösta', 'Alla får samma fråga och svarar Yes eller No. Ett tryck låser svaret. Ingen ser vad du röstat, bara att du har röstat.'],
  ['2. Avslöjandet', 'Korten vänds. Är alla överens går ni vidare. Är ni oense avslöjas en person från den mindre sidan. Är den sidan fler än en snurrar namnen och en åker dit. De andra förblir hemliga. Är det lika kan vem som helst bli vald.'],
  ['3. Vid skampålen', 'Den som avslöjats väljer:'],
  ['Defend yourself', 'Du förhörs. Varje mobil visar en egen fråga att ställa till dig. Sedan röstar de andra: tror de på dig går du fri, annars får du ett straff. Vid lika går du fri.'],
  ['Accept your fate', 'Du slipper förhöret och tar straffet som gruppen väljer.'],
  ['Challenge the group', 'De andra får förklara sina svar. Du pekar ut den sämsta ursäkten, och den personen får straffet i stället. Du kan också låta alla gå.'],
  ['Straffen', 'Det kan vara en utmaning, en följdfråga eller en pinsam historia. Man får alltid trycka på Pass. Värden väljer vilka sorter som är med, och dryckeskorten är avstängda från början.'],
  ['Bra att veta', 'Frågorna blir värre ju längre ni spelar. Den som redan har avslöjats skonas om det finns någon annan att välja. Tappar någon uppkopplingen kan värden fortsätta utan den personen. Är ni bara två avslöjas en av er när ni svarar olika.'],
];
const rules = () => h`<div class="shade" data-a="sheet" data-v="" data-k="shade"></div><div class="sheet rulebook" role="dialog" aria-modal="true" aria-label="Spelregler" lang="sv" data-k="sheet-rules"><h2>Spelregler</h2>
  <dl>${RULES.map(([t, d]) => h`<dt>${t}</dt><dd>${d}</dd>`)}</dl><div class="close">${btn('sheet', 'Jag fattar', 'red', arg(''))}</div></div>`;

/* ---------- before the room ---------- */
const home = () => h`<main class="screen home" data-k="home">
  <div class="mid">${logo(true)}<p class="tag">The group decides. You face the verdict.</p></div>
  <div class="foot">
    ${ui.session && btn('resume', `Back to room ${ui.session.code}`, 'red')}
    ${btn('go', 'Create a game', ui.session ? '' : 'red', arg('create'))}${btn('go', 'Join a game', '', arg('join'))}${btn('sheet', 'Spelregler', 'ghost', arg('rules'))}
    <p class="note">Everyone votes in secret. End up in the minority and it could be your name on every screen.<br>For adults, 18 and over. Questions are in Swedish.</p>
  </div></main>`;
const nameField = () => h`<label class="field"><span>Your nickname</span><input id="name" name="name" maxlength="14" autocomplete="off" autocapitalize="words" enterkeyhint="go" spellcheck="false" value="${ui.name}" required></label>`;
const top = t => h`<header class="bar"><button type="button" class="icon" data-a="go" data-v="home" aria-label="Back"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button><h1>${t}</h1><span></span></header>`;
const create = () => h`<form class="screen" data-k="create" data-f="create">${top('Create a game')}<div class="scroll">${nameField()}${settingsForm(ui.settings)}</div><div class="foot"><button class="btn red" ${ui.busy ? h`disabled` : ''}>Open the room</button><p class="note">By playing you confirm that you are 18 or older.</p></div></form>`;
const join = () => h`<form class="screen" data-k="join" data-f="join">${top('Join a game')}<div class="scroll"><label class="field code"><span>Room code</span><input id="code" name="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="next" value="${ui.code}" required></label>${nameField()}</div><div class="foot"><button class="btn red" ${ui.busy ? h`disabled` : ''}>Join the room</button><p class="note">By playing you confirm that you are 18 or older.</p></div></form>`;

/* ---------- in the room ---------- */
const bar = s => h`<header class="bar room"><span class="where">${s.phase === 'lobby' ? 'Lobby' : s.phase === 'end' ? 'Case closed' : h`<b>${s.round}</b> of ${s.settings.rounds}`}</span>${s.question ? heat(s.question.level) : h`<span></span>`}<button type="button" class="icon" data-a="sheet" data-v="menu" aria-label="Menu"><svg viewBox="0 0 24 24"><path d="M4 8h16M4 16h16"/></svg></button></header>`;
let qr = { url: '', path: '', n: 0 };
const invite = s => `${location.origin}/${s.code}`;
function qrCode(url) {
  if (qr.url !== url && window.qrlib) {
    const q = window.qrlib(0, 'M'); q.addData(url); q.make(); const n = q.getModuleCount(); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    qr = { url, path: d, n };
  }
  return qr.url === url && h`<svg class="qr" viewBox="-3 -3 ${qr.n + 6} ${qr.n + 6}" shape-rendering="crispEdges" role="img" aria-label="QR code to join the room"><rect x="-3" y="-3" width="100%" height="100%"/><path d="${qr.path}"/></svg>`;
}
function lobby(s) {
  const on = s.players.filter(p => p.online), waiting = on.filter(p => !p.host && !p.ready), missing = 2 - on.length;
  return h`<main class="screen" data-k="lobby">${bar(s)}<div class="scroll">
    <section class="invite">${qrCode(invite(s))}<div><p>Room code</p><strong class="roomcode">${s.code}</strong>${btn('share', 'Share invite', 'small')}</div></section>
    <button type="button" class="rules" data-a="sheet" data-v="settings" ${s.you.host ? '' : h`disabled`}><span><b>${s.settings.modes.map(m => MODES[m][0]).join(', ')}</b>${s.settings.rounds} questions, ${s.settings.consequences.length ? 'consequences on' : 'no consequences'}</span>${s.you.host && h`<em>Change</em>`}</button>
    <button type="button" class="rules" data-a="sheet" data-v="rules"><span><b>Spelregler</b>Så funkar det</span><em>Läs</em></button>
    <h2 class="count">${s.players.length === 1 ? 'Just you so far' : `${s.players.length} in the room`}</h2>
    ${people(s.players.map(p => ({ ...p, on: p.host || p.ready, off: !p.online })), p => h`<small>${!p.online ? 'Offline' : p.host ? 'Host' : p.ready ? 'Ready' : 'Not ready'}</small>`)}
  </div><div class="foot">${s.you.host
    ? h`<button type="button" class="btn red" data-a="act" data-v="start" ${missing > 0 || waiting.length || ui.busy ? h`disabled` : ''}>${missing > 0 ? `Waiting for ${missing} more` : waiting.length ? `Waiting for ${waiting.length === 1 ? waiting[0].name : `${waiting.length} players`}` : 'Start the game'}</button>`
    : s.you.ready ? h`${btn('ready', 'Not ready after all', '', arg(''))}<p class="note">You are in. ${host(s)} starts the game.</p>` : btn('ready', 'I am ready', 'red', arg(1))}</div></main>`;
}

const question = s => h`<h1 class="q ${size(s.question.text)}" lang="sv">${s.question.text}</h1>`;
function voting(s) {
  if (age() < 1700) return h`<main class="screen intro" data-k="intro${s.ballot}"><div class="mid"><p>${MODES[s.question.category][0]}</p><strong>${s.round}</strong>${heat(s.question.level)}</div></main>`;
  if (s.you.voter && !s.you.voted) return h`<main class="screen" data-k="q${s.ballot}">${bar(s)}<div class="mid">${question(s)}</div>
    <div class="votes"><button type="button" data-a="vote" data-v="yes" ${ui.busy ? h`disabled` : ''}>Yes</button><button type="button" data-a="vote" data-v="no" ${ui.busy ? h`disabled` : ''}>No</button></div>
    <p class="note anon"><svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/></svg>${s.duel ? 'Just the two of you. If you disagree, one gets exposed.' : 'Secret. But one from the minority gets exposed.'}</p></main>`;
  const v = s.players.filter(p => p.voter), left = v.filter(p => !p.voted), gone = left.filter(p => !p.online);
  return h`<main class="screen" data-k="w${s.ballot}">${bar(s)}<div class="mid wait">
    <div class="sealed" aria-hidden="true"><i></i></div>
    <h1>${s.you.voted ? 'Your vote is locked.' : 'You are in from the next question.'}</h1><p>Waiting for ${left.length === 1 ? left[0].name : 'the others'}…</p>
    ${people(v.map(p => ({ ...p, on: p.voted, off: !p.online })), p => h`<small>${p.voted ? 'Locked' : p.online ? 'Thinking' : 'Offline'}</small>`)}</div>
    <div class="foot">${s.you.host && gone.length > 0 && btn('act', `Continue without ${list(gone.map(p => p.name))}`, '', arg('without'))}<p class="note">${v.length - left.length} of ${v.length} votes are in</p></div></main>`;
}

const NONE = [['Everyone agrees.', 'Suspicious, but nobody is exposed.'], ['Not a single traitor.', 'You all think exactly alike.'], ['One mind.', 'Nobody dared to stand alone. Or nobody had to.']];
const nextBtn = (s, cls = 'red') => s.you.host ? btn('next', s.round >= s.settings.rounds ? 'See the final verdict' : 'Next question', cls) : h`<p class="note">${host(s)} takes you to ${s.round >= s.settings.rounds ? 'the final verdict' : 'the next question'}.</p>`;
function reveal(s) {
  const r = s.result, tl = timeline(r, s.round), t = age(), scene = sceneAt(tl, t), o = r.outlier, mine = o?.id === s.you.id, few = Math.min(r.yes, r.no), even = r.yes === r.no, allies = o ? (o.vote === 'yes' ? r.yes : r.no) - 1 : 0;
  if (scene === 'void') return h`<main class="screen" data-k="void">${bar(s)}<div class="mid"><h1 class="q l">Mistrial.</h1><p class="lead">Too few votes came in, so nothing is revealed.</p></div><div class="foot">${nextBtn(s)}</div></main>`;
  if (scene === 'disagreed') return h`<main class="screen flood" data-k="dis"><div class="mid"><h1 class="shout">${r.duel ? 'You two disagree.' : even ? 'The room is split.' : few === 1 ? 'One person disagreed.' : `${few} people disagreed.`}</h1>${(even || few > 1) && h`<p class="shout small">One of you pays for it.</p>`}</div></main>`;
  if (scene === 'spin') { const n = s.players[(spinAt(t - tl.scenes.find(x => x[1] === 'spin')[0]) + s.round) % s.players.length].name; return h`<main class="screen flood hit" data-k="spin"><div class="mid"><h1 class="giant spin" ${fit(n)}>${n}</h1></div></main>`; }
  if (scene === 'name') return h`<main class="screen flood hit ${mine ? 'mine' : ''}" data-k="name"><div class="mid"><h1 class="giant" ${fit(o.name)}>${o.name}</h1><p class="shout small">${mine ? 'You have been exposed.' : 'has been exposed.'}</p></div></main>`;
  if (scene === 'verdict') return h`<main class="screen ${mine ? 'accused' : ''}" data-k="verdict">${bar(s)}<div class="mid">
      <p class="lead red">${few === 1 && !r.duel ? 'The outlier has been found.' : 'Somebody had to be exposed.'}</p><h1 class="giant" ${fit(o.name)}>${o.name}</h1>
      <p class="lead">voted <b>${o.vote}</b>${allies ? h`. ${allies === 1 ? 'One more' : `${allies} more`} of you did too, and ${allies === 1 ? 'is' : 'are'} keeping quiet.` : r.duel ? ' and you two disagree' : `, alone against ${r.yes + r.no - 1}`}</p><p class="recall" lang="sv">${s.question.text}</p></div>
    <div class="foot">${mine ? h`<button type="button" class="plea" data-a="plea" data-v="defend"><b>Defend yourself</b><span>Get questioned, then be judged</span></button>
      <button type="button" class="plea" data-a="plea" data-v="accept"><b>Accept your fate</b><span>No excuses. The group decides</span></button>
      <button type="button" class="plea" data-a="plea" data-v="challenge"><b>Challenge the group</b><span>Make them all explain</span></button>`
    : h`<p class="note">${o.name} is choosing: defend, accept or challenge ${r.duel ? 'you' : 'you all'}.</p>${s.you.host && nextBtn(s, 'ghost')}`}</div></main>`;
  const up = tl.flips.filter(f => f <= t).length, shown = tl.cards.slice(0, up), y = shown.filter(Boolean).length, done = scene === 'none';
  const line = done && NONE[s.round % 3];
  return h`<main class="screen" data-k="tally${s.ballot}">${bar(s)}<div class="mid tally">
    <p class="recall" lang="sv">${s.question.text}</p>
    <div class="score ${done ? 'still' : ''}"><div><strong>${y}</strong><span>Yes</span></div><div><strong>${up - y}</strong><span>No</span></div></div>
    <div class="deck ${up === tl.cards.length - 1 ? 'hush' : ''}" style="--c:${tl.cards.length > 10 ? 7 : Math.min(tl.cards.length, tl.cards.length > 7 ? 5 : 7)}">${tl.cards.map((c, i) => h`<div class="card ${i < up ? 'up' : ''}"><i></i><b>${i < up ? (c ? 'Yes' : 'No') : ''}</b></div>`)}</div>
    ${done ? h`<div class="line" data-k="line"><h1>${line[0]}</h1><p>${line[1]}</p></div>` : h`<div class="line" data-k="pre"><p>The votes are in.</p></div>`}</div>
    <div class="foot">${done && nextBtn(s)}</div></main>`;
}

function defense(s) {
  const o = s.result.outlier, mine = o.id === s.you.id, left = Math.max(0, Math.ceil((DEFENSE_MS - age()) / 1000));
  return h`<main class="screen ${mine ? 'accused' : ''}" data-k="defense">${bar(s)}<div class="mid"><p class="lead red">${mine ? 'Defend yourself' : `${o.name} has the floor`}</p>
    <div class="clock ${left <= 10 ? 'late' : ''}">${left || 'Time'}</div><p class="recall" lang="sv">${s.question.text}</p><p class="lead">${mine ? `You voted ${o.vote}. Everyone gets to ask you one question. No dodging.` : `Ask ${o.name} this, out loud:`}</p>${s.trial.ask && h`<p class="ask" lang="sv">${s.trial.ask}</p>`}</div>
    <div class="foot">${mine ? btn('act', 'I rest my case', 'red', arg('rest')) : s.you.host && btn('act', 'Go to judgment', left ? 'ghost' : 'red', arg('rest'))}</div></main>`;
}
function challenge(s) {
  const o = s.result.outlier, mine = o.id === s.you.id;
  return h`<main class="screen ${mine ? 'accused' : ''}" data-k="challenge">${bar(s)}<div class="scroll center"><h1 class="q l">The group is on trial.</h1>
    <p class="recall" lang="sv">${s.question.text}</p>
    ${mine ? h`<p class="lead">Make them explain, one at a time. Then pick the weakest excuse. That person takes the consequence.</p><div class="picks">${s.players.filter(p => p.id !== o.id).map(p => btn('blame', p.name, '', arg(p.id)))}</div>`
    : h`<p class="lead">${Math.min(s.result.yes, s.result.no) === 1 ? 'Explain out loud why you voted against them, one at a time.' : 'Say out loud how you voted and why, one at a time. Nobody can check if you lie.'} ${o.name} decides whose excuse was the weakest.</p>`}</div>
    <div class="foot">${mine ? btn('blame', 'Fair enough, nobody', 'ghost', arg('')) : s.you.host && nextBtn(s, 'ghost')}</div></main>`;
}
function sentencing(s) {
  const t = s.trial, target = t.targetId === s.you.id;
  if (!s.you.juror || s.you.judged) return h`<main class="screen ${target ? 'accused' : ''}" data-k="sw">${bar(s)}<div class="mid"><h1 class="q l">${target ? (t.judgeId ? 'Your sentence is being picked.' : 'The group is deciding your fate.') : s.you.judged ? 'Your verdict is in.' : 'Sentence is being passed.'}</h1>
    <p class="lead">${t.judgeId ? '' : `${t.cast} of ${t.of} have decided`}</p></div><div class="foot">${s.you.host && nextBtn(s, 'ghost')}</div></main>`;
  return h`<main class="screen" data-k="sentence">${bar(s)}<div class="scroll center"><h1 class="q l">${t.canAcquit ? `Judge ${t.targetName}` : `Sentence ${t.targetName}`}</h1>
    <p class="lead">${t.canAcquit ? 'Did you buy that? If not, pick what happens now.' : 'Pick what happens now. Most votes wins.'}</p>
    <div class="cards">${t.cards.map((c, i) => h`<button type="button" class="sent" data-a="sentence" ${arg(i)} ${ui.busy ? h`disabled` : ''}><b>${KINDS[c.kind]}</b><span lang="sv">${c.text}</span></button>`)}</div></div>
    <div class="foot">${t.canAcquit && !t.cards.length && btn('sentence', 'Guilty', 'red', arg('guilty'))}${t.canAcquit && btn('sentence', 'I believe it. Let them go', '', arg('acquit'))}</div></main>`;
}
function consequence(s) {
  const t = s.trial, target = t.targetId === s.you.id;
  return h`<main class="screen ${target ? 'accused' : ''}" data-k="cons">${bar(s)}<div class="mid"><p class="lead red">${target ? 'Your sentence' : `${t.targetName}, your sentence`}</p>
    <div class="order"><b>${KINDS[t.card.kind]}</b><p lang="sv">${t.card.text}</p></div>${t.tally && h`<p class="lead">Guilty by ${t.tally.guilty} to ${t.tally.free}</p>`}</div>
    <div class="foot">${(target || s.you.host) && h`${btn('serve', 'Done', 'red', arg(1))}${btn('serve', 'Pass', 'ghost', arg(''))}`}${target && h`<p class="note">Passing is always allowed.</p>`}</div></main>`;
}
function done(s) {
  const t = s.trial, n = t.targetName, o = s.result.outlier.name;
  const [a, b] = { acquitted: ['Case dismissed.', `${n} walks free.`], convicted: ['Guilty.', `The group did not buy it, ${n}.`], accepted: ['Fate accepted.', `${n} takes it without a word.`],
    served: ['Sentence served.', `${n} has paid their debt to the group.`], passed: ['Pass.', `${n} lives to be judged another day.`], peace: ['Fair enough.', `${o} lets you all off the hook.`], escaped: ['Case closed.', 'The accused has left the room.'] }[t.outcome];
  return h`<main class="screen" data-k="done">${bar(s)}<div class="mid"><h1 class="q xl">${a}</h1><p class="lead">${b}</p>${t.tally && h`<div class="score small"><div><strong>${t.tally.guilty}</strong><span>Guilty</span></div><div><strong>${t.tally.free}</strong><span>Let go</span></div></div>`}</div><div class="foot">${nextBtn(s)}</div></main>`;
}
function end(s) {
  const x = s.stats, times = n => n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`, row = (t, big, sub, q) => h`<li><p>${t}</p><strong>${big}</strong>${sub && h`<span>${sub}</span>`}${q && h`<q lang="sv">${q}</q>`}</li>`;
  return h`<main class="screen" data-k="end">${bar(s)}<div class="scroll"><h1 class="q xl">The final verdict</h1><p class="lead">${x.rounds} ${x.rounds === 1 ? 'question' : 'questions'}, ${x.exposures ? `${x.exposures} exposed` : 'nobody exposed'}.</p><ul class="stats">
    ${x.mostExposed && row('Most exposed', list(x.mostExposed.names), `Exposed ${times(x.mostExposed.count)}`)}
    ${x.biggestOutlier?.against > 1 && row('Biggest outlier', x.biggestOutlier.name, `Alone against ${x.biggestOutlier.against}`, x.biggestOutlier.text)}
    ${x.mostControversial && row('Most controversial', list(x.mostControversial.names), `${x.mostControversial.count} guilty ${x.mostControversial.count === 1 ? 'verdict' : 'verdicts'} from the group`)}
    ${x.mostUnanimous && row('Most unanimous opinion', `All ${x.mostUnanimous.count} said ${x.mostUnanimous.answer}`, '', x.mostUnanimous.text)}
    ${x.mostDivided && row('Split the room', `${x.mostDivided.yes} yes, ${x.mostDivided.no} no`, '', x.mostDivided.text)}</ul></div>
    <div class="foot">${s.you.host ? btn('act', 'Play again', 'red', arg('again')) : h`<p class="note">${host(s)} can start another game with the same room.</p>`}</div></main>`;
}

function sheet(s) {
  if (!ui.sheet) return;
  if (ui.sheet === 'rules') return rules();
  const running = !['lobby', 'end'].includes(s.phase), sure = (k, label, ask) => btn(ui.confirm === k ? k : 'confirm', ui.confirm === k ? ask : label, ui.confirm === k ? 'red' : 'ghost', arg(k));
  const body = ui.sheet === 'settings' && s.you.host && s.phase === 'lobby' ? h`<h2>House rules</h2>${settingsForm(s.settings, true)}${btn('sheet', 'Done', 'red', arg(''))}` : h`<h2>Room ${s.code}</h2>
    ${people(s.players.map(p => ({ ...p, off: !p.online, on: p.online })), p => s.you.host && p.id !== s.you.id ? h`<button type="button" class="link" data-a="${ui.confirm === p.id ? 'kick' : 'confirm'}" ${arg(p.id)}>${ui.confirm === p.id ? 'Sure?' : 'Remove'}</button>` : h`<small>${p.id === s.you.id ? 'You' : p.host ? 'Host' : p.online ? '' : 'Offline'}</small>`)}
    ${btn('sheet', 'Spelregler', '', arg('rules'))}${btn('share', 'Share invite')}${s.you.host && s.phase === 'question' && btn('next', 'Skip this question')}
    ${s.you.host && running && sure('end', 'End the game', 'Tap again to end the game')}${sure('leave', 'Leave the room', 'Tap again to leave')}`;
  return h`<div class="shade" data-a="sheet" data-v="" data-k="shade"></div><div class="sheet" role="dialog" aria-modal="true" data-k="sheet-${ui.sheet}">${body}</div>`;
}

/* ---------- render loop ---------- */
const PHASES = { lobby, question: voting, reveal, defense, challenge, sentencing, consequence, done, end };
function render() {
  clearTimeout(timer);
  const s = ui.s, screens = { home, create, join };
  if (ui.screen !== 'room') patch($app, h`${screens[ui.screen]()}${ui.sheet === 'rules' && rules()}`);
  else if (!s) patch($app, h`<main class="screen" data-k="load"><div class="mid">${logo()}<p class="lead">Entering room ${ui.session.code}…</p></div><div class="foot">${btn('go', 'Back', 'ghost', arg('home'))}</div></main>`);
  else {
    patch($app, h`${PHASES[s.phase](s)}${!ui.live && h`<div class="lost" data-k="lost">Reconnecting…</div>`}${sheet(s)}`);
    let at = Infinity;
    if (s.phase === 'question') at = 1700; else if (s.phase === 'defense') at = (Math.floor(age() / 1000) + 1) * 1000; else if (s.phase === 'reveal') { const tl = timeline(s.result, s.round); at = sceneAt(tl, age()) === 'spin' ? Math.min(age() + 60, nextMoment(tl, age())) : nextMoment(tl, age()); feel(s, sceneAt(tl, age())); }
    if (Number.isFinite(at) && at > age()) timer = setTimeout(render, at - age() + 8);
  }
}
function feel(s, scene) { // the phone reacts too, once per scene
  const key = `${s.ballot}${scene}`; if (buzzed === key) return; buzzed = key;
  if (scene === 'disagreed' || scene === 'spin') buzz(80); if (scene === 'name') buzz(s.result.outlier.id === s.you.id ? [300, 80, 300, 80, 600] : 200);
}
function setState(s) {
  if (!s || (ui.s && ui.s.code === s.code && s.rev < ui.s.rev)) return;
  if (ui.s?.phase !== s.phase || ui.s?.ballot !== s.ballot) ui.confirm = null;
  if (ui.sheet === 'settings' && s.phase !== 'lobby') ui.sheet = null;
  const start = performance.now() - s.age;
  if (!ui.s || ui.s.phase !== s.phase || ui.s.ballot !== s.ballot || Math.abs(start - ui.start) > 1500) ui.start = start; // ignore small jitter
  ui.s = s; render();
}
function enter(session, state) {
  stop?.(); ui.session = session; store.set(session); ui.screen = 'room'; ui.s = null; ui.sheet = null; ui.live = true; buzzed = '';
  history.replaceState(null, '', `/${session.code}`); if (state) setState(state); else render();
  if (!window.qrlib) import('/vendor/qrcode.js').then(m => { window.qrlib = m.default; render(); }).catch(() => {});
  stop = connect(session, { onState: setState, onGone: () => exit('You are no longer in that room.'), onStatus: ok => { if (ui.live !== ok) { ui.live = ok; clearTimeout(clock); clock = setTimeout(render, ok ? 0 : 1500); } } });
  awake();
}
function exit(msg) { stop?.(); stop = null; store.set(null); Object.assign(ui, { session: null, s: null, screen: 'home', sheet: null, confirm: null }); history.replaceState(null, '', '/'); lock?.release().catch(() => {}); lock = null; if (msg) toast(msg); render(); }
async function awake() { try { if (ui.screen === 'room' && document.visibilityState === 'visible' && (!lock || lock.released)) lock = await navigator.wakeLock?.request('screen'); } catch { /* unsupported or low battery */ } }
document.addEventListener('visibilitychange', awake);

/* ---------- actions ---------- */
async function busy(fn) {
  if (ui.busy) return; ui.busy = true; render();
  try { await fn(); } catch (e) { if (e.gone && ui.screen === 'room') exit(e.message); else toast(e.message); } finally { ui.busy = false; render(); }
}
const send = a => busy(async () => setState((await call(`/${ui.session.code}/act`, a, ui.session.token)).state));
const change = fn => { const cur = ui.screen === 'room' ? ui.s.settings : ui.settings, next = fn(structuredClone(cur)); if (ui.screen === 'room') send({ type: 'settings', settings: next }); else { ui.settings = next; render(); } };
const toggle = (a, v) => a.includes(v) ? a.filter(x => x !== v) : [...a, v];
const actions = {
  go: v => { ui.sheet = null; stop?.(); stop = null; ui.s = null; ui.screen = v; history.replaceState(null, '', '/'); render(); if (v !== 'home') document.getElementById(v === 'join' ? 'code' : 'name')?.focus(); },
  resume: () => enter(ui.session),
  mode: v => change(s => { s.modes = v === 'wild-card' ? [v] : toggle(s.modes.filter(m => m !== 'wild-card'), v); if (!s.modes.length) s.modes = ['wild-card']; return s; }),
  rounds: v => change(s => ({ ...s, rounds: +v })), kind: v => change(s => ({ ...s, consequences: toggle(s.consequences, v) })),
  sheet: v => { ui.sheet = v || null; ui.confirm = null; render(); }, confirm: v => { ui.confirm = v; render(); },
  act: v => send({ type: v }), end: () => { ui.sheet = null; send({ type: 'end' }); }, ready: v => send({ type: 'ready', ready: !!v }),
  vote: v => { buzz(30); send({ type: 'vote', yes: v === 'yes', ballot: ui.s.ballot }); },
  next: () => { ui.sheet = null; send({ type: 'next', ballot: ui.s.ballot }); },
  plea: v => send({ type: 'plea', plea: v }), blame: v => send({ type: 'blame', id: v || null }),
  sentence: v => send({ type: 'sentence', pick: /^\d+$/.test(v) ? +v : v }), serve: v => send({ type: 'consequence', done: !!v }),
  kick: v => { ui.confirm = null; send({ type: 'kick', id: v }); },
  leave: () => busy(async () => { await call(`/${ui.session.code}/act`, { type: 'leave' }, ui.session.token); exit(); }),
  share: async () => {
    const url = invite(ui.s);
    try { if (navigator.share) await navigator.share({ title: 'The Verdict', text: `Join my room ${ui.s.code}`, url }); else { await navigator.clipboard.writeText(url); toast('Invite link copied.'); } }
    catch (e) { if (e.name !== 'AbortError') toast(url); }
  },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && !b.disabled) actions[b.dataset.a]?.(b.dataset.v ?? ''); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && ui.sheet) actions.sheet(''); });
document.addEventListener('input', e => {
  if (e.target.id === 'name') ui.name = e.target.value;
  if (e.target.id === 'code') { ui.code = e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); if (ui.code.length === 4) document.getElementById('name').focus(); }
});
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target.dataset.f, name = ui.name.trim();
  if (!name) return toast('Pick a nickname first.');
  if (f === 'join' && ui.code.length !== 4) return toast('The room code has four letters.');
  busy(async () => { const r = f === 'create' ? await call('', { name, settings: ui.settings }) : await call(`/${ui.code}/join`, { name }); enter({ code: r.code, token: r.token, name }, r.state); });
});

/* ---------- start ---------- */
const linked = /^\/([a-z]{4})$/i.exec(location.pathname)?.[1].toUpperCase();
if (linked && ui.session?.code === linked) enter(ui.session);
else { if (linked) { ui.screen = 'join'; ui.code = linked; } render(); if (linked) document.getElementById('name').focus(); }
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('/sw.js').catch(() => {});
