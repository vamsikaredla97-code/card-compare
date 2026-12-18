// The two ways into Card Compare, each led by Aparna by voice and by what's on screen.
//   A. "I know the card I want": pick a card, press Compare, see it against its closest rivals while Aparna explains.
//   B. "Help me find a card": Aparna asks five questions; the answers fill in on screen as they are spoken (or tapped),
//      the cards narrow live, and a shortlist of up to 6 opens with why each one fits. Aparna then walks through it.
//
// Why two calls in flow B: during a voice call the page can hear the conversation (live transcripts) but cannot speak
// into it. So the page follows the interview, and when it is done it starts a second short call that already carries
// the answers and the shortlist. The shortlist is computed here, from data/marketplace.json, so screen and voice agree.
import { startCall, endCall, inCall } from '/call.js';

const CARDS = window.CC_CARDS || [];
const $ = (id) => document.getElementById(id);
const esc = (t) => { const d = document.createElement('div'); d.textContent = t == null ? '' : String(t); return d.innerHTML; };
const rs = (n) => '₹' + Number(n).toLocaleString('en-IN');
const amt = (n) => n >= 100000 ? '₹' + (n / 100000).toFixed(n % 100000 ? 1 : 0).replace(/\.0$/, '') + ' lakh' : rs(n);
const feeTxt = (n) => n == null ? 'Not stated' : (n ? rs(n) : 'Free');
const lang = () => localStorage.getItem('cc_lang') || 'English';
const HI = () => lang() === 'Hindi';
const FINE = { English: 'Card Compare is not a bank. Never share an OTP, PIN or card number.', Hindi: 'Card Compare कोई बैंक नहीं है। OTP, PIN या कार्ड नंबर कभी न बताएँ।' };
// ---------- Memory of the conversation ----------
// Aparna's interview and her shortlist explanation are two separate calls (see above), so everything the caller
// says is kept here, on the page, and handed to every later call: the tapped answers, the cards they say they
// already hold, and their own words. Saved in sessionStorage, so a page refresh mid-way does not lose it either.
function makeHeld(CARDS) {
  const GENERIC = new Set(['credit','card','bank','the','of','by','and','metal','edition','signature','platinum','select','world','plus','rupay','visa','classic','gold','titanium','pro','secured','hdfc','icici','axis','sbi','kotak','mahindra','state','india','811','doctor','s','club']);
  const BRANDW = /^(amazon|flipkart|swiggy|airtel|indianoil|irctc|indigo|spicejet|phonepe|samsung|lic|tata|bpcl|hpcl|marriott|shoppers|google|pvr|kwik|fibe|scapia|miles|freecharge|supermoney)$/;
  const COMMON = /^(my|prime|cashback|rewards|white|freedom|privilege|reserve|air|horizon|league|dream|pride|zen|neo|elite|ultimo|uno|play|go|easy|infinite|voyage|black|blck)$/;
  const ASR = [[/infinix|infiniya|infinity card|infinia's/g, 'infinia'], [/millenia|millenium|milenia/g, 'millennia'], [/emerald\b/g, 'emeralde'], [/\bsapphire\b/g, 'sapphiro'], [/rubix|rubics/g, 'rubyx']];
  const bankRe = { hdfc: /hdfc/, icici: /icici/, axis: /axis/, sbi: /\bsbi\b|state bank/, kotak: /kotak/ };
  const core = (c) => c.name.toLowerCase().replace(/[^a-z0-9+ ]/g, ' ').replace(/\+/g, ' plus').split(/\s+/).filter((w) => w && !GENERIC.has(w));
  const groups = new Map();
  for (const c of CARDS) { const k = core(c); if (!k.length) continue; if (!groups.has(k[0])) groups.set(k[0], []); groups.get(k[0]).push({ c, k }); }
  return function held(lines) {
    const out = new Map();
    for (let s of lines) {
      s = ' ' + String(s).toLowerCase().replace(/[^a-z0-9+ ]/g, ' ') + ' '; for (const [a, b] of ASR) s = s.replace(a, b);
      if (!/\b(i have|i ve got|i ve|i already|already have|i hold|i use|i got|i own|i m using|my )/.test(s)) continue;
      const hasCard = /\bcard\b/.test(s);
      for (const [w, members] of groups) {
        if (!new RegExp('\\b' + w + '\\b').test(s)) continue;
        let pool = members.filter((x) => x.k.length > 1 && s.includes(' ' + x.k[0] + ' ' + x.k[1] + ' '));
        const two = pool.length > 0; if (!two) pool = members;
        const banked = pool.filter((x) => bankRe[x.c.bank] && bankRe[x.c.bank].test(s));
        if (banked.length) pool = banked;
        else if (new Set(pool.map((x) => x.c.bank)).size > 1) continue;            // e.g. "IndianOil" with no bank named
        if (COMMON.test(w) && !two && !banked.length) continue;                         // "prime", "my", "air": everyday words
        if ((BRANDW.test(w) || w.length < 4) && !two && !banked.length && !hasCard) continue;  // "I have Amazon Prime" is not a card
        pool.sort((a, b) => a.c.name.length - b.c.name.length);
        out.set(pool[0].c.id, pool[0].c);
      }
    }
    return [...out.values()];
  };
}

const heldIn = makeHeld(CARDS);
let said = []; try { said = JSON.parse(sessionStorage.getItem('cc_said') || '[]'); } catch (e) { said = []; }
// Voice transcripts arrive as growing partials of the same sentence: replace those, append anything new.
function remember(role, t) {
  t = String(t || '').replace(/\s+/g, ' ').trim(); if (!t) return;
  const last = said[said.length - 1];
  if (last && last.r === role && (t.startsWith(last.t.slice(0, 15)) || last.t.startsWith(t.slice(0, 15)))) { if (t.length >= last.t.length) last.t = t; }
  else said.push({ r: role, t });
  if (said.length > 80) said = said.slice(-80);
  try { sessionStorage.setItem('cc_said', JSON.stringify(said)); } catch (e) { /* storage full or blocked: memory still works for this page */ }
}
const held = () => heldIn(said.filter((x) => x.r === 'user').map((x) => x.t));
const text = (c) => (c.name + ' ' + c.rewards.join(' ') + ' ' + c.benefits.join(' ')).toLowerCase();

// ---------- Tabs ----------
document.querySelectorAll('.ftabs [role="tab"]').forEach((t) => t.addEventListener('click', () => {
  document.querySelectorAll('.ftabs [role="tab"]').forEach((x) => x.setAttribute('aria-selected', String(x === t)));
  document.querySelectorAll('.fpanel').forEach((p) => { p.hidden = p.id !== t.getAttribute('aria-controls'); });
}));

// ================= Flow A: I know the card I want =================
let picked = null, rivals = [];
const box = $('a-q'), list = $('a-list');
function suggest() {
  const q = box.value.trim().toLowerCase();
  if (!q) { list.hidden = true; return; }
  const hits = CARDS.filter((c) => (c.name + ' ' + c.bank_name).toLowerCase().includes(q)).slice(0, 8);
  list.innerHTML = hits.length ? hits.map((c) => `<li role="option" data-id="${c.id}"><b>${esc(c.name)}</b><span>${esc(c.bank_name)} · ${feeTxt(c.annual_fee_inr)} a year</span></li>`).join('')
    : '<li class="none">No card by that name on Card Compare yet</li>';
  list.hidden = false;
}
if (box) { box.addEventListener('input', suggest); box.addEventListener('focus', suggest); }
document.addEventListener('click', (e) => { if (list && !e.target.closest('.a-search')) list.hidden = true; });
if (list) list.addEventListener('click', (e) => { const li = e.target.closest('li[data-id]'); if (li) pick(li.dataset.id); });
document.querySelectorAll('.a-pop button').forEach((b) => b.addEventListener('click', () => pick(b.dataset.id)));

// The closest alternatives from OTHER banks: same type, the same kind of rewards (merchants, fuel, lounges...), then nearest fee.
const TRAITS = ['amazon', 'flipkart', 'swiggy', 'zomato', 'myntra', 'cashback', 'fuel', 'lounge', 'upi', 'rupay', 'travel', 'miles', 'hotel', 'movie', 'dining', 'forex', 'grocer', 'bill'];
const traits = (c) => new Set(TRAITS.filter((w) => text(c).includes(w)));
function closest(c, n) {
  const fee = c.annual_fee_inr ?? 0, mine = traits(c);
  return CARDS.filter((x) => x.id !== c.id && x.bank !== c.bank)
    .map((x) => { const shared = [...traits(x)].filter((w) => mine.has(w)).length;
      return { x, d: (x.category === c.category ? 0 : 6) - shared * 2 - (x.rewards.length ? 1 : 0) + Math.abs((x.annual_fee_inr ?? 0) - fee) / 1000 }; })
    .sort((a, b) => a.d - b.d).reduce((out, { x }) => (out.length < n && !out.some((o) => o.bank === x.bank) ? out.concat(x) : out), []);
}
function pick(id) {
  picked = CARDS.find((c) => c.id === id); if (!picked) return;
  box.value = picked.name; list.hidden = true;
  rivals = closest(picked, 2);
  $('a-card').innerHTML = cardBlock(picked, true);
  $('a-card').hidden = false; $('a-cmp').hidden = true;
  const c = picked;
  window.ccNudge && window.ccNudge('pick', `Wondering if the ${c.name} is right for you? Ask me. I'll check it against how you spend.`,
    `सोच रहे हैं ${c.name} आपके लिए सही है या नहीं? मुझसे पूछिए, मैं आपके ख़र्च के हिसाब से बताऊँगी।`, () => askCard(c));
}
// "Ask Aparna about this card", the same entry the catalog uses (handled in index.html).
function askCard(c) { const b = document.createElement('button'); b.className = 'askk'; b.dataset.id = c.id; b.hidden = true; document.body.appendChild(b); b.click(); b.remove(); }
function cardBlock(c, withActions) {
  const pts = c.rewards.concat(c.benefits).filter(Boolean).slice(0, 4);
  return `<div class="pc"><span class="bk">${esc(c.bank_name)}</span><h3>${esc(c.name)}</h3>${c.unconfirmed ? '<p class="warn">⚠ We could not confirm the bank still offers this card. Check the bank\'s page before you apply.</p>' : ''}
    <dl class="fees"><dt>Joining fee</dt><dd>${feeTxt(c.joining_fee_inr)}</dd><dt>Annual fee</dt><dd>${feeTxt(c.annual_fee_inr)}</dd>
    <dt>Fee waiver</dt><dd${c.fee_waiver_spend_inr ? '' : ' class="ns"'}>${c.fee_waiver_spend_inr ? 'On ' + amt(c.fee_waiver_spend_inr) + ' spend a year' : 'Not stated'}</dd></dl>
    <ul>${pts.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
    ${withActions ? `<div class="pc-act"><button class="btn" type="button" id="a-go"><span class="mic" aria-hidden="true"></span>&nbsp; Compare credit cards with Aparna</button>
      <a class="btn ghost" href="${esc(c.source_url)}" target="_blank" rel="noopener">View on bank site</a></div>
      <p class="note">We'll put it next to ${rivals.map((r) => esc(r.name)).join(' and ')}, the closest cards from other banks, and Aparna will talk you through the difference.</p>` : ''}</div>`;
}
document.addEventListener('click', (e) => { if (e.target.id === 'a-go') compareNow(); });
function facts(c) {
  return `${c.name} (${c.bank_name})${c.unconfirmed ? ' [NOT CONFIRMED STILL ON SALE: tell the caller upfront]' : ''}: annual fee ${c.annual_fee_inr == null ? 'not stated' : c.annual_fee_inr ? c.annual_fee_inr + ' rupees' : 'free'}` +
    (c.fee_waiver_spend_inr ? `, waived on ${c.fee_waiver_spend_inr} rupees spend a year` : '') +
    `; ${c.rewards.concat(c.benefits).slice(0, 3).join('; ')}`;
}
function compareNow() {
  const set = [picked].concat(rivals);
  $('a-cmp').innerHTML = `<h3 class="h3">${esc(picked.name)} against the closest cards from other banks</h3>` + table(set, picked.id);
  $('a-cmp').hidden = false; $('a-cmp').scrollIntoView({ behavior: 'smooth', block: 'start' });
  const others = rivals.map((r) => r.name).join(HI() ? ' और ' : ' and ');
  startCall({ agent: 'compare', persona: 'Aparna', lang: lang(), fine: FINE,
    vars: { entry_source: 'compare', card_in_view: `${picked.name} (${picked.bank_name})`, compare_list: set.map((c) => `${c.name} (${c.bank_name})`).join('; '), compare_facts: set.map(facts).join(' | ') },
    greet: HI() ? `नमस्ते, मैं अपर्णा हूँ, आपकी AI कार्ड गाइड। मैंने ${picked.name} को ${others} के साथ रखा है। आपके लिए सबसे ज़रूरी क्या है: कम फ़ीस, आपके ख़र्च पर रिवॉर्ड्स, या ट्रैवल के फ़ायदे?`
      : `Hi, I'm Aparna, your AI card guide. I've put the ${picked.name} next to the ${others}. What matters most to you: a low fee, rewards on your spending, or travel perks?` });
}
function table(set, hiId) {
  const low = Math.min(...set.map((c) => c.annual_fee_inr ?? 1e9));
  const row = (label, f, best) => `<tr><th>${label}</th>${set.map((c) => { const v = f(c); return `<td${best && best(c) ? ' class="best"' : ''}>${v == null || v === '' ? '<span class="muted">Not stated</span>' : v}</td>`; }).join('')}</tr>`;
  const li = (a) => a.length ? '<ul>' + a.map((x) => `<li>${esc(x)}</li>`).join('') + '</ul>' : null;
  return `<table class="ctable"><thead><tr><th></th>${set.map((c) => `<th${c.id === hiId ? ' class="mine"' : ''}>${esc(c.name)}<div class="note">${esc(c.bank_name)}${c.id === hiId ? ' · your pick' : ''}</div></th>`).join('')}</tr></thead><tbody>` +
    row('Annual fee', (c) => c.annual_fee_inr == null ? null : feeTxt(c.annual_fee_inr), (c) => c.annual_fee_inr === low) +
    row('Joining fee', (c) => c.joining_fee_inr == null ? null : feeTxt(c.joining_fee_inr)) +
    row('Fee waiver', (c) => c.fee_waiver_spend_inr ? 'On ' + amt(c.fee_waiver_spend_inr) + ' spend' : null) +
    row('Rewards and benefits', (c) => li(c.rewards.concat(c.benefits).filter(Boolean).slice(0, 4))) +
    row('Lounges', (c) => c.lounges ? esc(c.lounges) + ' a year' : null) +
    row('', (c) => `<a href="${esc(c.source_url)}" target="_blank" rel="noopener">View on ${esc(c.bank_name)} ↗</a>`) +
    '</tbody></table><p class="note">Lowest annual fee highlighted. Fees are plus 18% GST. Figures from each bank\'s website.</p>';
}

// ================= Flow B: Help me find a card =================
// Aparna's interview. Buckets (for audit): A = how you spend, B = travel, C = what you value, D = what you already have.
// Every question changes the ranking (see shortlist()); "when" questions are only asked if an earlier answer makes them matter.
const Q = [
  { k: 'spend', id: 'A1', q: 'Where does most of your money go?', hi: 'आपका ज़्यादा ख़र्च कहाँ होता है?', opts: [
    ['shopping', 'Online shopping', 'ऑनलाइन शॉपिंग', /amazon|flipkart|myntra|shopping|online|ऑनलाइन|शॉपिंग|अमेज़न|फ्लिपकार्ट/],
    ['food', 'Food delivery & dining', 'खाना और डाइनिंग', /swiggy|zomato|food|khana|dining|restaurant|खाना|फ़ूड|फूड|स्विगी|ज़ोमैटो|रेस्टोरेंट/],
    ['fuel', 'Fuel', 'पेट्रोल', /petrol|diesel|fuel|पेट्रोल|डीज़ल|डीजल/],
    ['travel', 'Travel', 'ट्रैवल', /travel|flight|hotel|trip|flying|ट्रैवल|फ़्लाइट|फ्लाइट|होटल|यात्रा/],
    ['everyday', 'UPI, bills & groceries', 'UPI, बिल और राशन', /upi|bill|grocer|kirana|ration|यूपीआई|बिल|राशन|किराना/]] },
  { k: 'have', id: 'D1', q: 'Do you already have a credit card?', hi: 'क्या आपके पास पहले से क्रेडिट कार्ड है?', opts: [
    ['first', 'No, this would be my first', 'नहीं, यह पहला होगा', /first|no|none|pehla|पहला|नहीं/],
    ['hdfc', 'Yes, from HDFC', 'हाँ, HDFC का', /hdfc/], ['sbi', 'Yes, from SBI', 'हाँ, SBI का', /\bsbi\b/], ['icici', 'Yes, from ICICI', 'हाँ, ICICI का', /icici/],
    ['axis', 'Yes, from Axis', 'हाँ, Axis का', /axis/], ['kotak', 'Yes, from Kotak', 'हाँ, Kotak का', /kotak/], ['other', 'Yes, another bank', 'हाँ, किसी और बैंक का', /other|another|yes|haan|हाँ/]] },
  { k: 'brand', id: 'A2', q: 'Which of these do you use the most?', hi: 'इनमें से आप सबसे ज़्यादा किसका इस्तेमाल करते हैं?', opts: [
    ['amazon', 'Amazon', 'अमेज़न', /amazon|अमेज़न|अमेजन/], ['flipkart', 'Flipkart', 'फ्लिपकार्ट', /flipkart|फ्लिपकार्ट|फ़्लिपकार्ट/],
    ['swiggy', 'Swiggy', 'स्विगी', /swiggy|स्विगी/], ['tataneu', 'Tata Neu / BigBasket', 'टाटा न्यू / बिगबास्केट', /tata neu|neu|bigbasket|big basket|टाटा/],
    ['phonepe', 'PhonePe', 'फ़ोनपे', /phone ?pe|फ़ोनपे|फोनपे/], ['gpay', 'Google Pay', 'गूगल पे', /google pay|gpay|गूगल पे/],
    ['airtel', 'Airtel', 'एयरटेल', /airtel|एयरटेल/], ['irctc', 'IRCTC (trains)', 'IRCTC (ट्रेन)', /irctc|train|railway|ट्रेन|रेलवे/],
    ['none', 'None of these', 'इनमें से कोई नहीं', /none|no ?one|nothing|koi nahi|कोई नहीं|नहीं/]] },
  { k: 'pump', id: 'A2b', when: (A) => A.spend === 'fuel', q: 'Which fuel pump do you usually fill up at?', hi: 'आप आमतौर पर किस पंप पर पेट्रोल भरवाते हैं?', opts: [
    ['iocl', 'IndianOil', 'इंडियन ऑयल', /indian ?oil|iocl|इंडियन/], ['bpcl', 'Bharat Petroleum (BPCL)', 'भारत पेट्रोलियम', /bpcl|bharat|भारत/],
    ['hpcl', 'HP (HPCL)', 'एचपी', /\bhp\b|hpcl|hindustan|एचपी/], ['any', 'Any pump', 'कोई भी', /any|whichever|koi bhi|कोई भी/]] },
  { k: 'monthly', id: 'A3', q: 'Roughly how much do you spend in a month, on UPI, cards or cash?', hi: 'महीने में UPI, कार्ड या कैश से लगभग कितना ख़र्च होता है?', opts: [
    ['10000', 'Under ₹10,000', '₹10,000 से कम'], ['20000', '₹10,000 – ₹25,000', '₹10,000 – ₹25,000'],
    ['40000', '₹25,000 – ₹50,000', '₹25,000 – ₹50,000'], ['80000', 'Above ₹50,000', '₹50,000 से ज़्यादा']] },
  { k: 'fee', id: 'C1', q: 'How do you feel about a yearly fee?', hi: 'सालाना फ़ीस के बारे में क्या सोचते हैं?', opts: [
    ['free', 'Must be free', 'फ़्री ही चाहिए', /free|no fee|zero|muft|मुफ़्त|मुफ्त|फ़्री|फ्री|बिना फ़ीस/],
    ['payback', 'Fine if it pays for itself', 'वसूल हो तो ठीक', /pay(s)? (for itself|back)|worth|fine|okay|ok|chalega|theek|ठीक|चलेगा|वसूल/],
    ['premium', 'Happy to pay for premium perks', 'प्रीमियम फ़ायदों के लिए दूँगा', /premium|luxury|perks|प्रीमियम/]] },
  { k: 'travel', id: 'B1', when: (A) => A.spend === 'travel' || A.fee === 'premium', q: 'How often do you fly?', hi: 'आप कितनी बार हवाई यात्रा करते हैं?', opts: [
    ['rarely', 'Rarely', 'कम ही', /rarely|never|not much|hardly|kabhi kabhi|कम|कभी-कभी|कभी कभी|नहीं/],
    ['india', 'A few times a year, in India', 'साल में कुछ बार, भारत में', /india|domestic|within|देश|भारत|इंडिया/],
    ['abroad', 'Abroad too', 'विदेश भी', /abroad|international|foreign|videsh|विदेश|बाहर/]] },
  { k: 'loyal', id: 'B2', when: (A) => A.travel === 'india' || A.travel === 'abroad', q: 'Do you stick to one airline or hotel?', hi: 'क्या आप किसी एक एयरलाइन या होटल से ही जाते हैं?', opts: [
    ['indigo', 'IndiGo', 'इंडिगो', /indigo|इंडिगो/], ['spicejet', 'SpiceJet', 'स्पाइसजेट', /spice ?jet|स्पाइस/],
    ['marriott', 'Marriott hotels', 'मैरियट होटल', /marriott|bonvoy|मैरियट/], ['none', 'No, whatever is best', 'नहीं, जो अच्छा हो', /no|none|any|whatever|नहीं|कोई भी/]] },
  { k: 'forex', id: 'B3', when: (A) => A.travel === 'abroad', q: 'Do you spend in foreign currency often, abroad or on foreign websites?', hi: 'क्या आप अक्सर विदेशी करेंसी में ख़र्च करते हैं?', opts: [
    ['yes', 'Yes, often', 'हाँ, अक्सर', /yes|often|haan|हाँ|हां|अक्सर/], ['no', 'Not really', 'ज़्यादा नहीं', /no|not really|rarely|नहीं/]] },
  { k: 'upi', id: 'A4', q: 'Would you like to pay by scanning UPI QR codes with this card?', hi: 'क्या आप इस कार्ड से UPI QR स्कैन करके पेमेंट करना चाहेंगे?', opts: [
    ['yes', 'Yes, I use UPI a lot', 'हाँ, मैं UPI बहुत चलाता हूँ', /yes|haan|हाँ|हां|definitely|sure|upi/], ['no', "Doesn't matter", 'फ़र्क़ नहीं पड़ता', /no|doesn.?t matter|not needed|नहीं|फ़र्क/]] },
  { k: 'style', id: 'C2', q: 'Simple cashback, or are you happy collecting points and miles for more value?', hi: 'सीधा कैशबैक चाहिए, या ज़्यादा फ़ायदे के लिए पॉइंट्स और माइल्स भी ठीक हैं?', opts: [
    ['cash', 'Simple cashback', 'सीधा कैशबैक', /cash ?back|simple|सीधा|कैशबैक/], ['points', 'Points or miles are fine', 'पॉइंट्स या माइल्स ठीक हैं', /points?|miles?|पॉइंट|माइल/],
    ['either', 'Either is fine', 'कोई भी', /either|any|both|dono|दोनों|कोई भी/]] },
  { k: 'salary', id: 'D2', q: 'Which bank is your salary or savings account with?', hi: 'आपका सैलरी या सेविंग्स अकाउंट किस बैंक में है?', opts: [
    ['hdfc', 'HDFC', 'HDFC', /hdfc/], ['sbi', 'SBI', 'SBI', /\bsbi\b|state bank/], ['icici', 'ICICI', 'ICICI', /icici/],
    ['axis', 'Axis', 'Axis', /axis/], ['kotak', 'Kotak', 'Kotak', /kotak/], ['other', 'Another bank', 'कोई और बैंक', /other|another|और/]] }
];
// The questions that apply right now, given the answers so far.
const QS = () => Q.filter((q) => !q.when || q.when(A));
let A = {}, savedA = {}; try { savedA = JSON.parse(sessionStorage.getItem('cc_answers') || '{}'); } catch (e) { savedA = {}; }
// Drop answers to follow-up questions that no longer apply (e.g. they changed Travel to Fuel).
function prune() { for (const q of Q) if (q.when && !q.when(A)) delete A[q.k]; }
// Progressive disclosure: one question at a time. Answered ones fold into a "your profile" strip (tap to change);
// the current one is large, with 3 to 5 options to tap; the rest stay hidden until she gets there.
function paintQ() {
  try { sessionStorage.setItem('cc_answers', JSON.stringify(A)); } catch (e) { /* ignore */ }
  const hi = HI(), QQ = QS(), i = QQ.findIndex((x) => !A[x.k]), done = QQ.filter((x) => A[x.k]);
  const opt = (q) => q.opts.find((o) => o[0] === A[q.k]);
  const strip = done.length ? `<div class="prof"><span class="pl">${hi ? 'आपकी प्रोफ़ाइल' : 'Your profile'}</span>${done.map((q) =>
    `<button type="button" class="pchip" data-undo="${q.k}" title="Change"${hi ? ' lang="hi"' : ''}>${esc(hi ? opt(q)[2] : opt(q)[1])} <span aria-hidden="true">✎</span></button>`).join('')}</div>` : '';
  const cur = i < 0 ? `<div class="bq now done"><p>${hi ? 'बस! आपकी शॉर्टलिस्ट तैयार है।' : "That's everything. Your shortlist is ready."}</p></div>`
    : `<div class="bq now"><p class="qn">${hi ? 'सवाल' : 'Question'} ${i + 1} ${hi ? 'में से' : 'of'} ${QQ.length}</p><p class="qq"${hi ? ' lang="hi"' : ''}>${esc(hi ? QQ[i].hi : QQ[i].q)}</p>
      <p class="say">${inCall() ? (hi ? '🎙 बोलिए, या नीचे टैप करें' : '🎙 Say it, or tap below') : (hi ? 'अपर्णा से बोलकर बताइए, या टैप करें' : 'Tell Aparna, or tap')}</p><div class="chips">` +
      QQ[i].opts.map((o) => `<button type="button" data-k="${QQ[i].k}" data-v="${o[0]}"${hi ? ' lang="hi"' : ''}>${esc(hi ? o[2] : o[1])}</button>`).join('') + '</div></div>';
  $('b-qs').innerHTML = strip + cur + `<div class="dots">${QQ.map((q, j) => `<span class="${A[q.k] ? 'd' : j === i ? 'c' : ''}"></span>`).join('')}</div>`;
  const n = done.length, left = shortlist().pool;
  $('b-count').innerHTML = n ? `<b>${left}</b> of ${CARDS.length} cards fit so far` : `${CARDS.length} cards to choose from`;
  $('b-show').disabled = n < 3;
  $('b-show').classList.toggle('ready', i < 0);
}
$('b-qs').addEventListener('click', (e) => {
  const u = e.target.closest('button[data-undo]'); if (u) { delete A[u.dataset.undo]; prune(); paintQ(); return; }
  const b = e.target.closest('button[data-k]'); if (!b) return;
  A[b.dataset.k] = b.dataset.v; prune(); paintQ();
  document.dispatchEvent(new CustomEvent('cc-answer', { detail: { k: b.dataset.k, label: b.textContent.trim() } }));  // Aparna's chat hears page taps
  // Tapping works, but talking is faster: offer it once.
  if (!inCall() && window.ccNudge) window.ccNudge('tap', "Quicker to just tell me. I'll ask the rest and you answer out loud.",
    'बोलकर बताना ज़्यादा आसान है। बाकी सवाल मैं पूछूँगी, आप बस जवाब दीजिए।', () => $('b-talk').click());
});
paintQ();
document.addEventListener('cc-lang', paintQ);

// Read an amount out of speech: "15000", "15,000", "15k", "15 thousand", "1.5 lakh", "पंद्रह हज़ार" (common words only).
const WORDN = { das: 10, dus: 10, pandrah: 15, bees: 20, pachees: 25, tees: 30, chalees: 40, pachaas: 50, saath: 60, sattar: 70, assi: 80, ek: 1, do: 2, teen: 3, char: 4, paanch: 5,
  'दस': 10, 'पंद्रह': 15, 'बीस': 20, 'पच्चीस': 25, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5,
  ten: 10, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, one: 1, two: 2, three: 3, five: 5 };
function amount(t) {
  t = t.toLowerCase().replace(/,/g, '');
  // A range ("10 to 25000", "15-20 thousand", "10 se 25 hazaar"): use the top of it; "10" here means 10 thousand.
  const r = t.match(/(\d+(?:\.\d+)?)\s*(k\b|thousand|hazaar|hazar|हज़ार|हजार)?\s*(?:to|-|–|se|से|and)\s*(\d+(?:\.\d+)?)\s*(k\b|thousand|hazaar|hazar|हज़ार|हजार|lakh|lac|लाख)?/);
  if (r) { const hi = amount(r[3] + ' ' + (r[4] || '')); if (hi) return hi; const n2 = parseFloat(r[3]); if (n2 < 1000 && r[4] === undefined && r[2]) return n2 * 1000; }
  let m = t.match(/(\d+(?:\.\d+)?)\s*(k\b|thousand|hazaar|hazar|हज़ार|हजार|lakh|lac|लाख)?/);
  let n = null, unit = '';
  if (m) { n = parseFloat(m[1]); unit = m[2] || ''; }
  else { const w = Object.keys(WORDN).find((k) => new RegExp('(^|\\s)' + k + '\\s*(hazaar|hazar|thousand|हज़ार|हजार|lakh|लाख)').test(t)); if (w) { n = WORDN[w]; unit = (t.match(new RegExp(w + '\\s*(\\S+)')) || [])[1] || ''; } }
  if (n == null) return null;
  if (/k|thousand|hazaar|hazar|हज़ार|हजार/.test(unit)) n *= 1000; else if (/lakh|lac|लाख/.test(unit)) n *= 100000; else if (n < 1000) return null;
  return n;
}
function band(n) { return n < 10000 ? '10000' : n <= 25000 ? '20000' : n <= 50000 ? '40000' : '80000'; }
// Fill answers from what the caller said: the question being asked first, then anything they volunteered.
// Which question Aparna just asked, from her own words, so the page answers the same question she is on
// (it used to assume the first unanswered one, and one missed answer left it stuck, discarding the rest).
const ASKED = [['spend', /where does most of your money go|ज़्यादा ख़र्च कहाँ/i], ['brand', /which of these do you use the most|amazon, flipkart|इनमें से आप सबसे/i],
  ['pump', /which (fuel )?pump|fill up at|किस पंप/i], ['monthly', /how much do you (put|spend)|in a month|a month\?|महीने में/i],
  ['fee', /yearly fee|annual fee|सालाना फ़ीस/i], ['travel', /how often do you (fly|travel)|हवाई यात्रा/i], ['loyal', /one airline or hotel|एयरलाइन/i],
  ['forex', /foreign currency|विदेशी/i], ['upi', /scan(ning)? (upi )?qr|pay by scan|UPI QR/i], ['style', /cashback, or|points and miles|पॉइंट्स/i],
  ['have', /already have a credit card|first (credit )?card|first time|पहले से क्रेडिट/i], ['salary', /salary|savings account|सैलरी/i]];
let asked = null;
// The question is usually at the end of what she says, so the match that comes last wins.
function heardAparna(line) { let at = -1; for (const [k, re] of ASKED) { const m = re.exec(line); if (m && m.index >= at) { at = m.index; asked = k; } } }
function hear(words) {
  remember('user', words);
  const said = String(words);
  const t = said.toLowerCase(), active = QS().find((x) => x.k === asked && !A[x.k]) || QS().find((x) => !A[x.k]); let changed = false;
  for (const q of QS()) {
    if (A[q.k]) continue;
    // Loose words like "no" only answer the question being asked; spend type and amount can be volunteered any time.
    if (q !== active && !['spend', 'monthly', 'brand', 'pump', 'loyal'].includes(q.k)) continue;
    if (q.k === 'monthly') { const n = amount(t); if (n) { A.monthly = band(n); changed = true; } continue; }
    // "How would this be the first time if I already have 2 cards?" is not a first card.
    const hit = q.opts.find((o) => o[3] && o[3].test(t) && (q === active || !['none', 'any'].includes(o[0])) &&
      !(o[0] === 'first' && /already|i have|i've|\bcards\b|\d+ card/.test(t)));
    if (hit) { A[q.k] = hit[0]; changed = true; }
  }
  // Cards they say they hold answer D1 whenever they come up, with the bank of the first one named.
  const h = held();
  if (h.length && (!A.have || A.have === 'first')) { A.have = ['hdfc', 'sbi', 'icici', 'axis', 'kotak'].includes(h[0].bank) ? h[0].bank : 'other'; changed = true; }
  if (changed) { prune(); paintQ(); }
}

// Score every card against the answers. Only what the bank states is used; eligibility is never guessed.
const PRIMARY = { shopping: ['shopping', 'cashback'], food: ['dining & entertainment', 'cashback'], fuel: ['fuel'], travel: ['travel', 'premium'], everyday: ['upi & everyday', 'cashback', 'rewards'] };
const WORDS = { shopping: /amazon|flipkart|myntra|online|shopping/, food: /swiggy|zomato|dining|food|restaurant/, fuel: /fuel|indianoil|bpcl|hpcl|petrol/,
  travel: /lounge|air|miles|travel|hotel|flight|forex/, everyday: /upi|bill|utility|grocer|everyday/ };
const LABEL = { shopping: 'online shopping', food: 'food delivery and dining', fuel: 'fuel', travel: 'travel', everyday: 'UPI and bills' };
// Brand, pump and loyalty answers point at co-branded cards, matched on the card's name or its stated rewards.
const BRAND = { amazon: /amazon/, flipkart: /flipkart/, swiggy: /swiggy/, tataneu: /tata neu|bigbasket/, phonepe: /phonepe/, gpay: /google pay/,
  airtel: /airtel/, irctc: /irctc/, iocl: /indianoil|indian oil/, bpcl: /bpcl|bharat petroleum/, hpcl: /hpcl|hindustan petroleum/,
  indigo: /indigo/, spicejet: /spicejet/, marriott: /marriott|bonvoy/ };
const BRANDL = { amazon: 'Amazon', flipkart: 'Flipkart', swiggy: 'Swiggy', tataneu: 'Tata Neu and BigBasket', phonepe: 'PhonePe', gpay: 'Google Pay',
  airtel: 'Airtel', irctc: 'IRCTC', iocl: 'IndianOil pumps', bpcl: 'BPCL pumps', hpcl: 'HP pumps', indigo: 'IndiGo', spicejet: 'SpiceJet', marriott: 'Marriott hotels' };
const BANKL = { hdfc: 'HDFC Bank', sbi: 'SBI', icici: 'ICICI Bank', axis: 'Axis Bank', kotak: 'Kotak' };
const CASHY = /statement|cash|amazon pay|payzapp|wallet/i;
// A card issued against a fixed deposit: the usual way in with no credit history (only where the bank says so).
const SECURED = (c) => /secured/i.test(c.name) || /secured card|against (a |your )?fixed deposit|fd[- ]backed/i.test(text(c));

// Score every card against the answers. Only what the bank states is used; eligibility is never guessed.
// Each reason shown to the customer names the question that produced it, so a pick can be audited back to answers.
function shortlist() {
  const HELD = new Set(held().map((c) => c.id));
  const yearly = A.monthly ? +A.monthly * 12 : null;
  const scored = [];
  for (const c of CARDS) {
    const t = text(c), nm = c.name.toLowerCase(), fee = c.annual_fee_inr ?? 0, why = [], rv = c.reward_value || {};
    let s = 0, fit = false;
    if (c.unconfirmed) continue;                                   // never recommend a card we can't confirm is still sold
    if (HELD.has(c.id)) continue;                                  // or one they told Aparna they already have
    if (c.invite_only && (A.fee !== 'premium' || A.have === 'first')) continue;
    // A2 / A2b / B2: a co-brand match is the strongest signal we have
    for (const k of ['brand', 'pump', 'loyal']) {
      const v = A[k]; if (!v || !BRAND[v]) continue;
      if (BRAND[v].test(nm)) { s += 7; fit = true; why.push(`Made for ${BRANDL[v]}: extra rewards there`); }
      else if (BRAND[v].test(t)) { s += 3; fit = true; why.push(`Extra rewards on ${BRANDL[v]}`); }
    }
    // A1: the main spending category
    if (A.spend) {
      const cats = PRIMARY[A.spend]; let m = 0;
      if (c.category === cats[0]) { m += 4; why.push(`Built for ${LABEL[A.spend]}`); }
      else if (cats.includes(c.category)) m += 2;
      if (WORDS[A.spend].test(t)) { m += 2; if (!why.length) why.push(`Rewards ${LABEL[A.spend]}`); }
      s += m; if (m) fit = true;
      if (!fit && !(A.have === 'first' && SECURED(c))) continue;   // a first-timer still sees the FD-backed route
    }
    // C1: the yearly fee
    const waived = c.fee_waiver_spend_inr && yearly && yearly >= c.fee_waiver_spend_inr;
    if (A.fee === 'free') {
      if (fee > 0 && !waived) continue;
      why.push(fee === 0 ? 'No annual fee' : `Fee ${rs(fee)} waived at your spend (about ${amt(yearly)} a year)`);
      s += fee === 0 ? 2 : 1;
    } else if (A.fee === 'payback') {
      if (fee > 5000) continue;
      if (waived) { s += 2; why.push(`Fee ${rs(fee)} waived at your spend`); }
      else if (fee === 0) { s += 1; why.push('No annual fee'); }
      else s += fee <= 1000 ? 1 : 0;
    } else if (A.fee === 'premium') {
      if (fee >= 2500 || /lounge/.test(t)) s += 2; else s -= 1;
      if (fee >= 10000) why.push('Premium card with top-tier perks');
    }
    // A3: what the rewards are worth to this person in a year, after the fee (base rate only, so it's a floor)
    if (yearly && rv.base_pct) {
      const back = Math.round(yearly * rv.base_pct / 100), net = back - (waived ? 0 : fee);
      s += Math.max(-3, Math.min(4, net / 1500));
      if (back >= 500) why.push(`About ${rs(back)} a year from the base rate alone${!waived && fee ? `, before the ${rs(fee)} fee` : ''}; bonus categories add more`);
    }
    // B1 / B3: travel
    if (A.travel === 'abroad') { if (/international|forex|global|foreign/.test(t) || c.forex_markup_pct != null) { s += 2; why.push('Perks for travel abroad'); } }
    else if (A.travel === 'india') { if (/lounge/.test(t) || c.lounges) { s += 1; why.push('Airport lounge access'); } }
    else if (A.travel === 'rarely' && c.category === 'travel' && !fit) s -= 3;
    if (A.forex === 'yes') { if (c.forex_markup_pct != null && c.forex_markup_pct <= 2) { s += 3; why.push(`Low forex markup: ${c.forex_markup_pct}%`); } else if (/low forex|zero forex|forex/.test(t)) s += 1; }
    // A4: UPI needs a RuPay card
    // Our data marks UPI (RuPay) reliably only where the bank says so, so this boosts rather than filters out.
    if (A.upi === 'yes') { if (c.upi || /rupay|\bupi\b/.test(t) || /google pay flex/.test(nm)) { s += 3; why.push('Works on UPI (RuPay)'); } }
    // C2: cashback or points
    if (A.style === 'cash') { if (rv.base_via && CASHY.test(rv.base_via)) { s += 1.5; why.push('Simple cashback, no points to manage'); } else if (!rv.base_pct) s -= 1; }
    else if (A.style === 'points') { if (/miles|points|edge|neucoins|reward points/.test(t)) s += 1; }
    // D1: first card, or one more
    // A first card should be cheap, simple and realistic to get: never an expensive one, lifetime-free first.
    if (A.have === 'first') {
      if (fee > 2500 && !waived) s -= 4;
      else if (fee === 0) { s += 2; why.push('No annual fee: nothing to lose while you build your credit history'); }
      else if (fee <= 1000) { s += 1; why.push('Low fee for a first card'); }
      if (SECURED(c)) { s += 2.5; why.push('Issued against a fixed deposit: the easiest way in with no credit history'); }
      if (!A.style && rv.base_via && CASHY.test(rv.base_via)) s += 0.5;   // simple cashback suits a first card
    }
    else if (A.have && A.have === c.bank) s -= 0.5;                // a second card from another bank spreads your options
    // D2: a tie-breaker only, never a push
    if (A.salary && A.salary === c.bank) {
      if (A.have === 'first') { s += 1.75; why.push(`Your salary bank, ${BANKL[c.bank]}: usually the easiest place to get a first card`); }
      else { s += 0.75; why.push(`You already bank with ${BANKL[c.bank]}, which can make applying simpler`); }
    }
    scored.push({ c, s, why: [...new Set(why)].slice(0, 4) });
  }
  scored.sort((a, b) => b.s - a.s || (a.c.annual_fee_inr ?? 0) - (b.c.annual_fee_inr ?? 0));
  const top = []; const perBank = {};
  for (const x of scored) { if (top.length >= 6) break; if ((perBank[x.c.bank] = (perBank[x.c.bank] || 0) + 1) > 2) continue; top.push(x); }
  return { pool: scored.length, top };
}

// A one-line playback of the answers, so the customer can catch a mistake before the result.
function recap() {
  const L = (k) => { const q = Q.find((x) => x.k === k), o = q && q.opts.find((x) => x[0] === A[k]); return o ? o[1] : null; };
  const bits = [];
  if (A.spend) bits.push('mostly ' + LABEL[A.spend]);
  if (A.brand && A.brand !== 'none') bits.push('you use ' + L('brand') + ' a lot');
  if (A.pump && A.pump !== 'any') bits.push('you fill up at ' + L('pump'));
  if (A.monthly) bits.push(L('monthly').replace('Under ', 'under ').replace('Above ', 'over ') + ' a month on cards');
  if (A.fee) bits.push({ free: 'no yearly fee', payback: 'a fee is fine if it pays for itself', premium: 'happy to pay for premium perks' }[A.fee]);
  if (A.travel && A.travel !== 'rarely') bits.push(A.travel === 'abroad' ? 'you fly abroad too' : 'you fly within India');
  if (A.loyal && A.loyal !== 'none') bits.push('you stick with ' + L('loyal'));
  if (A.upi === 'yes') bits.push('it must work on UPI');
  if (A.style && A.style !== 'either') bits.push(A.style === 'cash' ? 'simple cashback' : 'points and miles are fine');
  if (A.have) bits.push(A.have === 'first' ? 'this is your first card' : 'you already have a card');
  return bits.length ? 'So: ' + bits.join(', ') + '.' : '';
}

function showShortlist(thenTalk) {
  const { pool, top } = shortlist();
  const hi = HI();
  const fd = CARDS.find((c) => !c.unconfirmed && SECURED(c));
  // First-timers get the three rules that matter and the honest route in with no credit history. We never predict approval.
  const tips = A.have === 'first' ? `<div class="first-tips"><b>Your first credit card: three things that matter</b><ul>
      <li>Pay the <b>full</b> bill by the due date every month. Unpaid amounts usually cost around 3–4% a month.</li>
      <li>Using it well builds your credit score from the first month, which helps with loans later.</li>
      <li>The bank decides approval. The easiest routes are usually your salary bank${fd ? `, or a card against a fixed deposit such as the <a href="${esc(fd.source_url)}" target="_blank" rel="noopener">${esc(fd.name)}</a>` : ''}.</li></ul></div>` : '';
  $('sl-body').innerHTML = top.length ? tips + `<p class="lede-s">${pool} of ${CARDS.length} cards fit what you told us. ${pool > top.length ? `Here are the ${top.length} strongest, with at most 2 from any one bank.` : ''}</p>
    <div class="sl-grid">${top.map((x, i) => `<article class="sl"><span class="rank">${i === 0 ? 'Top match' : '#' + (i + 1)}</span><span class="bk">${esc(x.c.bank_name)}</span><h3>${esc(x.c.name)}</h3>
      <p class="fee">${feeTxt(x.c.annual_fee_inr)}${x.c.annual_fee_inr ? ' a year' : ' · no annual fee'}${x.c.fee_waiver_spend_inr ? ` · waived on ${amt(x.c.fee_waiver_spend_inr)}` : ''}</p>
      <p class="whyh">Why it fits you</p><ul>${(x.why.length ? x.why : ['Matches your answers']).map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
      <label><input type="checkbox" class="sl-pick" value="${x.c.id}"${i < 2 ? ' checked' : ''}> Compare</label>
      <a href="${esc(x.c.source_url)}" target="_blank" rel="noopener">View on bank site ↗</a></article>`).join('')}</div>
    <div id="sl-cmp"></div>`
    : `<p>No card on Card Compare fits all of that. Try relaxing the fee or the must-have.</p>`;
  $('sl').hidden = false; document.body.classList.add('modal');
  paintSlCompare();
  if (thenTalk && top.length) talkShortlist(top);
}
function paintSlCompare() {
  const ids = [...document.querySelectorAll('.sl-pick:checked')].map((i) => i.value).slice(0, 3);
  const set = ids.map((id) => CARDS.find((c) => c.id === id));
  $('sl-cmp').innerHTML = set.length >= 2 ? '<h3 class="h3">Side by side</h3>' + table(set) : '<p class="note">Tick 2 or 3 cards to compare them side by side.</p>';
}
document.addEventListener('change', (e) => { if (e.target.classList.contains('sl-pick')) { if ([...document.querySelectorAll('.sl-pick:checked')].length > 3) e.target.checked = false; paintSlCompare(); } });
$('sl-close').addEventListener('click', () => { $('sl').hidden = true; document.body.classList.remove('modal'); });
$('sl-talk').addEventListener('click', () => { const { top } = shortlist(); if (top.length && !inCall()) talkShortlist(top); });
// "Book a callback": a short voice call where Aparna takes consent, name, mobile and a time. Booking by voice keeps one
// record of every lead, in Sarvam's call log (read by /cardcompare/leads); the page itself never stores a phone number.
$('sl-callback').addEventListener('click', () => {
  if (inCall()) return;
  const { top } = shortlist(), hi = HI(), first = top[0] && top[0].c;
  startCall({ agent: 'compare', persona: 'Aparna', lang: lang(), fine: FINE,
    vars: { entry_source: 'callback', answers: answersText(), card_in_view: first ? `${first.name} (${first.bank_name})` : 'none', shortlist: top.map((x, i) => `${i + 1}. ${facts(x.c)}`).join(' | ') },
    greet: hi ? 'ज़रूर, मैं कॉलबैक बुक कर देती हूँ। Card Compare की टीम से कोई आपको सुबह 10 से शाम 7 के बीच कॉल करेगा। बता दूँ, यह कॉल रिकॉर्ड हो रही है ताकि आपकी रिक्वेस्ट आगे बढ़ सके। क्या मैं आपका नाम और मोबाइल नंबर ले लूँ?'
      : "Sure, I'll book a callback. Someone from the Card Compare team will call you between 10 am and 7 pm. Just so you know, this call is recorded so we can process your request. May I take your name and mobile number?" });
});

function tapped() {
  return QS().filter((q) => A[q.k]).map((q) => q.id + ' ' + q.q.replace('?', '') + ': ' + q.opts.find((o) => o[0] === A[q.k])[1]).join('; ');
}
// What every call is given: the answers, the cards they already hold, and the caller's own words so far.
function answersText() {
  const h = held(), own = said.filter((x) => x.r === 'user').map((x) => x.t);
  let out = tapped() || 'none yet';
  if (h.length) out += ' || ALREADY HOLDS (never recommend these; suggest what adds to them): ' + h.map((c) => c.name).join('; ');
  if (own.length) {
    let words = own.map((t) => '"' + t + '"').join(' ');
    if (words.length > 1800) words = '...' + words.slice(-1800);
    out += ' || THE CALLER\'S OWN WORDS SO FAR (this same conversation; use them, never say you cannot see them): ' + words;
  }
  return out;
}
function talkShortlist(top) {
  const first = top[0].c, hi = HI(), h = held().map((c) => c.name);
  const left = !h.length ? '' : hi ? `आपने बताया कि आपके पास ${h.join(' और ')} पहले से है, इसलिए वो मैंने छोड़ दिए हैं। ` : `You told me you already have the ${h.join(' and the ')}, so I've left those out. `;
  startCall({ agent: 'compare', persona: 'Aparna', lang: lang(), fine: FINE,
    vars: { entry_source: 'shortlist', answers: answersText(), shortlist: top.map((x, i) => `${i + 1}. ${facts(x.c)}. Why it fits: ${x.why.join(', ') || 'matches the answers'}`).join(' | ') },
    greet: hi ? left + `आपकी बातों के हिसाब से मैंने ${top.length} कार्ड आपकी स्क्रीन पर रखे हैं। सबसे अच्छा मेल ${first.name} है। क्या मैं बताऊँ यह आपके लिए क्यों सही है, या पहले टॉप दो की तुलना करें?`
      : left + `Based on what you told me, I've put ${top.length} cards on your screen. The top match is the ${first.name}. Shall I tell you why it fits you, or compare the top two first?` });
}

// Aparna's interview (call 1). The page follows along and fills the answers; when she says the hand-off line, or the
// caller presses Show my shortlist, call 1 ends and call 2 starts with the shortlist.
let interviewing = false;
const HANDOFF = /shortlist on your screen|शॉर्टलिस्ट (आपकी )?स्क्रीन/i;
async function handoff() {
  if (!interviewing) return; interviewing = false;
  await endCall({ handover: true });
  showShortlist(true);
}
$('b-talk').addEventListener('click', () => {
  if (inCall()) return;
  interviewing = true;
  const hi = HI();
  startCall({ agent: 'compare', persona: 'Aparna', lang: lang(), fine: FINE,
    vars: { entry_source: 'find', answers: answersText() },
    greet: A.have === 'first' ? (hi
        ? `नमस्ते, मैं अपर्णा हूँ, आपकी AI कार्ड गाइड। पहला क्रेडिट कार्ड, बढ़िया! मैं कुछ छोटे सवाल पूछूँगी, फिर बताऊँगी कि कौन सा कार्ड शुरुआत के लिए आसान है और आपको सबसे ज़्यादा बचत देगा। रास्ते में क्रेडिट कार्ड की ज़रूरी बातें भी समझा दूँगी। पहला सवाल: आपका ज़्यादा ख़र्च कहाँ होता है: ऑनलाइन शॉपिंग, खाना, पेट्रोल, ट्रैवल, या UPI और बिल?`
        : `Hi, I'm Aparna, your AI card guide. Your first credit card, nice! I'll ask a few quick questions, then show you which card is easy to start with and saves you the most, and I'll explain the few things that matter with a first card along the way. First, where does most of your money go: online shopping, food, fuel, travel, or UPI and bills?`)
      : hi ? `नमस्ते, मैं अपर्णा हूँ, Card Compare पर आपकी AI कार्ड गाइड। हमारे बारे में: हम बैंक नहीं हैं। हमने हर कार्ड की फ़ीस और रिवॉर्ड्स सीधे बैंक की वेबसाइट से पढ़े हैं। मैं आपके ख़र्च के बारे में कुछ छोटे सवाल पूछूँगी, फिर बताऊँगी कि कौन सा कार्ड आपको सबसे ज़्यादा पैसे वापस देगा, रुपयों में। बस दो मिनट लगेंगे। पहला सवाल: आपका ज़्यादा ख़र्च कहाँ होता है: ऑनलाइन शॉपिंग, खाना, पेट्रोल, ट्रैवल, या UPI और बिल?`
      : `Hi, I'm Aparna, your AI card guide here on Card Compare. Quick bit about us: we're not a bank. We've read the fees and rewards of every card here straight from each bank's own website, so you don't have to. I'll ask a few quick questions about how you spend, then tell you which card puts the most money back in your pocket, in rupees, not jargon. It takes about two minutes. First, where does most of your money go: online shopping, food, fuel, travel, or UPI and bills?`,
    onTranscript: (role, line) => { if (role === 'user') hear(line); else { remember('bot', line); heardAparna(line); if (HANDOFF.test(line)) setTimeout(handoff, 2500); } },
    onEnd: () => { if (interviewing) { interviewing = false; if (Object.keys(A).length >= 3) showShortlist(false); } } });
});
// The click is the browser's required gesture, so Aparna can start talking the moment the shortlist opens.
$('b-show').addEventListener('click', () => { if (interviewing) handoff(); else showShortlist(true); });
function forget() { A = {}; said = []; asked = null; try { sessionStorage.removeItem('cc_said'); } catch (e) { /* ignore */ } paintQ(); }
$('b-reset').addEventListener('click', forget);

// For testing the interview without a microphone: ccHear("mostly petrol, about 15 hazaar a month")
window.ccHear = hear;
// "Getting your first credit card?" on the home page: start Help me choose with the first-card answer already set.
window.ccFirstCard = () => { A.have = 'first'; prune(); paintQ(); };
window.ccAparna = (line) => { remember('bot', line); heardAparna(line); };

// After a refresh, bring back the answers given so far (done last, once everything above is defined).
if (Object.keys(savedA).length) { A = savedA; prune(); paintQ(); }

// What Aparna's chat (chat.js) needs from this journey: the questions, the answers so far, the shortlist.
window.ccFind = {
  Q, answers: () => A, set: (k, v) => { A[k] = v; prune(); paintQ(); }, hear, shortlist, showShortlist, answersText,
  next: () => QS().find((q) => !A[q.k]) || null, done: () => QS().every((q) => A[q.k]), recap,
  shortlistVar: (top) => top.map((x, i) => `${i + 1}. ${facts(x.c)}. Why it fits: ${x.why.join(', ') || 'matches the answers'}`).join(' | '),
  reset: forget, held
};
