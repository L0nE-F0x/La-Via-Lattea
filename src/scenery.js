import { piazza } from './piazza.js'
import { addChurch } from './church.js'
import { townMask } from './quarter.js'
import { texture, positionWorld, vec3, attribute } from 'three/tsl'
import { buildCar } from './vehicle.js'
import { baitaShell } from './lodges.js'
import { village, ticketDetails, terrace } from './architecture.js'
import * as T from 'three/webgpu'
import { V, Batch, group, mesh, solid, random, disposeGroup } from './geometry.js'
import { point, bearing, distance, prepare, at, nearest, smoothRoad, widthAt } from './routes.js'
import { liftScene } from './lifts.js'
import { liftLines } from './lift-lines.js'

const wood = 0x583424,
  white = 0xfafaff,
  metal = 0x435364,
  red = 0xdb3014,
  yellow = 0xffb214,
  navy = 0x112638
function tower(x, z, h, c, radius, floors) {
  const b = new Batch(),
    rng = random(521)
  b.line(c, x, h - 5, z, x, h + 34, z, 13, 13, 84)
  const height = 34 / floors
  for (let j = 0; j < floors; j++) {
    const y = h + (j + 0.5) * height
    b.line(wood, x, y - 0.45 * height, z, x, y - 0.42 * height, z, 13.055, 13.055, 84)
    for (let i = 0; i < 28; i++) {
      const r = (i * Math.PI) / 14
      function panel(col, dy, depth, w, height) {
        b.box(
          col,
          x + Math.sin(r) * depth,
          y + (dy * 10) / floors,
          z + Math.cos(r) * depth,
          w,
          (height * 10) / floors,
          0.11,
          0,
          r,
        )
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
  const model = b.geom()
  model.translate(-x, -h, -z)
  model.scale(radius / 13, (floors * 3.05) / 34, radius / 13)
  model.translate(x, h, z)
  return model
}
export function ribbon(line, width, material, height, step = 1.75, lift = 0.07, start = 0, end) {
  if (!line.s) prepare(line)
  end ??= line.len
  const pos = [],
    idx = [],
    stripe = [],
    trailS = [],
    pisteEdge = [],
    n = Math.max(1, Math.ceil((end - start) / step)),
    widest = line.widths ? Math.max(...line.widths) : width,
    cols = Math.ceil(widest / 1.75) + 1
  for (let i = 0; i <= n; i++) {
    const d = start + ((end - start) * i) / n,
      span = line.widths ? widthAt(line, d) : width,
      p = at(line, d),
      a = bearing(at(line, d - 7), at(line, d + 7))
    for (let j = 0; j < cols; j++) {
      const v = span * (j / (cols - 1) - 0.5),
        [x, z] = point(p, a + Math.PI / 2, v)
      pos.push(x, height(x, z) + lift, z)
      stripe.push(v)
      trailS.push(d)
      pisteEdge.push(span * 0.5 - Math.abs(v))
      const k = i * cols + j
      if (i && j) idx.push(k - cols - 1, k - 1, k - cols, k - cols, k - 1, k)
    }
  }
  const g = new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('stripe', new T.Float32BufferAttribute(stripe, 1))
  g.setAttribute('trailS', new T.Float32BufferAttribute(trailS, 1))
  g.setAttribute('pisteEdge', new T.Float32BufferAttribute(pisteEdge, 1))
  g.computeVertexNormals()
  const m = mesh(g, material)
  m.castShadow = false
  return m
}
const trailColors = [0x197945, 0x177dcc, red, navy, yellow]

// All of the route numbers share one atlas and one draw call. Long names
// stay on the map instead of being squeezed onto a half-metre disc.
function pisteDiscs(runs) {
  const key = (r) => r.diff + '/' + r.name
  const labels = new Map()
  for (const r of runs) {
    if (r.name === 'Link' || !/^\S{1,10}( \S{1,10})?$/.test(r.name)) continue
    if (!labels.has(key(r))) labels.set(key(r), r)
  }
  const n = Math.ceil(Math.sqrt(labels.size))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n * 96
  const ctx = canvas.getContext('2d')
  const tiles = new Map()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const [id, r] of labels) {
    const col = tiles.size % n,
      row = Math.floor(tiles.size / n)
    tiles.set(id, [col, row])
    ctx.setTransform(1, 0, 0, 1, col * 96 + 48, row * 96 + 48)
    ctx.fillStyle = '#' + trailColors[r.diff].toString(16).padStart(6, '0')
    ctx.fillRect(-48, -48, 96, 96)
    ctx.lineWidth = 3
    ctx.strokeStyle = ctx.fillStyle = 'white'
    ctx.beginPath()
    ctx.arc(0, 0, 41, 0, Math.PI * 2)
    ctx.stroke()
    const [name, suffix] = r.name.toUpperCase().split(' ')
    ctx.font = '700 ' + (name.length > 4 ? 19 : suffix ? 39 : 57) + 'px "Barlow Condensed",sans-serif'
    ctx.fillText(name, 0, suffix ? -8 : 0, 65)
    if (suffix) {
      ctx.font = '700 17px "Barlow Condensed",sans-serif'
      ctx.fillText(suffix, 0, 18, 54)
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  const material = new T.MeshLambertMaterial({ map })
  const disc = new T.CircleGeometry(0.312, 24)
  const axis = V(0, 1, 0)
  function add(b, faces, uv, r, x, y, z, yaw) {
    const tile = tiles.get(key(r))
    if (!tile) return
    const u = Math.sin(yaw),
      v = Math.cos(yaw)
    b.line(0x677689, x + u * 0.031, y, z + v * 0.031, x + u * 0.089, y, z + v * 0.089, 0.32, 0.32, 24)
    faces.add(
      disc,
      white,
      x + u * 0.096,
      y,
      z + v * 0.096,
      1,
      1,
      1,
      new T.Quaternion().setFromAxisAngle(axis, yaw),
    )
    const coords = disc.attributes.uv
    for (let i = 0; i < coords.count; i++)
      uv.push((tile[0] + coords.getX(i)) / n, 1 - (tile[1] + 1 - coords.getY(i)) / n)
  }
  return { material, add }
}

export function scenery(view, a, snow) {
  const {
    scene,
    terrain: { height: H, surface },
  } = view
  const hut = group(scene),
    counter = group(scene),
    buildings = group(scene),
    nearby = group(scene)
  const townCenter = piazza(scene, a.quarter, H)
  const inTown = townMask(a.quarter)
  addChurch(scene, H).catch((error) => console.warn('Sant’Edoardo model failed to load', error))
  for (const [x, z, c, radius, floors] of a.towers)
    mesh(tower(x, z, H(x, z), c, radius, floors), solid, scene)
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
  const solids = [],
    lanes = [],
    barriers = []
  const lines = liftLines(a, H)
  // The Sestriere outlines include wider slopes than the woodland mask.
  const onPiste = (x, z) => x > -470 && x < 1370 && z > 80 && z < 1600 && snow?.contains(x, z)
  view.terrain.liftClear = (x, z) =>
    lines.liftClear(x, z) ||
    inTown(x, z) ||
    onPiste(x, z) ||
    (Math.abs(x - hut.position.x) < 14 && Math.abs(z - hut.position.z) < 14) ||
    (Math.abs(x - counter.position.x) < 10 && Math.abs(z - counter.position.z) < 10)
  function refreshTown() {
    bx = Infinity
  }
  let bx = Infinity,
    bz = Infinity
  const houses = village(buildings)
  function town([x, z]) {
    if (Math.hypot(x - bx, z - bz) < 146) return
    bx = x
    bz = z
    townCenter([x, z])
    houses.begin()
    solids.length = lanes.length = barriers.length = 0
    for (const st of lines.stations)
      if (Math.hypot(x - st.center[0], z - st.center[1]) < 240) {
        lanes.push(...st.blocks)
        if (!st.l.surface) barriers.push(...st.blocks.slice(0, -1))
      }
    solids.push(...office.obstacles)
    for (const box of lines.footprints)
      if (Math.hypot(x - box[0], z - box[1]) < 225 + Math.hypot(box[2], box[3]) / 2) solids.push(box)
    for (let i = 0; i < lines.buildings.length; i++) {
      const [X, Z, w, d, r, f] = lines.buildings[i],
        dist = Math.hypot(x - X, z - Z)
      if (
        dist > 1800 ||
        Math.hypot(X - counter.position.x, Z - counter.position.z) < w * 0.58 + 6 ||
        Math.hypot(X - hut.position.x, Z - hut.position.z) < w * 0.58 + 9
      )
        continue
      const h = H(X, Z)
      if (dist < 235) solids.push(lines.buildings[i])
      houses.add(X, Z, h, w, d, r, f, i, dist <= 185)
    }
    houses.finish()
  }
  const office = ticketDetails(counter)
  mesh(baitaShell(), solid, hut, 0, -0.2, -7.58)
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
  const cable = lines.cable
  const traffic = {}
  const lifts = liftScene(scene, a, H, ribbon, cable, traffic)
  const discs = pisteDiscs(a.runs)
  let rx = Infinity,
    rz = Infinity
  function tracks(p) {
    if (Math.hypot(p[0] - rx, p[1] - rz) < 100) return
    ;[rx, rz] = p
    disposeGroup(nearby)
    const b = new Batch()
    const faces = new Batch(),
      uv = []
    for (const r of a.runs) {
      if (r.diff === 4) continue
      const { d, s } = nearest(r, p)
      if (d > 375) continue
      const low = Math.max(0, s - 415),
        high = Math.min(r.len, s + 415)
      // Clip the mesh only. Keep tangents, widths and groomer marks in the
      // full run's distance coordinates as the player moves down the hill.
      nearby.add(ribbon(r, r.width, surface, H, 1.75, 0.07, low, high))
      for (let j = Math.ceil(low / 52) * 52; j < high; j += 52) {
        const rot = bearing(at(r, j - 7), at(r, j + 7)),
          halfWidth = widthAt(r, j) * 0.5
        for (const sign of [-1, 1]) {
          const [x, z] = point(at(r, j), rot + Math.PI / 2, halfWidth * sign),
            y = H(x, z),
            c = trailColors[r.diff]
          // A verge on one route can be mid-run on the next at a junction.
          if (snow?.contains(x, z, 1)) continue
          if (lines.stations.some((st) => distance(st.center, [x, z]) < 11 || distance(st.lane, [x, z]) < 7))
            continue
          b.line(c, x, y - 0.46, z, x, y + 2.1, z, 0.052).line(white, x, y + 1.61, z, x, y + 1.89, z, 0.059)
          if (sign === 1 || j % 104 === 0) b.line(c, x, y - 0.15, z, x, y + 1, z, 0.17)
          if (j % 156 === 52 && sign === (j % 312 === 52 ? 1 : -1))
            discs.add(b, faces, uv, r, x, y + 2.13, z, rot + Math.PI + sign * 0.31)
        }
      }
    }
    if (b.i.length) b.bake(nearby)
    if (uv.length) {
      const geometry = faces.geom()
      geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      mesh(geometry, discs.material, nearby).castShadow = false
    }
  }
  function update(p, time, ride, mode, clock, queue) {
    const officeDistance = Math.hypot(p[0] - counter.position.x, p[1] - counter.position.z)
    counter.visible = officeDistance < 265
    if (officeDistance < 65) office.animate(time)
    hut.visible = mode === 'meal' || Math.hypot(p[0] - hut.position.x, p[1] - hut.position.z) < 185
    if (mode === 'drive') vehicle.visible = true
    town(p)
    lifts(p, clock, queue)
    tracks(p)
  }
  return {
    update,
    solids,
    lanes,
    barriers,
    stations: lines.stations,
    traffic,
    buildings: lines.buildings,
    footprints: lines.footprints,
    laneBoxes: lines.lanes,
    dine,
    base,
    cable,
    road,
    vehicle,
    counter,
    hut,
    locate,
    refreshTown,
    landing: lines.landing,
    start: lines.start,
  }
}
