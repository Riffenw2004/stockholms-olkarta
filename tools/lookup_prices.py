"""Slår upp ölpriset för barerna i vår egen lista på vadkostarolen.se (robots.txt tillåter /bar/).
En förfrågan åt gången med paus. Hämtar bara sidor vars namn liknar en av våra barer, och godtar bara träffar
där både namn och läge (<120 m) stämmer. Resultat: tools/looked_up.json"""
import json,math,os,re,time,unicodedata,urllib.request,datetime
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); out=root+'/tools/looked_up.json'
UA={'User-Agent':'olkartan-build/1.0'}; get=lambda u:urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=20).read().decode('utf8','replace')
STOP={'the','bar','pub','restaurang','restaurant','stockholm','kok','och','cafe','s','inn','sthlm','a','of','and','nattklubb','club','klubb','krog','krogen','matsal','bistro','city','irish'}
AREA={'sodermalm','soder','vasastan','kungsholmen','ostermalm','hornstull','mariatorget','skanstull','sveaplan','odengatan','vasagatan','folkungagatan','linnegatan','bellmansgatan','gamla','stan','hornsgatan','drottninggatan','rorstrandsgatan','sveavagen'}
def words(s): return set(re.sub(r'[^a-z0-9]+',' ',re.sub("['’´]",'',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower())).split())
def core(s): return (words(s)-STOP-AREA) or (words(s)-STOP) or words(s)
bars=json.load(open(root+'/public/data/bars.json')); cache=json.load(open(out)) if os.path.exists(out) else {'pages':{},'matches':[]}
slugs=[u.rsplit('/',1)[1] for u in re.findall(r'<loc>(https://vadkostarolen\.se/bar/[^<]+)',get('https://vadkostarolen.se/sitemap.xml'))]
sw=[(s,core(s.replace('-',' '))) for s in slugs]
same=lambda a,b: a<=b or b<=a or ''.join(sorted(a))==''.join(sorted(b))
want={b['id']:[s for s,w in sw if same(core(b['name']),w)][:14] for b in bars}
todo=[s for s in dict.fromkeys(x for v in want.values() for x in v) if s not in cache['pages']]; print(len(slugs),'sidor i kartan,',len(todo),'att hämta',flush=True)
for i,s in enumerate(todo):
    try:
        h=get('https://vadkostarolen.se/bar/'+s); d=next((x for x in map(json.loads,re.findall(r'(?s)<script type="application/ld\+json">(.*?)</script>',h)) if x.get('geo')),None); r=None
        if d:
            offers=[(m.get('name'),m['offers'].get('price')) for sec in [d.get('hasMenu',{}).get('hasMenuSection',{})] for m in (sec.get('hasMenuItem',[]) if isinstance(sec,dict) else [])]
            r=dict(name=d['name'],city=d['address'].get('addressLocality'),street=d['address'].get('streetAddress'),lat=d['geo']['latitude'],lng=d['geo']['longitude'],offers=offers,
                hours=[(o['dayOfWeek'].rsplit('/',1)[1][:2],o['opens'],o['closes']) for o in d.get('openingHoursSpecification',[])])
        cache['pages'][s]=r
    except Exception as e: print(s,e,flush=True); time.sleep(5)
    if i%25==0: json.dump(cache,open(out,'w'),ensure_ascii=False)
    time.sleep(.6)
cache['readAt']=datetime.date.today().isoformat(); cache['matches']=[]
for b in bars:
    c=[]
    for s in want[b['id']]:
        p=cache['pages'].get(s)
        if p and p['lat'] and same(core(b['name']),core(p['name'])):
            d=math.hypot((p['lng']-b['lng'])*56800,(p['lat']-b['lat'])*111300)
            if d<120: c.append((d,s))
    if c: cache['matches'].append((b['id'],min(c)[1],round(min(c)[0])))
json.dump(cache,open(out,'w'),ensure_ascii=False); print('KLAR',len(cache['matches']),'träffar')
