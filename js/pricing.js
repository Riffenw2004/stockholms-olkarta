// Ren prislogik utan beroenden: används av webben och testerna.
// En användare har EN aktuell åsikt per bar och pristyp: antingen ett pris eller "stämmer inte".
export const VERIFY_USERS = 3;      // så många olika personer krävs för "Verifierat"
export const VERIFY_DAYS = 90;      // inom så många dagar
export const OLD_DAYS = 180;        // därefter visas priset som gammalt
const HALF_LIFE = 45, DAY = 864e5;

export const days = (iso, now = Date.now()) => Math.max(0, (now - Date.parse(iso)) / DAY);
export const validPrice = p => Number.isInteger(p) && p >= 15 && p <= 300;
export const validCl = c => Number.isInteger(c) && c >= 20 && c <= 100;

/** Väger ihop källor och rapporter till ett aktuellt pris, eller null ("Pris saknas"). */
export function resolvePrice(external, reports, now = Date.now()) {
  // Ägarens senaste beslut går före allt annat.
  const ok = reports.find(r => r.approved);
  if (ok?.kind === 'price') return { price: ok.price, cl: ok.cl ?? null, status: 'approved', at: ok.at, count: 1, recent: 1, disputes: 0, source: null, old: days(ok.at, now) > OLD_DAYS };
  if (ok) { external = external.filter(e => e.price !== ok.price); reports = reports.filter(r => !r.approved); }
  const groups = new Map();
  const key = (p, c) => p + '/' + (c ?? '?');
  const group = (price, cl) => {
    const k = key(price, cl);
    if (!groups.has(k)) groups.set(k, { price, cl, users: [], disputes: [], external: null, score: 0 });
    return groups.get(k);
  };
  for (const e of external) {
    const g = group(e.price, e.cl), at = e.sourceDate || e.readAt;
    if (!g.external || at > g.external.at) g.external = { ...e, at };
  }
  for (const r of reports) if (r.kind === 'price') group(r.price, r.cl ?? null).users.push(r);
  for (const r of reports) if (r.kind === 'dispute') groups.get(key(r.price, r.cl ?? null))?.disputes.push(r);

  const w = at => 0.5 ** (days(at, now) / HALF_LIFE);
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  let best = null;
  for (const g of groups.values()) {
    const ext = g.external ? 0.4 * Math.max(0.05, w(g.external.at)) : 0;
    // En ensam invändning flaggar priset; två samstämmiga räcker för att sänka ett obekräftat pris.
    g.score = sum(g.users, r => Math.max(0.03, w(r.at))) + ext - 0.6 * Math.max(0, sum(g.disputes, r => w(r.at)) - (g.users.length ? 0 : 1));
    if (g.score > 0 && (!best || g.score > best.score)) best = g;
  }
  if (!best) return null;
  const recent = best.users.filter(r => days(r.at, now) <= VERIFY_DAYS);
  const status = recent.length >= VERIFY_USERS && recent.length > best.disputes.length ? 'verified' : best.users.length ? 'user' : 'external';
  const at = best.users.length ? best.users.map(r => r.at).sort().at(-1) : best.external.sourceDate;
  return {
    price: best.price, cl: best.cl, status, at, count: best.users.length, recent: recent.length,
    disputes: best.disputes.length, source: best.external,
    old: at ? days(at, now) > OLD_DAYS : false,
  };
}

export function average(bars) {
  const p = bars.filter(b => b.beer).map(b => b.beer.price);
  return p.length ? { avg: p.reduce((a, b) => a + b, 0) / p.length, n: p.length } : { avg: null, n: 0 };
}

export function distance(a, b) { // meter, fågelvägen
  const r = Math.PI / 180, dφ = (b.lat - a.lat) * r, dλ = (b.lng - a.lng) * r;
  const h = Math.sin(dφ / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dλ / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
export const walkMinutes = m => Math.max(1, Math.round(m * 1.3 / 80)); // 30 % omväg, 80 m/min

const byName = (a, b) => a.name.localeCompare(b.name, 'sv');
const nul = (f, dir) => (a, b) => { const x = f(a), y = f(b); return x == null ? (y == null ? 0 : 1) : y == null ? -1 : (x - y) * dir; };
export const SORTS = {
  cheap: nul(b => b.beer?.price, 1), dear: nul(b => b.beer?.price, -1),
  fame: (a, b) => b.fame - a.fame || !!b.beer - !!a.beer, near: nul(b => b.dist, 1),
};
export const sortBars = (list, key) => [...list].sort((a, b) => SORTS[key](a, b) || SORTS.near(a, b) || b.fame - a.fame || byName(a, b));
