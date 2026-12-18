"""Parse the banks' own credit-card listing pages (saved in research/raw/) into structured cards.

Only what the page states is kept: name, joining and annual fee, the listed benefits, the bank's
own product link. Nothing is inferred. Output: data/marketplace_raw.json (one record per card).
Run: python3 scripts/parse_bank_listings.py
"""
import re, json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
RAW = root / 'research/raw'

def money(s):
    s = s.replace(',', '')
    m = re.search(r'(?:₹|INR|Rs\.?)\s*([\d]+(?:\.\d+)?)', s)
    return int(float(m.group(1))) if m else None

def clean(t):
    t = re.sub(r'\\\*|\*\*|_|\\', '', t)
    t = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', t)
    return re.sub(r'\s+', ' ', t).strip(' -')

KEEP = {'ACE', 'LIC', 'UPI', 'NRI', 'PVR', 'INOX', 'IRCTC', 'BPCL', 'HPCL', 'SBI', 'ICICI', 'HDFC', 'IOCL', 'MY'}
def tidy(name):
    # The listing shouts some names in capitals; write them as the bank's product pages do.
    return ' '.join(w if (w in KEEP or not w.isupper() or len(w) <= 2) else w.capitalize() for w in name.split())

def axis():
    txt = (RAW / 'axis_listing.md').read_text()
    out = []
    parts = re.split(r'\n### ', txt)
    for p in parts[1:]:
        name = p.split('\n', 1)[0].strip()
        if 'Credit Card' not in name and 'Card' not in name: continue
        j = re.search(r'Joining Fee:\s*\n+\s*([^\n]+)', p)
        a = re.search(r'Annual Fee:\s*\n*\s*([^\n]+)', p)
        if not (j and a): continue
        body = p.split('Joining Fee:')[0]
        bullets = [clean(b) for b in re.findall(r'^- (.+)$', body, re.M)]
        bullets = [b for b in bullets if len(b) > 12][:4]
        link = re.search(r'\[Know More\]\((https://www\.axis\.bank\.in/[^)\s]+)\)', p)
        note = re.search(r'\(This card is currently ([^)]+)\)', p)
        out.append({'bank': 'axis', 'name': tidy(name if 'axis' in name.lower() else 'Axis Bank ' + name),
                    'joining_fee_inr': money(j.group(1)), 'annual_fee_inr': money(a.group(1)),
                    'benefits': bullets, 'offer_note': note.group(1) if note else None,
                    'source_url': link.group(1) if link else 'https://www.axis.bank.in/cards/credit-card'})
    return out

def kotak():
    txt = (RAW / 'kotak_listing.md').read_text()
    out, seen = [], set()
    ms = list(re.finditer(r'\n([^\n]*Card[^\n]*)\n\n(\\?\*?Joining Fee[^\n]+)\n', txt))
    for k, m in enumerate(ms):
        name = clean(m.group(1))
        if name in seen or len(name) > 70 or name.startswith('!'): continue
        seen.add(name)
        fees = m.group(2)
        j = money(fees.split('|')[0]); a = money(fees.split('|')[1]) if '|' in fees else None
        if re.search(r'corporate|\bbiz\b|purchase', name, re.I): continue   # business cards: not for a consumer marketplace
        rest = txt[m.end(): m.end() + 1500]
        rest = rest.split('Apply')[0]
        bullets = [clean(b) for b in re.findall(r'^- (.+)$', rest, re.M)]
        bullets = [b for b in bullets if len(b) > 12][:4]
        nxt = ms[k + 1].start() if k + 1 < len(ms) else len(txt)
        block = txt[m.start(): nxt]
        link = re.search(r'\((https://www\.kotak\.bank\.in/en/personal-banking/cards/credit-cards/[^)\s]+)\)', block)
        out.append({'bank': 'kotak', 'name': name, 'joining_fee_inr': j, 'annual_fee_inr': a, 'benefits': bullets,
                    'source_url': link.group(1) if link else 'https://www.kotak.bank.in/en/personal-banking/cards/credit-cards.html'})
    return out

if __name__ == '__main__':
    cards = axis() + kotak()
    (root / 'data/marketplace_raw.json').write_text(json.dumps({'source': 'bank listing pages saved 2026-12-16 in research/raw/', 'cards': cards}, ensure_ascii=False, indent=1))
    for c in cards:
        print(f"{c['bank']:<6} {c['name'][:52]:<52} J {c['joining_fee_inr']} A {c['annual_fee_inr']} | {len(c['benefits'])} benefits | {c['source_url'][-45:]}")
    print(len(cards), 'cards')
