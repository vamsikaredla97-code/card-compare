"""Read fees and benefits from each card's own page on the bank's website, strictly.

A fee is taken only when the page states it in the bank's own fee wording, e.g.
"Joining/Renewal Membership Fee – ₹1,000/- + Applicable Taxes" or "Annual Fee: ₹499 + GST".
Anything ambiguous stays null ("Not stated"), and every card keeps its page link.
Pages are cached in research/raw/pages/ (not committed). Output: data/bank_pages.json
Run: python3 scripts/read_card_pages.py hdfc|sbi|icici
"""
import re, sys, json, html, pathlib, subprocess, hashlib
root = pathlib.Path(__file__).resolve().parent.parent
cache = root / 'research/raw/pages'; cache.mkdir(parents=True, exist_ok=True)

def get(url):
    f = cache / (hashlib.sha1(url.encode()).hexdigest()[:16] + '.html')
    if not f.exists() or f.stat().st_size < 3000:
        r = subprocess.run(['curl', '-s', '-L', '-m', '30', '-A', 'Mozilla/5.0 (Macintosh)', url], capture_output=True)
        f.write_bytes(r.stdout)
    return f.read_text(encoding='utf-8', errors='ignore')

def text_of(h):
    t = re.sub(r'<script.*?</script>|<style.*?</style>|<noscript.*?</noscript>', ' ', h, flags=re.S)
    t = re.sub(r'<(br|/p|/li|/div|/h\d|/tr|/td)[^>]*>', '\n', t)
    t = html.unescape(re.sub(r'<[^>]+>', ' ', t))
    return re.sub(r'[ \t\xa0]+', ' ', t)

NUM = r'(?:₹|Rs\.?|INR)\s?([\d,]+(?:\.\d+)?)\s*(lakh|lac|L\b)?(?:\s*/-)?'
def val(m, i=1):
    v = float(m.group(i).replace(',', ''))
    return int(v * 100000) if m.group(i + 1) else int(v)
FEE_SEP = r'\s*(?:of|[:\-–])?\s*'
def fees(t):
    out = {}
    pats = [('both', r'Joining\s*(?:Fee\s*)?/\s*Renewal\s*(?:Membership\s*)?Fee[s]?' + FEE_SEP + NUM),
            ('join', r'Joining\s*(?:Membership\s*)?Fee[s]?' + FEE_SEP + NUM),
            ('renew', r'(?:Membership\s*Renewal\s*Fee|Renewal\s*(?:Membership\s*)?Fee)(?:(?!waiv|spend|benefit)[^:₹\n]){0,25}?' + FEE_SEP + NUM)]
    for k, rx in pats:
        m = re.search(rx, t, re.I)
        if m: out[k] = val(m)
    if 'both' in out: out.setdefault('join', out['both']); out.setdefault('renew', out['both'])
    if 'join' not in out and 'renew' not in out:
        m = re.search(r'Annual\s*(?:Membership\s*)?Fee[s]?' + FEE_SEP + NUM, t, re.I)
        if m: out['join'] = out['renew'] = val(m)
    if not out and re.search(r'\blifetime[\s-]*free\b', t, re.I) and not re.search(r'lifetime free (?:add-on|forex)', t, re.I): out = {'join': 0, 'renew': 0, 'ltf': True}
    for rx in [r'(?:spend(?:s|ing)?)\s*(?:of|over|above)?\s*' + NUM + r'[^.\n]{0,90}?(?:renewal|annual)\s*(?:membership\s*)?fee[^.\n]{0,20}waive',
               r'(?:renewal|annual)\s*(?:membership\s*)?fee\s*waive[a-z]*\s*(?:off\s*)?(?:by|on)\s*(?:spending\s*)?' + NUM,
               r'(?:renewal|annual)\s*(?:membership\s*)?fee[^.\n]{0,40}waive[^.\n]{0,60}?spend[^.\n₹]{0,30}' + NUM]:
        w = re.search(rx, t, re.I)
        if w: out['waiver'] = val(w); break
    return out

def benefits(t, name):
    lines = [l.strip(' •-–\t') for l in t.split('\n')]
    keep = []
    for l in lines:
        if 25 <= len(l) <= 160 and re.search(r'\d', l) and re.search(r'cashback|reward|points|lounge|voucher|discount|waiver|miles|% |percent|complimentary|off on', l, re.I) \
           and not re.search(r'cookie|terms|click|apply now|EMI|interest rate|finance charge|late payment|cash advance|over ?limit|tnc|T&C|\bgst\b on', l, re.I):
            if l not in keep: keep.append(l)
    return keep[:5]

def read(url, bank):
    h = get(url)
    if len(h) < 5000: return None
    title = re.search(r'<h1[^>]*>(.*?)</h1>', h, re.S) or re.search(r'<title>(.*?)</title>', h, re.S)
    name = re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', '', title.group(1)))).strip() if title else ''
    t = text_of(h)
    f = fees(t)
    return {'bank': bank, 'name': name, 'joining_fee_inr': f.get('join'), 'annual_fee_inr': f.get('renew'), 'fee_waiver_spend_inr': f.get('waiver'),
            'benefits': benefits(t, name), 'source_url': url}

LIST = {
  'hdfc': ('research/raw/hdfc_listing.md', r'https://www\.hdfc\.bank\.in/credit-cards/[a-z0-9-]+', r'fees|eligib|offers|compare|apply|faq|know|things|learn|how-to|emi|login|services|review|membership-kit|lost|stolen|against-fixed|rupay-credit-card$|premium|lifestyle|rewards-credit|travel-credit-card$|netbanking|against-fd|business|corporate|commercial|/credit-cards$'),
}
if __name__ == '__main__':
    bank = sys.argv[1]
    src, pat, skip = LIST[bank]
    urls = sorted({u for u in re.findall(pat, (root / src).read_text()) if not re.search(skip, u)})
    outf = root / 'data/bank_pages.json'
    allrec = json.loads(outf.read_text()) if outf.exists() else {}
    recs = [r for r in (read(u, bank) for u in urls) if r]
    allrec[bank] = recs
    outf.write_text(json.dumps(allrec, ensure_ascii=False, indent=1))
    for r in recs: print(f"{(r['name'] or '?')[:48]:<48} J {r['joining_fee_inr']} A {r['annual_fee_inr']} W {r['fee_waiver_spend_inr']} | {len(r['benefits'])}b | {r['source_url'][34:]}")
    print(len(urls), 'pages', len(recs), 'read', sum(1 for r in recs if r['annual_fee_inr'] is not None), 'with fee')
