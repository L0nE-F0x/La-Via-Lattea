import { grainTile, relief } from './surface-detail.js'
import * as T from 'three/webgpu'
import { attribute, float, materialColor, mix, texture, uv, vec3 } from 'three/tsl'
import { finish, wallUV, glassView } from './alpine-surface.js'
import { darkness } from './daylight.js'
import { loadModel } from './resort-models.js'

const masks = new Map()
const materials = new WeakMap()

// A 60 m refresh on Standard sees chalet 216 at 254 m, just before the park
// gate. Keep promoted buildings a little longer when the rider turns back.
export function townDetail(count) {
  const near = new Uint8Array(count)
  let bx = Infinity,
    bz = Infinity
  return {
    refresh() {
      bx = Infinity
    },
    moved(x, z) {
      if (Math.hypot(x - bx, z - bz) < 60) return false
      bx = x
      bz = z
      return true
    },
    detailed(i, distance) {
      const visible = distance <= (near[i] ? 285 : 260)
      near[i] = +visible
      return visible
    },
  }
}

// The four measured ground floors are normalised to one square metre.
// Avoid stretching a chalet across a warehouse or the landmark towers.
export function facade(w, d, floors, index) {
  const aspect = w / d
  if (floors === 5 && w >= 18 && w <= 46 && d >= 9 && d <= 23 && aspect >= 1.34 && aspect < 3.1)
    return 'hotel'
  if (floors === 3 && w >= 10 && w <= 23 && d >= 7 && d <= 19 && aspect >= 0.9 && aspect < 1.96)
    return 'lodge'
  if (floors !== 2 || w < 6.4 || w > 17.5 || d < 5.5 || d > 15 || aspect < 0.82 || aspect > 1.95) return
  return aspect < 1.18 || (aspect < 1.45 && index % 2) ? 'cabin' : 'chalet'
}

function hash32(n) {
  let h = (n | 0) ^ 0x9e3779b1
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b)
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

// Stable per-building room occupancy across the three RGB pane-mask channels
// plus a subtle tungsten/amber warmth shift, independent of streaming order.
const ORDERS = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
]

export function windowSelection(id, key = '') {
  let salt = 0
  for (let i = 0; i < key.length; i++) salt = (salt * 31 + key.charCodeAt(i)) | 0
  const h = hash32(Math.imul((id | 0) + 1, 2654435761) ^ salt)
  const h2 = hash32(h ^ 0x632be59b)
  const order = ORDERS[h % 6]
  const mode = (h >>> 4) % 20
  const bright = 0.96 + ((h2 & 255) / 255) * 0.18
  const mid = 0.72 + (((h2 >>> 8) & 255) / 255) * 0.18
  const soft = 0.54 + (((h2 >>> 16) & 255) / 255) * 0.16
  const out = [0, 0, 0]
  if (mode < 3) {
    out[order[0]] = bright
  } else if (mode < 18) {
    out[order[0]] = bright
    out[order[1]] = mode < 11 ? mid : soft
  } else {
    out[order[0]] = bright
    out[order[1]] = mid
    out[order[2]] = soft
  }
  return [out[0], out[1], out[2], ((h2 >>> 24) & 255) / 255]
}

function fallbackMask() {
  const tex = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, T.RGBAFormat)
  tex.colorSpace = T.NoColorSpace
  tex.flipY = false
  tex.needsUpdate = true
  return tex
}

function loadWindowMask(key) {
  if (!masks.has(key)) {
    const loader = new T.TextureLoader()
    masks.set(
      key,
      loader
        .loadAsync('./window-masks/' + key + '.png')
        .then((tex) => {
          tex.flipY = false
          tex.colorSpace = T.NoColorSpace
          tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
          tex.anisotropy = 4
          return tex
        })
        .catch((error) => {
          console.warn('Using dark window mask fallback for', key, error)
          return fallbackMask()
        }),
    )
  }
  return masks.get(key)
}

// Wrap the untouched GLB PBR material with darkness-driven selective window
// emission. Walls, shutters, roofs and snow read zero in the mask and stay dark.
export function facadeMaterial(baseMaterial, windowMask, key = '') {
  const material = new T.MeshStandardNodeMaterial().copy(baseMaterial)
  const pane = texture(windowMask, uv()).rgb
  const selection = attribute('windowLights', 'vec4')
  const wR = pane.r.mul(selection.x)
  const wG = pane.g.mul(selection.y)
  const wB = pane.b.mul(selection.z)
  const anyPane = pane.r.max(pane.g).max(pane.b)
  const lit = wR.add(wG).add(wB).clamp(0, 1)
  const unlit = anyPane.sub(lit).clamp(0, 1)

  // Unlit windows darken cleanly after sunset (preventing warm daytime-painted
  // panes from reading lit under moonlight) while daylight remains untouched.
  const dim = float(1).sub(unlit.mul(darkness).mul(key === 'hotel' ? 0.35 : 0.78))
  const { sky, fresnel } = glassView()
  const pore = finish(wallUV().div(1.48), key === 'hotel' ? 3 : 0, anyPane.oneMinus().mul(0.41))
  material.colorNode = materialColor.rgb.mul(dim).mul(pore.albedo)

  const warmBase = mix(vec3(0.95, 0.48, 0.13), vec3(1, 0.64, 0.23), selection.w)
  const glow = warmBase
    .mul(vec3(1.02, 0.96, 0.88))
    .mul(wR)
    .add(warmBase.mul(vec3(0.96, 0.86, 0.74)).mul(wG))
    .add(warmBase.mul(vec3(1.05, 1.04, 1.06)).mul(wB))

  // Match lodgeMaterial's darkness response (darkness * 1.38 + 0.032) at dusk
  // and night while staying strictly dark in full daylight (darkness === 0).
  const nightGain = darkness.mul(1.38).add(darkness.smoothstep(0, 0.08).mul(0.032))
  material.emissiveNode = glow.mul(nightGain).add(sky.mul(fresnel.mul(0.29).add(0.19)).mul(anyPane))
  return relief(
    material,
    wallUV(),
    key === 'hotel' ? grainTile.rock : grainTile.timber,
    anyPane.oneMinus().mul(0.51),
  )
}

function instancedGeometry(source, capacity) {
  const geometry = new T.BufferGeometry()
  geometry.index = source.index
  for (const [name, attr] of Object.entries(source.attributes)) geometry.setAttribute(name, attr)
  geometry.setAttribute('windowLights', new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4))
  geometry.boundingBox = source.boundingBox
  geometry.boundingSphere = source.boundingSphere
  return geometry
}

export function facades(parent, removeFallback, loaders = {}) {
  const styles = new Map()
  const placement = new T.Object3D()
  const color = new T.Color()
  const fetchModel = loaders.loadModel ?? loadModel
  const fetchMask = loaders.loadWindowMask ?? loadWindowMask

  function write(style) {
    const { key, model, material, plots } = style
    if (!model || !material) return
    let group = style.group
    if (!group || plots.length > group.instanceMatrix.count) {
      const capacity = Math.max(8, plots.length * 2)
      group?.removeFromParent()
      group?.dispose()
      const geometry = instancedGeometry(model.geometry, capacity)
      group = style.group = new T.InstancedMesh(geometry, material, capacity)
      group.castShadow = group.receiveShadow = true
      group.name = model.name
      parent.add(group)
      group.updateMatrix()
      group.updateMatrixWorld(true)
      group.matrixAutoUpdate = false
    }
    const lights = group.geometry.getAttribute('windowLights')
    group.count = plots.length
    for (const [n, { id, matrix }] of plots.entries()) {
      group.setMatrixAt(n, matrix)
      group.setColorAt(n, color.setHex([0xfff6ea, 0xfffdf9, 0xf2f5ff, 0xffffff][id % 4]))
      const [r, g, b, w] = windowSelection(id, key)
      lights.setXYZW(n, r, g, b, w)
      removeFallback(id)
    }
    group.visible = !!group.count
    if (group.count) {
      group.instanceMatrix.clearUpdateRanges()
      group.instanceMatrix.addUpdateRange(0, group.count * 16)
      group.instanceMatrix.needsUpdate = true
      if (group.instanceColor) {
        group.instanceColor.clearUpdateRanges()
        group.instanceColor.addUpdateRange(0, group.count * 3)
        group.instanceColor.needsUpdate = true
      }
      lights.clearUpdateRanges()
      lights.addUpdateRange(0, group.count * 4)
      lights.needsUpdate = true
      group.computeBoundingSphere()
    } else {
      group.boundingSphere = null
    }
  }

  return {
    begin() {
      for (const { plots } of styles.values()) plots.length = 0
    },
    add(key, id, x, y, z, yaw, w, d, floors) {
      if (!styles.has(key)) {
        const style = { key, plots: [] }
        styles.set(key, style)
        if (typeof document !== 'undefined' || loaders.loadModel)
          Promise.all([fetchModel(key), fetchMask(key)]).then(([scene, windowMask]) => {
            const part = scene?.children[0]
            if (!part) return
            style.model = part
            if (loaders.loadWindowMask) style.material = facadeMaterial(part.material, windowMask, key)
            else {
              if (!materials.has(part.material))
                materials.set(part.material, facadeMaterial(part.material, windowMask, key))
              style.material = materials.get(part.material)
            }
            write(style)
          })
      }
      const style = styles.get(key)
      placement.position.set(x, y, z)
      placement.rotation.y = yaw
      placement.scale.set(w, floors * 3.12 + (floors === 5 ? 1.65 : Math.min(3.5, w * 0.24)), d)
      placement.updateMatrix()
      style.plots.push({ id, matrix: placement.matrix.clone() })
      return !!(style.model && style.material)
    },
    finish() {
      for (const style of styles.values()) write(style)
    },
  }
}
