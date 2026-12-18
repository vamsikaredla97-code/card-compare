"""Audit every card on Card Compare against its bank's own page, today.
For each card: does the link work and land on that card's page (not a list of cards); does the page say the card is
discontinued; do the joining fee, annual fee and fee waiver we show match what the page states; does the page name the card.
Output: data/audit.json (one row per card, with the evidence) and a summary. Pages whose text is drawn by scripts
(nothing readable without a browser) are marked 'needs_browser' and must be checked by hand.
Run: python3 -I scripts/audit_cards.py
"""
import json, re, html, subprocess, pathlib, datetime, concurrent.futures as cf, sys
root = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(root / 'scripts'))
from read_card_pages import fees as page_fees
cards = json.load(open(root / 'data/marketplace.json'))['cards']
DISC = re.compile(r"no longer available|not accepting new applications|discontinued (?:for new|by \d)|will be discontinued|\(discontinued\)|for new sourcing", re.I)
LISTING = re.compile(r'/credit-cards?(?:\.html|\.page)?/?$|most-important-terms|/blogs?/', re.I)

def text_of(body):
    t = re.sub(r'<script.*?</script>|<style.*?</style>|<noscript.*?</noscript>', ' ', body, flags=re.S)
    t = re.sub(r'<(br|/p|/li|/div|/h\d|/tr|/td)[^>]*>', '\n', t)
    return re.sub(r'[ \t\xa0]+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', t)))

def key(n): return set(w for w in re.sub(r'[^a-z0-9+ ]', ' ', n.lower()).split() if w not in {'credit', 'card', 'bank', 'the', 'hdfc', 'sbi', 'icici', 'axis', 'kotak', 'mahindra'})

def audit(c):
    u = c['source_url']
    r = subprocess.run(['curl', '-sL', '-m', '30', '-A', 'Mozilla/5.0 (Macintosh)', '-o', '-', '-w', '\n__META__%{http_code} %{url_effective}', u], capture_output=True)
    out = r.stdout.decode('utf-8', 'ignore'); body, _, meta = out.rpartition('\n__META__'); code, _, final = meta.partition(' ')
    t = text_of(body); flat = re.sub(r'\s+', ' ', t)
    row = {'bank': c['bank'], 'name': c['name'], 'url': u, 'http': code, 'final_url': final, 'issues': [], 'evidence': {}}
    if code != '200': row['issues'].append('link_broken')
    if final.split('?')[0].rstrip('/') != u.split('?')[0].rstrip('/'): row['issues'].append('redirected')
    if LISTING.search(final.split('?')[0]): row['issues'].append('not_card_page')
    if len(flat) < 3000: row['issues'].append('needs_browser'); return row
    # Discontinued: only when the notice sits near this card's own name (pages also list other cards).
    ks = key(c['name'])
    for m in DISC.finditer(flat):
        win = flat[max(0, m.start() - 160): m.end() + 60]
        if ks and len(ks & key(win)) >= max(1, len(ks) - 1):
            row['issues'].append('says_discontinued'); row['evidence']['discontinued'] = win.strip(); break
    if ks and not (ks <= key(flat[:20000]) or len(ks & key(flat)) >= len(ks)): row['issues'].append('name_not_found')
    if 'not_card_page' not in row['issues']:
        f = page_fees(t)
        row['evidence']['page_fees'] = f
        for ours, theirs, label in [(c['joining_fee_inr'], f.get('join'), 'joining'), (c['annual_fee_inr'], f.get('renew'), 'annual'), (c['fee_waiver_spend_inr'], f.get('waiver'), 'waiver')]:
            if theirs is None: continue
            if ours != theirs: row['issues'].append(f'{label}_fee_differs'); row['evidence'][label] = {'ours': ours, 'page': theirs}
        if f.get('join') is None and f.get('renew') is None: row['issues'].append('fee_not_found_on_page')
    return row

rows = list(cf.ThreadPoolExecutor(12).map(audit, cards))
(root / 'data/audit.json').write_text(json.dumps({'run_on': str(datetime.date.today()), 'rows': rows}, ensure_ascii=False, indent=1))
from collections import Counter
cnt = Counter(i for r in rows for i in r['issues'])
print(len(rows), 'cards audited;', sum(1 for r in rows if not r['issues']), 'clean'); print(dict(cnt))
for r in rows:
    if r['issues']: print(f"{r['bank']:6} {r['name'][:46]:46} {','.join(r['issues'])}  {json.dumps({k: v for k, v in r['evidence'].items() if k != 'page_fees'}, ensure_ascii=False)[:230]}")
