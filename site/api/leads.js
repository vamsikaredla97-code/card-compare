// CRM feed: reads the agent's recent conversations from Sarvam's Analytics API and returns
// one lead per call, built from the output variables the agent fills in after each call.
//
// The CRM sits behind a mock login, so this endpoint is effectively public. It therefore
// returns MASKED data only: first name + initial, last 4 digits of the mobile, no transcript,
// no caller contact. Sarvam's docs flag this data as personal; we never pass the raw values on.
const ORG = '01a27b51-040c-75f2-8996-6869a7cd893f';
const WORKSPACE = '01a27b51-0411-7351-9fd5-83ff2cb37ca5';
// Which agent's calls to read: ?agent=compare gives Card Compare's Aparna; default is Kosha's inbound agent.
// An allow-list, so the endpoint can never be pointed at any other agent.
const AGENTS = { kosha: 'kosha-card--ebadf77f-a6f4', compare: 'card-compar-8c831198-fdce' };
const base = (agent) => `https://apps.sarvam.ai/api/analytics/v1/${ORG}/${WORKSPACE}/${agent}/interactions`;

const DAYS = 30;

function maskName(name) {
  if (!name || typeof name !== 'string') return null;
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return null;
  const first = parts[0][0].toUpperCase() + parts[0].slice(1).toLowerCase();
  return parts.length > 1 ? `${first} ${parts[parts.length - 1][0].toUpperCase()}.` : first;
}

function maskMobile(mobile) {
  const digits = String(mobile || '').replace(/\D/g, '');
  return digits.length >= 4 ? '••••••' + digits.slice(-4) : null;
}

function clean(value) {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s && !['null', 'none', 'n/a', 'na', 'unknown'].includes(s.toLowerCase()) ? s : null;
}

// Free-text fields (summary, objection, callback time, city) are written by the agent and can
// contain a phone number or the caller's full name, so scrub those before they leave the server.
function scrubber(fullName) {
  const words = String(fullName || '').split(/\s+/).filter((w) => w.length > 1)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const nameRe = words.length ? new RegExp(`\\b(${words.join('|')})\\b`, 'gi') : null;
  return (text) => {
    if (!text) return text;
    let out = text.replace(/\+?\d[\d\s-]{6,}\d/g, '[number]');
    if (nameRe) out = out.replace(nameRe, (m, w) => w[0].toUpperCase() + '.');
    return out;
  };
}

function utc(s) {
  if (!s) return null;
  return /([zZ]|[+-]\d\d:?\d\d)$/.test(s) ? s : s + 'Z';
}

function toLead(item) {
  const v = item.agent_variables || {};
  const scrub = scrubber(clean(v.lead_name));
  return {
    id: item.interaction_id,
    at: utc(item.start_datetime),
    duration: Math.round(item.duration_in_seconds || 0),
    language: clean(item.language_name),
    outcome: clean(v.call_disposition) || 'no_outcome',
    goal: item.goal_overall_status || null,
    card: clean(v.card_of_interest) || clean(v.recommended_card),
    held: scrub(clean(v.cards_held)),        // Card Compare: cards the caller already has
    bank: clean(v.salary_bank),              // Card Compare: where their salary account is
    need: scrub(clean(v.main_need)),         // Card Compare: what they want from a card, in a few words
    name: maskName(clean(v.lead_name)),
    mobile: maskMobile(v.lead_mobile),
    city: scrub(clean(v.lead_city)),
    callback: scrub(clean(v.callback_time)),
    objection: scrub(clean(v.main_objection)),
    summary: scrub(clean(v.call_summary)),
    test: Number(item.is_debug_call) === 1 || item.is_debug_call === true,
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
  const which = String(req.query.agent || 'kosha');
  if (!AGENTS[which]) return res.status(400).json({ error: 'unknown agent' });
  if (!process.env.SARVAM_API_KEY) {
    return res.status(500).json({ error: 'SARVAM_API_KEY is not set on the server' });
  }

  const end = new Date();
  const start = new Date(end.getTime() - DAYS * 24 * 3600 * 1000);
  const qs = new URLSearchParams({
    start_datetime: start.toISOString(),
    end_datetime: end.toISOString(),
    sort_by: 'start_datetime',
    sort_order: 'desc',
    limit: '200',
  });

  try {
    const upstream = await fetch(`${base(AGENTS[which])}?${qs}`, {
      headers: { 'X-API-Key': process.env.SARVAM_API_KEY },
    });
    if (!upstream.ok) {
      console.error('analytics error', upstream.status, (await upstream.text()).slice(0, 300));
      return res.status(502).json({ error: `call analytics unavailable (${upstream.status})` });
    }
    const data = await upstream.json();
    const leads = (data.items || []).map(toLead);
    res.setHeader('Cache-Control', 's-maxage=30');
    return res.status(200).json({ agent: which, total: data.total ?? leads.length, days: DAYS, leads });
  } catch (err) {
    console.error('analytics fetch failed', err);
    return res.status(502).json({ error: 'call analytics unreachable' });
  }
}
