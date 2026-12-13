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

test('quarter-hundred expressions retain the correct value',()=>{
  const p=boot().__dihadi.parser;
  for(const [text,n] of [['सवा छह सौ',625],['पौने सात सौ',675],['साढ़े सात सौ',750]]){
    assert.equal(p.parseWork('आज पप्पू के साथ काम किया '+text+' तय था 300 मिले').agreed,n,text);
  }
});

test('an unseen reminder shows both amounts after a new unpaid shift',()=>{
  const w=boot(),q=w.DihadiStore.createStore(w.localStorage);
  assert.ok(q.remind('w1','पप्पू').ok);
  q.say('w1','आज पप्पू के साथ शटरिंग किया 700 तय था 300 मिले');
  q.say('w1','हाँ');
  const item=q.contractorView('c1').reminders.find(x=>x.workerId==='w1');
  assert.equal(item.amount,3200);assert.equal(item.current,3600);
});

test('expired unaccepted offers can be replaced, active offers cannot',()=>{
  const w=boot(),q=w.DihadiStore.createStore(w.localStorage),D=w.__dihadi.dialog;
  const id=q.diary('w2').entries.find(x=>x.status==='disputed').id;
  const send=(actor,type,args)=>q.caseAction(actor,'w2',id,type,args,q.caseFor('w2',id).version);
  const today=D.todayISO();
  assert.ok(send('w2','claim',{text:'QA'}).ok);
  assert.ok(send('c1','proposal',{date:today,amount:200}).ok);
  const future={date:D.todayISO(2),amount:300};
  assert.equal(send('c1','proposal',future).error,'state');
  const original=D.todayISO;D.todayISO=(offset=0)=>original(offset+1);
  assert.equal(send('w2','acceptPlan',{}).error,'date');
  assert.equal(send('c1','proposal',future).stage,'offered');
  assert.equal(q.caseFor('w2',id).remaining,500);
});

test('review desk and receipt keep an immutable history, including a missed promise',()=>{
  const w=boot(),q=w.DihadiStore.createStore(w.localStorage);
  const id=q.diary('w2').entries.find(x=>x.status==='disputed').id;
  const current=()=>q.caseFor('w2',id),admin='admin:Neha';
  const act=(role,kind,body)=>q.caseAction(role,'w2',id,kind,body,current().version);
  act('w2','claim',{text:'Unpaid'});
  assert.ok(q.review(admin,'w2',id,'assign',{owner:admin},current().version).ok);
  assert.ok(q.review(admin,'w2',id,'recommend',{text:'Check amount'},current().version).ok);
  assert.equal(current().remaining,500);
  act('c1','proposal',{amount:500,date:w.__dihadi.dialog.todayISO()});
  act('w2','acceptPlan',{});
  const original=w.__dihadi.dialog.todayISO;
  w.__dihadi.dialog.todayISO=(offset=0)=>original(offset+2);
  assert.equal(current().missed.amount,500);
  q.collect('w2',id,125);assert.equal(current().missed.amount,375);
  q.collect('w2',id,375);assert.equal(current().review,'closed');assert.equal(current().missed,null);
  assert.equal(q.caseIndex().get('w2').get(id).events.length,7);
  assert.equal(q.workerView('w2').integrity.ok,true);
});
