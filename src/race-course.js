import * as T from 'three/webgpu'
import { Batch, group, label, mesh } from './geometry.js'

const white = 0xf7fbff,
  navy = 0x102640,
  orange = 0xff4e14
const red = 0xed1031,
  blue = 0x055bea

// Local x points to the rider's left. Both corners of the cloth follow
// the actual cross-slope so the inner pole always marks the timing plane.
function flag(b, gate, ground, side) {
  const color = gate.index % 2 ? red : blue
  const x = gate.half * side
  const y = Math.max(ground(x), ground(x + side * 1.43))
  for (const end of [x, x + side * 1.43]) {
    const floor = ground(end)
    b.line(color, end, floor - 0.11, 0, end, y + 2.4, 0, 0.045)
    b.line(white, end, y + 2.19, 0, end, y + 2.32, 0, 0.047)
    b.line(navy, end, floor, 0, end, floor + 0.26, 0, 0.066)
    b.line(color, end, floor + 0.26, 0, end, floor + 0.38, 0, 0.065)
  }
  // The panels bow downhill between the poles. White chevrons face
  // the open gap, readable even when the two gate colours look alike.
  const cloth = (d) => 0.114 * Math.sin((Math.PI * d) / 1.43)
  for (let i = 0; i < 10; i++) {
    const d = (i + 0.5) * 0.143
    const angle = -side * Math.atan((cloth(d + 0.0715) - cloth(d - 0.0715)) / 0.143)
    for (const [height, size, tint] of [
      [1.325, 1.36, color],
      [1.96, 0.07, white],
      [0.7, 0.07, navy],
    ])
      b.box(
        tint,
        x + side * d,
        y + height,
        cloth(d) - (tint === color ? 0 : 0.012),
        0.15,
        size,
        0.024,
        0,
        angle,
      )
  }
  for (const sign of [-1, 1])
    b.box(
      white,
      x + side * 0.69,
      y + 1.33 + sign * 0.171,
      0.068,
      0.685,
      0.187,
      0.029,
      0,
      0,
      sign * side * 0.628,
    )
}

function arch(b, gate, ground, root) {
  const { half, arch } = gate
  const top = Math.max(ground(-half), ground(half), ground(0)) + 5.05
  for (const side of [-1, 1]) {
    const x = side * (half + 0.34),
      floor = ground(x)
    b.line(navy, x, floor - 0.2, 0, x, top, 0, 0.35)
    b.line(orange, x, floor, 0, x, floor + 1.4, 0, 0.36)
    for (let i = 0; i < 3; i++)
      b.line(white, x, floor + 1.47 + 0.18 * i, 0, x, floor + 1.56 + 0.18 * i, 0, 0.36)
    b.ball(navy, x, top, 0, 0.35, 0.35, 0.35)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 5; k++)
        b.box(
          (k + j) % 2 ? white : navy,
          side * (4.08 + 0.443 * k),
          top - 0.32 + j * 0.443,
          -0.365,
          0.45,
          0.45,
          0.065,
        )
  }
  b.line(navy, -half - 0.34, top, 0, half + 0.34, top, 0, 0.35)
  b.box(orange, 0, top + 0.12, 0, 12.24, 1.51, 0.64)
  const sign = mesh(new T.PlaneGeometry(7.82, 1.33), label(arch, '#102640'), root, 0, top + 0.12, -0.364)
  sign.rotation.y = Math.PI
  sign.castShadow = false
}

// Lay the dye directly on the pitch. Sample both edges along the full
// width so the stripe hugs rolls in the fall line as well as the camber.
function dye(gate, ground) {
  const n = Math.ceil(gate.half * 4)
  const depth = gate.arch ? 0.235 : 0.115
  const color = new T.Color()
  const positions = [],
    colors = [],
    indices = []
  for (let i = 0; i < n; i++) {
    const x0 = gate.half * ((2 * i) / n - 1)
    const x1 = gate.half * ((2 * (i + 1)) / n - 1)
    color.set(gate.arch ? (i % 2 ? white : navy) : gate.index % 2 ? red : blue)
    for (const x of [x0, x1]) {
      for (const z of [-depth, depth]) {
        positions.push(x, ground(x, z) + 0.026, z)
        colors.push(color.r, color.g, color.b)
      }
    }
    const k = i * 4
    indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  return g
}

export function raceCourse(scene, gates, height) {
  const root = group(scene)
  root.name = 'Kandahar Sprint'
  const parts = []
  const metal = new T.MeshLambertMaterial({ vertexColors: true })
  const paint = new T.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    opacity: 0.74,
    // The piste shader uses a -1 slope bias. Match it even on a grazing
    // view of the snow so the paint can sit within centimetres of the bed.
    polygonOffset: true,
    polygonOffsetFactor: -1.35,
    polygonOffsetUnits: -1,
  })
  for (const q of gates) {
    const origin = height(q.x, q.z)
    const local = group(root, q.x, origin, q.z)
    local.rotation.y = q.yaw
    const ground = (x, z = 0) => height(q.x + x * q.dz + z * q.dx, q.z - x * q.dx + z * q.dz) - origin
    const posts = new Batch()
    if (q.arch) arch(posts, q, ground, local)
    else for (const side of [-1, 1]) flag(posts, q, ground, side)
    mesh(posts.geom(), metal, local)
    mesh(dye(q, ground), paint, local).castShadow = false
    parts.push(local)
  }
  return (p, shown) => {
    root.visible = shown
    if (shown)
      for (const node of parts)
        node.visible = Math.hypot(node.position.x - p[0], node.position.z - p[1]) < 240
  }
}
