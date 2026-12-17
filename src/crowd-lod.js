import { kitPrint } from './equipment.js'
import * as T from 'three/webgpu'
import { V, Batch, clamp } from './geometry.js'
import { loadModel } from './resort-models.js'
import { headStyle } from './portraits.js'
import { poleLength } from './snowgear.js'
import { person } from './people.js'
import { cut, garmentSpecs, skinSuit } from './wardrobe.js'

// Five static poses, sampled from the same joint solver as the foreground
// actors. At range one instanced draw includes the entire outfit and kit.
const poses = new Map()
function sample(kind) {
  if (!poses.has(kind)) {
    const stand = kind === 'stand',
      sit = kind === 'seat' || stand
    const actor = person(sit ? 'seat' : kind, 1, 'sample')
    actor.frame.scale.setScalar(1)
    actor.pose(0, 0.45, sit ? 0 : 0.32, 0, 0, 0, 0, sit, {}, false, stand ? 1 : 0)
    actor.root.updateMatrixWorld()
    poses.set(kind, actor)
  }
  return poses.get(kind)
}
const glove = new T.IcosahedronGeometry(1, 0)
const cache = new Map()
const unifiedCache = new Map()

// Time-slice crowd geometry bakes (max 2 per animation frame) so when
// guests.glb resolves it never freezes the main thread with a burst of bakes.
const bakeQueue = []
let bakeScheduled = false
function flushBakes() {
  bakeScheduled = false
  let done = 0
  while (bakeQueue.length && done < 2) {
    const job = bakeQueue.shift()
    job()
    done++
  }
  if (bakeQueue.length) scheduleBakes()
}
function scheduleBakes() {
  if (bakeScheduled) return
  bakeScheduled = true
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(flushBakes)
  else flushBakes()
}

const INST_ATTRS = ['visibility', 'coatColor', 'pantsColor', 'accentColor']
function swapGeometry(batch, geometry) {
  const old = batch.geometry
  const carried = []
  for (let i = 0; i < INST_ATTRS.length; i++) {
    const name = INST_ATTRS[i]
    const attr = old.getAttribute(name)
    if (attr) {
      carried.push([name, attr])
      old.deleteAttribute(name)
    }
  }
  old.dispose()
  if (carried.length) {
    const next = new T.BufferGeometry()
    next.index = geometry.index
    for (const name of Object.keys(geometry.attributes)) {
      next.setAttribute(name, geometry.attributes[name])
    }
    for (let i = 0; i < carried.length; i++) {
      next.setAttribute(carried[i][0], carried[i][1])
    }
    batch.geometry = next
  } else {
    batch.geometry = geometry
  }
}

function ease(x, from, to) {
  const t = clamp((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

function bake(pack, kind, id, variant, active, carry, skis) {
  const actor = sample(kind)
  const get = (name) => pack.getObjectByName(name[0].toUpperCase() + name.slice(1))
  const b = new Batch()
  const style = cut(id, variant)
  const skin = skinSuit(get(style), 'distant-' + style, id, actor)
  const cloth = skin.geometry.clone()
  const attr = cloth.attributes.position
  const vertex = V()
  for (let i = 0; i < attr.count; i++) {
    skin.applyBoneTransform(i, vertex.fromBufferAttribute(attr, i))
    attr.setXYZ(i, vertex.x, vertex.y, vertex.z)
  }
  cloth.computeVertexNormals()
  b.add(cloth, 0xffffff)
  const print = kitPrint(id, variant)
  function part(key, matrix) {
    const geometry = get(key).geometry.clone()
    if (key === 'ski' || key === 'snowboard' || key === 'freestyle') {
      // Fold the kit colours into the existing instanced guest draw.
      const { position, color } = geometry.attributes
      const tint = new T.Color()
      for (let i = 0; i < position.count; i++) {
        const z = position.getZ(i)
        tint.set(z > 0.68 ? print.highlight : z < -0.51 ? print.accent : print.base)
        color.setXYZ(i, tint.r, tint.g, tint.b)
      }
    }
    b.add(geometry.applyMatrix4(matrix), 0xffffff)
  }
  part(headStyle(id, active, variant), actor.helmet.matrixWorld)
  for (const { shoe, hand } of actor.limbs) {
    const hard = skis || carry === 'ski'
    part(hard ? 'hardboot' : 'softboot', shoe.matrixWorld)
    const p = V(0, -0.084, 0).applyMatrix4(hand.matrixWorld)
    b.add(glove, 0x192031, p.x, p.y, p.z, 0.07, 0.114, 0.068)
    if (skis) part('ski', shoe.matrixWorld.clone().multiply(new T.Matrix4().makeTranslation(0, -0.038, 0)))
    if (kind === 'ski') {
      const tip = V(0, -poleLength, 0).applyMatrix4(hand.matrixWorld)
      b.line(0x434f69, p.x, p.y, p.z, tip.x, tip.y, tip.z, 0.015, 0.015, 4)
    }
  }
  const board = id % 2 ? 'freestyle' : 'snowboard'
  if (kind === 'board') part(board, new T.Matrix4())
  if (carry) {
    const rot = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, -0.285, 'ZYX'))
    for (const side of carry === 'ski' ? [-1, 1] : [0])
      part(side ? 'ski' : board, new T.Matrix4().compose(V(side * 0.066, 1.105, -0.252), rot, V(1, 1, 1)))
  }
  const geometry = b.geom()
  geometry.userData.shared = true
  return geometry
}

// Bake one neutral pose geometry tagged with per-vertex partZone (role, yZone)
// so all outfits of a pose share a single InstancedMesh shaded via per-instance
// coatColor, pantsColor and accentColor attributes.
function bakeUnified(pack, kind, active, carry, skis) {
  const actor = sample(kind)
  const get = (name) => pack.getObjectByName(name[0].toUpperCase() + name.slice(1))
  const b = new Batch()
  const zones = []
  const mark = (start, role, yZone = 0) => {
    const end = b.p.length / 3
    for (let i = start; i < end; i++) zones.push(role, yZone)
  }
  const source = get('shell')
  const spec = garmentSpecs.shell
  const skin = skinSuit(source, 'distant-shell', 1, actor)
  const cloth = new T.BufferGeometry()
  cloth.index = skin.geometry.index
  const srcPos = skin.geometry.attributes.position
  const posArr = new Float32Array(srcPos.count * 3)
  const rawDye = source.geometry.attributes.color
  const colArr = new Float32Array(srcPos.count * 3)
  const clothZones = new Float32Array(srcPos.count)
  const vertex = V()
  const sampleColor = new T.Color()
  const origPos = source.geometry.attributes.position
  for (let i = 0; i < srcPos.count; i++) {
    clothZones[i] = ease(origPos.getY(i), spec.waist[0], spec.waist[1])
    skin.applyBoneTransform(i, vertex.fromBufferAttribute(srcPos, i))
    posArr[i * 3] = vertex.x
    posArr[i * 3 + 1] = vertex.y
    posArr[i * 3 + 2] = vertex.z
    if (rawDye) {
      sampleColor.fromBufferAttribute(rawDye, i).convertSRGBToLinear()
      colArr[i * 3] = sampleColor.r
      colArr[i * 3 + 1] = sampleColor.g
      colArr[i * 3 + 2] = sampleColor.b
    } else {
      colArr[i * 3] = colArr[i * 3 + 1] = colArr[i * 3 + 2] = 1
    }
  }
  cloth.setAttribute('position', new T.Float32BufferAttribute(posArr, 3))
  cloth.setAttribute('color', new T.Float32BufferAttribute(colArr, 3))
  cloth.computeVertexNormals()
  b.add(cloth, 0xffffff)
  for (let i = 0; i < srcPos.count; i++) zones.push(0, clothZones[i])

  function part(key, matrix, role = 2) {
    const start = b.p.length / 3
    const geometry = get(key).geometry.clone()
    if (role === 1) {
      const { position, color } = geometry.attributes
      for (let i = 0; i < position.count; i++) {
        const z = position.getZ(i)
        const shade = z > 0.68 ? 1.15 : z < -0.51 ? 0.55 : 1.0
        color.setXYZ(i, shade, shade, shade)
      }
    }
    b.add(geometry.applyMatrix4(matrix), 0xffffff)
    mark(start, role, 0)
  }
  part(headStyle(1, active, 0), actor.helmet.matrixWorld, 2)
  const skiOffset = new T.Matrix4().makeTranslation(0, -0.038, 0)
  const matTmp = new T.Matrix4()
  for (const { shoe, hand } of actor.limbs) {
    const hard = skis || carry === 'ski'
    part(hard ? 'hardboot' : 'softboot', shoe.matrixWorld, 2)
    const gStart = b.p.length / 3
    const p = V(0, -0.084, 0).applyMatrix4(hand.matrixWorld)
    b.add(glove, 0x192031, p.x, p.y, p.z, 0.07, 0.114, 0.068)
    mark(gStart, 2, 0)
    if (skis) part('ski', matTmp.copy(shoe.matrixWorld).multiply(skiOffset), 1)
    if (kind === 'ski') {
      const pStart = b.p.length / 3
      const tip = V(0, -poleLength, 0).applyMatrix4(hand.matrixWorld)
      b.line(0x434f69, p.x, p.y, p.z, tip.x, tip.y, tip.z, 0.015, 0.015, 4)
      mark(pStart, 2, 0)
    }
  }
  if (kind === 'board') part('snowboard', new T.Matrix4(), 1)
  if (carry) {
    const rot = new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2, 0, -0.285, 'ZYX'))
    for (const side of carry === 'ski' ? [-1, 1] : [0])
      part(
        side ? 'ski' : 'snowboard',
        new T.Matrix4().compose(V(side * 0.066, 1.105, -0.252), rot, V(1, 1, 1)),
        1,
      )
  }
  const geometry = b.geom()
  geometry.setAttribute('partZone', new T.Float32BufferAttribute(zones, 2))
  geometry.userData.shared = true
  return geometry
}

export function fitCrowd(batch, kind, id, variant = 0, active = true, carry = null, skis = false) {
  if (typeof document === 'undefined') return
  const key = [kind, id, variant, active, carry, skis].join('/')
  loadModel('guests')
    .then((pack) => {
      if (!pack) return
      bakeQueue.push(() => {
        if (!cache.has(key)) cache.set(key, bake(pack, kind, id, variant, active, carry, skis))
        swapGeometry(batch, cache.get(key))
      })
      scheduleBakes()
    })
    .catch((error) => console.warn('Using fallback crowd', error))
}

export function fitCrowdUnified(batch, kind, active = true, carry = null, skis = false) {
  if (typeof document === 'undefined') return
  const key = [kind, active, carry, skis].join('/')
  loadModel('guests')
    .then((pack) => {
      if (!pack) return
      bakeQueue.push(() => {
        if (!unifiedCache.has(key)) unifiedCache.set(key, bakeUnified(pack, kind, active, carry, skis))
        swapGeometry(batch, unifiedCache.get(key))
      })
      scheduleBakes()
    })
    .catch((error) => console.warn('Using fallback crowd', error))
}
