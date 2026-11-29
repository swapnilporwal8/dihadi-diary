// Browser-only backend for the hosted demo: the same parser and dialogue engine
// as server.js, with data kept in this browser (localStorage) instead of a server.
'use strict';
(function () {
  const D = window.__dihadi.dialog;
  const KEY = 'dihadi-diary-demo-v1';
  const audioStore = {}; // spoken audio for this session only (too large for localStorage)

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
  function load() { try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; } if (!db || !db.worker) { db = seed(); save(); } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* storage blocked: keep in memory */ } }
  load();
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
    if (!dataUrl || typeof dataUrl !== 'string' || !/^data:audio\//.test(dataUrl)) return null;
    const name = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    audioStore[name] = dataUrl;
    return name;
  }

  // Same routes as server.js, answered in the browser.
  window.dihadiApi = async function (path, body) {
    let m;
    if (path === '/api/state') return publicState();
    if (path === '/api/message') {
      const reply = D.handle(W(), String((body && body.text) || '').slice(0, 600), { audio: saveAudio(body && body.audio) });
      save();
      return { reply, state: publicState() };
    }
    if (path === '/api/notifications') { const n = W().notifications.splice(0); if (n.length) save(); return n; }
    if ((m = path.match(/^\/api\/entry\/([^/]+)\/respond$/))) {
      const out = D.contractorRespond(W(), m[1], String((body && body.text) || '').slice(0, 300));
      if (!out.error) save();
      return out;
    }
    if ((m = path.match(/^\/api\/entry\/([^/]+)$/))) {
      const e = W().entries.find((x) => x.id === m[1]);
      if (!e) return { error: 'not found' };
      return { ...e, due: D.due(e), dateHi: D.dateHi(e.date), dateEn: D.dateEn(e.date), worker: W().name };
    }
    if (path === '/api/reset') { db = seed(); save(); return publicState(); }
    throw new Error('unknown route ' + path);
  };
  window.dihadiAudioUrl = (name) => audioStore[name] || '';

  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  window.dihadiRecordHtml = function (param) {
    const w = W();
    const c = D.knownContractors(w).find((x) => x === param) || param;
    const es = w.entries.filter((e) => e.contractor === c).sort((a, b) => (a.date > b.date ? 1 : -1));
    const s = D.summary(w, c);
    const status = (e) => (e.status === 'verified' ? 'Verified by contractor / ठेकेदार द्वारा पुष्ट' : e.status === 'disputed' ? 'Disputed by contractor / ठेकेदार असहमत' : 'Worker entry / मज़दूर की एंट्री');
    const rows = es.map((e) => `<tr><td>${esc(D.dateEn(e.date))}<br><small>${esc(D.dateHi(e.date))}</small></td><td>${esc(e.site || '-')}</td><td>${esc(e.work || '-')}</td><td>₹${D.rs(e.agreed)}</td><td>₹${D.rs((e.paid || 0) + (e.advance || 0))}</td><td><b>₹${D.rs(D.due(e))}</b></td><td>${esc(status(e))}</td><td>${e.audio && audioStore[e.audio] ? `<audio controls preload="none" src="${audioStore[e.audio]}"></audio>` : '<small>transcript</small>'}<br><small>${esc(e.createdAt ? e.createdAt.slice(0, 16).replace('T', ' ') : '')}</small></td></tr>`).join('');
    return `<h1>Dihadi Diary · Wage record / मज़दूरी का हिसाब</h1>
<p>Worker / मज़दूर: <b>${esc(w.name)} (${esc(w.nameEn)})</b> · Contractor / ठेकेदार: <b>${esc(c)}</b>${s.phone ? ` · Phone: ${esc(s.phone)}` : ''}</p>
<p>Prepared / तैयार: ${esc(D.dateEn(D.todayISO()))} ${new Date().getFullYear()} · ${s.days} days recorded, ${s.verified} confirmed by the contractor's voice.</p>
<div class="rtable"><table><tr><th>Date</th><th>Site</th><th>Work</th><th>Agreed</th><th>Paid</th><th>Due</th><th>Status</th><th>Evidence</th></tr>${rows}</table></div>
<p class="tot">Total due / कुल बकाया: <b>₹${D.rs(s.due)}</b> for ${s.dueDays} days${s.since ? ` since ${esc(D.dateEn(s.since))}` : ''}.</p>
<p class="note">Each entry was spoken by the worker on the day and saved with a timestamp. "Verified" entries were also confirmed by the contractor by voice. This is a record to support mediation (for example through India Labourline or the labour office), not a legal certificate.</p>`;
  };
})();
