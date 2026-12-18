"""Fetch each card's own product page from the bank's site and read its fee, waiver and summary.

Pages are cached in research/raw/pages/ (not committed). Output: data/marketplace_pages.json.
Only text the bank states is kept; anything not found stays null.
Run: python3 scripts/fetch_card_pages.py hdfc
"""
import re, sys, json, html, pathlib, subprocess, hashlib
root = pathlib.Path(__file__).resolve().parent.parent
cache = root / 'research/raw/pages'; cache.mkdir(parents=True, exist_ok=True)

def get(url):
    f = cache / (hashlib.sha1(url.encode()).hexdigest()[:16] + '.html')
    if not f.exists():
        r = subprocess.run(['curl', '-s', '-L', '-m', '30', '-A', 'Mozilla/5.0', url], capture_output=True)
        f.write_bytes(r.stdout)
    return f.read_text(encoding='utf-8', errors='ignore')

def rupees(s):
    m = re.search(r'(?:₹|Rs\.?|INR)\s?([\d,]+)', s)
    return int(m.group(1).replace(',', '')) if m else None

def text_of(h):
    t = html.unescape(re.sub(r'<script.*?</script>|<style.*?</style>', ' ', h, flags=re.S))
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', t))

def read(url, bank):
    h = get(url)
    if len(h) < 5000: return None
    t = text_of(h)
    title = re.search(r'<title>(.*?)</title>', h, re.S)
    name = html.unescape(title.group(1)).split('|')[0].split(' - ')[0].strip() if title else None
    desc = re.search(r'<meta[^>]+name="description"[^>]+content="([^"]+)"', h) or re.search(r'<meta[^>]+content="([^"]+)"[^>]+name="description"', h)
    fee = None
    for rx in [r'Joining/Renewal Membership Fee\s*[–-]\s*(?:₹|Rs\.?)\s?([\d,]+)', r'(?:Annual|Renewal|Joining)[a-zA-Z /]*Fee[^.₹]{0,40}(?:₹|Rs\.?|INR)\s?([\d,]+)',
               r'(?:annual|renewal) (?:membership )?fee of (?:₹|Rs\.?)\s?([\d,]+)']:
        m = re.search(rx, t, re.I)
        if m: fee = int(m.group(1).replace(',', '')); break
    if fee is None and re.search(r'lifetime free|no joining fee and no annual fee|zero (?:joining|annual) fee', t, re.I): fee = 0
    waiver = None
    m = re.search(r'(?:Spend|spending|spends of)\s*(?:over|above|of)?\s*(?:₹|Rs\.?)\s?([\d,]+)[^.]{0,80}?waive', t, re.I) or \
        re.search(r'waive[a-z]*[^.]{0,60}?(?:spend|spending|spends)[^.₹]{0,20}(?:₹|Rs\.?)\s?([\d,]+)', t, re.I)
    if m: waiver = int(m.group(1).replace(',', ''))
    return {'bank': bank, 'name': name, 'annual_fee_inr': fee, 'joining_fee_inr': fee, 'fee_waiver_spend_inr': waiver,
            'summary': html.unescape(desc.group(1)).strip() if desc else None, 'source_url': url}

if __name__ == '__main__':
    bank = sys.argv[1]
    src = (root / f'research/raw/{bank}_listing.md').read_text()
    pat = {'hdfc': r'https://www\.hdfc\.bank\.in/credit-cards/[a-z0-9-]+'}[bank]
    skip = r'fees|eligib|offers|compare|apply|faq|know|things-to|learn|how-to|benefits$|/credit-cards/?$'
    urls = sorted({u for u in re.findall(pat, src) if not re.search(skip, u)})
    outf = root / 'data/marketplace_pages.json'
    allrec = json.loads(outf.read_text()) if outf.exists() else {}
    recs = []
    for u in urls:
        r = read(u, bank)
        if r and r['name'] and 'credit card' in r['name'].lower(): recs.append(r)
        print(('OK ' if r and r['annual_fee_inr'] is not None else '-- ') + (r['name'] if r else 'no page')[:55].ljust(55), (r or {}).get('annual_fee_inr'), (r or {}).get('fee_waiver_spend_inr'))
    allrec[bank] = recs
    outf.write_text(json.dumps(allrec, ensure_ascii=False, indent=1))
    print(len(urls), 'urls,', len(recs), 'cards,', sum(1 for r in recs if r['annual_fee_inr'] is not None), 'with fee')
