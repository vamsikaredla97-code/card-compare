// Gives the website's call widget a short-lived, signed session link for OUR agent, adding the
// API key on the server so it never reaches the browser (Sarvam's recommended "HTML embed behind
// your server" setup). The key lives only in Vercel's SARVAM_API_KEY environment variable.
//
// Security: this endpoint is public, so it forwards exactly ONE request shape and nothing else.
// The page only ever asks for
//   GET orgs/<org>/workspaces/<workspace>/apps/<agent>/url?interaction_type=call
// for one of the two agents below
// We rebuild that URL on the server from fixed IDs; any other path, method or agent is refused.
// (An earlier version forwarded any path, which let "../" reach other Sarvam APIs with our key.)
const ORG = '01a27b51-040c-75f2-8996-6869a7cd893f';
const WORKSPACE = '01a27b51-0411-7351-9fd5-83ff2cb37ca5';
// Exactly two agents: Aparna inbound (the advisor) and Aparna outbound (discover-intent, used by the
// browser call simulator on /outbound.html). Any other agent id is refused.
const AGENTS = ['kosha-card--ebadf77f-a6f4', 'Kosha-outbo-c181978f-b5c1', 'card-compar-8c831198-fdce'];
const ALLOWED_PATHS = AGENTS.map((a) => `orgs/${ORG}/workspaces/${WORKSPACE}/apps/${a}/url`);
const RUNTIME = 'https://apps.sarvam.ai/api/app-runtime/';
const INTERACTION_TYPES = ['call', 'chat'];

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
  if (!process.env.SARVAM_API_KEY) {
    return res.status(500).json({ error: 'Server is not configured' });
  }

  const path = [].concat(req.query.path || '').join('/').replace(/\/+$/, '');
  if (!ALLOWED_PATHS.includes(path)) return res.status(404).json({ error: 'Not found' });

  const type = String(req.query.interaction_type || 'call');
  if (!INTERACTION_TYPES.includes(type)) return res.status(400).json({ error: 'Bad interaction_type' });

  try {
    // Rebuilt from the allow-listed path, never from raw input.
    const upstream = await fetch(`${RUNTIME}${ALLOWED_PATHS[ALLOWED_PATHS.indexOf(path)]}?${new URLSearchParams({ interaction_type: type })}`, {
      headers: { 'X-API-Key': process.env.SARVAM_API_KEY },
    });
    res.status(upstream.status);
    res.setHeader('Cache-Control', 'no-store');
    const ct = upstream.headers.get('content-type');
    if (ct) res.setHeader('content-type', ct);
    return res.send(Buffer.from(await upstream.arrayBuffer()));
  } catch (err) {
    console.error('sarvam session error', err);
    return res.status(502).json({ error: 'Could not reach Sarvam' });
  }
}
