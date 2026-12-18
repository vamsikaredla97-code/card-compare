"""Act on data/audit.json (from audit_cards.py) so the site never shows a card the bank has stopped selling.
Three outcomes per card:
  1. Bank clearly says the card has stopped (the notice is about this card: "this credit card is no longer
     available", or the card's own name right before "(Discontinued)" etc.)  -> taken off the site automatically,
     with the bank's words saved in data/card_status.json 'not_on_sale'.
  2. Doubtful (a discontinued notice near the card that might be about another card or a benefit, or the card's
     page is broken)  -> card stays, but is marked 'unconfirmed': the site shows a warning, it is never put in a
     shortlist, and Aparna says so upfront. A person then decides: move it to not_on_sale, or to reviewed_ok.
  3. Nothing found -> any old 'unconfirmed' mark is cleared.
Prints what changed. Run after audit_cards.py; scripts/refresh.sh runs the whole chain.
"""
import json, re, pathlib, datetime, sys
DRY = '--dry-run' in sys.argv  # report what would change; write nothing
root = pathlib.Path(__file__).resolve().parent.parent
today = str(datetime.date.today())
audit = json.load(open(root / 'data/audit.json'))['rows']
st_p = root / 'data/card_status.json'; st = json.load(open(st_p))
st.setdefault('unconfirmed', {}); st.setdefault('reviewed_ok', {})
SELF = re.compile(r"this (?:credit )?card is no longer available|we are currently not accepting new applications|this card (?:has been|is) discontinued", re.I)
def norm(s): return re.sub(r'[^a-z0-9+]+', ' ', s.lower()).strip()
def slug(u): return u.split('?')[0].rstrip('/').split('/')[-1].removesuffix('.html')
removed, doubt, cleared = [], [], []
for r in audit:
    n, ev = r['name'], r['evidence']
    q = ev.get('discontinued', '')
    reasons = []
    if 'says_discontinued' in r['issues'] and n not in st['reviewed_ok']:
        win = norm(q); name = norm(n)
        own_name_first = name and re.search(re.escape(name) + r'.{0,25}(discontinued|no longer|not accepting)', win)
        if SELF.search(q) or own_name_first:
            if not DRY: st['not_on_sale'][slug(r['url'])] = q.strip()[:300]
            removed.append((n, q)); st['unconfirmed'].pop(n, None); continue
        reasons.append(f'The bank\'s page has a discontinued notice near this card that may or may not be about it: "{q.strip()[:200]}"')
    if 'link_broken' in r['issues']: reasons.append(f"The bank's page for this card did not open (HTTP {r['http']}).")
    if reasons:
        if n not in st['unconfirmed']: doubt.append((n, reasons))
        st['unconfirmed'][n] = {'since': st['unconfirmed'].get(n, {}).get('since', today), 'why': ' '.join(reasons)}
    elif n in st['unconfirmed']:
        st['unconfirmed'].pop(n); cleared.append(n)
st['checked_on'] = today
if not DRY: st_p.write_text(json.dumps(st, ensure_ascii=False, indent=1))
print(f'Audit of {len(audit)} cards, {today}' + ('  (REPORT ONLY: nothing changed)' if DRY else ''))
print(f'{"WOULD TAKE OFF" if DRY else "TAKEN OFF"} (bank says it has stopped): {len(removed)}'); [print(f'  - {n}: "{q.strip()[:160]}"') for n, q in removed]
print(f'NEWLY DOUBTFUL (kept, marked unconfirmed, needs a person): {len(doubt)}'); [print(f'  - {n}: {" ".join(w)[:200]}') for n, w in doubt]
print(f'STILL DOUBTFUL from earlier runs: {len(st["unconfirmed"]) - len(doubt)}'); [print(f'  - {n} (since {v["since"]})') for n, v in st['unconfirmed'].items() if n not in [d[0] for d in doubt]]
print(f'CLEARED: {len(cleared)}', cleared)
