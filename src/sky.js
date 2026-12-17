import * as T from 'three/webgpu'
import { cameraPosition, mix as blend, normalize, positionLocal, texture, vec2, vec3 } from 'three/tsl'
import { random } from './geometry.js'
import { releaseAfterUpload } from './texture-memory.js'

// Project the upper hemisphere stereographically to keep the pole seamless.
// Store radiance in one mipmapped channel so a distant star stays put as
// the camera pans. A dim halo keeps only the brightest stars visible at dusk.
function buildStarField() {
  const rng = random(13731)
  const size = 2048
  const field = new Uint8Array(size * size)
  for (let i = 0; i < 6900; i++) {
    const x = rng() * size,
      y = rng() * size,
      mag = rng() ** 5
    const radius = 0.58 + mag * 0.91
    for (let v = Math.max(0, Math.floor(y) - 2); v <= Math.min(size - 1, Math.floor(y) + 2); v++) {
      for (let u = Math.max(0, Math.floor(x) - 2); u <= Math.min(size - 1, Math.floor(x) + 2); u++) {
        const d2 = ((u - x) ** 2 + (v - y) ** 2) / (radius * radius)
        const value = (80 + mag * 175) * Math.exp(-d2 * 1.44) + mag * 22 * Math.exp(-d2 * 0.28)
        const j = v * size + u
        field[j] = Math.min(255, Math.max(field[j], value))
      }
    }
  }
  return { data: field, width: size, height: size }
}

let activeEnsureStars = null

export function ensureStars() {
  activeEnsureStars?.()
}

function createDeferredStarMap(uvNode, stars) {
  const placeholder = new T.DataTexture(new Uint8Array(1), 1, 1, T.RedFormat)
  placeholder.generateMipmaps = false
  placeholder.minFilter = T.LinearFilter
  placeholder.magFilter = T.LinearFilter
  placeholder.needsUpdate = true
  const starNode = texture(placeholder, uvNode)
  let populated = false
  let idleHandle = null
  const populate = () => {
    if (populated) return
    populated = true
    if (idleHandle !== null) {
      if (typeof cancelIdleCallback === 'function') cancelIdleCallback(idleHandle)
      else clearTimeout(idleHandle)
      idleHandle = null
    }
    const { data, width, height } = buildStarField()
    const full = new T.DataTexture(data, width, height, T.RedFormat)
    full.generateMipmaps = true
    full.minFilter = T.LinearMipmapLinearFilter
    full.magFilter = T.LinearFilter
    full.needsUpdate = true
    releaseAfterUpload(full, () => {
      full.image = buildStarField()
      full.needsUpdate = true
    })
    // Swap TextureNode.value onto a freshly sized 2048x2048 texture outside
    // any active render pass, and defer placeholder disposal to the next frame.
    starNode.value = full
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => placeholder.dispose())
    } else {
      placeholder.dispose()
    }
  }
  activeEnsureStars = () => {
    if (!populated && stars.value > 0.001) populate()
  }
  if (typeof window !== 'undefined') {
    if (typeof requestIdleCallback === 'function') {
      idleHandle = requestIdleCallback(() => populate(), { timeout: 4000 })
    } else {
      idleHandle = setTimeout(() => populate(), 1500)
    }
  }
  return { node: starNode, ensure: populate }
}

// The sky samples this layer along the eye ray. Distant terrain looks
// toward the light through the same cloud field for moving shade.
export function cloudProjection(origin, ray, wind) {
  return origin.xz
    .div(15700)
    .add(wind.mul(0.37))
    .add(ray.xz.mul(0.191).div(ray.y.max(0).add(0.21)))
}

export function skyDome(
  grain,
  wind,
  { top, low, haze, clouds, solarVector, lunarVector, storm, stars, moonlight, sunshine, alpenglow },
) {
  const mat = new T.MeshBasicNodeMaterial({ side: T.BackSide, fog: false, depthWrite: false })
  const eye = normalize(positionLocal)
  const height = eye.y.max(0)
  const sunlight = eye.dot(solarVector).clamp()
  const toward = sunlight.mul(sunlight)
  // The warm belt hugs the illuminated horizon. Looking away from the
  // sun reveals cool air in the valley and a deeper blue at the zenith.
  const horizon = blend(haze, low, toward.mul(0.64).add(0.36))
  const gradient = height.mul(-4.95).exp().oneMinus()
  const sky = blend(horizon, top, gradient)
  const aureole = sunlight
    .pow(10)
    .mul(0.09)
    .add(sunlight.pow(82).mul(0.26))
    .add(sunlight.pow(810).mul(0.52))
    .add(sunlight.pow(6100).mul(0.98))
  const sunTint = blend(vec3(1, 0.86, 0.69), vec3(1, 0.49, 0.17), alpenglow)
  const disc = sunlight.smoothstep(0.999941, 0.999974).mul(3.2)
  const glow = sunTint.mul(aureole).add(disc).mul(sunshine)

  const starChart = createDeferredStarMap(eye.xz.div(height.add(1)).mul(0.5).add(0.5), stars)
  const chart = starChart.node.r
  const heavens = vec3(0.75, 0.86, 1).mul(chart).mul(height.smoothstep(0.02, 0.24)).mul(stars)
  const alignment = eye.dot(lunarVector).clamp()
  const maria = texture(grain, eye.sub(lunarVector).xy.mul(6.5)).b
  const moon = alignment
    .smoothstep(0.999855, 0.99989)
    .mul(maria.mul(1.06).add(0.46))
    .add(alignment.pow(550).mul(0.24))
    .add(alignment.pow(28).mul(0.068))
  const night = vec3(0.71, 0.84, 1).mul(moonlight).mul(moon).add(heavens)

  // Two wind-sheared cloud layers. Nearby banks move against high ice
  // streaks while the sun-facing edge catches more light than the base.
  const uv = eye.xz.div(height.add(0.21))
  const high = uv.add(wind).add(cameraPosition.xz.div(22000))
  const shear = texture(grain, high.mul(0.12)).b
  const streaks = texture(grain, high.mul(vec2(0.22, 0.63)).add(shear.mul(0.07)))
  const veil = shear
    .mul(0.49)
    .add(streaks.b.mul(0.41))
    .add(streaks.r.mul(0.16))
    .smoothstep(0.6, 0.85)
    .mul(0.47)
    .mul(height.smoothstep(0.008, 0.15))
  const base = cloudProjection(cameraPosition, eye, wind)
  const bank = texture(grain, base)
  const broken = texture(grain, base.mul(3.7).add(shear.mul(0.21)))
  const sample = texture(grain, base.add(solarVector.xz.mul(0.018))).b
  const vapour = bank.b.mul(0.63).add(broken.b.mul(0.25)).add(broken.r.mul(0.12))
  const cover = vapour
    .add(storm.mul(0.29))
    .sub(height.mul(0.131))
    .smoothstep(0.61, 0.794)
    .mul(height.smoothstep(0.008, 0.107))
  const silver = bank.b.sub(sample).mul(2.3).add(0.46).clamp()
  const underside = blend(haze, clouds, silver.mul(0.46).add(0.22)).mul(vapour.mul(-0.45).add(1.05))
  const edge = clouds.mul(toward.mul(0.11).add(1))
  const billows = blend(underside, edge, silver.mul(0.47).add(cover.oneMinus().mul(0.49)).clamp())
  const thin = blend(sky.add(night), clouds, veil)
  mat.colorNode = blend(thin, billows, cover.mul(0.965)).add(glow.mul(cover.mul(0.84).oneMinus()))
  const skyMesh = new T.Mesh(new T.SphereGeometry(24300, 40, 24), mat)
  skyMesh.renderOrder = 100
  return skyMesh
}
