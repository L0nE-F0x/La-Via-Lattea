import { asphalt, grainTile } from './surface-detail.js'
import { streetLight } from './village-spill.js'
import * as T from 'three/webgpu'
import { attribute, mix, positionWorld, texture, vec3 } from 'three/tsl'
import { villageSurface } from './base-ground.js'
import { Batch, group, mesh } from './geometry.js'
import { point } from './routes.js'
import { cinema, piazzaEdge, walkingSigns, squareLamps } from './sestriere-centre.js'
import { signBatch } from './town-motor.js'

// Use the same diagonals and near grid as the snow. Square paving, the
// pedestrian street and the arcades follow the hillside without a flat slab.
// Chunk into ~120 m frustum-culled tiles sharing vertex attributes.
function paving(root, terrain, snow, centre) {
  const step = terrain.nearStep || 1.5
  const H = villageSurface(terrain.height, snow, step)
  const positions = [],
    edges = [],
    indices = [],
    vertices = new Map()
  const tileSize = 120
  const tileIdx = new Map()
  const tileBounds = new Map()
  function vertex(i, j) {
    const k = i + 4096 * j
    if (vertices.has(k)) return vertices.get(k)
    const x = i * step,
      z = j * step,
      index = positions.length / 3
    edges.push(Math.min(piazzaEdge(x, z), centre.paths(x, z)))
    positions.push(x, H(x, z) + 0.035, z)
    vertices.set(k, index)
    return index
  }
  for (let i = Math.floor(-126 / step); i < 170 / step; i++)
    for (let j = Math.floor(128 / step); j < 390 / step; j++) {
      const x = (i + 0.5) * step,
        z = (j + 0.5) * step
      const square = piazzaEdge(x, z) < step
      const street = z < 344 && (x < 0 || x > 66) && centre.paths(x, z) < step * 0.8
      if (!square && !street) continue
      const a = vertex(i, j),
        b = vertex(i + 1, j),
        c = vertex(i, j + 1),
        d = vertex(i + 1, j + 1)
      indices.push(a, c, b, b, c, d)
      const tk = Math.floor(x / tileSize) + Math.floor(z / tileSize) * 65536
      let list = tileIdx.get(tk)
      let box = tileBounds.get(tk)
      if (!list) {
        list = []
        tileIdx.set(tk, list)
        box = new T.Box3()
        tileBounds.set(tk, box)
      }
      list.push(a, c, b, b, c, d)
      for (const v of [a, b, c, d]) {
        const o = v * 3
        const vx = positions[o],
          vy = positions[o + 1],
          vz = positions[o + 2]
        if (vx < box.min.x) box.min.x = vx
        if (vx > box.max.x) box.max.x = vx
        if (vy < box.min.y) box.min.y = vy
        if (vy > box.max.y) box.max.y = vy
        if (vz < box.min.z) box.min.z = vz
        if (vz > box.max.z) box.max.z = vz
      }
    }
  const geo = new T.BufferGeometry()
  const posAttr = new T.Float32BufferAttribute(positions, 3)
  const edgeAttr = new T.Float32BufferAttribute(edges, 1)
  geo.setAttribute('position', posAttr)
  geo.setAttribute('pavement', edgeAttr)
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const normalAttr = geo.attributes.normal
  const mat = new T.MeshLambertNodeMaterial()
  const grain = texture(terrain.grain, positionWorld.xz.div(4.8)).g
  const snowpack = texture(terrain.grain, positionWorld.xz.div(32)).g
  const u = positionWorld.x.mul(0.81).sub(positionWorld.z.mul(0.586))
  const v = positionWorld.z.mul(0.81).add(positionWorld.x.mul(0.586)).mul(3.3)
  const joints = u.mul(1.75).add(v.floor().mul(0.5)).fract().min(v.fract()).smoothstep(0, 0.064)
  const stone = vec3(0.27, 0.25, 0.235).mul(grain.mul(0.68).add(0.56)).mul(joints.mul(0.33).add(0.67))
  const edge = attribute('pavement', 'float').add(grain.sub(0.5).mul(0.71))
  const cover = snowpack.add(grain.mul(0.19)).smoothstep(0.64, 0.86).max(edge.smoothstep(-0.86, 0.05))
  mat.maskNode = edge.lessThan(0.13)
  mat.colorNode = mix(stone, vec3(0.82, 0.87, 0.93), cover)
  asphalt(mat, cover, grainTile.rock)
  streetLight(mat)
  for (const [tk, list] of tileIdx) {
    const tileGeo = new T.BufferGeometry()
    tileGeo.setAttribute('position', posAttr)
    tileGeo.setAttribute('normal', normalAttr)
    tileGeo.setAttribute('pavement', edgeAttr)
    tileGeo.setIndex(list)
    tileGeo.boundingBox = tileBounds.get(tk)
    tileGeo.boundingSphere = new T.Sphere()
    tileGeo.boundingBox.getBoundingSphere(tileGeo.boundingSphere)
    mesh(tileGeo, mat, root).castShadow = false
  }
}

export function fraiteve(view, world, motor) {
  const root = group(motor.group)
  root.name = 'Piazzale Fraiteve'
  paving(root, view.terrain, world.snow, motor.centre)
  const H = view.terrain.height
  const stone = new Batch()
  const lights = new Batch()
  const brass = 0xb98846,
    dark = 0x202832,
    wine = 0x781f27
  const signPlates = []
  function face(p, yaw, height, words, width, color, ink, distance = 0.06) {
    const q = point(p, yaw, distance)
    signPlates.push({ text: words, bg: color, fg: ink, x: q[0], y: height, z: q[1], w: width, h: width * 0.19, yaw })
  }
  // The cinema is behind the retail frontage. Mark the public side on the
  // square separately from the auditorium visible from Via Piave.
  const { p, yaw } = cinema
  const y = H(...p)
  function trim(batch, color, u, h, depth, w, t, d) {
    const [x, z] = point(point(p, yaw, depth), yaw + Math.PI / 2, u)
    batch.box(color, x, y + h, z, w, t, d, 0, yaw)
  }
  trim(stone, dark, 0, 3.03, 1.08, 7.8, 0.34, 2.12)
  trim(stone, wine, 0, 3.44, 1.98, 7.76, 1.08, 0.32)
  trim(stone, 0xf2f5fa, 0, 4.02, 1.98, 7.92, 0.12, 0.42)
  for (const h of [2.94, 3.96]) {
    trim(stone, brass, 0, h, 2.16, 7.82, 0.056, 0.08)
    for (let b = -15; b <= 15; b++) trim(lights, 0xffdfa2, b * 0.245, h, 2.208, 0.065, 0.065, 0.06)
  }
  for (const u of [-3.75, 3.75]) {
    trim(stone, dark, u, 1.47, 0.49, 0.17, 3.45, 0.26)
    trim(stone, brass, u, 2.74, 1.05, 0.09, 0.1, 1.42)
  }
  face(p, yaw, y + 3.45, 'C I N E M A   F R A I T E V E', 4.85, '#761e27', '#ffedb9', 2.16)
  face([-23.82, 198.19], 0.63, H(-23.82, 198.19) + 3.5, 'CINEMA FRAITEVE', 5.4, '#761e27', '#ffedb9', 0.34)
  for (const [q, r, name] of walkingSigns) {
    const [x, z] = q,
      h = H(x, z)
    stone.box(dark, x, h + 1.04, z, 0.085, 2.68, 0.09, 0, r)
    stone.box(brass, x, h + 2.16, z, 2.42, 0.505, 0.09, 0, r)
    stone.box(0xf6f9ff, x, h + 2.44, z, 2.46, 0.07, 0.16, 0, r)
    face(q, r, h + 2.16, name, 2.35, '#14384a', '#fff6df')
    face(q, r + Math.PI, h + 2.16, 'CIT ROC   ↑', 2.35, '#14384a', '#fff6df')
  }
  const green = 0x1c5149
  for (const [x, z] of squareLamps) {
    const h = H(x, z)
    stone.line(green, x, h - 0.35, z, x, h + 0.78, z, 0.218, 0.124, 8)
    stone.line(green, x, h + 0.74, z, x, h + 4.14, z, 0.084, 0.053, 8)
    for (const side of [-1, 1]) {
      const u = side * 0.83,
        v = side * 0.54
      stone.line(green, x, h + 3.69, z, x + u * 0.57, h + 4.25, z + v * 0.57, 0.045)
      stone.line(green, x + u * 0.55, h + 4.25, z + v * 0.55, x + u, h + 4.01, z + v, 0.044)
      stone.line(green, x + u, h + 4.03, z + v, x + u, h + 3.81, z + v, 0.061)
      stone.line(green, x + u, h + 3.85, z + v, x + u, h + 3.58, z + v, 0.083, 0.31, 12)
      stone.line(0xeff5fa, x + u, h + 3.89, z + v, x + u, h + 3.665, z + v, 0.093, 0.29, 12)
      lights.ball(0xffe6b6, x + u, h + 3.573, z + v, 0.247, 0.09, 0.247)
    }
  }
  signBatch(root, signPlates, T.DoubleSide)
  stone.bake(root)
  const bulbs = mesh(lights.geom(), new T.MeshBasicMaterial({ vertexColors: true }), root)
  bulbs.castShadow = false
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    o.matrixAutoUpdate = false
  })
  return (p) => {
    root.visible = Math.hypot(p[0], p[1] - 240) < 585
  }
}
