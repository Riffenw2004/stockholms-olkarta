"""Bygger public/data/bars.json av tools/curated.txt + Overture Maps (places, divisions).
Kör: python3 tools/build_bars.py <mapp med place.parquet och division_area.parquet>"""
import sys,re,json,unicodedata,collections,os
import pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import Point
src=sys.argv[1]; root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
P=[p for p in pq.read_table(src+'/place.parquet').to_pylist() if p['operating_status']!='permanently_closed']
divs=[(d['names']['primary'],d['subtype'],wkb.loads(d['geometry'])) for d in pq.read_table(src+'/division_area.parquet').to_pylist() if d['subtype'] in('macrohood','county') and d['class']=='land']
AREA={'Vasastaden':'Vasastan','Norrmalm':'City','Gamla stan':'Gamla stan','Enskedefältet':'Söderort','Solna kommun':'Solna','Sundbybergs kommun':'Sundbyberg','Skeppsholmen':'Djurgården','Ladugårdsgärdet':'Östermalm','Långholmen':'Södermalm','Reimersholme':'Södermalm','Stadshagen':'Kungsholmen','Kristineberg':'Kungsholmen','Marieberg':'Kungsholmen','Fredhäll':'Kungsholmen'}
KEEP={'Södermalm','Östermalm','Kungsholmen','Vasastan','City','Gamla stan','Djurgården','Solna','Sundbyberg'}
T={'cocktail':'Cocktailbar','ol':'Ölbar','pub':'Pub','krog':'Krog med bar','klubb':'Nattklubb','sport':'Sportbar','vin':'Vinbar','takbar':'Takbar','restaurang':'Restaurang'}
def area(pt):
    hit=[(n,s) for n,s,g in divs if g.contains(pt)]
    hit.sort(key=lambda x:x[1]=='county')
    n=hit[0][0] if hit else ''
    n=AREA.get(n,n); return n if n in KEEP else 'Söderort'
def slug(s):
    s=unicodedata.normalize('NFKD',s.replace('ø','o')).encode('ascii','ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+','-',s).strip('-')
def nice(a):
    a=re.sub(r',?\s*\d{3} ?\d{2}.*$','',a or '').strip()
    if a.isupper(): a=a.title()
    a=re.sub(r'^(\d+\w?),? (\D+)$',r'\2 \1',a)
    a=re.sub(r'v\. (?=\d)','vägen ',a); a=re.sub(r'(?<=[a-zåäö])g\.? (?=\d)',lambda m:'gatan ' ,a) if re.search(r'g\. \d',a) else a
    return a.replace('Gata','gata') if ' Gata' in a else a
out=[];miss=[];ids=set()
for l in open(root+'/tools/curated.txt',encoding='utf8'):
    l=l.strip()
    if not l or l[0]=='#': continue
    n,ad,ty,tier,desc=l.split(';',4)
    c=[p for p in P if p['names']['primary'].strip().lower()==n.lower() and ad.lower() in ((p['addresses'] or [{}])[0].get('freeform') or '').lower()]
    if not c: miss.append(l); continue
    p=max(c,key=lambda p:p['confidence']); a=(p['addresses'] or [{}])[0]
    pt=wkb.loads(p['geometry']); ar=area(pt)
    name=ALIAS.get((n,ad),n) if (ALIAS:={
      ('Sturehof Utebaren',''):'Sturehof',('Restaurang Löwenbräu','Fridhemsplan'):'Löwenbräu',('12 Olearys Tele 2','Arenaslingan 6'):"O'Learys Tele2 Arena",
      ('Nalen Bar','Regeringsgatan 74'):'Nalen',('Berns Hotel','Näckströmsgatan'):'Berns',('Restaurang Prinsen','Mäster Samuelsgatan'):'Prinsen',
      ('Bishop Arms Gamla Stan','Tyska Brinken 36'):'The Bishops Arms Gamla stan',('The Bishops Arms','Vasagatan 7'):'The Bishops Arms Vasagatan',
      ('The Bishops Arms','Sankt Eriksgatan 115'):'The Bishops Arms S:t Eriksgatan',('The Bishops Arms','Landsvägen 49'):'The Bishops Arms Sundbyberg',
      ('The Bishops Arms, Odengatan (Stockholm)','Odengatan 41'):'The Bishops Arms Odengatan',('The Bishops Arms - Folkungagatan','Folkungagatan 105'):'The Bishops Arms Folkungagatan',
      ('The Bishops Arms - Linnégatan','Linnégatan 1'):'The Bishops Arms Linnégatan',('Omnipollos hatt','Hökens'):'Omnipollos Hatt',
      ('Bröderna Olssons Garlic & Shots','Folkungagatan 84'):'Garlic & Shots',('S:ta Clara Restaurant, Bierhaus and Live Musik Venue','Lilla Nygatan 17'):'S:ta Clara Bierhaus',
      ('Restaurang Nytorget 6','Nytorget 6'):'Nytorget 6',('Dovas','Hornsgatan 84'):'Dovas Hornsgatan',('Dovas','Eriksgatan 53A'):'Dovas Fridhemsplan',
      ('Lion Bar','Kornhamnstorg 61'):'Lion Bar Gamla stan',('Lion Bar','Östgötagatan 27'):'Lion Bar Södermalm',('Lion Bar','Sveavägen 74'):'Lion Bar Sveavägen',
      ("O'Learys",'Götgatan 93'):"O'Learys Skanstull",("O'Learys",'Stjärntorget 2'):"O'Learys Mall of Scandinavia",
      ('The International Bar & Restaurant','Drottninggatan'):'The International Bar Drottninggatan',('The International Bar & Restaurant','Rörstrandsgatan 11'):'The International Bar Rörstrandsgatan',
      ('Charles • Rooftop • Stockholm','Nybrokajen 9'):'Charles Rooftop',('Boulebar Rådhuset','Nere I T-Banan'):'Boulebar Rådhuset',
      ('Gaston - Wine Exploring','Mälartorget 15'):'Gaston',("O'Connells Irish Pub Stockholm",'Stora Nygatan 21'):"O'Connells",
      ('Restaurang Farang','Tulegatan 7'):'Farang',('Restaurant Ag','Kronobergsgatan 37'):'AG',('Restaurant Verandan','Blasieholmshamnen'):'Verandan',('Restaurang B.a.r.','Blasieholmsgatan'):'B.A.R.',
      ('Wedholms Fisk & Restaurang','Nybrokajen 17'):'Wedholms Fisk',('Restaurant Kajsas Fisk','Hötorget 3'):'Kajsas Fisk',('Wärdshuset Ulla Winbladh','Rosendalsvägen 8'):'Ulla Winbladh',
      ('Mathias Dahlgren Matbaren','Blasieholmshamnen'):'Matbaren Mathias Dahlgren',('Restaurant Tradition','Österlånggatan 1'):'Tradition Gamla stan',('Växthuset','Humlegårdsgatan 26'):'Växthuset Nattklubb',
      ('Fotografiskas café och restaurang','Stadsgårdshamnen'):'Fotografiska'}) else n
    i=slug(name)
    if i in ids: i+='-'+slug(ar)
    if i in ids: miss.append('DUBBLETT '+l); continue
    ids.add(i)
    web=[w for w in (p['websites'] or []) if 'facebook' not in w and 'instagram' not in w]
    soc=(p['socials'] or [])+[w for w in (p['websites'] or []) if w not in web]
    ig=next((s for s in soc if 'instagram' in s),None) or next(iter(soc),None)
    https=lambda u:u and re.sub(r'^http://','https://',u)
    adr=nice(a.get('freeform'))
    street=re.sub(r'[\s,]*\d.*$','',adr)
    if name=='Sturehof': adr='Stureplan 2'
    if adr=='Stockholm': adr=None
    adr=adr and re.sub(r'^(Scandic Sjöfartshotellet|Vasaparken|Spritmuseum|Mittemot T-bana|Nere i T-Banan|Norr Mälarstrand Kajplats 464), ','',adr)
    street=re.sub(r'[\s,]*\d.*$','',adr or '')
    d=desc.strip() or f"{T[ty]} {('på '+street+(',' if ar in('Södermalm','Östermalm','Kungsholmen','Djurgården') else '')+' ') if re.search('gata|väg|gränd|allé',street,re.I) else ''}{'i' } {ar if ar!='City' else 'city'}.".replace('  ',' ').replace('i Södermalm','på Södermalm').replace('i Östermalm','på Östermalm').replace('i Kungsholmen','på Kungsholmen').replace('i Djurgården','på Djurgården')
    out.append(dict(id=i,name=name,address=adr,postcode=a.get('postcode'),area=ar,type=ty,fame=int(tier),lat=round(pt.y,6),lng=round(pt.x,6),desc=d,website=https(web[0]) if web else None,social=https(ig),phone=(p['phones'] or [None])[0],hours=None,sourceId=p['id'],sourceDate=(p['sources'][0]['update_time'] or '')[:10]))
old={b['sourceId']:b for b in json.load(open(root+'/public/data/bars.json'))} if os.path.exists(root+'/public/data/bars.json') else {}
for b in out: b.update({k:old[b['sourceId']].get(k) for k in('hours','hoursDate','hoursSource')} if b['sourceId'] in old else {'hoursDate':None,'hoursSource':None})
json.dump(out,open(root+'/public/data/bars.json','w'),ensure_ascii=False,indent=1)
print(len(out),collections.Counter(b['area'] for b in out),collections.Counter(b['type'] for b in out)); print('\n'.join(miss))
print([ (b['name'],b['address']) for b in out if not re.search(r'\d',b['address'] or '')])
print('utan web',sum(not b['website'] for b in out))
