import { createElevation, detailBytes } from './elevation.js'
import * as T from 'three/webgpu'
import { daylight } from './daylight.js'
import { cloudProjection } from './sky.js'
import { snowShader } from './snow-shader.js'
import { terrainShade } from './terrainShade.js'
import {
  positionWorld,
  normalWorldGeometry,
  transformNormalToView,
  varying,
  texture,
  vec3,
  vec2,
  float,
  mix as blend,
  uniform,
  attribute,
  normalize,
  cameraPosition,
} from 'three/tsl'
import { clamp, mix, random } from './geometry.js'

async function gridFile(name, length) {
  const response = await fetch('./' + name + '.vl')
  if (!response.ok) throw Error('Could not load ' + name)
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const bytes = await new Response(stream).arrayBuffer()
  if (bytes.byteLength !== length) throw Error('Incomplete ' + name + ' grid')
  return bytes
}

// Periodic ridged noise at the spacing of the DEM. A small lookup table
// avoids evaluating noise again on every rebuild of the distant rings.
function crags() {
  const rng = random(38019)
  const field = new Float32Array(512 * 512)
  for (const [cells, gain] of [
    [16, 100],
    [32, 61],
    [64, 35],
    [128, 18],
    [256, 8],
  ]) {
    const seeds = Float32Array.from({ length: cells ** 2 }, () => rng() * 2 - 1)
    for (let i = 0; i < 512; i++) {
      const y = (i * cells) / 512,
        row = Math.floor(y),
        next = (row + 1) % cells
      for (let j = 0; j < 512; j++) {
        const x = (j * cells) / 512,
          l = Math.floor(x),
          r = (l + 1) % cells
        const a = mix(seeds[row * cells + l], seeds[row * cells + r], x - l)
        const b = mix(seeds[next * cells + l], seeds[next * cells + r], x - l)
        field[i * 512 + j] += gain * (0.36 - Math.abs(mix(a, b, y - row)))
      }
    }
  }
  return field
}

export async function mountains(scene) {
  const [raw, grain, cover, fine] = await Promise.all([
    gridFile('height', 2048 * 2048 * 2),
    new T.TextureLoader().loadAsync('./grain.png'),
    gridFile('cover', (5600 * 4000) / 4),
    gridFile('detail', detailBytes),
  ])
  const grid = new Uint16Array(raw),
    mask = new Uint8Array(cover)
  const height = createElevation(grid, new Uint16Array(fine))
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.anisotropy = 4
  function land(x, z) {
    const i = Math.floor((x + 20000) / 5),
      j = Math.floor((z + 9000) / 5)
    return i < 0 || i >= 5600 || j < 0 || j >= 4000 ? 0 : (mask[(i + j * 5600) >>> 2] >>> ((i & 3) * 2)) & 3
  }
  // Layer rock strata, wind-packed snow and fine loose powder in world metres.
  const w = positionWorld,
    range = w.distance(cameraPosition)
  const uv = w.xz
  const small = matchMedia('(pointer:coarse)').matches
  const nearStep = small ? 2 : 1.5
  const atlas = terrainShade(small)
  const { origin, direction } = atlas
  const shadow = texture(atlas.texture, uv.sub(origin).div(atlas.width).add(0.5)).r
  const dynamic = uniform(1),
    shadowStrength = uniform(1),
    wind = uniform(new T.Vector2())
  const lighting = daylight(scene, grain, direction, dynamic, shadowStrength, wind)
  const falloff = range
    .smoothstep(1010, 1215)
    .oneMinus()
    .mul(blend(1, range.smoothstep(14, 40).mul(0.81).add(0.19), dynamic))
  const shade = blend(vec3(1), vec3(0.21, 0.31, 0.63), shadow.mul(falloff).mul(shadowStrength))
  // Grounded contact follows the avatar even with shadow maps disabled.
  // Distances in the contact footprint are relative to the body width.
  const body = uniform(new T.Vector2()),
    edgeCenter = uniform(new T.Vector2()),
    edgeVector = uniform(new T.Vector2()),
    edgePressure = uniform(0),
    footprint = uniform(1),
    opacity = uniform(0)
  const local = uv.sub(body).mul(footprint)
  const along = local.dot(direction.xz).negate()
  const projected = local.add(direction.xz.mul(along.clamp(0, 1.85)))
  const contact = float(1).sub(local.length().smoothstep(0.04, 0.86))
  const penumbra = float(1).sub(projected.length().smoothstep(0.08, 0.67))
  const cast = contact
    .mul(0.66)
    .add(penumbra.mul(blend(0.68, 0.25, dynamic)))
    .clamp()
    .mul(opacity)
  const fromCenter = uv.sub(edgeCenter)
  const axis = edgeVector.mul(fromCenter.dot(edgeVector).clamp(-0.59, 0.59))
  const distanceToBoard = fromCenter.sub(axis).length()
  const core = float(1).sub(distanceToBoard.smoothstep(0.044, 0.261)).mul(edgePressure)
  const localShade = blend(vec3(1), vec3(0.154, 0.244, 0.412), cast.add(core).clamp())
  // Sample the same terrain material on bare ground and the groomed ribbons
  // so contact shadows, mountain shade and the grain of the snow line up.
  const outcrop = texture(grain, uv.add(w.y.mul(vec2(0.25, -0.17))).div(194))
  const detail = texture(grain, uv.div(19))
  const powder = texture(grain, uv.div(4.1))
  const granite = texture(grain, uv.add(w.y.mul(vec2(0.66, 0.14))).div(1060))
  const cloudShadow = texture(grain, cloudProjection(w, direction, wind)).b
  const distant = range.smoothstep(290, 1080)
  const talus = distant.mul(w.y.smoothstep(1950, 2480))
  // Trace the moving mountain shadow in the vertex stage. The original
  // height field fits in RG8, where hardware interpolation across the two
  // bytes reconstructs the far-field heights on both backends.
  const elevation = new T.DataTexture(new Uint8Array(grid.buffer), 2048, 2048, T.RGFormat)
  elevation.minFilter = elevation.magFilter = T.LinearFilter
  elevation.needsUpdate = true
  const base = uv.add(vec2(32780, 24588))
  function riseAt(offset) {
    const texel = texture(elevation, base.add(offset).div(49152)).level(0)
    return texel.rg.dot(vec2(31.875, 8160)).sub(w.y)
  }
  let slope = float(-1)
  for (const span of [96, 192, 357, 621, 1034, 1678, 2632, 4185])
    slope = slope.max(riseAt(direction.xz.mul(span)).div(span))
  // A basin sees less skylight than a spur. Measure the broad relief from
  // the same elevation grid without changing a single playable height.
  const concavity = varying(
    riseAt(vec2(192, 0))
      .add(riseAt(vec2(-192, 0)))
      .add(riseAt(vec2(0, 192)))
      .add(riseAt(vec2(0, -192)))
      .mul(0.25),
  )
  const exposed = concavity.smoothstep(-44, 38).oneMinus()
  const ridge = varying(slope)
  const shadowEdge = ridge.add(granite.b.sub(0.5).mul(0.072)).add(outcrop.r.sub(0.5).mul(0.053))
  const nightSide = shadowEdge.sub(direction.y).smoothstep(-0.08, 0.039).mul(shadowStrength)
  const softLight = blend(vec3(0.66, 0.74, 0.84), vec3(1.21, 1.15, 1.09), exposed)
  const ambient = blend(vec3(1), vec3(0.36, 0.51, 0.79), nightSide.mul(range.smoothstep(52, 442))).mul(
    blend(vec3(1), softLight, distant),
  )
  // Inclined strata and near-vertical fractures cut through the same outcrop.
  // Steep faces collect stone, while ledges hold small broken snow fields.
  const seams = vec2(
    uv.x.sub(uv.y.mul(0.43)).mul(0.0034),
    w.y.add(uv.x.mul(0.17)).sub(uv.y.mul(0.084)).add(granite.b.mul(24)).mul(0.0028),
  )
  const strata = texture(grain, seams).r
  const folds = texture(grain, uv.yx.sub(w.y.mul(vec2(0.84, 0.54))).div(vec2(310, 525))).r
  const fault = strata
    .sub(0.51)
    .mul(0.32)
    .add(granite.r.sub(0.53).mul(0.16))
    .add(outcrop.r.sub(0.48).mul(0.24))
    .add(folds.sub(0.46).mul(0.19))
  const cliff = normalWorldGeometry.y
    .add(fault.mul(talus.mul(0.54).add(0.64)))
    .add(granite.b.sub(0.5).mul(0.12))
    .sub(talus.mul(0.112))
    .smoothstep(0.704, 0.808)
  const forest = attribute('forest', 'float')
  // Fade out projected shade as the light changes from sun to moon.
  const sunBreak = blend(1, cloudShadow.smoothstep(0.55, 0.82).mul(-0.39).add(1.016), shadowStrength)
  const distantShade = blend(
    vec3(1),
    blend(vec3(0.56, 0.64, 0.81), vec3(1.08, 1.08, 1.11), fault.smoothstep(-0.17, 0.22)).mul(sunBreak),
    distant,
  )
  // At grazing angles small patches of crystal facets briefly line up with
  // the eye. The highlight moves across the piste when the camera moves.
  const eyeVector = normalize(cameraPosition.sub(w))
  const glint = eyeVector.xz.dot(powder.rb.sub(0.5)).mul(0.22).add(powder.g)
  const ice = glint.smoothstep(0.75, 0.87).mul(range.smoothstep(2, 10).oneMinus())
  const grit = powder.g.sub(0.5).mul(0.46).add(detail.g.sub(0.5).mul(0.34)).add(outcrop.g.sub(0.5).mul(0.16))
  const snow = vec3(0.982, 0.992, 1)
    .mul(grit.add(0.843))
    .add(ice.mul(0.72))
    .mul(distantShade)
    .mul(shade)
    .mul(localShade)
  const rocks = blend(vec3(0.063, 0.093, 0.165), vec3(0.525, 0.403, 0.305), granite.r.smoothstep(0.22, 0.78))
    .mul(outcrop.r.mul(1.41).add(0.3))
    .mul(strata.mul(1.42).add(0.12))
  const mat = new T.MeshLambertNodeMaterial()
  const spruce = vec3(0.16, 0.22, 0.253).mul(outcrop.g.mul(1.89)).mul(granite.r.mul(1.52).add(0.14))
  const drift = powder.rb.add(detail.br.mul(1.7)).sub(1.35).mul(0.14)
  const snowpack = snowShader({
    snow,
    ambient,
    detail,
    powder,
    drift,
    range,
    tracks: atlas.tracks,
    grain,
    direction,
  })
  mat.colorNode = blend(rocks, snowpack.loose, cliff)
    .mul(blend(vec3(1), spruce, forest))
    .mul(ambient)
  // At dawn and dusk, low sun warms exposed faces above the shadow line
  // while bowls below turn blue.
  const glow = distant
    .mul(lighting.alpenglow)
    .mul(w.y.smoothstep(2140, 2780))
    .mul(shadowEdge.smoothstep(-0.055, 0.21).oneMinus())
    .mul(normalWorldGeometry.dot(direction).smoothstep(-0.065, 0.49))
    .mul(exposed.mul(0.92).add(0.43))
  mat.emissiveNode = vec3(0.416, 0.126, 0.043).mul(glow).mul(cliff.mul(0.72).add(0.28))
  // Dimples in the wind crust transition to sharp, broken crags in the
  // distance. Use world coordinates so detail stays fixed across mesh rings.
  const face = vec2(fault, folds.sub(0.48)).mul(cliff.oneMinus().mul(1.12).add(0.48))
  const bump = blend(snowpack.softBump, face, distant)
  mat.normalNode = transformNormalToView(normalWorldGeometry.add(vec3(bump.x, 0, bump.y)).normalize())

  // Ring boundaries share their coarse neighbours' interpolated edge heights.
  const ground = new T.Group()
  scene.add(ground)
  let ox = Infinity,
    oz = Infinity
  const relief = crags()
  // Leave measured ridges and the surrounding ski area intact.
  function skylineHeight(x, z) {
    const h = height(x, z)
    const distant = clamp(Math.max(-14720 - x, x - 4475, -8640 - z, z - 8635) / 1250)
    const rock =
      distant * clamp((h - 2210) / 510) * clamp((Math.max(Math.abs(x - ox), Math.abs(z - oz)) - 864) / 1750)
    if (!rock) return h
    return h + rock * relief[((z / 24) & 511) * 512 + ((x / 24) & 511)]
  }
  function patch(step, r, hole, border) {
    const n = (2 * r) / step + 1
    let m = ground.children.find((m) => m.userData.step === step)
    if (!m) {
      const geom = new T.BufferGeometry()
      for (const [name, size] of [
        ['position', 3],
        ['forest', 1],
        ['normal', 3],
      ]) {
        const array = new Float32Array(n * n * size)
        geom.setAttribute(name, new T.BufferAttribute(array, size))
      }
      const indices = []
      for (let i = 0; i < n - 1; i++)
        for (let j = 0; j < n - 1; j++) {
          const k = i * n + j
          if (Math.max(Math.abs((j + 0.5) * step - r), Math.abs((i + 0.5) * step - r)) >= hole)
            indices.push(k, k + n, k + 1, k + 1, k + n, k + n + 1)
        }
      geom.setIndex(indices)
      m = new T.Mesh(geom, mat)
      m.userData.step = step
      m.receiveShadow = true
      m.frustumCulled = false
      ground.add(m)
    }
    const { position, forest, normal } = m.geometry.attributes
    const p = position.array,
      f = forest.array,
      norm = normal.array
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x = ox + j * step - r,
          z = oz + i * step - r,
          k = i * n + j
        const dx = Math.abs(x - ox),
          dz = Math.abs(z - oz)
        if (dx < hole && dz < hole) continue
        let h = skylineHeight(x, z)
        if (border && (dx === r || dz === r)) {
          const X = Math.floor(x / border) * border,
            Z = Math.floor(z / border) * border
          h =
            dx === r
              ? mix(skylineHeight(x, Z), skylineHeight(x, Z + border), (z - Z) / border)
              : mix(skylineHeight(X, z), skylineHeight(X + border, z), (x - X) / border)
        }
        p[3 * k] = x
        p[3 * k + 1] = h
        p[3 * k + 2] = z
        const vegetation = land(x, z)
        f[k] = vegetation === 1 ? clamp((Math.max(dx, dz) - 300) / 480) * clamp((2310 - h) / 150) : 0
      }
    // Reuse heights for neighbouring normals except at ring boundaries.
    const stride = Math.max(1, Math.round(6 / step))
    const span = stride * step
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const radius = Math.max(Math.abs(j * step - r), Math.abs(i * step - r))
        if (radius < hole) continue
        const k = i * n + j,
          c = k * 3 + 1
        let a, b
        if (radius < hole + span || radius > r - span) {
          const x = p[c - 1],
            z = p[c + 1]
          a = skylineHeight(x - span, z) - skylineHeight(x + span, z)
          b = skylineHeight(x, z - span) - skylineHeight(x, z + span)
        } else {
          a = p[c - 3 * stride] - p[c + 3 * stride]
          b = p[c - 3 * stride * n] - p[c + 3 * stride * n]
        }
        const l = 1 / Math.sqrt(a * a + 4 * span * span + b * b)
        norm[k * 3] = a * l
        norm[k * 3 + 1] = span * 2 * l
        norm[k * 3 + 2] = b * l
      }
    position.needsUpdate = forest.needsUpdate = normal.needsUpdate = true
  }
  function move(x, z) {
    if (Math.max(Math.abs(ox - x), Math.abs(oz - z)) < 101) return
    ox = Math.round(x / 96) * 96
    oz = Math.round(z / 96) * 96
    patch(nearStep, 192, 0, small ? 8 : 6)
    patch(small ? 8 : 6, 864, 192, small ? 48 : 24)
    patch(small ? 48 : 24, 3648, 864, 96)
    patch(96, small ? 12576 : 17472, 3648)
  }
  function focus(p, kind, heading, cant = 0, support) {
    // The darkest part of the contact shadow sits under the engaged edge.
    const offset = 0.125 * clamp(cant * 3, -1, 1)
    body.value.set(p.x + Math.cos(heading) * offset, p.z - Math.sin(heading) * offset)
    edgeCenter.value.copy(body.value)
    const down = support?.tilt ?? 0
    if (support) {
      body.value.set(support.body.x, support.body.z)
      edgeCenter.value.x += (support.edge.x - edgeCenter.value.x) * down
      edgeCenter.value.y += (support.edge.z - edgeCenter.value.y) * down
    }
    const altitude = p.y - height(p.x, p.z)
    edgeVector.value.set(Math.sin(heading), Math.cos(heading))
    edgePressure.value = kind === 'board' ? clamp(1 - (altitude - 0.08 + (support?.gap ?? 0)) * 5) * 0.73 : 0
    footprint.value = kind === 'none' ? 0.51 : kind === 'board' ? 1.33 - 0.36 * down : 1.76
    opacity.value = kind === 'seat' ? 0 : clamp(1.08 - altitude * 0.49)
    lighting.focus(p)
  }
  return {
    height,
    nearStep,
    land,
    move,
    ...lighting,
    focus,
    surface: snowpack.surface,
    setHour(hour) {
      lighting.setHour(hour)
      snowpack.setHour(hour)
    },
    grain,
    shade: atlas,
  }
}
