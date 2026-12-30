// Uppskattar hur mycket folk det brukar vara. INTE mätdata: en modell av vanliga krogmönster.
// Justera siffrorna här om verkligheten säger annat. Ren logik utan beroenden, så den går att testa.
const DAY = 864e5, D = (y, m, d) => Date.UTC(y, m - 1, d), key = t => new Date(t).toISOString().slice(0, 10);
export const LEVELS = [[80, 'Fullt'], [55, 'Mycket folk'], [30, 'Lagom'], [0, 'Lugnt']];
export const label = v => LEVELS.find(l => v >= l[0])[1];

// Toppar: [klockslag, bredd i timmar, styrka]. Timmar efter midnatt räknas 24, 25 … och hör till kvällen innan.
const CURVES = {
  pub: { week: [[18, 1.8, .75], [21, 2, 1]], end: [[17.5, 2, .7], [22, 2.4, 1]], days: [.42, .48, .6, .7, .95, .92, .4], open: [15, 25] },
  sport: { week: [[18.5, 2, .9], [21, 1.8, 1]], end: [[16, 2.5, .75], [21, 2.6, 1]], days: [.45, .5, .55, .62, .88, .92, .6], open: [15, 25] },
  cocktail: { week: [[21, 2.2, 1]], end: [[22, 2.4, 1]], days: [.35, .42, .58, .72, .97, 1, .32], open: [17, 25] },
  vin: { week: [[19.5, 2.3, 1]], end: [[20.5, 2.6, 1]], days: [.4, .48, .6, .72, .92, .9, .35], open: [16, 25] },
  takbar: { week: [[18.5, 2.2, 1]], end: [[20.5, 2.8, 1]], days: [.4, .45, .6, .72, .97, .95, .45], open: [16, 25] },
  klubb: { week: [[24, 1.6, 1]], end: [[24.7, 1.5, 1]], days: [.12, .15, .5, .45, .93, 1, .15], open: [22, 27] },
  restaurang: { week: [[12.3, .9, .7], [19, 1.6, 1]], end: [[13, 1.4, .5], [19.6, 1.8, 1]], days: [.5, .55, .65, .75, .95, .97, .5], open: [11, 23] },
};
CURVES.ol = CURVES.pub; CURVES.krog = { ...CURVES.vin, open: [16, 25] };

function easter(y) { // Gauss/Meeus
  const a = y % 19, b = y / 100 | 0, c = y % 100, d = b >> 2, e = b % 4, g = (8 * b + 13) / 25 | 0, h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = (a + 11 * h + 22 * l) / 451 | 0, n = h + l - 7 * m + 114;
  return D(y, n / 31 | 0, n % 31 + 1);
}
const nextDow = (t, dow) => t + (dow - new Date(t).getUTCDay() + 7) % 7 * DAY;
const cache = new Map();
/** Speciella kvällar: { datum: [faktor, förklaring, räknas som helgkväll] } */
function special(y) {
  if (cache.has(y)) return cache.get(y);
  const e = easter(y), mid = nextDow(D(y, 6, 19), 5), o = {};
  const put = (t, ...v) => { o[key(t)] = v; };
  put(D(y, 1, 1), .5, 'Nyårsdagen brukar vara lugn'); put(D(y, 1, 5), 1.1, 'Kvällen före trettondagen, ledigt i morgon', true);
  put(e - 3 * DAY, 1.15, 'Skärtorsdag, ledigt i morgon', true); put(e - 2 * DAY, .6, 'Långfredag brukar vara lugn');
  put(D(y, 4, 30), 1.2, 'Valborg', true); put(e + 38 * DAY, 1.1, 'Kvällen före Kristi himmelsfärd', true);
  put(D(y, 6, 5), 1.1, 'Kvällen före nationaldagen', true); put(mid, .3, 'Midsommarafton, stan är tom'); put(mid + DAY, .5, 'Midsommardagen, många är bortresta');
  put(D(y, 12, 23), 1.1, 'Kvällen före julafton', true); put(D(y, 12, 24), .2, 'Julafton, många ställen har stängt'); put(D(y, 12, 25), 1.15, 'Juldagen är en stor utekväll', true); put(D(y, 12, 26), 1.05, 'Annandag jul', true);
  put(D(y, 12, 30), 1, 'Mellandagarna'); put(D(y, 12, 31), 1.3, 'Nyårsafton', true);
  cache.set(y, o); return o;
}
/** Lönedagen i en månad: den 25:e, eller vardagen innan om det är helg. I december före jul. */
export function payday(y, m) {
  let t = D(y, m, 25); if (m === 12) t = D(y, 12, 23);
  while ([0, 6].includes(new Date(t).getUTCDay())) t -= DAY;
  return t;
}
function pay(t) {
  const d = new Date(t), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, own = payday(y, m), prev = m === 1 ? payday(y - 1, 12) : payday(y, m - 1);
  const since = Math.round((t - (t >= own ? own : prev)) / DAY), left = Math.round((own - t) / DAY), end = [5, 6].includes(d.getUTCDay());
  if (since === 0) return [1.25, 'Lönedag, fler går ut'];
  if (since <= 4) return [end ? 1.25 : 1.12, end ? 'Lönehelg, räkna med köer' : 'Lönen har precis kommit'];
  if (left > 0 && left <= 6) return [.78, 'Sista dagarna före lön, lugnare än vanligt'];
  if (since <= 10) return [1.06, ''];
  return [1, ''];
}
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
/** OpenStreetMaps öppettider -> [öppnar, stänger] för en veckodag (0 = måndag), null = stängt, undefined = okänt. */
export function openOn(h, dow) {
  if (!h) return undefined;
  if (/24\/7/.test(h)) return [0, 24];
  const dd = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)', T = '\\d{1,2}:\\d{2}\\s*-\\s*\\d{1,2}:\\d{2}';
  const re = new RegExp(`(${dd}(?:\\s*-\\s*${dd})?(?:\\s*,\\s*${dd}(?:\\s*-\\s*${dd})?)*)\\s*:?\\s*(off|closed|${T}(?:\\s*,\\s*${T})*)`, 'g');
  const span = s => { const r = [...s.matchAll(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g)].map(m => { const a = +m[1] + m[2] / 60; let b = +m[3] + m[4] / 60; if (b <= a) b += 24; return [a, b]; }); return [Math.min(...r.map(x => x[0])), Math.max(...r.map(x => x[1]))]; };
  let out, any = false;
  for (const m of h.matchAll(re)) {
    any = true;
    for (const part of m[1].split(/\s*,\s*/)) {
      const [a, b = a] = part.split(/\s*-\s*/).map(x => DAYS.indexOf(x)); if (a < 0 || b < 0) continue;
      if (a <= b ? dow >= a && dow <= b : dow >= a || dow <= b) out = /off|closed/.test(m[2]) ? null : span(m[2]);
    }
  }
  if (any) return out === undefined ? null : out;
  return new RegExp(`^\\s*${T}\\s*$`).test(h) ? span(h) : undefined;
}
/** En kväll på ett ställe. t = UTC-midnatt för datumet. */
export function night(bar, t) {
  const c = CURVES[bar.type] || CURVES.pub, d = new Date(t), dow = (d.getUTCDay() + 6) % 7, month = d.getUTCMonth() + 1;
  const sp = special(d.getUTCFullYear())[key(t)], [pf, pt] = pay(t), end = dow === 4 || dow === 5 || !!sp?.[2];
  const known = openOn(bar.hours, dow), range = known === undefined ? c.open : known;
  // Lön spelar mindre roll en kväll som ändå är speciell
  const base = sp?.[2] ? Math.max(c.days[dow], .88) : c.days[dow];
  const factor = (sp ? sp[0] * (1 + (pf - 1) * .3) : pf) * [0, .82, .9, 1.02][bar.fame || 1] * (month === 1 && !sp ? .88 : month === 7 && bar.type !== 'takbar' ? .85 : 1);
  const curve = end ? c.end : c.week, hours = [];
  if (range) for (let h = Math.floor(range[0]); h < Math.ceil(range[1]); h++) {
    const x = h + .5, s = Math.max(...curve.map(([p, w, a]) => a * Math.exp(-((x - p) ** 2) / (2 * w * w))));
    hours.push({ h, v: Math.round(Math.max(4, Math.min(100, 100 * base * factor * s))) });
  }
  const best = hours.reduce((a, b) => !a || b.v > a.v ? b : a, null);
  return { t, dow, hours, best, peak: best?.v ?? 0, closed: known === null, guessed: known === undefined, why: [sp?.[1], !sp && pt].filter(Boolean)[0] || (end ? 'Vanlig helgkväll' : dow === 6 ? 'Söndagar är oftast lugna' : 'Vanlig vardag') };
}
/** Nu i Stockholm: vilken "kväll" vi är i och vilken timme (efter midnatt 24, 25 …). */
export function now(ms = Date.now()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric' }).formatToParts(ms).map(x => [x.type, +x.value]));
  const t = D(p.year, p.month, p.day);
  return p.hour < 5 ? { t: t - DAY, h: p.hour + 24 } : { t, h: p.hour };
}
export const nightAt = (bar, n = now()) => night(bar, n.t).hours.find(x => x.h === n.h)?.v ?? null;
export const upcoming = (bar, n = now(), days = 14) => Array.from({ length: days }, (_, i) => night(bar, n.t + i * DAY));
