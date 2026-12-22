// Starts a live voice call with a Sarvam agent from the browser, with captions, mute and end.
// Used by Card Compare (index.html) to talk to Aparna.
//
// It uses Sarvam's conversation SDK, the same library inside Sarvam's <sarvam-widget>, because the
// SDK's start message can carry agent variables, a first line and a language (the widget can't).
// The API key never reaches the browser: the SDK asks /api/sarvam for a short-lived signed session
// link, and that server function adds the key (see site/api/sarvam.js).
import { createConversation, BrowserAudioInterface, InteractionType } from 'https://esm.sh/sarvam-conv-ai-sdk@0.0.40/browser';

const ORG = '01a27b51-040c-75f2-8996-6869a7cd893f';
const WORKSPACE = '01a27b51-0411-7351-9fd5-83ff2cb37ca5';
// Aparna's Sarvam agent id (card-compare-aparna, created 18 Dec 2026).
export const AGENTS = { compare: 'card-compar-8c831198-fdce' };
const HINDI_NAME = { Aparna: 'अपर्णा' };

let uid = localStorage.getItem('cc_uid');
if (!uid) { uid = 'web-' + Math.random().toString(36).slice(2, 10); localStorage.setItem('cc_uid', uid); }

const CSS = `
#kcall { position: fixed; right: 24px; bottom: 24px; width: min(420px, calc(100vw - 48px)); z-index: 40;
  background: var(--surface, #fff); color: var(--ink, #131315); border: 1px solid var(--line, #d6d6d6);
  box-shadow: 0 16px 48px rgba(19,19,21,.16); font: 400 14px/1.65 var(--font, system-ui, sans-serif); }
#kcall[hidden] { display: none; }
#kcall .h { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; border-bottom: 1px solid var(--line, #d6d6d6); }
#kcall .h b { font-weight: 500; font-size: 16px; }
#kcall .dot { width: 8px; height: 8px; border-radius: 50%; background: #999; display: inline-block; margin-right: 8px; }
#kcall .dot.live { background: var(--good, #15803d); box-shadow: 0 0 0 4px rgba(21,128,61,.16); }
#kcall .m { color: var(--muted, #66666b); font-size: 14px; }
#kcall .caps { height: 260px; overflow-y: auto; padding: 16px; display: flex; flex-direction: column; gap: 8px; background: var(--bg, #f0f0f0); }
#kcall .cap { padding: 8px 12px; max-width: 88%; }
#kcall .cap.bot { background: var(--accent-soft, #e8f0ff); border-left: 2px solid var(--accent, #1e74ff); }
#kcall .cap.user { background: var(--surface, #fff); border: 1px solid var(--line, #d6d6d6); margin-left: auto; }
#kcall .f { display: flex; gap: 8px; justify-content: space-between; align-items: center; padding: 12px 16px; border-top: 1px solid var(--line, #d6d6d6); }
#kcall button { border: 1px solid var(--ink, #131315); background: transparent; color: inherit; padding: 8px 12px; font: 500 14px/1 inherit; cursor: pointer; }
#kcall button.end { background: var(--ink, #131315); color: #fff; }`;

function panel() {
  let el = document.getElementById('kcall');
  if (el) return el;
  const style = document.createElement('style'); style.textContent = CSS; document.head.appendChild(style);
  el = document.createElement('div');
  el.id = 'kcall'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Call');
  el.innerHTML = `<div class="h"><div><span class="dot"></span><b class="who">Aparna</b> <span class="m st">Connecting…</span></div><span class="m tm">0:00</span></div>
    <div class="caps" aria-live="polite"></div>
    <div class="f"><span class="m fine">Recorded so the bank can help you. Never share an OTP or PIN.</span>
    <div style="display:flex;gap:8px"><button type="button" class="mute">Mute</button><button type="button" class="end">End call</button></div></div>`;
  document.body.appendChild(el);
  el.querySelector('.end').addEventListener('click', endCall);
  el.querySelector('.mute').addEventListener('click', () => {
    if (!agent) return;
    muted = !muted; muted ? agent.mute() : agent.unmute();
    el.querySelector('.mute').textContent = muted ? W.unmute : W.mute;
  });
  return el;
}

let agent = null, timer = null, started = 0, muted = false;
// Panel words follow the conversation language; Hindi is shown in Devanagari.
const WORDS = {
  English: { connecting: 'Connecting…', on: 'On call', ended: 'Call ended', mute: 'Mute', unmute: 'Unmute', end: 'End call',
             fine: 'Card Compare is not a bank. Never share an OTP, PIN or card number.', fail: "We sincerely apologise, we're experiencing some difficulty. You're valuable to us: please try again in a moment, and Aparna will take your number so we can call you back right away.", nomic: 'Aparna needs your microphone. Click the icon left of the web address, allow the microphone, then try again.' },
  Hindi:   { connecting: 'जुड़ रहा है…', on: 'कॉल चालू है', ended: 'कॉल समाप्त', mute: 'म्यूट', unmute: 'अनम्यूट', end: 'कॉल समाप्त करें',
             fine: 'Card Compare कोई बैंक नहीं है। OTP, PIN या कार्ड नंबर कभी न बताएँ।', fail: 'हम माफ़ी चाहते हैं, हमें कुछ दिक्कत आ रही है। आप हमारे लिए बहुत मायने रखते हैं: कृपया थोड़ी देर में फिर कोशिश करें, अपर्णा आपका नंबर ले लेंगी ताकि हम आपको तुरंत वापस कॉल कर सकें।', nomic: 'अपर्णा को आपके माइक्रोफ़ोन की ज़रूरत है। वेब पते के बाईं ओर के आइकन से माइक्रोफ़ोन की अनुमति दें, फिर कोशिश करें।' }
};
let W = WORDS.English;
const q = (s) => panel().querySelector(s);
function status(text, live) { q('.st').textContent = text; q('.dot').className = 'dot' + (live ? ' live' : ''); }
function stopTimer() { clearInterval(timer); timer = null; }
// Captions only: speech-to-text marks hesitations in brackets, e.g. "(umm)" or "[ehh]".
// Hide those short bracketed tags so the transcript reads cleanly; the agent still gets the full speech.
function clean(text) {
  return String(text).replace(/[(\[{<]([^()\[\]{}<>]{0,20})[)\]}>]/g, '$1').replace(/\s+([,.;!?])/g, '$1').replace(/^[\s,.;!?-]+/, '').replace(/\s{2,}/g, ' ').trim();
}
let hook = null;   // ctx.onTranscript(role, text): lets the page follow the conversation (it cannot speak into it)
function caption(role, text) {
  if (!text) return;
  if (hook) { try { hook(role === 'user' ? 'user' : 'bot', String(text)); } catch (e) { console.error(e); } }
  if (role === 'user') { text = clean(text); if (!/[\p{L}\p{N}]/u.test(text)) return; }
  if (role === 'user') { text = clean(text); if (!text || !/[\p{L}\p{N}]/u.test(text)) return; }
  const box = q('.caps'), last = box.lastElementChild;
  if (last && last.dataset.role === role && last.dataset.open === '1') { last.textContent = text; }
  else {
    const d = document.createElement('div');
    d.className = 'cap ' + (role === 'user' ? 'user' : 'bot');
    d.dataset.role = role; d.dataset.open = '1'; d.textContent = text;
    if (last) last.dataset.open = '0';
    box.appendChild(d);
  }
  box.scrollTop = box.scrollHeight;
}

// ctx = { agent: 'compare', persona: 'Aparna', vars: {...}, greet: 'first line', lang: 'Hindi' | 'English' }
export async function startCall(ctx) {
  if (agent) return;
  hook = ctx.onTranscript || null;
  const n = document.getElementById('nudge'); if (n) n.hidden = true;   // Aparna's on-page nudge gives way to the call
  const el = panel();
  const who = ctx.persona || 'Aparna';
  W = WORDS[ctx.lang] || WORDS.English; muted = false;
  const hi = ctx.lang === 'Hindi';
  q('.who').textContent = hi ? (HINDI_NAME[who] || who) : who; el.setAttribute('aria-label', 'Call with ' + who);
  q('.mute').textContent = W.mute; q('.end').textContent = W.end; q('.fine').textContent = (ctx.fine && ctx.fine[ctx.lang]) || W.fine;
  if (hi) el.setAttribute('lang', 'hi'); else el.removeAttribute('lang');
  el.hidden = false; q('.caps').innerHTML = ''; status(W.connecting, false); q('.tm').textContent = '0:00';
  if (!AGENTS[ctx.agent || 'compare']) {
    status(hi ? 'जल्द आ रही हैं' : 'Coming soon', false);
    caption('bot', hi ? (HINDI_NAME[who] || who) + ' अभी तैयार की जा रही हैं। तब तक कार्ड्स की तुलना पेज पर करें।' : who + ' is being set up. Until then, compare cards on the page.');
    setTimeout(() => { el.hidden = true; }, 4000); return;
  }
  try {
    const audioInterface = new BrowserAudioInterface(16000);
    const config = {
      user_identifier_type: 'custom', user_identifier: uid,
      org_id: ORG, workspace_id: WORKSPACE, app_id: AGENTS[ctx.agent || 'compare'],
      interaction_type: InteractionType.CALL, input_sample_rate: 16000, output_sample_rate: 22050,
      agent_variables: ctx.vars, initial_bot_message: ctx.greet, initial_language_name: ctx.lang
    };
    agent = await createConversation(config, '', {
      platform: 'browser', audioInterface, baseUrl: '/api/sarvam/',
      eventCallback: async () => {}, audioCallback: async () => {}, textCallback: async () => {},
      transcriptCallback: async (msg) => {
        const text = msg && (msg.content || msg.text || msg.transcript);
        caption((msg && msg.role) === 'user' ? 'user' : 'bot', text);
      }
    });
    const ok = await agent.waitForConnect(8.0);
    if (!ok) throw new Error('Could not connect');
    status(W.on, true); started = Date.now();
    if (ctx.greet) caption('bot', ctx.greet);
    timer = setInterval(() => { const s = Math.floor((Date.now() - started) / 1000); q('.tm').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 1000);
    agent.waitForDisconnect().then(() => { status(W.ended, false); stopTimer(); agent = null; if (ctx.onEnd) ctx.onEnd(); });
  } catch (e) {
    console.error(e); status(/NotAllowed|Permission|NotFoundError: Requested device/i.test(String(e && (e.name + ': ' + e.message))) ? W.nomic : W.fail, false); agent = null; stopTimer();
  }
}

// endCall({ handover: true }) ends this call but keeps the panel open, because the next call starts at once.
export async function endCall(opts) {
  const a = agent; agent = null; hook = null;
  if (a) { try { await a.stop(); } catch (e) { console.error(e); } }
  stopTimer();
  if (opts && opts.handover) return;
  status(W.ended, false);
  setTimeout(() => { if (!agent) panel().hidden = true; }, 1500);
}
export const inCall = () => !!agent;

// A text chat with the same agent (Sarvam's CHAT interaction): the page sends what the customer types
// and gets Aparna's replies back through onText. Returns the live conversation, or throws.
export async function startChat({ vars, greet, lang, onText }) {
  if (!AGENTS.compare) throw new Error('No agent');
  const config = {
    user_identifier_type: 'custom', user_identifier: uid,
    org_id: ORG, workspace_id: WORKSPACE, app_id: AGENTS.compare,
    interaction_type: InteractionType.CHAT,
    agent_variables: vars, initial_bot_message: greet, initial_language_name: lang || 'English'
  };
  const a = await createConversation(config, '', {
    platform: 'browser', baseUrl: '/api/sarvam/',
    eventCallback: async () => {},
    textCallback: async (m) => { const t = m && (m.text || m.content); if (t) onText(String(t)); },
    transcriptCallback: async () => {}
  });
  if (!(await a.waitForConnect(8.0))) throw new Error('Could not connect');
  return a;
}
