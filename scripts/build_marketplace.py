"""Merge every scouted card into data/marketplace.json, the single source for the marketplace site and agent.

Sources, in order of trust:
  1. data/market_catalog.json: cards read in detail on each bank's product page (fees, waiver, rewards).
  2. data/marketplace_raw.json: cards parsed from the banks' own listing pages (fees, listed benefits).
A card in both keeps the detailed record. Nothing is inferred: missing values stay null ("Not stated").
Run: python3 scripts/parse_bank_listings.py && python3 scripts/build_marketplace.py
"""
import json, re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
BANKS = {'hdfc': 'HDFC Bank', 'sbi': 'SBI Card', 'icici': 'ICICI Bank', 'axis': 'Axis Bank', 'kotak': 'Kotak Mahindra Bank'}
CATS = [  # first match wins; keywords from the card's own name and listed benefits
    ('secured', r'secured|fixed deposit|\bFD\b'),
    ('travel', r'travel|\bair\b|\bair\+|miles|indigo|vistara|spicejet|atlas|horizon|voyage|scapia|marriott|regalia|airport lounge|forex|flight|hotel'),
    ('fuel', r'fuel|indianoil|hpcl|bpcl|petrol'),
    ('shopping', r'flipkart|amazon|myntra|shopping|shoppers stop|tata neu|samsung|online'),
    ('cashback', r'cash ?back'),
    ('dining & entertainment', r'pvr|inox|movie|dining|zomato|swiggy|bookmyshow|entertainment'),
    ('upi & everyday', r'\bupi\b|rupay|google pay|bill|utility|everyday'),
]
def norm(n):
    n = n.lower().replace('credit card', '').replace('(secured)', '').replace('millenia', 'millennia').replace(' plus', '+').replace('edition', '')
    n = re.sub(r'\b(bank|axis|kotak|hdfc|icici|sbi|card)\b', '', n)
    return re.sub(r'[^a-z0-9+]', '', n)
def category(c):
    # 1) the card's own name is the strongest signal; 2) then what it rewards; 3) then listed benefits.
    # "fuel surcharge waiver" appears on almost every card, so it is not a sign of a fuel card.
    boiler = lambda t: re.sub(r'fuel surcharge[^.;]*', '', t, flags=re.I)
    if (c.get('annual_fee_inr') or 0) >= 10000: return 'premium'
    for text in (c['name'], boiler(' '.join(c.get('rewards') or [])), boiler(' '.join(c.get('benefits') or []))):
        for cat, rx in CATS:
            if re.search(rx, text, re.I): return cat
    return 'rewards'
def waiver_from(benefits):
    for b in benefits or []:
        m = re.search(r'(?:fee|renewal)[^.]*?waive[a-z]*[^.]*?(?:₹|Rs\.?|INR)\s?([\d,.]+)\s*(lakh|L)?', b, re.I)
        if m:
            v = float(m.group(1).replace(',', '')); return int(v * 100000) if m.group(2) else int(v)
    return None

cat = json.load(open(root / 'data/market_catalog.json'))
raw = json.load(open(root / 'data/marketplace_raw.json'))
out, seen = [], {}
for c in cat['cards']:
    rec = {'id': c['id'], 'bank': c['bank'], 'bank_name': BANKS[c['bank']], 'name': c['name'],
           'joining_fee_inr': c.get('joining_fee_inr'), 'annual_fee_inr': c.get('annual_fee_inr'),
           'fee_waiver_spend_inr': c.get('fee_waiver_spend_inr'),
           'rewards': [r['text'] for r in c.get('rewards', [])], 'benefits': c.get('benefits', []),
           'lounges': ('Unlimited' if c.get('lounge_unlimited') else (f"{c['lounge_domestic_per_year']} domestic" + (f" + {c['lounge_international_per_year']} international" if c.get('lounge_international_per_year') else '') if c.get('lounge_domestic_per_year') else None)),
           'forex_markup_pct': c.get('forex_markup_pct'), 'upi': bool(c.get('upi')), 'invite_only': bool(c.get('invite_only')),
           'source_url': c['source_url'], 'detail': 'product page', 'as_of': cat['as_of']}
    rec['category'] = 'secured' if c.get('secured') else category(rec)
    out.append(rec); seen[(c['bank'], norm(c['name']))] = rec
added = 0
for c in raw['cards']:
    key = (c['bank'], norm(c['name']))
    if key in seen:
        r = seen[key]   # keep the detailed record; add listed benefits it lacks
        for b in c['benefits']:
            if b not in r['benefits'] and len(r['benefits']) < 6: r['benefits'].append(b)
        continue
    rec = {'id': c['bank'] + '_' + re.sub(r'[^a-z0-9]+', '_', c['name'].lower().replace('credit card', '')).strip('_'),
           'bank': c['bank'], 'bank_name': BANKS[c['bank']], 'name': c['name'],
           'joining_fee_inr': c['joining_fee_inr'], 'annual_fee_inr': c['annual_fee_inr'],
           'fee_waiver_spend_inr': waiver_from(c['benefits']), 'rewards': [], 'benefits': c['benefits'],
           'lounges': None, 'forex_markup_pct': None, 'upi': bool(re.search(r'rupay|upi', c['name'], re.I)), 'invite_only': False,
           'source_url': c['source_url'], 'detail': 'listing page', 'as_of': '2026-12-16'}
    if c.get('offer_note'): rec['benefits'] = rec['benefits'] + [c['offer_note'][0].upper() + c['offer_note'][1:]]
    rec['category'] = category(rec)
    out.append(rec); seen[key] = rec; added += 1
# 3. data/bank_pages.json: cards read strictly from each card's own page (scripts/read_card_pages.py).
#    Skipped: cards the bank says are discontinued, and pages that state no fee at all (legacy pages).
DISCONTINUED = r'intermiles|jetprivilege|^regalia credit card$'
bp = json.load(open(root / 'data/bank_pages.json')) if (root / 'data/bank_pages.json').exists() else {}
for bank, recs in bp.items():
    for c in recs:
        if re.search(DISCONTINUED, c['name'], re.I) or (c['joining_fee_inr'] is None and c['annual_fee_inr'] is None): continue
        name = c['name'] if re.search(bank, c['name'], re.I) else c['name'].replace('Credit Card', '').strip() + ' ' + {'hdfc': 'HDFC Bank', 'sbi': 'SBI', 'icici': 'ICICI Bank'}[bank] + ' Credit Card'
        name = re.sub(r'\s+', ' ', name).replace('®', '')
        key = (bank, norm(name))
        same = seen.get(key) or next((o for o in out if o.get('source_url', '').rstrip('/') == c['source_url'].rstrip('/')), None)
        if same:  # the card is already listed: today's reading of the bank's page wins on fees
            for f in ('joining_fee_inr', 'annual_fee_inr', 'fee_waiver_spend_inr'):
                if c[f] is not None and same.get(f) != c[f]:
                    print(f"  updated from the bank page: {same['name']} {f} {same.get(f)} -> {c[f]}")
                    same[f] = c[f]
            continue
        bens = [b for b in c['benefits'] if '<' not in b and len(b) < 160]
        rec = {'id': bank + '_' + re.sub(r'[^a-z0-9]+', '_', name.lower().replace('credit card', '')).strip('_'),
               'bank': bank, 'bank_name': BANKS[bank], 'name': name,
               'joining_fee_inr': c['joining_fee_inr'], 'annual_fee_inr': c['annual_fee_inr'], 'fee_waiver_spend_inr': c['fee_waiver_spend_inr'],
               'rewards': [], 'benefits': bens, 'lounges': None, 'forex_markup_pct': None,
               'upi': bool(re.search(r'rupay|upi', name, re.I)), 'invite_only': False,
               'source_url': c['source_url'], 'detail': 'product page', 'as_of': '2026-12-18'}
        rec['category'] = category(rec)
        out.append(rec); seen[key] = rec; added += 1

# Pages that state two things at once: keep the standard fee, say what else the page shows.
NOTES = {'pixel-play-credit-card': 'The bank\'s page also shows a "Lifetime Free" offer; check the page for whether it applies to you'}
for o in out:
    for slug, note in NOTES.items():
        if o.get('source_url', '').rstrip('/').endswith(slug) and note not in o.get('benefits', []):
            o.setdefault('benefits', []).insert(0, note)

# Cards the bank no longer sells, and pages that moved (data/card_status.json, checked against each bank's page).
st = json.load(open(root / 'data/card_status.json'))
gone = st['not_on_sale']
dropped = [o['name'] for o in out if any(o.get('source_url', '').rstrip('/').split('?')[0].endswith(k.split('/')[-1] + '.html') or o.get('source_url', '').rstrip('/').endswith(k) for k in gone)]
dropped += [n for n in st.get('cannot_confirm_on_sale', {}) if any(o['name'] == n for o in out)]
out = [o for o in out if o['name'] not in dropped]
for o in out:
    if o['name'] in st['moved_pages']: o['source_url'] = st['moved_pages'][o['name']]
print('left off (bank not selling):', len(dropped), dropped)
# Doubtful cards stay, but carry the reason so the site, the shortlist and Aparna can be upfront about it.
for o in out:
    o['checked_on'] = st.get('checked_on')
    if o['name'] in st.get('unconfirmed', {}): o['unconfirmed'] = st['unconfirmed'][o['name']]['why']
    else: o.pop('unconfirmed', None)
print('kept but unconfirmed:', [o['name'] for o in out if o.get('unconfirmed')])

# Hand-confirmed corrections from the audit (data/card_corrections.json), each quoting the bank's page.
for o in out:
    fix = json.load(open(root / 'data/card_corrections.json')).get(o['name'])
    if not fix: continue
    for f in ('joining_fee_inr', 'annual_fee_inr', 'fee_waiver_spend_inr'):
        if f in fix: o[f] = fix[f]
    if fix.get('note') and fix['note'] not in o['benefits']: o['benefits'].insert(0, fix['note'])
    o['verified'] = '2026-12-18'

# What the rewards are worth in rupees (data/reward_values.json), each value quoted from the bank's page.
# null = the bank does not state a rupee value; the site shows "Not stated". Miles are never given a rupee value.
rvf = root / 'data/reward_values.json'
rv = json.load(open(rvf))['cards'] if rvf.exists() else {}
for o in out:
    v = rv.get(o['name'])
    o['reward_value'] = None if not v else {k: v.get(k) for k in ('base_pct', 'base_via', 'best_pct', 'best_via', 'unit', 'earn_rate',
                                                                  'conversion_text', 'formula', 'source_url', 'quote', 'checked_on', 'doubt')}
print('reward value stated:', sum(1 for o in out if o['reward_value'] and (o['reward_value']['base_pct'] is not None or o['reward_value']['best_pct'] is not None)), 'of', len(out))

# Drop repeated lines (some bank pages list the same benefit more than once; rewards and benefits can overlap).
import re as _re
def _k(x): return _re.sub(r'[^a-z0-9%]+', ' ', x.lower()).strip()
for o in out:
    seen = set()
    for f in ('rewards', 'benefits'):
        keep = []
        for x in o.get(f) or []:
            if _k(x) in seen: continue
            seen.add(_k(x)); keep.append(x)
        o[f] = keep

out.sort(key=lambda r: (r['bank'], r['name']))
(root / 'data/marketplace.json').write_text(json.dumps({'as_of': st.get('checked_on') or '2026-12-18', 'count': len(out),
    'note': 'Every figure was read on the issuing bank\'s own website (source_url). null = the bank does not state it there.',
    'cards': out}, ensure_ascii=False, indent=1))
import collections
print('total', len(out), '| new from listings', added)
print('by bank', dict(collections.Counter(r['bank'] for r in out)))
print('by category', dict(collections.Counter(r['category'] for r in out)))
print('fees missing', sum(1 for r in out if r['annual_fee_inr'] is None), '| waiver known', sum(1 for r in out if r['fee_waiver_spend_inr']))

# The site reads the same data the agent's knowledge base is built from.
(root / 'site/marketplace.js').write_text('// Generated by scripts/build_marketplace.py from data/marketplace.json. Do not edit by hand.\n'
    'window.CC_AS_OF = "' + (st.get('checked_on') or '2026-12-18') + '";\nwindow.CC_CARDS = ' + json.dumps(out, ensure_ascii=False) + ';\n')
print('wrote site/marketplace.js')
