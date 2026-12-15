import { texture, positionWorld, vec3, attribute } from 'three/tsl'
import { buildCar } from './vehicle.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { village, ticketDetails, terrace } from './architecture.js'
import * as T from 'three/webgpu'
import { V, Batch, group, mesh, solid, clamp, mix, random, disposeGroup } from './geometry.js'
import { distance, point, bearing, prepare, at, nearest, smoothRoad } from './routes.js'
import { person } from './people.js'

const timber = 0x844523,
  wood = 0x583424,
  white = 0xfafaff,
  metal = 0x435364,
  glass = 0x244463,
  red = 0xdb3014,
  yellow = 0xffb214,
  navy = 0x112638
function lodge(w, d, f, detail, seed) {
  const b = new Batch(),
    rng = random(seed),
    h = f * 3.12,
    facade = [0xf3d3a5, 0xd8b395, 0xcaab8b, 0xc78255, 0xfbe0bb][seed % 5]
  b.box(facade, 0, h * 0.5 - 2, 0, w, h + 4, d).box(0x81776b, 0, -0.53, 0, w + 0.13, 3.4, d + 0.15)
  const pitched = f < 5
  if (pitched) {
    for (const s of [-1, 1]) {
      const x = s * w * 0.262
      b.box(wood, x, h + 0.057 * w, 0, w * 0.56 + 0.6, 0.41, d + 1.6, 0, 0, -s * 0.28)
      b.box(white, x, h + 0.057 * w + 0.31, 0, w * 0.56 + 0.62, 0.34, d + 1.64, 0, 0, -s * 0.28)
      b.box(timber, 0, h - 0.3, d * 0.5 * s, w, 0.68, 0.16)
    }
    for (let j = 0; j < 6; j++) b.box(wood, 0, h + j * w * 0.022, 0, w * (1 - j / 7), w * 0.023, d)
  } else b.box(white, 0, h, 0, w + 0.6, 0.56, d + 0.6)
  b.box(0x85685a, w * 0.28, h + 0.52, -d * 0.29, 0.84, 2.7, 0.82).box(
    white,
    w * 0.28,
    h + 1.91,
    -d * 0.29,
    1.06,
    0.23,
    1.06,
  )
  for (let k = 0; k < (detail ? 4 : 2); k++) {
    const s = k % 2 ? 1 : -1,
      a = k >= 2 ? 1 : 0,
      W = a ? d : w,
      D = a ? w : d
    function panel(c, x, y, z, u, v, t) {
      b.box(c, a ? z * s : x, y, a ? x : z * s, a ? t : u, v, a ? u : t)
    }
    const count = Math.max(1, Math.floor(W / 3.4))
    for (let i = 0; i < f; i++) {
      const y = 1.64 + i * 3.1
      if (!detail) {
        panel(i === 0 ? timber : glass, 0, y, D * 0.5 + 0.02, W * 0.88, 1.18, 0.09)
        continue
      }
      for (let j = 0; j < count; j++) {
        const x = ((j + 0.5) / count - 0.5) * W
        panel(wood, x, y, D * 0.5 + 0.025, 1.85, 1.88, 0.16)
        panel(rng() < 0.19 ? 0xffb858 : glass, x, y, D * 0.5 + 0.135, 1.58, 1.56, 0.09)
        panel(timber, x, y, D * 0.5 + 0.2, 0.09, 1.57, 0.1)
        panel(white, x, y - 0.88, D * 0.5 + 0.22, 2, 0.13, 0.34)
        if (f < 5) for (let m of [-1, 1]) panel(timber, x + 1.15 * m, y, D * 0.5 + 0.11, 0.4, 1.83, 0.14)
      }
      if (i && k < 2) {
        panel(wood, 0, y - 1.44, D * 0.5 + 0.5, W + 0.2, 0.21, 1.21)
        panel(white, 0, y - 0.43, D * 0.5 + 1.15, W, 0.11, 0.17)
        panel(timber, 0, y - 0.54, D * 0.5 + 1.15, W, 0.16, 0.14)
        for (let j = 0; j < W * 2; j++) panel(timber, j / 2 - W / 2, y - 0.92, D * 0.5 + 1.15, 0.154, 0.93, 0.133)
      }
    }
  }
  return b.geom()
}
function tower(x, z, h, c) {
  const b = new Batch(),
    rng = random(521)
  b.line(c, x, h - 5, z, x, h + 34, z, 13, 13, 84)
  for (let j = 0; j < 10; j++) {
    const y = h + j * 3.24 + 2
    b.line(wood, x, y - 1.45, z, x, y - 1.39, z, 13.055, 13.055, 84)
    for (let i = 0; i < 28; i++) {
      const r = (i * Math.PI) / 14
      function panel(col, dy, depth, w, height) {
        b.box(col, x + Math.sin(r) * depth, y + dy, z + Math.cos(r) * depth, w, height, 0.11, 0, r)
      }
      panel(0x372e32, 0, 13, 1.62, 1.99)
      panel(rng() < 0.093 ? 0xffc378 : 0x415973, 0, 13.066, 1.42, 1.81)
      panel(0x8093a8, 0.64, 13.08, 1.43, 0.46)
      panel(metal, 0, 13.1, 0.093, 1.84)
      panel(white, -0.93, 13.17, 1.79, 0.129)
    }
  }
  b.line(metal, x, h + 33.75, z, x, h + 34.15, z, 13.7, 13.7, 64)
  b.line(white, x, h + 34.15, z, x, h + 34.54, z, 13.8, 13.8, 64)
  b.line(metal, x, h + 34.54, z, x, h + 36, z, 9, 9, 48)
  b.line(white, x, h + 36, z, x, h + 36.5, z, 9.4, 9.4, 48)
  for (let i = 0; i < 56; i++) {
    const r = (i * Math.PI) / 28,
      X = x + Math.sin(r) * 12.7,
      Z = z + Math.cos(r) * 12.7
    b.line(metal, X, h + 34.53, Z, X, h + 35.52, Z, 0.059)
    b.box(metal, X, h + 35.52, Z, 1.46, 0.11, 0.12, 0, r)
  }
  return b.geom()
}
function chair(kind) {
  const b = new Batch()
  const pod = /gondola|cable_car|mixed_lift/.test(kind)
  if (pod) {
    const color = kind === 'cable_car' ? red : kind === 'mixed_lift' ? 0x124378 : 0x253d56
    b.add(new RoundedBoxGeometry(2.62, 2.18, 1.97, 2, 0.26), color, 0, 0.76, 0)
    b.add(new RoundedBoxGeometry(2.654, 1.46, 1.995, 2, 0.205), glass, 0, 0.923, 0)
    b.add(new RoundedBoxGeometry(2.681, 0.165, 1.979, 2, 0.065), red, 0, 0.16, 0)
    b.add(new RoundedBoxGeometry(2.53, 0.132, 1.87, 2, 0.065), white, 0, 1.863, 0)
    for (let s of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        b.box(navy, i * 0.919, 0.944, s * 0.998, 0.064, 1.45, 0.031)
        b.box(navy, s * 1.328, 0.941, i * 0.667, 0.034, 1.48, 0.059)
      }
      b.box(0x6785a4, 0, 1.354, s * 1.001, 2.22, 0.093, 0.022)
      b.box(0x6785a4, s * 1.334, 1.354, 0, 0.025, 0.093, 1.61)
      b.box(0xd7e4f4, 0, -0.105, s * 0.989, 1.59, 0.059, 0.024)
    }

    b.line(metal, 0, 1.85, 0, 0, 3.9, 0, 0.092)
  } else if (/chair/.test(kind)) {
    b.box(navy, 0, 0.48, -0.08, 3, 0.13, 0.68).box(0x31526a, 0, 0.86, -0.399, 3, 0.73, 0.115, -0.12)
    for (let i = -2; i <= 2; i++) {
      b.box(0x24455b, i * 0.59, 0.549, -0.03, 0.565, 0.077, 0.564)
      b.box(0x213348, i * 0.59, 0.89, -0.31, 0.551, 0.56, 0.131, -0.12)
      b.box(red, i * 0.59, 1.155, -0.28, 0.54, 0.064, 0.128, -0.12)
      b.line(metal, i * 0.59, 0.97, 0.44, i * 0.59, 0.985, 0.517, 0.029)
    }
    b.line(navy, -1.29, 0.955, 0.44, 1.29, 0.955, 0.44, 0.047)
    b.line(metal, 0, 3.91, -0.26, 0, 3.85, 0.25, 0.107)
    for (let j of [-0.25, 0.25]) b.line(navy, -0.155, 3.97, j, 0.155, 3.97, j, 0.124)
    for (const s of [-1, 1]) {
      b.line(metal, s * 1.5, 0.41, -0.08, s * 1.5, 1.95, -0.08, 0.057)
      b.line(metal, s * 1.5, 1.95, -0.08, 0, 2.5, 0, 0.057)
    }
    b.line(metal, 0, 2.5, 0, 0, 3.9, 0, 0.07).line(metal, -1.47, 0.96, 0.44, 1.47, 0.96, 0.44, 0.044)
    for (const s of [-1, 1]) b.line(metal, s * 1.5, 0.96, 0.44, s * 1.5, 0.96, -0.08, 0.044)
  } else b.line(metal, 0, 3.9, 0, 0, 0.65, 0, 0.028).line(red, -0.34, 0.65, 0, 0.34, 0.65, 0, 0.058)
  b.box(metal, 0, 3.9, 0, 0.18, 0.17, 0.68)
  const g = b.geom()
  if (kind === 'cable_car') g.scale(1.12, 1, 2.14)
  g.userData.shared = true
  return g
}
export function ribbon(line, width, material, height, step = 4, lift = 0.07) {
  if (!line.s) prepare(line)
  const pos = [],
    idx = [],
    stripe = [],
    n = Math.ceil(line.len / step),
    cols = Math.ceil(width / 3.5) + 1
  for (let i = 0; i <= n; i++) {
    const d = (line.len * i) / n,
      p = at(line, d),
      a = bearing(at(line, d - 7), at(line, d + 7))
    for (let j = 0; j < cols; j++) {
      const v = width * (j / (cols - 1) - 0.5),
        [x, z] = point(p, a + Math.PI / 2, v)
      pos.push(x, height(x, z) + lift, z)
      stripe.push(v)
      const k = i * cols + j
      if (i && j) idx.push(k - cols - 1, k - 1, k - cols, k - cols, k - 1, k)
    }
  }
  const g = new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('stripe', new T.Float32BufferAttribute(stripe, 1))
  g.computeVertexNormals()
  const m = mesh(g, material)
  m.castShadow = false
  return m
}
export function scenery(view, a) {
  const {
    scene,
    terrain: { height: H, surface },
  } = view
  const hut = group(scene),
    counter = group(scene),
    buildings = group(scene),
    nearby = group(scene)
  for (const [x, z, c] of a.towers) mesh(tower(x, z, H(x, z), c), solid, scene)
  const road = prepare({ p: smoothRoad(a.road) }),
    vehicle = buildCar(scene)
  const runMat = new T.MeshLambertNodeMaterial({ side: T.DoubleSide })
  const noise = new T.TextureLoader().load('./grain.png')
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  const slush = texture(noise, positionWorld.xz.div(35))
  const st = attribute('stripe', 'float').abs(),
    shoulder = st.add(slush.g.mul(0.73)).smoothstep(3.71, 4.86)
  const grooves = st.sub(2).abs().sub(0.73).abs().smoothstep(0.02, 0.45)
  const gravel = texture(noise, positionWorld.xz.div(4.5)).g
  runMat.colorNode = vec3(0.096, 0.109, 0.134)
    .mul(slush.r.add(0.51))
    .mul(gravel.mul(0.58).add(grooves.mul(0.52)).add(0.48))
    .add(shoulder.mul(0.77))
  scene.add(ribbon(road, 9, runMat, H, 2, 0.161))
  const markings = new Batch()
  for (let s = 0; s < road.len; s += 12) {
    const [x, z] = at(road, s),
      [X, Z] = at(road, s + 4)
    markings.line(white, x, H(x, z) + 0.192, z, X, H(X, Z) + 0.192, Z, 0.067)
  }
  markings.bake(scene)
  const edgePosts = new Batch()
  for (let d = 0; d < road.len; d += 35) {
    const r = bearing(at(road, d), at(road, d + 2))
    for (const s of [-1, 1]) {
      const [x, z] = point(at(road, d), r + 1.57, 5.13 * s),
        y = H(x, z)
      edgePosts.box(white, x, y + 0.44, z, 0.108, 1.12, 0.136, 0, r)
      edgePosts.box(navy, x, y + 0.875, z, 0.115, 0.236, 0.143, 0, r)
      edgePosts.box(red, x, y + 0.875, z, 0.083, 0.1, 0.152, 0, r)
    }
  }
  edgePosts.bake(scene)
  const solids = []
  let bx = Infinity,
    bz = Infinity
  function town([x, z]) {
    if (Math.hypot(x - bx, z - bz) < 146) return
    bx = x
    bz = z
    disposeGroup(buildings)
    solids.length = 0
    solids.push(...office.obstacles)
    const b = village()
    for (let i = 0; i < a.houses.length; i++) {
      const [X, Z, w, d, r, f] = a.houses[i],
        dist = Math.hypot(x - X, z - Z)
      if (
        dist > 1800 ||
        Math.hypot(X - counter.position.x, Z - counter.position.z) < w * 0.58 + 6 ||
        Math.hypot(X - hut.position.x, Z - hut.position.z) < w * 0.58 + 9
      )
        continue
      const h = H(X, Z)
      if (dist < 235) solids.push(a.houses[i])
      if (dist > 185) b.add(X, Z, h, w, d, r, f, i)
      else mesh(lodge(w, d, f, true, i), solid, buildings, X, h, Z).rotation.y = r
    }
    b.finish(buildings)
  }
  const office = ticketDetails(counter)
  mesh(lodge(12, 8, 2, true, 8), solid, hut, 0, -0.2, -7.58)
  const dine = terrace(hut)
  function locate(obj, p, angle, dist) {
    const q = point(p, angle, dist)
    obj.position.set(q[0], H(...q), q[1])
    obj.rotation.y = angle + Math.PI
  }
  function base(p, angle, fr) {
    // Leave the approach to the counter open, with the ski rack to the left.
    locate(counter, point(p, angle + Math.PI / 2, 2.86), angle, 6.85)
    counter.rotation.y -= 0.115
    function ground(u, v) {
      const q = counter.localToWorld(V(u, 0, v))
      return H(q.x, q.z)
    }
    counter.position.y = ground(0, 1.5)
    office.place(fr, (x, z) => ground(x, z) - counter.position.y)
    bx = Infinity
    locate(vehicle, p, angle - 1.15, 6)
    const { x, z } = vehicle.position,
      r = angle - 1.15 + Math.PI,
      sample = (a) => H(...point([x, z], a, 1)),
      slope = (a) => Math.atan((sample(a) - sample(a + Math.PI)) / 2)
    vehicle.rotation.set(-slope(r), r, slope(r + Math.PI / 2), 'YXZ')
  }
  const cabins = {},
    liftGroup = group(scene)
  let carriers = [],
    lx = Infinity,
    lz = Infinity
  for (const l of a.lifts) {
    prepare(l)
    l.surface = /drag|bar|platter|rope|magic/.test(l.type)
    l.carpet = l.type === 'magic_carpet'
    l.spans = Math.ceil(l.len / 84)
    l.nodes = Array.from({ length: l.spans + 1 }, (_, i) => {
      const d = (l.len * i) / l.spans,
        p = at(l, d)
      const low = l.surface
      return H(...p) + (i === 0 || i === l.spans ? 4.4 : low ? 5.5 : 12.5)
    })
    cabins[l.type] ??= chair(l.type)
  }
  function cable(l, s, side = 1) {
    const f = clamp(s / l.len) * l.spans,
      i = Math.min(l.spans - 1, Math.floor(f)),
      t = f - i
    const yaw = bearing(at(l, s - 8), at(l, s + 8))
    const [x, z] = point(at(l, s), yaw + Math.PI / 2, l.carpet ? 0 : 2 * side)
    if (l.surface) return { x, z, y: H(x, z) + (l.carpet ? 0.27 : 0.117), yaw }
    return {
      x,
      z,
      y: Math.max(H(x, z) + 0.23, mix(l.nodes[i], l.nodes[i + 1], t) - 3.9 - 4 * t * (1 - t) * 0.8),
      yaw,
    }
  }
  const playerCabin = group(scene)
  const riders = [-1, 1].map((s, i) => {
    const rider = person('seat', i ? 2 : 1)
    rider.root.position.x = s * 0.64
    for (const k of [-1, 1]) {
      const ski = new Batch()
      ski
        .box(i ? red : yellow, k * 0.163, -0.005, 0.47, 0.115, 0.054, 1.52)
        .box(navy, k * 0.163, 0.036, 1.282, 0.115, 0.047, 0.149, -0.45)
      ski.bake(rider.root)
    }
    scene.add(rider.root)
    return rider
  })
  function lifts(p, time, ride) {
    const [x, z] = p
    if (Math.hypot(x - lx, z - lz) > 130) {
      disposeGroup(liftGroup)
      carriers = []
      lx = x
      lz = z
      const b = new Batch()
      for (const l of a.lifts) {
        const n = nearest(l, p)
        if (n.d > 720) continue
        if (l.carpet) {
          liftGroup.add(ribbon(l, 2.5, runMat, H, 1.75, 0.257))
          for (let j = 0; j < l.len; j += 2) {
            const r = bearing(at(l, j), at(l, j + 2))
            for (const s of [-1, 1]) {
              const [X, Z] = point(at(l, j), r + 1.57, 1.17 * s)
              const [u, v] = point(at(l, j + 2), r + 1.57, 1.17 * s)
              b.line(red, X, H(X, Z) + 0.29, Z, u, H(u, v) + 0.29, v, 0.12, 0.12, 6)
            }
          }
          continue
        }
        for (let i = 0; i <= l.spans; i++) {
          const d = (l.len * i) / l.spans,
            q = at(l, d),
            h = l.nodes[i],
            a = bearing(at(l, d - 4), at(l, d + 4))
          if (distance(p, q) > 880) continue
          const [u, v] = q
          b.line(metal, u, H(...q) - 1, v, u, h, v, 0.48, 0.27)
          b.box(metal, u, h - 0.16, v, 5, 0.36, 0.46, 0, a)
          if (!i || i === l.spans)
            b.box(red, u, h + 0.13, v, 6.7, 1.26, 7, 0, a).box(white, u, h + 0.87, v, 6.8, 0.31, 7.2, 0, a)
          for (const s of [-1, 1]) {
            const [m, k] = point(q, a + Math.PI / 2, 2 * s)
            b.box(navy, m, h - 0.14, k, 0.35, 0.3, 2.24, 0, a)
            if (i === l.spans) continue
            for (let j = 0; j < 6; j++) {
              const A = cable(l, d + ((l.len / l.spans) * j) / 6, s),
                B = cable(l, d + ((l.len / l.spans) * (j + 1)) / 6, s)
              b.line(navy, A.x, A.y + 3.9, A.z, B.x, B.y + 3.9, B.z, 0.049, 0.049, 5)
            }
          }
        }
        for (let i = 0; i < (l.type === 'cable_car' ? 1 : Math.ceil(l.len / 61)); i++)
          for (let s of [-1, 1]) {
            const m = mesh(cabins[l.type], solid, liftGroup)
            carriers.push({ l, m, s, d: i * 61 })
          }
      }
      if (b.i.length) b.bake(liftGroup)
    }
    for (const { l, m, s, d } of carriers) {
      const travel = (d + time * 5) % l.len,
        j = s === 1 ? travel : l.len - travel,
        q = cable(l, j, s)
      m.visible = Math.hypot(q.x - x, q.z - z) < 690 && !(ride?.l === l && s === 1 && Math.abs(j - ride.s) < 15)
      m.position.set(q.x, q.y, q.z)
      m.rotation.y = q.yaw + (s === 1 ? 0 : Math.PI)
    }
    playerCabin.visible = !!ride && !ride.l.carpet
    for (const [i, rider] of riders.entries()) {
      rider.root.visible = ride?.l.type === 'chair_lift'
      if (rider.root.visible) {
        const q = cable(ride.l, ride.s)
        const [x, z] = point([q.x, q.z], q.yaw + Math.PI / 2, i ? 0.64 : -0.64)
        rider.root.scale.setScalar(i ? 0.803 : 1.04)
        rider.root.position.set(x, q.y + (i ? 0.112 : -0.018), z)
        rider.root.rotation.y = q.yaw
        rider.pose(0, time * 2.2 + i * 17, 0.25, Math.max(0, Math.sin(time * 0.82 + i * 3.17)) ** 2)
      }
    }
    if (ride && !ride.l.carpet) {
      if (playerCabin.children[0]?.geometry !== cabins[ride.l.type]) {
        playerCabin.clear()
        mesh(cabins[ride.l.type], solid, playerCabin)
      }
      const q = cable(ride.l, ride.s)
      playerCabin.position.set(q.x, q.y, q.z)
      playerCabin.rotation.y = q.yaw
    }
  }
  let rx = Infinity,
    rz = Infinity
  function tracks(p) {
    if (Math.hypot(p[0] - rx, p[1] - rz) < 100) return
    ;[rx, rz] = p
    disposeGroup(nearby)
    const b = new Batch()
    for (const r of a.runs) {
      const { d, s } = nearest(r, p)
      if (d > 375) continue
      const low = Math.max(0, s - 415),
        high = Math.min(r.len, s + 415)
      const path = [at(r, low), ...r.p.filter((_, i) => r.s[i] > low && r.s[i] < high), at(r, high)]
      nearby.add(ribbon({ p: path }, r.width, surface, H))
      for (let j = Math.ceil(low / 52) * 52; j < high; j += 52) {
        const rot = bearing(at(r, j - 8), at(r, j + 8))
        for (const sign of [-1, 1]) {
          const [x, z] = point(at(r, j), rot + Math.PI / 2, r.width * 0.5 * sign),
            y = H(x, z),
            c = [0x197945, 0x177dcc, red, navy, yellow][r.diff]
          b.line(c, x, y - 0.46, z, x, y + 2.1, z, 0.052).line(white, x, y + 1.61, z, x, y + 1.89, z, 0.059)
          if (sign === 1 || j % 104 === 0) b.line(c, x, y - 0.15, z, x, y + 1, z, 0.17)
        }
      }
    }
    if (b.i.length) b.bake(nearby)
  }
  function update(p, time, ride, mode) {
    const officeDistance = Math.hypot(p[0] - counter.position.x, p[1] - counter.position.z)
    counter.visible = officeDistance < 265
    if (officeDistance < 65) office.animate(time)
    hut.visible = mode === 'meal' || Math.hypot(p[0] - hut.position.x, p[1] - hut.position.z) < 185
    if (mode === 'drive') vehicle.visible = true
    town(p)
    lifts(p, time, ride)
    tracks(p)
  }
  return { update, solids, dine, base, cable, road, vehicle, counter, hut, locate }
}
