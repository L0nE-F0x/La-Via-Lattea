import { kitPrint } from './equipment.js'
import * as T from 'three/webgpu'
import { V, Batch } from './geometry.js'
import { loadModel } from './resort-models.js'
import { headStyle } from './portraits.js'
import { poleLength } from './snowgear.js'
import { person } from './people.js'
import { cut, skinSuit } from './wardrobe.js'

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

export function fitCrowd(batch, kind, id, variant = 0, active = true, carry = null, skis = false) {
  if (typeof document === 'undefined') return
  const key = [kind, id, variant, active, carry, skis].join('/')
  loadModel('guests')
    .then((pack) => {
      if (!pack) return
      if (!cache.has(key)) cache.set(key, bake(pack, kind, id, variant, active, carry, skis))
      const geometry = cache.get(key)
      const visibility = batch.geometry.getAttribute('visibility')
      batch.geometry.dispose()
      batch.geometry = visibility ? geometry.clone() : geometry
      if (visibility) batch.geometry.setAttribute('visibility', visibility)
    })
    .catch((error) => console.warn('Using fallback crowd', error))
}
