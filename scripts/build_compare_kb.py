"""Build Aparna's knowledge base from data/marketplace.json, the same file the Card Compare page reads.
One section per card, in plain spoken-friendly sentences, plus a few site-wide answers.
Output: sarvam/knowledge-base.md. Run: python3 scripts/build_compare_kb.py
"""
import json, pathlib, collections
root = pathlib.Path(__file__).resolve().parent.parent
d = json.load(open(root / 'data/marketplace.json'))
def rs(n): return 'free' if n == 0 else f'{n:,} rupees'
def spoken(iso):
    import datetime
    return datetime.date.fromisoformat(iso).strftime('%-d %B %Y') if iso else 'not recorded'
def amt(n): return f'{n/100000:g} lakh rupees' if n >= 100000 else f'{n:,} rupees'
out = ['# Card Compare knowledge base', '',
       f"Card Compare lists {d['count']} credit cards from HDFC Bank, SBI Card, ICICI Bank, Axis Bank and Kotak Mahindra Bank. "
       f"Every figure was read on the issuing bank's own website; the cards were last checked against the banks' pages on {spoken(d['cards'][0].get('checked_on'))}. Fees are plus 18 percent GST. "
       "Card Compare is a demo comparison site; it is not a bank and is not paid by any bank. To apply, the caller presses View on bank site on the card, which opens the bank's own page. "
       "Income and age criteria are on each bank's page and are not listed here unless stated. "
       "Reward values in rupees are only those the bank states, for everyday spends; airline miles and partner points are never given a rupee value.", '']
by_cat = collections.defaultdict(list)
for c in d['cards']: by_cat[c['category']].append(c)
out.append('## Cards by type')
for cat, cs in sorted(by_cat.items()):
    cs = sorted(cs, key=lambda c: (c['annual_fee_inr'] if c['annual_fee_inr'] is not None else 1e9))
    out.append(f"{cat.capitalize()} cards, lowest annual fee first: " + '; '.join(f"{c['name']}{' (NOT CONFIRMED still on sale, do not recommend)' if c.get('unconfirmed') else ''} ({rs(c['annual_fee_inr']) if c['annual_fee_inr'] is not None else 'fee not stated'})" for c in cs) + '.')
free = [c['name'] for c in d['cards'] if c['annual_fee_inr'] == 0 and c['joining_fee_inr'] == 0]
out += ['', f"Cards with no joining fee and no annual fee: {'; '.join(free)}.", '']
out.append('## Each card')
for c in sorted(d['cards'], key=lambda c: (c['bank_name'], c['name'])):
    s = [f"### {c['name']} ({c['bank_name']})",
         f"Type: {c['category']}. Joining fee: {rs(c['joining_fee_inr']) if c['joining_fee_inr'] is not None else 'not stated'}. "
         f"Annual fee: {rs(c['annual_fee_inr']) if c['annual_fee_inr'] is not None else 'not stated'}. "
         f"Fee waiver: {'waived on ' + amt(c['fee_waiver_spend_inr']) + ' spend in a year' if c['fee_waiver_spend_inr'] else 'not stated'}."]
    if c['rewards']: s.append('Rewards: ' + '; '.join(c['rewards']) + '.')
    if c['benefits']: s.append('Benefits listed by the bank: ' + '; '.join(c['benefits']) + '.')
    rv = c.get('reward_value') or {}
    def pr(x): return f'{x:g} rupee' if x == 1 else f'{x:g} rupees'
    if rv.get('base_pct') is not None or rv.get('best_pct') is not None:
        line = f"What the rewards are worth: {rv.get('earn_rate')}; {rv.get('conversion_text')}. "
        if rv.get('base_pct') is not None: line += f"That is about {pr(rv['base_pct'])} back per 100 rupees spent ({rv.get('base_via')})"
        else: line += f"That is about {pr(rv['best_pct'])} back per 100 rupees spent, only when redeemed via {rv.get('best_via')}"
        if rv.get('base_pct') is not None and (rv.get('best_pct') or 0) > rv['base_pct']: line += f", or up to {pr(rv['best_pct'])} via {rv.get('best_via')}"
        line += '. Bonus categories and offers are extra.'
        if rv.get('doubt'): line += ' Caution: ' + rv['doubt']
        s.append(line)
    elif rv.get('earn_rate'):
        s.append(f"Rewards: {rv['earn_rate']}; {rv.get('conversion_text')}. The bank does not publish a rupee value for these, so do not give one; say so if asked.")
    if c['lounges']: s.append(f"Airport lounges: {c['lounges']} a year.")
    if c['forex_markup_pct']: s.append(f"Forex markup: {c['forex_markup_pct']} percent.")
    if c['upi']: s.append('Works on UPI (RuPay).')
    if c['invite_only']: s.append('Invite only: the bank offers it to selected customers.')
    if c.get('unconfirmed'): s.insert(1, 'NOT CONFIRMED STILL ON SALE. Before saying anything else about this card, tell the caller plainly that Card Compare could not confirm the bank still offers it and that they should check the bank page first. Never recommend it. Reason: ' + c['unconfirmed'])
    s.append(f"Source: {c['bank_name']} website, {c['source_url']}")
    out += [' '.join(s[:1]), ' '.join(s[1:]), '']
# General eligibility (common rules across the five banks, each from the bank's own site) goes before the card list.
elig = (root / 'sarvam/eligibility.md').read_text().rstrip('\n').split('\n')
at = out.index('## Each card')
out[at:at] = elig + ['']
# Sarvam's file reader garbles the rupee sign (shows 'â¹'), so write Rs. instead.
text = '\n'.join(out).replace('₹ ', 'Rs. ').replace('₹', 'Rs. ')
(root / 'sarvam/knowledge-base.md').write_text(text)
print(len(d['cards']), 'cards;', len(text), 'chars')
