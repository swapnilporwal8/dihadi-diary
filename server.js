'use strict';
const fs = require('fs');
const path = require('path');
const http = require('http');
const D = require('./src/dialog');

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const AUDIO_DIR = path.join(DATA_DIR, 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });

// ---------- tiny JSON store ----------
function seed() {
  const entries = [];
  // working days (Mon-Sat) counted back from yesterday
  const days = [];
  for (let off = -1; days.length < 11; off--) {
    const iso = D.todayISO(off);
    if (new Date(iso + 'T00:00:00Z').getUTCDay() !== 0) days.push(iso);
  }
  days.reverse();
  // 3 older days with Raju, fully paid
  for (const date of days.slice(0, 3)) {
    entries.push({ id: `seed-r-${date}`, date, contractor: 'राजू', site: 'गोल्फ़ रोड', work: 'प्लास्टर', agreed: 650, paid: 650, advance: null, status: 'verified', transcript: 'राजू ठेकेदार के यहाँ प्लास्टर किया 650 तय था 650 मिला', createdAt: date + 'T19:00:00+05:30' });
  }
  // 8 recent days with Pappu: 700 agreed, 300 paid
  days.slice(3).forEach((date, i) => {
    entries.push({ id: `seed-p-${date}`, date, contractor: 'पप्पू', site: 'सेक्टर 62', work: 'शटरिंग', agreed: 700, paid: 300, advance: null, status: i < 2 ? 'verified' : 'worker', transcript: 'सेक्टर 62 वाली साइट पे पप्पू ठेकेदार के साथ शटरिंग किया 700 तय था 300 मिला', createdAt: date + 'T19:30:00+05:30', contractorPhone: '98XXXXXX21' });
  });
  // 62 earlier work days in the last year (from before this phone)
  const historicDays = [];
  for (let off = -40; historicDays.length < 62; off -= 3) historicDays.push(D.todayISO(off));
  return { worker: { name: 'रमेश', nameEn: 'Ramesh', entries, historicDays, state: { mode: 'idle' }, notifications: [] } };
}

let db;
function load() {
  try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch { db = seed(); save(); }
}
function save() { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 1)); }
load();

// ---------- http server (Node built-ins only, no npm dependencies) ----------
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.webm': 'audio/webm', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.json': 'application/json' };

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

function sendJSON(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(JSON.stringify(obj)); }
function sendHTML(res, html) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); }
function sendFile(res, file) {
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(buf);
  });
}
function readBody(req) {
  return new Promise((resolve) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 3_500_000) req.destroy(); else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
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

const server = http.createServer(async (req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400); return res.end(); }
  let mm;
  try {
    if (req.method === 'GET' && p === '/health') return sendJSON(res, 200, { ok: true });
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
    if (req.method === 'GET' && (mm = p.match(/^\/record\/(.+)$/))) return sendHTML(res, recordPage(mm[1]));
    if (req.method === 'GET') {
      const file = path.normalize(path.join(PUBLIC, p === '/' ? 'index.html' : p));
      if (!file.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
      return sendFile(res, file);
    }
    res.writeHead(405); res.end();
  } catch (err) {
    console.error(err);
    sendJSON(res, 500, { error: 'server error' });
  }
});

server.listen(PORT, () => console.log(`Dihadi Diary running on http://localhost:${PORT}`));
