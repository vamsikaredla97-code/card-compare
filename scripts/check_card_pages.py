"""Checks every listed card's own page on the bank's website: is the link alive, does it still land on that card,
and does the page say the card is discontinued or not taking new applications?
Flags are for a person to review (some pages mention a discontinued *benefit*, or list other discontinued cards);
confirmed ones go into data/card_status.json, which build_marketplace.py uses to leave those cards off the site.
Run before every data refresh: python3 -I scripts/check_card_pages.py
"""
import json,re,html,subprocess,concurrent.futures as cf
import pathlib
cards=json.load(open(pathlib.Path(__file__).resolve().parent.parent/'data/marketplace.json'))['cards']
DISC=re.compile(r'discontinu|no longer (?:available|being issued|accepting|offered|issued)|not (?:available|accepting) (?:for )?new|sourcing of this card|stopped (?:issuing|sourcing)|has been withdrawn|closed for new',re.I)
def check(c):
    u=c['source_url']
    r=subprocess.run(['curl','-sL','-m','25','-A','Mozilla/5.0 (Macintosh)','-o','-','-w','\n__CODE__%{http_code} %{url_effective}',u],capture_output=True)
    out=r.stdout.decode('utf-8','ignore'); body,_,meta=out.rpartition('\n__CODE__')
    code,_,final=meta.partition(' ')
    t=html.unescape(re.sub(r'<[^>]+>',' ',re.sub(r'<script.*?</script>|<style.*?</style>',' ',body,flags=re.S)))
    t=re.sub(r'\s+',' ',t)
    hits=[m.group(0) for m in re.finditer(r'.{0,90}(?:'+DISC.pattern+r').{0,90}',t,re.I)]
    same_page = final.rstrip('/').split('?')[0]==u.rstrip('/').split('?')[0]
    return c['bank'],c['name'],code,same_page,final,len(body),hits[:2],c.get('detail')
res=list(cf.ThreadPoolExecutor(12).map(check,cards))
bad=[r for r in res if r[2]!='200' or not r[3] or r[6] or r[5]<5000]
print(len(res),'checked;',len(bad),'flagged')
for b in bad: print(f"{b[0]:6} {b[1][:45]:45} code={b[2]} samepage={b[3]} size={b[5]}\n        final={b[4][:110]}\n        {(' || '.join(b[6]))[:260]}")
