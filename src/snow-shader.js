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
  // Compressed snow takes on the colour of skylight. Keep raised lips
  // diffuse so they stay legible in both low sun and full mountain shade.
  const tone = relief
    .min(0)
    .mul(vec3(1.19, 1.005, 0.71))
    .add(relief.max(0).mul(0.69))
    .add(1)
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
  const near = range.smoothstep(39, 153).oneMinus()
  const dunes = rolls()
  // Wind scours the exposed faces, depositing loose snow in the lee.
  // Rotate the long bands relative to the existing metre-scale grain.
  // The two scales drift out of phase across the entire mountainside.
  const wind = vec2(w.xz.dot(vec2(0.79, -0.61)), w.xz.dot(vec2(0.61, 0.79)))
  const basin = texture(grain, wind.div(vec2(147, 258))).b
  const sweep = texture(grain, wind.mul(vec2(0.176, 0.051)).add(detail.bb.mul(0.045)).add(basin.mul(0.203)))
  const crust = sweep.b.sub(0.55).mul(0.51).add(dunes.sub(0.5).mul(0.37))
  const shelter = basin.smoothstep(0.19, 0.93).mul(0.64).add(0.52)
  const blown = crust.mul(near).mul(shelter)
  // Broken, low ripples with a steeper downwind edge. Derivatives fade
  // them before they could alias at speed or on a distant ridge.
  const ripple = wind.x.mul(13.5).add(detail.b.mul(7.4)).add(sweep.b.mul(3.23))
  const lip = wind.x
    .fwidth()
    .mul(13.5)
    .smoothstep(0.46, 1.55)
    .oneMinus()
    .mul(sweep.b.smoothstep(0.17, 0.68))
    .mul(near)
    .mul(trace.untouched)
  const driftLight = ripple
    .sin()
    .mul(0.106)
    .sub(ripple.mul(2).cos().mul(0.024))
    .add(sweep.r.sub(0.5).mul(0.16))
    .mul(lip)
  const driftSlope = ripple.cos().mul(0.159).mul(lip)
  // Physical facets fixed in world space, using the existing fine noise.
  // Glints pick up the sun only at matching view angles, then filter out
  // in the texture mip chain. They share the snow's actual shadow term.
  const halfVector = direction.add(cameraPosition.sub(w).normalize()).normalize()
  const facet = halfVector.xz.dot(powder.rb.sub(0.5)).mul(0.23).add(sweep.g)
  const sparkle = facet
    .smoothstep(0.719, 0.863)
    .mul(range.smoothstep(2.4, 9.3).oneMinus())
    .mul(trace.untouched)
    .mul(normalWorldGeometry.dot(direction).smoothstep(0.025, 0.59))
    .mul(frost.mul(0.56).add(0.57))
  const base = snow.mul(trace.tone)
  const scoured = basin.sub(0.54).mul(0.16).add(blown.mul(0.69)).add(driftLight)
  const loose = base.mul(
    scoured
      .mul(vec3(0.91, 0.74, 0.57))
      .add(0.987)
      .add(sparkle),
  )
  const softBump = drift
    .add(vec2(blown, blown.mul(-0.68)))
    .add(vec2(-0.79, 0.61).mul(driftSlope))
    .add(trace.tilt)

  const surface = new T.MeshLambertNodeMaterial({
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const stripe = attribute('stripe', 'float')
  const s = attribute('trailS', 'float')
  const verge = attribute('pisteEdge', 'float')
  const margin = verge.add(detail.b.sub(0.5).mul(0.76)).add(powder.b.sub(0.55).mul(0.27))
  const groomed = margin.smoothstep(0.6, 3.65)
  // The last pass deposits a low, broken snowbank along the piste edge.
  const roll = margin.smoothstep(0.34, 1.17).sub(margin.smoothstep(1.17, 2.22))
  const trough = margin.smoothstep(1.36, 2.22).sub(margin.smoothstep(2.22, 3.71))
  const bank = roll
    .mul(0.148)
    .sub(trough.mul(0.117))
    .mul(shelter)
    .mul(trace.untouched)
    .mul(range.smoothstep(94, 213).oneMinus())
  // Keep the raised groomer bed below the clearance of a walking boot.
  const crown = s.mul(0.145).sin().mul(0.003).sub(verge.smoothstep(0, 5).oneMinus().mul(0.009))
  surface.positionNode = positionLocal.add(vec3(0, crown, 0))
  const roughness = wear.mul(dunes.mul(0.72).add(0.21)).add(0.035)
  const access = near.mul(groomed).mul(trace.untouched)
  // Vary the arc length and transverse offset of recurring ski runs.
  const trail = s.add(s.mul(0.041).sin().mul(4.1)).add(stripe.mul(0.36))
  const uv = vec2(stripe.add(s.mul(0.027).sin().mul(2.1)).div(48), trail.div(83))
  const grooves = texture(trafficMap(), uv.add(detail.br.sub(0.5).mul(0.00079)))
  const volume = vec3(wear.smoothstep(0, 0.19), wear.smoothstep(0.13, 0.62), wear.smoothstep(0.39, 0.96))
  const tracksToday = grooves.rgb
    .sub(128 / 255)
    .dot(volume)
    .mul(0.755)
  const chips = grooves.a.sub(0.5).mul(wear).mul(0.74)
  const worn = tracksToday.add(chips).mul(access)
  // The teeth of the tiller leave a roughly seven-centimetre pitch.
  // Attenuate before they fall below a pixel to avoid shimmer at speed.
  const lane = stripe.mul(1.51).add(s.mul(0.14).sin().mul(0.072))
  const phase = stripe.mul(88).add(detail.b.mul(1.32)).add(powder.g.mul(0.38)).add(lane.sin().mul(0.82))
  const ridges = phase.sin().mul(0.107).sub(phase.mul(2).cos().mul(0.025))
  const pressure = sweep.b.mul(0.34).add(detail.b.mul(0.54)).add(lane.cos().mul(0.147)).add(0.456)
  const intact = phase
    .fwidth()
    .smoothstep(1.17, 3.38)
    .oneMinus()
    .mul(roughness.smoothstep(0.097, 0.67).oneMinus())
    .mul(worn.abs().smoothstep(0.012, 0.12).oneMinus())
    .mul(pressure)
    .mul(access)
  const comb = ridges.mul(intact)
  // The overlap of two tiller blades survives after their fine teeth fade.
  const pass = lane.cos()
  const seam = pass
    .smoothstep(0.978, 0.999)
    .mul(0.142)
    .sub(pass.smoothstep(0.913, 0.977).mul(0.056))
    .add(pass.mul(0.019))
    .mul(lane.fwidth().smoothstep(0.09, 0.36).oneMinus())
    .mul(wear.mul(0.81).oneMinus())
    .mul(access)
  const churn = crust.mul(roughness).mul(access)
  const slush = roughness.mul(wetness).mul(sweep.r).mul(access)
  const packed = base
    .mul(comb.sub(seam).add(churn.mul(0.56)).add(sparkle.mul(0.54)).add(1))
    .mul(blend(vec3(0.956, 0.978, 1.004), vec3(1.032, 1.037, 1.046), range.smoothstep(9, 83)))
    .mul(worn.mul(vec3(1.17, 1.03, 0.83)).add(1))
    .mul(slush.mul(vec3(-0.21, -0.16, -0.093)).add(1))
  // The derivative of lateral distance tracks the groomer's direction
  // through curves without an extra orientation attribute on every vertex.
  // Invert the local screen-to-ground transform. Projecting straight
  // onto screen axes would rotate the ridges as the camera orbited.
  const dx = w.xz.dFdx(),
    dy = w.xz.dFdy()
  const side = vec2(
    dy.y.mul(stripe.dFdx()).sub(dx.y.mul(stripe.dFdy())),
    dx.x.mul(stripe.dFdy()).sub(dy.x.mul(stripe.dFdx())),
  )
    .add(0.00000004)
    .normalize()
    .mul(dx.x.mul(dy.y).sub(dx.y.mul(dy.x)).sign())
  const groove = phase.cos().mul(0.116).mul(intact).mul(frost.mul(0.25).add(0.75))
  const tumble = worn.mul(0.53).add(churn.mul(0.53))
  const hardBump = drift
    .mul(roughness.add(0.48))
    .add(side.mul(groove.add(tumble)))
    .add(trace.tilt)
  const normal = blend(softBump, hardBump, groomed)
  const terrainNormal = normalWorldGeometry.add(vec3(normal.x, 0, normal.y)).normalize()
  // Meltwater gives the packed lanes a narrower reflection in the
  // afternoon light. Freshly churned ridges interrupt the sheen.
  const sheen = terrainNormal
    .dot(halfVector)
    .clamp()
    .pow(49)
    .mul(slush)
    .mul(worn.abs().smoothstep(0.022, 0.19).oneMinus())
    .mul(0.76)
  surface.colorNode = blend(loose, packed.mul(sheen.add(1)), groomed)
    .mul(bank.add(1))
    .mul(ambient)
  surface.normalNode = transformNormalToView(terrainNormal)
  return { surface, loose, softBump, setHour }
}
