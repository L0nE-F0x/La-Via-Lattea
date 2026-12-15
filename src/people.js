import * as T from 'three/webgpu'
import { Batch, group, V, clamp } from './geometry.js'

const navy=0x162538, jet=0x141821, binding=0x222734, steel=0x98a7ba, warm=0xffe6cb, saffron=0xffaf13
const outfits=[0xf03a0c,0x018997,0xffb315,0xdb1935,0x0c63d8,0x71368e,0x237169,0xec6626]
const textile=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:14,specular:0x252334})
const shell=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:34,specular:0x5e6882})
const lens=new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:48,specular:0xe5cebc})
const down=V(0,-1,0),delta=V()
function bake(b,owner,mat){
 const mesh=b.bake(owner)
 if(mat)mesh.material=mat
 mesh.geometry.userData.shared=true
 return mesh
}

// Build connected fabric rings. Tension lines spiral down the sleeves and trousers.
// Ring fields: height, half-width, depth, fore/aft offset, color, occlusion, lateral offset.
function loft(b,color,rows,n=24,fold=0){
 const p=[],idx=[],c=[],shade=new T.Color()
 rows.forEach(([y,w,d=w,z=0,tint=color,ao=1,x=0],i)=>{
  shade.set(tint)
  for(let j=0;j<n;j++){
   const a=j/n*Math.PI*2,k=i*n+j,m=i*n+(j+1)%n
   const f=Math.sin(6*a+i*.77)*.56+Math.cos(3*a-i*1.49)+.45*Math.cos(9*a-i*.5)+.23*Math.sin(15*a+i*.75)
   const swell=1+fold*f
   p.push(x+Math.sin(a)*w*swell,y+fold*d*(1.85*Math.sin(2*a+i*.45)+1.2*Math.sin(a*3-i*.81)),z+Math.cos(a)*d*swell)
   const factor=ao*(1+fold*3.12*f)*(.96+.04*Math.cos(a+.1))
   c.push(shade.r*factor,shade.g*factor,shade.b*factor)
   if(i)idx.push(k-n,m-n,k,m-n,m,k)
  }
 })
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(p,3))
 g.setAttribute('color',new T.Float32BufferAttribute(c,3))
 g.setIndex(idx);g.computeVertexNormals();b.add(g,0xffffff)
}

export function board(b){
 // A continuous sidecut with a rounded, upturned shovel on either end.
 const p=[],idx=[],colors=[],shade=new T.Color(),n=52
 for(let i=0;i<=n;i++){
  const z=.846*Math.sin((i/n-.5)*Math.PI),f=Math.abs(z/.846)
  const w=(.132+.027*f*f)*Math.sqrt(Math.max(0,1-Math.max(0,(f-.84)/.16)**2))
  const h=.036+.109*Math.max(0,(f-.71)/.29)**2
  const top=z>.618?saffron:z>.56?warm:z<-.61?0x014151:0x037984
  for(const [u,y,c] of [[-w,h-.025,0x152332],[-w,h-.009,steel],[-w*.98,h,top],[0,h,top],[w*.98,h,top],[w,h-.009,steel],[w,h-.025,0x122035],[0,h-.025,z>.42?0xfd8a00:0x034355]]){
   const j=p.length/3
   p.push(u,y,z)
   shade.set(c);colors.push(shade.r,shade.g,shade.b)
   const next=j%8===7?j-7:j+1
   if(i)idx.push(j-8,j,next,next,next-8,j-8)
  }
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(p,3))
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
 g.setIndex(idx);g.computeVertexNormals();b.add(g,0xffffff)
 for(let i=0;i<3;i++)b.box(warm,0,.037,-.535+i*.031,.177-i*.039,.006,.016,0,.21)
}
function jacket(coat,detail,teacher){
 const b=new Batch(),yoke=teacher?saffron:warm
 loft(b,coat,[
  [-.085,.002,.002],[-.079,.235,.205,-.018,coat,.46],[-.067,.253,.229,-.008,coat,.7],
  [-.052,.255,.231,0,coat,.94],[-.026,.259,.217],[-.012,.251,.215,0,coat,.75],[.005,.257,.22],[.023,.24,.205],[.045,.236,.196,0,coat,.6],
  [.064,.239,.195],[.093,.247,.192],[.118,.223,.175,0,coat,.61],[.157,.23,.178],
  [.187,.217,.16],[.244,.208,.166],[.262,.204,.153,0,coat,.83],[.29,.229,.168],
  [.34,.237,.17,0,coat,.92],[.35,.236,.171,0,yoke],[.429,.225,.168,0,yoke],
  [.472,.209,.149,0,yoke,.85],[.491,.175,.138,0,coat,.86],[.55,.142,.113,0,coat,.65],[.563,.015]
 ],detail?48:12,detail?.051:.021)
 // Padded hood and rolled storm collar.
 loft(b,coat,[[.424,.005,.005,-.16],[.436,.139,.077,-.16,coat,.51],[.449,.173,.084,-.155],
  [.476,.177,.09,-.148],[.488,.175,.09,-.151,coat,.62],[.517,.197,.114,-.146],[.569,.194,.108,-.132],
  [.592,.184,.112,-.142],[.612,.138,.08,-.138,coat,.73],[.582,.087,.047,-.111,0x8e250f],[.545,.024,.008,-.11,jet]],detail?32:12,.042)
 loft(b,coat,[[.48,.18,.146,.028],[.55,.173,.148,.033],[.577,.167,.141,.033,coat,.61],[.601,.163,.139,.031],[.61,.101,.11,.031,jet]],detail?24:12,.024)
 if(detail){
  for(const s of [-1,1]){
   b.line(0x8c2c11,s*.139,.09,.132,s*.19,.218,.085,.006)
   b.line(0xff6519,s*.139,.09,.129,s*.19,.218,.082,.009)
   b.line(navy,s*.14,.091,.135,s*.137,.053,.145,.006)
   b.line(0x9c3010,s*.17,.323,-.11,s*.202,.222,-.046,.003)
  }
  b.line(0x96310e,0,.026,.181,0,.564,.179,.007)
  b.box(navy,0,.5,.188,.014,.045,.012)
  b.box(0x222832,.151,-.028,-.183,.043,.03,.014,0,-.59)
  b.box(warm,.155,-.027,-.192,.021,.007,.01,0,-.59)
 }
 if(teacher)b.box(warm,0,.294,-.17,.29,.081,.016)
 return b
}
function helmet(neck,index,detail){
 const b=new Batch(),c=index%2?0xffeddc:0x253653,glasses=new Batch()
 b.ball(jet,0,0,.004,.123,.145,.123)
 b.ball(0xb57144,0,-.024,.058,.102,.115,.106)
 b.ball(navy,0,-.083,.086,.121,.078,.088)
 b.ball(0x131825,0,.036,0,.147,.131,.162)
 loft(b,c,[[-.013,.149,.158],[.028,.153,.166],[.048,.154,.171],[.086,.145,.159],[.126,.12,.137],
  [.154,.084,.097],[.171,.043,.051],[.177,.001,.001]],detail?32:12)
 loft(b,jet,[[-.019,.15,.161],[.018,.155,.171],[.033,.154,.172]],detail?32:12)
 b.ball(c,0,.047,.127,.146,.024,.074)
 b.ball(jet,0,-.009,.112,.151,.078,.084)
 loft(glasses,saffron,[[-.07,.073,.036,.14,0x7d2a06],[-.055,.126,.053,.14,0xec5a04],[-.016,.144,.067,.132,0xffb009],
  [-.003,.145,.068,.131,0xff7200],[.012,.14,.066,.131,0xffc46c],[.046,.115,.048,.14,0xff8d08],[.054,.078,.026,.13,0x953405]],detail?32:12)
 for(const s of [-1,1]){
  b.ball(binding,s*.12,-.037,-.02,.032,.077,.061)
  if(detail){
   b.box(0x748099,s*.137,-.005,-.074,.021,.039,.032,0,s*.39)
   b.box(0x434d5d,.154*s,.003,.021,.01,.017,.048)
   b.ball(0x0b111e,s*.077,.131,.068,.012,.009,.031,-.338,0,-s*.53)
   b.ball(0x101623,s*.036,.165,-.026,.011,.007,.034)
   b.ball(0x101623,s*.087,.111,-.071,.011,.007,.032,.55,0,-s*.59)
   b.box(0xd9e1ea,s*.027,.004,-.17,.006,.021,.005,0,0,.31)
   glasses.ball(warm,s*.106,.014,.17,.006,.018,.005,0,0,-.12)
  }
 }
 if(detail){bake(glasses,neck,lens);bake(b,neck,shell)}
 else{b.add(glasses.geom(),0xffcd85);bake(b,neck)}
}
function boots(riding,ski,s,detail){
 const l=new Batch()
 loft(l,jet,[[.011,.001],[.012,.081,.171,.051,0x435161],[.036,.086,.172,.051,0x212733],
  [.049,.084,.169,.051,steel],[.06,.082,.166,.051],[.094,.083,.16,.04],
  [.13,.084,.119,.018],[.181,.088,.103,-.008],[.24,.093,.098,-.007],[.255,.027]],detail?22:10)
 if(riding){
  l.box(0x151d2b,0,.015,.022,.185,.028,.295)
  l.box(0x202632,0,.135,-.123,.158,.23,.034,-.21)
  l.box(0x4e5863,0,.228,-.149,.146,.059,.022,-.21)
  for(const a of [-1,1]){
   l.line(0x171e29,a*.083,.025,.152,a*.083,.066,-.105,.017)
   l.line(binding,a*.082,.134,-.089,a*.072,.169,.064,.031)
   if(detail){
    l.line(steel,.076*a,.105,.158,.076*a,.052,.12,.012)
    l.line(steel,.033*a,.042,-.099,.04*a,.149,-.146,.009)
    l.line(steel,.076*a,.107,-.092,.096*a,.107,-.092,.019)
   }
  }
  l.box(0x475564,0,.159,.072,.17,.029,.057,.56)
  l.box(binding,0,.11,.147,.148,.033,.041,.34)
  l.box(steel,s*.046,.181,.079,.044,.013,.047,.53)
 }
 if(ski)l.box(s===1?saffron:0xfb4c19,0,-.002,0,.093,.04,1.53).box(navy,0,.031,.806,.094,.039,.14,-.4)
 return l
}
// Limb meshes run from y=0 to -1 so cuffs always meet animated wrists and ankles.
function limb(c,upper,arm,detail,accent){
 const b=new Batch(),r=arm?.087:.115
 const profile=upper
  ? [[-1.17,.28],[-1.08,.79],[-1,.98],[-.87,1],[-.77,.94],[-.69,1.09],[-.58,1.03],[-.34,1.12],[-.24,1.15],[0,1.13],[.13,.98],[.23,.63],[.28,.13]]
  : [[-1.06,.39],[-1.02,1],[-.94,1.03],[-.89,.96],[-.79,1.09],[-.7,.97],[-.62,1.05],[-.54,.92],[-.45,1.03],[-.25,1.08],[-.18,1],[-.1,1.06],[0,1],[.13,.76],[.22,.31]]
 loft(b,c,profile.map(([y,w],j)=>{
  const strip=arm&&upper&&y>-.24&&y<.14
  const tint=strip?accent:arm&&!upper&&y<-.93?0x992e14:c
  const k=w*r*(arm&&!upper?.85:1)*(upper&&!arm?clamp(1-1.65*(y+.14),.32,1):1)
  return [y,k,k*1.06,0,tint,j%4===0?.64:j%4===1?.85:1]
 }),detail?28:9,detail?.063:.023)
 if(detail&&!arm&&upper){
  b.box(0x28364e,0,-.426,-.124,.161,.314,.031,.017)
  b.box(0x35455e,0,-.321,-.145,.162,.096,.017)
  b.box(0x7a8090,0,-.351,-.153,.019,.03,.005)
 }
 return b
}
function gloves(s,detail,ski){
 const b=new Batch()
 b.line(binding,0,.045,0,0,-.05,.001,.069,.054)
 b.line(jet,0,-.024,0,0,-.039,.001,.067,.065)
 b.ball(0x212632,0,-.091,.012,.041,.079,.063)
 b.ball(jet,-s*.036,-.086,.054,.026,.063,.025,-.72)
 if(detail)for(let j=0;j<4;j++){
  const z=(j-1.5)*.026+.013
  b.line(0x141b26,s*.007,-.115,z,-s*.012,-.185+Math.abs(j-2)*.009,z,.018,.014,6)
  b.ball(0x364050,s*.034,-.117,z,.012,.017,.015)
 }
 if(ski)b.line(steel,0,-.11,.017,.04*s,-.838,-.61,.011).ball(jet,.04*s,-.806,-.59,.055,.012,.055)
 return b
}
function connect(m,a,b){
 m.position.copy(a)
 const u=delta.subVectors(b,a)
 m.scale.y=u.length();m.quaternion.setFromUnitVectors(down,u.normalize())
}

export function person(kind='board',index=0){
 const riding=kind==='board',walking=kind==='walk',sit=kind==='seat',ski=kind==='ski',detail=index===0
 const root=group(),stance=group(root),torso=group(stance),neck=group(torso,0,.72,.041)
 const coat=outfits[index%outfits.length],pants=index&&index%3===0?0x435772:0x2b3852
 const material=detail?textile:undefined
 const limbs=[]
 bake(jacket(coat,detail,index===4),torso,material)
 helmet(neck,index,detail)
 for(const s of [-1,1]){
  const piece=b=>bake(b,stance,material)
  limbs.push({
   s,shoe:piece(boots(riding,ski,s,detail)),hand:piece(gloves(s,detail,ski)),
   thigh:piece(limb(pants,true,false,detail)),calf:piece(limb(pants,false,false,detail)),
   upper:piece(limb(coat,true,true,detail,index===4?saffron:warm)),fore:piece(limb(coat,false,true,detail))
  })
 }
 let utensil
 if(sit&&detail){
  const f=new Batch()
  f.line(steel,0,0,-.054,0,0,.168,.011,.006)
  f.box(0xd7e2ef,0,0,.182,.032,.009,.037)
  for(const i of [-1,0,1])f.line(steel,i*.013,0,.19,i*.013,.005,.237,.003)
  f.ball(0xdf983e,0,.01,.215,.023,.019,.021)
  utensil=bake(f,stance,shell)
 }
 let carry,deckMesh
 if(riding||walking&&detail){
  const deck=new Batch();board(deck)
  if(walking){
   for(const s of [-1,1]){
    deck.box(binding,0,.055,s*.29,.194,.048,.148)
    deck.box(navy,.105,.117,s*.29,.042,.18,.14,0,0,-.29)
    deck.line(steel,-.057,.084,s*.37,-.057,.084,s*.207,.021)
   }
   carry=bake(deck,stance,shell)
  }else deckMesh=bake(deck,root,detail?shell:undefined)
 }
 const hips=bake(new Batch().ball(pants,0,0,0,.197,.128,.142),stance,material)
 function pose(turn=0,t=0,pace=0,grab=0){
  const edge=clamp(turn*1.65,-1,1),flex=Math.abs(edge),holding=Math.abs(grab)
  const gait=walking?Math.sin(t)*pace:0
  const sway=Math.sin(t*.73)*pace
  stance.rotation.y=riding?1.57:0
  // Slip angle keeps the board readable in chase view even while traversing.
  if(riding)deckMesh.rotation.y=-.855+edge*.124
  if(riding)stance.rotation.y+=-.855+edge*.124
  const h=riding?.673-.074*flex-.134*holding+sway*.036:sit?.56:ski?.82:.947+Math.sin(t*2)*pace*.022
  const x=riding?.016+edge*.062:gait*.027,z=riding?-.199-.051*flex-.039*holding:sit?-.056:ski?-.079:0
  hips.position.set(x,h-.064,z+.018)
  torso.position.set(x,h,z)
  torso.rotation.set(riding?.434+flex*.166+holding*.513:ski?.322:sit?.17:.073,riding?-.605+edge*.192+grab*.42:gait*.15,riding?-.206+edge*.246+grab*.161:turn*.153,'YXZ')
  neck.rotation.set(-torso.rotation.x*.72,riding?-1.023-edge*.117:Math.cos(t*.17)*.18,-torso.rotation.z*.56)
  for(const l of limbs){
   const {s,shoe,hand,thigh,calf,upper,fore}=l
   const stride=gait*s
   const foot=V((riding?.296:sit?.167:.132)*s,(riding?.038:.005)+(walking?Math.max(0,-Math.cos(t)*s)*pace*.075:0),sit?.451:walking?stride*.297:0)
   const knee=V((riding?.304:.153)*s,foot.y+(sit?.528:riding?.414-flex*.018-holding*.066:.486),sit?.4:riding?.193+flex*.045+holding*.035:ski?.181:stride*.153+.07)
   const hip=V(x+s*.102,h-(sit?.065:riding?.023:0),z)
   const ankle=foot.clone().add(V(0,.207,0))
   shoe.position.copy(foot);shoe.rotation.y=riding?.271*s:.052*s
   connect(thigh,hip,knee);connect(calf,knee,ankle)
   const anchor=V(s*.226,.432,0).applyQuaternion(torso.quaternion).add(torso.position)
   const elbow=anchor.clone(),wrist=anchor.clone()
   if(riding){
    const low=clamp(.721+s*(edge*.276+.133))
    elbow.add(V(s*(.331-.098*low),-.085-.181*low,.006+.018*s))
    wrist.add(V(s*(.585-.187*low),-.237-.282*low,.065+.044*s))
    if(grab===s){
     wrist.set(s*.06,.182,grab>0?.14:-.14)
     elbow.lerpVectors(anchor,wrist,.47).add(V(s*.106,.015,.091))
    }
   }else if(sit){
    elbow.add(V(s*.094,-.303,.034));wrist.add(V(s*.012,-.304,.357))
    if(utensil&&s<0){
     const bite=clamp(grab)
     utensil.visible=bite>.0001
     if(utensil.visible){
      elbow.set(-.333-.05*bite,.792+.061*bite,.235-.068*bite)
      wrist.set(-.159+.049*bite,.867+.194*bite,.455-.081*bite)
      utensil.position.copy(wrist).add(V(.007,-.009+bite*.04,.076))
      const destination=V(.012,.851+bite*.291,.791-bite*.544)
      utensil.quaternion.setFromUnitVectors(V(0,0,1),destination.sub(utensil.position).normalize())
      neck.rotation.x+=.19*bite
     }
    }
   }else if(ski){
    elbow.add(V(s*.165,-.276,-.044));wrist.add(V(s*.191,-.412,.239))
   }else{
    elbow.add(V(s*.079,-.303,-stride*.124-.038));wrist.add(V(s*.094,-.591,-stride*.259+.041))
    if(carry&&s<0){
     wrist.set(-.342,.863,.002)
     carry.position.set(-.362,.701,.002)
     carry.rotation.set(-.22,-.29,1.57)
    }
   }
   connect(upper,anchor,elbow);connect(fore,elbow,wrist)
   hand.position.copy(wrist)
   hand.rotation.set(sit?-1.323-(s<0?.72*grab:0):riding?-.425:-.128,0,riding?s*.34:.062*s)
  }
 }
 pose();return {root,pose}
}

// The left boot remains clipped in on a chairlift, with the tail hanging down.
export function liftBoard(){
 const b=new Batch()
 board(b)
 b.box(binding,0,.059,-.298,.197,.039,.17)
 b.box(binding,-.113,.154,-.298,.044,.19,.153,0,0,-.29)
 b.line(steel,-.061,.102,-.37,-.057,.106,-.217,.022)
 b.box(binding,0,.059,.298,.197,.039,.17)
 b.box(binding,-.113,.154,.298,.044,.19,.153,0,0,-.29)
 const m=bake(b,null,shell)
 m.rotation.set(.25,-1.55,.086,'YXZ')
 m.position.set(.462,.036,.435)
 return m
}
