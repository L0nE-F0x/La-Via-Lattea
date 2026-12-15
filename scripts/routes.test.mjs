import {readFileSync} from 'node:fs'
import test from 'node:test'
import assert from 'node:assert/strict'
import {distance,at,prepare,nearest} from '../src/routes.js'
const a=JSON.parse(readFileSync('public/atlas.json'))
test('all selected lines can be ridden from beginning to end',()=>{
 for(const l of [...a.runs,...a.lifts,{p:a.road}]){
  prepare(l)
  assert(l.len>0)
  assert.deepEqual(at(l,0),l.p[0])
  assert.deepEqual(at(l,l.len),l.p.at(-1))
  assert(nearest(l,at(l,l.len*.48)).d<1e-5)
 }
})
test('both sides of the border and key connections',()=>{
 assert(a.runs.some(r=>r.name==='99'))
 assert(a.runs.some(r=>r.name==='Kandahar Agnelli'))
 for(const id of ['Cit Roc','Sestriere - Fraiteve','Pattemouche-Anfiteatro','Chalmettes'])assert(a.lifts.some(l=>l.name===id))
 assert(distance(a.road[0],a.areas[0].p)<150)
 assert(distance(a.road.at(-1),a.areas[8].p)<150)
})
