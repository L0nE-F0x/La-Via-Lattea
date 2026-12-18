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
  Fn,
  If,
} from 'three/tsl'
import { clamp, random } from './geometry.js'
import { windCrust } from './wind-crust.js'
import { snowConditions } from './snow-surface.js'
import { grainTile, scan } from './surface-detail.js'
import { releaseAfterUpload } from './texture-memory.js'

// Seed three successive waves of traffic in the RGB channels. Each turn
// has a negative trough and positive displaced rim. The alpha channel
// records wider patches of loose, skidded snow. Tiling happens in piste
// metres rather than screen space, so the marks follow turns in the run.
function buildTrafficPixels(n) {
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
  return data
}
function trafficMap() {
  const n = 1024
  const map = new T.DataTexture(buildTrafficPixels(n), n, n, T.RGBAFormat)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  releaseAfterUpload(map, (tex) => {
    tex.image.data = buildTrafficPixels(n)
    tex.needsUpdate = true
  })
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
    return texture(tracks.texture, textureUV.add(vec2(x * step, z * step))).level(0).r
  }
  const packed = Fn(() => {
    const out = vec3(0, 0, 0).toVar()
    If(mask.greaterThan(0), () => {
      const center = depth(0, 0)
      const relief = center.sub(128 / 255).mul(mask)
      const tilt = vec2(depth(-1, 0).sub(depth(1, 0)), depth(0, -1).sub(depth(0, 1)))
        .mul(mask)
        .mul(0.83)
      out.assign(vec3(relief, tilt.x, tilt.y))
    })
    return out
  })()
  const relief = packed.x
  const tilt = packed.yz
  // Compressed snow takes on the colour of skylight. Keep raised lips
  // diffuse so they stay legible in both low sun and full mountain shade.
  const walls = tilt.dot(vec2(0.52, -0.32))
  const tone = relief
    .min(0)
    .mul(vec3(1.51, 1.27, 0.81))
    .add(relief.max(0).mul(0.76))
    .add(walls.mul(0.42))
    .add(1)
  return { tone, tilt, untouched: relief.abs().smoothstep(0.013, 0.17).oneMinus() }
}

export function snowShader({
  snow,
  ambient,
  detail,
  powder,
  drift,
  range,
  tracks,
  grain,
  direction,
  sunlit,
}) {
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
  // Two physical scales of the powder scan. Rotate the finer layer so
  // its crystals never repeat on the same grid as the wind crust. Keep
  // both in mountain coordinates as the terrain rings move past the rider.
  const frostUV = w.xz.div(1.37).add(detail.rg.mul(0.14))
  const crustScan = scan(frostUV, grainTile.snow)
  const crystals = scan(vec2(w.z, w.x.negate()).div(0.47), grainTile.snow)
  const granular = crustScan.xy.mul(0.52).add(vec2(crystals.y.negate(), crystals.x).mul(0.31))
  const facets = crustScan.z.mul(0.57).add(crystals.z.mul(0.45))
  const near = range.smoothstep(39, 153).oneMinus()
  // Invert the screen-to-ground transform for wind drifts, the piste
  // direction and intersecting tracks. This keeps lighting fixed to the
  // terrain as the camera orbits, including on banked turns.
  const dx = w.xz.dFdx(),
    dy = w.xz.dFdy()
  const area = dx.x.mul(dy.y).sub(dx.y.mul(dy.x))
  function gradient(value) {
    return vec2(
      dy.y.mul(value.dFdx()).sub(dx.y.mul(value.dFdy())),
      dx.x.mul(value.dFdy()).sub(dy.x.mul(value.dFdx())),
    ).mul(area.sign())
  }
  function slope(value) {
    return gradient(value).div(area.abs().max(0.0000001))
  }
  const dunes = rolls()
  // Wind scours the exposed faces, depositing loose snow in the lee.
  // Rotate the long bands relative to the existing metre-scale grain.
  // The two scales drift out of phase across the entire mountainside.
  const wind = vec2(w.xz.dot(vec2(0.79, -0.61)), w.xz.dot(vec2(0.61, 0.79)))
  const basin = texture(grain, wind.div(vec2(147, 258))).b
  const rippleUV = wind.yx.div(vec2(28, 9.8)).add(detail.bb.mul(0.092)).add(basin.mul(0.21))
  const sweep = texture(grain, rippleUV)
  const crust = sweep.b.sub(0.55).mul(0.52).add(dunes.sub(0.5).mul(0.42))
  const shelter = basin.smoothstep(0.19, 0.93).mul(0.64).add(0.52)
  // Uneven drifts form where blowing snow catches on the wind crust.
  // Broad, soft banks give way to a thinner lip and a scoured hollow.
  const hollow = sweep.b.smoothstep(0.28, 0.47).sub(sweep.b.smoothstep(0.47, 0.56))
  const lip = sweep.b.smoothstep(0.46, 0.56).sub(sweep.b.smoothstep(0.56, 0.78))
  const bankHeight = lip.sub(hollow).mul(detail.b).add(sweep.r.sub(0.5).mul(0.32))
  const coverage = near.mul(shelter).mul(trace.untouched)
  const blown = crust.mul(coverage)
  const relief = crust.mul(0.122).add(bankHeight.mul(0.011))
  const driftSlope = slope(relief).clamp(-0.32, 0.32).mul(coverage)
  // Wind-packed crescents sit above the much finer scanned crystals.
  // Turn their slopes back into the frame of the terrain before lighting.
  const patch = texture(windCrust(), wind.div(5.21).add(detail.rb.mul(0.17)))
  const form = patch.rgb.sub(128 / 255).mul(2)
  const crosswind = vec2(form.x.mul(0.79).add(form.y.mul(0.61)), form.y.mul(0.79).sub(form.x.mul(0.61)))
  const crustBump = crosswind.mul(coverage)
  const windShade = form.z.sub(0.2).mul(coverage)
  const clumps = windShade.mul(0.129).add(crustBump.dot(direction.xz).mul(0.147))
  const view = cameraPosition.sub(w).normalize()
  const halfVector = direction.add(view).normalize()
  const grazing = normalWorldGeometry.dot(view).clamp().oneMinus().pow(3).mul(near)
  // Broken facets catch both the sun and a wider area of bright sky.
  // Filter the subpixel glints with the same footprint as the snow.
  const facet = normalWorldGeometry.add(vec3(crosswind.x, 0, crosswind.y).mul(1.8)).normalize()
  const sunFlash = facet.dot(halfVector).smoothstep(0.928, 0.997).mul(sunlit.mul(6.3).add(1.08))
  const skyFlash = facet.dot(view).smoothstep(0.51, 0.96).mul(1.36)
  const sparkle = patch.a
    .mul(sunFlash.add(skyFlash))
    .mul(range.smoothstep(6, 21).oneMinus())
    .mul(trace.untouched)
    .mul(frost.mul(1.43).add(1.28))
  // Soft skylight reflected off the snow at a low angle. A low sun
  // sends a warm lobe across the surface towards the camera.
  const scatter = grazing.mul(vec3(0.28, 0.35, 0.46)).add(
    view
      .dot(direction)
      .negate()
      .clamp()
      .pow(4)
      .mul(sunlit)
      .mul(near)
      .mul(vec3(0.78, 0.48, 0.28)),
  )
  const base = snow.mul(trace.tone).mul(facets.mul(0.47).add(1)).mul(scatter.add(1))
  const scoured = basin.sub(0.54).mul(0.21).add(blown.mul(0.81)).add(bankHeight.mul(0.184).mul(coverage))
  const loose = base.mul(
    scoured
      .mul(vec3(0.91, 0.74, 0.57))
      .add(0.987)
      .add(near.mul(vec3(0.081, 0.086, 0.099)))
      .add(clumps)
      .add(facets.mul(0.43))
      .add(sparkle),
  )
  const softBump = drift.sub(driftSlope).add(trace.tilt).add(granular).add(crustBump.mul(0.29))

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
  const worn = tracksToday.add(chips).clamp(-0.53, 0.43).mul(access)
  // The teeth of the tiller leave a roughly seven-centimetre pitch.
  // Attenuate before they fall below a pixel to avoid shimmer at speed.
  const lane = stripe.mul(1.51).add(s.mul(0.14).sin().mul(0.072))
  const phase = stripe.mul(88).add(detail.b.mul(1.32)).add(powder.g.mul(0.38)).add(lane.sin().mul(0.82))
  // A rounded crown above a narrow compacted cut. Fade the second
  // harmonic first so both the shape and its normal stay band-limited.
  const pitch = stripe.fwidth().mul(88)
  const shoulder = pitch.smoothstep(0.59, 1.67).oneMinus()
  const ridges = phase.sin().mul(0.154).add(phase.mul(2).cos().mul(0.034).mul(shoulder))
  // Wind fills the shallowest grooves first. Preserve a few continuous
  // passes alongside those broken up by loose clusters and traffic.
  const infill = sweep.b.mul(0.57).add(detail.b.mul(0.43)).add(windShade.mul(0.11))
  const pressure = infill.smoothstep(0.38, 0.77).mul(-0.61).add(lane.cos().mul(0.123)).add(0.92)
  const intact = pitch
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
    .mul(0.193)
    .sub(pass.smoothstep(0.913, 0.977).mul(0.087))
    .add(pass.mul(0.019))
    .mul(lane.fwidth().smoothstep(0.09, 0.36).oneMinus())
    .mul(wear.mul(0.81).oneMinus())
    .mul(access)
  const churn = crust.mul(roughness).mul(access)
  const slush = roughness.mul(wetness).mul(sweep.r).mul(access)
  const compression = comb.mul(0.76).sub(seam).add(worn.min(0).mul(1.24))
  const debris = pressure.mul(-0.45).add(0.89).add(roughness.mul(0.55))
  const deposits = worn.max(0).mul(0.57).add(churn.mul(0.59)).add(clumps.mul(debris))
  const packed = base
    .mul(
      compression
        .mul(vec3(1.13, 0.963, 0.7))
        .add(1)
        .max(0.18),
    )
    .mul(deposits.add(sparkle.mul(0.83)).add(1))
    .mul(blend(vec3(1.036, 1.049, 1.061), vec3(1.018, 1.027, 1.04), range.smoothstep(9, 83)))
    .mul(slush.mul(vec3(-0.24, -0.17, -0.084)).add(1))
  const side = gradient(stripe).add(0.00000004).normalize()
  const cut = slope(tracksToday).mul(0.024).clamp(-0.32, 0.32).mul(access)
  const groove = phase
    .cos()
    .mul(0.224)
    .sub(phase.mul(2).sin().mul(0.099).mul(shoulder))
    .mul(intact)
    .mul(frost.mul(0.25).add(0.75))
  const hardBump = drift
    .mul(roughness.add(0.48))
    .add(granular.mul(0.71))
    .add(crustBump.mul(debris).mul(0.22))
    .sub(side.mul(groove))
    .sub(cut)
    .add(vec2(churn, chips.mul(access)).mul(0.5))
    .add(trace.tilt)
  const normal = blend(softBump, hardBump, groomed)
  const terrainNormal = normalWorldGeometry.add(vec3(normal.x, 0, normal.y)).normalize()
  // Meltwater gives the packed lanes a narrower reflection in the
  // afternoon light. Freshly churned ridges interrupt the sheen.
  const sheen = terrainNormal
    .dot(halfVector)
    .clamp()
    .pow(37)
    .mul(sunlit)
    .mul(slush)
    .mul(worn.abs().smoothstep(0.022, 0.19).oneMinus())
    .mul(0.89)
  surface.colorNode = blend(loose, packed.mul(sheen.add(1)), groomed)
    .mul(bank.add(1))
    .mul(ambient)
  surface.normalNode = transformNormalToView(terrainNormal)
  const farScale = basin.sub(0.54).mul(0.21).mul(vec3(0.91, 0.74, 0.57)).add(0.987)
  return { surface, loose, softBump, farScale, setHour }
}
