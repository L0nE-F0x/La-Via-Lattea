import * as T from 'three/webgpu'
import { V, clamp, Batch } from './geometry.js'
import { outfits, trousers, loft } from './snowgear.js'
import { loadModel } from './resort-models.js'
import { coatModel, pants as playerPants } from './rider-kit.js'

// The same landmarks as connect() in people.js. Its local -Y axis runs
// from one joint to the next. Explicit inverses let a single garment bind
// to any pose, including loading a chair while the GLB is still in flight.
function joint(x, y, direction, length = 1) {
  const q = new T.Quaternion().setFromUnitVectors(V(0, -1, 0), direction)
  return new T.Matrix4().compose(V(x, y, 0), q, V(1, length, 1)).invert()
}
const down = V(0, -1, 0)
const rest = [joint(0, 0.94, down), joint(0, 0.919, down)]
for (const s of [-1, 1])
  rest.push(
    joint(s * 0.099, 0.94, down, 0.434),
    joint(s * 0.099, 0.506, down, 0.422),
    joint(s * 0.183, 1.349, V(s, 0, 0), 0.321),
    joint(s * 0.504, 1.349, V(s, 0, 0), 0.283),
  )

function ease(x, from, to) {
  const t = clamp((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

const variants = new Map()
// Only live outfit selections retain a custom suit. Its three poses share
// one set of buffers, separate from the wardrobe worn by the crowd.
const selected = new WeakMap()
function garment(model, asset, id, kit) {
  const cache = kit ? selected : variants
  const key = kit ?? asset + id
  if (cache.has(key)) return cache.get(key)
  const geometry = model.geometry.clone()
  const dye = model.geometry.attributes.color
  const { position } = geometry.attributes
  const indices = [],
    weights = [],
    colors = []
  const white = new T.Color(0xffffff),
    coat = new T.Color(outfits[id]),
    pants = new T.Color(kit ? playerPants[kit.pants][1] : trousers[id])
  const shade = new T.Color()
  // White shell panels accept the guest's palette, dark trims and zips
  // stay dark. The rider has a dedicated orange and ivory paint job.
  coat.multiplyScalar(1.32).addScalar(0.025)
  if (kit?.pants) pants.multiplyScalar(11).addScalar(0.18)
  else pants.multiplyScalar(5.7).addScalar(0.49)
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      u = Math.abs(x)
    const first = x < 0 ? 2 : 6
    if (y > 1.13) {
      const arm = ease(u, 0.139, 0.298)
      const fore = ease(u, 0.417, 0.588)
      indices.push(0, first + 2, first + 3, 0)
      weights.push(1 - arm, arm * (1 - fore), arm * fore, 0)
    } else {
      const trunk = ease(y, 0.854, 1.109)
      const leg = ease(y, 0.94, 0.773)
      const shin = ease(y, 0.602, 0.412)
      indices.push(0, 1, first, first + 1)
      weights.push(trunk, (1 - trunk) * (1 - leg), (1 - trunk) * leg * (1 - shin), (1 - trunk) * leg * shin)
    }
    shade.copy(asset === 'rider' ? white : coat)
    if (asset !== 'rider' || kit?.pants) shade.lerp(pants, ease(y, 0.899, 0.869))
    if (dye) shade.multiply(new T.Color().fromBufferAttribute(dye, i))
    colors.push(shade.r, shade.g, shade.b)
  }
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4))
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.userData.shared = true
  const material = model.material.clone()
  material.vertexColors = true
  const costume = { geometry, material }
  cache.set(key, costume)
  return costume
}

// Every guest can wear each of the three cuts without changing the
// palette that follows them between the distant and animated crowds.
const cuts = ['shell', 'puffer', 'anorak']
const baseCut = [0, 0, 1, 0, 2, 1, 0, 2]

const snood = new Batch()
loft(
  snood,
  0x242836,
  [
    [0.464, 0.092, 0.09, 0.023],
    [0.52, 0.095, 0.094, 0.029],
    [0.538, 0.093, 0.092, 0.03],
    [0.544, 0.096, 0.097, 0.03],
    [0.551, 0.093, 0.094, 0.03],
    [0.564, 0.082, 0.091, 0.03],
    [0.568, 0.053, 0.066, 0.028],
  ],
  22,
)
const collar = snood.bake()
collar.geometry.userData.shared = true

export function cut(id, variant = 0) {
  return id ? cuts[(baseCut[id] + variant) % 3] : 'rider'
}

export function skinSuit(model, key, id, rig, kit) {
  const { geometry, material } = garment(model, key, id, kit)
  const { torso, hips, limbs } = rig
  const joints = [torso, hips, ...limbs.flatMap((l) => [l.thigh, l.calf, l.upper, l.fore])]
  const skin = new T.SkinnedMesh(geometry, material)
  skin.bind(new T.Skeleton(joints, rest), new T.Matrix4())
  return skin
}

export async function dress(stance, torso, hips, limbs, outerwear, id, variant, kit) {
  const asset = kit ? coatModel(kit) : cut(id, variant)
  const scene = await loadModel(asset)
  const model = scene?.children[0]
  if (!model) return
  const skin = skinSuit(model, asset, id, { torso, hips, limbs }, kit)
  skin.name = asset + '-' + id
  // One conservative local bound covers sitting, tucking and carving.
  skin.boundingSphere = new T.Sphere(V(0, 0.89, 0), 1.35)
  skin.castShadow = skin.receiveShadow = true
  stance.add(skin)
  torso.add(collar.clone())
  for (const part of [outerwear, ...skin.skeleton.bones.slice(1)]) part.visible = false
}
