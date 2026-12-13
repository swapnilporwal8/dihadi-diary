'use strict';
// Dihadi Diary server. Node built-ins only: no npm dependencies, no API keys.
//
//   / runs the scoped account UI. DEMO_SHARED=1 is for local synthetic fixtures only.
//   /api/diary handles session-scoped commands in the default mode.
//   /api/book is the legacy demo-only synchronization endpoint.
//   /health           liveness check
//   /v1/ and legacy routes are available only with DEMO_SHARED=1.
const fs = require('fs');
const path = require('path');
const http = require('http');
const D = require('./src/dialog');
const demo = process.env.DEMO_SHARED === '1';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const BOOK_MAX = Number(process.env.BOOK_MAX_BYTES || 4_000_000);
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
const APP_DIR = path.join(__dirname, 'app');
const PUBLIC = path.join(__dirname, 'public');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const BOOK_FILE = path.join(DATA_DIR, 'book.json');
const AUDIO_DIR = path.join(DATA_DIR, 'audio');
fs.mkdirSync(demo ? AUDIO_DIR : DATA_DIR, {recursive:true,mode:0o700});
const scoped = demo ? null : require('./src/scoped').createScoped(DATA_DIR,writeAtomic,BOOK_MAX);

// ---------- writes that survive a crash halfway ----------
function writeAtomic(file, text) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, {mode:0o600});
  fs.renameSync(tmp, file);
}

// ---------- the shared book (v6 app) ----------
// Protocol, as the app's openBook() expects it:
//   GET  /api/book?since=N  -> { rev, tag } if N is current, else { rev, tag, data }
//   POST /api/book  { rev, tag, data }, header X-Diary: 4
//        rev matches the server's -> saved, 200 { rev: rev + 1, tag }
//        rev is stale            -> 409 { rev, tag, data } so the phone can merge or ask
//   An empty server has rev 0; the first phone to POST with rev 0 seeds it.
let book = { rev: 0, tag: null, data: null, updatedAt: null };
if (demo && fs.existsSync(BOOK_FILE)) {
  const saved = JSON.parse(fs.readFileSync(BOOK_FILE, 'utf8'));
  if (Number.isInteger(saved.rev) && saved.rev > 0 && validBook(saved.data)) book = saved;
  else throw Error('Invalid book. Restore from backup.');
}

function validBook(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  if (!d.users || typeof d.users !== 'object' || Array.isArray(d.users)) return false;
  if (!d.diaries || typeof d.diaries !== 'object' || Array.isArray(d.diaries)) return false;
  if (!Array.isArray(d.links) || !Array.isArray(d.reminders)) return false;
  for (const [id, u] of Object.entries(d.users)) {
    if (!u || typeof u !== 'object' || u.id !== id || !['worker', 'contractor'].includes(u.role)) return false;
    if (typeof u.phone !== 'string' || !/^\d{10}$/.test(u.phone)) return false;
    if (!u.pin || typeof u.pin.hash !== 'string' || typeof u.pin.salt !== 'string') return false;
  }
  for (const w of Object.values(d.diaries)) {
    if (!w || typeof w !== 'object' || !Array.isArray(w.entries) || (w.log !== undefined && !Array.isArray(w.log))) return false;
  }
  for (const l of d.links) if (!l || typeof l.id !== 'string' || typeof l.workerId !== 'string' || typeof l.contractorId !== 'string') return false;
  return true;
}
function bookReply() { return { rev: book.rev, tag: book.tag, data: book.data }; }

// ---------- a light per-address limit so one client cannot flood the server ----------
const hits = new Map();
function limited(req) {
  const ip = (TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
  const now = Date.now();
  let h = hits.get(ip);
  if (!h || now - h.start > 10_000) { h = { start: now, n: 0 }; hits.set(ip, h); }
  h.n += 1;
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.start > 10_000) hits.delete(k);
  return h.n > 300;
}

// ---------- the Round 2 single-worker app (/v1), unchanged ----------
function seed() {
  const entries = [];
  const days = [];
  for (let off = -1; days.length < 11; off--) {
    const iso = D.todayISO(off);
    if (new Date(iso + 'T00:00:00Z').getUTCDay() !== 0) days.push(iso);
  }
  days.reverse();
  for (const date of days.slice(0, 3)) {
    entries.push({ id: `seed-r-${date}`, date, contractor: 'राजू', site: 'गोल्फ़ रोड', work: 'प्लास्टर', agreed: 650, paid: 650, advance: null, status: 'verified', transcript: 'राजू ठेकेदार के यहाँ प्लास्टर किया 650 तय था 650 मिला', createdAt: date + 'T19:00:00+05:30' });
  }
  days.slice(3).forEach((date, i) => {
    entries.push({ id: `seed-p-${date}`, date, contractor: 'पप्पू', site: 'सेक्टर 62', work: 'शटरिंग', agreed: 700, paid: 300, advance: null, status: i < 2 ? 'verified' : 'worker', transcript: 'सेक्टर 62 वाली साइट पे पप्पू ठेकेदार के साथ शटरिंग किया 700 तय था 300 मिला', createdAt: date + 'T19:30:00+05:30', contractorPhone: '98XXXXXX21' });
  });
  const historicDays = [];
  for (let off = -40; historicDays.length < 62; off -= 3) historicDays.push(D.todayISO(off));
  return { worker: { name: 'रमेश', nameEn: 'Ramesh', entries, historicDays, state: { mode: 'idle' }, notifications: [] } };
}
let db;
function load() { try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { db = seed(); save(); } }
function save() { writeAtomic(DB_FILE, JSON.stringify(db, null, 1)); }
if (demo) load();
const W = () => db.worker;
function publicState() {
  const w = W();
  const contractors = D.knownContractors(w).map((c) => D.summary(w, c)).map((s) => ({ ...s, sinceHi: s.since ? D.dateHi(s.since) : null }));
  return {
    worker: { name: w.name, nameEn: w.nameEn },
    mode: (w.state || {}).mode || 'idle',
    entries: [...w.entries].sort((a, b) => (a.date < b.date ? 1 : -1)).map((e) => ({ ...e, due: D.due(e), dateHi: D.dateHi(e.date), dateEn: D.dateEn(e.date) })),
    contractors,
    workDays: D.workDaysLastYear(w),
    totalDue: contractors.reduce((s, c) => s + c.due, 0),
  };
}
function saveAudio(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const m = dataUrl.match(/^data:audio\/([a-z0-9.+-]+)(?:;[^,]*)?;base64,(.+)$/i);
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 500 || buf.length > 2_500_000) return null;
  const ext = m[1].includes('ogg') ? 'ogg' : m[1].includes('mp4') ? 'm4a' : 'webm';
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  fs.writeFileSync(path.join(AUDIO_DIR, name), buf);
  return name;
}
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function recordPage(param) {
  const w = W();
  const c = D.knownContractors(w).find((x) => x === param) || param;
  const es = w.entries.filter((e) => e.contractor === c).sort((a, b) => (a.date > b.date ? 1 : -1));
  const s = D.summary(w, c);
  const status = (e) => (e.status === 'verified' ? 'Verified by contractor / ठेकेदार द्वारा पुष्ट' : e.status === 'disputed' ? 'Disputed by contractor / ठेकेदार असहमत' : 'Worker entry / मज़दूर की एंट्री');
  const rows = es.map((e) => `<tr><td>${esc(D.dateEn(e.date))}<br><small>${esc(D.dateHi(e.date))}</small></td><td>${esc(e.site || '-')}</td><td>${esc(e.work || '-')}</td><td>₹${D.rs(e.agreed)}</td><td>₹${D.rs((e.paid || 0) + (e.advance || 0))}</td><td><b>₹${D.rs(D.due(e))}</b></td><td>${esc(status(e))}</td><td>${e.audio ? `<a href="/api/audio/${esc(e.audio)}">audio</a>` : '<small>transcript</small>'}<br><small>${esc(e.createdAt ? e.createdAt.slice(0, 16).replace('T', ' ') : '')}</small></td></tr>`).join('');
  return `<!doctype html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wage record - ${esc(c)}</title>
<style>body{font-family:system-ui,'Noto Sans Devanagari',sans-serif;margin:24px;color:#1b1b1b}h1{font-size:22px;margin:0}table{border-collapse:collapse;width:100%;margin-top:16px;font-size:14px}td,th{border:1px solid #ccc;padding:6px;text-align:left;vertical-align:top}th{background:#f3efe6}.tot{font-size:18px;margin-top:12px}.note{color:#555;font-size:13px;margin-top:16px}button{font-size:16px;padding:8px 14px;margin-right:8px}@media print{button{display:none}}</style></head><body>
<h1>Dihadi Diary · Wage record / मज़दूरी का हिसाब</h1>
<p>Worker / मज़दूर: <b>${esc(w.name)} (${esc(w.nameEn)})</b> · Contractor / ठेकेदार: <b>${esc(c)}</b>${s.phone ? ` · Phone: ${esc(s.phone)}` : ''}</p>
<p>Prepared / तैयार: ${esc(D.dateEn(D.todayISO()))} ${new Date().getFullYear()} · ${s.days} days recorded, ${s.verified} confirmed by the contractor's voice.</p>
<table><tr><th>Date</th><th>Site</th><th>Work</th><th>Agreed</th><th>Paid</th><th>Due</th><th>Status</th><th>Evidence</th></tr>${rows}</table>
<p class="tot">Total due / कुल बकाया: <b>₹${D.rs(s.due)}</b> for ${s.dueDays} days${s.since ? ` since ${esc(D.dateEn(s.since))}` : ''}.</p>
<p class="note">Each entry was spoken by the worker on the day and saved with a server timestamp. "Verified" entries were also confirmed by the contractor by voice. This is a record to support mediation (for example through India Labourline or the labour office), not a legal certificate.</p>
<button onclick="print()">Print / PDF</button><button onclick="location.href='https://wa.me/?text='+encodeURIComponent('Wage record: '+location.href)">WhatsApp</button><button onclick="history.back()">Back</button>
</body></html>`;
}

// ---------- http ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webm': 'audio/webm', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'microphone=(self), camera=(self), geolocation=(self)',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'; object-src 'none'",
};
function send(res, code, body, type, extra = {}) {
  res.writeHead(code, { 'Content-Type': type, ...SECURITY, ...extra });
  res.end(body);
}
const sendJSON = (res, code, obj) => send(res, code, JSON.stringify(obj), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' });
function sendFile(res, file, extra = {}) {
  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    send(res, 200, buf, TYPES[path.extname(file)] || 'application/octet-stream', extra);
  });
}
// The app runs in shared mode when <html> carries data-server; the manifest makes it installable.
let appCache = { mtime: 0, html: '' };
function appHTML() {
  const file = path.join(APP_DIR, 'index.html');
  const st = fs.statSync(file);
  if (st.mtimeMs !== appCache.mtime) {
    let html = fs.readFileSync(file, 'utf8');
    html = html.replace(/<html lang="hi">/, demo ? '<html lang="hi" data-server>' : '<html lang="hi" data-server data-scoped' + (Object.keys(JSON.parse(process.env.DIARY_ADMINS||'{}')).length?' data-reviewers':'') + '>')
      .replace('</title>', '</title>\n<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon-192.png">');
    appCache = { mtime: st.mtimeMs, html };
  }
  return appCache.html;
}
function readRaw(req, limit) {
  return new Promise((resolve) => {
    let size = 0; const chunks = []; let over = false;
    req.on('data', (c) => { size += c.length; if (size > limit) { over = true; chunks.length = 0; } else if (!over) chunks.push(c); });
    req.on('end', () => resolve(over ? { over: true } : { text: Buffer.concat(chunks).toString('utf8') }));
    req.on('error', () => resolve({ text: '' }));
  });
}
async function readBody(req) {
  const r = await readRaw(req, 3_500_000);
  if (r.over) return {};
  try { return JSON.parse(r.text || '{}'); } catch { return {}; }
}

const STATIC_APP = { '/manifest.webmanifest': 'manifest.webmanifest', '/icon.svg': 'icon.svg', '/icon-192.png': 'icon-192.png', '/icon-512.png': 'icon-512.png' };

async function handle(req, res) {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { return send(res, 400, 'Bad request', 'text/plain'); }
  if (limited(req)) return sendJSON(res, 429, { error: 'too many requests' });
  let mm;

  if (req.method === "GET" && p === "/health") return sendJSON(res, 200, demo?{ok:true,rev:book.rev}:{ok:true,mode:"scoped"});

  if (p === '/api/diary' && scoped) {
    if (req.method !== 'POST') return sendJSON(res,405,{error:'method'});
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return sendJSON(res,400,{error:'json'});
    const raw = await readRaw(req, 64000);
    if(raw.over) return sendJSON(res,413,{error:'size'});
    let body;
    try {body=JSON.parse(raw.text)} catch {return sendJSON(res,400,{error:'json'})}
    if(!body||typeof body!=='object')return sendJSON(res,400,{error:'invalid'});
    const token=/^Bearer (\S+)$/.exec(req.headers.authorization||'')?.[1];
    const result=await scoped(token,body);
    return sendJSON(res,result.status,result.body);
  }
  if (req.method==='GET' && p==='/dihadi-diary-v6.html')
    return sendFile(res,path.join(APP_DIR,'index.html'),{'Content-Disposition':'attachment; filename="dihadi-diary.html"'});
  if (req.method==='GET' && p==='/demo') return sendFile(res,path.join(APP_DIR,'index.html'));
  if (!demo && (p.startsWith('/api/') || /^\/(v1|record|c)(\/|$)/.test(p)))return sendJSON(res,404,{error:'disabled'});
  // shared book
  if (p === '/api/book') {
    if (req.method === 'GET') {
      const since = Number(new URL(req.url, 'http://localhost').searchParams.get('since'));
      if (!book.rev) return sendJSON(res, 200, { rev: 0, tag: null });
      return sendJSON(res, 200, since === book.rev ? { rev: book.rev, tag: book.tag } : bookReply());
    }
    if (req.method === 'POST') {
      if (req.headers['x-diary'] !== '4' || !String(req.headers['content-type'] || '').startsWith('application/json')) return sendJSON(res, 400, { error: 'bad request' });
      const raw = await readRaw(req, BOOK_MAX);
      if (raw.over) return sendJSON(res, 413, { error: 'book too large', rev: book.rev });
      let body;
      try { body = JSON.parse(raw.text); } catch { return sendJSON(res, 400, { error: 'invalid json' }); }
      if (!body || !Number.isInteger(body.rev) || body.rev < 0 || typeof body.tag !== 'string' || body.tag.length > 64 || !validBook(body.data)) return sendJSON(res, 400, { error: 'invalid book' });
      if (body.initialize===true && book.rev) return sendJSON(res,200,bookReply());
      if (body.rev !== book.rev) return sendJSON(res, 409, book.rev ? bookReply() : { rev: 0, tag: null });
      const next = { rev: book.rev + 1, tag: body.tag, data: body.data, updatedAt: new Date().toISOString() };
      writeAtomic(BOOK_FILE, JSON.stringify(next));
      book = next;
      return sendJSON(res, 200, { rev: book.rev, tag: book.tag });
    }
    return send(res, 405, 'Method not allowed', 'text/plain', { Allow: 'GET, POST' });
  }

  // the app
  if (req.method === 'GET' && (p === '/' || p === '/index.html')) return send(res, 200, appHTML(), TYPES['.html'], { 'Cache-Control': 'no-cache' });
  if (req.method === 'GET' && p === '/sw.js') return sendFile(res, path.join(APP_DIR, 'sw.js'), { 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/' });
  if (req.method === 'GET' && STATIC_APP[p]) return sendFile(res, path.join(APP_DIR, STATIC_APP[p]), { 'Cache-Control': 'public, max-age=86400' });

  // Round 2 app (/v1) and its API
  if (req.method === 'GET' && (p === '/v1' || p === '/v1/')) return sendFile(res, path.join(PUBLIC, 'index.html'));
  if (req.method === 'GET' && p === '/api/state') return sendJSON(res, 200, publicState());
  if (req.method === 'POST' && p === '/api/message') {
    const { text, audio } = await readBody(req);
    const audioFile = saveAudio(audio);
    const reply = D.handle(W(), String(text || '').slice(0, 600), { audio: audioFile });
    save();
    return sendJSON(res, 200, { reply, state: publicState() });
  }
  if (req.method === 'GET' && p === '/api/notifications') {
    const n = W().notifications.splice(0);
    if (n.length) save();
    return sendJSON(res, 200, n);
  }
  if (req.method === 'GET' && (mm = p.match(/^\/api\/entry\/([^/]+)$/))) {
    const e = W().entries.find((x) => x.id === mm[1]);
    if (!e) return sendJSON(res, 404, { error: 'not found' });
    return sendJSON(res, 200, { ...e, due: D.due(e), dateHi: D.dateHi(e.date), dateEn: D.dateEn(e.date), worker: W().name });
  }
  if (req.method === 'POST' && (mm = p.match(/^\/api\/entry\/([^/]+)\/respond$/))) {
    const body = await readBody(req);
    const out = D.contractorRespond(W(), mm[1], String(body.text || '').slice(0, 300));
    if (out.error) return sendJSON(res, 404, out);
    save();
    return sendJSON(res, 200, out);
  }
  if (req.method === 'GET' && (mm = p.match(/^\/api\/audio\/([^/]+)$/))) return sendFile(res, path.join(AUDIO_DIR, path.basename(mm[1])));
  if (req.method === 'POST' && p === '/api/reset') { db = seed(); save(); return sendJSON(res, 200, publicState()); }
  if (req.method === 'GET' && /^\/c\/[^/]+$/.test(p)) return sendFile(res, path.join(PUBLIC, 'contractor.html'));
  if (req.method === 'GET' && (mm = p.match(/^\/record\/(.+)$/))) return send(res, 200, recordPage(mm[1]), TYPES['.html']);
  if (req.method === 'GET') {
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
    return sendFile(res, file);
  }
  return send(res, 405, 'Method not allowed', 'text/plain');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((err) => { console.error(err); if (!res.headersSent) sendJSON(res, 500, { error: 'server error' }); });
});
if (require.main === module) server.listen(PORT, demo ? '127.0.0.1' : (process.env.HOST||'127.0.0.1'), () => console.log(`Dihadi Diary running on http://localhost:${PORT}`));
module.exports = { server, validBook };
