// Tar emot prisförslag från ölkartan och skickar en notis till dig.
// Klistra in på script.google.com, välj Distribuera > Ny distribution > Webbapp (Kör som: Jag, Åtkomst: Alla).
const KANAL = 'olkartan-sthlm-zb33C7Ia69';
const KARTA = 'https://riffenw2004.github.io/stockholms-olkarta/';
const MAX_PER_TIMME = 40;

function doPost(e) {
  try { return svar(taEmot(JSON.parse(e.postData.contents))); } catch (x) { console.error(x); return svar({ ok: false, error: 'fel' }); }
}
function doGet() { return svar({ ok: true, info: 'Ölkartans mottagare är igång.' }); }
function svar(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function tal(v, min, max) { return Number.isInteger(v) && v >= min && v <= max; }

function taEmot(f) {
  if (!/^[a-z0-9-]{1,80}$/.test(f.barId) || !tal(f.price, 15, 300) || !(f.cl === null || tal(f.cl, 20, 100)) || !['price', 'dispute'].includes(f.kind)) return { ok: false, error: 'ogiltigt' };
  const lock = LockService.getScriptLock(); lock.waitLock(5000);
  const cache = CacheService.getScriptCache(), key = 'antal' + Math.floor(Date.now() / 36e5), n = Number(cache.get(key) || 0);
  if (n >= MAX_PER_TIMME) { lock.releaseLock(); return { ok: false, error: 'fullt' }; }
  cache.put(key, String(n + 1), 3700); lock.releaseLock();

  const namn = f.barId.replace(/-/g, ' '), pris = f.price + ' kr' + (f.cl ? ' för ' + f.cl + ' cl' : '') + (f.hh ? ' (happy hour)' : '');
  const titel = (f.kind === 'dispute' ? 'Fel pris? ' : 'Prisförslag: ') + namn;
  const text = f.kind === 'dispute' ? 'Någon säger att ' + pris + ' inte stämmer.' : pris;
  const lank = KARTA + '#granska.' + [f.barId, f.price, f.cl || 0, f.hh ? 1 : 0, f.kind].join('.');
  let kod = 0;
  try {
    kod = UrlFetchApp.fetch('https://ntfy.sh/', { method: 'post', muteHttpExceptions: true, payload: JSON.stringify({ topic: KANAL, title: titel, message: text + '\nTryck för att granska.', tags: ['beer'], click: lank }) }).getResponseCode();
  } catch (x) { console.error(x); }
  // Reserv: mejl till dig själv om ntfy inte tar emot
  if (kod !== 200) MailApp.sendEmail(Session.getEffectiveUser().getEmail(), titel, text + '\n\nGranska: ' + lank);
  return { ok: true };
}

// Kör den här en gång i redigeraren: godkänner behörigheterna och skickar en testnotis.
function testa() { console.log(taEmot({ barId: 'carmen', price: 49, cl: 40, hh: false, kind: 'price' })); }
