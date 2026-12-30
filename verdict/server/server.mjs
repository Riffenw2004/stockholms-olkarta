// The Verdict: static files, room API, live updates over server-sent events, SQLite snapshots. No dependencies (Node 22.5+).
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import * as game from './game.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png', '.txt': 'text/plain; charset=utf-8' };
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'";
// Phones ping every 10 s. Hosting proxies can hide a dropped connection, so two missed pings count as offline.
const IDLE_MS = 12 * 36e5, SILENT_MS = 21_000, MAX_ROOMS = 5000;

/** Sliding window counter per key. */
function limiter(max, windowMs) {
  const hits = new Map();
  return { blocked: k => (hits.get(k) || []).filter(t => Date.now() - t < windowMs).length >= max,
    hit(k) { const now = Date.now(); hits.set(k, [...(hits.get(k) || []).filter(t => now - t < windowMs), now]); if (hits.size > 5000) for (const [x, v] of hits) if (now - v.at(-1) > windowMs) hits.delete(x); } };
}

export function createServer({ dbFile = ':memory:', trustProxy = process.env.TRUST_PROXY === '1', roomsPerHour = 40, missesPer10Min = 40, graceMs = 4000, sweepMs = 5000 } = {}) {
  if (dbFile !== ':memory:') fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  const db = new DatabaseSync(dbFile);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS rooms(code TEXT PRIMARY KEY, data TEXT NOT NULL, touched INTEGER NOT NULL)');
  const put = db.prepare('INSERT INTO rooms VALUES(?,?,?) ON CONFLICT(code) DO UPDATE SET data=excluded.data, touched=excluded.touched');
  const del = db.prepare('DELETE FROM rooms WHERE code=?');
  const rooms = new Map(), streams = new Map(); // streams: player id -> { seen, open: Set<res>, timer }
  for (const { data } of db.prepare('SELECT data FROM rooms').all()) { // running games survive a restart
    const r = JSON.parse(data); for (const p of r.players) { p.online = false; p.offlineSince = Date.now(); } rooms.set(r.code, r);
  }
  const link = id => { if (!streams.has(id)) streams.set(id, { seen: Date.now(), open: new Set(), timer: null }); return streams.get(id); };
  const unlink = id => { const l = streams.get(id); if (!l) return; clearTimeout(l.timer); streams.delete(id); for (const r of l.open) r.end(); };
  const drop = room => { for (const p of room.players) unlink(p.id); rooms.delete(room.code); del.run(room.code); };
  const packet = (room, p) => `data: ${JSON.stringify(game.view(room, p, Date.now()))}\n\n`;
  const publish = room => {
    if (!room.players.length) return drop(room);
    room.rev++; // lets a phone ignore a reply that arrives after a newer live update
    put.run(room.code, JSON.stringify(room), room.touched);
    for (const p of room.players) for (const res of streams.get(p.id)?.open || []) res.write(packet(room, p));
  };
  const online = (room, p, on) => { if (rooms.get(room.code) === room && room.players.includes(p) && game.setOnline(room, p, on, Date.now())) publish(room); };

  const timer = setInterval(() => {
    const now = Date.now();
    for (const room of [...rooms.values()]) {
      if (now - room.touched > IDLE_MS) { drop(room); continue; }
      for (const p of [...room.players]) {
        const l = streams.get(p.id);
        if (p.online && (!l?.open.size || now - l.seen > SILENT_MS) && !l?.timer) { for (const r of l?.open || []) r.destroy(); online(room, p, false); }
      }
      if (game.sweep(room, now)) publish(room);
    }
  }, sweepMs);
  const beat = setInterval(() => { for (const l of streams.values()) for (const r of l.open) r.write(': beat\n\n'); }, 15_000);
  timer.unref(); beat.unref();

  const creating = limiter(roomsPerHour, 36e5), missing = limiter(missesPer10Min, 6e5), files = new Map();

  const server = http.createServer(async (req, res) => {
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
    try {
      const url = new URL(req.url, 'http://x');
      if (url.pathname.startsWith('/api/')) return await api(url.pathname, req, res, send);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { error: 'Method not allowed.' });
      const name = url.pathname === '/' || /^\/[a-z]{4}$/i.test(url.pathname) ? '/index.html' : url.pathname; // /ABCD is an invite link
      const file = path.join(PUB, path.normalize(decodeURIComponent(name))), ext = path.extname(file);
      if (!file.startsWith(PUB + path.sep) || !TYPES[ext] || !fs.existsSync(file)) return send(404, { error: 'Not found.' });
      const m = fs.statSync(file).mtimeMs;
      let c = files.get(file);
      if (c?.m !== m) { const raw = fs.readFileSync(file), zip = !/woff2|png/.test(ext); c = { m, raw, zip: zip && zlib.gzipSync(raw), tag: `"${m.toString(36)}-${raw.length}"` }; files.set(file, c); }
      const head = { etag: c.tag, vary: 'accept-encoding', 'content-type': TYPES[ext], 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': CSP, 'cache-control': file.includes(`${path.sep}vendor${path.sep}`) ? 'public, max-age=604800' : 'no-cache' };
      if (req.headers['if-none-match'] === c.tag) { res.writeHead(304, head); return res.end(); }
      const gz = c.zip && /gzip/.test(req.headers['accept-encoding'] || '');
      res.writeHead(200, { ...head, ...(gz ? { 'content-encoding': 'gzip' } : {}) });
      res.end(req.method === 'HEAD' ? undefined : gz ? c.zip : c.raw);
    } catch (e) {
      const known = e instanceof game.GameError ? e.status : e instanceof URIError ? 400 : 0;
      if (!known) console.error(e);
      if (!res.headersSent) send(known || 500, { error: known ? e.message : 'Something went wrong.' });
    }
  });

  async function api(pathname, req, res, send) {
    const now = Date.now();
    const ip = (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim()) || req.socket.remoteAddress;
    const [, , top, rawCode, what, extra] = pathname.split('/'), code = String(rawCode || '').toUpperCase();
    if (top !== 'rooms' || extra !== undefined) return send(404, { error: 'Not found.' });
    const body = async () => {
      if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new game.GameError('Wrong format.', 415);
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 4000) throw new game.GameError('Too much data.', 413); }
      try { const b = JSON.parse(raw); if (b && typeof b === 'object') return b; } catch { /* handled below */ }
      throw new game.GameError('Invalid JSON.', 400);
    };

    if (!rawCode && req.method === 'POST') {
      const b = await body();
      if (creating.blocked(ip) || rooms.size >= MAX_ROOMS) return send(429, { error: 'Too many new rooms right now. Try again in a while.' });
      let fresh; do fresh = game.newCode(); while (rooms.has(fresh));
      const room = game.createRoom(fresh, b.settings, now), { token, player } = game.addPlayer(room, b.name, now);
      creating.hit(ip); rooms.set(fresh, room); hello(room, player);
      return send(201, { code: fresh, token, state: game.view(room, player, now) });
    }

    if (missing.blocked(ip)) return send(429, { error: 'Too many wrong codes. Wait a few minutes.' });
    const room = rooms.get(code);
    if (!room) { missing.hit(ip); return send(404, { error: 'No room with that code.', gone: true }); }

    if (what === 'join' && req.method === 'POST') {
      const b = await body(), { token, player } = game.addPlayer(room, b.name, now);
      hello(room, player);
      return send(201, { code, token, state: game.view(room, player, now) });
    }

    const me = game.findPlayer(room, /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1]);
    if (!me) return send(401, { error: 'You are no longer in this room.', gone: true });

    if (what === 'stream' && req.method === 'GET') {
      const l = link(me.id); clearTimeout(l.timer); l.timer = null; l.seen = now; l.open.add(res);
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' });
      req.on('close', () => { l.open.delete(res); if (!l.open.size && streams.get(me.id) === l) grace(room, me, l); });
      online(room, me, true);
      return res.write(packet(room, me));
    }
    if (what === 'act' && req.method === 'POST') {
      const a = await body(); link(me.id).seen = Date.now();
      if (!room.players.includes(me)) return send(401, { error: 'You are no longer in this room.', gone: true });
      if (a.type === 'ping') return send(200, {});
      game.act(room, me, a, Date.now());
      for (const id of a.type === 'leave' ? [me.id] : a.type === 'kick' ? [a.id] : []) unlink(id);
      publish(room);
      return send(200, room.players.includes(me) ? { state: game.view(room, me, Date.now()) } : {});
    }
    return send(404, { error: 'Not found.' });
  }
  // A dropped stream only counts as offline after a short grace period, so a reconnect does not flicker.
  const grace = (room, p, l) => { clearTimeout(l.timer); l.timer = setTimeout(() => { l.timer = null; if (!l.open.size) online(room, p, false); }, graceMs); l.timer.unref(); };
  const hello = (room, p) => { grace(room, p, link(p.id)); publish(room); };

  server.on('close', () => { rooms.clear(); for (const l of streams.values()) clearTimeout(l.timer); clearInterval(timer); clearInterval(beat); db.close(); });
  return Object.assign(server, { rooms });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  createServer({ dbFile: process.env.DB_FILE || path.join(ROOT, 'data', 'local', 'verdict.db') }).listen(port, () => {
    console.log(`The Verdict: http://localhost:${port}`);
    for (const n of Object.values(os.networkInterfaces()).flat()) if (n.family === 'IPv4' && !n.internal) console.log(`Phones on the same wifi: http://${n.address}:${port}`);
  });
}
