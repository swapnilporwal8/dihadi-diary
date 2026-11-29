'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/parser');

// [sentence, expected fields]  (Devanagari = what Chrome hi-IN recognition returns; Roman = typed Hinglish)
const WORK_CASES = [
  ['Aaj Sector 62 wali site pe Pappu thekedar ke saath shuttering kiya, 700 tay tha, 300 mila', { contractor: 'Pappu', site: 'Sector 62', agreed: 700, paid: 300 }],
  ['आज सेक्टर 62 वाली साइट पे पप्पू ठेकेदार के साथ शटरिंग किया 700 तय था 300 मिला', { contractor: 'पप्पू', site: 'सेक्टर 62', work: 'शटरिंग', agreed: 700, paid: 300 }],
  ['आज पप्पू ठेकेदार के साथ शटरिंग किया सात सौ तय था तीन सौ मिला', { contractor: 'पप्पू', agreed: 700, paid: 300 }],
  ['कल राजू ठेकेदार के यहाँ प्लास्टर किया 650 रोज़ 200 एडवांस मिला', { contractor: 'राजू', work: 'प्लास्टर', agreed: 650, advance: 200, dayOffset: -1 }],
  ['kal Raju thekedar ki site pe plaster kiya 650 roz, 200 advance mila', { contractor: 'Raju', agreed: 650, advance: 200 }],
  ['आज मनोज के यहाँ पेंटिंग की 800 तय हुआ था कुछ नहीं मिला', { contractor: 'मनोज', work: 'पेंटिंग', agreed: 800, paid: 0 }],
  ['Gupta ji ke saath loading 500 mile 600 tay', { contractor: 'Gupta', work: 'लोडिंग', agreed: 600, paid: 500 }],
  ['परसों सलीम ठेकेदार के साथ टाइल का काम 900 तय 900 मिला', { contractor: 'सलीम', work: 'टाइल', agreed: 900, paid: 900, dayOffset: -2 }],
  ['aaj Mohan contractor ke saath mistri ka kaam, 1000 rate, 500 mila', { contractor: 'Mohan', work: 'मिस्त्री', agreed: 1000, paid: 500 }],
  ['आज अशोक ठेकेदार के साथ बेलदारी की, छह सौ पचास तय था, चार सौ मिले', { contractor: 'अशोक', agreed: 650, paid: 400 }],
  ['Aaj Raghav thekedar ke saath kaam kiya, saat sau tay, paanch sau mile', { contractor: 'Raghav', agreed: 700, paid: 500 }],
  ['दो हज़ार पाँच सौ', { agreed: 2500 }],
  ['आज 600 तय था, 70 मिला', { agreed: 600, paid: 70 }],
];

for (const [s, exp] of WORK_CASES) {
  test(`work note: ${s}`, () => {
    assert.strictEqual(P.detectIntent(s).intent, 'log_work');
    const got = P.parseWork(s);
    for (const [k, v] of Object.entries(exp)) assert.strictEqual(got[k], v, `${k}: got ${got[k]}`);
  });
}

const INTENT_CASES = [
  ['हाँ', 'yes'], ['haan sahi hai', 'yes'], ['हाँ जी', 'yes'], ['ठीक है', 'yes'], ['ok', 'yes'],
  ['नहीं', 'no'], ['nahi', 'no'], ['गलत है', 'no'],
  ['पप्पू पे कितना बाकी है', 'query_balance'], ['Pappu pe kitna baaki hai', 'query_balance'], ['मेरा हिसाब बताओ', 'query_balance'], ['कितना बाकी है', 'query_balance'],
  ['लेबर कार्ड के लिए कितने दिन हुए', 'query_days'], ['labour card ke liye kitne din hue', 'query_days'],
  ['पैसा नहीं मिल रहा', 'dispute'], ['paisa nahi mil raha', 'dispute'], ['ठेकेदार पैसा नहीं दे रहा', 'dispute'], ['मुझे शिकायत करनी है', 'dispute'],
  ['पिछली एंट्री हटाओ', 'delete_last'],
];
for (const [s, intent] of INTENT_CASES) {
  test(`intent ${intent}: ${s}`, () => assert.strictEqual(P.detectIntent(s).intent, intent));
}

const CORRECTIONS = [
  ['saat sau nahi chhe sau', 700, 600], ['सात सौ नहीं छह सौ', 700, 600], ['300 नहीं 400', 300, 400], ['पांच सौ नहीं साढ़े', null, null],
];
for (const [s, from, to] of CORRECTIONS) {
  if (from === null) continue;
  test(`correction: ${s}`, () => {
    const it = P.detectIntent(s);
    assert.strictEqual(it.intent, 'correct');
    assert.strictEqual(it.from, from); assert.strictEqual(it.to, to);
  });
}

test('Devanagari and Roman names normalise the same', () => {
  assert.strictEqual(P.norm('पप्पू'), P.norm('Pappu'));
  assert.strictEqual(P.skel(P.norm('ठेकेदार')), P.skel(P.norm('Thekedaar')));
});
