import * as T from 'three/webgpu'
import {positionWorld,positionLocal,normalWorldGeometry,texture,vec3,vec2,float,mix as blend,uniform,attribute,normalize,cameraPosition} from 'three/tsl'
import {V,clamp,mix} from './geometry.js'

export async function mountains(scene){
 const [raw,grain,cover]=await Promise.all([
  fetch('./height.bin').then(r=>r.arrayBuffer()),
  new T.TextureLoader().loadAsync('./grain.png'),
  fetch('./cover.bin').then(r=>r.ok?r.arrayBuffer():null)
 ])
 const grid=new Uint16Array(raw),mask=new Uint8Array(cover)
 grain.wrapS=grain.wrapT=T.RepeatWrapping
 grain.anisotropy=4
 function land(x,z){
  const i=Math.floor((x+20000)/5),j=Math.floor((z+9000)/5)
  return i<0||i>=5600||j<0||j>=4000?0:(mask[(i+j*5600)>>>2]>>>((i&3)*2))&3
 }
 function height(x,z){
  const a=clamp((x+32768)/24,0,2046.999),b=clamp((z+24576)/24,0,2046.999)
  const i=Math.floor(a),j=Math.floor(b),k=i+j*2048
  return mix(mix(grid[k],grid[k+1],a-i),mix(grid[k+2048],grid[k+2049],a-i),b-j)/8
 }
 // Layer rock strata, wind-packed snow and fine loose powder in world metres.
 const w=positionWorld,range=w.distance(cameraPosition)
 const uv=w.xz
 const slope=normalWorldGeometry.y
 const outcrop=texture(grain,uv.add(w.y.mul(vec2(.43,-.21))).div(194))
 const detail=texture(grain,uv.div(19))
 const powder=texture(grain,uv.div(4.1))
 const granite=texture(grain,uv.add(w.y.mul(vec2(.66,.14))).div(1060))
 const cloudShadow=texture(grain,uv.div(2450)).b
 const distant=range.smoothstep(310,1270)
 const talus=distant.mul(w.y.smoothstep(1910,2390))
 const cliff=slope.add(outcrop.r.sub(.5).mul(.21)).add(granite.r.sub(.5).mul(.14))
  .add(granite.b.sub(.5).mul(.105)).sub(talus.mul(.142)).smoothstep(.749,.837)
 const forest=attribute('forest','float')
 const sunBreak=cloudShadow.smoothstep(.32,.58).mul(.17).add(.89)
 const striation=granite.r.sub(.39).mul(.35).add(outcrop.r.sub(.39).mul(.23))
 const distantShade=blend(vec3(1),vec3(.81,.88,.99).add(striation).mul(sunBreak),distant)
 const grit=powder.g.sub(.5).mul(.37).add(detail.g.sub(.5).mul(.28)).add(outcrop.g.sub(.5).mul(.16))
 const ice=powder.g.smoothstep(.80,.92).mul(float(1).sub(range.smoothstep(2,11)))
 const snow=vec3(.96,.975,1).mul(grit.add(.945)).add(ice.mul(.62)).mul(distantShade)
 const rocks=blend(vec3(.080,.103,.149),vec3(.44,.375,.31),granite.r.smoothstep(.34,.77))
  .mul(outcrop.r.mul(1.76).add(.09)).mul(detail.r.add(.44))
 const mat=new T.MeshLambertNodeMaterial()
 const spruce=vec3(.16,.206,.242).mul(outcrop.g.mul(1.89)).mul(granite.r.mul(1.52).add(.14))
 mat.colorNode=blend(rocks,snow,cliff).mul(blend(vec3(1),spruce,forest))
 const surface=new T.MeshLambertNodeMaterial({polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
 const stripe=attribute('stripe','float')
 const grooves=stripe.mul(98).add(detail.b.mul(.22)).sin()
 const cord=grooves.mul(.117).add(grooves.mul(2.7).sin().mul(.045))
  .mul(float(1).sub(range.smoothstep(6,24))).add(1)
 const tracks=stripe.mul(2.38).add(outcrop.b.mul(1.4)).sin().abs()
 const worn=tracks.smoothstep(.025,.17).mul(.066).add(.956)
 surface.colorNode=snow.mul(cord).mul(worn)
 // Ring boundaries share their coarse neighbours' interpolated edge heights.
 const ground=new T.Group();scene.add(ground)
 let ox=Infinity,oz=Infinity
 function patch(step,r,hole,border){
  const n=2*r/step+1
  const p=new Float32Array(n*n*3),indices=[],f=new Float32Array(n*n),norm=new Float32Array(n*n*3)
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
   const x=ox+j*step-r,z=oz+i*step-r,k=i*n+j
   const dx=Math.abs(x-ox),dz=Math.abs(z-oz)
   if(dx<hole&&dz<hole)continue
   let h=height(x,z)
   if(border&&(dx===r||dz===r)){
    const X=Math.floor(x/border)*border,Z=Math.floor(z/border)*border
    h=dx===r?mix(height(x,Z),height(x,Z+border),(z-Z)/border):mix(height(X,z),height(X+border,z),(x-X)/border)
   }
   p[3*k]=x;p[3*k+1]=h;p[3*k+2]=z
   const span=Math.max(6,step*.6),a=height(x-span,z)-height(x+span,z),b=height(x,z-span)-height(x,z+span),l=1/Math.hypot(a,2*span,b)
   norm[k*3]=a*l;norm[k*3+1]=span*2*l;norm[k*3+2]=b*l
   const m=land(x,z)
   f[k]=m===1?clamp((Math.max(dx,dz)-300)/480)*clamp((2310-h)/150):0
   if(i<n-1&&j<n-1&&Math.max(Math.abs(x-ox+step*.5),Math.abs(z-oz+step*.5))>=hole)
    indices.push(k,k+n,k+1,k+1,k+n,k+n+1)
  }
  const geom=new T.BufferGeometry()
  for(const [name,array,size] of [['position',p,3],['forest',f,1],['normal',norm,3]])geom.setAttribute(name,new T.BufferAttribute(array,size))
  geom.setIndex(indices)
  const m=new T.Mesh(geom,mat);m.receiveShadow=true;m.frustumCulled=false;ground.add(m)
 }
 function move(x,z){
  if(Math.max(Math.abs(ox-x),Math.abs(oz-z))<101)return
  ox=Math.round(x/96)*96;oz=Math.round(z/96)*96
  ground.children.forEach(m=>m.geometry.dispose());ground.clear()
  patch(2,180,0,6);patch(6,864,180,24);patch(24,3648,864,96);patch(96,17472,3648)
 }
 const rim=new T.DirectionalLight(0xffddaa,.52)
 rim.position.set(-.81,.23,-.41);scene.add(rim)
 const sun=new T.DirectionalLight(0xffefd8,2.3)
 const hemi=new T.HemisphereLight(0xaccdff,0xabc6ff,1.65)
 scene.add(sun,sun.target,hemi)
 sun.castShadow=true
 Object.assign(sun.shadow.camera,{left:-42,right:42,top:42,bottom:-42,near:2,far:242})
 sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.042;sun.shadow.bias=-.00023;sun.shadow.radius=1.55
 const skyMat=new T.MeshBasicNodeMaterial({side:T.BackSide,fog:false,depthWrite:false})
 const top=uniform(new T.Color()),low=uniform(new T.Color()),direction=uniform(V()),cloudiness=uniform(0)
 const eye=normalize(positionLocal)
 const grad=eye.y.max(0).pow(.67).mul(1.84).clamp()
 const sunlight=eye.dot(direction).max(0)
 const skyColor=blend(low,top,grad)
 const cloudUV=eye.xz.div(eye.y.max(.002).add(.05))
 const clouds=texture(grain,cloudUV.mul(vec2(.12,.24))).b.mul(.62).add(texture(grain,cloudUV.mul(.052)).b.mul(.48))
 const cloudMask=clouds.smoothstep(.62,.845).mul(eye.y.smoothstep(.025,.16)).mul(.86)
 skyMat.colorNode=blend(skyColor,vec3(1,.94,.9),cloudMask).add(vec3(1,.82,.62).mul(sunlight.pow(20).mul(.48).add(sunlight.pow(680).mul(4)))).add(cloudiness)
 const sky=new T.Mesh(new T.SphereGeometry(24300,40,24),skyMat)
 sky.renderOrder=-50;scene.add(sky)
 function weather(type){
  const gold=type==='Golden hour',storm=type==='Snowfall'
  direction.value.set(gold?-.83:.69,gold?.39:.68,gold?.34:.41).normalize()
  top.value.setHex(storm?0x758daa:gold?0x476bac:0x10439a)
  low.value.setHex(storm?0xd7e2ee:gold?0xffc898:0xadcfff)
  scene.fog=new T.FogExp2(low.value,storm?.002:gold?.000158:.000157)
  rim.intensity=storm?.12:gold?.36:.47
  hemi.groundColor.setHex(storm?0xa3b6cd:gold?0xffb783:0xf1d6d0)
  hemi.color.setHex(storm?0xdfebff:gold?0x949adc:0xaccbff);hemi.intensity=storm?2.32:1.54
  sun.color.setHex(gold?0xffaf68:0xffdfc0);sun.intensity=storm?.46:gold?3.95:3.31
 }
 function focus(p){
  sky.position.copy(p);sun.target.position.copy(p);sun.position.copy(p).addScaledVector(direction.value,110)
 }
 return {height,land,move,weather,focus,surface,sun}
}
