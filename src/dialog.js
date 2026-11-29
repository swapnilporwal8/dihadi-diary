'use strict';
// Conversation logic: turns what the worker said into an action and a spoken reply.
const crypto = require('crypto');
const P = require('./parser');

const MONTHS_HI = ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');
function todayISO(offsetDays = 0) {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000); // IST
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
const dateHi = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS_HI[m - 1]}`; };
const dateEn = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${d} ${MONTHS_EN[m - 1]}`; };
const rs = (n) => Number(n || 0).toLocaleString('en-IN');
const id = () => crypto.randomBytes(6).toString('hex');

const due = (e) => Math.max(0, (e.agreed || 0) - (e.paid || 0) - (e.advance || 0));

// ---------- contractor matching ----------
function sameName(a, b) {
  if (!a || !b) return false;
  const na = P.norm(a), nb = P.norm(b);
  return na === nb || (P.skel(na) === P.skel(nb) && P.skel(na).length >= 2);
}
function knownContractors(w) {
  const seen = new Map();
  for (const e of w.entries) if (!seen.has(P.norm(e.contractor))) seen.set(P.norm(e.contractor), e.contractor);
  return [...seen.values()];
}
function resolveContractor(w, name) {
  if (!name) return null;
  return knownContractors(w).find((c) => sameName(c, name)) || name;
}
function mentionedContractor(w, toks) {
  for (const c of knownContractors(w)) if (toks.some((t) => sameName(t.orig, c))) return c;
  return null;
}

function summary(w, contractor) {
  const es = w.entries.filter((e) => sameName(e.contractor, contractor));
  const owed = es.filter((e) => due(e) > 0);
  return {
    contractor,
    days: es.length,
    dueDays: owed.length,
    due: es.reduce((s, e) => s + due(e), 0),
    since: owed.length ? owed.map((e) => e.date).sort()[0] : null,
    verified: es.filter((e) => e.status === 'verified').length,
    phone: es.map((e) => e.contractorPhone).find(Boolean) || null,
  };
}

function workDaysLastYear(w) {
  const cutoff = todayISO(-365);
  const set = new Set([...(w.historicDays || []), ...w.entries.map((e) => e.date)].filter((d) => d >= cutoff));
  return set.size;
}

// ---------- replies ----------
const R = (hi, en, extra = {}) => ({ hi, en, ...extra });

function readback(d) {
  const parts = [dateHi(d.date)];
  if (d.site) parts.push(d.site);
  parts.push(`${d.contractor} ठेकेदार`);
  if (d.work) parts.push(d.work);
  parts.push(`${d.agreed} तय`);
  parts.push(`${d.paid || 0} मिले`);
  if (d.advance) parts.push(`${d.advance} एडवांस`);
  parts.push(`${due(d)} बाकी`);
  return R(`लिख लिया: ${parts.join(', ')}। सही है?`,
    `Noted: ${dateEn(d.date)}, ${d.site ? d.site + ', ' : ''}contractor ${d.contractor}, ${d.work ? d.work + ', ' : ''}${d.agreed} agreed, ${d.paid || 0} paid, ${due(d)} due. Correct?`,
    { card: { ...d, due: due(d), dateHi: dateHi(d.date) }, buttons: ['हाँ', 'बदलो'] });
}

const ASK = {
  contractor: R('किस ठेकेदार के साथ काम किया?', 'Which contractor did you work for?'),
  agreed: R('कितना तय हुआ था?', 'How much was agreed for the day?'),
  paid: R('आज कितना मिला?', 'How much were you paid today?'),
};

function nextMissing(d) {
  if (!d.contractor) return 'contractor';
  if (d.agreed == null) return 'agreed';
  if (d.paid == null && d.advance == null) return 'paid';
  return null;
}

function continueDraft(w) {
  const d = w.state.draft;
  // a daily wage under 150 is usually a misheard "sau" (70 vs 700): check before anything else
  if (d.agreed > 0 && d.agreed < 150 && !d.agreedChecked) {
    w.state = { mode: 'ask_field', field: 'agreed_check', draft: d };
    return R(`${d.agreed} या ${d.agreed * 10}? सही रकम बोलिए।`, `${d.agreed} or ${d.agreed * 10}? Say the right amount.`, { buttons: [String(d.agreed), String(d.agreed * 10)] });
  }
  const miss = nextMissing(d);
  if (miss) { w.state = { mode: 'ask_field', field: miss, draft: d }; return ASK[miss]; }
  if (d.paid == null) d.paid = 0;
  w.state = { mode: 'confirm', draft: d };
  return readback(d);
}

function applyCorrection(d, from, to) {
  for (const f of ['agreed', 'paid', 'advance']) if (d[f] === from) { d[f] = to; return f; }
  d.agreed = to; return 'agreed';
}

const HELP = R('ऐसे बोलिए: आज किस साइट पर, किस ठेकेदार के साथ काम किया, कितना तय हुआ और कितना मिला। जैसे: आज सेक्टर 62 पर पप्पू ठेकेदार के साथ शटरिंग किया, 700 तय था, 300 मिला।',
  'Say where you worked, for which contractor, what was agreed and what you got. E.g. "Today at Sector 62 with contractor Pappu, shuttering, 700 agreed, 300 paid."');

// ---------- main handler ----------
function handle(w, text, opts = {}) {
  const st = w.state || { mode: 'idle' };
  const raw = (text || '').trim();
  if (!raw) return R('आवाज़ साफ़ नहीं आई। फ़ोन मुँह के पास रखकर दोबारा बोलिए।', 'I could not hear that clearly. Hold the phone closer and say it again.');
  const it = P.detectIntent(raw);

  // A new question or a complete new note leaves any pending question behind.
  const SWITCH = ['query_balance', 'query_days', 'dispute', 'delete_last', 'help'];
  if ((st.mode === 'ask_field' || st.mode === 'confirm') && SWITCH.includes(it.intent)) { w.state = { mode: 'idle' }; return handle(w, raw, opts); }
  if (st.mode === 'ask_field' && it.intent === 'log_work') {
    const p = P.parseWork(raw);
    if (p.contractor && p.agreed != null) return startDraft(w, raw, p, opts);
  }

  // --- modes that expect a specific answer ---
  if (st.mode === 'ask_field') {
    const d = st.draft;
    if (st.field === 'contractor') {
      const bad = new Set([...P.V.stop, ...P.V.thekedar, ...P.V.yes, ...P.V.no]);
      const name = P.parseWork(raw).contractor || (it.intent === 'yes' || it.intent === 'no' ? null : it.toks.map((t) => t.orig).find((o) => !bad.has(P.norm(o)) && !/^\d+$/.test(o)));
      if (name) { d.contractor = resolveContractor(w, name); w.state.draft = d; return continueDraft(w); }
      return ASK.contractor;
    }
    const nums = P.findNumbers(it.toks);
    if (nums.length) {
      if (st.field === 'agreed_check') { d.agreed = nums[0].value; d.agreedChecked = true; }
      else d[st.field] = nums[0].value;
      if (st.field === 'paid' && nums[1]) d.advance = null;
      w.state.draft = d;
      return continueDraft(w);
    }
    if (st.field === 'paid' && (it.intent === 'no' || /कुछ नहीं|kuch nahi/i.test(raw))) { d.paid = 0; return continueDraft(w); }
    if (st.field === 'agreed_check' && it.intent === 'yes') { d.agreedChecked = true; return continueDraft(w); }
    if (it.intent !== 'log_work') return ASK[st.field] || HELP;
  }

  if (st.mode === 'confirm') {
    const d = st.draft;
    if (it.intent === 'yes') {
      const entry = { id: id(), ...d, due: undefined, status: 'worker', createdAt: new Date().toISOString(), transcript: d.transcript, audio: d.audio || null };
      delete entry.due; delete entry.agreedChecked;
      w.entries.push(entry);
      w.state = { mode: 'offer_send', entryId: entry.id };
      return R(`सेव हो गया। ${entry.contractor} ठेकेदार को पुष्टि के लिए भेजूँ?`, `Saved. Shall I send it to ${entry.contractor} to confirm?`,
        { saved: entry, buttons: ['हाँ', 'नहीं'] });
    }
    if (it.intent === 'correct') { applyCorrection(d, it.from, it.to); d.agreedChecked = true; w.state.draft = d; return continueDraft(w); }
    if (it.intent === 'log_work') {
      const p = P.parseWork(raw);
      // a fresh full note replaces the draft; a partial one corrects it
      if (p.contractor && p.agreed != null) return startDraft(w, raw, p, opts);
      for (const f of ['site', 'work', 'agreed', 'paid', 'advance']) if (p[f] != null) d[f] = p[f];
      if (p.contractor) d.contractor = resolveContractor(w, p.contractor);
      d.agreedChecked = true;
      w.state.draft = d;
      return continueDraft(w);
    }
    if (it.intent === 'no') return R('क्या बदलना है? जैसे बोलिए: "सात सौ नहीं, छह सौ"।', 'What should change? For example: "not seven hundred, six hundred".');
  }

  if (st.mode === 'offer_send') {
    const e = w.entries.find((x) => x.id === st.entryId);
    if (it.intent === 'yes' && e) {
      w.state = { mode: 'idle' };
      return R(`लिंक तैयार है। "व्हाट्सऐप पर भेजें" दबाइए। ${e.contractor} ठेकेदार "हाँ" बोलेंगे तो एंट्री पक्की हो जाएगी।`,
        `Link ready. Tap "Send on WhatsApp". When ${e.contractor} says "yes", the entry becomes verified.`,
        { share: { entryId: e.id, contractor: e.contractor } });
    }
    if (it.intent === 'no') { w.state = { mode: 'idle' }; return R('ठीक है। आपकी एंट्री आपके पास सुरक्षित है।', 'Okay. Your entry is safely saved with you.'); }
    w.state = { mode: 'idle' };
  }

  if (st.mode === 'offer_dispute') {
    if (it.intent === 'yes') {
      w.state = { mode: 'idle' };
      const s = summary(w, st.contractor);
      return R(`हिसाब तैयार है: ${s.dueDays} दिन, ${rs(s.due)} रुपये बाकी। इसे इंडिया लेबरलाइन या लेबर ऑफिस को दिखा सकते हैं।`,
        `Record ready: ${s.dueDays} days, Rs ${rs(s.due)} due. You can show it to India Labourline or the labour office.`,
        { record: { contractor: st.contractor } });
    }
    if (it.intent === 'no') { w.state = { mode: 'idle' }; return R('ठीक है।', 'Okay.'); }
    w.state = { mode: 'idle' };
  }

  if (st.mode === 'offer_delete') {
    w.state = { mode: 'idle' };
    if (it.intent === 'yes') { const e = w.entries.pop(); return R(`पिछली एंट्री (${dateHi(e.date)}, ${e.contractor}) हटा दी।`, `Deleted the last entry (${dateEn(e.date)}, ${e.contractor}).`); }
    return R('ठीक है, कुछ नहीं हटाया।', 'Okay, nothing deleted.');
  }

  // --- idle ---
  switch (it.intent) {
    case 'log_work': return startDraft(w, raw, P.parseWork(raw), opts);
    case 'correct': return R('अभी कोई एंट्री खुली नहीं है। पूरा बताइए: किसके साथ काम किया, कितना तय, कितना मिला।', 'No entry is open. Please say the full note.');
    case 'query_balance': {
      const c = mentionedContractor(w, it.toks);
      if (c) {
        const s = summary(w, c);
        if (!s.due) return R(`${c} ठेकेदार पर कुछ बाकी नहीं है।`, `Nothing is due from ${c}.`);
        return R(`${c} ठेकेदार पर ${s.dueDays} दिन का ${rs(s.due)} रुपये बाकी है, ${dateHi(s.since)} से।`, `${c} owes Rs ${rs(s.due)} for ${s.dueDays} days, since ${dateEn(s.since)}.`, { balance: [s] });
      }
      const all = knownContractors(w).map((x) => summary(w, x)).filter((s) => s.due > 0);
      if (!all.length) return R('किसी ठेकेदार पर कुछ बाकी नहीं है।', 'Nothing is due from any contractor.');
      const total = all.reduce((a, s) => a + s.due, 0);
      return R(`कुल ${rs(total)} रुपये बाकी है। ${all.map((s) => `${s.contractor} पर ${rs(s.due)}`).join(', ')}।`,
        `Total due Rs ${rs(total)}. ${all.map((s) => `${s.contractor}: ${rs(s.due)}`).join(', ')}.`, { balance: all });
    }
    case 'query_days': {
      const n = workDaysLastYear(w);
      const left = Math.max(0, 90 - n);
      return R(left ? `इस साल ${n} दिन दर्ज हैं। ${left} दिन और, फिर लेबर कार्ड के लिए आवेदन कर सकते हैं।` : `इस साल ${n} दिन दर्ज हैं। आप लेबर कार्ड के लिए आवेदन कर सकते हैं।`,
        left ? `${n} work days recorded this year. ${left} more and you can apply for the labour card.` : `${n} work days recorded this year. You can apply for the labour card.`, { days: n });
    }
    case 'dispute': {
      const c = mentionedContractor(w, it.toks) || knownContractors(w).map((x) => summary(w, x)).sort((a, b) => b.due - a.due)[0]?.contractor;
      if (!c) return R('अभी कोई बकाया दर्ज नहीं है।', 'No dues are recorded yet.');
      const s = summary(w, c);
      w.state = { mode: 'offer_dispute', contractor: c };
      return R(`मैं ${c} ठेकेदार का पूरा हिसाब बना देता हूँ: ${s.dueDays} दिन, ${rs(s.due)} रुपये बाकी। बनाऊँ?`,
        `I'll prepare the full record for ${c}: ${s.dueDays} days, Rs ${rs(s.due)} due. Shall I?`, { buttons: ['हाँ', 'नहीं'] });
    }
    case 'delete_last': {
      const e = w.entries[w.entries.length - 1];
      if (!e) return R('हटाने के लिए कोई एंट्री नहीं है।', 'There is no entry to delete.');
      w.state = { mode: 'offer_delete' };
      return R(`${dateHi(e.date)} की ${e.contractor} वाली एंट्री हटाऊँ?`, `Delete the ${dateEn(e.date)} entry for ${e.contractor}?`, { buttons: ['हाँ', 'नहीं'] });
    }
    case 'yes': case 'no': return R('ठीक है।', 'Okay.');
    default: return HELP;
  }
}

function startDraft(w, raw, p, opts) {
  const d = {
    date: todayISO(p.dayOffset || 0),
    contractor: resolveContractor(w, p.contractor),
    site: p.site, work: p.work, agreed: p.agreed, paid: p.paid, advance: p.advance,
    transcript: raw, audio: opts.audio || null,
  };
  // same contractor as before: reuse known site / work if not said
  const prev = d.contractor && [...w.entries].reverse().find((e) => sameName(e.contractor, d.contractor));
  if (prev) { d.site = d.site || prev.site; d.work = d.work || prev.work; }
  w.state = { mode: 'ask_field', draft: d };
  return continueDraft(w);
}

function contractorRespond(w, entryId, text) {
  const e = w.entries.find((x) => x.id === entryId);
  if (!e) return { error: 'not found' };
  const it = P.detectIntent(text || '');
  if (it.intent === 'yes') {
    e.status = 'verified'; e.contractorReply = text; e.confirmedAt = new Date().toISOString();
    w.notifications.push({ id: id(), hi: `${e.contractor} ठेकेदार ने ${dateHi(e.date)} की एंट्री की पुष्टि की।`, en: `${e.contractor} confirmed the ${dateEn(e.date)} entry.` });
    return R('धन्यवाद, पुष्टि हो गई।', 'Thank you, confirmed.', { status: 'verified' });
  }
  if (it.intent === 'no' || it.intent === 'correct') {
    e.status = 'disputed'; e.contractorReply = text; e.confirmedAt = new Date().toISOString();
    w.notifications.push({ id: id(), hi: `${e.contractor} ठेकेदार ने ${dateHi(e.date)} की एंट्री से असहमति जताई। उनकी आवाज़ एंट्री के साथ रखी गई है।`, en: `${e.contractor} disagreed with the ${dateEn(e.date)} entry. Their reply is kept with the entry.` });
    return R('आपका जवाब दर्ज हो गया।', 'Your reply has been recorded.', { status: 'disputed' });
  }
  return R('कृपया "हाँ, सही है" या "नहीं" बोलिए।', 'Please say "yes, correct" or "no".');
}

module.exports = { handle, contractorRespond, summary, knownContractors, due, todayISO, dateHi, dateEn, workDaysLastYear, rs };
