import {clamp,mix} from './geometry.js'
export const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
export const bearing=(a,b)=>Math.atan2(b[0]-a[0],b[1]-a[1])
export const wrap=r=>Math.atan2(Math.sin(r),Math.cos(r))
export const point=(p,r,d)=>[p[0]+Math.sin(r)*d,p[1]+Math.cos(r)*d]
export function prepare(line){
 const p=line.p,s=[0]
 for(let i=1;i<p.length;i++)s.push(s[i-1]+distance(p[i-1],p[i]))
 line.s=s;line.len=s.at(-1)
 return line
}
export function at(line,d){
 if(!line.s)prepare(line)
 if(d<=0)return line.p[0]
 if(d>=line.len)return line.p.at(-1)
 let lo=0,hi=line.s.length-1
 while(hi>lo+1){let m=(hi+lo)>>1;if(line.s[m]<d)lo=m;else hi=m}
 const t=(d-line.s[lo])/(line.s[hi]-line.s[lo])
 return line.p[lo].map((v,j)=>mix(v,line.p[hi][j],t))
}
export function nearest(line,[x,z]){
 if(!line.s)prepare(line)
 let best=Infinity,s=0
 for(let i=1;i<line.p.length;i++){
  const [a,b]=line.p[i-1],u=line.p[i][0]-a,v=line.p[i][1]-b
  const t=clamp(((x-a)*u+(z-b)*v)/(u*u+v*v||1))
  const d=(x-a-t*u)**2+(z-b-t*v)**2
  if(d<best){best=d;s=mix(line.s[i-1],line.s[i],t)}
 }
 return {line,s,d:Math.sqrt(best)}
}
export function nearRoutes(lines,p,radius){
 return lines.map(l=>nearest(l,p)).filter(m=>m.d<radius).sort((a,b)=>a.d-b.d)
}
