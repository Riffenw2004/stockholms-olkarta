// Datalager. Samma gränssnitt oavsett var appen körs:
//   egen server -> /api (SQLite)      artefakt på claude.ai -> claude.db (delad databas)
// En ny backend behöver bara load(), save(report) och onChange(cb).
const json = async (u, o) => {
  const r = await fetch(u, o), type = r.headers.get('content-type') || '';
  if (!type.includes('json')) throw Error('Fick inget svar från databasen.');
  const d = await r.json(); if (!r.ok) throw Error(d.error || 'Något gick fel.'); return d;
};
const files = async () => { const [bars, prices] = await Promise.all([json('data/bars.json'), json('data/prices.json')]); return { bars, prices }; };

function serverStore() {
  let cb = () => {};
  const refresh = () => json('/api/state').then(s => cb(s.reports)).catch(() => {});
  document.addEventListener('visibilitychange', () => document.hidden || refresh());
  setInterval(() => document.hidden || refresh(), 60000);
  return {
    name: 'server', load: () => json('/api/state'), onChange: f => { cb = f; },
    save: async r => { cb((await json('/api/reports', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(r) })).reports); },
  };
}

// reports/<användar-id> = { items: { "<bar>" | "<bar>|hh": {kind,price,cl,at} } }. Reglerna låter var och en skriva bara sitt eget dokument.
function artifactStore() {
  let cb = () => {}, me = null, db = null, mine = null;
  const ready = (async () => {
    const user = await claude.use('user'); db = await claude.use('db');
    me = user && await user.id(); if (!db) return;
    db.collection('reports').onSnapshot(s => {
      const out = [];
      for (const d of s.docs) for (const [k, v] of Object.entries(d.data()?.items || {})) {
        const [barId, hh] = k.split('|');
        if (v && ['price', 'dispute'].includes(v.kind) && Number.isInteger(v.price) && (v.cl == null || Number.isInteger(v.cl)) && !Number.isNaN(Date.parse(v.at))) out.push({ barId, hh: !!hh, user: d.id, mine: d.id === me, kind: v.kind, price: v.price, cl: v.cl ?? null, at: v.at });
      }
      cb(out);
    }, e => console.warn('db', e));
  })().catch(e => console.warn('db', e));
  let queue = Promise.resolve();
  return {
    name: 'artifact', load: async () => ({ ...await files(), reports: [] }), onChange: f => { cb = f; },
    save: r => queue = queue.catch(() => {}).then(async () => {
      await ready;
      if (!db || !me) throw Error('Rapporter kan bara sparas när du är inloggad på Claude.');
      const ref = db.doc('reports/' + me);
      if (!mine) { const s = await ref.get(); if (!s.exists && s.metadata?.fromCache) throw Error('Ingen kontakt med databasen. Försök igen.'); mine = { items: { ...(s.data()?.items || {}) } }; }
      const next = { items: { ...mine.items, [r.barId + (r.hh ? '|hh' : '')]: { kind: r.kind, price: r.price, cl: r.cl ?? null, at: new Date().toISOString() } } };
      try { await ref.set(next); } catch (e) { console.warn('db', e); throw Error('Priset kunde inte sparas. Du kan behöva be ägaren om behörighet att bidra.'); }
      mine = next;
    }),
  };
}
// Statisk sida (GitHub Pages) utan server. Förslag mejlas till ägaren via Web3Forms, med länk till granskningen.
// Ett pris gäller för alla först när ägaren skapat ett GitHub-ärende med rätt rubrik. Ärenden från andra konton räknas inte.
const PENDING = 'olkartan-forslag', CACHE = 'olkartan-godkanda';
const ls = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
export const issueTitle = r => r.kind === 'age' ? `Åldersgräns: ${r.barId} ${r.price} år` : `Ölpris: ${r.barId} ${r.price} kr${r.cl ? ` ${r.cl} cl` : ''}${r.hh ? ' happy hour' : ''}${r.kind === 'dispute' ? ' ta bort' : ''}`;
export function parseIssues(list, owner) {
  const out = new Map(); // senaste beslutet per ställe och pristyp vinner
  for (const i of [...list].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    if (i.pull_request || i.state !== 'open' || i.user?.login?.toLowerCase() !== owner.toLowerCase()) continue;
    const m = /^Ölpris: ([a-z0-9-]+) (\d{2,3}) kr(?: (\d{2,3}) cl)?( happy hour)?( ta bort)?$/.exec(i.title.trim().normalize('NFC'));
    const g = /^Åldersgräns: ([a-z0-9-]+) (\d{2}) år$/.exec(i.title.trim().normalize('NFC'));
    if (g) out.set(g[1] + 'age', { barId: g[1], kind: 'age', age: +g[2], at: i.created_at });
    if (m) out.set(m[1] + !!m[4], { barId: m[1], price: +m[2], cl: m[3] ? +m[3] : null, hh: !!m[4], kind: m[5] ? 'dispute' : 'price', user: 'owner', approved: true, mine: false, at: i.created_at });
  }
  return [...out.values()];
}
function reviewStore({ repo, key }) {
  const owner = repo.split('/')[0]; let cb = () => {}, last = 0;
  const approved = async () => {
    const all = [];
    for (let page = 1; page <= 5; page++) {
      const r = await fetch(`https://api.github.com/repos/${repo}/issues?state=open&creator=${owner}&per_page=100&page=${page}`, { headers: { accept: 'application/vnd.github+json' } });
      if (!r.ok) throw Error('GitHub ' + r.status);
      const d = await r.json(); all.push(...d); if (d.length < 100) break;
    }
    const a = parseIssues(all, owner); ls.set(CACHE, a); last = Date.now(); return a;
  };
  const refresh = () => approved().then(a => cb(a)).catch(e => console.warn('godkända priser', e.message));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 120000) refresh(); });
  return {
    name: 'review', onChange: f => { cb = f; refresh(); },
    load: async () => ({ ...await files(), reports: ls.get(CACHE) || [] }),
    pending: (id, at) => (ls.get(PENDING) || []).findLast(x => x.barId === id && x.kind !== 'age' && x.at > (at || '') && Date.now() - Date.parse(x.at) < 14 * 864e5),
    approveUrl: r => `https://github.com/${repo}/issues/new?title=${encodeURIComponent(issueTitle(r))}&body=${encodeURIComponent('Godkänt i ölkartan. Stäng ärendet för att ångra.')}`,
    save: async (r, b) => {
      const sent = ls.get(PENDING) || [], x = { barId: r.barId, hh: !!r.hh, kind: r.kind, price: r.price, cl: r.cl ?? null, at: new Date().toISOString() };
      if (sent.filter(y => Date.now() - Date.parse(y.at) < 36e5).length >= 10) throw Error('Du har skickat många förslag. Vänta en stund.');
      if (!key) throw Error('Prisförslag är tillfälligt avstängda. Försök igen senare.');
      const isAge = x.kind === 'age', text = isAge ? `${x.price} år` : `${x.price} kr${x.cl ? ` för ${x.cl} cl` : ''}${x.hh ? ' (happy hour)' : ''}`, now = (x.hh ? b.happy : b.beer)?.price;
      const res = await fetch('https://api.web3forms.com/submit', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({
        access_key: key, from_name: 'Ölkartan', subject: isAge ? `Åldersgräns: ${b.name} ${text}` : x.kind === 'dispute' ? `Fel pris? ${b.name}: ${text}` : `Prisförslag: ${b.name} ${text}`,
        message: `${x.kind === 'dispute' ? `Någon säger att ${text} inte stämmer.` : `Förslag: ${text}`}\nPå kartan nu: ${isAge ? b.age?.text || 'ingen bekräftad åldersgräns' : now ? now + ' kr' : 'pris saknas'}\n\nGodkänn eller neka här:\n${location.origin}${location.pathname}#granska.${[x.barId, x.price, x.cl || 0, +x.hh, x.kind].join('.')}`,
      }) }).catch(() => null);
      if (!res?.ok || !(await res.json().catch(() => null))?.success) throw Error(res?.status === 429 ? 'Det kommer många förslag just nu. Försök igen om en stund.' : 'Förslaget kunde inte skickas. Försök igen om en stund.');
      ls.set(PENDING, [...sent.slice(-99), x]);
    },
  };
}
const conf = typeof document === 'undefined' ? null : document.querySelector('meta[name=storage]')?.dataset;
export const store = typeof window === 'undefined' ? null : window.claude ? artifactStore() : conf ? reviewStore(conf) : serverStore();
