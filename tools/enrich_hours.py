"""Fyller i öppettider från OpenStreetMap via Overpass. Kör efter build_bars.py: python3 tools/enrich_hours.py
Matchar på namn OCH avstånd (<120 m). Osäkra träffar hoppas över, så fältet förblir "Saknas"."""
import json,math,os,re,unicodedata,urllib.parse,urllib.request
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__))); f=root+'/public/data/bars.json'; bars=json.load(open(f))
import time
def fetch(kind,box):  # små frågor med omförsök: den publika tjänsten är ofta överbelastad
    q=f'[out:json][timeout:25];nwr[amenity={kind}][opening_hours]({box});out center tags;'
    for i in range(5):
        host=('overpass.kumi.systems','overpass-api.de')[i%4==3]
        try:
            r=urllib.request.Request(f'https://{host}/api/interpreter',urllib.parse.urlencode({'data':q}).encode(),{'User-Agent':'olkartan-build/1.0'})
            e=json.load(urllib.request.urlopen(r,timeout=30))['elements']; print(kind,box,len(e),flush=True); return e
        except Exception as x: print(kind,host,x,flush=True); time.sleep(5)
    print('HOPPAR ÖVER',kind,box,flush=True); return []  # befintliga tider behålls
ALL='59.285,17.94,59.375,18.16'; Q=['59.285,17.94,59.32,18.05','59.285,18.05,59.32,18.16','59.32,17.94,59.336,18.16','59.336,17.94,59.375,18.06','59.336,18.06,59.375,18.16']
osm=[e for k,x in [('nightclub',ALL),('bar',ALL),('pub',ALL),*[('restaurant',q) for q in Q],('cafe',Q[2])] for e in fetch(k,x)]
bars=json.load(open(f))
STOP={'the','bar','pub','restaurang','restaurant','stockholm','kok','och','cafe'}
def words(s): return {w for w in re.sub(r'[^a-z0-9 ]',' ',re.sub("['’´]",'',unicodedata.normalize('NFKD',s).encode('ascii','ignore').decode().lower())).split()}-STOP
n=0
for b in bars:
    best=None; w=words(b['name'])
    for e in osm:
        c=e.get('center',e); d=math.hypot((c['lon']-b['lng'])*56800,(c['lat']-b['lat'])*111300); v=words(e['tags'].get('name',''))
        if d<120 and w and v and (w<=v or v<=w) and (not best or d<best[0]): best=(d,e['tags'])
    if best: b['hours']=best[1]['opening_hours']; b['hoursDate']=best[1].get('check_date:opening_hours')
    n+=bool(best); best and print(b['name'],'<-',best[1]['name'],round(best[0]),'|',b['hours'],b['hoursDate'] or '')
json.dump(bars,open(f,'w'),ensure_ascii=False,indent=1); print(n,'av',len(bars),'barer fick öppettider')
