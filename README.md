# Card Compare · Aparna, a voice agent for credit cards

A real-time voice agent that helps people in India choose a credit card, built on **Sarvam Voice Agents**.
Aparna interviews the caller, pitches cards from 93 real cards (HDFC Bank, SBI Card, ICICI Bank, Axis Bank, Kotak),
explains fees and rewards, handles objections, and captures intent to apply or a callback, which lands on a staff dashboard.
Demo only: Card Compare is not a bank and is not affiliated with any bank. Every card figure was read on the bank's own website.

## Links

| What | Where |
|---|---|
| Web app (talk to Aparna) | https://kosha-card-advisor.vercel.app/cardcompare |
| Staff leads dashboard | https://kosha-card-advisor.vercel.app/cardcompare/leads (demo sign-in) |
| Architecture and models | https://kosha-card-advisor.vercel.app/cardcompare/architecture (source: `site/architecture.html`) |

## How the brief is met

| The brief asks | How Aparna does it | Where |
|---|---|---|
| Real-time voice agent on a web app anyone can open | Tap to talk on the home page; English, Hindi and Hinglish | `site/call.js`, `site/api/sarvam.js` |
| Pitch a card for the customer's needs and profile | Short interview (spend, brands, monthly spend, fee, travel, UPI, first card or not, salary bank), then a ranked shortlist with the reason for each card | `site/flows.js`, `sarvam/instructions.txt` |
| Explain features, fees, rewards, eligibility | Fees and rewards card by card; eligibility from the common rules across the five banks (age, income, documents, credit score, secured cards), each from the bank's own site. Never promises approval | `sarvam/knowledge-base.md`, `sarvam/eligibility.md` |
| Handle common objections | Fee too high, debt, credit score, scams, "which is better" | `sarvam/instructions.txt` (Step 4) |
| Capture interest to apply or book a callback | Consent and recording notice, name, 10-digit mobile read back, time between 10 am and 7 pm; "going to apply" and "do not call" recorded. Sarvam fills 9 call fields after each call; the dashboard reads them | `sarvam/instructions.txt` (LEADS), `site/api/leads.js`, `site/leads.html` |
| FAQ knowledge base on the card products | Card-by-card facts for 93 cards plus an eligibility Q&A, attached to the agent in Sarvam | `sarvam/knowledge-base.md` |

## Which model does what

| Job | Model | Notes |
|---|---|---|
| Hear the caller | Sarvam speech-to-text (Saaras family) | Chosen and managed by Sarvam Voice Agents; built for Indian accents and code-mixing |
| Think and reply | Sarvam LLM, temperature "Compliant" | Managed by the platform; follows `sarvam/instructions.txt` and searches the knowledge base |
| Speak | Sarvam Bulbul text-to-speech, voice "Maya" | Switches language when the caller does |
| Extract the lead | Sarvam output variables | Outcome, name, mobile, callback time, card of interest, cards held, salary bank, need, summary |
| Rank cards on screen | Our own rules in the browser (no model) | Every reason shown traces back to an answer |

## Repo

- `site/`: the web app. `index.html` marketplace and home; `flows.js` interview, matching and memory; `chat.js` typed chat; `call.js` browser voice call; `leads.html` staff dashboard; `architecture.html` the diagram.
- `site/api/`: two Vercel functions. `sarvam.js` adds the Sarvam key on the server, for Aparna only. `leads.js` reads call reports from Sarvam Analytics and masks names and numbers. Both need `SARVAM_API_KEY` in Vercel; no key is in this repo.
- `sarvam/`: Aparna's instructions and knowledge base, as configured in Sarvam.
- `data/`: the card data, each card with its bank link and the date it was read. Rebuild with
  `python3 scripts/parse_bank_listings.py && python3 scripts/build_marketplace.py && python3 scripts/build_compare_kb.py`.
- `scripts/publish_site.sh`: copies `site/` to the hosting project, which serves it at `/cardcompare`.
- Not committed: saved bank pages (`research/raw/`), test runs, build output.
