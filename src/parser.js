'use strict';
// Rule-based understanding for Hindi / Hinglish wage notes.
// Works on Devanagari (what Chrome's hi-IN speech recognition returns) and on Roman Hinglish.
// No API keys needed.

// ---------- transliteration (Devanagari -> rough Latin) ----------
const CONS = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v', 'श': 'sh',
  'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'k', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f', 'य़': 'y',
};
const NUKTA_BASE = { 'क': 'k', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f' };
const VOWELS = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ii', 'उ': 'u', 'ऊ': 'uu', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o' };
const MATRAS = { 'ा': 'aa', 'ि': 'i', 'ी': 'ii', 'ु': 'u', 'ू': 'uu', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o' };
const DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };

function translit(word) {
  const chars = [...word.normalize('NFC')];
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    const next = chars[i + 1];
    if (DIGITS[c]) { out += DIGITS[c]; continue; }
    if (VOWELS[c]) { out += VOWELS[c]; continue; }
    if (MATRAS[c]) { out += MATRAS[c]; continue; }
    if (c === 'ं' || c === 'ँ') { out += 'n'; continue; }
    if (c === 'ः') { out += 'h'; continue; }
    if (c === '्' || c === '़') continue;
    let cons = CONS[c];
    if (cons !== undefined) {
      if (next === '़') { cons = NUKTA_BASE[c] || cons; i++; }
      const after = chars[i + 1];
      if (after === '्' || (after && MATRAS[after])) { out += cons; continue; }
      // inherent 'a', dropped at end of word (schwa deletion, rough)
      out += cons + (after === undefined ? '' : 'a');
      continue;
    }
    out += c;
  }
  return out;
}

// Normalise for fuzzy matching: transliterate, lowercase, merge long vowels, collapse repeats.
function norm(s) {
  let t = /[ऀ-ॿ]/.test(s) ? translit(s) : s;
  t = t.toLowerCase().replace(/[^a-z0-9]/g, '');
  t = t.replace(/aa/g, 'a').replace(/ee/g, 'i').replace(/ii/g, 'i').replace(/oo/g, 'u').replace(/uu/g, 'u')
    .replace(/w/g, 'v').replace(/([a-z])\1+/g, '$1');
  return t;
}

// Consonant skeleton: robust to the vowels Devanagari transliteration adds or drops.
function skel(n) {
  const s = n.replace(/[aeiouy]/g, '').replace(/([a-z])\1+/g, '$1');
  return s.length >= 2 ? s : n;
}

function tokenize(text) {
  const clean = text.replace(/[₹,]/g, ' ').replace(/(\d)\s*(rs|rupaye|rupay|rupees|रुपये|रुपए|रुपया)/gi, '$1 ').replace(/[।.!?;:"“”()]/g, ' ');
  const orig = clean.split(/\s+/).filter(Boolean);
  return orig.map((o) => { const n = norm(o); return { orig: o, n, s: skel(n) }; });
}

const SK = new Map();
const skset = (list) => { if (!SK.has(list)) SK.set(list, new Set(list.map((w) => skel(norm(w))))); return SK.get(list); };
// match by exact normalised form, or by consonant skeleton for words of 4+ letters
const isIn = (tok, list) => !!tok && (list.includes(tok.n) || (tok.n.length >= 4 && skset(list).has(tok.s)));

// ---------- vocab (normalised forms) ----------
const V = {
  thekedar: ['thekedar', 'thekadar', 'tekedar', 'thikedar', 'thikadar', 'thekedr', 'contractor', 'kontraktar', 'thekedarji'],
  agreed: ['tay', 'tai', 'tey', 'te', 'tha', 'fix', 'fiks', 'rate', 'ret', 'roj', 'roz', 'rozana', 'rojana', 'dihadi', 'dihari', 'mazduri', 'majduri', 'bola', 'bata'],
  agreedStrong: ['tay', 'tai', 'tey', 'fix', 'fiks', 'rate', 'ret', 'roj', 'roz', 'rozana', 'rojana', 'dihadi', 'dihari'],
  paid: ['mila', 'mile', 'mili', 'diya', 'diye', 'di', 'paid', 'pay', 'payment', 'milgaya', 'milgae', 'mil'],
  advance: ['advance', 'advans', 'edvans', 'adhvans', 'udhar', 'udhaar'],
  yes: ['han', 'ha', 'haan', 'hn', 'ji', 'haji', 'sahi', 'shi', 'thik', 'thek', 'yes', 'ok', 'okay', 'oke', 'bilkul', 'hanji', 'sai', 'theek'],
  no: ['nahi', 'nai', 'nahin', 'na', 'no', 'galat', 'galt', 'mat'],
  site: ['site', 'sait', 'saite', 'saeet', 'sayt', 'project'],
  vali: ['vali', 'vala', 'vale', 'valli', 'wali', 'wala', 'wale'],
  sector: ['sector', 'sektar', 'sekter', 'sektor', 'sectar'],
  stop: ['aj', 'kal', 'parso', 'pe', 'par', 'ka', 'ke', 'ki', 'ko', 'se', 'ne', 'me', 'mein', 'men', 'sath', 'sat', 'yahan', 'yaha', 'pas', 'tha', 'thi', 'the', 'hua', 'hue', 'kiya', 'kia', 'kam', 'kaam', 'aur', 'or', 'bhi', 'main', 'mai', 'maine', 'hum', 'humne', 'ham', 'jo', 'vo', 'vah', 'is', 'us', 'ek', 'rupaye', 'rupai', 'rs', 'sirf', 'bas', 'pura', 'din', 'ji', 'bhai', 'bhaiya', 'saheb', 'sahab', 'ladka', 'kuch', 'koi', 'aj', 'aaj', 'kal', 'abhi', 'mera', 'meri', 'mere'],
};

const WORK = [
  { keys: ['shutering', 'shatering', 'shatring', 'shuttering', 'shuttring', 'satring', 'shatrin', 'santring', 'shaturing', 'shtering', 'santaring'], hi: 'शटरिंग' },
  { keys: ['plaster', 'plastar', 'palstar', 'plastr'], hi: 'प्लास्टर' },
  { keys: ['paint', 'painting', 'pent', 'penting', 'rang', 'putai', 'pentar', 'pentr'], hi: 'पेंटिंग' },
  { keys: ['loding', 'loading', 'unloding', 'unloading', 'loadin', 'lodin'], hi: 'लोडिंग' },
  { keys: ['tile', 'tiles', 'tiling', 'tail', 'tailing', 'tiles'], hi: 'टाइल' },
  { keys: ['mistri', 'mistiri', 'mason', 'chinai', 'chunai', 'rajmistri'], hi: 'मिस्त्री' },
  { keys: ['beldari', 'helper', 'helpar', 'mazduri', 'majduri', 'labar', 'labour'], hi: 'बेलदारी' },
  { keys: ['carpenter', 'badhai', 'badai', 'karpenter'], hi: 'बढ़ई' },
  { keys: ['saria', 'sariya', 'sarya', 'bending', 'saryabandi'], hi: 'सरिया' },
  { keys: ['khudai', 'khodai', 'digging'], hi: 'खुदाई' },
];

// number words, normalised
const UNITS = {
  ek: 1, do: 2, ten: 3, tin: 3, char: 4, panch: 5, pach: 5, chhe: 6, che: 6, chha: 6, chhah: 6, chah: 6, chhai: 6, che6: 6,
  sat: 7, ath: 8, nau: 9, no: 9, das: 10, gyarah: 11, gyara: 11, barah: 12, bara: 12, terah: 13, tera: 13, chaudah: 14, chauda: 14,
  pandrah: 15, pandra: 15, solah: 16, sola: 16, satrah: 17, satra: 17, atharah: 18, athara: 18, unis: 19, bis: 20, pachis: 25,
  tis: 30, chalis: 40, pachas: 50, sath: 60, satar: 70, sattar: 70, asi: 80, nabe: 90, nabbe: 90, dedh: 1.5, dhai: 2.5, sade: null,
};
const HUNDRED = ['sau', 'so'];
const THOUSAND = ['hazar', 'hajar', 'hazaar', 'hajaar', 'thousand'];

function isNumWord(tok) {
  return /^\d+$/.test(tok.n) || (tok.n in UNITS && UNITS[tok.n] !== null) || HUNDRED.includes(tok.n) || THOUSAND.includes(tok.n);
}

// find number spans: [{start, end, value}]
function findNumbers(toks) {
  const spans = [];
  let i = 0;
  while (i < toks.length) {
    const t = toks[i];
    // "no" / "do" etc. only count as numbers next to sau/hazar or another number
    const ambiguous = ['no', 'do', 'ek', 'sat', 'sath', 'ten'].includes(t.n);
    if (!isNumWord(t)) { i++; continue; }
    if (ambiguous && !/^\d+$/.test(t.n)) {
      const nx = toks[i + 1];
      if (!nx || !(HUNDRED.includes(nx.n) || THOUSAND.includes(nx.n))) { i++; continue; }
    }
    let total = 0, cur = 0, j = i, any = false;
    while (j < toks.length && isNumWord(toks[j])) {
      const n = toks[j].n;
      if (/^\d+$/.test(n)) {
        // a second plain number right after a complete number starts a new span
        if (any && (cur || total) && !(HUNDRED.includes(toks[j + 1]?.n) || THOUSAND.includes(toks[j + 1]?.n))) break;
        cur += parseInt(n, 10);
      } else if (HUNDRED.includes(n)) { cur = (cur || 1) * 100; }
      else if (THOUSAND.includes(n)) { total += (cur || 1) * 1000; cur = 0; }
      else {
        if (any && cur && !HUNDRED.includes(toks[j + 1]?.n) && cur % 100 !== 0 && cur >= 10) break;
        cur += UNITS[n];
      }
      any = true;
      j++;
    }
    const value = Math.round(total + cur);
    if (any && value > 0) spans.push({ start: i, end: j - 1, value });
    i = Math.max(j, i + 1);
  }
  return spans;
}

const near = (toks, from, to, list) => {
  for (let k = Math.max(0, from); k <= Math.min(toks.length - 1, to); k++) if (isIn(toks[k], list)) return k;
  return -1;
};

function classifyAmounts(toks, spans) {
  const out = { agreed: null, paid: null, advance: null };
  const unlabeled = [];
  for (const s of spans) {
    const after = (list) => near(toks, s.end + 1, s.end + 3, list);
    const before = (list) => near(toks, s.start - 3, s.start - 1, list);
    if (near(toks, s.end + 1, s.end + 1, V.advance) >= 0 || near(toks, s.start - 1, s.start - 1, V.advance) >= 0) { out.advance = s.value; continue; }
    const pA = after(V.paid), aA = after(V.agreedStrong), aT = after(['tha', 'tay', 'tai', 'tey']);
    if (pA >= 0 && (aA < 0 || pA < aA)) { out.paid = s.value; continue; }
    if (aA >= 0 || aT >= 0) { out.agreed = s.value; continue; }
    if (before(V.agreedStrong) >= 0) { out.agreed = s.value; continue; }
    if (before(V.paid) >= 0) { out.paid = s.value; continue; }
    unlabeled.push(s.value);
  }
  for (const v of unlabeled) {
    if (out.agreed === null) out.agreed = v; else if (out.paid === null) out.paid = v;
  }
  // "kuch nahi mila" / "paisa nahi mila" = 0 paid
  if (out.paid === null) {
    for (let k = 0; k < toks.length - 1; k++) {
      if (V.no.includes(toks[k].n) && ['mila', 'mile', 'mili', 'diya', 'diye'].includes(toks[k + 1].n)) out.paid = 0;
    }
  }
  return out;
}

function findContractor(toks) {
  const stop = new Set([...V.stop, ...V.site, ...V.vali, ...V.sector, ...V.thekedar]);
  const usable = (t) => t && !stop.has(t.n) && !isIn(t, V.thekedar) && !isNumWord(t) && t.n.length >= 2 && !WORK.some((w) => isIn(t, w.keys));
  for (let k = 0; k < toks.length; k++) {
    if (isIn(toks[k], V.thekedar)) {
      if (usable(toks[k - 1])) return toks[k - 1].orig;
      if (usable(toks[k + 1])) return toks[k + 1].orig;
    }
  }
  // "<Name> ke saath / ke yahan / ke paas / ne"
  for (let k = 1; k < toks.length - 1; k++) {
    if (toks[k].n === 'ke' && ['sath', 'yahan', 'yaha', 'pas', 'idhar', 'ghar'].includes(toks[k + 1].n)) {
      if (usable(toks[k - 1])) return toks[k - 1].orig;
      if (['ji', 'bhai', 'bhaiya', 'saheb', 'sahab'].includes(toks[k - 1].n) && usable(toks[k - 2])) return toks[k - 2].orig;
    }
  }
  return null;
}

function findSite(toks) {
  for (let k = 0; k < toks.length; k++) {
    if (isIn(toks[k], V.sector) && toks[k + 1] && /^\d+$/.test(toks[k + 1].n)) return `${toks[k].orig} ${toks[k + 1].orig}`;
  }
  for (let k = 1; k < toks.length; k++) {
    if (V.vali.includes(toks[k].n) && V.site.includes(toks[k + 1]?.n)) {
      const a = toks[k - 1];
      const b = toks[k - 2];
      if (b && /^\d+$/.test(a.n) && !V.stop.includes(b.n)) return `${b.orig} ${a.orig}`;
      return a.orig;
    }
  }
  for (let k = 1; k < toks.length; k++) {
    if (V.site.includes(toks[k].n) && !V.vali.includes(toks[k - 1].n) && !V.stop.includes(toks[k - 1].n) && !isNumWord(toks[k - 1])) return toks[k - 1].orig;
  }
  return null;
}

function findWork(toks) {
  for (const t of toks) for (const w of WORK) if (isIn(t, w.keys)) return w.hi;
  return null;
}

function findDateOffset(toks) {
  if (toks.some((t) => isIn(t, ['parso', 'parson', 'parsho']))) return -2;
  if (toks.some((t) => t.n === 'kal')) return -1;
  return 0;
}

const hasAny = (toks, list) => toks.some((t) => list.includes(t.n));
const joined = (toks) => ' ' + toks.map((t) => t.n).join(' ') + ' ';

function detectIntent(text) {
  const toks = tokenize(text);
  const j = joined(toks);
  if (!toks.length) return { intent: 'empty', toks };
  // correction "X nahi Y"
  const spans = findNumbers(toks);
  if (spans.length >= 2) {
    for (let a = 0; a < spans.length - 1; a++) {
      const between = toks.slice(spans[a].end + 1, spans[a + 1].start).map((t) => t.n);
      if (between.some((n) => V.no.includes(n))) return { intent: 'correct', from: spans[a].value, to: spans[a + 1].value, toks };
    }
  }
  const S = toks.map((t) => t.s);
  const seq = (a, b, gap = 2) => { for (let x = 0; x < S.length; x++) if (a.includes(S[x])) for (let y = x + 1; y <= Math.min(S.length - 1, x + gap); y++) if (b.includes(S[y])) return true; return false; };
  const has = (list) => S.some((s) => list.includes(s));
  const NO = ['nh', 'nhn', 'nai', 'na', 'nahi'];
  const MONEY = ['ps', 'pis', 'pmnt', 'pmnt', 'mzdr', 'mjdr', 'dhd', 'dhr'];
  const GIVE = ['ml', 'mlg', 'mlr', 'de', 'di', 'diya', 'diye', 'dena', 'dt', 'dr'];
  if ((seq(MONEY, NO, 2) && (seq(NO, GIVE, 1) || seq(MONEY, GIVE, 3))) || seq(NO, ['de', 'di', 'dena', 'dt'], 1) && has(['rh', 'rh', 'rah', 'rh']) || has(['shkt', 'cmplnt', 'kmplnt']) || seq(['phn', 'fn'], NO, 2)) return { intent: 'dispute', toks };
  if (seq(['lbr', 'lbr'], ['krd', 'crd', 'kd'], 1) || seq(['ktn', 'ktn'], ['dn'], 1) || seq(['dn'], ['h', 'hg', 'hue', 'hua'], 1) && has(['ktn'])) return { intent: 'query_days', toks };
  if (seq(['ktn', 'ktn'], ['bk', 'bch', 'ln', 'dn'], 2) || seq(['bk'], ['ktn'], 2) || has(['hsb'])) return { intent: 'query_balance', toks };
  if (seq(['pchl', 'pchl', 'khr', 'lst'], ['ntr', 'ntry', 'entry'], 1) && has(['htw', 'ht', 'mt', 'dlt']) || has(['dlt'])) return { intent: 'delete_last', toks };
  if (spans.length) return { intent: 'log_work', toks, spans };
  if (findContractor(toks) && (findWork(toks) || hasAny(toks, ['kiya', 'kia', 'kam', 'kaam', 'kari', 'kiye', 'ki']))) return { intent: 'log_work', toks, spans };
  if (toks.length <= 5 && hasAny(toks, V.yes) && !hasAny(toks, V.no)) return { intent: 'yes', toks };
  if (toks.length <= 5 && hasAny(toks, V.no)) return { intent: 'no', toks };
  if (has(['mdd', 'hlp', 'ks', 'ky', 'kya']) && toks.length <= 6) return { intent: 'help', toks };
  return { intent: 'unknown', toks };
}

function parseWork(text) {
  const toks = tokenize(text);
  const spans = findNumbers(toks);
  const amounts = classifyAmounts(toks, spans);
  return {
    contractor: findContractor(toks),
    site: findSite(toks),
    work: findWork(toks),
    agreed: amounts.agreed,
    paid: amounts.paid,
    advance: amounts.advance,
    dayOffset: findDateOffset(toks),
  };
}

module.exports = { translit, norm, skel, tokenize, findNumbers, detectIntent, parseWork, V };
