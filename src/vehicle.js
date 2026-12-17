import { equipment } from './surface-detail.js'
import { loadModel } from './resort-models.js'
import { halfTrack, frontAxle, rearAxle } from './base-ground.js'
import { darkness } from './daylight.js'
import * as T from 'three/webgpu'
import { float, positionGeometry, texture, uniform, uv, vec3 } from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Batch, clamp, mesh, mix, group, V } from './geometry.js'
import { wrap } from './routes.js'

const trim = 0x222a36,
  dark = 0x0d131c,
  red = 0xc73321,
  silver = 0xc1cbd4,
  steel = 0x697380,
  sides = [-1, 1],
  axle = 1.37,
  hub = 0.352

function rounded(b, c, x, y, z, w, h, d, r = 0.04, tilt = 0) {
  const g = new RoundedBoxGeometry(w, h, d, r > 0.065 ? 2 : 1, r)
  b.add(g.rotateX(tilt), c, x, y, z)
}

// A strip of reflected peaks in the tinted glass. Each pane follows the
// taper of the cabin, including the triangular front quarter windows.
function pane(b, bottomLeft, bottomRight, topLeft, topRight) {
  const rows = [0, 0.33, 0.36, 0.8, 1]
  const shades = [0x132133, 0x243852, 0x7491af, 0x405b81, 0x20334a]
  const g = new T.PlaneGeometry(1, 1, 48, rows.length - 1)
  const { position } = g.attributes
  const colors = []
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) + 0.5
    const row = Math.round((position.getY(i) + 0.5) * (rows.length - 1))
    const ridge = Math.sin(u * 25) * 0.05 + Math.sin(u * 115) * 0.03 + Math.cos(u * 8) * 0.08
    const v = rows[row] + (row === 1 || row === 2 ? ridge : 0)
    const p = bottomLeft.clone().lerp(bottomRight, u).lerp(topLeft.clone().lerp(topRight, u), v)
    position.setXYZ(i, p.x, p.y, p.z)
    const shade = new T.Color(shades[row]).multiplyScalar(0.68 + 0.45 * Math.sin(3.14 * u))
    colors.push(shade.r, shade.g, shade.b)
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  b.add(g, 0xffffff)
}

function cabin(b) {
  const frame = new RoundedBoxGeometry(1.89, 0.65, 3.37, 2, 0.09)
  const { position } = frame.attributes
  for (let i = 0; i < position.count; i++) {
    const t = position.getY(i) / 0.65 + 0.5
    position.setX(i, position.getX(i) * (1 - 0.116 * t))
    position.setZ(i, position.getZ(i) * (1 - 0.268 * t) - 0.16 * t)
  }
  frame.computeVertexNormals()
  b.add(frame, trim, 0, 1.345, -0.355)
  pane(b, V(-0.86, 1.088, 1.293), V(0.86, 1.088, 1.293), V(-0.755, 1.605, 0.798), V(0.755, 1.605, 0.798))
  pane(b, V(0.847, 1.104, -2.025), V(-0.847, 1.104, -2.025), V(0.746, 1.59, -1.807), V(-0.746, 1.59, -1.807))
  for (const s of sides) {
    const point = (top, z) => (top ? V(0.863 * s, 1.59, z) : V(0.944 * s, 1.113, z))
    for (const [a, c, d, e] of [
      [-1.855, -1.26, -1.65, -1.23],
      [-1.177, -0.285, -1.147, -0.25],
      [-0.19, 1.111, -0.155, 0.687],
    ]) {
      const edge = (l, r) => (s === 1 ? [r, l] : [l, r])
      pane(b, ...edge(point(false, a), point(false, c)), ...edge(point(true, d), point(true, e)))
    }
    b.line(red, s * 0.89, 1.063, 1.215, s * 0.796, 1.63, 0.694, 0.052)
    b.line(red, s * 0.893, 1.063, -1.96, s * 0.795, 1.63, -1.71, 0.071)
    b.line(silver, s * 0.951, 1.106, -1.85, s * 0.951, 1.106, 1.1, 0.012)
    // Folding mirror with a painted cap, indicator and silvered inner face.
    b.line(trim, s * 0.92, 1.145, 0.926, s * 1.082, 1.206, 0.864, 0.047)
    rounded(b, trim, 1.133 * s, 1.227, 0.845, 0.274, 0.159, 0.166, 0.059)
    rounded(b, red, 1.133 * s, 1.255, 0.871, 0.278, 0.117, 0.139, 0.05)
    rounded(b, 0x9eb9d3, 1.133 * s, 1.23, 0.764, 0.222, 0.107, 0.022)
    b.box(0xffce85, 1.19 * s, 1.217, 0.944, 0.12, 0.018, 0.008)
    const x = s * 0.406
    b.line(dark, x - 0.29, 1.165, 1.242, x + 0.32, 1.192, 1.215, 0.012)
  }
  rounded(b, red, 0, 1.665, -0.51, 1.736, 0.135, 2.568, 0.067)
  rounded(b, 0xe6ebf1, 0, 1.72, -0.51, 1.646, 0.06, 2.424, 0.03)
}

function roofRack(b) {
  for (const s of sides) {
    for (const j of sides) {
      b.box(trim, 0.657 * s, 1.777, j * 0.745 - 0.431, 0.115, 0.15, 0.189)
    }
    rounded(b, steel, 0.657 * s, 1.824, -0.446, 0.065, 0.071, 2.088)
    rounded(b, silver, 0, 1.867, s * 0.745 - 0.431, 1.56, 0.053, 0.087)
    rounded(b, trim, -0.155, 1.932, s * 0.745 - 0.431, 0.553, 0.113, 0.109)
    // Two skis beside the luggage pod, with upturned tips and bindings.
    const x = 0.464 + 0.135 * s * 0.5
    b.box(trim, x, 1.91, -0.33, 0.115, 0.035, 2.04)
    b.box(0xfb7126, x, 1.934, -0.33, 0.115, 0.015, 2.04)
    b.box(0xfb7126, x, 1.963, 0.756, 0.116, 0.042, 0.176, -0.38)
    for (const j of sides) b.box(steel, x, 1.985, -0.33 + 0.208 * j, 0.088, 0.095, 0.158)
  }
  for (const [y, h, color] of [
    [1.996, 0.202, trim],
    [2.063, 0.06, dark],
    [2.161, 0.201, 0xe7e9eb],
  ]) {
    const shell = new RoundedBoxGeometry(0.832, h, 2.411, 3, 0.094)
    const { position } = shell.attributes
    for (let i = 0; i < position.count; i++) {
      const z = position.getZ(i) / 1.206
      position.setX(i, position.getX(i) * (1 - 0.178 * z * z))
      position.setY(i, (position.getY(i) + y - 2.07) * (1 - 0.38 * z * z) + 2.07 - 0.038 * z)
    }
    shell.computeVertexNormals()
    b.add(shell, color, -0.155, 0, -0.386)
  }
}

function wheel(b, s, z) {
  const disc = (color, a, c, radius, outer = radius) =>
    b.line(color, a * s, hub, z, c * s, hub, z, radius, outer, 32)
  const ring = (color, x, radius, thickness, arc = 2 * Math.PI) =>
    b.add(new T.TorusGeometry(radius, thickness, 6, 32, arc).rotateY(Math.PI / 2), color, s * x, hub, z)
  const well = new T.CylinderGeometry(0.425, 0.425, 0.229, 20, 1, false, Math.PI, Math.PI)
  b.add(well.rotateZ(-Math.PI / 2), dark, 0.862 * s, hub, z)
  ring(trim, 0.993, 0.429, 0.046, Math.PI)
  disc(0x191d24, 0.798, 0.996, 0.378)
  disc(0x20232a, 0.996, 1.036, 0.378, 0.333)
  ring(0x20232a, 1.016, 0.299, 0.038)
  for (let i = 0; i < 32; i++) {
    const a = (i * Math.PI) / 16
    b.box(0x292b30, s * 0.916, hub + 0.375 * Math.cos(a), z + 0.375 * Math.sin(a), 0.21, 0.021, 0.055, a)
  }
  disc(silver, 1.035, 1.045, 0.23)
  disc(trim, 1.045, 1.049, 0.21)
  ring(steel, 1.043, 0.152, 0.021)
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5
    b.box(silver, s * 1.063, hub + 0.122 * Math.cos(a), z + 0.122 * Math.sin(a), 0.028, 0.186, 0.051, a)
  }
  disc(silver, 1.049, 1.082, 0.08, 0.065)
  disc(steel, 1.082, 1.086, 0.038)
}

function body(b) {
  rounded(b, trim, 0, 0.435, 0, 1.553, 0.342, 4.232, 0.103)
  rounded(b, red, 0, 0.904, -0.008, 1.977, 0.398, 4.305, 0.105)
  rounded(b, red, 0, 1.067, 1.398, 1.864, 0.127, 1.405, 0.063, 0.078)
  rounded(b, red, 0, 0.653, 0, 1.978, 0.578, 1.961, 0.086)
  rounded(b, trim, 0, 0.38, 0, 1.994, 0.159, 1.957, 0.054)
  for (const s of sides) {
    rounded(b, red, 0, 0.706, 1.965 * s, 1.968, 0.465, 0.421, 0.092)
    rounded(b, trim, 0, 0.428, 1.969 * s, 1.991, 0.246, 0.461, 0.087)
    rounded(b, steel, 0, 0.333, 2.152 * s, 1.199, 0.092, 0.097)
    b.box(silver, s * 1.001, 0.399, 0, 0.019, 0.027, 1.75)
    for (const z of [-1.178, -0.243, 0.943])
      b.box(0x6b1919, s * 0.99, z === -0.243 ? 0.739 : 0.949, z, 0.008, z === -0.243 ? 0.553 : 0.143, 0.011)
    for (const z of [-1.018, -0.058]) {
      rounded(b, 0x761718, 0.992 * s, 0.944, z, 0.026, 0.067, 0.212)
      rounded(b, silver, 1.011 * s, 0.95, z, 0.04, 0.033, 0.189)
    }
    for (const j of sides) wheel(b, s, axle * j)
  }
}

function lights(b) {
  rounded(b, trim, 0, 0.802, 2.16, 1.096, 0.321, 0.074, 0.037)
  rounded(b, dark, 0, 0.474, 2.189, 1.056, 0.104, 0.035)
  for (let i = 0; i < 5; i++) b.box(steel, 0, 0.689 + i * 0.057, 2.2, 0.925 + i * 0.034, 0.013, 0.012)
  rounded(b, trim, 0, 1.636, -1.822, 1.715, 0.095, 0.26)
  b.box(0xff3322, 0, 1.621, -1.955, 0.525, 0.038, 0.012)
  b.line(dark, 0.36, 1.152, -2.036, -0.368, 1.217, -2.011, 0.016)
  b.box(trim, 0, 0.897, -2.174, 1.193, 0.045, 0.039)
  for (const s of sides) {
    const x = s * 0.732
    rounded(b, dark, x, 0.861, 2.157, 0.426, 0.183, 0.073)
    rounded(b, steel, x, 0.858, 2.196, 0.357, 0.116, 0.024)
    for (const j of sides) {
      const lens = x + 0.081 * j
      b.line(silver, lens, 0.858, 2.207, lens, 0.858, 2.217, 0.055, 0.046, 16)
      b.line(0xfff9e8, lens, 0.858, 2.217, lens, 0.858, 2.224, 0.036, 0.036, 16)
    }
    b.box(0xffb442, s * 0.913, 0.859, 2.198, 0.034, 0.091, 0.016)
    b.box(0xfffcf0, x, 0.934, 2.199, 0.37, 0.023, 0.011)
    rounded(b, dark, x, 0.512, 2.19, 0.267, 0.112, 0.054)
    b.line(0xffeabd, x, 0.513, 2.216, x, 0.513, 2.228, 0.039)
    rounded(b, 0x5d1220, x, 0.872, -2.148, 0.465, 0.223, 0.125)
    rounded(b, 0xff271d, x, 0.891, -2.215, 0.427, 0.139, 0.034)
    b.box(0xffceae, s * 0.692, 0.875, -2.235, 0.31, 0.034, 0.011)
    b.box(0xf42e21, s * 0.761, 0.466, -2.202, 0.216, 0.04, 0.013)
    b.line(silver, 0, 0.863, 2.199 * s, 0, 0.863, 2.218 * s, 0.079, 0.066, 12)
    b.line(red, 0, 0.863, 2.218 * s, 0, 0.863, 2.223 * s, 0.051, 0.051, 12)
    const y = s > 0 ? 0.594 : 0.68
    rounded(b, trim, 0, y, 2.187 * s, 0.569, 0.148, 0.065)
    b.box(0xf2efe3, 0, y, 2.222 * s, 0.537, 0.114, 0.013)
    for (const j of sides) b.box(0x16429b, j * 0.246, y, 2.231 * s, 0.045, 0.114, 0.01)
    // VL 035 TO, in a three-column stencil small enough for the metal plate.
    const glyphs = [
      [5, 5, 5, 5, 2],
      [4, 4, 4, 4, 7],
      [7, 5, 5, 5, 7],
      [7, 1, 7, 1, 7],
      [7, 4, 7, 1, 7],
      [7, 2, 2, 2, 2],
      [7, 5, 5, 5, 7],
    ]
    const dot = new T.PlaneGeometry(0.014, 0.015).rotateY(s < 0 ? Math.PI : 0)
    glyphs.forEach((glyph, i) => {
      const shift = i < 2 ? -0.013 : i > 4 ? 0.013 : 0
      glyph.forEach((mask, row) => {
        for (let col = 0; col < 3; col++) {
          if (mask & (4 >> col))
            b.add(
              dot,
              dark,
              s * ((i - 3) * 0.056 + (col - 1) * 0.013 + shift),
              y + (2 - row) * 0.014,
              2.231 * s,
            )
        }
      })
    })
  }
}

// Keep the contact visible in performance mode without dynamic shadow maps.
function groundContact(car) {
  const w = 128,
    h = 256
  const pixels = new Uint8Array(w * h * 4)
  for (let i = 0; i < w * h; i++) {
    const x = Math.abs(((i % w) / w - 0.5) * 3.68)
    const z = (0.5 - Math.floor(i / w) / h) * 6.35
    const body = Math.exp(-((x / 1.117) ** 4 + (z / 2.021) ** 4))
    const dz = z - (z > 0 ? frontAxle : rearAxle)
    const tire = Math.exp(-(((x - halfTrack) / 0.264) ** 2 + (dz / 0.328) ** 2))
    const alpha = Math.min(0.91, body * 0.71 + tire * 0.7)
    pixels.set([0, 0, 0, Math.round(alpha * 255)], i * 4)
  }
  const map = new T.DataTexture(pixels, w, h)
  map.magFilter = map.minFilter = T.LinearFilter
  map.needsUpdate = true
  const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false })
  const shadow = mesh(new T.PlaneGeometry(3.68, 6.35), material, car, 0, 0.036, 0)
  shadow.name = 'Contact'
  shadow.rotation.x = -Math.PI / 2
  shadow.castShadow = shadow.receiveShadow = false
}

// The crossover ships as one mesh. Its tyres are round to 2 mm and nothing
// else comes within 41 cm of an axle out at the track, so distance from the
// hub separates them. Wheels run front right, front left, rear right, rear
// left, with +X on the driver's left. The vertex data stays shared.
export function carParts(geometry) {
  const { position } = geometry.attributes
  const indices = Array.from({ length: 5 }, () => [])
  const boxes = Array.from({ length: 5 }, () => new T.Box3())
  const p = V()
  const part = Uint8Array.from({ length: position.count }, (_, i) => {
    p.fromBufferAttribute(position, i)
    const front = p.z > 0
    const wheel = Math.abs(p.x) > 0.6 && Math.hypot(p.y - 0.38, p.z - (front ? frontAxle : rearAxle)) < 0.395
    const k = wheel ? 1 + (p.x > 0) + 2 * !front : 0
    boxes[k].expandByPoint(p)
    return k
  })
  for (const i of geometry.index.array) indices[part[i]].push(i)
  const [shell, ...wheels] = indices.map((index, k) => {
    const g = new T.BufferGeometry()
    for (const key in geometry.attributes) g.setAttribute(key, geometry.attributes[key])
    g.setIndex(index)
    g.boundingBox = boxes[k]
    g.boundingSphere = boxes[k].getBoundingSphere(new T.Sphere())
    return g
  })
  return { shell, wheels }
}

// Light the lenses already painted on the atlas. White light guides and a
// projector in front, a ring inside the dark surround at the back. Braking
// fills the whole rear lens.
function lampGlow(albedo, { running, braking, cover }) {
  const light = darkness.max(cover)
  const { y, z } = positionGeometry
  const x = positionGeometry.x.abs()
  const front = z.greaterThan(1.63).and(y.sub(0.885).abs().lessThan(0.1))
  const guides = albedo.g.smoothstep(0.36, 0.78)
  const projector = vec3(x, y, z)
    .distance(vec3(0.723, 0.897, 1.927))
    .smoothstep(0.018, 0.062)
    .oneMinus()
  const head = vec3(1, 0.97, 0.91)
    .mul(guides)
    .mul(running.mul(light.mul(1.5).add(0.9)).add(light.mul(0.42)))
    .add(vec3(1, 0.92, 0.78).mul(projector).mul(running).mul(light).mul(5))
  // Both edges of the leaf shape, round the corner from the tailgate.
  const side = z.add(1.95).max(0)
  const lower = side.mul(side.mul(0.9).add(0.07)).max(float(0.7).sub(x).max(0).mul(0.18)).add(0.993)
  const upper = float(1.148).sub(float(0.6).sub(x).max(0).mul(0.14))
  const inset = y.sub(lower).min(upper.sub(y)).min(x.sub(0.315)).min(z.negate().sub(1.625))
  const lens = inset.smoothstep(0, 0.012).mul(albedo.r.smoothstep(0.25, 0.75))
  const ring = inset.smoothstep(0.022, 0.04).oneMinus().mul(0.86).add(0.14)
  const tail = vec3(1, 0.05, 0.025).mul(ring).mul(light).mul(running.mul(1.15).add(0.35))
  const stop = vec3(1, 0.07, 0.03).mul(braking).mul(2.8)
  return front.select(head, z.lessThan(-1.6).select(tail.add(stop).mul(lens), vec3(0)))
}

// Dipped beams on the snow. A fixed spot light would cost every lit surface
// in the resort, so drape one patch over the road ahead and let it multiply
// what is already drawn there: asphalt stays dark and markings stand out.
const beam = { rows: 25, cols: 11, reach: 34 }
function headlights(scene, running, cover) {
  const light = darkness.max(cover)
  const { rows, cols, reach } = beam
  const geometry = new T.PlaneGeometry(1, 1, cols - 1, rows - 1)
  const { position, uv: coords } = geometry.attributes
  position.setUsage(T.DynamicDrawUsage)
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const ahead = reach * (i / (rows - 1)) ** 1.25
      coords.setXY(i * cols + j, (j / (cols - 1) - 0.5) * (2.6 + 1.12 * ahead), ahead)
    }
  const material = new T.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    side: T.DoubleSide,
    blending: T.CustomBlending,
    blendSrc: T.DstColorFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
  })
  const across = uv().x,
    ahead = uv().y
  const lobe = (lamp) => {
    const angle = across.sub(lamp).div(ahead.add(1.1)).div(0.24)
    return angle.mul(angle).negate().exp()
  }
  const near = ahead.smoothstep(0.15, 4.5),
    far = ahead.smoothstep(7, reach).oneMinus()
  material.colorNode = vec3(1, 0.84, 0.6)
    .mul(lobe(-0.66).add(lobe(0.66)))
    .mul(near.mul(far).mul(far))
    .mul(running.mul(light).mul(5.6))
  const patch = mesh(geometry, material, scene)
  patch.name = 'Headlights'
  patch.castShadow = patch.receiveShadow = patch.frustumCulled = patch.visible = false
  return {
    patch,
    drape(car, ground) {
      patch.visible = darkness.value > 0 || cover.value > 0
      if (!patch.visible) return
      patch.position.copy(car.position)
      const s = Math.sin(car.rotation.y),
        c = Math.cos(car.rotation.y)
      for (let i = 0; i < position.count; i++) {
        const u = coords.getX(i),
          v = coords.getY(i) + 2.1
        const x = u * c + v * s,
          z = v * c - u * s
        const h = ground(x + car.position.x, z + car.position.z)
        position.setXYZ(i, x, h - car.position.y + 0.05 + 0.004 * v, z)
      }
      position.needsUpdate = true
    },
  }
}

// Roll on the ground actually covered, so the treads never skate, and take
// the front wheels round with the bend. Each wheel follows the road under
// its own tyre while the body keeps the pose set by the drive.
function runningGear(car, scene) {
  const running = uniform(0),
    braking = uniform(0)
  const cover = uniform(0)
  const beams = headlights(scene, running, cover)
  const wheels = []
  const contact = V()
  const last = { x: 0, z: 0, yaw: 0, moving: false }
  let spin = 0,
    steer = 0,
    bend = 0
  function pose(travel) {
    wheels.forEach((wheel, i) => {
      const { pivot, hub } = wheel
      pivot.rotation.set(spin, i < 2 ? steer : 0, 0, 'YXZ')
      pivot.position.y = hub.y + (travel?.(hub) ?? 0)
    })
  }
  return {
    running,
    braking,
    cover,
    wheels,
    beam: beams.patch,
    add(pivot) {
      wheels.push({ pivot, hub: pivot.position.clone() })
      pose()
    },
    drive(dt, { turn = 0, brake = false, ground, tunnel = 0 }) {
      cover.value = tunnel
      const { x, z } = car.position,
        yaw = car.rotation.y
      if (last.moving) {
        const rolled = (x - last.x) * Math.sin(yaw) + (z - last.z) * Math.cos(yaw)
        spin = (spin + rolled / 0.379) % (2 * Math.PI)
        // Hold the last bend at a standstill, where the angle is undefined.
        if (Math.abs(rolled) > 0.002)
          bend = Math.atan(((frontAxle - rearAxle) * wrap(yaw - last.yaw)) / rolled)
      }
      Object.assign(last, { x, z, yaw, moving: true })
      steer = mix(steer, clamp(bend + turn * 0.19, -0.46, 0.46), 1 - Math.exp(-9 * dt))
      car.updateMatrixWorld()
      const upright = car.matrixWorld.elements[5]
      pose(({ x, z }) => {
        contact.set(x, 0, z).applyMatrix4(car.matrixWorld)
        // A tilted car travels square to the slope, not straight down.
        return clamp((ground(contact.x, contact.z) - contact.y) * upright, -0.09, 0.07)
      })
      running.value = mix(running.value, 1, 1 - Math.exp(-12 * dt))
      braking.value = mix(braking.value, +brake, 1 - Math.exp(-(brake ? 34 : 13) * dt))
      beams.drape(car, ground)
    },
    rest() {
      spin = steer = bend = cover.value = running.value = braking.value = 0
      last.moving = beams.patch.visible = false
      pose()
    },
  }
}

// Swap the single mesh for a shell and four wheels on the same material.
export function mountCar(car, body) {
  const { gear } = car.userData
  const { shell, wheels } = carParts(body.geometry)
  const material = new T.MeshStandardNodeMaterial().copy(body.material)
  const albedo = texture(body.material.map)
  material.colorNode = albedo.mul(gear.cover.mul(-0.75).add(1))
  material.emissiveNode = lampGlow(albedo, gear).add(albedo.rgb.mul(gear.cover).mul(0.072))
  const part = body.clone()
  part.geometry = shell
  part.material = material
  car.add(part)
  for (const g of wheels) {
    const hub = g.boundingBox.getCenter(V())
    const pivot = group(car, hub.x, hub.y, hub.z)
    pivot.name = 'Wheel'
    mesh(g, material, pivot, -hub.x, -hub.y, -hub.z)
    gear.add(pivot)
  }
}

export function buildCar(scene) {
  const car = group(scene)
  const b = new Batch()
  body(b)
  cabin(b)
  roofRack(b)
  lights(b)
  const mat = equipment('metal', 0.37, 0.23, 0.4, { side: T.FrontSide })
  const fallback = mesh(b.geom(), mat, car)
  car.userData.gear = runningGear(car, scene)
  if (typeof document !== 'undefined')
    loadModel('car').then((scene) => {
      const body = scene?.getObjectByName('Car')
      if (!body) return
      mountCar(car, body)
      fallback.removeFromParent()
      fallback.geometry.dispose()
      mat.dispose()
    })
  groundContact(car)
  return car
}
