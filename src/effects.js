import * as T from 'three/webgpu'
import {V,clamp} from './geometry.js'
import {person} from './people.js'
import {at,nearest,nearRoutes,bearing,point,distance} from './routes.js'
export function effects({scene,terrain},a,prefs){
 const H=terrain.height
 const pool=Array.from({length:12},(_,i)=>{
  const skier=person(i%3?'ski':'board',i%7+1)
  scene.add(skier.root)
  if(i===4||i===5||i===7)skier.root.scale.setScalar(.68)
  return skier
 })
 const town=Array.from({length:7},(_,i)=>{
  const walker=person('walk',i+1)
  if(i===2||i===5)walker.root.scale.setScalar(.69)
  scene.add(walker.root);return walker
 })
 let center=[Infinity,Infinity],routes=[]
 const snow=new T.InstancedMesh(new T.IcosahedronGeometry(.024,0),new T.MeshBasicMaterial({color:0xfffeff,transparent:true,opacity:.78}),1560)
 scene.add(snow);snow.frustumCulled=false
 const matrix=new T.Matrix4()
 const trail=new T.InstancedMesh(new T.BoxGeometry(.146,.014,.88),new T.MeshBasicMaterial({color:0x758fbc,transparent:true,opacity:.32}),450)
 scene.add(trail);trail.frustumCulled=false;trail.count=0
 let index=0,last=[Infinity,Infinity]
 const obj=new T.Object3D()
 function update(p,yaw,mode,t,speed,edge,air){
  const riding=mode==='ride',walking=mode==='walk'
  const x=p[0],z=p[1],h=H(x,z)
  if(distance(p,center)>106){
   routes=nearRoutes(a.runs,p,190).filter(r=>r.line.len>120).slice(0,4)
   center=p
  }
  pool.forEach(({root,pose},i)=>{
   const route=routes[i%routes.length]
   root.visible=!!route&&mode!=='meal'
   if(!root.visible)return
   const {line}=route,s0=nearest(line,p).s
   const s=(t*(5+i*.55)+i*45+22999-s0)%218+s0-53
   if(s<0||s>line.len){root.visible=false;return}
   const q=at(line,s),r=bearing(q,at(line,s+5))
   const f=Math.sin(t*.73+i*2),[X,Z]=point(q,r+1.57,f*line.width*.31)
   const Y=H(X,Z)
   root.position.set(X,Y+.11,Z)
   root.rotation.set(Math.atan2(Y-H(...point([X,Z],r,3)),3),r+Math.cos(t*.73+i*2)*.32,-f*.18,'YXZ');pose(f*.55,t,1)
  })
  town.forEach(({root,pose},i)=>{
   root.visible=walking
   if(!walking)return
   const q=point(center,2.36*i,5+i*2)
   const X=q[0]+Math.sin(t*.22+i)*3,Z=q[1]+Math.cos(t*.22+i)*3
   root.position.set(X,H(X,Z)+.086,Z);root.rotation.y=t*.22+i+1.57;pose(0,t*5+i,.74)
  })
  snow.count=0
  if(prefs.weather==='Snowfall'){
   for(let i=0;i<1180;i++){
    const X=((i*123.43+t*.9)%40)-20,Z=((i*34.03)%40)-20,Y=12-(i*13.472+t*1.86)%17
    snow.setMatrixAt(snow.count++,matrix.makeTranslation(x+X,h+Y,z+Z))
   }
  }
  if(riding&&!air&&speed>1){
   const amt=clamp(speed/23)*(.4+Math.abs(edge))
   for(let i=0;i<225*amt;i++){
    const f=(t*2+i*.181)%1,angle=yaw+Math.PI+Math.sin(i*73)*1.35+edge*.6
    const [X,Z]=point(p,angle,.32+f*amt*2)
    const Y=H(X,Z)+.12+Math.sin(f*3.14)*((i%19)/19)*amt*.77
    snow.setMatrixAt(snow.count++,matrix.makeScale(1-f,1-f,1-f).setPosition(X,Y,Z))
   }
   const d=distance(last,p)
   if(d>.29){
    if(d<4){
     obj.position.set((x+last[0])/2,(h+H(...last))/2+.12,(z+last[1])/2)
     obj.rotation.set(Math.atan2(H(...last)-h,d),bearing(last,p),0,'YXZ')
     obj.scale.z=d*1.34;obj.updateMatrix()
     trail.setMatrixAt(index,obj.matrix);index=(index+1)%450;trail.count=Math.min(trail.count+1,450);trail.instanceMatrix.needsUpdate=true
    }
    last=p
   }
  }
  snow.instanceMatrix.needsUpdate=true
 }
 return update
}
