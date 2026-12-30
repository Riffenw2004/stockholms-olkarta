"""Lägger in åldersgränser i public/data/bars.json. Kör efter build_bars.py. Aldrig en rad utan källa."""
import json,os
f=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))+'/public/data/bars.json'
A={
'sodra-teatern':('23 år på nattklubben, 21 år med gästlista. Konserter från 13 år.','https://sodrateatern.com/uploads/sites/2/2025/05/Entrepolicy2025-2.pdf'),
'debaser-nova':('18 år söndag–torsdag. 20 år fredag, lördag och dag före helgdag (18 år med förköpt biljett).','https://www.debaser.se/faq'),
'fasching':('20 år på nattklubben, oftast 18 år på konserter.','https://www.fasching.se/infor-konsert/faq/'),
'harry-b-james':('18 år','https://harrybjames.se/event/karaoke-night-varje-dag/'),
'stampen':('18 år, vissa discokvällar 20 år','https://www.stampen.se/'),
'o-learys-tele2-arena':('20 år alla dagar från kl. 17','https://olearys.com/sv-se/tolv-stockholm/fraagor-svar/'),
'engelen':('18 år','https://thatsup.se/stockholm/guide/guiden-till-nattklubbar-i-gamla-stan'),
'the-secret-garden':('18 år','https://thatsup.se/stockholm/guide/guiden-till-nattklubbar-i-gamla-stan'),
'cafe-opera':('20 år, onsdagar 18 år','https://nattlist.se/sv/stockholm/20-ar'),
'fallan':('20 år på klubbkvällar','https://nattlist.se/sv/stockholm/20-ar'),
'berns':('23 år på nattklubben, vissa kvällar från 18 år','https://nattlist.se/en/clubs/berns'),
'sturecompagniet':('23 år, ibland 20 år med gästlista','https://sv.app.nightli.se/clubs/atrium-sturecompagniet'),
'hell-s-kitchen':('23 år på helger, 18 år på onsdagar','https://sv.app.nightli.se/faq/what-is-hells-kitchen'),
'tradgarden':('23 år rekommenderas, undantag med gästlista','https://nightli.se/en/clubs/tradgarden'),
'end-nightclub':('18 år med godkänd gästlista','https://nightli.se/en/clubs/end'),
'spy-bar':('23 år, ibland lägre på onsdagar','https://sv.app.nightli.se/nightclubs/spy-bar'),
'international-bar':('18 år','https://www.openstreetmap.org/node/7143409697'),
'huset-under-bron':('23 år rekommenderas','https://nightli.se/en/clubs/under-bron'),
'golden-hits':('23 år','https://nightli.se/en/clubs/golden-hits'),
'tak':('21 år måndag–torsdag, 23 år fredag–lördag. Yngre i målsmans sällskap.','https://tak.se/faq'),
'stockholm-under-stjarnorna':('Från kl. 16: 21 år söndag–torsdag, 23 år fredag–lördag. Yngre i målsmans sällskap.','https://www.sthlmunderstjarnorna.com/info/'),
'lemon-bar':('25 år fredag och lördag','https://thatsup.se/stockholm/guide/kungsholmens-och-vasastans-basta-nattklubbar'),
'cliff-barnes-branneri':('23 år','https://thatsup.se/stockholm/guide/kungsholmens-och-vasastans-basta-nattklubbar'),
'side-track':('18 år','https://orebrofronten.se/ekonomi/gay-bar-stockholm-guide/'),
}
B=json.load(open(f)); assert not set(A)-{b['id'] for b in B},set(A)-{b['id'] for b in B}
for b in B: b['age']=dict(zip(('text','url'),A[b['id']])) if b['id'] in A else None
json.dump(B,open(f,'w'),ensure_ascii=False,indent=1); print(len(A),'åldersgränser')
