"""Bygger baskartan (public/data/map/*.json) av Overture Maps: vatten, grönområden, vägar, spår, byggnader, namn.
Kör: python3 tools/build_basemap.py <mapp med parquet-filer>"""
import sys,json,os,collections
import pyarrow.parquet as pq, shapely
from shapely import wkb
from shapely.geometry import box,mapping
from shapely.ops import linemerge,unary_union
src=sys.argv[1]; out=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),'public/data/map'); os.makedirs(out,exist_ok=True)
B=box(17.94,59.285,18.16,59.375); INNER=box(17.995,59.295,18.115,59.355)
rd=lambda t:pq.read_table(f'{src}/{t}.parquet').to_pylist()
def r(c,n): return [r(x,n) for x in c] if isinstance(c[0],(list,tuple)) else [round(c[0],n),round(c[1],n)]
def feat(g,p,n=5):
    m=mapping(g); return {'type':'Feature','properties':p,'geometry':{'type':m['type'],'coordinates':r(m['coordinates'],n)}}
def save(name,fs):
    s=json.dumps({'type':'FeatureCollection','features':fs},ensure_ascii=False,separators=(',',':')); open(f'{out}/{name}.json','w').write(s); print(name,len(fs),len(s)//1024,'kB')
polys=lambda g:[x for x in getattr(g,'geoms',[g]) if x.geom_type=='Polygon' and not x.is_empty]
lines=lambda g:[x for x in getattr(g,'geoms',[g]) if x.geom_type=='LineString']
W=[wkb.loads(p['geometry']) for p in rd('water') if p['subtype'] in('ocean','lake','river','pond','reservoir','canal','water') or p['class']=='bay' and False]
w=unary_union([shapely.make_valid(g.intersection(B)) for g in W if 'Polygon' in g.geom_type])
save('water',[feat(p.simplify(1.5e-5),{}) for p in polys(w) if p.area>2e-8])
G=[wkb.loads(p['geometry']) for t in('land_use','land') for p in rd(t) if p['class'] in('park','wood','forest','garden','cemetery','allotments','meadow','grassland','village_green','recreation_ground','golf_course','nature_reserve') and p['subtype']!='protected']
g=unary_union([shapely.make_valid(x.intersection(B)) for x in G if 'Polygon' in x.geom_type]).difference(w)
save('green',[feat(p.simplify(3e-5),{}) for p in polys(g) if p.area>1.5e-7])
C={'motorway':0,'trunk':0,'primary':1,'secondary':2,'tertiary':3,'residential':4,'living_street':4,'unclassified':4,'pedestrian':5,'service':6,'footway':7,'path':7,'cycleway':7,'steps':7}
R=collections.defaultdict(list); rail=[]
for p in rd('segment'):
    ge=wkb.loads(p['geometry']).intersection(B); fl=[v for f in(p.get('road_flags')or[])+(p.get('rail_flags')or[]) for v in f['values']]
    if p['subtype']=='rail':
        if p['class'] in('standard_gauge','light_rail','tram','narrow_gauge') and 'is_tunnel' not in fl: rail+=lines(ge)
        continue
    if p['subtype']!='road' or p['class'] not in C or 'is_tunnel' in fl: continue
    c=C[p['class']]; n=(p['names'] or {}).get('primary') or ''
    if c==7 or c==6: 
        if p.get('subclass') in('parking_aisle','driveway','sidewalk','crosswalk'): continue
        n=''
        if not ge.intersects(INNER): continue
    R[c,n]+=lines(ge)
def merged(ls):
    m=linemerge(ls) if len(ls)>1 else ls[0]; return lines(m)
major=[];minor=[];paths=[]
for (c,n),ls in R.items():
    if not ls: continue
    for l in merged(ls):
        if l.length<(8e-5 if c<6 else 4e-4): continue
        f=feat(l.simplify(1e-5 if c<6 else 2e-5),{'c':c,**({'n':n} if n else {})})
        (major if c<4 else minor if c<6 else paths).append(f)
save('major',major);save('minor',minor);save('paths',paths)
save('rail',[feat(l.simplify(2e-5),{}) for l in merged(rail)])
bl=[]
for p in rd('building'):
    ge=wkb.loads(p['geometry'])
    if not ge.intersects(INNER) or ge.area<1e-8: continue
    h=p['height'] or 0
    for q in polys(ge): bl.append(feat(shapely.Polygon(q.simplify(1.2e-5).exterior),{'h':round(h)} if h else {}))
save('buildings',bl)
