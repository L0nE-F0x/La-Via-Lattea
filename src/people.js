import * as T from 'three/webgpu'
import {Batch,group,mix} from './geometry.js'
const dark=0x122036, seam=0x14283f,boot=0x121a24,iron=0x707782, yellow=0xffae0a,white=0xffedd3
const outfits=[0xf5450c,0x028c99,0xffaf18,0xc61c36,0x0963c0,0x7638ab,0x486e61,0xe85827]
// Draw the shell as a continuous series of irregular, elliptical cloth rings.
function fabric(b,c,rings,x=0,z=0){
 const n=20,pts=[],idx=[]
 rings.forEach(([y,w,d=w,l=0],i)=>{
  for(let j=0;j<n;j++){
   const a=j/n*Math.PI*2,k=i*n+j,m=i*n+(j+1)%n,f=1+.022*Math.sin(7*a+i*.9)
   pts.push(Math.sin(a)*w*f+x,y+.009*Math.cos(a*4+i),Math.cos(a)*d*f+l+z)
   if(i)idx.push(k-n,m-n,k,m-n,m,k)
  }
 })
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setIndex(idx);g.computeVertexNormals();b.add(g,c)
}
export function board(b){
 for(let i=-22;i<22;i++){
  const z=(i+.5)*.038,f=Math.abs(z)/.84,tip=Math.max(0,(f-.74)/.26)
  const width=(.26+.05*f*f)*Math.sqrt(1-Math.max(0,(f-.88)/.12)**2)
  b.box(i>14?yellow:i===14||i===13?white:0x056374,0,.034+tip*tip*.106,z,width,.033,.041,-Math.sign(i)*tip*.72)
  b.box(0x0a2030,0,.015+tip*tip*.106,z,width+.004,.015,.041,-Math.sign(i)*tip*.72)
 }
}
export function person(kind='board',index=0){
 const root=group(),stance=group(root),torso=group(stance)
 const riding=kind==='board',walking=kind==='walk',sit=kind==='seat',ski=kind==='ski'
 const coat=outfits[index%outfits.length],pants=index&&index%3===0?0x36536b:0x202f49
 const b=new Batch(),arms=[],legs=[]
 const base=riding?.73:sit?.5:ski?.79:.89
 torso.position.y=base
 fabric(b,coat,[[0,.08,.08],[.01,.22,.174],[.055,.228,.182],[.074,.22,.17],[.115,.236,.19],[.21,.208,.17],[.235,.211,.186],[.32,.198,.157],[.44,.227,.18],[.51,.223,.168],[.59,.165,.125],[.6,.05]])
 fabric(b,index===4?yellow:white,[[.447,.23,.183],[.525,.225,.171],[.575,.193,.155],[.594,.154,.14]])
 b.line(seam,0,.06,.19,0,.44,.18,.007)
 b.ball(coat,0,.558,-.13,.2,.139,.125,.44)
 b.ball(coat,0,.606,-.157,.19,.103,.121,.3)
 b.ball(dark,0,.635,0,.128,.13,.13)
 if(index===4)b.box(white,0,.298,-.17,.28,.07,.017)
 const neck=group(torso,0,.705,.04),head=new Batch()
 head.ball(boot,0,0,.008,.127,.146,.126)
 head.ball(0xbd7950,0,0,.062,.107,.126,.096)
 head.ball(index%2?0xf5edda:dark,0,.082,0,.154,.135,.169)
 head.ball(0x111c2a,0,.044,.065,.16,.039,.15)
 head.ball(boot,0,.003,.11,.149,.082,.084)
 head.ball(index%2?0x41bad3:0xff8200,0,.004,.12,.14,.068,.084)
 head.ball(0xffde70,-.03,.032,.185,.069,.009,.013,0,-.22,.09)
 head.ball(dark,0,-.088,.1,.122,.069,.083)
 for(let s of [-1,1]){
  head.ball(boot,.128*s,-.006,-.012,.033,.076,.071)
  head.box(0x405169,.044*s,.209,.009,.016,.009,.049)
  const arm=group(torso,.215*s,.465,0),a=new Batch()
  a.ball(coat,0,0,0,.102,.114,.106)
  a.line(coat,0,0,0,.015*s,-.305,-.02,.1,.079)
  a.line(white,0,-.022,0,.004*s,-.09,-.005,.107,.102)
  a.ball(coat,.014*s,-.29,-.02,.09,.099,.092)
  a.line(coat,.015*s,-.3,-.02,0,-.54,.111,.085,.068)
  for(let j=0;j<3;j++)a.ball(coat,.01*s,-.34-.074*j,.001+.04*j,.087-j*.004,.045,.084-j*.004,-.39)
  a.line(boot,0,-.52,.1,0,-.607,.148,.072,.061)
  a.ball(boot,0,-.633,.174,.059,.093,.066,-.51)
  a.ball(0x242835,-.045*s,-.61,.202,.03,.063,.034,-.82)
  if(ski)a.line(iron,0,-.64,.17,.04*s,-1.317,-.61,.011).ball(boot,.04*s,-1.29,-.59,.055,.012,.055)
  a.bake(arm);arms.push(arm)
  const leg=group(stance,.131*s,base,.0),l=new Batch()
  const footZ=sit?.392:riding?.035:.0
  const knee=sit?.38:riding?.224:ski?.197:.039
  const ky=sit?-.03:-base*.44
  l.line(pants,0,.08,0,.04*s,ky,knee,.129,.103)
  l.ball(pants,.04*s,ky,knee,.115,.139,.128)
  l.line(pants,.04*s,ky,knee,.025*s,-base+.166,footZ,.113,.098)
  for(let j=0;j<4;j++){
   const t=.26+j*.17
   l.ball(pants,.03*s,mix(ky,-base+.166,t),mix(knee,footZ,t),.117-t*.006,.056,.112,.14*Math.cos(j),0,.08*s)
  }
  l.box(boot,.025*s,-base+.134,footZ+.044,.172,.16,.303)
  l.box(0x465568,.025*s,-base+.071,footZ+.044,.176,.033,.316)
  l.box(boot,.025*s,-base+.18,footZ-.041,.178,.203,.155)
  if(riding){
   leg.position.x=.253*s;leg.rotation.y=-s*.24
   l.box(0x101723,.025*s,-base+.132,-.09,.19,.224,.042)
   for(let j=0;j<2;j++)l.box(iron,.025*s,-base+.22-j*.019,.032+.096*j,.18,.03,.046)
  }
  if(ski)l.box(s===1?yellow:0xff4111,.02*s,-base+.03,0,.093,.045,1.53).box(dark,.02*s,-base+.06,.806,.094,.041,.14,-.4)
  l.bake(leg);legs.push(leg)
 }
 b.bake(torso);head.bake(neck)
 if(riding){const deck=new Batch();board(deck);deck.bake(root);stance.rotation.y=1.35}
 if(walking&&!index){const deck=new Batch();board(deck);const carry=deck.bake(stance,-.365,.774,-.038);carry.rotation.z=1.57;carry.rotation.x=-.29}
 root.traverse(m=>{if(m.isMesh)m.geometry.userData.shared=true})
 function pose(turn=0,t=0,pace=0,grab=0){
  const step=walking?Math.sin(t)*pace:0
  torso.rotation.y=riding?-.65+turn*.25:step*.15
  neck.rotation.y=riding?-.66:Math.cos(t*.17)*.18
  torso.rotation.x=(riding?.29:ski?.23:.073)+Math.abs(turn)*.18+Math.abs(grab)*.48
  torso.rotation.z=riding?turn*.3:turn*.14
  torso.position.y=base+Math.sin(t*2)*pace*.018-Math.abs(grab)*.13
  for(let j=0;j<2;j++){
   const s=j*2-1
   if(walking)legs[j].rotation.x=step*s*.46
   arms[j].rotation.z=s*(riding?.89+turn*s*.42:ski?.43:.105)
   arms[j].rotation.x=sit?-1.08:ski?-.51:riding?.29*s:step*.39*s
   if(grab===s){arms[j].rotation.z=0;arms[j].rotation.x=.1}
  }
 }
 pose();return {root,pose}
}
