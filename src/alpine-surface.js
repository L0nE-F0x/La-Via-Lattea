// Metric material scans and baked, in-game reflection probes. The image pack
// comes from scripts/alpine_surfaces.py. No network requests during import.
import * as T from 'three/webgpu'
import {
  Fn,
  If,
  atan,
  cameraPosition,
  float,
  mix,
  normalWorldGeometry,
  positionWorld,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { darkness, sunset, overcast } from './daylight.js'
import { restoreEquipmentTexture } from './equipment.js'
import { restoreReleasedModels } from './resort-models.js'
import { detailMap, faceNormal, grainTile, loadDetail, scan } from './surface-detail.js'
import {
  applyLoadedImage,
  isTextureReleased,
  loadBitmapImage,
  releaseAfterUpload,
  restoreTexture,
  updateTextureAnisotropy,
} from './texture-memory.js'

const paint = new T.Texture(),
  surface = new T.Texture(),
  peaks = new T.Texture()
const paintNode = texture(paint),
  surfaceNode = texture(surface)
const available = uniform(0),
  reflected = uniform(0),
  row = uniform(0),
  local = uniform(1)
let load
export function prepareSurfaces() {
  if (load) return load
  async function decode(map, file) {
    const loadFile = async () => {
      const loaded = await loadBitmapImage('./village/' + file, { flipY: true })
      applyLoadedImage(map, loaded)
    }
    releaseAfterUpload(map, loadFile)
    await loadFile()
  }
  peaks.wrapS = T.RepeatWrapping
  peaks.colorSpace = T.SRGBColorSpace
  // landscape() samples only level(0) of skyline.webp; skip unused mip chain (-7.5 MB VRAM).
  peaks.generateMipmaps = false
  peaks.minFilter = T.LinearFilter
  // The two relief pages are data (including the square-root multiplier).
  load = Promise.allSettled([
    loadDetail(),
    Promise.all([decode(paint, 'surfaces.webp'), decode(surface, 'relief.jpg')]).then(() => {
      available.value = 1
    }),
    decode(peaks, 'skyline.webp').then(() => {
      reflected.value = 1
    }),
  ]).then((results) => {
    for (const r of results) if (r.status === 'rejected') console.warn('Village material fallback', r.reason)
  })
  return load
}
export function surfaceFiltering(samples) {
  for (const map of [paint, surface, detailMap]) {
    updateTextureAnisotropy(map, samples)
  }
}

// Re-hydrate rider-preview textures (detailMap & skyline reflection peaks) ONLY
// when they were already loaded by the main game and released after upload.
// Does zero network work when opening the fitting room on the title screen.
export async function restorePreviewTextures() {
  const tasks = [restoreEquipmentTexture(), restoreReleasedModels(['patrol-mitt', 'summit-pack'])]
  for (const map of [detailMap, peaks]) {
    if (isTextureReleased(map)) tasks.push(restoreTexture(map))
  }
  if (tasks.length) await Promise.allSettled(tasks)
}

const sites = [
  [174, 211],
  [-93, 202],
  [806, -950],
  [3012, -3148],
  [-1563, -7330],
  [-2416, -7003],
  [-4850, -406],
  [-6519, 1562],
  [-10136, 2392],
  [-12369, 3318],
]
export function probeAt(x, z) {
  let best = Infinity,
    found = 0
  for (let i = 0; i < sites.length; i++) {
    const d = (x - sites[i][0]) ** 2 + (z - sites[i][1]) ** 2
    if (d < best) {
      best = d
      found = i
    }
  }
  return found
}
export function focusGlass(p) {
  row.value = probeAt(p.x, p.z)
  // Fade out street reflections on exposed upper lifts and between towns.
  const [x, z] = sites[row.value]
  local.value = T.MathUtils.smoothstep(Math.hypot(p.x - x, p.z - z), 375, 590)
}

// A 360° turn, with the first camera looking down +Z. Keep derivatives
// continuous across the wrap and keep the top and bottom mips inside a row.
export function landscape(ray) {
  const u = atan(ray.x.negate(), ray.z).mul(0.5 / Math.PI)
  const v = ray.y.div(ray.xz.length().max(0.1)).mul(0.625).add(0.5).clamp(0.045, 0.955)
  const q = vec2(u, v.add(float(sites.length - 1).sub(row)).div(sites.length))
  const sample = texture(peaks, q).level(0).rgb
  const sky = mix(vec3(0.37, 0.51, 0.69), vec3(0.064, 0.155, 0.36), ray.y.smoothstep(0.035, 0.55))
  const field = mix(vec3(0.71, 0.78, 0.91), sky, ray.y.smoothstep(-0.25, 0.033))
  const view = mix(field, sample, reflected.mul(local.oneMinus()))
  const amber = vec3(1.18, 0.83, 0.69)
    .mul(view)
    .add(vec3(0.145, 0.038, 0.012).mul(ray.y.smoothstep(-0.08, 0.09)))
  const blue = mix(mix(view, amber, sunset), field.mul(0.85), overcast.mul(0.74))
  return blue.mul(mix(vec3(1), vec3(0.042, 0.065, 0.134), darkness))
}

export function glassView(normal = normalWorldGeometry) {
  const eye = cameraPosition.sub(positionWorld).normalize()
  const ray = eye.negate().reflect(normal)
  const fresnel = eye.dot(normal).abs().clamp().oneMinus().pow(4)
  return { eye, ray, fresnel, sky: landscape(ray) }
}

// A fixed orientation on each face, including walls on diagonal streets.
export function wallUV() {
  const n = normalWorldGeometry
  const u = positionWorld.x.mul(n.z).sub(positionWorld.z.mul(n.x))
  return n.y.abs().greaterThan(0.7).select(positionWorld.xz, vec2(u, positionWorld.y))
}

const finishSurface = Fn(([map, st, dx, dy, weight]) => {
  const out = vec3(0, 0, 0.79).toVar()
  If(weight.greaterThan(0), () => {
    const detail = map.sample(st).grad(dx, dy).rgb
    out.assign(vec3(detail.xy.mul(2).sub(1).mul(weight), mix(0.79, detail.z, weight)))
  })
  return out
})

const finishAlbedo = Fn(([map, st, dx, dy, weight]) => {
  const out = vec3(1).toVar()
  If(weight.greaterThan(0), () => {
    out.assign(mix(vec3(1), map.sample(st).grad(dx, dy).rgb.mul(2).pow(2).min(2.55), weight))
  })
  return out
})

// Tile 0 is solid-sawn grain, 1 is planking, 2 is coursed stone and 3 is render.
// Differentiate before wrapping and before branching so opposite ends of a board
// never smear together and WGSL/GLSL derivatives stay in uniform control flow.
export function finish(q, kind, strength = 1) {
  const id = float(kind)
  const at = vec2(id.mod(2), id.mul(0.5).floor().oneMinus()).mul(0.5)
  const scale = 960 / 2048
  const dx = q.dFdx().mul(scale).toConst(),
    dy = q.dFdy().mul(scale).toConst()
  const st = q
    .fract()
    .mul(scale)
    .add(32 / 2048)
    .add(at)
  const far = positionWorld.distance(cameraPosition).smoothstep(38, 120).oneMinus()
  const weight = available.mul(far).mul(strength).toConst()
  const detail = finishSurface(surfaceNode, st, dx, dy, weight)
  const albedo = finishAlbedo(paintNode, st, dx, dy, weight)
  // Build a tangent frame from the actual (occasionally mirrored) metre
  // coordinates. The geometry can share one draw without authored tangents.
  const normal = faceNormal(q, detail.xy)
  return { albedo, normal, rough: detail.z }
}

// Timber and split rock carry their own fibre coordinates. For individual
// stones we want the grain of the cut, without painting extra mortar joints.
export function clad(tone, q, kind, strength, side = T.DoubleSide) {
  const base = finish(q, kind, strength)
  const wood = float(kind).lessThan(2)
  const fine = q.mul(wood.select(vec2(1.53, 2.41), vec2(0.71)))
  const surface = scan(fine, wood.select(grainTile.timber, grainTile.rock), wood.select(0.64, 0.86))
  const m = new T.MeshStandardNodeMaterial({ side })
  m.colorNode = tone.mul(base.albedo).mul(surface.z.add(1))
  m.normalNode = faceNormal(fine, surface.xy, base.normal)
  m.roughnessNode = base.rough.sub(surface.z.mul(0.22)).clamp(0.24, 0.98)
  return m
}
