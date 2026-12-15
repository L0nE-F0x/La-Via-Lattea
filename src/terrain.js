import * as T from 'three/webgpu'
import {
  positionWorld,
  positionLocal,
  normalWorldGeometry,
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
import { V, clamp, mix } from './geometry.js'

async function gridFile(name, length) {
  const response = await fetch('./' + name + '.vl')
  if (!response.ok) throw Error('Could not load ' + name)
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  const bytes = await new Response(stream).arrayBuffer()
  if (bytes.byteLength !== length) throw Error('Incomplete ' + name + ' grid')
  return bytes
}

export async function mountains(scene) {
  const [raw, grain, cover, skyline] = await Promise.all([
    gridFile('height', 2048 * 2048 * 2),
    new T.TextureLoader().loadAsync('./grain.png'),
    gridFile('cover', (5600 * 4000) / 4),
    gridFile('horizon', 1024 * 1024),
  ])
  const horizon = new T.DataTexture(new Uint8Array(skyline), 1024, 1024, T.RedFormat)
  horizon.magFilter = horizon.minFilter = T.LinearFilter
  horizon.needsUpdate = true
  const grid = new Uint16Array(raw),
    mask = new Uint8Array(cover)
  for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
  grain.wrapS = grain.wrapT = T.RepeatWrapping
  grain.anisotropy = 4
  function land(x, z) {
    const i = Math.floor((x + 20000) / 5),
      j = Math.floor((z + 9000) / 5)
    return i < 0 || i >= 5600 || j < 0 || j >= 4000 ? 0 : (mask[(i + j * 5600) >>> 2] >>> ((i & 3) * 2)) & 3
  }
  function height(x, z) {
    const a = clamp((x + 32768) / 24, 0, 2046.999),
      b = clamp((z + 24576) / 24, 0, 2046.999)
    const i = Math.floor(a),
      j = Math.floor(b),
      k = i + j * 2048
    return mix(mix(grid[k], grid[k + 1], a - i), mix(grid[k + 2048], grid[k + 2049], a - i), b - j) / 8
  }
  // Layer rock strata, wind-packed snow and fine loose powder in world metres.
  const w = positionWorld,
    range = w.distance(cameraPosition)
  const uv = w.xz
  // Orthographic canopy and building shadow atlas outside the dynamic shadow map.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const origin = uniform(new T.Vector2()),
    direction = uniform(V())
  const stamp = new T.CanvasTexture(canvas)
  stamp.flipY = false
  const shadow = texture(
    stamp,
    uv
      .sub(origin)
      .div(canvas.width * 2.5)
      .add(0.5),
  ).a
  const falloff = float(1).sub(range.smoothstep(1010, 1240))
  const shade = blend(vec3(1), vec3(0.21, 0.31, 0.63), shadow.mul(falloff))
  // Grounded contact follows the avatar even with shadow maps disabled.
  // Distances in the contact footprint are relative to the body width.
  const small = matchMedia('(pointer:coarse)').matches
  const body = uniform(new T.Vector2()),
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
    .add(penumbra.mul(small ? 0.68 : 0.25))
    .clamp()
    .mul(opacity)
  const fromCenter = uv.sub(body)
  const axis = edgeVector.mul(fromCenter.dot(edgeVector).clamp(-0.59, 0.59))
  const distanceToBoard = fromCenter.sub(axis).length()
  const core = float(1).sub(distanceToBoard.smoothstep(0.044, 0.261)).mul(edgePressure)
  const localShade = blend(vec3(1), vec3(0.154, 0.244, 0.412), cast.add(core).clamp())
  const slope = normalWorldGeometry.y
  const outcrop = texture(grain, uv.add(w.y.mul(vec2(0.25, -0.17))).div(194))
  const detail = texture(grain, uv.div(19))
  const powder = texture(grain, uv.div(4.1))
  const granite = texture(grain, uv.add(w.y.mul(vec2(0.66, 0.14))).div(1060))
  const cloudShadow = texture(grain, uv.div(2450)).b
  const distant = range.smoothstep(310, 1270)
  const talus = distant.mul(w.y.smoothstep(1910, 2490))
  const ridge = texture(horizon, uv.add(vec2(32768, 24576)).div(49152)).r
  const sunAngle = uniform(0.6)
  const shadowEdge = ridge.add(granite.b.sub(0.5).mul(0.072)).add(outcrop.r.sub(0.5).mul(0.053))
  const nightSide = shadowEdge.sub(sunAngle).smoothstep(-0.165, 0.065)
  const ambient = blend(vec3(1), vec3(0.34, 0.455, 0.753), nightSide.mul(range.smoothstep(52, 442)))
  const cliff = slope
    .add(outcrop.r.sub(0.5).mul(0.21))
    .add(granite.r.sub(0.5).mul(0.14))
    .add(granite.b.sub(0.5).mul(0.105))
    .sub(talus.mul(0.145))
    .smoothstep(0.75, 0.816)
  const forest = attribute('forest', 'float')
  const sunBreak = cloudShadow.smoothstep(0.29, 0.61).mul(0.34).add(0.733)
  // Secondary grit at a different angle breaks up fall-line streaks on rock.
  const fold = texture(grain, uv.yx.sub(w.y.mul(vec2(0.84, 0.54))).div(vec2(310, 525))).r
  const striation = granite.r
    .sub(0.45)
    .mul(0.29)
    .add(fold.sub(0.46).mul(0.41))
    .add(outcrop.r.sub(0.45).mul(0.28))
  const distantShade = blend(
    vec3(1),
    vec3(0.978, 0.963, 0.965).add(striation.mul(1.31)).mul(sunBreak),
    distant,
  )
  const grit = powder.g.sub(0.5).mul(0.37).add(detail.g.sub(0.5).mul(0.28)).add(outcrop.g.sub(0.5).mul(0.16))
  const ice = powder.g.smoothstep(0.765, 0.89).mul(float(1).sub(range.smoothstep(2, 11)))
  const snow = vec3(0.96, 0.975, 1)
    .mul(grit.add(0.927))
    .add(ice.mul(0.62))
    .mul(distantShade)
    .mul(shade)
    .mul(localShade)
  const rocks = blend(vec3(0.105, 0.135, 0.195), vec3(0.58, 0.465, 0.37), granite.r.smoothstep(0.34, 0.77))
    .mul(outcrop.r.mul(1.72).add(0.15))
    .mul(fold.mul(1.8).add(0.21))
  const mat = new T.MeshLambertNodeMaterial()
  const spruce = vec3(0.16, 0.206, 0.242).mul(outcrop.g.mul(1.89)).mul(granite.r.mul(1.52).add(0.14))
  mat.colorNode = blend(rocks, snow, cliff)
    .mul(blend(vec3(1), spruce, forest))
    .mul(ambient)
  const surface = new T.MeshLambertNodeMaterial({
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const stripe = attribute('stripe', 'float')
  const grooves = stripe.mul(109).add(detail.b.mul(0.22)).sin()
  const cord = grooves
    .mul(0.067)
    .add(grooves.mul(2.7).sin().mul(0.022))
    .mul(float(1).sub(range.smoothstep(4, 17)))
    .add(1)
  const tracks = stripe.mul(2.38).add(outcrop.b.mul(1.4)).sin().abs()
  const worn = tracks.smoothstep(0.025, 0.17).mul(0.036).add(0.981)
  surface.colorNode = snow.mul(cord).mul(worn).mul(ambient)
  // Ring boundaries share their coarse neighbours' interpolated edge heights.
  const ground = new T.Group()
  scene.add(ground)
  let ox = Infinity,
    oz = Infinity
  // A little rocky relief above the tree line, only on the distant mesh.
  // Both meshes at a ring boundary must interpolate the same samples.
  function skylineHeight(x, z) {
    const h = height(x, z)
    const rock = clamp((h - 2230) / 590) * clamp((Math.max(Math.abs(x - ox), Math.abs(z - oz)) - 864) / 2340)
    if (!rock) return h
    return h + rock * (Math.sin(x * 0.018 + z * 0.021) * 22 + Math.cos(z * 0.027 - x * 0.025) * 13)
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
        const span = Math.max(6, step * 0.6),
          a = skylineHeight(x - span, z) - skylineHeight(x + span, z),
          b = skylineHeight(x, z - span) - skylineHeight(x, z + span),
          l = 1 / Math.hypot(a, 2 * span, b)
        norm[k * 3] = a * l
        norm[k * 3 + 1] = span * 2 * l
        norm[k * 3 + 2] = b * l
        const vegetation = land(x, z)
        f[k] = vegetation === 1 ? clamp((Math.max(dx, dz) - 300) / 480) * clamp((2310 - h) / 150) : 0
      }
    position.needsUpdate = forest.needsUpdate = normal.needsUpdate = true
  }
  function move(x, z) {
    if (Math.max(Math.abs(ox - x), Math.abs(oz - z)) < 101) return
    ox = Math.round(x / 96) * 96
    oz = Math.round(z / 96) * 96
    patch(small ? 3 : 2, 180, 0, small ? 12 : 6)
    patch(small ? 12 : 6, 864, 180, small ? 48 : 24)
    patch(small ? 48 : 24, 3648, 864, 96)
    patch(96, small ? 12576 : 17472, 3648)
  }
  const rim = new T.DirectionalLight(0xffddaa, 0.52)
  rim.position.set(0.81, 0.24, -0.41)
  scene.add(rim)
  const sun = new T.DirectionalLight(0xffefd8, 2.3)
  const hemi = new T.HemisphereLight(0xaccdff, 0xabc6ff, 1.65)
  scene.add(sun, sun.target, hemi)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 2, far: 242 })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.042
  sun.shadow.bias = -0.00023
  sun.shadow.radius = 1.55
  const skyMat = new T.MeshBasicNodeMaterial({ side: T.BackSide, fog: false, depthWrite: false })
  const top = uniform(new T.Color()),
    low = uniform(new T.Color()),
    cloudiness = uniform(0)
  const eye = normalize(positionLocal)
  const grad = eye.y.max(0).pow(0.6).mul(1.83).clamp()
  const sunlight = eye.dot(direction).max(0)
  const skyColor = blend(low, top, grad)
  const cloudUV = eye.xz.div(eye.y.max(0.002).add(0.05))
  const clouds = texture(grain, cloudUV.mul(vec2(0.12, 0.24)))
    .b.mul(0.62)
    .add(texture(grain, cloudUV.mul(0.052)).b.mul(0.48))
  const cloudMask = clouds.smoothstep(0.62, 0.845).mul(eye.y.smoothstep(0.025, 0.16)).mul(0.86)
  skyMat.colorNode = blend(skyColor, vec3(1, 0.94, 0.9), cloudMask)
    .add(vec3(1, 0.82, 0.62).mul(sunlight.pow(20).mul(0.48).add(sunlight.pow(680).mul(4))))
    .add(cloudiness)
  const sky = new T.Mesh(new T.SphereGeometry(24300, 40, 24), skyMat)
  sky.renderOrder = -50
  scene.add(sky)
  function weather(type) {
    const gold = type === 'Golden hour',
      storm = type === 'Snowfall'
    direction.value.set(gold ? -0.83 : -0.77, gold ? 0.39 : 0.49, gold ? 0.34 : 0.38).normalize()
    sunAngle.value = storm ? 1.15 : gold ? 0.39 : 0.595
    top.value.setHex(storm ? 0x758daa : gold ? 0x476bac : 0x0e4094)
    low.value.setHex(storm ? 0xd7e2ee : gold ? 0xffc898 : 0x9ac4fe)
    scene.fog = new T.FogExp2(low.value, storm ? 0.002 : gold ? 0.000116 : 0.000084)
    rim.intensity = storm ? 0.12 : gold ? 0.36 : 0.94
    hemi.groundColor.setHex(storm ? 0xa3b6cd : gold ? 0xffb783 : 0xffe0c8)
    hemi.color.setHex(storm ? 0xdfebff : gold ? 0x949adc : 0x9abbff)
    hemi.intensity = storm ? 2.32 : 1.54
    sun.color.setHex(gold ? 0xffaf68 : 0xffe7cd)
    sun.intensity = storm ? 0.46 : gold ? 3.95 : 3.53
  }
  function focus(p, kind, yaw, edge) {
    body.value.set(p.x, p.z)
    const altitude = p.y - height(p.x, p.z)
    const heading = yaw - 0.855 - 0.124 * clamp(1.155 * edge, -1, 1)
    edgeVector.value.set(Math.sin(heading), Math.cos(heading))
    edgePressure.value = kind === 'board' ? clamp(1 - (altitude - 0.08) * 5) * 0.73 : 0
    footprint.value = kind === 'none' ? 0.51 : kind === 'board' ? 1.33 : 1.76
    opacity.value = kind === 'seat' ? 0 : clamp(1.08 - altitude * 0.49)
    sky.position.copy(p)
    sun.target.position.copy(p)
    sun.position.copy(p).addScaledVector(direction.value, 110)
  }
  return {
    height,
    land,
    move,
    weather,
    focus,
    surface,
    sun,
    shade: { texture: stamp, canvas, direction, origin },
  }
}
