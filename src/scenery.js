import {village,ticketDetails,terrace} from './architecture.js'
import * as T from 'three/webgpu'
import {V,Batch,group,mesh,solid,clamp,mix,random,label,disposeGroup} from './geometry.js'
import {distance,point,bearing,prepare,at,nearest} from './routes.js'
import {person} from './people.js'

const timber=0x844523,wood=0x583424,white=0xfafaff,metal=0x435364,glass=0x244463,red=0xdb3014,yellow=0xffb214,navy=0x112638
function lodge(w,d,f,detail,seed){
 const b=new Batch(),rng=random(seed),h=f*3.12,facade=[0xf3d3a5,0xd8b395,0xcaab8b,0xc78255,0xfbe0bb][seed%5]
 b.box(facade,0,h*.5-2,0,w,h+4,d).box(0x81776b,0,-.53,0,w+.13,3.4,d+.15)
 const pitched=f<5
 if(pitched){
  for(const s of [-1,1]){
   const x=s*w*.262
   b.box(wood,x,h+.057*w,0,w*.56+.6,.41,d+1.6,0,0,-s*.28)
   b.box(white,x,h+.057*w+.31,0,w*.56+.62,.34,d+1.64,0,0,-s*.28)
   b.box(timber,0,h-.3,d*.5*s,w,.68,.16)
  }
  for(let j=0;j<6;j++)b.box(wood,0,h+j*w*.022,0,w*(1-j/7),w*.023,d)
 }else b.box(white,0,h,0,w+.6,.56,d+.6)
 b.box(0x85685a,w*.28,h+.52,-d*.29,.84,2.7,.82).box(white,w*.28,h+1.91,-d*.29,1.06,.23,1.06)
 for(let k=0;k<(detail?4:2);k++){
  const s=k%2?1:-1,a=k>=2?1:0,W=a?d:w,D=a?w:d
  function panel(c,x,y,z,u,v,t){b.box(c,a?z*s:x,y,a?x:z*s,a?t:u,v,a?u:t)}
  const count=Math.max(1,Math.floor(W/3.4))
  for(let i=0;i<f;i++){
   const y=1.64+i*3.1
   if(!detail){panel(i===0?timber:glass,0,y,D*.5+.02,W*.88,1.18,.09);continue}
   for(let j=0;j<count;j++){
    const x=((j+.5)/count-.5)*W
    panel(wood,x,y,D*.5+.025,1.85,1.88,.16)
    panel(rng()<.19?0xffb858:glass,x,y,D*.5+.135,1.58,1.56,.09)
    panel(timber,x,y,D*.5+.2,.09,1.57,.1)
    panel(white,x,y-.88,D*.5+.22,2,.13,.34)
    if(f<5)for(let m of [-1,1])panel(timber,x+1.15*m,y,D*.5+.11,.4,1.83,.14)
   }
   if(i&&k<2){
    panel(wood,0,y-1.44,D*.5+.5,W+.2,.21,1.21);panel(white,0,y-.43,D*.5+1.15,W,.11,.17)
    panel(timber,0,y-.54,D*.5+1.15,W,.16,.14)
    for(let j=0;j<W*2;j++)panel(timber,j/2-W/2,y-.92,D*.5+1.15,.154,.93,.133)
   }
  }
 }
 return b.geom()
}
function tower(x,z,h,c){
 const b=new Batch()
 b.line(c,x,h-5,z,x,h+34,z,13,13,48)
 for(let j=0;j<10;j++){
  for(let i=0;i<28;i++){
   const r=i*Math.PI/14
   b.box(0x2c465d,x+Math.sin(r)*13,h+j*3.24+2,z+Math.cos(r)*13,1.4,1.69,.23,0,r)
  }
 }
 b.line(white,x,h+34,z,x,h+34.9,z,13.8,13.8,48)
 b.line(metal,x,h+34.9,z,x,h+36,z,9,9,32)
 b.line(white,x,h+36,z,x,h+36.5,z,9.4,9.4,32)
 return b.geom()
}
function chair(kind){
 const b=new Batch()
 const pod=/gondola|cable_car|mixed_lift/.test(kind)
 if(pod){
  b.box(red,0,-.04,0,2.63,.63,1.91)
  b.box(glass,0,.92,0,2.56,1.48,1.89)
  b.box(red,0,1.7,0,2.66,.22,1.94)
  b.box(white,0,1.86,0,2.43,.15,1.72)
  for(let i=-1;i<=1;i++)for(let j of [-1,1])b.box(navy,i*1.25,.95,0,.068,1.55,1.95).box(navy,0,.91,j*.9,2.62,1.55,.066)
  b.line(metal,0,1.85,0,0,3.9,0,.092)
 }else if(/chair/.test(kind)){
  b.box(navy,0,.48,-.08,3,.13,.68).box(0x31526a,0,.86,-.399,3,.73,.115,-.12)
  for(let i=-2;i<=2;i++){
   b.box(0x24455b,i*.59,.549,-.03,.565,.077,.564)
   b.box(0x213348,i*.59,.89,-.31,.551,.56,.131,-.12)
   b.box(red,i*.59,1.155,-.28,.54,.064,.128,-.12)
   b.line(metal,i*.59,.97,.44,i*.59,.985,.517,.029)
  }
  b.line(navy,-1.29,.955,.44,1.29,.955,.44,.047)
  b.line(metal,0,3.91,-.26,0,3.85,.25,.107)
  for(let j of [-.25,.25])b.line(navy,-.155,3.97,j,.155,3.97,j,.124)
  for(const s of [-1,1]){
   b.line(metal,s*1.5,.41,-.08,s*1.5,1.95,-.08,.057)
   b.line(metal,s*1.5,1.95,-.08,0,2.5,0,.057)
  }
  b.line(metal,0,2.5,0,0,3.9,0,.07).line(metal,-1.47,.96,.44,1.47,.96,.44,.044)
  for(const s of [-1,1])b.line(metal,s*1.5,.96,.44,s*1.5,.96,-.08,.044)
 }else b.line(metal,0,3.9,0,0,.65,0,.028).line(red,-.34,.65,0,.34,.65,0,.058)
 b.box(metal,0,3.9,0,.18,.17,.68)
 const g=b.geom();g.userData.shared=true;return g
}
function car(){
 const b=new Batch()
 b.box(navy,0,.59,0,1.86,.81,4).box(red,0,.817,0,1.9,.45,4.04)
 b.box(glass,0,1.22,-.16,1.74,.78,2.62).box(red,0,1.66,-.16,1.84,.13,2.72)
 b.box(white,0,1.738,-.16,1.76,.072,2.62)
 for(const s of [-1,1]){
  b.box(red,s*.82,1.25,-.1,.14,.81,.09)
  b.box(0xff2414,s*.66,.81,-2.04,.48,.231,.08)
  b.box(white,s*.68,.86,2.04,.479,.2,.1)
  b.box(metal,s*.46,1.87,-.16,.097,.22,2.36)
  for(const j of [-1,1]){
   b.line(0x171b20,.74*s,.41,j*1.37,s*1.04,.41,j*1.37,.393)
   b.line(metal,1.04*s,.41,j*1.37,s*1.06,.41,j*1.37,.21)
   b.box(red,s*.82,1.26,j*1.25-.16,.148,.76,.16)
  }
 }
 b.box(white,0,.672,-2.056,.57,.18,.05)
 b.box(0x0f5e68,0,2.02,-.16,.5,.12,2.44)
 return b.geom()
}
export function ribbon(line,width,material,height,step=4,lift=.07){
 if(!line.s)prepare(line)
 const pos=[],idx=[],stripe=[],n=Math.ceil(line.len/step),cols=Math.ceil(width/3.5)+1
 for(let i=0;i<=n;i++){
  const d=line.len*i/n,p=at(line,d),a=bearing(at(line,d-7),at(line,d+7))
  for(let j=0;j<cols;j++){
   const v=width*(j/(cols-1)-.5),[x,z]=point(p,a+Math.PI/2,v)
   pos.push(x,height(x,z)+lift,z);stripe.push(v)
   const k=i*cols+j
   if(i&&j)idx.push(k-cols-1,k-1,k-cols,k-cols,k-1,k)
  }
 }
 const g=new T.BufferGeometry();g.setIndex(idx);g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('stripe',new T.Float32BufferAttribute(stripe,1));g.computeVertexNormals()
 const m=mesh(g,material);m.castShadow=false;return m
}
export function scenery(view,a){
 const {scene,terrain:{height:H,surface}}=view
 const hut=group(scene),counter=group(scene),buildings=group(scene),nearby=group(scene)
 for(const [x,z,c] of a.towers)mesh(tower(x,z,H(x,z),c),solid,scene)
 const road=prepare({p:a.road}),vehicle=mesh(car(),solid,scene)
 const runMat=new T.MeshLambertMaterial({color:0x727781,side:T.DoubleSide})
 scene.add(ribbon(road,9,runMat,H,3,.135))
 const markings=new Batch()
 for(let s=0;s<road.len;s+=12){
  const [x,z]=at(road,s),[X,Z]=at(road,s+4)
  markings.line(white,x,H(x,z)+.176,z,X,H(X,Z)+.176,Z,.067)
 }
 markings.bake(scene)
 let bx=Infinity,bz=Infinity
 function town([x,z]){
  if(Math.hypot(x-bx,z-bz)<146)return
  bx=x;bz=z;disposeGroup(buildings)
  const b=village()
  for(let i=0;i<a.houses.length;i++){
   const [X,Z,w,d,r,f]=a.houses[i],dist=Math.hypot(x-X,z-Z)
   if(dist>1800||Math.hypot(X-counter.position.x,Z-counter.position.z)<w*.58+6||Math.hypot(X-hut.position.x,Z-hut.position.z)<w*.58+9)continue
   const h=H(X,Z)
   if(dist>185)b.add(X,Z,h,w,d,r,f,i)
   else mesh(lodge(w,d,f,true,i),solid,buildings,X,h,Z).rotation.y=r
  }
  b.finish(buildings)
 }
 const clerk=person('walk',4)
 clerk.root.position.set(0,.15,.63);counter.add(clerk.root)
 const booth=new Batch()
 booth.box(timber,0,.34,0,4,1.63,2.8).box(wood,0,1.5,-1,4,3.3,.42)
 for(const s of [-1,1])booth.box(timber,1.9*s,1.46,0,.28,3.3,2.7)
 booth.box(wood,0,2.64,0,4.68,.42,3.64).box(white,0,2.94,0,4.74,.26,3.72).box(wood,0,1.09,1.3,4,.14,.77)
 booth.bake(counter);ticketDetails(counter)
 const sign=mesh(new T.PlaneGeometry(3.75,.75),label('SKIPASS', '#df3915'),counter,0,2.34,1.88)
 const frsign=label('FORFAITS','#154796'),itsign=sign.material
 mesh(lodge(12,8,2,true,8),solid,hut,0,-.2,-7.58)
 const dine=terrace(hut)
 function locate(obj,p,angle,dist){
  const q=point(p,angle,dist)
  obj.position.set(q[0],H(...q),q[1]);obj.rotation.y=angle+Math.PI
 }
 function base(p,angle,fr){
  locate(counter,p,angle,7);sign.material=fr?frsign:itsign
  locate(vehicle,p,angle-1.15,6)
 }
 const cabins={},liftGroup=group(scene)
 let carriers=[],lx=Infinity,lz=Infinity
 for(const l of a.lifts){
  prepare(l);l.spans=Math.ceil(l.len/84)
  l.nodes=Array.from({length:l.spans+1},(_,i)=>{
   const d=l.len*i/l.spans,p=at(l,d)
   const low=/drag|t-bar|platter|rope|magic/.test(l.type)
   return H(...p)+(i===0||i===l.spans?4.4:low?5.5:12.5)
  })
  cabins[l.type]??=chair(l.type)
 }
 function cable(l,s,side=1){
  const f=clamp(s/l.len)*l.spans,i=Math.min(l.spans-1,Math.floor(f)),t=f-i
  const yaw=bearing(at(l,s-8),at(l,s+8))
  const [x,z]=point(at(l,s),yaw+Math.PI/2,2*side)
  return {x,z,y:Math.max(H(x,z)+.23,mix(l.nodes[i],l.nodes[i+1],t)-3.9-4*t*(1-t)*.8),yaw}
 }
 const playerCabin=group(scene)
 const riders=[-1,1].map((s,i)=>{
  const rider=person('seat',i?2:6)
  rider.root.position.x=s*.64
  for(const k of [-1,1]){
   const ski=new Batch()
   ski.box(i?red:yellow,k*.163,-.005,.47,.115,.054,1.52).box(navy,k*.163,.036,1.282,.115,.047,.149,-.45)
   ski.bake(rider.root)
  }
  scene.add(rider.root);return rider
 })
 function lifts(p,time,ride){
  const [x,z]=p
  if(Math.hypot(x-lx,z-lz)>130){
   disposeGroup(liftGroup);carriers=[];lx=x;lz=z
   const b=new Batch()
   for(const l of a.lifts){
    const n=nearest(l,p)
    if(n.d>720)continue
    for(let i=0;i<=l.spans;i++){
     const d=l.len*i/l.spans,q=at(l,d),h=l.nodes[i],a=bearing(at(l,d-4),at(l,d+4))
     if(distance(p,q)>880)continue
     const [u,v]=q
     b.line(metal,u,H(...q)-1,v,u,h,v,.48,.27)
     b.box(metal,u,h-.16,v,5,.36,.46,0,a)
     if(!i||i===l.spans)b.box(red,u,h+.13,v,6.7,1.26,7,0,a).box(white,u,h+.87,v,6.8,.31,7.2,0,a)
     for(const s of [-1,1]){
      const [m,k]=point(q,a+Math.PI/2,2*s)
      b.box(navy,m,h-.14,k,.35,.3,2.24,0,a)
      if(i===l.spans)continue
      for(let j=0;j<6;j++){
       const A=cable(l,d+l.len/l.spans*j/6,s),B=cable(l,d+l.len/l.spans*(j+1)/6,s)
       b.line(navy,A.x,A.y+3.9,A.z,B.x,B.y+3.9,B.z,.049,.049,5)
      }
     }
    }
    for(let i=0;i<Math.ceil(l.len/61);i++)for(let s of [-1,1]){
     const m=mesh(cabins[l.type],solid,liftGroup);carriers.push({l,m,s,d:i*61})
    }
   }
   if(b.i.length)b.bake(liftGroup)
  }
  for(const {l,m,s,d} of carriers){
   const travel=(d+time*5)%l.len,j=s===1?travel:l.len-travel,q=cable(l,j,s)
   m.visible=Math.hypot(q.x-x,q.z-z)<690&&!(ride?.l===l&&s===1&&Math.abs(j-ride.s)<15)
   m.position.set(q.x,q.y,q.z);m.rotation.y=q.yaw+(s===1?0:Math.PI)
  }
  playerCabin.visible=!!ride
  for(const [i,rider] of riders.entries()){
   rider.root.visible=ride?.l.type==='chair_lift'
   if(rider.root.visible){
    const q=cable(ride.l,ride.s)
    const [x,z]=point([q.x,q.z],q.yaw+Math.PI/2,i?.64:-.64)
    rider.root.position.set(x,q.y,z)
    rider.root.rotation.y=q.yaw
    rider.pose(0,time*1.5+i*17,.25)
   }
  }
  if(ride){
   if(playerCabin.children[0]?.geometry!==cabins[ride.l.type]){playerCabin.clear();mesh(cabins[ride.l.type],solid,playerCabin)}
   const q=cable(ride.l,ride.s);playerCabin.position.set(q.x,q.y,q.z);playerCabin.rotation.y=q.yaw
  }
 }
 let rx=Infinity,rz=Infinity
 function tracks(p){
  if(Math.hypot(p[0]-rx,p[1]-rz)<100)return
  ;[rx,rz]=p
  disposeGroup(nearby)
  const b=new Batch()
  for(const r of a.runs){
   const {d,s}=nearest(r,p)
   if(d>375)continue
   const low=Math.max(0,s-415),high=Math.min(r.len,s+415)
   const path=[at(r,low),...r.p.filter((_,i)=>r.s[i]>low&&r.s[i]<high),at(r,high)]
   nearby.add(ribbon({p:path},r.width,surface,H))
   for(let j=Math.ceil(low/52)*52;j<high;j+=52){
    const rot=bearing(at(r,j-8),at(r,j+8))
    for(const sign of [-1,1]){
     const [x,z]=point(at(r,j),rot+Math.PI/2,r.width*.5*sign),y=H(x,z),c=[0x197945,0x177dcc,red,navy,yellow][r.diff]
     b.line(c,x,y-.46,z,x,y+2.1,z,.052).line(white,x,y+1.61,z,x,y+1.89,z,.059)
     if(sign===1||j%104===0)b.line(c,x,y-.15,z,x,y+1,z,.17)
    }
   }
  }
  if(b.i.length)b.bake(nearby)
 }
 function update(p,time,ride,mode){
  hut.visible=mode==='meal'||Math.hypot(p[0]-hut.position.x,p[1]-hut.position.z)<185
  if(mode==='drive')vehicle.visible=true
  town(p);lifts(p,time,ride);tracks(p)}
 return {update,dine,base,cable,road,vehicle,counter,hut,locate}
}
