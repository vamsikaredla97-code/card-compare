# Card Compare

A credit-card marketplace with a voice advisor, Aparna, built on Sarvam Voice Agents.
93 cards from HDFC Bank, SBI Card, ICICI Bank, Axis Bank and Kotak, each figure read on the bank's own website.
Demo only: not a bank, not affiliated with any bank.

- Live: https://kosha-card-advisor.vercel.app/cardcompare · staff leads: `/cardcompare/leads` · how it works: `/cardcompare/architecture`
- `site/`: the website (Vercel root). `index.html` is the marketplace; `flows.js` the interview, matching and memory; `call.js` the browser voice call.
- `site/leads.html`: staff leads dashboard (demo sign-in): callbacks booked, going to apply, card of interest, cards held, salary bank, status and notes.
- `site/architecture.html`: the architecture diagram, from customer to Aparna to the dashboard.
- `site/api/sarvam.js`: adds the Sarvam key server-side, for allow-listed agents only. `site/api/leads.js`: reads each call's report from Sarvam Analytics and masks names and numbers. Both need `SARVAM_API_KEY` set in Vercel; no key is in this repo.
- Published today through the Kosha site: `scripts/export_to_kosha.sh` copies `site/` into it.
- `data/marketplace.json`: the single source for the page and the agent. Rebuild with
  `python3 scripts/parse_bank_listings.py && python3 scripts/build_marketplace.py && python3 scripts/build_compare_kb.py`
- `sarvam/`: Aparna's instructions and knowledge base, pasted into the Sarvam agent.
- `research/raw/`: saved bank pages (not committed).
