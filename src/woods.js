import * as T from 'three/webgpu'
import {Batch,V,random,clamp} from './geometry.js'
// An irregular spiral of pendulous boughs, with snow resting along the ribs.
function pine(seed,larch=false){
 const rng=random(seed),b=new Batch()
 b.line(0x543e32,0,0,0,0,11.6,0,.23,.033,8)
 const count=larch?65:94
 for(let i=0;i<count;i++){
  const t=i/count,y=1.7+t*10,a=i*2.4+rng()*.56,r=(1.7+rng()*.91)*(1-t*.93)**.73
  const x=Math.cos(a),z=Math.sin(a)
  const end=y-(.1+rng()*.37)*r
  b.line(0x49372a,0,y,0,x*r,end,z*r,.055,.01,4)
  for(let k=-2;k<=2;k++){
   const j=Math.abs(k),s=Math.sign(k),l=(.99-.18*j)*r
   const X=x*l-s*z*r*.14,Z=z*l+s*x*r*.14,Y=end+(rng()-.3)*.33
   const f=larch?.04:.11+rng()*.075
   b.line(larch?0x806448:i%2?0x173b34:0x224840,x*l*.27,y-.12,z*l*.27,X,Y-.16,Z,r*f,.022,5)
   if(rng()>(larch?.68:.22))b.line(i%2?0xe9f1ff:0xfffbf7,x*l*.3,y+r*f*.74,z*l*.3,X*.96,Y+.01,Z*.96,r*f*.93,.031,6)
  }
 }
 const g=b.geom();g.userData.shared=true;return g
}
function sprite(){
 const c=document.createElement('canvas');c.width=192;c.height=448
 const ctx=c.getContext('2d'),rng=random(692)
 ctx.fillStyle='#523e32';ctx.fillRect(93,12,6,436)
 for(let i=0;i<320;i++){
  const y=407-i*1.2,r=8+(y/420)*86,a=rng()*6.28,x=96+Math.cos(a)*r*(.56+rng()*.44)
  const end=y+Math.sin(a)*14+rng()*19
  for(let j=0;j<17;j++){
   const f=j/17
   ctx.fillStyle=i%2?'#133531':'#2a4741'
   ctx.beginPath();ctx.moveTo(96+(x-96)*f,y+(end-y)*f-6)
   ctx.lineTo(96+(x-96)*f+rng()*14-7,y+(end-y)*f+18+rng()*9)
   ctx.lineTo(x,end+6);ctx.fill()
  }
  ctx.strokeStyle=i%3?'#bccfe7':'#eef4ff';ctx.lineWidth=rng()*7+1
  ctx.beginPath();ctx.moveTo(96,y-5);ctx.lineTo(x,end-3);ctx.stroke()
 }
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;return t
}
export function woodland(scene,{height,land}){
 const pineMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
 const card=new T.PlaneGeometry(5,12);card.translate(0,6,0)
 const cross=new Batch().add(card,0xffffff).add(card,0xffffff,0,0,0,1,1,1,new T.Quaternion().setFromAxisAngle(V(0,1,0),1.57)).geom()
 cross.setAttribute("uv",new T.Float32BufferAttribute([...card.attributes.uv.array,...card.attributes.uv.array],2))
 const mats=[pineMat,pineMat,new T.MeshLambertMaterial({map:sprite(),alphaTest:.42,side:T.DoubleSide})]
 const trees=[pine(45),pine(110,true),cross].map((g,i)=>{
  const m=new T.InstancedMesh(g,mats[i],i===2?25000:215)
  m.frustumCulled=false;m.castShadow=i<2;m.receiveShadow=true;scene.add(m);return m
 })
 const obj=new T.Object3D()
 let px=1e6,pz=1e6
 return (x,z)=>{
  if(Math.hypot(x-px,z-pz)<29)return
  px=x;pz=z
  trees.forEach(m=>m.count=0)
  for(let a=Math.floor(x/7)-119;a<x/7+119;a++)for(let b=Math.floor(z/7)-119;b<z/7+119;b++){
   const rng=random(Math.imul(a,7049383)^Math.imul(b,85115771))
   const X=(a+rng())*7,Z=(b+rng())*7,d2=(X-x)**2+(Z-z)**2
   const mask=land(X,Z)
   if(mask>1||d2>830**2||rng()>(mask===1?.85:.035))continue
   const h=height(X,Z)
   if(h>2250+rng()*104)continue
   const m=trees[d2<50**2?(rng()>.84?1:0):2]
   if(m.count>=m.instanceMatrix.count)continue
   const k=(.5+rng()*.97)*clamp((2420-h)/210,.45,1)
   obj.position.set(X,h-.62,Z);obj.scale.set(k*(.76+rng()*.5),k,k);obj.rotation.y=rng()*6.28;obj.updateMatrix()
   m.setMatrixAt(m.count++,obj.matrix)
  }
  trees.forEach(m=>m.instanceMatrix.needsUpdate=true)
 }
}
