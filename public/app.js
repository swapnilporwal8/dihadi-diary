'use strict';
const $ = (s) => document.querySelector(s);
const msgs = $('#msgs');
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let speaking = true;
let state = null;
let busy = false;

// ---------- speech out ----------
let hiVoice = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices();
  hiVoice = vs.find((v) => v.lang === 'hi-IN' && /google/i.test(v.name)) || vs.find((v) => v.lang === 'hi-IN') || vs.find((v) => /^hi/.test(v.lang)) || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function say(text) {
  if (!speaking || !('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/₹/g, ''));
  u.lang = 'hi-IN'; if (hiVoice) u.voice = hiVoice; u.rate = 0.98;
  speechSynthesis.speak(u);
}

// ---------- chat rendering ----------
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rs = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');

function addMe(text) {
  const d = document.createElement('div');
  d.className = 'msg me';
  d.innerHTML = esc(text) + '<div class="meta">🎙 आपने कहा · you said</div>';
  msgs.appendChild(d); scroll();
}

function addBot(r, opts = {}) {
  const d = document.createElement('div');
  d.className = 'msg bot';
  let html = `<div class="hi">${esc(r.hi)}</div>${r.en ? `<div class="en">${esc(r.en)}</div>` : ''}`;
  if (r.card) {
    const c = r.card;
    html += `<div class="card">
      <span class="k">तारीख़</span><span>${esc(c.dateHi || c.date)}</span>
      <span class="k">ठेकेदार</span><span>${esc(c.contractor)}</span>
      ${c.site ? `<span class="k">साइट</span><span>${esc(c.site)}</span>` : ''}
      ${c.work ? `<span class="k">काम</span><span>${esc(c.work)}</span>` : ''}
      <span class="k">तय</span><span>${rs(c.agreed)}</span>
      <span class="k">मिला</span><span>${rs((c.paid || 0) + (c.advance || 0))}${c.advance ? ' (एडवांस)' : ''}</span>
      <span class="k">बाकी</span><span class="due">${rs(c.due)}</span></div>`;
  }
  if (r.share) {
    const url = `${location.origin}/c/${r.share.entryId}`;
    const wa = 'https://wa.me/?text=' + encodeURIComponent(`${state?.worker?.name || ''} ने आपके साथ काम की एंट्री भेजी है। सुनकर "हाँ" बोलें: ${url}`);
    html += `<div><a class="action primary" href="${wa}" target="_blank" rel="noopener">व्हाट्सऐप पर भेजें</a><a class="action" href="/c/${esc(r.share.entryId)}" target="_blank" rel="noopener">ठेकेदार का पेज (डेमो)</a></div>`;
  }
  if (r.record) html += `<div><a class="action primary" href="/record/${encodeURIComponent(r.record.contractor)}" target="_blank" rel="noopener">हिसाब देखें / प्रिंट</a></div>`;
  if (r.buttons) html += `<div class="quick">${r.buttons.map((b) => `<button data-say="${esc(b)}">${esc(b)}</button>`).join('')}</div>`;
  d.innerHTML = html + '<button class="replay" title="दोबारा सुनें / Replay">🔊</button>';
  d.querySelector('.replay').onclick = () => say(r.hi);
  d.querySelectorAll('[data-say]').forEach((b) => (b.onclick = () => send(b.dataset.say)));
  msgs.appendChild(d); scroll();
  if (!opts.silent) say(r.hi);
}
function scroll() { const p = $('#chat'); requestAnimationFrame(() => (p.scrollTop = p.scrollHeight)); }

// ---------- state / ledger ----------
function renderState(s) {
  state = s;
  $('#workerName').textContent = `${s.worker.name} · ${s.worker.nameEn}`;
  $('#statDue').textContent = rs(s.totalDue);
  $('#statDays').textContent = s.workDays;
  const byC = {};
  for (const e of s.entries) (byC[e.contractor] ||= []).push(e);
  const statusTxt = { verified: 'पक्की ✓ Verified', worker: 'मेरी एंट्री · Worker', disputed: 'असहमत · Disputed' };
  $('#ledgerBody').innerHTML = s.contractors.sort((a, b) => b.due - a.due).map((c) => `
    <div class="lcard">
      <h3><span>${esc(c.contractor)} ठेकेदार</span><span class="amt ${c.due ? '' : 'zero'}">${c.due ? rs(c.due) + ' बाकी' : 'हिसाब साफ़'}</span></h3>
      <div class="small">${c.days} दिन · ${c.verified} पक्की (ठेकेदार की आवाज़ से) ${c.sinceHi ? '· ' + esc(c.sinceHi) + ' से बाकी' : ''}</div>
      ${(byC[c.contractor] || []).map((e) => `
        <div class="entry"><span>${esc(e.dateHi)} · ${esc(e.site || '')} ${e.work ? '· ' + esc(e.work) : ''}</span><span class="pill ${e.status}">${statusTxt[e.status] || ''}</span>
          <span class="sub2">तय ${rs(e.agreed)} · मिला ${rs((e.paid || 0) + (e.advance || 0))} · बाकी ${rs(e.due)}</span>
          ${e.audio ? `<audio controls preload="none" src="/api/audio/${esc(e.audio)}"></audio>` : ''}
        </div>`).join('')}
      ${c.due ? `<a class="reclink" href="/record/${encodeURIComponent(c.contractor)}" target="_blank">पूरा हिसाब / Full record →</a>` : ''}
    </div>`).join('') || '<p>अभी कोई एंट्री नहीं।</p>';
}

async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  return r.json();
}

async function send(text, audio) {
  if (busy) return;
  busy = true; $('#mic').classList.add('busy');
  addMe(text || '…');
  try {
    const out = await api('/api/message', { text, audio });
    renderState(out.state);
    addBot(out.reply);
  } catch (e) {
    addBot({ hi: 'सर्वर से जुड़ नहीं पाया। इंटरनेट देखें।', en: 'Could not reach the server.' });
  } finally { busy = false; $('#mic').classList.remove('busy'); }
}

// ---------- speech in ----------
let rec = null, listening = false, finalText = '', mediaRec = null, chunks = [], stream = null;

async function startAudioCapture() {
  try {
    stream = stream || await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = [];
    mediaRec = new MediaRecorder(stream);
    mediaRec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mediaRec.start();
  } catch { mediaRec = null; }
}
function stopAudioCapture() {
  return new Promise((resolve) => {
    if (!mediaRec || mediaRec.state === 'inactive') return resolve(null);
    mediaRec.onstop = () => {
      const blob = new Blob(chunks, { type: mediaRec.mimeType || 'audio/webm' });
      if (blob.size < 800) return resolve(null);
      const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.readAsDataURL(blob);
    };
    mediaRec.stop();
  });
}

function startListening() {
  if (!SR) { $('#typeInput').focus(); return; }
  if (listening) { rec.stop(); return; }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  rec = new SR();
  rec.lang = $('#lang').value; rec.interimResults = true; rec.maxAlternatives = 1; rec.continuous = false;
  finalText = '';
  rec.onstart = () => { listening = true; $('#mic').classList.add('listening'); $('#interim').hidden = false; $('#interim').textContent = 'सुन रहा हूँ… · listening'; };
  rec.onresult = (e) => {
    let interim = ''; finalText = '';
    for (const r of e.results) { if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript; }
    $('#interim').textContent = finalText || interim;
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') addBot({ hi: 'यहाँ माइक नहीं चल रहा। नीचे लिखिए या कोई उदाहरण दबाइए। Chrome में अनुमति दें तो आवाज़ चलेगी।', en: 'The microphone is blocked here. Type below or tap an example. In Chrome, allow the microphone to use voice.' }, { silent: true });
    else if (e.error === 'no-speech') addBot({ hi: 'आवाज़ नहीं आई। फ़ोन मुँह के पास रखकर दोबारा बोलिए।', en: 'No speech heard. Hold the phone closer and try again.' });
    else if (e.error === 'network') addBot({ hi: 'आवाज़ पहचानने के लिए इंटरनेट चाहिए। नीचे टाइप भी कर सकते हैं।', en: 'Speech recognition needs internet. You can also type.' });
  };
  rec.onend = async () => {
    listening = false; $('#mic').classList.remove('listening');
    const audio = await stopAudioCapture();
    $('#interim').hidden = true;
    if (finalText.trim()) send(finalText.trim(), audio);
  };
  startAudioCapture().then(() => { try { rec.start(); } catch (err) { addBot({ hi: 'माइक शुरू नहीं हुआ। नीचे लिखिए।', en: 'Could not start the microphone. Please type below.' }, { silent: true }); } });
}

// ---------- notifications from contractor page ----------
setInterval(async () => {
  try {
    const n = await api('/api/notifications');
    if (n.length) { for (const x of n) addBot(x); renderState(await api('/api/state')); }
  } catch {}
}, 4000);

// ---------- wiring ----------
$('#mic').onclick = startListening;
document.querySelectorAll('[data-ex]').forEach((b) => (b.onclick = () => send(b.dataset.ex)));
$('#typeForm').onsubmit = (e) => { e.preventDefault(); const v = $('#typeInput').value.trim(); if (v) { send(v); $('#typeInput').value = ''; } };
$('#enToggle').onclick = () => { document.body.classList.toggle('show-en'); $('#enToggle').classList.toggle('on'); };
$('#menuBtn').onclick = () => { $('#menu').hidden = !$('#menu').hidden; };
$('#speakToggle').onchange = (e) => { speaking = e.target.checked; if (!speaking) speechSynthesis.cancel(); };
$('#resetBtn').onclick = async () => { renderState(await api('/api/reset', {})); msgs.innerHTML = ''; greet(); $('#menu').hidden = true; };
document.querySelectorAll('.tab').forEach((t) => (t.onclick = () => {
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === t.dataset.tab));
}));
if (!SR) $('#unsupported').hidden = false;

function greet() {
  addBot({ hi: `नमस्ते ${state?.worker?.name || ''}! मैं दिहाड़ी डायरी हूँ। रोज़ शाम बताइए: आज कहाँ काम किया, किसके साथ, कितना तय हुआ, कितना मिला। बोलने के लिए नीचे का बटन दबाइए।`,
    en: 'Hi! I am Dihadi Diary. Every evening tell me where you worked, for whom, what was agreed and what you got. Tap the button below to speak.' }, { silent: true });
}

(async () => {
  renderState(await api('/api/state'));
  if (new URLSearchParams(location.search).has('en')) { document.body.classList.add('show-en'); $('#enToggle').classList.add('on'); }
  greet();
})();
