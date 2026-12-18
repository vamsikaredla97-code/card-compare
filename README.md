# Card Compare

A credit-card marketplace with a voice advisor, Aparna, built on Sarvam Voice Agents.
114 cards from HDFC Bank, SBI Card, ICICI Bank, Axis Bank and Kotak, each figure read on the bank's own website.
Demo only: not a bank, not affiliated with any bank.

- `site/`: the website (Vercel root). `index.html` is the marketplace; `call.js` runs the browser voice call; `api/sarvam.js` adds the Sarvam key server-side.
- `data/marketplace.json`: the single source for the page and the agent. Rebuild with
  `python3 scripts/parse_bank_listings.py && python3 scripts/build_marketplace.py && python3 scripts/build_compare_kb.py`
- `sarvam/`: Aparna's instructions and knowledge base, pasted into the Sarvam agent.
- `research/raw/`: saved bank pages (not committed).
