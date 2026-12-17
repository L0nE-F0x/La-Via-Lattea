import * as T from 'three/webgpu'
import { attribute, mix, vec2, vec3, positionWorld } from 'three/tsl'
import { finish, glassView } from './alpine-surface.js'
import { darkness } from './daylight.js'
import { loadModel } from './resort-models.js'

// Blender writes metre UVs, a surface type, a warm-light mask and linear
// paint. All joinery and landmark meshes share the existing scan atlases.
// A fine warm bond on Torre Rossa. Fade the narrow joints before a
// course drops below one pixel, so they do not shimmer during a descent.
function brick(uv) {
  const grid = uv.div(vec2(0.247, 0.07625))
  const width = grid.fwidth()
  const centre = vec2(grid.x.add(grid.y.floor().mod(2).mul(0.5)), grid.y)
  const edge = centre.fract().sub(0.5).abs()
  const mortar = edge.x.smoothstep(0.465, 0.5).max(edge.y.smoothstep(0.408, 0.5))
  const fade = width.y.smoothstep(0.18, 0.9).oneMinus()
  const variation = centre.floor().dot(vec2(0.8747, 0.1134)).fract()
  return variation.sub(0.5).mul(0.18).add(mortar.mul(0.22)).mul(fade).add(0.99)
}

function scans() {
  const tint = attribute('color', 'vec3')
  const flags = attribute('uv1', 'vec2')
  const kind = flags.x.mul(16).floor()
  const glazed = kind.equal(5)
  const metal = kind.equal(4).or(kind.equal(7))
  const grain = kind.lessThan(2)
  const strength = glazed
    .or(metal)
    .or(kind.equal(11))
    .select(0, kind.equal(6).select(0.115, grain.select(0.75, kind.equal(3).select(0.275, 0.62))))
  const polished = kind.equal(12)
  const scale = polished.select(0.43, grain.select(1.45, kind.equal(2).select(2.5, 2.1)))
  const uv = attribute('uv', 'vec2')
  const surface = finish(uv.div(scale), kind.min(3), polished.select(0.36, strength))
  const { sky, fresnel } = glassView()
  const glass = glazed.select(1, 0)
  const m = new T.MeshStandardNodeMaterial()
  const clay = kind.equal(10).select(brick(uv), 1)
  m.colorNode = tint.mul(surface.albedo).mul(glazed.select(0.51, 1)).mul(clay)
  m.normalNode = surface.normal
  m.roughnessNode = mix(metal.select(0.39, surface.rough), 0.16, glass)
  m.metalnessNode = metal.select(0.42, 0)
  const room = positionWorld.y
    .div(3.05)
    .floor()
    .mul(0.433)
    .add(positionWorld.xz.div(5).floor().dot(vec2(0.715, 0.381)))
    .fract()
  const lamp = glazed.and(flags.y.lessThan(0.24)).select(room.greaterThan(0.6).select(0.52, 0.02), flags.y)
  // Negative exposure is the light received inside a display case.
  // Keep the merchandise colour instead of turning it into a lamp.
  const lit = flags.y
    .lessThan(0)
    .select(tint.mul(vec3(1, 0.783, 0.569)).mul(flags.y.negate()), vec3(1, 0.54, 0.24).mul(lamp))
  m.emissiveNode = sky
    .mul(glass)
    .mul(fresnel.mul(0.5).add(0.32))
    .add(lit.mul(darkness.mul(1.46).add(0.025)))
  return m
}
export const alpineKit = scans()

const helper = new T.Object3D()
export function placement(name, x, y, z, yaw = 0, w = 1, h = 1, d = 1, roll = 0, pitch = 0) {
  helper.position.set(x, y, z)
  helper.scale.set(w, h, d)
  helper.rotation.set(pitch, yaw, roll, 'YZX')
  helper.updateMatrix()
  return { name, x, z, matrix: new Float32Array(helper.matrix.elements) }
}

// One reusable buffer per piece. Capacity only changes when entering a
// denser neighbourhood. The asynchronous load callback always reads the
// current list, even after a teleport to a different district.
export function instanceLayer(scene, cull = false, ready = () => {}) {
  const sets = new Map()
  function flush(set) {
    const count = set.slots.length
    const { part, slots } = set
    if (!part) return
    let group = set.group
    if (count && (!group || group.instanceMatrix.count < count)) {
      if (group) {
        group.removeFromParent()
        group.dispose()
      }
      const capacity = Math.max(8, T.MathUtils.ceilPowerOfTwo(count))
      group = set.group = new T.InstancedMesh(part.geometry, set.material ?? part.material, capacity)
      group.name = set.id
      if (set.tints) {
        group.instanceColor = new T.InstancedBufferAttribute(new Float32Array(3 * capacity), 3)
        group.instanceColor.setUsage(T.DynamicDrawUsage)
      }
      group.instanceMatrix.setUsage(T.DynamicDrawUsage)
      group.castShadow = set.shadow
      group.receiveShadow = true
      group.matrixAutoUpdate = false
      group.frustumCulled = cull
      scene.add(group)
    }
    if (!group) return
    group.visible = !!count
    group.count = count
    if (!count) return
    const attr = group.instanceMatrix
    for (let i = 0; i < count; i++) attr.array.set(slots[i], i * 16)
    attr.clearUpdateRanges()
    attr.addUpdateRange(0, count * 16)
    attr.needsUpdate = true
    if (set.tints) {
      for (let i = 0; i < count; i++) group.setColorAt(i, set.tints[i])
      group.instanceColor.clearUpdateRanges()
      group.instanceColor.addUpdateRange(0, count * 3)
      group.instanceColor.needsUpdate = true
    }
    if (cull) group.computeBoundingSphere()
  }
  function show(record, asset = 'joinery', material = alpineKit, shadow = true, tint = null) {
    const id = asset + '/' + record.name
    let set = sets.get(id)
    if (!set) {
      set = { id, slots: [], material, shadow, tints: tint ? [] : null }
      sets.set(id, set)
      loadModel(asset.startsWith('/') ? asset.slice(1) : 'towns/' + asset).then((model) => {
        if (!model) return
        const part = model.getObjectByName(record.name)
        if (!part?.isMesh) {
          console.warn('Missing village model', id)
          return
        }
        set.part = part
        if (typeof material === 'function') set.material = material(part)
        flush(set)
        ready()
      })
    }
    set.slots.push(record.matrix)
    if (set.tints) set.tints.push(tint)
  }
  return {
    start() {
      for (const set of sets.values()) {
        set.slots.length = 0
        if (set.tints) set.tints.length = 0
      }
    },
    show,
    finish() {
      for (const set of sets.values()) flush(set)
    },
    inspect() {
      return Object.fromEntries(
        Array.from(sets)
          .filter(([, s]) => s.group?.visible)
          .map(([id, s]) => [id, s.group.count]),
      )
    },
  }
}
