'use strict';
const test = require('node:test');
const assert = require('node:assert');
const D = require('../src/dialog');

const fresh = () => ({ name: 'रमेश', entries: [], historicDays: [], state: { mode: 'idle' }, notifications: [] });

test('full flow: log, correct by voice, confirm, offer contractor link', () => {
  const w = fresh();
  let r = D.handle(w, 'आज सेक्टर 62 वाली साइट पे पप्पू ठेकेदार के साथ शटरिंग किया 700 तय था 300 मिला');
  assert.match(r.hi, /700 तय, 300 मिले, 400 बाकी। सही है\?/);
  r = D.handle(w, 'सात सौ नहीं छह सौ');
  assert.match(r.hi, /600 तय, 300 मिले, 300 बाकी/);
  r = D.handle(w, 'हाँ');
  assert.strictEqual(w.entries.length, 1);
  assert.strictEqual(w.entries[0].agreed, 600);
  assert.match(r.hi, /पुष्टि के लिए भेजूँ/);
  r = D.handle(w, 'हाँ');
  assert.ok(r.share && r.share.entryId);
});

test('asks only for the missing field', () => {
  const w = fresh();
  let r = D.handle(w, 'kal Raju ke yahan kaam kiya');
  assert.match(r.hi, /कितना तय/);
  r = D.handle(w, '650');
  assert.match(r.hi, /कितना मिला/);
  r = D.handle(w, 'कुछ नहीं');
  assert.match(r.hi, /650 तय, 0 मिले, 650 बाकी/);
});

test('suspicious small wage is double-checked (70 vs 700)', () => {
  const w = fresh();
  let r = D.handle(w, 'aaj Gupta ji ke saath loading 70 tay tha 50 mila');
  assert.match(r.hi, /70 या 700/);
  r = D.handle(w, '700');
  assert.match(r.hi, /700 तय, 50 मिले, 650 बाकी/);
});

test('balance, labour-card days and dispute record', () => {
  const w = fresh();
  for (const t of ['आज पप्पू ठेकेदार के साथ शटरिंग किया 700 तय था 300 मिला', 'हाँ', 'नहीं']) D.handle(w, t);
  w.entries.push({ ...w.entries[0], id: 'x2', date: D.todayISO(-1) });
  let r = D.handle(w, 'पप्पू पे कितना बाकी है');
  assert.match(r.hi, /2 दिन का 800 रुपये बाकी/);
  r = D.handle(w, 'labour card ke liye kitne din hue');
  assert.match(r.hi, /2 दिन दर्ज/);
  r = D.handle(w, 'पैसा नहीं मिल रहा');
  assert.match(r.hi, /हिसाब बना देता हूँ/);
  r = D.handle(w, 'हाँ');
  assert.ok(r.record);
});

test('contractor voice confirmation marks entry verified and notifies worker', () => {
  const w = fresh();
  for (const t of ['आज पप्पू ठेकेदार के साथ शटरिंग किया 700 तय था 300 मिला', 'हाँ']) D.handle(w, t);
  const r = D.contractorRespond(w, w.entries[0].id, 'हाँ सही है');
  assert.strictEqual(r.status, 'verified');
  assert.strictEqual(w.entries[0].status, 'verified');
  assert.strictEqual(w.notifications.length, 1);
});

test('empty speech asks to repeat, unknown speech gives help', () => {
  const w = fresh();
  assert.match(D.handle(w, '').hi, /आवाज़ साफ़ नहीं/);
  assert.match(D.handle(w, 'मौसम कैसा है').hi, /ऐसे बोलिए/);
});

test('a new question while one is pending is answered, not swallowed', () => {
  const w = fresh();
  assert.match(D.handle(w, 'राजू के यहाँ काम किया 70 तय हुआ').hi, /70 या 700/);
  const r = D.handle(w, 'लेबर कार्ड के लिए कितने दिन हुए');
  assert.match(r.hi, /दिन दर्ज/);
  assert.equal(w.state.mode, 'idle');
});

test('a complete new note while a question is pending starts a fresh entry', () => {
  const w = fresh();
  D.handle(w, 'राजू के यहाँ काम किया 70 तय हुआ');
  const r = D.handle(w, 'kal raju ke yahan plaster kiya 650 tay hua 650 mile');
  assert.match(r.hi, /650 तय, 650 मिले/);
  assert.equal(w.state.mode, 'confirm');
});
