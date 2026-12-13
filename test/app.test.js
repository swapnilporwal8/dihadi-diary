'use strict';
// Runs the app's own engine and its built-in System check (app/index.html) in Node, with no
// browser and no dependencies: the parser, dialogue, tamper-evident ledger, spoken codes and
// the store (accounts, agreements, linking, pay dates, PIN recovery) on scratch data.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'index.html'), 'utf8');
const start = html.indexOf('<script>') + '<script>'.length;
const cut = html.indexOf('// Keep drafts on this screen');
assert.ok(start > 8 && cut > start, 'engine section found in app/index.html');
// The engine opens an IIFE that the UI part closes; close it here instead.
const engine = html.slice(start, cut) + '\n})();';

function boot() {
  const mem = {};
  const storage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  const window = { localStorage: storage };
  const ctx = {
    window, self: window, console, crypto: globalThis.crypto, localStorage: storage, TextEncoder, TextDecoder, URLSearchParams,
    navigator: { userAgent: 'node', onLine: true }, location: { protocol: 'file:', hostname: '' },
    document: { documentElement: { hasAttribute: () => false } }, setTimeout, clearTimeout, Date, Math, JSON, Intl,
  };
  window.window = window; window.crypto = globalThis.crypto;
  vm.createContext(ctx);
  vm.runInContext(engine, ctx, { filename: 'app/index.html#engine' });
  return window;
}

test('engine loads and exposes its modules', () => {
  const w = boot();
  for (const m of ['parser', 'dialog', 'ledger', 'voice']) assert.ok(w.__dihadi[m], m);
  assert.strictEqual(typeof w.DihadiStore.createStore, 'function');
  assert.strictEqual(typeof w.dihadiSelfTest, 'function');
});

test('built-in System check: every logic check passes', () => {
  const w = boot();
  const r = w.dihadiSelfTest(false);
  const fails = r.groups.slice(0, -1).flatMap((g) => g.items.filter((i) => !i.ok).map((i) => `${g.name} | ${i.label} | ${JSON.stringify(i.got)}`));
  assert.strictEqual(fails.length, 0, fails.join('\n'));
  assert.ok(r.total >= 160, `expected at least 160 checks, got ${r.total}`);
  assert.strictEqual(r.passed, r.total);
});

test('parser: Hindi number words, corrections and hours', () => {
  const P = boot().__dihadi.parser;
  assert.strictEqual(P.parseWork('राजू के यहाँ साढ़े छह सौ तय था कुछ नहीं मिला').agreed, 650);
  assert.strictEqual(P.detectIntent('700 नहीं 650').intent, 'correct');
  const p = P.parseWork('आज मैंने 8 घंटे काम किया पप्पू के साथ 700 रोज़ 500 मिले');
  assert.strictEqual(p.agreed, 700); assert.strictEqual(p.paid, 500);
});

test('spoken codes and digits', () => {
  const V = boot().__dihadi.voice;
  assert.strictEqual(V.spokenCode('पी ए पी यू 42'), 'PAPU42');
  assert.strictEqual(V.spokenDigits('नौ आठ दो दो दो तीन तीन तीन चार चार'), '9822233344');
});

test('store: PIN recovery needs the account code and respects the lockout', () => {
  const w = boot();
  const st = w.DihadiStore.createStore(w.localStorage, { key: 'unit' });
  assert.strictEqual(st.resetPin('9876543210', 'RMSH28', '5555', 'worker').error, 'code');
  assert.strictEqual(st.resetPin('9811122233', 'PAPU42', '5555', 'worker').error, 'role');
  assert.strictEqual(st.resetPin('9876543210', 'RMSH27', '12a4', 'worker').error, 'pin');
  assert.ok(st.resetPin('9876543210', 'RMSH27', '5555', 'worker').user);
  assert.ok(st.login('9876543210', '5555', 'worker').user);
  assert.strictEqual(st.login('9876543210', '1234', 'worker').error, 'pin');
});

test('store: agreement needs a spoken yes and its terms are sealed', () => {
  const w = boot();
  const st = w.DihadiStore.createStore(w.localStorage, { key: 'unit2' });
  assert.strictEqual(st.requestLink('w2', 'RAJU17', 600, 'द्वारका', { cycle: 'weekly' }).error, 'sign');
  assert.strictEqual(st.requestLink('w2', 'RAJU17', 600, 'द्वारका', { cycle: 'weekly', sign: { said: 'नहीं', via: 'voice' } }).error, 'sign');
  const lk = st.requestLink('w2', 'RAJU17', 600, 'द्वारका', { cycle: 'weekly', sign: { said: 'हाँ मैं सहमत हूँ', via: 'voice' } });
  assert.strictEqual(lk.link.status, 'pending');
  st.answerLink('c2', lk.link.id, true, { said: 'हाँ मंज़ूर है', via: 'voice' });
  assert.ok(st.agreement(lk.link.id, 'w2').intact);
});
