// Stockholms ölkarta: server utan externa beroenden (Node 22.5+). Statiska filer + API + SQLite.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { validPrice, validCl } from '../public/js/pricing.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const read = f => JSON.parse(fs.readFileSync(path.join(PUB, 'data', f), 'utf8'));

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS bars(id TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS source_prices(id INTEGER PRIMARY KEY, bar_id TEXT NOT NULL REFERENCES bars(id), data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, user TEXT NOT NULL, bar_id TEXT NOT NULL REFERENCES bars(id),
      hh INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN('price','dispute')), price INTEGER NOT NULL, cl INTEGER, at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS reports_key ON reports(user,bar_id,hh,id);`);
  // Barer och källpriser synkas från datafilerna vid start; rapporter rörs aldrig.
  db.exec('BEGIN');
  const up = db.prepare('INSERT INTO bars VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data');
  for (const b of read('bars.json')) up.run(b.id, JSON.stringify(b));
  db.exec('DELETE FROM source_prices');
  const sp = db.prepare('INSERT INTO source_prices(bar_id,data) VALUES(?,?)');
  for (const p of read('prices.json')) sp.run(p.barId, JSON.stringify(p));
  db.exec('COMMIT');
  return db;
}

export function createServer(db, { limit = 30, trustProxy = process.env.TRUST_PROXY === '1' } = {}) {
  const hits = new Map(); // ip -> tidpunkter för skrivningar senaste timmen
  const allowed = ip => {
    const t = Date.now(), a = (hits.get(ip) || []).filter(x => t - x < 36e5);
    if (a.length >= limit) return false;
    a.push(t); hits.set(ip, a);
    if (hits.size > 5000) for (const [k, v] of hits) if (t - v.at(-1) > 36e5) hits.delete(k);
    return true;
  };
  const latest = db.prepare(`SELECT user,bar_id barId,hh,kind,price,cl,at FROM reports WHERE id IN (SELECT max(id) FROM reports GROUP BY user,bar_id,hh)`);
  const hasBar = db.prepare('SELECT 1 FROM bars WHERE id=?');
  const ins = db.prepare('INSERT INTO reports(user,bar_id,hh,kind,price,cl,at) VALUES(?,?,?,?,?,?,?)');
  const cache = new Map();

  return http.createServer(async (req, res) => {
    const send = (code, obj, h = {}) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store', ...h }); res.end(JSON.stringify(obj)); };
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/')) {
        const cookie = /(?:^|;\s*)uid=([0-9a-f-]{36})/.exec(req.headers.cookie || '')?.[1];
        // Rapportörernas id:n är hemliga (de är inloggningen), så klienten får bara nummer.
        const list = me => { const n = new Map(); return latest.all().map(({ user, ...r }) => { if (!n.has(user)) n.set(user, n.size + 1); return { ...r, hh: !!r.hh, user: n.get(user), mine: user === me }; }); };
        if (req.method === 'GET' && url.pathname === '/api/state')
          return send(200, { bars: db.prepare('SELECT data FROM bars').all().map(r => JSON.parse(r.data)), prices: db.prepare('SELECT data FROM source_prices').all().map(r => JSON.parse(r.data)), reports: list(cookie) });
        if (req.method === 'POST' && url.pathname === '/api/reports') {
          if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(415, { error: 'Fel format.' });
          let raw = ''; for await (const c of req) { raw += c; if (raw.length > 2000) return send(413, { error: 'För mycket data.' }); }
          let b; try { b = JSON.parse(raw); } catch { return send(400, { error: 'Ogiltig JSON.' }); }
          if (!b || typeof b.barId !== 'string' || !hasBar.get(b.barId)) return send(400, { error: 'Okänd bar.' });
          if (!['price', 'dispute'].includes(b.kind)) return send(400, { error: 'Okänd rapporttyp.' });
          if (!validPrice(b.price)) return send(400, { error: 'Priset ska vara ett heltal mellan 15 och 300 kr.' });
          if (b.cl != null && !validCl(b.cl)) return send(400, { error: 'Storleken ska vara 20–100 cl.' });
          const ip = (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim()) || req.socket.remoteAddress;
          if (!allowed(ip)) return send(429, { error: 'För många rapporter just nu. Försök igen om en stund.' });
          const uid = cookie || randomUUID();
          ins.run(uid, b.barId, b.hh ? 1 : 0, b.kind, b.price, b.cl ?? null, new Date().toISOString());
          return send(201, { reports: list(uid) }, { 'set-cookie': `uid=${uid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${process.env.INSECURE_COOKIE ? '' : req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}` });
        }
        return send(404, { error: 'Finns inte.' });
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { error: 'Metoden stöds inte.' });
      const file = path.join(PUB, path.normalize(decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
      const ext = path.extname(file);
      if (!file.startsWith(PUB + path.sep) || !TYPES[ext] || !fs.existsSync(file)) return send(404, { error: 'Finns inte.' });
      const m = fs.statSync(file).mtimeMs;
      let c = cache.get(file);
      if (!c || c.m !== m) { const body = fs.readFileSync(file), zip = !/woff2|png/.test(ext); c = { m, body: zip ? zlib.gzipSync(body) : body, raw: body, zip, tag: `"${m.toString(36)}-${body.length}"` }; cache.set(file, c); }
      if (req.headers['if-none-match'] === c.tag) { res.writeHead(304, { etag: c.tag }); return res.end(); }
      const gz = c.zip && /gzip/.test(req.headers['accept-encoding'] || '');
      res.writeHead(200, { 'content-type': TYPES[ext], etag: c.tag, vary: 'accept-encoding', 'x-content-type-options': 'nosniff', 'cache-control': /vendor|map\//.test(file) ? 'public, max-age=86400' : 'no-cache', ...(gz ? { 'content-encoding': 'gzip' } : {}) });
      res.end(req.method === 'HEAD' ? undefined : gz ? c.body : c.raw);
    } catch (e) { if (!(e instanceof URIError)) console.error(e); if (!res.headersSent) send(e instanceof URIError ? 400 : 500, { error: 'Något gick fel.' }); }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000;
  createServer(openDb(process.env.DB_FILE || path.join(ROOT, 'data', 'olkartan.db'))).listen(port, () => console.log(`Ölkartan: http://localhost:${port}`));
}
