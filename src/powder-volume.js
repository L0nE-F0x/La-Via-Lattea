import * as T from 'three/webgpu'
import { attribute, cameraPosition, float, mix, positionWorld, texture3D, uniform, uv, vec3 } from 'three/tsl'
import { darkness, overcast, sunset } from './daylight.js'
import { random } from './random.js'
import { clamp } from './math.js'

// Periodic 64³ density, shared by every billow. The smallest octave is
// two voxels wide. Trilinear sampling does the interpolation during flight.
let volume
function powderField() {
  if (volume) return volume
  const n = 64
  const rng = random(9631)
  const values = new Float32Array(n ** 3)
  for (let size = 4; size <= 32; size *= 2) {
    const grid = Float32Array.from({ length: size ** 3 }, () => rng() - 0.5)
    const mask = size - 1
    const weight = (4 / size) ** 0.66
    const at = (x, y, z) => grid[((z & mask) * size + (y & mask)) * size + (x & mask)]
    const curve = (t) => t * t * (3 - 2 * t)
    const f = size / n
    let i = 0
    for (let z = 0; z < n; z++) {
      const k = Math.floor(z * f)
      const w = curve(z * f - k)
      for (let y = 0; y < n; y++) {
        const j = Math.floor(y * f)
        const v = curve(y * f - j)
        for (let x = 0; x < n; x++) {
          const a = Math.floor(x * f)
          const u = curve(x * f - a)
          const line = (b, c) => (1 - u) * at(a, b, c) + u * at(a + 1, b, c)
          const slice = (c) => (1 - v) * line(j, c) + v * line(j + 1, c)
          values[i++] += weight * ((1 - w) * slice(k) + w * slice(k + 1))
        }
      }
    }
  }
  const bytes = Uint8Array.from(values, (d) => Math.round(255 * clamp(0.5 + 1.09 * d)))
  volume = new T.Data3DTexture(bytes, n, n, n)
  volume.format = T.RedFormat
  volume.wrapS = volume.wrapT = volume.wrapR = T.RepeatWrapping
  volume.minFilter = volume.magFilter = T.LinearFilter
  volume.needsUpdate = true
  return volume
}

// The quad bounds a volume. Integrate across its chord instead of drawing
// a pre-lit image. The density field turns with its own eddy, while the
// light and viewing ray stay in world space, including in replay cameras.
export function powderVolume(direction, compact) {
  const field = powderField()
  const light = direction ?? uniform(new T.Vector3(0.64, 0.6, 0.48))
  const material = new T.MeshBasicNodeMaterial({
    transparent: true,
    vertexColors: true,
    depthWrite: false,
  })
  const eddy = attribute('eddy', 'vec4')
  const floor = attribute('snowPlane', 'vec4')
  const xy = uv().mul(2).sub(1)
  const length = xy.dot(xy).oneMinus().max(0).sqrt()
  const ray = positionWorld.sub(cameraPosition).normalize()
  // Reconstruct the view-facing section in world space. Each instance
  // supplies the rotated camera axes, its own noise seed and age.
  const across = attribute('billowX', 'vec3')
  const up = attribute('billowY', 'vec3')
  const p = across.mul(xy.x).add(up.mul(xy.y))
  const base = p
    .mul(0.71)
    .add(eddy.xyz)
    .add(vec3(0, eddy.w.mul(-0.37), 0))
  const span = ray.mul(length.mul(0.36))
  const taps = compact ? 3 : 5
  let optical = float(0)
  for (let i = 0; i < taps; i++) {
    const z = ((i + 0.5) * 2) / taps - 1
    const d = texture3D(field, base.add(span.mul(z))).level(0).r
    optical = optical.add(d.smoothstep(0.35, 0.78).mul(1 - z * z))
  }
  // Fade at the local inclined snow plane, not the lower edge of the
  // particle. A side view of a stop should never reveal a clipped disc.
  const clearance = floor.xy.dot(xy).add(floor.z).div(floor.w)
  const skirt = clearance.smoothstep(0.015, 0.31)
  const fleck = texture3D(field, base.mul(2.13)).level(0).r
  const depth = optical
    .mul(4.8 / taps)
    .mul(length.pow(2.4))
    .mul(fleck.mul(1.09).add(0.38))
  const shadow = texture3D(field, base.add(light.mul(0.15))).level(0).r
  const towardsSun = ray.dot(light).clamp().pow(5)
  const sunlight = overcast.oneMinus().mul(darkness.oneMinus())
  const rim = p.dot(light).mul(0.55).add(0.5).clamp()
  const scattering = rim.mul(0.73).add(towardsSun.mul(0.68)).mul(shadow.mul(-0.52).add(1.18))
  const tint = mix(vec3(1.1, 1.01, 0.92), vec3(1.45, 0.83, 0.42), sunset)
  const shade = mix(vec3(0.62, 0.78, 1.02), vec3(0.085, 0.147, 0.28), darkness)
  material.colorNode = shade.mul(depth.mul(-0.13).exp()).add(tint.mul(scattering).mul(sunlight))
  material.opacityNode = depth.negate().exp().oneMinus().mul(skirt)
  return material
}
