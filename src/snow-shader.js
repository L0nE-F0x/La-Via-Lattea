import * as T from 'three/webgpu'
import {
  cameraPosition,
  positionWorld as w,
  positionLocal,
  normalWorldGeometry,
  transformNormalToView,
  vec3,
  vec2,
  mix as blend,
  uniform,
  texture,
  attribute,
} from 'three/tsl'
import { clamp, random } from './geometry.js'
import { snowConditions } from './snow-surface.js'

// Seed three successive waves of traffic in the RGB channels. Each turn
// has a negative trough and positive displaced rim. The alpha channel
// records wider patches of loose, skidded snow. Tiling happens in piste
// metres rather than screen space, so the marks follow turns in the run.
function trafficMap() {
  const n = 1024
  const data = new Uint8Array(n * n * 4).fill(128)
  const rng = random(318126)
  for (let group = 0; group < 3; group++) {
    const count = [14, 26, 41][group]
    for (let k = 0; k < count; k++) {
      const pair = rng() < 0.61
      const offset = rng() * n,
        phase = rng() * Math.PI * 2
      const frequency = 1 + Math.floor(4 * rng()),
        amplitude = ((1.5 + rng() * 4.3) * n) / 48
      const skew = Math.floor(3 * rng()) - 1,
        thickness = ((pair ? 0.041 : 0.083) * n) / 48
      for (let y = 0; y < n; y++) {
        const t = (y / n) * Math.PI * 2,
          a = phase + frequency * t + 0.52 * Math.sin(t + phase)
        const x =
          offset +
          amplitude * (Math.sin(a) + 0.21 * Math.sin(2 * a + phase)) +
          0.53 * Math.sin(14 * t) +
          0.68 * Math.sin(9 * t)
        const center = x + Math.sin(phase + t) * n * 0.072 + skew * y
        const weight = 0.19 + 0.81 * clamp(Math.cos(t * 3 + phase) * 0.63 + 0.55)
        const skid = clamp(Math.sin(phase - a) * 1.98 - 0.59) * weight
        const radius = thickness * (1 + 0.45 * Math.cos(a) ** 2) + skid * (pair ? 1.1 : 3.2)
        const separation = pair ? 4.19 + Math.cos(a + phase) : 0
        const reach = radius * 1.96 + separation
        for (let i = Math.ceil(center - reach); i < center + reach; i++) {
          const d = Math.abs(Math.abs(i - center) - separation) / radius
          if (d > 1.96) continue
          const p = 4 * (y * n + (i & (n - 1)))
          const compression = clamp(1 - d * d)
          const rim = clamp(1 - Math.abs(d - 1.31) * 1.73)
          const gain = (0.66 + rng() * 0.46) * weight
          data[p + group] = clamp(data[p + group] + (rim * 115 - compression * 108) * gain, 1, 255)
          data[p + 3] = clamp(data[p + 3] + (2 * rng() - 1) * skid * 98, 0, 255)
        }
      }
    }
  }
  const map = new T.DataTexture(data, n, n, T.RGBAFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

// The same drifts as snowTexture(x,z) in snow-surface.js, evaluated at
// world coordinates. Short, broken wind ripples sit on the longer swells.
function rolls() {
  return w.xz
    .dot(vec2(0.219, 0.137))
    .sin()
    .mul(w.xz.dot(vec2(-0.075, 0.326)).sin())
    .mul(0.25)
    .add(w.xz.dot(vec2(1.47, -0.74)).sin().mul(0.15))
    .add(w.xz.dot(vec2(2.13, 2.88)).sin().mul(0.1))
    .add(0.5)
}

function impressions(tracks, range) {
  const uv = w.xz.sub(tracks.origin).div(tracks.width)
  const textureUV = uv.add(0.5)
  const mask = uv.x
    .abs()
    .max(uv.y.abs())
    .smoothstep(0.369, 0.483)
    .oneMinus()
    .mul(range.smoothstep(24, 35).oneMinus())
  const step = 1 / tracks.texture.image.width
  function depth(x, z) {
    return texture(tracks.texture, textureUV.add(vec2(x * step, z * step))).r
  }
  const center = depth(0, 0)
  const relief = center.sub(128 / 255).mul(mask)
  const tilt = vec2(depth(-1, 0).sub(depth(1, 0)), depth(0, -1).sub(depth(0, 1)))
    .mul(mask)
    .mul(0.62)
  const tone = relief.mul(vec3(1.16, 1.01, 0.76)).add(1)
  return { tone, tilt, untouched: relief.abs().smoothstep(0.013, 0.17).oneMinus() }
}

export function snowShader({ snow, ambient, detail, powder, drift, range, tracks, grain, direction }) {
  const wear = uniform(0),
    wetness = uniform(0),
    frost = uniform(1)
  function setHour(hour) {
    const state = snowConditions(hour)
    wear.value = state.wear
    wetness.value = state.wetness
    frost.value = state.frost
  }
  setHour(9)
  const trace = impressions(tracks, range)
  const near = range.smoothstep(37, 143).oneMinus()
  const dunes = rolls()
  const wind = vec2(w.x.mul(0.38).sub(w.z.mul(0.53)), w.z.mul(0.095).add(w.x.mul(0.138)))
  const sweep = texture(grain, wind.mul(0.31).add(detail.br.mul(0.045)))
  const crust = sweep.b.sub(0.5).mul(0.54).add(dunes.sub(0.5).mul(0.41))
  const blown = crust.mul(near)
  const base = snow.mul(trace.tone)
  const loose = base.mul(blown.mul(vec3(0.65, 0.55, 0.43)).add(1))
  const softBump = drift.add(vec2(blown, blown.mul(-0.68))).add(trace.tilt)

  const surface = new T.MeshLambertNodeMaterial({
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const stripe = attribute('stripe', 'float')
  const s = attribute('trailS', 'float')
  const verge = attribute('pisteEdge', 'float')
  const groomed = verge.add(detail.b.sub(0.5).mul(0.64)).smoothstep(0.6, 3.65)
  // Keep the raised groomer bed below the clearance of a walking boot.
  const crown = s.mul(0.145).sin().mul(0.003).sub(verge.smoothstep(0, 5).oneMinus().mul(0.009))
  surface.positionNode = positionLocal.add(vec3(0, crown, 0))
  const roughness = wear.mul(dunes.mul(0.72).add(0.21)).add(0.035)
  const access = near.mul(groomed).mul(trace.untouched)
  const uv = vec2(stripe.add(s.mul(0.027).sin().mul(2.1)).div(48), s.div(83))
  const grooves = texture(trafficMap(), uv.add(detail.br.sub(0.5).mul(0.00079)))
  const volume = vec3(wear.smoothstep(0, 0.19), wear.smoothstep(0.13, 0.62), wear.smoothstep(0.39, 0.96))
  const tracksToday = grooves.rgb
    .sub(128 / 255)
    .dot(volume)
    .mul(0.83)
  const chips = grooves.a.sub(0.5).mul(wear).mul(0.74)
  const worn = tracksToday.add(chips).mul(access)
  // The teeth of the tiller leave a roughly seven-centimetre pitch.
  // Attenuate before they fall below a pixel to avoid shimmer at speed.
  const phase = stripe.mul(88).add(detail.b.mul(0.87)).add(powder.g.mul(0.49))
  const ridges = phase.sin().mul(0.174).sub(phase.mul(2).cos().mul(0.047))
  const intact = phase
    .fwidth()
    .smoothstep(1.25, 4.5)
    .oneMinus()
    .mul(roughness.smoothstep(0.11, 0.77).oneMinus())
    .mul(worn.abs().smoothstep(0.012, 0.12).oneMinus())
    .mul(access)
  const comb = ridges.mul(intact)
  const seam = stripe
    .mul(1.51)
    .cos()
    .smoothstep(0.982, 1)
    .mul(0.093)
    .mul(wear.mul(0.92).oneMinus())
    .mul(access)
  const churn = crust.mul(roughness).mul(access)
  const slush = roughness.mul(wetness).mul(sweep.r).mul(access)
  const packed = base
    .mul(comb.sub(seam).add(churn.mul(0.51)).add(1))
    .mul(worn.mul(vec3(1.17, 1.03, 0.83)).add(1))
    .mul(slush.mul(vec3(-0.21, -0.16, -0.093)).add(1))
  // The derivative of lateral distance tracks the groomer's direction
  // through curves without an extra orientation attribute on every vertex.
  const side = w.xz.dFdx().mul(stripe.dFdx()).add(w.xz.dFdy().mul(stripe.dFdy())).add(0.00000004).normalize()
  const groove = phase.cos().mul(0.16).mul(intact).mul(frost.mul(0.25).add(0.75))
  const tumble = worn.mul(0.53).add(churn.mul(0.53))
  const hardBump = drift
    .mul(roughness.add(0.48))
    .add(side.mul(groove.add(tumble)))
    .add(trace.tilt)
  const normal = blend(softBump, hardBump, groomed)
  const terrainNormal = normalWorldGeometry.add(vec3(normal.x, 0, normal.y)).normalize()
  // Meltwater gives the packed lanes a narrower reflection in the
  // afternoon light. Freshly churned ridges interrupt the sheen.
  const halfVector = direction.add(cameraPosition.sub(w).normalize()).normalize()
  const sheen = terrainNormal
    .dot(halfVector)
    .clamp()
    .pow(49)
    .mul(slush)
    .mul(worn.abs().smoothstep(0.022, 0.19).oneMinus())
    .mul(0.76)
  surface.colorNode = blend(loose, packed.mul(sheen.add(1)), groomed).mul(ambient)
  surface.normalNode = transformNormalToView(terrainNormal)
  return { surface, loose, softBump, setHour }
}
