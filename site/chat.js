// "I know what I want, let me compare": Aparna pops up as a chat, asks which card the customer has in mind,
// and builds the comparison on the page from the conversation.
//
// The replies come from the real Aparna on Sarvam (a text chat with the same agent as the voice call).
// The page listens to the conversation: any card named by the customer or by Aparna, written as in our data,
// goes onto the comparison canvas, so the screen follows the chat. If the chat can't connect, a scripted
// fallback (below) keeps the journey working on the page's own data.
import { startCall, startChat } from '/call.js';

const CARDS = window.CC_CARDS || [];
const $ = (id) => document.getElementById(id);
const esc = (t) => { const d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; };
const rs = (n) => '₹' + Number(n).toLocaleString('en-IN');
const amt = (n) => n >= 100000 ? '₹' + (n / 100000).toFixed(n % 100000 ? 1 : 0).replace(/\.0$/, '') + ' lakh' : rs(n);
const fee = (c) => c.annual_fee_inr == null ? 'fee not stated' : c.annual_fee_inr ? rs(c.annual_fee_inr) + ' a year' : 'no annual fee';
const all = (c) => (c.name + ' ' + c.rewards.join(' ') + ' ' + c.benefits.join(' ')).toLowerCase();
const FINE = { English: 'Card Compare is not a bank. Never share an OTP, PIN or card number.', Hindi: 'Card Compare कोई बैंक नहीं है। OTP, PIN या कार्ड नंबर कभी न बताएँ।' };

let picks = [], stage = 'ask', focus = null, opened = false, spend = 20000;  // spend: monthly spend for the rewards calculator
let live = null, liveState = 'off', typing = null;  // liveState: off | connecting | on | failed
let mode = 'compare';   // compare (#know) | find (#discover, the five questions) | shortlist (after the pop-up opens)
const F = () => window.ccFind;

// ---------- Recognising cards in what people type ----------
const STOP = new Set(['credit', 'card', 'cards', 'bank', 'the', 'a', 'an', 'and', 'with', 'one', 'my', 'i', 'have', 'want', 'in', 'mind', 'of', 'for', 'me', 'is', 'it', 'to', 'compare', 'vs', 'versus', 'or', 'also', 'plus', 'wala', 'vala', 'ka', 'ki', 'ke', 'hai']);
const ALIAS = { sbi: 'sbi', hdfc: 'hdfc', icici: 'icici', axis: 'axis', kotak: 'kotak', amazon: 'amazon', flipkart: 'flipkart', millenia: 'millennia', regalia: 'regalia', infinia: 'infinia', cashback: 'cashback', simplyclick: 'simplyclick', simplysave: 'simplysave' };
const words = (t) => t.toLowerCase().replace(/[^a-z0-9+ ]/g, ' ').split(/\s+/).filter((w) => w && !STOP.has(w)).map((w) => ALIAS[w] || w);
const nameWords = (c) => new Set(words(c.name + ' ' + c.bank));
function findCards(text) {
  const w = words(text); if (!w.length) return { hits: [] };
  const scored = CARDS.map((c) => {
    const nw = nameWords(c); let s = 0;
    for (const x of w) { if (nw.has(x)) s += x.length > 3 ? 2 : 1; else if ([...nw].some((y) => y.length > 4 && (y.startsWith(x) || x.startsWith(y)))) s += 1; }
    const banky = ['sbi', 'hdfc', 'icici', 'axis', 'kotak'];
    const onlyBank = w.every((x) => banky.includes(x));
    return { c, s: onlyBank ? 0 : s };
  }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  if (!scored.length) return { hits: [] };
  const top = scored[0].s, best = scored.filter((x) => x.s === top);
  return best.length === 1 && top >= 2 ? { one: best[0].c } : { hits: scored.slice(0, 4).map((x) => x.c) };
}

// ---------- Live Aparna (Sarvam chat) ----------
const GREET = "Hi, I'm Aparna! Which card are you eyeing? I'll show you how it stacks up.";
const norm = (t) => t.toLowerCase().replace(/®|™/g, '').replace(/[^a-z0-9+ ]/g, ' ').replace(/\s+/g, ' ').trim();
const NAMES = CARDS.map((c) => {
  const full = norm(c.name), core = norm(c.name.replace(/credit card/i, ''));
  return { c, keys: [full, core.length >= 8 ? core : null].filter(Boolean) };
}).sort((a, b) => b.keys[0].length - a.keys[0].length);
function cardsIn(text) {            // full card names Aparna (or the customer) wrote, longest first
  let t = ' ' + norm(text) + ' '; const out = [];
  for (const { c, keys } of NAMES) for (const k of keys) if (t.includes(' ' + k + ' ')) { out.push(c); t = t.split(' ' + k + ' ').join(' | '); break; }
  return out;
}
function bold(text, found) {
  let h = esc(text);
  for (const c of found) h = h.replace(new RegExp(esc(c.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), (m) => '<b>' + m + '</b>');
  return h.replace(/\n/g, '<br>');
}
function greeting() {
  // Came in through "Getting your first credit card?": say so, so first-timers know this is for them.
  if (mode === 'find' && F() && F().answers().have === 'first') return `Hi, I'm Aparna, your AI card guide. Your first credit card, nice! I'll ask a few quick questions, then show you which card is easy to start with and saves you the most, plus the few things that matter with a first card. First, where does most of your money go: online shopping, food, fuel, travel, or UPI and bills?`;
  if (mode === 'find') return `Hi, I'm Aparna, your AI card guide! I'll tell you which card pays you the most. We've read every card's fees and rewards straight from the banks' own websites. A few quick questions, about two minutes. First, where does most of your money go: online shopping, food, fuel, travel, or UPI and bills?`;
  return GREET;
}
async function connectLive(vars, greet) {
  if (liveState !== 'off') return;
  liveState = 'connecting';
  try {
    live = await startChat({
      lang: localStorage.getItem('cc_lang') || 'English', greet: greet || greeting(),
      vars: vars || (mode === 'find' ? { entry_source: 'find', answers: F().answersText() || 'none' }
        : { entry_source: 'compare', compare_list: picks.map((c) => c.name + (c.unconfirmed ? ' [NOT CONFIRMED STILL ON SALE: tell the caller upfront]' : '')).join('; ') || 'none' }),
      onText: onAparna
    });
    liveState = 'on'; console.log('[chat] live Aparna connected');
    live.waitForDisconnect && live.waitForDisconnect().then(() => { live = null; liveState = 'off'; });
  } catch (e) {
    console.warn('[chat] live Aparna unavailable, using the on-page script', e); live = null; liveState = 'failed';
    // Be upfront: typed replies are now the guided script, not the live AI. Voice is the live Aparna.
    if (!window.__ccGuidedNote) { window.__ccGuidedNote = 1; const n = document.createElement('p'); n.className = 'cm note guided';
      n.innerHTML = 'Typed chat is in <b>guided mode</b> right now. To talk to the live AI Aparna, press <b>🎙</b>.'; $('ch-log').appendChild(n); }
  }
}
let lastGreet = '';
function onAparna(text) {
  if (norm(text) === norm(GREET) || norm(text) === norm(lastGreet)) return;   // the greeting is already on screen
  if (typing) { typing.remove(); typing = null; }
  if (mode !== 'compare') return onAparnaFind(text);
  const found = cardsIn(text), added = [];
  for (const c of found) if (picks.length < 3 && !picks.some((p) => p.id === c.id)) { picks.push(c); added.push(c); }
  if (added.length) paint();
  msg('ap', bold(text, found), added.map(tile).join(''));
  chips(picks.length >= 2 ? [['Which has the lowest fee?', 'Lowest fee'], ['Which gives better rewards for how I spend?', 'Rewards on my spending'], ['Which is better for travel?', 'Travel perks'], ['__voice', '🎙 Talk it through']]
    : picks.length === 1 ? [['Pick the closest options from other banks for me', 'You pick the closest ones'], ['__voice', '🎙 Talk it through']] : []);
}
async function sendLive(text, shown, noEcho) {
  if (!noEcho) msg('me', esc(shown || text));
  if (mode === 'find') F().hear(text);       // fill the answers on screen from what they typed
  const mine = mode === 'compare' ? findCards(text) : {};              // what the customer named goes on the canvas straight away
  if (mine.one && picks.length < 3 && !picks.some((p) => p.id === mine.one.id)) { picks.push(mine.one); paint(); }
  if (typing) typing.remove();
  typing = msg('ap typing', '<span class="dots3"><i></i><i></i><i></i></span>');
  try { await live.sendText(text); }
  catch (e) { console.warn(e); typing.remove(); typing = null; live = null; liveState = 'failed'; return handle(text, shown, true); }
}

// ---------- Journey B: the five questions, then the shortlist ----------
const HANDOFF = /shortlist on your screen|शॉर्टलिस्ट (आपकी )?स्क्रीन/i;
function qChips() {
  const q = F().next(); if (!q) return chips([]);
  const hi = (localStorage.getItem('cc_lang') || 'English') === 'Hindi';
  chips(q.opts.map((o) => ['@' + q.k + '=' + o[0], hi ? o[2] : o[1]]));
}
function onAparnaFind(text) {
  const found = cardsIn(text);
  msg('ap', bold(text, found));
  if (mode === 'find') {
    if (HANDOFF.test(text) || F().done()) return setTimeout(toShortlist, 900);
    qChips();
  } else chips(SL_CHIPS);
}
const SL_CHIPS = [['Why does the top one fit me?', 'Why the top one?'], ['Compare the top two for me', 'Compare the top two'], ['__voice', '🎙 Talk it through'], ['__restart', 'Change my answers']];
async function toShortlist() {
  if (mode !== 'find') return;
  const { top } = F().shortlist();
  F().showShortlist(false);
  if (!top.length) { await say('No card on Card Compare fits all of that. Want to relax the fee or the must-have?'); return chips([['__restart', 'Change my answers']]); }
  mode = 'shortlist'; chips([]);
  // Say we're taking a moment, play back what we heard, then answer.
  await say("Thanks, that's everything I need. Give me a few seconds: I'm checking your answers against every card's fees and rewards. I'd rather get this right than rush it.");
  await new Promise((r) => setTimeout(r, 1400));
  const rc = F().recap(); if (rc) await say(esc(rc) + ' If any of that is wrong, tap <b>Change my answers</b>.');
  const greet = `Based on what you told me, I've put ${top.length === 1 ? 'one card' : top.length + ' cards'} on your screen. The top match is the ${top[0].c.name}. Shall I tell you why it fits you, or compare the top two first?`;
  if (live) { try { await live.stop(); } catch (e) {} live = null; liveState = 'off'; }
  if (liveState !== 'failed') {
    lastGreet = greet;
    await connectLive({ entry_source: 'shortlist', answers: F().answersText(), shortlist: F().shortlistVar(top) }, greet);
  }
  await say(esc(greet).replace(esc(top[0].c.name), '<b>' + esc(top[0].c.name) + '</b>'));
  chips(SL_CHIPS);
}
// Without the live agent: the page asks the questions itself.
async function askNextScripted() {
  const q = F().next();
  if (!q) return toShortlist();
  const hi = (localStorage.getItem('cc_lang') || 'English') === 'Hindi';
  await say(esc(hi ? q.hi : q.q)); qChips();
}
async function answerFind(text, shown, viaTap) {
  if (live && liveState === 'on') return sendLive(text, shown, viaTap);
  if (!viaTap) { msg('me', esc(shown || text)); F().hear(text); }
  if (F().done()) return toShortlist();
  return askNextScripted();
}
document.addEventListener('cc-answer', (e) => {           // a tap on the page's own options counts as an answer in the chat
  if (mode !== 'find' || $('chat').hidden) return;
  msg('me', esc(e.detail.label)); chips([]);
  answerFind(e.detail.label, e.detail.label, true);
});

// ---------- Chat window ----------
function msg(who, html, extra) {
  const d = document.createElement('div');
  d.className = 'cm ' + who; d.innerHTML = html + (extra || '');
  $('ch-log').appendChild(d); $('ch-log').scrollTop = $('ch-log').scrollHeight;
  return d;
}
function say(html, extra, delay) {
  const t = msg('ap typing', '<span class="dots3"><i></i><i></i><i></i></span>');
  return new Promise((res) => setTimeout(() => { t.remove(); res(msg('ap', html, extra)); }, delay ?? 700));
}
function chips(list) { $('ch-chips').innerHTML = list.map(([v, l]) => `<button type="button" data-v="${esc(v)}">${esc(l)}</button>`).join(''); }
const tile = (c) => `<div class="ctile"><span>${esc(c.bank_name)}</span><b>${esc(c.name)}</b><em>${esc(fee(c))}</em></div>`;

export function openChat() {
  $('chat').hidden = false; document.body.classList.add('chat-on');
  if (opened) { $('ch-in').focus(); return; }
  opened = true;
  connectLive();
  $('ch-in').placeholder = mode === 'find' ? 'Answer in your own words, or tap an option' : 'Type a card, e.g. Millennia or Axis ACE';
  say(esc(greeting()), '', 500).then(() => {
    if (mode === 'find') qChips();
    else chips([['hdfc millennia', 'HDFC Millennia'], ['axis ace', 'Axis ACE'], ['amazon pay icici', 'Amazon Pay ICICI'], ['sbi cashback', 'SBI Cashback']]);
    $('ch-in').focus();
  });
}
function closeChat() { $('chat').hidden = true; document.body.classList.remove('chat-on'); }

async function addCard(c) {
  if (picks.some((p) => p.id === c.id)) { await say(`${esc(c.name)} is already in your comparison.`); return; }
  if (picks.length >= 3) { await say('I can line up 3 cards at a time. Remove one on the left to add another.'); return; }
  picks.push(c); paint();
  if (c.unconfirmed) await say(`Heads up: we could not confirm ${esc(c.bank_name)} still offers the <b>${esc(c.name)}</b>. Please check the bank's page before you apply.`);
  if (picks.length === 1) {
    stage = 'more';
    await say(`Got it: the <b>${esc(c.name)}</b>.`, tile(c));
    await say('Is there another card you\'re considering? Or shall I bring in the closest options from other banks?');
    chips([['__rivals', 'You pick the closest ones'], ['__another', "I'll name another"]]);
  } else if (picks.length === 2) {
    await say(`Added the <b>${esc(c.name)}</b>.`, tile(c));
    await say('Want to add a third, or shall we compare these two?');
    chips([['__go', 'Compare these two'], ['__rivals', 'Add the closest option for me']]);
  } else { await say(`Added the <b>${esc(c.name)}</b>. That's three.`, tile(c)); ask(); }
}
function closest(c, n) {
  const T = ['amazon', 'flipkart', 'swiggy', 'zomato', 'myntra', 'cashback', 'fuel', 'lounge', 'upi', 'rupay', 'travel', 'miles', 'hotel', 'movie', 'dining', 'forex', 'grocer', 'bill'];
  const tr = (x) => new Set(T.filter((w) => all(x).includes(w))), mine = tr(c), f = c.annual_fee_inr ?? 0, used = new Set(picks.map((p) => p.bank));
  return CARDS.filter((x) => !x.unconfirmed && !picks.some((p) => p.id === x.id) && !used.has(x.bank))
    .map((x) => ({ x, d: (x.category === c.category ? 0 : 6) - [...tr(x)].filter((w) => mine.has(w)).length * 2 - (x.rewards.length ? 1 : 0) + Math.abs((x.annual_fee_inr ?? 0) - f) / 1000 }))
    .sort((a, b) => a.d - b.d).reduce((o, { x }) => (o.length < n && !o.some((y) => y.bank === x.bank) ? o.concat(x) : o), []);
}
async function addRivals() {
  const r = closest(picks[0], 3 - picks.length); picks.push(...r); paint();
  await say(`I've added ${r.map((c) => '<b>' + esc(c.name) + '</b>').join(' and ')}: the closest cards from other banks, by type, rewards and fee.`);
  ask();
}
async function ask() {
  stage = 'criteria';
  await say("They're side by side on the left. What matters most to you?");
  chips([['fee', 'Lowest fee'], ['rewards', 'Rewards on my spending'], ['travel', 'Travel perks']]);
}

// ---------- Straight answers, only from what the banks state ----------
async function verdict(kind) {
  stage = 'done'; focus = kind; paint();
  if (kind === 'fee') {
    const eff = (c) => c.annual_fee_inr ?? 1e9;
    const s = picks.slice().sort((a, b) => eff(a) - eff(b)), w = s[0];
    await say(`On fee, the <b>${esc(w.name)}</b> wins: ${esc(fee(w))}.` + s.slice(1).map((c) => ` The ${esc(c.name)} is ${esc(fee(c))}${c.fee_waiver_spend_inr ? `, waived if you spend ${amt(c.fee_waiver_spend_inr)} a year` : ''}.`).join(''));
    await say('Tell me where you spend most and I\'ll check which one pays you back more.');
    chips([['shopping', 'Online shopping'], ['food', 'Food delivery'], ['fuel', 'Fuel'], ['travel', 'Travel']]);
  } else if (kind === 'travel') {
    const has = (c) => c.lounges || /lounge/.test(all(c)), fx = (c) => c.forex_markup_pct || (/forex/.test(all(c)) ? 'stated' : null);
    const lines = picks.map((c) => `<b>${esc(c.name)}</b>: ${has(c) ? (c.lounges ? 'lounges ' + esc(c.lounges) + ' a year' : 'lounge access listed') : 'no lounge access stated'}${c.forex_markup_pct ? `, forex markup ${c.forex_markup_pct}%` : ''}`);
    const best = picks.filter(has).sort((a, b) => (a.forex_markup_pct || 9) - (b.forex_markup_pct || 9))[0];
    await say((best ? `For travel, the <b>${esc(best.name)}</b> looks strongest.` : "None of these lists lounge access, so for travel I'd look at a travel card instead.") + '<br>' + lines.join('<br>'));
    afterVerdict();
  } else {
    await say('Where does most of your money go?');
    chips([['shopping', 'Online shopping'], ['food', 'Food delivery'], ['fuel', 'Fuel'], ['travel', 'Travel'], ['everyday', 'UPI & bills']]);
    stage = 'spend';
  }
}
const SPEND = { shopping: [/amazon|flipkart|myntra|online|shopping/, 'online shopping'], food: [/swiggy|zomato|dining|food/, 'food delivery'],
  fuel: [/fuel|indianoil|bpcl|hpcl|petrol/, 'fuel'], travel: [/lounge|air|miles|travel|hotel|flight/, 'travel'], everyday: [/upi|bill|utility|grocer/, 'UPI and bills'] };
async function spendVerdict(k) {
  const [rx, label] = SPEND[k]; focus = k; paint();
  const line = (c) => c.rewards.concat(c.benefits).find((b) => rx.test(b.toLowerCase()));
  const fit = picks.filter((c) => line(c));
  if (fit.length) {
    const w = fit[0];
    await say(`For ${label}, the <b>${esc(w.name)}</b> fits best: "${esc(line(w))}".` + picks.filter((c) => c !== w).map((c) => line(c) ? ` The ${esc(c.name)}: "${esc(line(c))}".` : ` The ${esc(c.name)} doesn't list a ${label} benefit.`).join(''));
  } else await say(`None of these three lists a specific ${label} benefit. For that, I'd suggest letting me recommend a card instead.`);
  afterVerdict();
}
async function afterVerdict() {
  stage = 'done';
  await say('Want me to talk you through it? Tap the mic. Or open any card on its bank\'s site from the comparison.');
  chips([['__voice', '🎙 Talk it through'], ['__swap', 'Swap a card'], ['__reco', 'Recommend one for me instead']]);
}

// ---------- Input ----------
async function handle(text, fromChip, echoed) {
  text = text.trim(); if (!text) return;
  $('ch-chips').innerHTML = '';
  if (text === '__voice') { msg('me', esc(fromChip || text)); return talk(); }
  if (liveState === 'connecting') await new Promise((r) => { const w = setInterval(() => { if (liveState !== 'connecting') { clearInterval(w); r(); } }, 150); });
  if (text === '__restart') { F().reset(); mode = 'find'; $('sl').hidden = true; document.body.classList.remove('modal'); return restartChat(); }
  if (text.startsWith('@')) {                 // an option chip for the current question
    const [k, v] = text.slice(1).split('='); F().set(k, v); msg('me', esc(fromChip));
    return answerFind(fromChip, fromChip, true);
  }
  if (mode === 'find') return answerFind(text, fromChip);
  if (mode === 'shortlist' && !(live && liveState === 'on')) { msg('me', esc(fromChip || text)); return say("Tap <b>Let Aparna walk you through these</b> above and she'll answer that by voice, or tick two cards to see them side by side."); }
  if (live && liveState === 'on' && !echoed) return sendLive(text, fromChip);
  if (!echoed) msg('me', esc(fromChip || text));
  const t = text.toLowerCase();
  if (text === '__rivals' || /you pick|suggest|closest|alternative|aap (hi )?(bata|chun)|koi bhi/.test(t)) { if (!picks.length) return say('First tell me one card you have in mind.'); return addRivals(); }
  if (text === '__another') return say('Sure, which one?');
  if (text === '__go' || (stage !== 'criteria' && picks.length >= 2 && /^(no|nope|that'?s it|done|compare|bas|go)\b/.test(t))) return ask();
  if (text === '__voice') return talk();
  if (text === '__swap') return say('Remove a card with the × on the left, then tell me the one to put in.');
  if (text === '__reco') { location.hash = '#discover'; closeChat(); return; }
  if (stage === 'criteria' || stage === 'done') {
    if (/fee|free|cheap|cost|charge/.test(t) && text !== 'fuel') return verdict('fee');
    if (/travel|lounge|forex|abroad|flight/.test(t) && stage === 'criteria') return verdict('travel');
    if (/reward|cashback|points|spend|earn/.test(t)) return verdict('rewards');
  }
  if (SPEND[text] || stage === 'spend' || stage === 'done') {
    const k = SPEND[text] ? text : Object.keys(SPEND).find((k) => SPEND[k][0].test(t));
    if (k) return spendVerdict(k);
  }
  const f = findCards(text);
  if (f.one) return addCard(f.one);
  if (f.hits.length) { await say('Which one did you mean?'); return chips(f.hits.map((c) => ['#' + c.id, c.name])); }
  return say(`I couldn't find that card on Card Compare. We cover ${CARDS.length} cards from HDFC, SBI, ICICI, Axis and Kotak. Could you try its name again?`);
}
$('ch-form').addEventListener('submit', (e) => { e.preventDefault(); const v = $('ch-in').value; $('ch-in').value = ''; handle(v); });
$('ch-chips').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const v = b.dataset.v;
  if (v.startsWith('#')) { const c = CARDS.find((x) => x.id === v.slice(1)); $('ch-chips').innerHTML = ''; if (live) return sendLive(c.name); msg('me', esc(c.name)); return addCard(c); }
  handle(v, b.textContent);
});
$('ch-close').addEventListener('click', closeChat);
$('ch-mic').addEventListener('click', () => talk());
$('cv-open').addEventListener('click', () => openChat());

// The mic hands over to Aparna's voice with the same cards.
function talk() {
  if (mode === 'find') return $('b-talk').click();
  if (mode === 'shortlist') return $('sl-talk').click();
  const lang = localStorage.getItem('cc_lang') || 'English';
  const fact = (c) => `${c.name} (${c.bank_name})${c.unconfirmed ? ' [NOT CONFIRMED STILL ON SALE: tell the caller upfront]' : ''}: ${fee(c)}${c.fee_waiver_spend_inr ? ', waived on ' + c.fee_waiver_spend_inr + ' rupees spend a year' : ''}; ${c.rewards.concat(c.benefits).slice(0, 3).join('; ')}`;
  startCall({ agent: 'compare', persona: 'Aparna', lang, fine: FINE,
    vars: picks.length ? { entry_source: 'compare', compare_list: picks.map((c) => `${c.name} (${c.bank_name})`).join('; '), compare_facts: picks.map(fact).join(' | ') } : { entry_source: 'web_direct' },
    greet: picks.length ? `Hi, it's Aparna. I can see the ${picks.map((c) => c.name).join(', ')} on your screen. What would you like to know about them?` : "Hi, it's Aparna. Which card do you have in mind?" });
}

// ---------- The comparison canvas ----------
function paint() {
  $('cv-empty').hidden = picks.length > 0;
  $('cv-table').hidden = !picks.length;
  if (!picks.length) return;
  const low = Math.min(...picks.map((c) => c.annual_fee_inr ?? 1e9));
  const rx = focus && SPEND[focus] ? SPEND[focus][0] : null;
  const cell = (v) => v == null || v === '' ? '<span class="muted">Not stated</span>' : v;
  const row = (label, f, best, cls) => `<tr${cls ? ` class="${cls}"` : ''}><th>${label}</th>${picks.map((c) => `<td${best && best(c) ? ' class="best"' : ''}>${cell(f(c))}</td>`).join('')}${picks.length < 3 ? '<td class="slot"></td>' : ''}</tr>`;
  const pts = (c) => { const a = c.rewards.concat(c.benefits).filter(Boolean); return '<ul>' + a.slice(0, 4).map((x) => `<li${rx && rx.test(x.toLowerCase()) ? ' class="hit"' : ''}>${esc(x)}</li>`).join('') + '</ul>'; };
  $('cv-table').innerHTML = `<label class="spendbox">Monthly spend <span class="muted">(₹)</span> <input id="cv-spend" type="number" min="0" step="1000" inputmode="numeric" value="${spend}"></label><table class="ctable cvt"><thead><tr><th></th>${picks.map((c) => `<th><span class="bkn">${esc(c.bank_name)}</span>${esc(c.name)}${c.unconfirmed ? ' <span class="warn" title="We could not confirm the bank still offers this card">⚠ not confirmed on sale</span>' : ''} <button type="button" class="rm" data-rm="${c.id}" aria-label="Remove ${esc(c.name)}">×</button></th>`).join('')}${picks.length < 3 ? '<th class="slot"><span class="muted">+ Tell Aparna another card</span></th>' : ''}</tr></thead><tbody>` +
    row('Annual fee', (c) => c.annual_fee_inr == null ? null : c.annual_fee_inr ? rs(c.annual_fee_inr) : 'Free', (c) => picks.length > 1 && c.annual_fee_inr === low, focus === 'fee' ? 'focus' : '') +
    row('Joining fee', (c) => c.joining_fee_inr == null ? null : c.joining_fee_inr ? rs(c.joining_fee_inr) : 'Free') +
    row('Fee waiver', (c) => c.fee_waiver_spend_inr ? 'On ' + amt(c.fee_waiver_spend_inr) + ' spend a year' : null, null, focus === 'fee' ? 'focus' : '') +
    row('Rewards and benefits', pts, null, rx ? 'focus' : '') +
    row('Rewards worth', worth, (c) => picks.length > 1 && pct(c) != null && pct(c) === Math.max(...picks.map((p) => pct(p) ?? -1))) +
    row('Rewards a year on your spend', (c) => `<span data-yr="${c.id}"></span>`) +
    row('Lounges', (c) => c.lounges ? esc(c.lounges) + ' a year' : null, null, focus === 'travel' ? 'focus' : '') +
    row('Forex markup', (c) => c.forex_markup_pct ? c.forex_markup_pct + '%' : null, null, focus === 'travel' ? 'focus' : '') +
    row('', (c) => `<a class="btn small ghost" href="${esc(c.source_url)}" target="_blank" rel="noopener">View on ${esc(c.bank_name)}</a>`) +
    '</tbody></table><p class="note">Figures from each bank\'s own website, last checked ' + esc(picks[0].checked_on || '') + '. Fees are plus 18% GST. The bank decides who gets a card. ' +
    'Rewards worth uses only rupee values the bank states, on everyday spends (offers and bonus categories not counted). Airline miles and hotel points are not given a rupee value.</p>';
  yearly();
}
// ---------- What the rewards are worth (data/reward_values.json, via marketplace.json) ----------
const inr = (n) => '₹' + (Number.isInteger(n) ? n.toLocaleString('en-IN') : n.toFixed(2));
const pct = (c) => c.reward_value ? (c.reward_value.base_pct ?? c.reward_value.best_pct) : null;  // rupees back per ₹100 on everyday spends
function worth(c) {
  const v = c.reward_value;
  if (!v || pct(c) == null) {
    if (!v || !v.earn_rate) return null;
    const partner = /mile|bluchip|spiceclub|bonvoy|supercoin|scapia|coupon|white pass/i.test(v.earn_rate + ' ' + v.conversion_text + ' ' + v.unit);
    return `You earn: <b>${esc(v.earn_rate)}</b><br><small>${/not stated|no rupee value/i.test(v.conversion_text) ? '' : esc(v.conversion_text) + '. '}` +
      (partner ? 'The partner, not the bank, sets what these are worth, so we don\'t put a rupee figure on them.'
               : `${esc(c.bank_name)} doesn't publish a rupee value per point for this card, so we don't guess one.`) +
      `${v.source_url ? ` <a href="${esc(v.source_url)}" target="_blank" rel="noopener">Source</a>` : ''}</small>`;
  }
  let t = v.base_pct != null ? `About ${inr(v.base_pct)} back per ₹100 spent${v.base_via ? ' (' + esc(v.base_via) + ')' : ''}`
                              : `About ${inr(v.best_pct)} back per ₹100 spent (${esc(v.best_via)})`;
  if (v.base_pct != null && v.best_pct != null && v.best_pct > v.base_pct) t += ` · up to ${inr(v.best_pct)} via ${esc(v.best_via)}`;
  t += `<br><small>${esc(v.earn_rate)}. ${esc(v.conversion_text)}. <a href="${esc(v.source_url)}" target="_blank" rel="noopener">Source</a></small>`;
  if (v.doubt) t += `<br><small class="chk">Check: ${esc(v.doubt)}</small>`;
  return t;
}
function yearly() {
  const yr = spend * 12, net = {};
  picks.forEach((c) => {
    const p = pct(c); if (p == null) return;
    const feeDue = c.fee_waiver_spend_inr && yr >= c.fee_waiver_spend_inr ? 0 : (c.annual_fee_inr ?? 0);
    net[c.id] = { r: yr * p / 100, fee: feeDue, n: yr * p / 100 - feeDue };
  });
  const top = Math.max(...Object.values(net).map((x) => x.n));
  picks.forEach((c) => {
    const el = document.querySelector(`[data-yr="${c.id}"]`); if (!el) return;
    const x = net[c.id], td = el.parentElement;
    td.classList.toggle('best', !!x && Object.keys(net).length > 1 && x.n === top);
    el.innerHTML = !x ? '<span class="muted">Can\'t total: no rupee value published</span>'
      : `<b>${inr(Math.round(x.r))}</b> in rewards a year<br><small>${x.fee ? 'minus ' + inr(x.fee) + ' annual fee' : 'no annual fee to pay at this spend'} = <b>${inr(Math.round(x.n))}</b> net</small>`;
  });
}
$('cv-table').addEventListener('input', (e) => {
  if (e.target.id !== 'cv-spend') return;
  spend = Math.max(0, Number(e.target.value) || 0); yearly();
});
$('cv-table').addEventListener('click', (e) => {
  const b = e.target.closest('[data-rm]'); if (!b) return;
  const c = picks.find((p) => p.id === b.dataset.rm); picks = picks.filter((p) => p !== c); paint();
  openChat();
  if (live) { live.sendText(`I removed the ${c.name} from my comparison. The cards on my screen now: ${picks.map((p) => p.name).join(', ') || 'none'}.`).catch(() => {}); typing = msg('ap typing', '<span class="dots3"><i></i><i></i><i></i></span>'); }
  else say(`Removed the ${esc(c.name)}. Which card should take its place?`);
});

// Opening the "compare" journey opens the chat.
async function restartChat() {
  if (live) { try { await live.stop(); } catch (e) {} }
  live = null; if (liveState !== 'failed') liveState = 'off';
  $('ch-log').innerHTML = ''; chips([]); opened = false; lastGreet = '';
  openChat();
}
function route() {
  const h = location.hash || '';
  const want = h.startsWith('#know') ? 'compare' : h.startsWith('#discover') ? 'find' : null;
  if (!want) return closeChat();
  const switched = (want === 'compare') !== (mode === 'compare');
  if (switched) { mode = want; if (opened) return restartChat(); }
  setTimeout(openChat, 300);
}
window.addEventListener('hashchange', route); route();

document.querySelectorAll('.ncards').forEach((e) => { e.textContent = CARDS.length; });
