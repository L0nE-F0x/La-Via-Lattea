import { equipment } from './surface-detail.js'
import * as T from 'three/webgpu'
import {
  attribute,
  clamp as clampNode,
  float,
  luminance,
  materialReference,
  max,
  min,
  mix,
  pow,
  smoothstep,
  texture,
  vec3,
} from 'three/tsl'
import { V, clamp, Batch } from './geometry.js'
import { outfits, trousers, loft } from './snowgear.js'
import { loadModel, peekModel } from './resort-models.js'
import { coatModel, pants as playerPants } from './rider-kit.js'
import { fitSuit, suitSkeleton } from './garment-rig.js'

function ease(x, from, to) {
  const t = clamp((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

function luma(c) {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
}

// Measured waist seams and base trouser luminances for the four shipped GLBs.
// Normalising trouser folds around each model's base reflectance keeps dark
// creases legible and matches trouser colours across cuts without extreme gains.
export const garmentSpecs = {
  rider: { waist: [0.892, 0.87], pantsBase: 0.016, fixedCoat: true, hasYoke: false, hasCyan: false },
  shell: { waist: [0.89, 0.868], pantsBase: 0.038, fixedCoat: false, hasYoke: true, hasCyan: false },
  puffer: { waist: [0.916, 0.896], pantsBase: 0.047, fixedCoat: false, hasYoke: false, hasCyan: false },
  anorak: { waist: [0.91, 0.89], pantsBase: 0.014, fixedCoat: false, hasYoke: false, hasCyan: true },
}

export function gradeCoat(hex) {
  const c = new T.Color(hex)
  const y = luma(c)
  // Keep jacket dyes energy-conserving (<= 0.90) so bright swatches keep
  // baffle and crease shading, with a modest lift on darker hues like Plum.
  const lift = 0.9 + 0.22 * (1 - clamp(y / 0.28))
  const peak = Math.max(c.r, c.g, c.b, 1e-4)
  const scale = Math.min(lift, 0.9 / peak)
  const floor = 0.005 * (1 - clamp(y / 0.32))
  return new T.Color(c.r * scale + floor, c.g * scale + floor, c.b * scale + floor)
}

export function gradePants(hex) {
  const c = new T.Color(hex)
  const y = luma(c)
  // Lift crushed dark trousers (Graphite, Midnight) into a readable physical
  // dark-fabric band while keeping vivid choices faithful and unclipped.
  const lift = 0.032 * (1 - ease(y, 0, 0.095))
  const targetY = Math.min(y + lift, 0.215)
  const peak = Math.max(c.r, c.g, c.b, 1e-4)
  const gain = Math.min(targetY / Math.max(y, 0.012), 0.54 / peak, 1.9)
  let r = c.r * gain
  let g = c.g * gain
  let b = c.b * gain
  const darkFill = 1 - ease(y, 0, 0.085)
  const curY = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const fill = Math.max(0, targetY - curY) * darkFill
  r += fill * 0.94
  g += fill * 0.98
  b += fill * 1.08
  return new T.Color(r, g, b)
}

function mix3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

// Shared colour grading model applied per-pixel on near GLBs and per-vertex
// on the distant crowd pack so guests stay consistent across LOD transitions.
export function shadeFabric(tex, yZone, spec, coat, pants) {
  const texY = 0.2126 * tex.r + 0.7152 * tex.g + 0.0722 * tex.b
  const hemGuard = 1 - ease(texY, 0.08, 0.14)
  const isPants = clamp(ease(yZone, 0.05, 0.35) * hemGuard + ease(yZone, 0.92, 0.99))
  const rel = clamp(Math.pow(Math.max(texY / spec.pantsBase, 0.01), 0.85), 0.36, 1.24)
  const pantsCol = [pants.r * rel, pants.g * rel, pants.b * rel]

  let jacketCol
  if (spec.fixedCoat) {
    const toe = (1 - ease(texY, 0, 0.05)) * 0.016
    jacketCol = [tex.r + toe * 0.9, tex.g + toe * 0.95, tex.b + toe * 1.12]
  } else {
    const dyed = [tex.r * coat.r, tex.g * coat.g, tex.b * coat.b]
    const dyeMask = ease(texY, 0.035, 0.22)
    const trimLift = (1 - ease(texY, 0, 0.07)) * 0.018
    const darkTrim = [
      tex.r * 0.85 + trimLift * 0.92,
      tex.g * 0.85 + trimLift * 0.96,
      tex.b * 0.85 + trimLift * 1.1,
    ]
    jacketCol = mix3(darkTrim, dyed, dyeMask)
    if (spec.hasYoke) {
      const isYoke = (1 - ease(texY, 0.09, 0.24)) * ease(texY, 0.009, 0.02) * ease(tex.b - tex.r, 0.006, 0.02)
      const yokeDetail = clamp(Math.pow(Math.max(texY / 0.032, 0.01), 0.78), 0.45, 1.32)
      const yokeBase = mix3([0.044, 0.055, 0.074], [coat.r * 0.24, coat.g * 0.24, coat.b * 0.24], 0.08)
      jacketCol = mix3(
        jacketCol,
        [yokeBase[0] * yokeDetail, yokeBase[1] * yokeDetail, yokeBase[2] * yokeDetail],
        isYoke,
      )
    }
    if (spec.hasCyan) {
      const isCyan = ease(Math.min(tex.g, tex.b) - tex.r, 0.035, 0.13)
      const stripeDetail = clamp(texY / 0.24, 0.65, 1.18)
      const stripeBase = mix3([0.046, 0.054, 0.068], [coat.r * 0.28, coat.g * 0.28, coat.b * 0.28], 0.32)
      jacketCol = mix3(
        jacketCol,
        [stripeBase[0] * stripeDetail, stripeBase[1] * stripeDetail, stripeBase[2] * stripeDetail],
        isCyan,
      )
    }
  }
  const out = mix3(jacketCol, pantsCol, isPants)
  return new T.Color(clamp(out[0]), clamp(out[1]), clamp(out[2]))
}

function shadeFabricNode(tex, yZone, spec, coatNode, pantsNode) {
  const texY = luminance(tex)
  const hemGuard = smoothstep(0.08, 0.14, texY).oneMinus()
  const isPants = clampNode(
    smoothstep(0.05, 0.35, yZone)
      .mul(hemGuard)
      .add(smoothstep(0.92, 0.99, yZone)),
    0,
    1,
  )
  const rel = clampNode(pow(max(texY.div(spec.pantsBase), 0.01), 0.85), 0.36, 1.24)
  const pantsCol = pantsNode.mul(rel)

  let jacketCol
  if (spec.fixedCoat) {
    const toe = smoothstep(0, 0.05, texY).oneMinus().mul(0.016)
    jacketCol = tex.add(vec3(0.9, 0.95, 1.12).mul(toe))
  } else {
    const dyed = tex.mul(coatNode)
    const dyeMask = smoothstep(0.035, 0.22, texY)
    const trimLift = smoothstep(0, 0.07, texY).oneMinus().mul(0.018)
    const darkTrim = tex.mul(0.85).add(vec3(0.92, 0.96, 1.1).mul(trimLift))
    jacketCol = mix(darkTrim, dyed, dyeMask)
    if (spec.hasYoke) {
      const isYoke = smoothstep(0.09, 0.24, texY)
        .oneMinus()
        .mul(smoothstep(0.009, 0.02, texY))
        .mul(smoothstep(0.006, 0.02, tex.b.sub(tex.r)))
      const yokeDetail = clampNode(pow(max(texY.div(0.032), 0.01), 0.78), 0.45, 1.32)
      const yokeCol = mix(vec3(0.044, 0.055, 0.074), coatNode.mul(0.24), 0.08).mul(yokeDetail)
      jacketCol = mix(jacketCol, yokeCol, isYoke)
    }
    if (spec.hasCyan) {
      const isCyan = smoothstep(0.035, 0.13, min(tex.g, tex.b).sub(tex.r))
      const stripeDetail = clampNode(texY.div(0.24), 0.65, 1.18)
      const stripeCol = mix(vec3(0.046, 0.054, 0.068), coatNode.mul(0.28), 0.32).mul(stripeDetail)
      jacketCol = mix(jacketCol, stripeCol, isCyan)
    }
  }
  return clampNode(mix(jacketCol, pantsCol, isPants), 0, 1)
}

// One shared TSL node graph per (texture map, garment cut), reading per-material
// coatColor/pantsColor uniforms so all outfits of a cut share one compiled shader.
const fabricNodes = new WeakMap()
const coatRef = materialReference('coatColor', 'color')
const pantsRef = materialReference('pantsColor', 'color')
function sharedFabricColorNode(map, baseAsset, spec) {
  let byAsset = fabricNodes.get(map)
  if (!byAsset) {
    byAsset = new Map()
    fabricNodes.set(map, byAsset)
  }
  let node = byAsset.get(baseAsset)
  if (!node) {
    node = shadeFabricNode(texture(map).rgb, attribute('pantsZone', 'float'), spec, coatRef, pantsRef)
    byAsset.set(baseAsset, node)
  }
  return node
}

// Unified TSL colorNode for instanced distant crowd and lift passengers.
// partZone.x: 0 = suit (shaded via Shell spec + coatColor/pantsColor),
//             1 = ski/snowboard/pack (tinted by accentColor),
//             2 = baked head/boots/gloves/poles (raw vertex color).
let unifiedCrowdColorNode = null
export function crowdFabricColorNode() {
  if (!unifiedCrowdColorNode) {
    const tex = attribute('color', 'vec3')
    const zone = attribute('partZone', 'vec2')
    const coat = attribute('coatColor', 'vec3')
    const pants = attribute('pantsColor', 'vec3')
    const accent = attribute('accentColor', 'vec3')
    const suit = shadeFabricNode(tex, zone.y, garmentSpecs.shell, coat, pants)
    const kit = clampNode(tex.mul(accent), 0, 1)
    const isKit = smoothstep(0.5, 1.5, zone.x).mul(smoothstep(1.5, 2.5, zone.x).oneMinus())
    const isFixed = smoothstep(1.5, 2.5, zone.x)
    unifiedCrowdColorNode = mix(mix(suit, kit, isKit), tex, isFixed)
  }
  return unifiedCrowdColorNode
}

export function gradeBootColor(tex) {
  const y = luma(tex)
  const dark = 1 - ease(y, 0, 0.2)
  const targetY = y + dark * (0.024 + 0.032 * ease(y, 0, 0.045))
  const gain = Math.min(targetY / Math.max(y, 0.004), 2.4)
  const r = tex.r * gain
  const g = tex.g * gain
  const b = tex.b * gain
  const curY = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const fill = Math.max(0, targetY - curY)
  return new T.Color(clamp(r + fill * 0.92), clamp(g + fill * 0.97), clamp(b + fill * 1.08))
}

function bootColorNode(map) {
  const tex = texture(map).rgb
  const y = luminance(tex)
  const dark = smoothstep(0, 0.2, y).oneMinus()
  const targetY = y.add(dark.mul(smoothstep(0, 0.045, y).mul(0.032).add(0.024)))
  const gain = min(targetY.div(max(y, 0.004)), float(2.4))
  const scaled = tex.mul(gain)
  const fill = max(targetY.sub(luminance(scaled)), 0)
  return clampNode(scaled.add(vec3(0.92, 0.97, 1.08).mul(fill)), 0, 1)
}

const bootMaterials = new WeakMap()
async function gradeBoot(kind, limbs) {
  const scene = await loadModel(kind)
  const part = scene?.children[0]
  if (!part?.material?.map) return
  let graded = bootMaterials.get(part.material)
  if (!graded) {
    const original = part.material
    graded = new T.MeshStandardNodeMaterial().copy(original)
    graded.colorNode = bootColorNode(original.map)
    bootMaterials.set(original, graded)
    bootMaterials.set(graded, graded)
    part.material = graded
  }
  for (const { shoe } of limbs) {
    if (bootMaterials.has(shoe.material)) shoe.material = graded
  }
}

// Fit each unique source GLB geometry ONCE (skin weights + waist pantsZone).
// Near textured suits share this single fitted BufferGeometry across all
// outfits/kits, while distant vertex-colored suits share all base attributes
// and only store their per-outfit vertex colors.
const fittedBases = new WeakMap()
function fittedBase(sourceGeometry, baseAsset, spec) {
  let entry = fittedBases.get(sourceGeometry)
  if (!entry) {
    const geometry = sourceGeometry.clone()
    const { position } = geometry.attributes
    const count = position.count
    const indices = [],
      weights = []
    fitSuit(geometry.attributes, baseAsset, indices, weights)
    const zones = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      zones[i] = ease(position.getY(i), spec.waist[0], spec.waist[1])
    }
    geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(indices, 4))
    geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
    geometry.setAttribute('pantsZone', new T.Float32BufferAttribute(zones, 1))
    if (!sourceGeometry.attributes.color) {
      const neutral = new Float32Array(count * 3)
      neutral.fill(1)
      geometry.setAttribute('color', new T.Float32BufferAttribute(neutral, 3))
    }
    geometry.userData.shared = true
    entry = { geometry, zones }
    fittedBases.set(sourceGeometry, entry)
  }
  return entry
}

const texturedMaterials = new WeakMap()
function texturedSuitMaterial(sourceMat, baseAsset, spec, coatHex, pantsHex, coat, pants) {
  let byKey = texturedMaterials.get(sourceMat)
  if (!byKey) {
    byKey = new Map()
    texturedMaterials.set(sourceMat, byKey)
  }
  const mKey = baseAsset + ':' + coatHex + ':' + pantsHex
  let material = byKey.get(mKey)
  if (!material) {
    material = new T.MeshStandardNodeMaterial().copy(sourceMat)
    material.vertexColors = false
    material.coatColor = coat
    material.pantsColor = pants
    material.colorNode = sharedFabricColorNode(sourceMat.map, baseAsset, spec)
    byKey.set(mKey, material)
  }
  return material
}

const variants = new Map()
// Only live outfit selections retain a custom suit. Its three poses share
// one set of buffers, separate from the wardrobe worn by the crowd.
const selected = new WeakMap()
const _sample = new T.Color()
function garment(model, asset, id, kit) {
  const baseAsset = asset.split('-').at(-1)
  const spec = garmentSpecs[baseAsset] ?? garmentSpecs.shell
  const dye = model.geometry.attributes.color
  const coatHex = outfits[id]
  const pantsHex = kit ? playerPants[kit.pants][1] : trousers[id]
  const { geometry: baseGeom, zones } = fittedBase(model.geometry, baseAsset, spec)

  if (!dye && model.material?.map) {
    const coat = gradeCoat(coatHex)
    const pants = gradePants(pantsHex)
    const material = texturedSuitMaterial(model.material, baseAsset, spec, coatHex, pantsHex, coat, pants)
    return { geometry: baseGeom, material }
  }

  const cache = kit ? selected : variants
  const key = kit ?? asset + id
  if (cache.has(key)) return cache.get(key)
  const geometry = new T.BufferGeometry()
  geometry.index = baseGeom.index
  for (const name of Object.keys(baseGeom.attributes)) {
    if (name !== 'color') geometry.setAttribute(name, baseGeom.attributes[name])
  }
  const coat = gradeCoat(coatHex)
  const pants = gradePants(pantsHex)
  const count = baseGeom.attributes.position.count
  const colors = new Float32Array(count * 3)
  const white = new T.Color(0xffffff)
  for (let i = 0; i < count; i++) {
    const yZone = zones[i]
    if (dye) {
      // guests.glb stores sRGB texel samples in COLOR_0; decode to linear before
      // running the exact same fabric grading model as the near textured GLBs.
      _sample.fromBufferAttribute(dye, i).convertSRGBToLinear()
      const shaded = shadeFabric(_sample, yZone, spec, coat, pants)
      colors[i * 3] = shaded.r
      colors[i * 3 + 1] = shaded.g
      colors[i * 3 + 2] = shaded.b
    } else {
      const base = spec.fixedCoat ? white : coat
      _sample.copy(base).lerp(pants, yZone)
      colors[i * 3] = _sample.r
      colors[i * 3 + 1] = _sample.g
      colors[i * 3 + 2] = _sample.b
    }
  }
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
  0x32394a,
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
collar.material = equipment('weave', 0.76, 0, 0.93)
collar.geometry.userData.shared = true

export function cut(id, variant = 0) {
  return id ? cuts[(baseCut[id] + variant) % 3] : 'rider'
}

export function skinSuit(model, key, id, rig, kit) {
  const { geometry, material } = garment(model, key, id, kit)
  const skin = new T.SkinnedMesh(geometry, material)
  skin.bind(suitSkeleton(rig), new T.Matrix4())
  return skin
}

export function hasCachedSuit(id, variant = 0, kit) {
  const asset = kit ? coatModel(kit) : cut(id, variant)
  return !!peekModel(asset)?.children?.[0]
}

function applySuit(scene, asset, stance, torso, hips, limbs, outerwear, id, kit) {
  const model = scene?.children[0]
  if (!model) return
  const skin = skinSuit(model, asset, id, { torso, hips, limbs }, kit)
  skin.name = asset + '-' + id
  // One conservative local bound covers sitting, tucking and carving.
  skin.boundingSphere = new T.Sphere(V(0, 0.89, 0), 1.35)
  skin.castShadow = skin.receiveShadow = true
  stance.add(skin)
  const neckGaiter = collar.clone()
  neckGaiter.name = 'Collar'
  torso.add(neckGaiter)
  torso.userData.collar = neckGaiter
  outerwear.visible = hips.visible = false
  for (const { thigh, calf, upper, fore } of limbs) {
    thigh.visible = calf.visible = upper.visible = fore.visible = false
  }
}

export async function dress(stance, torso, hips, limbs, outerwear, id, variant, kit) {
  const asset = kit ? coatModel(kit) : cut(id, variant)
  const boot = limbs[0]?.shoe?.scale?.x < 0 ? 'hardboot' : 'softboot'
  const bootWork = gradeBoot(boot, limbs)
  const cached = peekModel(asset)
  if (cached) {
    applySuit(cached, asset, stance, torso, hips, limbs, outerwear, id, kit)
    await bootWork
    return
  }
  const scene = await loadModel(asset)
  applySuit(scene, asset, stance, torso, hips, limbs, outerwear, id, kit)
  await bootWork
}
