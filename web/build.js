// Builds web/index.html: one self-contained page that runs the whole app in the browser.
// Run: node web/build.js
'use strict';
const fs = require('fs');
const path = require('path');
const R = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const must = (s, a, b) => { if (!s.includes(a)) throw new Error('build: pattern not found: ' + a); return s.split(a).join(b); };

const mod = (name, src) => `(function(){const module={exports:{}};const exports=module.exports;const require=(n)=>n==='crypto'?window.__dihadi.crypto:window.__dihadi[n.replace('./','')];\n${src}\nwindow.__dihadi['${name}']=module.exports;})();`;
const cryptoShim = `window.__dihadi={crypto:{randomBytes:(n)=>{const a=new Uint8Array(n);crypto.getRandomValues(a);return{toString:()=>Array.from(a,(b)=>b.toString(16).padStart(2,'0')).join('')};}}};`;

let app = R('public/app.js');
app = must(app, "const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});\n  return r.json();", 'return window.dihadiApi(path, body);');
app = must(app, "const url = `${location.origin}/c/${r.share.entryId}`;", "const url = `${location.href.split('#')[0]}#c/${r.share.entryId}`;");
app = must(app, '<a class="action" href="/c/${esc(r.share.entryId)}" target="_blank" rel="noopener">', '<a class="action" href="#c/${esc(r.share.entryId)}">');
app = must(app, '<a class="action primary" href="/record/${encodeURIComponent(r.record.contractor)}" target="_blank" rel="noopener">', '<a class="action primary" href="#record/${encodeURIComponent(r.record.contractor)}">');
app = must(app, '<a class="reclink" href="/record/${encodeURIComponent(c.contractor)}" target="_blank">', '<a class="reclink" href="#record/${encodeURIComponent(c.contractor)}">');
app = must(app, 'src="/api/audio/${esc(e.audio)}"', 'src="${window.dihadiAudioUrl(e.audio)}"');

const index = R('public/index.html');
const appBody = index.slice(index.indexOf('<div class="app">'), index.indexOf('<script src="/app.js">'));
const ctl = R('public/contractor.html');
// include the cbox's own closing tag, or the views after it end up nested inside the contractor view
let ctlBody = ctl.slice(ctl.indexOf('<div class="cbox">'), ctl.lastIndexOf('</div>\n  </div>\n<script>') + '</div>'.length);
let ctlScript = ctl.slice(ctl.indexOf('<script>') + 8, ctl.lastIndexOf('</script>'));
// scope the contractor page's element ids so they don't clash with the worker app
for (const idn of ['head', 'details', 'mic', 'interim', 'result']) {
  ctlBody = must(ctlBody, `id="${idn}"`, `id="c_${idn}"`);
  ctlScript = ctlScript.split(`$('#${idn}')`).join(`$('#c_${idn}')`);
}
ctlScript = must(ctlScript, "const id = location.pathname.split('/').pop();", "let id = null;");
ctlScript = must(ctlScript, "const r = await fetch('/api/entry/' + id);\n  if (!r.ok) { $('#c_details').textContent = 'एंट्री नहीं मिली · Entry not found'; return; }\n  entry = await r.json();",
  "entry = await window.dihadiApi('/api/entry/' + id);\n  if (entry.error) { entry = null; $('#c_details').textContent = 'एंट्री नहीं मिली · Entry not found'; return; }");
ctlScript = must(ctlScript, "const r = await fetch(`/api/entry/${id}/respond`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });\n  const out = await r.json();", "const out = await window.dihadiApi(`/api/entry/${id}/respond`, { text });");
ctlScript = must(ctlScript, "document.querySelectorAll('[data-t]')", "document.querySelectorAll('#contractorView [data-t]')");
ctlScript = must(ctlScript, "load().then(() => { if (entry) setTimeout(() => say(spoken(entry)), 400); });",
  "window.openContractor = (eid) => { id = eid; entry = null; $('#c_result').textContent = ''; $('#c_interim').textContent = ''; load().then(() => { if (entry) setTimeout(() => say(spoken(entry)), 400); }); };");
ctlScript = must(ctlScript, 'function say(t)', 'function csay(t)');
ctlScript = must(ctlScript, 'say(out.hi)', 'csay(out.hi)');
ctlScript = must(ctlScript, 'say(spoken(entry))', 'csay(spoken(entry))');
ctlScript = ctlScript.replace(/^const \$ = .*$/m, '').replace(/^const SR = .*$/m, '').replace(/^const rs = .*$/m, "const crs = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');").split('rs(entry').join('crs(entry');

const css = R('public/style.css') + `
.view { position: fixed; inset: 0; z-index: 50; background: #dcd6c8; overflow: auto; }
.backbar { display: flex; gap: 8px; padding: 10px 14px; background: var(--green); }
.backbar button { background: var(--saffron); color: var(--green); border: 0; border-radius: 999px; padding: 8px 14px; font-weight: 700; }
.recpage { background: #fff; max-width: 980px; margin: 0 auto; padding: 20px; color: #1b1b1b; min-height: 100%; }
.recpage h1 { font-size: 22px; margin: 0 0 8px; } .recpage table { border-collapse: collapse; width: 100%; margin-top: 12px; font-size: 14px; }
.recpage td, .recpage th { border: 1px solid #ccc; padding: 6px; text-align: left; vertical-align: top; } .recpage th { background: #f3efe6; }
.recpage .rtable { overflow-x: auto; } .recpage .tot { font-size: 18px; } .recpage .note { color: #555; font-size: 13px; }
.demo-note { font-size: 12px; text-align: center; color: #5b5f57; padding: 4px 8px; background: #efe6d2; }
@media print { .backbar, .demo-note { display: none; } .view { position: static; } }
`;

const router = `
(function(){
  const app = document.getElementById('workerView'), cv = document.getElementById('contractorView'), rv = document.getElementById('recordView');
  function route(){
    const h = decodeURIComponent(location.hash.slice(1));
    cv.hidden = rv.hidden = true;
    if (h.startsWith('c/')) { cv.hidden = false; window.openContractor(h.slice(2)); }
    else if (h.startsWith('record/')) { rv.hidden = false; document.getElementById('recBody').innerHTML = window.dihadiRecordHtml(h.slice(7)); }
  }
  window.addEventListener('hashchange', route);
  document.querySelectorAll('[data-back]').forEach((b) => b.onclick = () => { history.length > 1 && location.hash ? history.back() : (location.hash = ''); });
  route();
})();`;

const html = `<!doctype html>
<html lang="hi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Dihadi Diary · दिहाड़ी डायरी</title>
<meta name="theme-color" content="#1f3d2b">
<style>${css}</style>
</head>
<body>
<div id="workerView">
${appBody.replace('<div class="app">', '<div class="app"><div class="demo-note">Demo · data stays in this browser · डेमो</div>')}
</div>
<div id="contractorView" class="view" hidden>
  <div class="app">
    <div class="backbar"><button data-back>← मज़दूर ऐप पर वापस · Back to worker app</button></div>
    <header class="top"><div class="brand"><div class="logo">दि</div><div><div class="title">दिहाड़ी डायरी</div><div class="sub">ठेकेदार पुष्टि · Contractor confirmation</div></div></div></header>
    ${ctlBody}
  </div>
</div>
<div id="recordView" class="view" hidden>
  <div class="backbar"><button data-back>← वापस · Back</button><button onclick="print()">Print / PDF</button></div>
  <div class="recpage" id="recBody"></div>
</div>
<script>
${cryptoShim}
${mod('parser', R('src/parser.js'))}
${mod('dialog', R('src/dialog.js'))}
${R('web/local.js')}
</script>
<script>
${app}
</script>
<script>
${ctlScript}
${router}
</script>
</body>
</html>
`;
fs.writeFileSync(path.join(__dirname, 'index.html'), html);
// GitHub Pages serves the docs/ folder: keep a copy there for the live link.
fs.writeFileSync(path.join(__dirname, '..', 'docs', 'index.html'), html);
console.log('wrote web/index.html', html.length, 'bytes');
