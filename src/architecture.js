import * as T from 'three/webgpu'
import {Batch,V,mesh,random,group,label} from './geometry.js'
import {person} from './people.js'
const wood=0x543323,beam=0x78492a,snow=0xfffbef,iron=0x252830
function facades(){
 const c=document.createElement('canvas');c.width=c.height=512
 const ctx=c.getContext('2d'),rng=random(15)
 function rect(x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
 rect(0,0,512,512,'#eeeeed')
 for(let a=0;a<4;a++)for(let j=0;j<4;j++){
  const x=a*128,y=j*128
  rect(x,y,128,19,'#c4b9ab');rect(x+20,y+17,89,85,'#a89780')
  rect(x+25,y+20,79,85,'#2e3343')
  rect(x+30,y+25,68,78,rng()<.17?'#ffc570':rng()<.5?'#576776':'#434953')
  rect(x+31,y+26,65,23,'#dbe4e938')
  rect(x+63,y+23,5,74,'#2a2e36')
  rect(x,y+74,128,4,'#464349')
  for(let k=0;k<128;k+=10)rect(x+k,y+77,4,28,'#5a4b40')
  rect(x,y+102,128,13,'#645749');rect(x,y+100,128,5,'#fff');rect(x,y+115,128,15,'#a89b91')
 }
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping
 return new T.MeshLambertMaterial({map:t,vertexColors:true,side:T.DoubleSide})
}
const walls=facades()
export function village(){
 const b=new Batch(),uv=[],roof=new Batch(),cube=new T.BoxGeometry()
 return {
  add(x,z,h,w,d,r,f,i){
   const floors=f+2
   b.add(cube,[0xf9e4cf,0xe9d9c8,0xd89765,0xeedbb7,0xa9826a,0xefe5df,0xb5a190][i%7],x,h+1.55*(f-2),z,w,floors*3.1,d,new T.Quaternion().setFromAxisAngle(V(0,1,0),r))
   for(let j=0;j<24;j++)uv.push(cube.attributes.uv.getX(j)*Math.max(1,Math.round((j<8?d:w)/3.65))/4,cube.attributes.uv.getY(j)*floors/4)
   const y=h+f*3.1
   roof.box(wood,x,y,z,w+1,.68,d+1,0,r)
   if(f>=5)roof.box(snow,x,y+.51,z,w+1.14,.51,d+1.14,0,r)
   else for(const s of [-1,1]){
    const off=d*.255*s
    roof.box(snow,x+off*Math.sin(r),y+.44+d*.058,z+off*Math.cos(r),w+1.25,.44,d*.55+.45,s*.19,r)
   }
   roof.box(wood,x+w*.14,y+1,z,.91,2.78,1,0,r)
  },
  finish(parent){
   if(!b.i.length)return
   const g=b.geom();g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
   mesh(g,walls,parent).castShadow=false;roof.bake(parent).castShadow=false
  }
 }
}
const rng=random(87)
function plank(b,x,y,z,w,h,d,col=beam){
 b.box(col,x,y,z,w,h,d)
 for(let i=0;i<6;i++)b.box(i%2?0x522e18:0xc28448,x+rng()*w*.5-w*.25,y+h*(rng()-.5)*.85,z+d*.5,w*rng()*.46,.002+rng()*.005,.003)
}
function rack(b,x,z){
 b.box(wood,x,.87,z,2.5,.123,.1)
 for(let s of [-1,1])b.box(wood,x+1.12*s,.47,z,.124,1.04,.23)
 for(let j=0;j<5;j++)for(let s of [-1,1]){
  const px=x-1+j*.43+s*.071,h=1.44+rng()*.32,c=[0x136fb2,0xff4f1b,0x239986,0xfbb727,0xa72d2e][j]
  b.box(c,px,h/2,z+.17,.114,h,.051,-.18,0,.06)
  b.ball(c,px-.04,h-.017,z+.017,.057,.081,.034)
  b.box(iron,px,.6,z+.264,.104,.264,.094,-.18)
  b.box(snow,px-.029,h-.202,z+.077,.116,.073,.031,-.18)
 }
}
function garland(b,y,z,w){
 for(let i=0;i<w*13;i++){
  const x=i/13-w/2
  b.ball(i%2?0x1b4838:0x30553a,x,y+rng()*.06,z,.119,.1,.084,.23,0,Math.cos(i))
  if(i%3===0)b.ball(i%6?0xf45723:0xffc546,x,y-.05,z+.066,.052,.064,.056)
 }
}
export function ticketDetails(counter){
 const b=new Batch()
 for(let j=0;j<13;j++)plank(b,0,1.02-j*.122,1.406,4,.114,.05,j%3?0xa26131:beam)
 for(let s of [-1,1]){
  b.box(wood,s*1.47,1.55,1.38,.121,1.76,.16)
  b.box(0x2e5076,s*1.73,1.59,1.39,.32,.99,.089)
  b.box(0xf9efe5,s*1.13,1.6,1.4,.52,.73,.047)
  for(let i=0;i<6;i++)b.box(i%3?0x1b3652:0xe4401b,s*1.13,1.87-i*.104,1.43,.42,.051,.012)
  b.box(0xece7dd,s*1.71,1.24,1.64,.4,.054,.22)
 }
 b.box(0x28282e,.53,1.23,1.51,.31,.21,.22).box(0x91e0d8,.53,1.256,1.634,.216,.117,.02)
 garland(b,1.954,1.84,3.95)
 rack(b,-3.74,.86)
 for(const s of [-1,1]){
  const x=s*2.56
  b.line(iron,x,-.86,2.2,x,4.51,2.2,.035)
  for(let j=0;j<13;j++){
   const y=j*.247
   b.box(s===1?0xff501c:0x154d7f,x+s*.295,1.31+y,2.2+.054*Math.cos(j*.41),.56,.26,.044)
  }
  for(let j=0;j<3;j++)b.box(snow,x+s*.295,2.65+j*.34,2.23,.49,.18,.054,0,0,-s*.35)
 }
 b.bake(counter)
}
export function terrace(hut){
 const b=new Batch(),guests=[]
 b.box(wood,0,-1.95,0,14,3.81,8)
 for(let j=-16;j<=16;j++)b.box(j%3?beam:0x985d34,0,-.045,j*.241,14,.087,.232)
 for(let j=0;j<18;j++)plank(b,0,j*.18,-3.49,12,.172,.18,j%3?0x834524:0x975a33)
 for(let j=0;j<6;j++)for(let k=0;k<20;k++){
  const shade=[0x927967,0x73665c,0xa58b76,0x948775][Math.floor(rng()*4)]
  b.box(shade,k*.59-5.81+.16*(j%2),.081+j*.155,-3.34,.568,.139,.24+rng()*.12)
 }
 for(let i=-2;i<=2;i++){
  const x=i*2.46
  b.box(wood,x,1.81,-3.28,1.96,1.96,.25)
  for(let j=-1;j<=1;j++)for(let k=0;k<3;k++){
   b.box(j===0&&k===2?0xf0ad61:0x845231,x+j*.55,1.35+k*.49,-3.108,.501,.441,.123)
   b.box(0xffbc58,x+j*.55,1.41+k*.49,-3.027,.47,.26,.05)
  }
  b.box(wood,x,.99,-3.07,2.26,.103,.48)
  b.box(snow,x,1.06,-2.99,2.16,.09,.29)
 }
 for(let j=-4;j<=4;j++)b.box(wood,j*1.41,3.14,-2.83,.125,.183,1.75)
 garland(b,2.85,-2.98,10.8)
 rack(b,-2.12,-2.15);rack(b,2.54,-2.15)
 for(let i=0;i<7;i++)b.box(wood,-6.68,.4,-3.5+i*1.14,.176,1.15,.176)
 b.box(wood,-6.68,.98,0,.24,.16,7.9).box(snow,-6.68,1.08,0,.25,.09,7.9)
 for(const x of [-4,0,4]){
  for(let j=-2;j<=2;j++){
   const z=j*.212
   b.box(j%2?0xc88a53:0xb67441,x,.76,z,2.3,.105,.207)
   for(let k=0;k<24;k++)b.box(k%3?0x905024:0xe1a569,x+rng()*1.54-.77,.813,z+rng()*.174-.087,.05+rng()*.55,.001,.003)
  }
  for(const s of [-1,1]){
   b.box(beam,x,.444,s*.854,2.42,.11,.39)
   for(const j of [-1,1])b.box(wood,x+j*.81,.22,s*.854,.14,.47,.26).box(wood,x+j*.88,.37,s*.332,.14,.71,.13)
  }
  b.line(iron,x,.816,0,x,.896,0,.18,.23,28)
  b.line(iron,x+.19,.874,0,x+.47,.919,0,.028)
  b.line(snow,x-.366,.815,.176,x-.366,.995,.176,.067,.079,20)
  b.line(wood,x-.366,.995,.176,x-.366,1,.176,.068)
  b.add(new T.TorusGeometry(.055,.014,6,14),snow,x-.44,.91,.176)
  b.box(0x9f2319,x+.75,.819,.198,.34,.01,.51)
  for(let j=-3;j<=3;j++){
   b.box(0xfae8cb,x+.75,.825,.198+j*.07,.34,.002,.019)
   b.box(0xfae8cb,x+.75+j*.048,.826,.198,.011,.002,.51)
  }
  b.line(iron,x+.75,.835,.12,x+.75,.835,.41,.012)
  if(x){
   for(const k of [-1,1]){
    const guest=person('seat',x<0?k<0?2:3:k<0?5:4)
    guest.root.position.set(x+.39*k,0,-.86*k);guest.root.rotation.y=k<0?Math.PI-.35:-.35
    guests.push(guest);hut.add(guest.root)
   }
   b.ball(0xd88f2a,x,.91,0,.21,.056,.21)
  }
 }
 b.bake(hut)
 const food=new Batch()
 for(let j=0;j<80;j++){
  const r=rng()*.169
  food.ball([0xffce54,0xe87b1c,0x8e3d1a,0xfbcb64,0x61832a][j%5],Math.cos(j)*r,rng()*.034,Math.sin(j)*r,.041,.029,.038)
 }
 const dish=food.bake(hut,0,.905,0)
 const steam=new T.InstancedMesh(new T.IcosahedronGeometry(.027,1),new T.MeshBasicMaterial({color:0xfff8ed,opacity:.051,transparent:true,depthWrite:false}),54)
 hut.add(steam)
 const m=new T.Matrix4()
 return (time,bites)=>{
  guests.forEach((guest,i)=>guest.pose(0,time*2+i*18,.41,Math.max(0,Math.sin(time*1.28+i*2.37))**4))
  dish.visible=bites>0;dish.scale.setScalar(.22+.26*bites)
  for(let i=0;i<54;i++){
   const f=(time*.68+i/54)%1
   steam.setMatrixAt(i,m.makeScale(1+f,1.47,1+f).setPosition(-.366+Math.sin(f*9)*.021+Math.sin(i)*.023,1+f*.34,.176+Math.cos(i)*.019))
  }
  steam.instanceMatrix.needsUpdate=true
 }
}
