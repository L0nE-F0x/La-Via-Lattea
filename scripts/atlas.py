import json,sys,math,collections
import numpy as np
from shapely.geometry import Polygon,LineString,Point
from shapely.ops import linemerge,unary_union
from PIL import Image,ImageDraw
import networkx as nx
data=json.load(open(sys.argv[1]))
def xy(lon,lat):return round((lon-6.88)*78900,1),round((44.96-lat)*111130,1)
ways=[(i,t,[xy(*p) for p in pts]) for i,(t,pts) in data.items() if not i.startswith('r')]
grid=np.fromfile('public/height.bin','<u2').reshape(2048,2048)
def H(p):return round(grid[round((p[1]+24576)/24),round((p[0]+32768)/24)]/8)
def good(p):
 x,z=p
 return -15000<x<3160 and -7710<z<7850
def clean(p,eps=1.6):return list(LineString(p).simplify(eps).coords)
bases=[('Sestriere',59,412,2035),('Borgata',806,-950,1840),('Pragelato',3012,-3148,1600),("Sauze d’Oulx",-1563,-7330,1509),('Jouvenceaux',-2416,-7003,1380),('Sansicario',-4850,-406,1700),('Cesana Torinese',-6519,1562,1354),('Claviere',-10136,2392,1760),('Montgenèvre',-12369,3318,1850)]
areas=[dict(name=n,p=[x,z],h=h) for n,x,z,h in bases]
def base(p):
 x,z=p
 if x>2200 and z>-1900:return 1
 if z>3000 and -9500<x<-6700:return 7
 if -3800<x<2000 and z<-2050:return 3
 return min(range(len(areas)),key=lambda i:math.dist(p,areas[i]['p']))
mask=Image.new('L',(5600,4000))
draw=ImageDraw.Draw(mask)
def px(p):return [((x+20000)/5,(z+9000)/5) for x,z in p]
for _,t,p in ways:
 if (t.get('landuse')=='forest' or t.get('natural')=='wood') and len(p)>2:draw.polygon(px(p),1)
runs=[];lifts=[];houses=[];huts=[];border=[];graph=nx.Graph()
groups=collections.defaultdict(list)
joins={44394877:1258678037,1258678034:44394878,100875578:1258651620,1258678033:49369247,1258678035:54611747,1258678036:233500945,100627252:1033917540}
liftways={}
for i,t,p in ways:
 if len(p)<2:continue
 if t.get('admin_level')=='2':border.append(clean(p,3))
 if t.get('highway') in ('primary','secondary','trunk','tertiary','unclassified','primary_link','secondary_link','trunk_link','residential'):
  for u,v in zip(p,p[1:]):graph.add_edge(u,v,weight=math.dist(u,v)*(1 if t.get('ref') else 1.4))
 if not good(p[0]):continue
 name=t.get('name','')
 if t.get('aerialway') and t.get('aerialway') not in ('station','pylon') and 'fermé' not in name and p[0]!=p[-1]:
  liftways[int(i[1:])]=(t,p)
 if t.get('piste:type')=='downhill':
  if p[0]==p[-1]:
   draw.polygon(px(p),3);continue
  name=t.get('piste:name',name) or t.get('piste:ref','Link')
  if 'fermé' in name or 'abbandono' in name:continue
  groups[name,t.get('piste:difficulty')].append(p)
 if t.get('building') and len(p)>3 and i not in ('w217534427','w217624706','w217729444'):
  b=Polygon(p);r=b.minimum_rotated_rectangle
  if b.area<48 or r.area>3200 or r.area<1:continue
  q=list(r.exterior.coords)
  w,d=math.dist(q[0],q[1]),math.dist(q[1],q[2])
  if min(w,d)<4:continue
  x,z=r.centroid.coords[0]
  ang=math.atan2(q[0][1]-q[1][1],q[1][0]-q[0][0])
  f=t.get('building:levels','')
  f=min(10,int(f)) if f.isdigit() else (5 if b.area>400 else 3 if b.area>180 else 2)
  houses.append([round(x,1),round(z,1),round(w*.9,1),round(d*.9,1),round(ang,3),max(1,f)])
  draw.polygon(px(p),2)
for i,j in joins.items():
 t,p=liftways[j];liftways[j]=(t,p+liftways.pop(i)[1][1:])
for i,(t,p) in liftways.items():
 name=t.get('name','Carpet')
 if i in joins.values():name=name.removesuffix(' 1')
 name=name.removeprefix('TSD4 ').removeprefix('TMX ').removeprefix('TCD 10 ')
 if t['aerialway']=='magic_carpet' and not t.get('name'):name+=' · '+areas[base(p[0])]['name']
 lifts.append(dict(name=name,p=clean(p),type=t['aerialway'],area=base(p[0]),h=H(p[-1]),id=i))
 draw.line(px(p),2,3)
for (name,difficulty),parts in groups.items():
 paths=linemerge(parts)
 for line in paths.geoms if paths.geom_type!='LineString' else [paths]:
  p=clean(line.coords,1)
  if line.length<5:continue
  if H(p[0])<H(p[-1])-2:p.reverse()
  diff={'novice':0,'easy':1,'intermediate':2,'advanced':3,'expert':3,'freeride':4}.get(difficulty,1)
  width=10 if name=='Link' else 19 if line.length<130 else 28 if diff!=4 else 9
  runs.append(dict(name=name,p=p,diff=diff,width=width,area=base(p[len(p)//2]),h=H(p[0])))
  draw.line(px(p),3,round(width/5+1.5))
for i,t,p in ways:
 if t.get('name') in ('Baita Gimont','Bar Ristorante Alpette','La Tana della Volpe','Chalet Raggio di Sole','Capanna Mollino','La Marmotta','La Coche','Orso Bianco','La Baita','Boeuf Soleil','Clot Bourget','Les Terrasses','Restaurant d’Altitude “Les Anges”','Chalet Col Saurel','La Madia','Rifugio bar Monterotta','Il Capret','Bar Ristorante Chisonetto') and t.get('amenity') in ('restaurant','bar','cafe'):
  huts.append(dict(name=t['name'].replace('Restaurant d’Altitude “Les Anges”','Les Anges'),p=p[0],area=base(p[0]),h=H(p[0])))
def snap(p):return min(graph,key=lambda q:math.dist(q,p))
road=nx.shortest_path(graph,snap((5,345)),snap((-12400,3230)),weight='weight')
print('road',road[0],road[-1],LineString(road).length,min(x for x,z in road),min(z for x,z in road))
draw.line(px(road),2,4)
for ar in areas:
 x,y=px([ar['p']])[0]
 draw.ellipse((x-3,y-3,x+3,y+3),2)
for lines in (runs,lifts,huts):lines.sort(key=lambda l:(l['area'],l['name'],-len(l['p'])))
print(len(runs),len(lifts),len(houses),len(huts),sum(LineString(r['p']).length for r in runs)/1000)
print([(r['name'],r['p'][0],r['p'][-1]) for r in runs if 'Kandahar' in r['name']])
print([(l['name'],l['h']) for l in lifts[:15]])
# Store four two-bit cover values per byte
m=np.array(mask).reshape(-1,4)
(m[:,0]+m[:,1]*4+m[:,2]*16+m[:,3]*64).tofile('public/cover.bin')
json.dump(dict(areas=areas,runs=runs,lifts=lifts,huts=huts,houses=houses,border=border,road=clean(road,.75),towers=[[-76,449,0xbd3922],[-251,456,0xf6ead2]]),open('public/atlas.json','w'),ensure_ascii=False,separators=(',',':'))
