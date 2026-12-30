"""Skriver public/data/prices.json: priser ur öppna källor, alltid med länk. Lägg till rader här, aldrig utan källa.
Rad: bar-id ; pris ; cl (tom=okänd) ; H=happy hour ; villkor ; källdatum (tom=okänt) ; url"""
import json,os
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
V='https://vadkostarolen.se/'; C='https://cheapbeerinstockholm.com/2025/02/'
rows=[]
for i,p,u in [('carmen',49,'carmen'),('kvarnen',86,'restaurang-kvarnen'),('tjoget',86,'tjoget'),('akkurat',79,'akkurat'),('sturehof',96,'sturehof'),('man-in-the-moon',98,'man-in-the-moon'),('olverket',39,'olverket'),('morfar-ginko',88,'morfar-ginko'),('krogen-soldaten-svejk',92,'krogen-soldaten-vejk'),('garlic-shots',69,'garlic-shots'),('zum-franziskaner',88,'zum-franziskaner'),('wirstroms-pub-city',72,'wirstroms-pub-city'),('the-liffey',79,'the-liffey'),('brewdog-kungsholmen',85,'brewdog-kungsholmen'),('malarpaviljongen',84,'malarpaviljongen'),('orangeriet',89,'orangeriet'),('roda-huset',90,'roda-huset'),('harry-b-james',74,'harry-b-james'),('the-bishops-arms-vasagatan',86,'the-bishops-arms-vasagatan-stockholm'),('the-bishops-arms-odengatan',79,'the-bishops-arms-odengatan-stockholm'),('the-international-bar-kungsholmen',55,'international-bar-kungsholmen'),('the-old-brewer-vasastan',75,'the-old-brewer-vasastan'),('the-soap-bar',86,'soap-bar')]:
    rows.append((i,p,None,0,'Från-pris',None,V+'bar/'+u))
for i,p in [('oliver-twist',71),('half-way-inn',82),('soders-hjarta',82),('snaps-bar-bistro',79),('the-londoner',75),('o-learys-ostermalm',82),('charles-dickens',69),('big-ben-pub',76),('lowenbrau',58)]:
    rows.append((i,p,None,0,'Från-pris',None,V+'billig-ol-stockholm'))
for i,p in [('pelikan',87),('brewdog-sodermalm',95),('omnipollos-hatt',98),('dovas-hornstull',45),('dovas-hornsgatan',49)]:
    rows.append((i,p,None,0,'Från-pris',None,V+'billig-ol-sodermalm'))
rows+=[('amici-nostri',65,40,0,'Ordinarie pris',None,V+'billig-ol-sodermalm'),('amici-nostri',39,40,1,'Happy hour',None,V+'billig-ol-sodermalm'),
('stage-bar-och-kok',49,None,0,'',None,'https://under40kr.se/en/stockholm'),
('pinocchio-kok-och-bar',49,40,0,'Efter kl. 19','2025-02-18',C+'18/pinocchio-kok-bar-sodermalm/'),('pinocchio-kok-och-bar',35,40,1,'Före kl. 19','2025-02-18',C+'18/pinocchio-kok-bar-sodermalm/'),
('krukan',49,40,0,'Hela dagen','2025-02-17',C+'17/krukan-sportbar-sodermalm/'),
('lion-bar-mariatorget',45,40,0,'Ordinarie pris','2025-02-16',C+'16/lion-bar-mariatorget/'),('lion-bar-mariatorget',35,40,1,'Till kl. 19','2025-02-16',C+'16/lion-bar-mariatorget/'),
('wirstroms-pub',42,40,0,'Ordinarie pris','2025-02-09',C+'09/wirstroms-pub/'),('wirstroms-pub',39,40,1,'Kl. 15–18','2025-02-09',C+'09/wirstroms-pub/'),
('snovit',45,40,0,'Ordinarie pris','2025-02-18',C+'18/snovit-bar-restaurang-sodermalm/'),
('pub-anchor',59,40,0,'Ordinarie pris','2025-02-18',C+'18/1021/'),
('retro-bar-restaurant',54,40,0,'Ordinarie pris','2025-02-18',C+'18/retro-bar-restaurant-vasastan/'),('retro-bar-restaurant',42,40,1,'Till kl. 18','2025-02-18',C+'18/retro-bar-restaurant-vasastan/')]
# Menyer publicerade på TheFork (40 cl). Priset är den billigaste vanliga fatölen på menyn.
F='https://www.thefork.se/restaurang/'
for i,p,ol,u in [('phil-s-burger',67,'Carlsberg Export','phil-s-sodermalm-sportbar-r719838'),('happy-india',59,'Fatöl','happy-india-r845357'),('stavros-taverna',89,'Norrlands Guld Export','stavros-taverna-r76220'),('bryggans-kok-bar',85,'Norrlands Guld','bryggans-kok-bar-r744897'),('rydbergs-bar-matsal',82,'Eriksberg / Carlsberg Export','restaurang-rydbergs-r839177'),('mellow-bar',78,'Menabrea','mellow-r48155'),('saffran',59,'Carlsberg Export','saffran-r208347'),('brasserie-astrid',86,'Poretti','brasserie-astrid-r861967'),('the-public-sundbyberg',72,'Norrlands Guld','the-public-sundbyberg-r54243'),('pickwick-restaurant-pub',79,'Eriksberg Karaktär','pickwick-r48302'),('big-ben-pub',76,'Carlsberg Hof / Falcon Export','the-big-ben-r521841')]:
    rows.append((i,p,40,0,ol+', enligt menyn',None,F+u+'/meny'))
# Priser lästa direkt på respektive bars sida av lookup_prices.py. De ersätter äldre uppgifter, men inte menypriser med känd storlek.
L=json.load(open(root+'/tools/looked_up.json')) if os.path.exists(root+'/tools/looked_up.json') else {'matches':[]}
# Granskade för hand: samma namn men en annan bar
FEL={'the-bishops-arms-gamla-stan','tennstopet-grill','klubb-gota','berns-asiatiska','nya-bar-08','bananas'}
menu={r[0] for r in rows if r[6].startswith(F)}
for i,slug,_ in L['matches']:
    ol=[(p,n) for n,p in L['pages'][slug]['offers'] if n not in('Cider','Vin') and p]
    if not ol or i in menu or i in FEL: continue
    p,n=min(ol); assert 20<=p<=200,(i,p)
    rows=[r for r in rows if r[0]!=i or r[3]]+[(i,p,None,0,(n if n!='Stor stark' else '')+(' · ovanligt lågt, kontrollera på plats' if p<35 else ''),None,V+'bar/'+slug)]
rows=[r for r in rows if r[0] not in menu or r[3] or r[6].startswith(F)]
ids={b['id'] for b in json.load(open(root+'/public/data/bars.json'))}
assert not [r[0] for r in rows if r[0] not in ids],[r[0] for r in rows if r[0] not in ids]
json.dump([dict(barId=i,price=p,cl=c,hh=bool(h),note=n,sourceDate=d,readAt='2026-12-30',url=u) for i,p,c,h,n,d,u in rows],open(root+'/public/data/prices.json','w'),ensure_ascii=False,indent=0)
print(len(rows),'priser,',len({r[0] for r in rows}),'barer')
