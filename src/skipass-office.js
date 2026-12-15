import * as T from 'three/webgpu'
import { cameraPosition, mix, normalWorld, positionWorld, uv, vec3 } from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Batch, mesh } from './geometry.js'
import { darkness } from './daylight.js'

const timber = 0x573220,
  walnut = 0x844b2a,
  snow = 0xfffbef,
  iron = 0x262830

// All four panes share a draw. Snow and sky slide across them at a glancing
// angle. The cashier and the furniture behind the glass stay in world space.
export function officeWindows(counter, trim) {
  const planes = new Batch(),
    coords = []
  for (const s of [-1, 1]) {
    for (const side of [false, true]) {
      const width = side ? 1.66 : 0.991
      const x = s * (side ? 2.049 : 1.239),
        z = side ? 0 : 1.319
      const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), side ? (s * Math.PI) / 2 : 0)
      const pane = new T.PlaneGeometry(width, 1.03)
      planes.add(pane, 0xffffff, x, 1.65, z, 1, 1, 1, q)
      coords.push(...pane.attributes.uv.array)
      const frame = new Batch()
      for (const k of [-1, 1]) {
        frame.box(timber, (k * width) / 2, 0, 0.032, 0.093, 1.12, 0.11)
        frame.box(timber, 0, k * 0.534, 0.032, width + 0.141, 0.098, 0.145)
      }
      frame.box(walnut, 0, 0, 0.028, 0.04, 1.06, 0.07)
      frame.box(walnut, 0, 0.128, 0.032, width, 0.044, 0.07)
      frame.box(walnut, 0, -0.56, 0.117, width + 0.164, 0.099, 0.321)
      frame.add(new RoundedBoxGeometry(width + 0.089, 0.085, 0.215, 1, 0.04), snow, 0, -0.479, 0.171)
      trim.add(frame.geom(), 0xffffff, x, 1.65, z, 1, 1, 1, q)
    }
  }
  const g = planes.geom()
  g.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  const glass = new T.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const ray = positionWorld.sub(cameraPosition).normalize()
  const mirror = ray.reflect(normalWorld)
  const ridge = mirror.x.mul(19).sin().mul(0.063).add(mirror.z.mul(38).cos().mul(0.043))
  const sky = mirror.y.sub(ridge).smoothstep(0.02, 0.056)
  const frost = uv().sub(0.5).abs().max(0.38).sub(0.38)
  const rim = frost.x.max(frost.y).div(0.12).pow(2)
  const outdoors = mix(vec3(0.047, 0.097, 0.158), vec3(0.43, 0.63, 0.91), sky)
  const fresnel = ray.dot(normalWorld).add(1).clamp().pow(3)
  glass.colorNode = outdoors.add(rim.mul(0.41)).mul(darkness.mul(-0.86).add(1))
  glass.opacityNode = fresnel.mul(0.66).add(0.23).add(rim.mul(0.3)).clamp()
  const windows = mesh(g, glass, counter)
  windows.castShadow = windows.receiveShadow = false
}

// Turn the pass towards the window at the top of the existing scanning
// gesture. The glove clears the inside edge of the sill for the whole arc.
export function staffWindow(clerk) {
  clerk.root.position.set(0, 0.095, 0.58)
  return function serve(time) {
    const t = time % 10.5
    const check = t < 3.6 ? Math.sin((Math.PI * t) / 3.6) ** 2 : 0
    clerk.pose(0, 0, 0, 0, 0, 0, time, false, undefined, false, 0, check)
    clerk.limbs[1].hand.rotateZ(-0.96 * check)
  }
}

function backWall(b, bulbs) {
  // Bake the two pools of pendant light into the boards once.
  for (let j = 0; j < 12; j++) {
    const y = 0.855 + j * 0.156
    const panel = new T.PlaneGeometry(3.68, 0.151, 22)
    const pos = panel.attributes.position,
      colors = []
    for (let i = 0; i < pos.count; i++) {
      const dx = Math.abs(pos.getX(i)) - 1.12,
        dy = y + pos.getY(i) - 1.905
      const light = (j % 3 ? 1 : 0.89) / (1 + 6 * dx * dx + 3 * dy * dy)
      colors.push(0.032 + light * 0.465, 0.011 + light * 0.149, 0.005 + light * 0.027)
    }
    panel.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    bulbs.add(panel, 0xffffff, 0, y, -1.13)
  }
  // A framed alpine print behind the left shoulder.
  const x = -1.13
  b.box(timber, x, 1.791, -1.102, 0.742, 0.551, 0.045)
  bulbs.box(0xe2bf87, x, 1.791, -1.077, 0.708, 0.509, 0.009)
  bulbs.box(0x467582, x, 1.791, -1.069, 0.647, 0.447, 0.01)
  bulbs.line(0xf48e39, x - 0.143, 1.907, -1.064, x - 0.143, 1.907, -1.061, 0.087, 0.087, 24)
  function ridge(hue, z, points) {
    const shape = new T.Shape()
    for (let i = 0; i < points.length; i += 2)
      if (i === 0) shape.moveTo(points[i], points[i + 1])
      else shape.lineTo(points[i], points[i + 1])
    bulbs.add(new T.ShapeGeometry(shape), hue, x, 1.568, z)
  }
  ridge(
    0x9bb3b2,
    -1.059,
    [
      -0.32, 0, -0.32, 0.235, -0.23, 0.292, -0.11, 0.214, -0.055, 0.26, 0.021, 0.204, 0.188, 0.28, 0.32,
      0.202, 0.32, 0,
    ],
  )
  ridge(
    0xeecfa1,
    -1.057,
    [
      -0.32, 0, -0.32, 0.16, -0.171, 0.231, -0.103, 0.178, 0.101, 0.385, 0.195, 0.269, 0.227, 0.282, 0.32,
      0.17, 0.32, 0,
    ],
  )
  ridge(
    0x3d6576,
    -1.055,
    [
      0.101, 0.385, 0.195, 0.269, 0.227, 0.282, 0.32, 0.17, 0.32, 0.026, 0.074, 0.104, 0.127, 0.189, 0.081,
      0.164, 0.114, 0.241, 0.067, 0.212,
    ],
  )
  ridge(0x213842, -1.053, [-0.32, 0.088, -0.158, 0.155, 0.035, 0.079, 0.32, 0.162, 0.32, 0, -0.32, 0])
  for (const [u, h] of [
    [-0.247, 0.224],
    [-0.203, 0.176],
    [0.222, 0.243],
    [0.259, 0.198],
  ])
    ridge(0x213842, -1.051, [u - 0.024, 0.114, u, h, u + 0.024, 0.114])
}

export function furnish(b, trim, bulbs) {
  backWall(b, bulbs)
  b.box(timber, 0, 0.986, -0.881, 3.61, 0.081, 0.5)
  b.box(walnut, 0, 0.535, -0.966, 3.6, 0.89, 0.62)
  for (const s of [-1, 1]) {
    const x = 1.12 * s
    // Enamel pendant, rolled lip and warm milk glass.
    trim.line(iron, x, 2.97, 0.33, x, 2.04, 0.33, 0.012)
    trim.line(iron, x, 2.07, 0.33, x, 1.927, 0.33, 0.051, 0.193, 16)
    trim.line(0xc68c41, x, 1.933, 0.33, x, 1.917, 0.33, 0.198, 0.198, 16)
    bulbs.ball(0xffdc83, x, 1.925, 0.33, 0.153, 0.071, 0.153)
    // Stagger the office files along the two shelves.
    const y = s < 0 ? 1.026 : 1.558
    if (s > 0) b.box(timber, x, y - 0.027, -0.955, 1.234, 0.055, 0.36)
    for (let i = 0; i < (s < 0 ? 4 : 7); i++) {
      const u = x + s * (0.103 * i - 0.405)
      const h = [0.32, 0.33, 0.28, 0.35, 0.32][i % 5]
      trim.box(
        [0x97432b, 0x376360, 0xcca461, 0x334258, 0x245463][i % 5],
        u,
        y + h / 2,
        -0.96,
        0.095,
        h,
        0.296,
      )
      trim.box(0xffdd98, u, y + 0.194, -0.81, 0.069, 0.069, 0.009)
      trim.line(iron, u, y + 0.066, -0.814, u, y + 0.066, -0.804, 0.014)
    }
    const side = s * 1.45
    b.box(timber, side, 0.753, 0.912, 0.58, 1.32, 0.28)
    for (let i = 0; i < 3; i++) {
      const y = 1.153 + 0.101 * i
      b.box(walnut, side, y, 1.055, 0.548, 0.085, 0.035)
      trim.box(0xe0a353, side, y, 1.08, 0.124, 0.021, 0.032)
    }
  }
  // The payment reader sits on a wedge, with its face tilted up to guests.
  const desk = new Batch()
  desk.add(new RoundedBoxGeometry(0.227, 0.196, 0.068, 1, 0.019), iron)
  desk.box(0x111722, 0, 0.025, 0.034, 0.196, 0.093, 0.013)
  desk.box(0x1e3848, 0, -0.052, 0.034, 0.196, 0.051, 0.01)
  for (let i = -1; i <= 1; i++)
    desk.box([0xbb3828, 0xfac251, 0x368867][i + 1], i * 0.054, -0.052, 0.041, 0.04, 0.022, 0.008)
  trim.box(iron, 0.485, 1.202, 1.482, 0.192, 0.126, 0.188)
  // Contactless mark on the tilted display.
  for (let i = 0; i < 4; i++)
    desk.add(
      new T.TorusGeometry(0.014 + i * 0.008, 0.002, 4, 8, 1.32),
      iron,
      -0.026,
      0.025,
      0.049,
      1,
      1,
      1,
      new T.Quaternion().setFromEuler(new T.Euler(0, 0, -0.66)),
    )
  trim.add(
    desk.geom(),
    0xffffff,
    0.485,
    1.248,
    1.553,
    1,
    1,
    1,
    new T.Quaternion().setFromEuler(new T.Euler(-0.54)),
  )
  bulbs.box(0x76d8c9, 0.485, 1.292, 1.578, 0.17, 0.07, 0.005, -0.54)
  // Enamel coffee cup with a dark rim and a saucer.
  const x = -0.465,
    z = 1.49
  trim.line(snow, x, 1.141, z, x, 1.156, z, 0.084, 0.098, 20)
  trim.line(snow, x, 1.156, z, x, 1.278, z, 0.045, 0.058, 20)
  trim.line(0x253b50, x, 1.27, z, x, 1.282, z, 0.059, 0.06, 20)
  trim.line(0x682c1b, x, 1.282, z, x, 1.283, z, 0.052, 0.052, 20)
  trim.add(new T.TorusGeometry(0.036, 0.009, 6, 12), snow, x - 0.052, 1.222, z)
}
