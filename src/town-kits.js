import * as T from 'three/webgpu'
import { attribute, mix, vec3 } from 'three/tsl'
import { finish, glassView } from './alpine-surface.js'
import { darkness } from './daylight.js'
import { loadModel } from './resort-models.js'

// Blender writes metre UVs, a surface type, a warm-light mask and linear
// paint. All joinery and landmark meshes share the existing scan atlases.
function scans() {
  const tint = attribute('color', 'vec3')
  const flags = attribute('uv1', 'vec2')
  const kind = flags.x.mul(16).floor()
  const glazed = kind.equal(5)
  const metal = kind.equal(4).or(kind.equal(7))
  const grain = kind.lessThan(2)
  const strength = glazed.or(metal).select(0, kind.equal(6).select(0.115, grain.select(0.75, 0.62)))
  const scale = grain.select(1.45, kind.equal(2).select(2.5, 2.1))
  const surface = finish(attribute('uv', 'vec2').div(scale), kind.min(3), strength)
  const { sky, fresnel } = glassView()
  const glass = glazed.select(1, 0)
  const m = new T.MeshStandardNodeMaterial()
  m.colorNode = tint.mul(surface.albedo).mul(glazed.select(0.51, 1))
  m.normalNode = surface.normal
  m.roughnessNode = mix(metal.select(0.39, surface.rough), 0.16, glass)
  m.metalnessNode = metal.select(0.42, 0)
  m.emissiveNode = sky
    .mul(glass)
    .mul(fresnel.mul(0.5).add(0.32))
    .add(vec3(1, 0.54, 0.24).mul(flags.y).mul(darkness.mul(1.46).add(0.025)))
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
export function instanceLayer(scene) {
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
      group.instanceMatrix.setUsage(T.DynamicDrawUsage)
      group.castShadow = set.shadow
      group.receiveShadow = true
      group.matrixAutoUpdate = false
      group.frustumCulled = false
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
  }
  function show(record, asset = 'joinery', material = alpineKit, shadow = true) {
    const id = asset + '/' + record.name
    let set = sets.get(id)
    if (!set) {
      set = { id, slots: [], material, shadow }
      sets.set(id, set)
      loadModel('towns/' + asset).then((model) => {
        if (!model) return
        const part = model.getObjectByName(record.name)
        if (!part?.isMesh) {
          console.warn('Missing village model', id)
          return
        }
        set.part = part
        flush(set)
      })
    }
    set.slots.push(record.matrix)
  }
  return {
    start() {
      for (const set of sets.values()) set.slots.length = 0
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
