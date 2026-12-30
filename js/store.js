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
// Statiskt webbhotell utan server (GitHub Pages): egna priser sparas bara i den här webbläsaren.
function deviceStore() {
  let cb = () => {};
  const K = 'olkartan-rapporter', read = () => { try { return JSON.parse(localStorage.getItem(K)) || []; } catch { return []; } };
  return {
    name: 'device', load: async () => ({ ...await files(), reports: read() }), onChange: f => { cb = f; },
    save: async r => {
      const hh = !!r.hh, next = [...read().filter(x => x.barId !== r.barId || x.hh !== hh), { barId: r.barId, hh, user: 'jag', mine: true, kind: r.kind, price: r.price, cl: r.cl ?? null, at: new Date().toISOString() }];
      try { localStorage.setItem(K, JSON.stringify(next)); } catch { throw Error('Webbläsaren tillåter inte att priset sparas.'); }
      cb(next);
    },
  };
}
export const store = window.claude ? artifactStore() : document.querySelector('meta[name=storage][content=device]') ? deviceStore() : serverStore();
