import { resolvePrice, average, distance, walkMinutes, sortBars, validPrice, validCl, VERIFY_USERS, VERIFY_DAYS, days } from './pricing.js';
import { store } from './store.js';
import { label, now, nightAt, upcoming } from './crowd.js';
import { createMap, tone } from './map.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const TYPES = { pub: 'Pub', ol: 'Ölbar', cocktail: 'Cocktailbar', klubb: 'Nattklubb', sport: 'Sportbar', vin: 'Vinbar', takbar: 'Takbar', krog: 'Krog med bar', restaurang: 'Restaurang' };
const FAME = { 3: 'Mycket välkänd', 2: 'Välkänd', 1: 'Lokalt ställe' };
const SORT = { cheap: 'Billigast öl', dear: 'Dyrast öl', fame: 'Popularitet', near: 'Avstånd' };
const PAGE = 40;

const S = { tab: 'explore', bar: null, form: null, q: '', area: '', type: '', priced: false, fresh: false, sort: 'fame', radius: 1000, rank: 'cheap', shown: PAGE, me: null, snap: 'half' };
let raw = { bars: [], prices: [], reports: [] }, bars = [], byId = new Map(), M = null, geoBusy = false;

// ---------- data ----------
function rebuild() {
  const ext = group(raw.prices), rep = group(raw.reports.filter(x => x.kind !== 'age'));
  bars = raw.bars.map(b => {
    const own = raw.reports.find(x => x.kind === 'age' && x.barId === b.id); if (own) b = { ...b, age: { text: `${own.age} år`, at: own.at } };
    const e = ext.get(b.id) || [], r = rep.get(b.id) || [];
    return { ...b, beer: resolvePrice(e.filter(x => !x.hh), r.filter(x => !x.hh)), happy: resolvePrice(e.filter(x => x.hh), r.filter(x => x.hh)), mine: r.filter(x => x.mine), dist: S.me ? distance(S.me, b) : null };
  });
  byId = new Map(bars.map(b => [b.id, b]));
}
function group(a) { const m = new Map(); for (const x of a) (m.get(x.barId) || m.set(x.barId, []).get(x.barId)).push(x); return m; }
const active = () => { const f = [S.type && TYPES[S.type], S.area].filter(Boolean); return f.length ? `<p class="muted" style="margin:6px 2px 10px">Visar bara: ${f.map(esc).join(', ')} <button class="back" data-act="clear">Rensa filter</button></p>` : ''; };
const norm = s => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '');
function filtered() {
  const q = norm(S.q.trim());
  return bars.filter(b => (!S.area || b.area === S.area) && (!S.type || b.type === S.type) && (!S.priced || b.beer) && (!S.fresh || (b.beer && b.beer.at && !b.beer.old)) && (!q || norm(`${b.name} ${b.address || ''} ${b.area} ${TYPES[b.type]}`).includes(q)));
}
const within = () => filtered().filter(b => b.dist != null && b.dist <= S.radius);

// ---------- text ----------
const date = iso => new Date(iso).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' });
const meters = m => m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`;
const walk = b => b.dist == null ? '' : `${meters(b.dist)}, ca ${walkMinutes(b.dist)} min`;
const STATUS = { verified: 'Verifierat', user: 'Användarrapporterat', external: 'Extern uppgift', approved: 'Granskat pris' };
const age = p => !p.at ? 'odaterat' : p.old ? 'gammalt' : p.status === 'verified' ? 'verifierat' : days(p.at) < 30 ? 'nytt' : date(p.at);
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'källa'; } };
const safe = u => /^https:\/\//.test(u || '') ? esc(u) : '';
const price = b => b.beer ? `<span class="p ${tone(b)}">${b.beer.price} kr<i>${b.beer.cl ? b.beer.cl + ' cl, ' : ''}${age(b.beer)}</i></span>` : '<span class="p none">Pris saknas</span>';
const row = (b, i) => `<button class="row${i != null ? ' rank' : ''}" data-bar="${esc(b.id)}">${i != null ? `<span class="n">${i + 1}</span>` : ''}<b>${esc(b.name)}</b>${price(b)}<small>${b.dist != null ? esc(walk(b)) + ' · ' : ''}${esc(TYPES[b.type])}, ${esc(b.area)}</small></button>`;
const list = (a, rank) => a.slice(0, S.shown).map((b, i) => row(b, rank ? i : null)).join('') + (a.length > S.shown ? `<button class="more" data-act="more">Visa fler (${a.length - S.shown} kvar)</button>` : '');
const seg = (name, opts, cur) => `<div class="seg">${opts.map(([v, t]) => `<button type="button" data-set="${name}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${t}</button>`).join('')}</div>`;

const DAY = { Mo: 'mån', Tu: 'tis', We: 'ons', Th: 'tors', Fr: 'fre', Sa: 'lör', Su: 'sön', PH: 'helgdag' };
// OpenStreetMaps format ("Mo-Th 16:00-24:00; Su off") till läsbar svenska, en rad per regel.
const hours = h => h.split(/\s*;\s*/).filter(Boolean).map(r => esc(r.replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)\b/g, d => DAY[d]).replace(/\b(off|closed)\b/g, 'stängt').replace(/24\/7/, 'dygnet runt').replace(/-/g, '–').replace(/,(?=\S)/g, ', ').replace(/"/g, ''))).join('<br>');

// ---------- vyer ----------
const views = {
  explore() {
    const a = sortBars(filtered(), S.sort), p = a.filter(b => b.beer).length;
    return `<div class="head"><div><h1>${a.length} ${a.length === 1 ? 'ställe' : 'ställen'}</h1><p class="muted">${p} med ölpris</p></div>
      <select class="sel" id="sort" aria-label="Sortera">${Object.entries(SORT).map(([k, v]) => `<option value="${k}"${k === S.sort ? ' selected' : ''}>${v}</option>`).join('')}</select></div>` +
      (a.length ? list(a) : `<div class="empty"><p>Inget ställe matchar din sökning och dina filter.</p><button class="btn main" data-act="clear">Rensa filter</button></div>`);
  },
  near() {
    if (!S.me) return `<h1>Billig öl nära dig</h1><div class="empty"><p class="muted">Dela din position för att se avstånd, gångtid och billigaste ölen runt dig. Positionen stannar i din telefon.</p>
      <button class="btn main" data-act="gps"${geoBusy ? ' disabled' : ''}>${geoBusy ? 'Söker position…' : 'Använd min position'}</button><button class="btn" data-act="pick">Välj plats på kartan</button></div>`;
    const a = sortBars(within(), 'cheap'), priced = a.filter(b => b.beer), rest = a.filter(b => !b.beer), top = priced[0];
    return `<div class="head"><h1>Nära ${S.me.manual ? 'vald plats' : 'dig'}</h1><button class="back" data-act="pick">Byt plats</button></div>
      ${seg('radius', [[500, '500 m'], [1000, '1 km'], [2000, '2 km'], [5000, '5 km']], S.radius)}${active()}
      ${top ? `<button class="hero" data-bar="${esc(top.id)}">Billigaste kända ölen inom ${S.radius < 1000 ? '500 m' : S.radius / 1000 + ' km'}<span class="big">${top.beer.price} kr</span><b>${esc(top.name)}</b>${esc(walk(top))} gång${(v => v == null ? '' : `, ${label(v).toLowerCase()} just nu (uppskattat)`)(nightAt(top))}<br>${STATUS[top.beer.status]}, ${age(top.beer)}</button>` : `<div class="empty"><p>${a.length ? `Inget av de ${a.length} ställena inom området har ett känt ölpris än.` : 'Inga ställen i databasen inom området.'} Prova en större radie${a.length ? ' eller bli först med att rapportera' : ''}.</p></div>`}
      ${priced.length > 1 ? `<h2 style="margin-top:18px">Fler billiga alternativ</h2>${priced.slice(1, 1 + S.shown).map(b => row(b)).join('')}` : ''}
      ${rest.length ? `<h2 style="margin-top:22px">Pris saknas</h2>${sortBars(rest, 'near').slice(0, S.shown).map(b => row(b)).join('')}${rest.length > S.shown ? '<button class="more" data-act="more">Visa fler</button>' : ''}` : ''}`;
  },
  prices() {
    const f = filtered(), a = sortBars(f.filter(b => b.beer), S.rank), { avg, n } = average(f);
    const areas = [...new Set(f.map(b => b.area))].map(x => [x, average(f.filter(b => b.area === x))]).filter(x => x[1].n >= 3).sort((x, y) => x[1].avg - y[1].avg), mx = Math.max(...areas.map(x => x[1].avg));
    if (!n) return `<h1>Ölpriser</h1><div class="empty"><p>Inga kända priser för de här filtren.</p><button class="btn main" data-act="clear">Rensa filter</button></div>`;
    return `<h1>Ölpriser</h1>${active()}<div class="stat"><strong>${Math.round(avg)} kr</strong><p class="muted">i snitt på ${n} av ${f.length} ställen. Storleken varierar och en del priser är gamla.</p></div>
      ${areas.length > 1 ? `<h2>Snitt per område</h2><div class="bars">${areas.map(([x, v]) => `<div><span>${esc(x)}</span><i style="--w:${v.avg / mx * 100}%"></i><span>${Math.round(v.avg)} kr</span></div>`).join('')}</div>` : ''}
      ${seg('rank', [['cheap', 'Billigaste'], ['dear', 'Dyraste']], S.rank)}${list(a, true)}`;
  },
  about() {
    return `<div class="prose"><h1>Om ölkartan</h1><p>${bars.length} barer, restauranger och nattklubbar i Stockholm med adress och läge från öppna kartdata. Ställen öppnar och stänger, så kontrollera gärna innan du går.</p>
      <h2>Så funkar priserna</h2>
      <p><span class="tag verified">Verifierat</span><br>Minst ${VERIFY_USERS} personer har angett samma pris och storlek de senaste ${VERIFY_DAYS} dagarna.</p>
      <p><span class="tag user">Användarrapporterat</span><br>En eller två personer har rapporterat, eller så är rapporterna äldre.</p>
      <p><span class="tag external">Extern uppgift</span><br>Hämtat från en länkad webbkälla. Ingen här har bekräftat det.</p>
      <p>${store.name === 'review' ? 'Prisförslag granskas av kartans ägare innan de syns och märks ”Granskat pris”. ' : ''}Finns inget underlag står det ”Pris saknas”. En färsk rapport går före en extern uppgift. Två som säger att ett obekräftat pris är fel räcker för att ta bort det.</p>
      <h2>Avstånd</h2><p>Avstånd mäts fågelvägen. Gångtiden är en uppskattning med 30 procents omväg i lugn takt.</p>
      <h2>Åldersgränser</h2><p>Lagen kräver 18 år för att bli serverad alkohol på krogen. ${bars.filter(b => b.age).length} ställen har en egen gräns med källa eller granskat förslag. Övriga visar en allmän riktlinje för sin typ. Gränsen kan variera med kväll och evenemang, så kolla med stället.</p>
      <h2>Hur mycket folk</h2><p>En uppskattning, inte mätdata. Den räknar med typ av ställe, hur känt det är, veckodag, klockslag, löning den 25:e och helgdagar. Konserter, matcher och väder kan ändra allt. Google mäter besök på riktigt men låter inte andra appar hämta siffrorna. Därför finns en knapp till Google Maps på varje ställe. Leta efter ”Populära tider” där.</p>
      <h2>Popularitet</h2><p>En redaktionell bedömning i tre nivåer, inte ett mätvärde.</p>
      <h2>Källor</h2><p>Karta och platser: <a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps</a> och <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMaps bidragsgivare</a>. Externa priser kommer från <a href="https://vadkostarolen.se/" target="_blank" rel="noopener">Vad kostar ölen?</a>, menyer på TheFork och Cheap Beer in Stockholm. Källan länkas vid varje pris.</p>
      <claude-share></claude-share></div>`;
  },
};

// Allmän nivå per typ när ställets egen gräns inte är känd. Källa: krogguiden nedan. Visas alltid som obekräftad.
const AGE_GUIDE = 'https://vadkostarolen.se/artiklar/stockholm-nattliv-guide';
const AGE_TYPE = { klubb: ['20–23', 'Nattklubbar har ofta 20 år, ibland 23.'], restaurang: ['18', 'Gäller alkohol. Yngre får oftast äta med vuxna.'], other: ['18', 'Gäller alkohol. Gränsen kan vara högre på helgkvällar.'] };
function ageBox(b) {
  const link = u => `<a href="${safe(u)}" target="_blank" rel="noopener">${esc(host(u))}</a>`, k = b.age, t = AGE_TYPE[b.type] || AGE_TYPE.other;
  const nums = k ? [...new Set((k.text.match(/\b(18|19|2\d)(?= år)/g) || []).map(Number))].sort() : [];
  return `<div class="agebox"><strong>${k ? (nums.length > 1 ? `${nums[0]}–${nums.at(-1)}` : nums[0]) : t[0]} år</strong><div><p>${esc(k ? k.text : t[1])}</p>
    <small>${k ? (k.url ? `Källa: ${link(k.url)}. Kan variera mellan kvällar.` : `Granskad uppgift, ${date(k.at)}.`) : `Allmän riktlinje, inte bekräftad av stället (${link(AGE_GUIDE)}).`}${store.name === 'review' ? ' <button class="lnk" data-act="ageform">Föreslå rätt gräns</button>' : ''}</small></div></div>`;
}
// ---------- hur mycket folk ----------
const WD = ['mån', 'tis', 'ons', 'tors', 'fre', 'lör', 'sön'], hh = h => String(h % 24).padStart(2, '0');
function crowd(b) {
  const n = now(), days = upcoming(b, n), i = Math.min(S.day || 0, days.length - 1), d = days[i], live = i === 0 ? d.hours.find(x => x.h === n.h) : null;
  const pick = d.hours.find(x => x.h === S.hour) || live || d.best, when = i === 0 ? 'I dag' : i === 1 ? 'I morgon' : new Date(d.t).toLocaleDateString('sv-SE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const step = d.hours.length > 12 ? 3 : 2;
  return `<section class="crowd" aria-label="Hur mycket folk"><h2>Hur mycket folk? <small>Uppskattning</small></h2>
    <div class="days scroll">${days.map((x, j) => `<button data-day="${j}" aria-pressed="${j === i}" aria-label="${WD[x.dow]} ${new Date(x.t).getUTCDate()}, ${x.closed ? 'stängt' : 'som mest: ' + label(x.peak)}">${j ? WD[x.dow] : 'i dag'}<b>${new Date(x.t).getUTCDate()}</b><i style="--w:${x.closed ? 0 : x.peak}%"></i></button>`).join('')}</div>
    ${d.closed ? `<p class="say">Stängt</p><p class="why">${esc(when)}, enligt öppettiderna.</p>` : `<p class="say" aria-live="polite">${pick === live && live ? 'Just nu' : `Kl. ${hh(pick.h)}–${hh(pick.h + 1)}`}: ${label(pick.v).toLowerCase()}</p>
    <p class="why">${esc(when)}. ${esc(d.why)}.${pick !== d.best ? ` Mest folk kl. ${hh(d.best.h)}–${hh(d.best.h + 1)}.` : ''}</p>
    <div class="plot">${d.hours.map(x => `<button data-hour="${x.h}" class="${x === pick ? 'on' : ''}${x === live ? ' now' : ''}" title="${hh(x.h)}–${hh(x.h + 1)}: ${label(x.v)}" aria-label="Kl. ${hh(x.h)} till ${hh(x.h + 1)}: ${label(x.v)}"><i style="--v:${x.v}%"></i></button>`).join('')}</div>
    <div class="ticks" aria-hidden="true">${d.hours.map((x, j) => `<span>${j % step ? '' : hh(x.h)}</span>`).join('')}</div>`}
    <a class="btn gbtn" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(`${b.name} ${b.address || b.area} Stockholm`)}">Se hur fullt det är på Google</a>
    <p class="why" style="margin-top:12px">Bygger på typ av ställe, veckodag, löning och helgdagar, inte på mätningar.${d.guessed ? ' Öppettiderna är okända, så tiderna är typiska för den här sortens ställe.' : ''}</p></section>`;
}

function detail(b) {
  const p = b.beer, src = p?.status === 'external' && p.source, mine = b.mine.find(r => !r.hh);
  const when = !p ? '' : p.status === 'verified' ? `Senast bekräftat ${date(p.at)} av ${p.recent} personer` : p.status === 'user' ? `Rapporterat ${date(p.at)} av ${p.count} ${p.count === 1 ? 'person' : 'personer'}` : p.status === 'approved' ? `Godkänt ${date(p.at)}` : p.at ? `Källa från ${date(p.at)}` : `Källan saknar datum. Avläst ${date(src.readAt)}`;
  const wait = store.pending?.(b.id, p?.status === 'approved' ? p.at : '');
  const link = u => safe(u) ? `<a href="${safe(u)}" target="_blank" rel="noopener">${esc(host(u))}</a>` : '';
  const same = r => p && r && r.price === p.price && (r.cl ?? null) === (p.cl ?? null);
  return `<button class="back" data-act="back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>Tillbaka</button>
    <h1>${esc(b.name)}</h1><p class="muted">${esc(TYPES[b.type])}, ${esc(b.area)}${b.dist != null ? ` · ${esc(walk(b))} gång` : ''}</p>
    <div class="price">${p ? `<strong class="${tone(b)}">${p.price} kr</strong><div><span class="tag ${p.status}">${STATUS[p.status]}</span><p>${p.cl ? `${p.cl} cl` : 'Storlek okänd'}${src?.note ? ` · ${esc(src.note)}` : ''}<br>${when}${src ? `, ${link(src.url)}` : ''}</p></div>` : '<div><strong class="none">Pris saknas</strong><p>Är du här? Rapportera vad ölen kostar.</p></div>'}</div>
    ${p?.old ? '<p class="warn">Priset är gammalt och kan ha ändrats.</p>' : ''}${p?.disputes ? `<p class="warn">${p.disputes} ${p.disputes === 1 ? 'person' : 'personer'} säger att priset inte stämmer.</p>` : ''}
    ${b.happy ? `<p class="muted" style="margin:8px 2px">Happy hour: <b class="cheap">${b.happy.price} kr</b>${b.happy.cl ? ` för ${b.happy.cl} cl` : ''}${b.happy.status === 'external' ? `, ${esc((b.happy.source.note || '').toLowerCase())} (${link(b.happy.source.url)})` : ''}</p>` : ''}
    ${wait ? `<p class="muted" style="margin:8px 2px">Ditt förslag${wait.kind === 'price' ? ` (${wait.price} kr)` : ''} väntar på godkännande.</p>` : ''}
    ${p ? `<div class="btns"><button class="btn${same(mine) && mine.kind === 'price' ? ' main' : ''}" data-act="confirm">${same(mine) && mine.kind === 'price' ? 'Du har bekräftat' : 'Priset stämmer'}</button><button class="btn${same(mine) && mine.kind === 'dispute' ? ' main' : ''}" data-act="dispute">Stämmer inte</button></div>` : ''}
    <div class="btns"><button class="btn main" data-act="report">Rapportera ${p ? 'nytt ' : ''}pris</button><a class="btn" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&amp;travelmode=walking&amp;destination=${b.lat},${b.lng}">Hitta hit</a></div>
    ${ageBox(b)}
    ${crowd(b)}
    <p style="margin-top:18px">${esc(b.desc)}</p>
    <dl><dt>Adress</dt><dd>${b.address ? esc(b.address) + (b.postcode ? `, ${esc(b.postcode)}` : '') : 'Adress saknas'}</dd>
      <dt>Öppettider</dt><dd>${b.hours ? `${hours(b.hours)}<br><small class="muted">Från OpenStreetMap${b.hoursDate ? `, kontrollerat ${date(b.hoursDate)}` : ', kan ha ändrats'}</small>` : `Saknas. <a target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(b.name + ' ' + (b.address || '') + ' Stockholm')}">Se på Google Maps</a>`}</dd>
      <dt>Hemsida</dt><dd>${link(b.website) || 'Saknas'}</dd>${b.social ? `<dt>Socialt</dt><dd>${link(b.social)}</dd>` : ''}
      ${b.phone ? `<dt>Telefon</dt><dd><a href="tel:${esc(b.phone)}">${esc(b.phone)}</a></dd>` : ''}<dt>Popularitet</dt><dd>${FAME[b.fame]}</dd></dl>`;
}
function ageForm(b) {
  return `<button class="back" data-act="unform"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>${esc(b.name)}</button><h1>Vilken åldersgräns gäller?</h1>
    <p class="muted" style="margin-top:8px">Välj den gräns som gällde i dörren.</p>${seg('age', [18, 20, 21, 23, 25].map(x => [x, x + ' år']), S.form.age)}
    <div class="btns"><button class="btn main" data-act="sendage">Skicka förslag</button></div><p class="muted">Förslaget skickas utan namn till kartans ägare och visas för alla om det godkänns.</p>`;
}
function form(b) {
  if (S.form.age) return ageForm(b);
  const f = S.form;
  return `<button class="back" data-act="unform"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>${esc(b.name)}</button><h1>Vad kostar ölen?</h1>
    <form id="report" novalidate><div class="f"><label for="fp">Pris i kronor för en vanlig fatöl</label><input id="fp" type="number" inputmode="numeric" min="15" max="300" step="1" value="${esc(f.price)}" autocomplete="off"></div>
    <div class="f"><span>Storlek</span>${seg('cl', [[33, '33 cl'], [40, '40 cl'], [50, '50 cl'], [57, 'Pint']], f.cl)}</div>
    <label class="chk"><input id="fh" type="checkbox"${f.hh ? ' checked' : ''}>Det var ett happy hour-pris</label>
    <p class="warn" id="ferr" role="alert" hidden></p><div class="btns"><button class="btn main" id="fsave">${store.name === 'review' ? 'Skicka förslag' : 'Spara pris'}</button></div>
    <p class="muted">${store.name === 'review' ? 'Förslaget skickas utan namn till kartans ägare. Priset visas för alla om det godkänns.' : 'Dagens datum sparas. Rapporterar du igen ersätts ditt förra pris för den här baren.'}</p></form>`;
}

// ---------- granskning (ägaren kommer hit från pushnotisen) ----------
function readReview(h) {
  const m = store.approveUrl && /^granska\.([a-z0-9-]+)\.(\d+)\.(\d+)\.([01])\.(price|dispute|age)$/.exec(h);
  if (!m || !byId.has(m[1]) || (m[5] === 'age' ? ![18, 20, 21, 23, 25].includes(+m[2]) : !validPrice(+m[2])) || (+m[3] && !validCl(+m[3]))) return false;
  S.review = { barId: m[1], price: +m[2], cl: +m[3] || null, hh: m[4] === '1', kind: m[5] }; S.bar = m[1]; S.form = null; return true;
}
function review() {
  const r = S.review, b = byId.get(r.barId);
  if (r.kind === 'age') return `<button class="back" data-act="back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>Till kartan</button>
    <h1>Åldersgräns</h1><p class="muted">${esc(b.name)}, ${esc(b.address || b.area)}</p><div class="price"><strong>${r.price} år</strong><div><p>Föreslagen gräns</p></div></div>
    <dl><dt>På kartan nu</dt><dd>${esc(b.age?.text || 'Ingen bekräftad gräns')}</dd></dl>
    <div class="btns"><a class="btn main" target="_blank" rel="noopener" href="${esc(store.approveUrl(r))}">Godkänn</a><button class="btn" data-act="deny">Neka</button></div>
    <p class="muted">Godkänn öppnar GitHub. Tryck på Create där, så syns ändringen för alla inom någon minut. Bara kartans ägare kan godkänna.</p>`;
  const now = r.hh ? b.happy : b.beer, { avg, n } = average(bars.filter(x => x.area === b.area));
  const gap = now && r.kind === 'price' ? Math.round((r.price / now.price - 1) * 100) : null;
  const odd = r.kind === 'price' && ((gap != null && Math.abs(gap) > 30) || r.price < 35 || r.price > 130);
  return `<button class="back" data-act="back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 6-6 6 6 6"/></svg>Till kartan</button>
    <h1>${r.kind === 'price' ? 'Prisförslag' : 'Stämmer priset?'}</h1><p class="muted">${esc(b.name)}, ${esc(b.address || b.area)}</p>
    <div class="price"><strong>${r.price} kr</strong><div><p>${r.cl ? r.cl + ' cl' : 'Storlek okänd'}${r.hh ? ', happy hour' : ''}${r.kind === 'dispute' ? '<br>Någon säger att priset är fel.' : ''}</p></div></div>
    <dl><dt>På kartan nu</dt><dd>${now ? `${now.price} kr${now.cl ? ` för ${now.cl} cl` : ''}${gap ? ` (förslaget är ${Math.abs(gap)} % ${gap > 0 ? 'högre' : 'lägre'})` : ''}` : 'Pris saknas'}</dd>
      ${n ? `<dt>Snitt i området</dt><dd>${Math.round(avg)} kr, ${esc(b.area)}</dd>` : ''}</dl>
    ${odd ? '<p class="warn">Priset sticker ut. Kolla en extra gång innan du godkänner.</p>' : ''}
    <div class="btns"><a class="btn main" target="_blank" rel="noopener" href="${esc(store.approveUrl(r))}">${r.kind === 'price' ? 'Godkänn' : 'Ta bort priset'}</a><button class="btn" data-act="deny">${r.kind === 'price' ? 'Neka' : 'Behåll'}</button></div>
    <p class="muted">Godkänn öppnar GitHub. Tryck på Create där, så syns ändringen för alla inom någon minut. Bara kartans ägare kan godkänna.</p>`;
}

// ---------- rendering ----------
let lastKey = '';
function render({ keep = false } = {}) {
  const b = S.bar && byId.get(S.bar), key = [S.tab, S.bar, !!S.form, !!S.review].join(), body = $('#body'), top = body.scrollTop;
  body.innerHTML = `<div class="${key !== lastKey ? 'enter' : ''}">${S.review ? review() : b ? (S.form ? form(b) : detail(b)) : views[S.tab]()}</div>`;
  body.scrollTop = key === lastKey && keep ? top : 0; lastKey = key;
  document.querySelectorAll('#tabs button').forEach(x => x.dataset.tab === S.tab ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current'));
  $('#locate').classList.toggle('on', !!S.me);
}
function chips() {
  const areas = [...new Set(bars.map(b => b.area))].sort((a, b) => a.localeCompare(b, 'sv'));
  const sel = (id, all, opts, cur) => `<select id="${id}" class="chip${cur ? ' on' : ''}" aria-label="${all}"><option value="">${all}</option>${opts.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  $('#chips').innerHTML = sel('area', 'Alla områden', areas.map(a => [a, a]), S.area) + sel('type', 'Alla typer', Object.entries(TYPES), S.type) + `<button class="chip" id="priced" aria-pressed="${S.priced}">Har ölpris</button><button class="chip" id="fresh" aria-pressed="${S.fresh}">Aktuella priser</button>`;
}
function paint() {
  if (!M) return;
  const near = S.tab === 'near' && S.me;
  M.bars(near ? within() : filtered()); M.select(S.bar ? byId.get(S.bar) : null); return M.me(S.me, near ? S.radius : 0);
}
function update(o) { render(o); paint(); }
function snap(s) { S.snap = s; $('#panel').dataset.snap = s; }
let tt; function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 3800); }

function openBar(id, { fly = true } = {}) {
  const b = byId.get(id); if (!b) return;
  S.bar = id; S.form = S.review = null; S.day = 0; S.hour = null; snap('half'); update(); history.replaceState(null, '', '#' + id);
  if (fly) M?.fly(b);
}
function closeBar() { S.bar = S.form = S.review = null; history.replaceState(null, '', location.pathname + location.search); update(); }
function setTab(t) {
  S.tab = t; S.bar = S.form = S.review = null; S.shown = PAGE; history.replaceState(null, '', location.pathname + location.search);
  snap(t === 'about' || t === 'prices' ? 'full' : 'half'); const ring = (update(), paint());
  if (t === 'near' && !S.me) locate(); else if (t === 'near') M?.fit(ring);
}

// ---------- position ----------
function setMe(p) { S.me = p; rebuild(); if (S.tab === 'explore' && S.sort === 'fame') S.sort = 'near'; render({ keep: true }); const ring = paint(); if (S.tab === 'near') M?.fit(ring); else M?.fly(p, 14.5); }
let watch = null;
function locate() {
  const fail = e => { geoBusy = false; render({ keep: true }); toast(e?.code === 1 || !e ? 'Platsåtkomst är avstängd här. Välj plats på kartan i stället.' : 'Hittade ingen position. Försök igen eller välj plats på kartan.'); if (S.tab !== 'near') setTimeout(pick, 300); };
  if (!navigator.geolocation) return fail();
  if (geoBusy) return;
  geoBusy = true; render({ keep: true });
  navigator.geolocation.getCurrentPosition(g => {
    geoBusy = false; const p = { lat: g.coords.latitude, lng: g.coords.longitude };
    if (distance(p, { lat: 59.327, lng: 18.06 }) > 25000) { render({ keep: true }); toast('Du verkar vara utanför Stockholm. Välj plats på kartan i stället.'); return; }
    setMe(p);
    if (watch == null) watch = navigator.geolocation.watchPosition(n => { // följ med när man går
      const q = { lat: n.coords.latitude, lng: n.coords.longitude };
      if (S.me && !S.me.manual && !S.form && distance(q, S.me) > 25) { S.me = q; rebuild(); update({ keep: true }); }
    }, () => {}, { enableHighAccuracy: true, maximumAge: 10000 });
  }, fail, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
}
let picking = false;
function pick() { picking = true; $('#app').classList.add('picking'); $('#pick').hidden = false; }
function unpick() { picking = false; $('#app').classList.remove('picking'); $('#pick').hidden = true; }

// ---------- rapportering ----------
async function save(r, ok) {
  try { await store.save({ barId: S.bar, hh: false, ...r }, byId.get(S.bar)); toast(store.name === 'review' ? 'Tack! Förslaget väntar på godkännande.' : ok); if (store.name === 'review') render({ keep: true }); return true; } catch (e) { toast(e.message || 'Kunde inte spara. Försök igen.'); return false; }
}

// ---------- händelser ----------
const act = {
  ageform() { S.form = { age: 20 }; snap('full'); render(); },
  async sendage(el) { el.disabled = true; if (await save({ kind: 'age', price: S.form.age, cl: null })) { S.form = null; snap('half'); render(); } else el.disabled = false; },
  deny() { closeBar(); toast('Inget ändrades på kartan.'); },
  more() { S.shown += PAGE; render({ keep: true }); },
  clear() { Object.assign(S, { q: '', area: '', type: '', priced: false, fresh: false }); $('#q').value = ''; chips(); update(); },
  gps: locate, pick, back: closeBar,
  report() { const b = byId.get(S.bar); S.form = { price: '', cl: b.beer?.cl || 40, hh: false }; snap('full'); render(); $('#fp').focus({ preventScroll: true }); },
  unform() { S.form = null; snap('half'); render(); },
  confirm(el) { const p = byId.get(S.bar).beer; el.disabled = true; save({ kind: 'price', price: p.price, cl: p.cl }, 'Tack! Priset är bekräftat.').then(() => { el.disabled = false; }); },
  dispute(el) { const p = byId.get(S.bar).beer; el.disabled = true; save({ kind: 'dispute', price: p.price, cl: p.cl }, 'Tack! Rapportera gärna rätt pris också.').then(() => { el.disabled = false; }); },
};
$('#body').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.day) { S.day = +t.dataset.day; S.hour = null; const x = $('.days').scrollLeft; render({ keep: true }); $('.days').scrollLeft = x; }
  else if (t.dataset.hour) { S.hour = +t.dataset.hour; const x = $('.days').scrollLeft; render({ keep: true }); $('.days').scrollLeft = x; }
  else if (t.dataset.set === 'age') { S.form.age = +t.dataset.v; render({ keep: true }); }
  else if (t.dataset.bar) openBar(t.dataset.bar); else if (t.dataset.act) act[t.dataset.act](t);
  else if (t.dataset.set === 'cl') { S.form.cl = +t.dataset.v; t.parentNode.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === t)); }
  else if (t.dataset.set === 'radius') { S.radius = +t.dataset.v; S.shown = PAGE; render({ keep: true }); M?.fit(paint()); }
  else if (t.dataset.set === 'rank') { S.rank = t.dataset.v; S.shown = PAGE; render({ keep: true }); }
});
$('#body').addEventListener('change', e => { if (e.target.id === 'sort') { S.sort = e.target.value; S.shown = PAGE; if (S.sort === 'near' && !S.me) locate(); render(); } });
$('#body').addEventListener('input', e => { if (e.target.id === 'fp') { S.form.price = e.target.value; $('#ferr').hidden = true; } if (e.target.id === 'fh') S.form.hh = e.target.checked; });
$('#body').addEventListener('submit', async e => {
  e.preventDefault(); const f = S.form, p = Number(f.price), err = $('#ferr');
  if (!validPrice(p)) { err.textContent = 'Skriv priset i hela kronor, mellan 15 och 300.'; err.hidden = false; return $('#fp').focus(); }
  const btn = $('#fsave'); btn.disabled = true;
  if (await save({ kind: 'price', price: p, cl: f.cl, hh: f.hh }, 'Tack! Priset är sparat.')) { S.form = null; snap('half'); render(); } else btn.disabled = false;
});
$('#chips').addEventListener('change', e => { S[e.target.id] = e.target.value; refilter(); });
$('#chips').addEventListener('click', e => { const t = e.target.closest('button'); if (t) { S[t.id] = !S[t.id]; refilter(); } });
function refilter() { S.shown = PAGE; S.bar = S.form = null; if (S.tab === 'about') S.tab = 'explore'; const x = $('#chips').scrollLeft; chips(); $('#chips').scrollLeft = x; update(); if (S.tab !== 'near' && (S.area || S.type)) M?.fit(filtered()); }
$('#q').addEventListener('input', e => { S.q = e.target.value; S.bar = S.form = null; S.shown = PAGE; if (S.tab !== 'explore') S.tab = 'explore'; if (S.snap === 'peek') snap('half'); update(); });
$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.target.blur(); const a = sortBars(filtered(), S.sort); if (a.length === 1) openBar(a[0].id); else M?.fit(a); } });
$('#tabs').addEventListener('click', e => { const t = e.target.closest('button'); if (t) setTab(t.dataset.tab); });
$('#locate').addEventListener('click', locate); $('#pickx').addEventListener('click', unpick);
addEventListener('hashchange', () => { const id = location.hash.slice(1); if (id && id !== S.bar) openBar(id); });

// Dragbar panel
{ const g = $('#grip'), P = $('#panel'), order = ['peek', 'half', 'full']; let y0 = null, base = 0, y = 0, t0 = 0;
  const pos = () => new DOMMatrix(getComputedStyle(P).transform).m42;
  g.addEventListener('pointerdown', e => { g.setPointerCapture(e.pointerId); y0 = e.clientY; base = y = pos(); t0 = e.timeStamp; P.classList.add('drag'); P.style.transform = `translateY(${base}px)`; });
  g.addEventListener('pointermove', e => { if (y0 == null) return; y = Math.max(0, Math.min(P.offsetHeight - 80, base + e.clientY - y0)); P.style.transform = `translateY(${y}px)`; });
  const end = e => { if (y0 == null) return; const d = e.clientY - y0, v = d / (e.timeStamp - t0 || 1), i = order.indexOf(S.snap); y0 = null; P.classList.remove('drag'); P.style.transform = '';
    if (Math.abs(d) < 6) return snap(S.snap === 'full' ? 'half' : order[i + 1]);
    if (Math.abs(v) > .5) return snap(order[Math.max(0, Math.min(2, i + (v < 0 ? 1 : -1)))]);
    const h = P.offsetHeight, s = { peek: h - 172, half: h * .42, full: 0 }; snap(order.reduce((a, b) => Math.abs(s[b] - y) < Math.abs(s[a] - y) ? b : a)); };
  g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  g.addEventListener('keydown', e => { const i = order.indexOf(S.snap); if (e.key === 'ArrowUp') snap(order[Math.min(2, i + 1)]); if (e.key === 'ArrowDown') snap(order[Math.max(0, i - 1)]); }); }

// ---------- start ----------
async function start(saved) {
  if (saved?.S) { const { me, ...rest } = saved.S; Object.assign(S, rest, { me }); $('#q').value = S.q; }
  window.claude?.hot?.snapshot(() => ({ S }));
  snap(S.snap);
  try { raw = await store.load(); } catch (e) { $('#body').innerHTML = `<h1>Kunde inte hämta barerna</h1><p class="muted">${esc(e.message)}</p>`; return; }
  rebuild(); chips();
  const route = () => { const h = location.hash.slice(1); if (readReview(h)) snap('full'); else if (byId.has(h)) S.bar = h; else return false; return true; };
  route(); addEventListener('hashchange', () => { if (route()) update(); });
  render();
  store.onChange(r => { raw.reports = r; rebuild(); paint(); if (!S.form) render({ keep: true }); });
  if (store.name !== 'artifact') { if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}); }
  try {
    M = await createMap($('#map'), { onBar: id => id ? openBar(id, { fly: false }) : (S.bar ? closeBar() : innerWidth < 900 && snap('peek')), onTap: p => { if (!picking) return false; unpick(); setMe({ lat: p.lat, lng: p.lng, manual: true }); return true; } });
    paint(); if (S.bar) M.fly(byId.get(S.bar)); window.__map = M;
  } catch (e) { console.error(e); $('#map').innerHTML = '<p style="padding:150px 20px" class="muted">Kartan kunde inte starta i den här webbläsaren. Listorna fungerar ändå.</p>'; }
}
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
