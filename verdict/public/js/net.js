// Room connection: POST for actions, one long-lived stream for live state, reconnecting on its own.
export class ApiError extends Error { constructor(m, status, gone) { super(m); this.status = status; this.gone = gone; } }

export async function call(path, body, token) {
  let r;
  try { r = await fetch(`/api/rooms${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout?.(10_000) }); }
  catch { throw new ApiError('No connection. Try again.', 0); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(j.error || 'Something went wrong.', r.status, j.gone);
  return j;
}

export function connect({ code, token }, { onState, onGone, onStatus }) {
  let stopped = false, ctl = null, last = 0, wait = 0, wake = null;
  const loop = async () => {
    while (!stopped) {
      ctl = new AbortController(); last = Date.now();
      try {
        const r = await fetch(`/api/rooms/${code}/stream`, { headers: { authorization: `Bearer ${token}` }, signal: ctl.signal, cache: 'no-store' });
        if (r.status === 401 || r.status === 404) { stopped = true; clearInterval(timer); return onGone(); }
        if (!r.ok) throw 0;
        const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
        for (;;) {
          const { done, value } = await rd.read(); if (done) break;
          last = Date.now(); wait = 0; onStatus(true);
          buf += dec.decode(value, { stream: true });
          let i; while ((i = buf.indexOf('\n\n')) >= 0) { const m = buf.slice(0, i); buf = buf.slice(i + 2); if (m.startsWith('data: ')) onState(JSON.parse(m.slice(6))); }
        }
      } catch { /* reconnect below */ }
      if (stopped) return;
      onStatus(false);
      await new Promise(r => { wake = r; setTimeout(r, wait); }); wait = Math.min(5000, wait * 2 + 400);
    }
  };
  const ping = () => call(`/${code}/act`, { type: 'ping' }, token).catch(() => {});
  const timer = setInterval(() => { if (Date.now() - last > 35_000) ctl?.abort(); else ping(); }, 10_000);
  const back = () => { if (document.visibilityState !== 'visible' || stopped) return; wait = 0; if (Date.now() - last > 16_000) ctl?.abort(); else ping(); wake?.(); };
  document.addEventListener('visibilitychange', back); window.addEventListener('online', back);
  loop();
  return () => { stopped = true; clearInterval(timer); ctl?.abort(); document.removeEventListener('visibilitychange', back); window.removeEventListener('online', back); };
}
