import { atKiosk, districtPlan } from './town-massing.js'
import { agnelli } from './agnelli.js'
import { riverCrossings } from './town-bridges.js'
import { townObjects } from './town-objects.js'
import { townBlocks } from './town-blocks.js'
import { asphalt, equipment } from './surface-detail.js'
import { loadModel } from './resort-models.js'
import { pisteSigns } from './piste-signs.js'
import { pisteThickness } from './snow-surface.js'
import { parkSite } from './park-shape.js'
import { entrances, approachMask } from './entrances.js'
import { storefronts } from './storefronts.js'
import { piazza } from './piazza.js'
import { addChurch } from './church.js'
import { townMask } from './quarter.js'
import {
  texture,
  mix,
  smoothstep,
  positionWorld,
  vec3,
  attribute,
  bool,
  interleavedGradientNoise,
  screenCoordinate,
  positionView,
} from 'three/tsl'
import { fitDoor, parkCar, placeOffice, villageSurface } from './base-ground.js'
import { villageSnow } from './village-snow.js'
import { tunnelDepth, tunnels } from './road.js'
import { roadTunnels } from './road-tunnels.js'
import { buildCar } from './vehicle.js'
import { baitaShell } from './lodges.js'
import { townDetail } from './facades.js'
import { village, ticketDetails, terrace } from './architecture.js'
import { streetMap, sources } from './village-spill.js'
import * as T from 'three/webgpu'
import { V, Batch, group, mesh, solid, disposeGroup } from './geometry.js'
import { point, bearing, distance, prepare, at, nearest, widthAt } from './routes.js'
import { liftScene } from './lifts.js'
import { liftLines } from './lift-lines.js'
import { releaseAfterUpload } from './texture-memory.js'

const white = 0xfafaff,
  red = 0xdb3014,
  yellow = 0xffb214,
  navy = 0x112638
export function ribbon(line, width, material, height, step = 1.75, lift = pisteThickness, start = 0, end) {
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
  const tiles = new Map()
  for (const [id] of labels) {
    const col = tiles.size % n,
      row = Math.floor(tiles.size / n)
    tiles.set(id, [col, row])
  }
  const canvas = document.createElement('canvas')
  function paintDiscs(target) {
    target.width = target.height = n * 96
    const ctx = target.getContext('2d')
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const [id, r] of labels) {
      const [col, row] = tiles.get(id)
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
  }
  paintDiscs(canvas)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  releaseAfterUpload(map, (tex) => {
    paintDiscs(tex.image)
    tex.needsUpdate = true
  })
  const material = new T.MeshLambertNodeMaterial({ map })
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

export function scenery(view, a, snow, calm = () => false) {
  const {
    scene,
    terrain: { height: H, surface },
  } = view
  const hut = group(scene),
    counter = group(scene),
    buildings = group(scene),
    nearby = group(scene),
    ribbons = group(scene)
  nearby.updateMatrix()
  nearby.updateMatrixWorld(true)
  ribbons.updateMatrix()
  ribbons.updateMatrixWorld(true)
  nearby.matrixAutoUpdate = ribbons.matrixAutoUpdate = false
  const bays = []
  const lines = liftLines(a, H)
  const plan = districtPlan(view.terrain.towns, a.quarter, lines)
  const townCenter = piazza(scene, a.quarter, H, a.towers, bays, plan.original)
  const piazzale = agnelli(scene, plan, townCenter.fallback, view.terrain.nearStep >= 2)
  const inTown = townMask(a.quarter)
  addChurch(scene, H).catch((error) => console.warn('Sant’Edoardo model failed to load', error))
  const { road } = view.terrain,
    vehicle = buildCar(scene)
  const runMat = new T.MeshLambertNodeMaterial()
  const noise = view.terrain.grain
  const slush = texture(noise, positionWorld.xz.div(35))
  const st = attribute('stripe', 'float').abs(),
    shoulder = st.add(slush.g.mul(0.73)).smoothstep(3.71, 4.86)
  const grooves = st.sub(2).abs().sub(0.73).abs().smoothstep(0.02, 0.45)
  const gravel = texture(noise, positionWorld.xz.div(4.5)).g
  const station = attribute('trailS', 'float')
  const inside = ([a, b]) => station.sub(a).min(station.negate().add(b)).smoothstep(-2, 6)
  const covered = inside(tunnels[0]).max(inside(tunnels[1]))
  const lane = vec3(0.096, 0.109, 0.134)
    .mul(slush.r.add(0.51))
    .mul(gravel.mul(0.58).add(grooves.mul(0.52)).add(0.48))
  runMat.colorNode = lane.add(shoulder.mul(0.77)).mul(covered.oneMinus())
  asphalt(runMat, shoulder)
  const pool = station
    .mul((2 * Math.PI) / 14)
    .cos()
    .mul(-0.012)
    .add(0.043)
  const edgeLine = st.sub(4.1).abs().smoothstep(0.045, 0.09).oneMinus().mul(0.22)
  runMat.emissiveNode = vec3(1, 0.94, 0.85)
    .mul(pool.mul(gravel.add(0.57)).add(edgeLine))
    .mul(covered)
  // Chunk the 21 km SP23 highway into 2500 m asphalt ribbons (9 draws max) and
  // 5250 m batches for markings & roadside posts (4 draws each). Enable post
  // shadows only on the chunk overlapping the player's +-34 m sun shadow box.
  const roadChunk = 2500
  const detailChunk = 5250
  const roadGroup = group(scene)
  for (let start = 0; start < road.len; start += roadChunk) {
    const end = Math.min(road.len, start + roadChunk)
    const seg = ribbon(road, 9, runMat, road.asphalt, 2, 0, start, end)
    seg.geometry.computeBoundingSphere()
    seg.renderOrder = -1
    roadGroup.add(seg)
  }
  roadTunnels(scene, road, noise)
  for (let start = 0; start < road.len; start += detailChunk) {
    const end = Math.min(road.len, start + detailChunk)
    const markings = new Batch()
    for (let s = Math.ceil(start / 12) * 12; s < end; s += 12) {
      const [x, z] = at(road, s),
        [X, Z] = at(road, s + 4)
      markings.line(white, x, road.asphalt(x, z) + 0.031, z, X, road.asphalt(X, Z) + 0.031, Z, 0.067)
    }
    if (markings.i.length) {
      const m = markings.bake(roadGroup)
      m.castShadow = false
      m.geometry.computeBoundingSphere()
    }
  }
  const roadside = [],
    flexible = [],
    postChunks = []
  for (let start = 0; start < road.len; start += detailChunk) {
    const end = Math.min(road.len, start + detailChunk)
    const edgePosts = new Batch()
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity
    for (let d = Math.ceil(start / 35) * 35; d < end; d += 35) {
      if (tunnelDepth(d) > -2) continue
      const r = bearing(at(road, d), at(road, d + 2))
      for (const s of [-1, 1]) {
        const [x, z] = point(at(road, d), r + 1.57, 5.13 * s),
          y = H(x, z)
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (z < minZ) minZ = z
        if (z > maxZ) maxZ = z
        roadside.push([x, z, 0.108, 0.136, r])
        edgePosts.box(white, x, y + 0.44, z, 0.108, 1.12, 0.136, 0, r)
        edgePosts.box(navy, x, y + 0.875, z, 0.115, 0.236, 0.143, 0, r)
        edgePosts.box(red, x, y + 0.875, z, 0.083, 0.1, 0.152, 0, r)
      }
    }
    if (edgePosts.i.length) {
      const m = edgePosts.bake(roadGroup)
      m.castShadow = false
      m.geometry.computeBoundingSphere()
      postChunks.push({ mesh: m, minX, maxX, minZ, maxZ })
    }
  }
  roadGroup.updateMatrixWorld(true)
  roadGroup.traverse((o) => {
    o.matrixAutoUpdate = false
  })
  const solids = [],
    lanes = [],
    barriers = []
  const signs = pisteSigns(a, snow, lines, H)
  const surfaceAt = villageSurface(H, snow, view.terrain.nearStep)
  a.doors = entrances(a, lines, H, view.terrain.towns?.districts).map((door) => fitDoor(door, surfaceAt))
  const survey = townBlocks(scene, plan, H, surfaceAt, a.doors, view.terrain.nearStep >= 2, calm)
  const bridges = riverCrossings(scene, view.terrain.towns, surfaceAt)
  const streetGround = (x, z) => Math.max(surfaceAt(x, z), view.terrain.walkHeight?.(x, z) ?? -Infinity)
  const objects = townObjects(scene, view.terrain.towns, streetGround, view.terrain.nearStep >= 2, calm)
  const entries = new Map(a.doors.map((d) => [d.building, d]))
  const atDoor = approachMask(a.doors)
  const { near: lanterns, lights, addCafes } = sources(a.doors, bays, H)
  const spill = streetMap({ buildings: plan.oldUnits }, plan.contacts, lights)
  const showDoors = storefronts(scene, a.doors)
  view.terrain.forestClear = (x, z) =>
    lines.liftClear(x, z) || inTown(x, z) || view.terrain.towns?.sample(x, z) > 2 || view.terrain.towns?.water(x, z) > 0 || snow?.contains(x, z) || atDoor(x, z) || signs.clear(x, z)
  view.terrain.temporaryClear = (x, z) =>
    (Math.abs(x - hut.position.x) < 14 && Math.abs(z - hut.position.z) < 14) ||
    (Math.abs(x - counter.position.x) < 10 && Math.abs(z - counter.position.z) < 10)
  view.terrain.liftClear = (x, z) => view.terrain.forestClear(x, z) || view.terrain.temporaryClear(x, z)
  const detail = townDetail(lines.buildings.length)
  const houses = village(buildings)
  let fixedCount = 0
  function town([x, z], time) {
    showDoors.focus(x, z)
    townCenter.focus(x, z)
    survey.detail(x, z)
    const streetsChanged = objects.focus(x, z, time)
    if (!detail.moved(x, z)) {
      // A GLB can arrive between two 60 m building updates. Refresh the
      // end of the solid list without rebuilding any static house.
      if (streetsChanged) {
        solids.length = fixedCount
        objects.solid(x, z, solids)
      }
      return
    }
    townCenter([x, z])
    survey.focus(x, z)
    marks.doors(showDoors(x, z))
    houses.begin()
    solids.length = lanes.length = barriers.length = 0
    for (const st of lines.stations)
      if (Math.hypot(x - st.center[0], z - st.center[1]) < 240) {
        lanes.push(...st.blocks)
        if (!st.l.surface) {
          // The return maze and low benches still stop the camera. The
          // open half of a chair apron has room for a full chase view.
          if (st.l.type === 'chair_lift' || st.l.type === 'mixed_lift') {
            barriers.push(st.box(0, 1.8, 10.68, 7.8), st.box(2.55, -3.6, 5.58, 3), ...st.blocks.slice(1, -1))
          } else barriers.push(...st.blocks.slice(0, -1))
        }
      }
    solids.push(...office.obstacles)
    for (const box of signs.boxes) if (Math.hypot(x - box[0], z - box[1]) < 220) solids.push(box)
    for (const { wall, block } of a.doors) {
      if (Math.hypot(x - wall[0], z - wall[1]) < 220) solids.push(block)
    }
    for (const box of plan.footprints)
      if (Math.hypot(x - box[0], z - box[1]) < 225 + Math.hypot(box[2], box[3]) / 2) solids.push(box)
    for (let i = 0; i < lines.buildings.length; i++) {
      if (plan.replaces.has(i)) continue
      const [X, Z, w, d, r, f] = lines.buildings[i],
        dist = Math.hypot(x - X, z - Z),
        near = detail.detailed(i, dist)
      if (
        dist > 1800 ||
        Math.hypot(X - counter.position.x, Z - counter.position.z) < w * 0.58 + 6 ||
        Math.hypot(X - hut.position.x, Z - hut.position.z) < w * 0.58 + 9
      )
        continue
      const h = H(X, Z)
      if (dist < 235) solids.push(lines.buildings[i])
      houses.add(X, Z, h, w, d, r, f, i, near, entries.get(i))
    }
    houses.finish()
    fixedCount = solids.length
    objects.solid(x, z, solids)
  }
  const office = ticketDetails(counter)
  const marks = villageSnow(scene, counter, office.skis, vehicle, surfaceAt)
  // The serving hatch and lodge move with the dining scene, except for
  // decks attached to actual surveyed buildings. The tables always move.
  const shell = group(hut)
  hut.userData.shell = shell
  hut.userData.terraces = new Map(
    (view.terrain.towns?.districts ?? []).flatMap((d) => (d.terraces ?? []).map((t) => [t.name, t])),
  )
  mesh(baitaShell(), solid, shell, 0, -0.2, -7.58)
  const dine = terrace(hut)
  function base(p, angle, fr) {
    placeOffice(counter, office, p, angle, fr, surfaceAt)
    detail.refresh()
    parkCar(vehicle, p, angle, surfaceAt)
    marks.base()
  }
  const cable = lines.cable
  const traffic = {}
  const lifts = liftScene(scene, a, H, ribbon, cable, traffic)
  const discs = pisteDiscs(a.runs)
  // Flexible piste markers can pass straight through a chase camera.
  // Clear the face and its backing together while the rider slips past.
  const poles = equipment('metal', 0.46, 0.12, 0.71, { side: T.FrontSide })
  const fade = interleavedGradientNoise(screenCoordinate.xy).mul(0.8).add(1.4)
  poles.maskNode = discs.material.maskNode = positionView.z.negate().greaterThan(fade)
  poles.maskShadowNode = bool(true)
  let rx = Infinity,
    rz = Infinity
  let stake, stakeMat
  const trailRGB = trailColors.map((hex) => new T.Color(hex))
  if (typeof window !== 'undefined') {
    loadModel('red-stake').then((model) => {
      stake = model?.getObjectByProperty('isMesh', true)
      if (!stake) return
      // Keep the neutral retroreflectors, black foot and weathering. Only
      // recolour the red enamel via per-instance attribute so all 5 trail
      // difficulties share one compiled shader and one instanced draw call.
      stakeMat = new T.MeshStandardNodeMaterial().copy(stake.material)
      const texel = texture(stakeMat.map)
      const enamel = smoothstep(0.025, 0.22, texel.r.sub(texel.g.max(texel.b)))
      stakeMat.colorNode = mix(texel.rgb, attribute('stakeTint', 'vec3').mul(texel.r), enamel)
      stakeMat.maskNode = poles.maskNode
      stakeMat.maskShadowNode = bool(true)
      rx = Infinity
    })
  }
  // Spatial grid for piste runs + per-run ribbon cache with hysteresis so
  // moving 100 m reuses already-built ribbons instead of rebuilding all nearby runs.
  const runCell = 400
  const runGrid = new Map()
  const runMeta = a.runs.map((r, id) => {
    if (r.diff === 4) return null
    if (!r.s) prepare(r)
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity
    for (const [x, z] of r.p) {
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (z < minZ) minZ = z
      if (z > maxZ) maxZ = z
    }
    const pad = (r.widths ? Math.max(...r.widths) : r.width) * 0.5 + 10
    minX -= pad
    maxX += pad
    minZ -= pad
    maxZ += pad
    const x0 = Math.floor(minX / runCell),
      x1 = Math.floor(maxX / runCell)
    const z0 = Math.floor(minZ / runCell),
      z1 = Math.floor(maxZ / runCell)
    const entry = { r, id, minX, maxX, minZ, maxZ }
    for (let cx = x0; cx <= x1; cx++)
      for (let cz = z0; cz <= z1; cz++) {
        const k = cx + cz * 65536
        let bucket = runGrid.get(k)
        if (!bucket) {
          bucket = []
          runGrid.set(k, bucket)
        }
        bucket.push(entry)
      }
    return entry
  })
  const ribbonCache = new Map()
  const seenRuns = new Set()
  function tracks(p) {
    if (Math.hypot(p[0] - rx, p[1] - rz) < 100) return
    ;[rx, rz] = p
    // Flexible markers should give the rider a nudge without the impact
    // of a steel lift support. Refresh them with their visible posts.
    flexible.length = 0
    for (const post of roadside) {
      if ((post[0] - rx) ** 2 + (post[1] - rz) ** 2 < 125 ** 2) flexible.push(post)
    }
    disposeGroup(nearby)
    const b = new Batch()
    signs.add(nearby, b, p)
    const stakeMatrices = []
    const stakeColors = []
    const faces = new Batch(),
      uv = []
    seenRuns.clear()
    const cx0 = Math.floor((rx - 375) / runCell),
      cx1 = Math.floor((rx + 375) / runCell)
    const cz0 = Math.floor((rz - 375) / runCell),
      cz1 = Math.floor((rz + 375) / runCell)
    for (let cx = cx0; cx <= cx1; cx++)
      for (let cz = cz0; cz <= cz1; cz++) {
        const bucket = runGrid.get(cx + cz * 65536)
        if (!bucket) continue
        for (const entry of bucket) {
          if (seenRuns.has(entry.id)) continue
          seenRuns.add(entry.id)
          if (rx < entry.minX - 375 || rx > entry.maxX + 375 || rz < entry.minZ - 375 || rz > entry.maxZ + 375)
            continue
          const r = entry.r
          const { d, s } = nearest(r, p)
          if (d > 375) continue
          const low = Math.max(0, s - 415),
            high = Math.min(r.len, s + 415)
          // Cache ribbons with a 150 m longitudinal margin so consecutive 100 m
          // steps reuse existing meshes without recomputing vertex normals.
          let cached = ribbonCache.get(entry.id)
          if (!cached || low < cached.low || high > cached.high) {
            if (cached) {
              ribbons.remove(cached.mesh)
              cached.mesh.geometry.dispose()
            }
            const cLow = Math.max(0, s - 565),
              cHigh = Math.min(r.len, s + 565)
            const m = ribbon(r, r.width, surface, H, 1.75, pisteThickness, cLow, cHigh)
            m.renderOrder = -1
            m.geometry.computeBoundingSphere()
            ribbons.add(m)
            m.updateMatrix()
            m.updateMatrixWorld(true)
            m.matrixAutoUpdate = false
            cached = { mesh: m, low: cLow, high: cHigh }
            ribbonCache.set(entry.id, cached)
          }
          // On faster pistes stagger intermediate reflectors on opposite
          // verges. At 140 km/h a post passes every two thirds of a second.
          // Reuse the post instances and keep the same clear width.
          const spacing = r.diff >= 2 && entry.id !== parkSite.run ? 26 : 52
          for (let j = Math.ceil(low / spacing) * spacing; j < high; j += spacing) {
            const intermediate = j % 52 !== 0
            const rot = bearing(at(r, j - 7), at(r, j + 7)),
              halfWidth = widthAt(r, j) * 0.5
            for (const sign of [-1, 1]) {
              if (intermediate && sign !== (j % 104 === 26 ? 1 : -1)) continue
              const [x, z] = point(at(r, j), rot + Math.PI / 2, halfWidth * sign),
                y = H(x, z),
                c = trailColors[r.diff]
              // A verge on one route can be mid-run on the next at a junction.
              if (snow?.contains(x, z, 1) || signs.clear(x, z)) continue
              if (lines.stations.some((st) => distance(st.center, [x, z]) < 11 || distance(st.lane, [x, z]) < 7))
                continue
              if ((x - rx) ** 2 + (z - rz) ** 2 < 125 ** 2) flexible.push([x, z, 0.104, 0.104, rot])
              if (stake && stakeMat && (x - rx) ** 2 + (z - rz) ** 2 < 200 ** 2) {
                stakeMatrices.push(new T.Matrix4().makeRotationY(rot).setPosition(x, y - 0.46, z))
                const col = trailRGB[r.diff]
                stakeColors.push(col.r, col.g, col.b)
              } else
                b.line(c, x, y - 0.46, z, x, y + 2.1, z, 0.052).line(white, x, y + 1.61, z, x, y + 1.89, z, 0.059)
              if (intermediate) {
                b.line(white, x, y + 1.68, z, x, y + 1.93, z, 0.076)
                b.line(0xff5a10, x, y + 1.34, z, x, y + 1.68, z, 0.076)
              } else if (sign === 1 || j % 104 === 0) b.line(c, x, y - 0.15, z, x, y + 1, z, 0.17)
              if (j % 156 === 52 && sign === (j % 312 === 52 ? 1 : -1))
                discs.add(b, faces, uv, r, x, y + 2.13, z, rot + Math.PI + sign * 0.31)
            }
          }
        }
      }
    // Dispose cached ribbons beyond 450 m hysteresis threshold.
    for (const [id, cached] of ribbonCache) {
      const entry = runMeta[id]
      if (
        !seenRuns.has(id) ||
        rx < entry.minX - 450 ||
        rx > entry.maxX + 450 ||
        rz < entry.minZ - 450 ||
        rz > entry.maxZ + 450 ||
        nearest(entry.r, p).d > 450
      ) {
        ribbons.remove(cached.mesh)
        cached.mesh.geometry.dispose()
        ribbonCache.delete(id)
      }
    }
    if (stakeMatrices.length) {
      const geo = stake.geometry.clone()
      geo.setAttribute('stakeTint', new T.InstancedBufferAttribute(new Float32Array(stakeColors), 3))
      const posts = new T.InstancedMesh(geo, stakeMat, stakeMatrices.length)
      posts.name = 'Reflectors'
      posts.castShadow = posts.receiveShadow = true
      stakeMatrices.forEach((matrix, i) => posts.setMatrixAt(i, matrix))
      posts.computeBoundingSphere()
      nearby.add(posts)
      posts.updateMatrix()
      posts.updateMatrixWorld(true)
      posts.matrixAutoUpdate = false
    }
    if (b.i.length) {
      const poleMesh = mesh(b.geom(), poles, nearby)
      poleMesh.updateMatrix()
      poleMesh.updateMatrixWorld(true)
      poleMesh.matrixAutoUpdate = false
    }
    if (uv.length) {
      const geometry = faces.geom()
      geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      const discMesh = mesh(geometry, discs.material, nearby)
      discMesh.castShadow = false
      discMesh.updateMatrix()
      discMesh.updateMatrixWorld(true)
      discMesh.matrixAutoUpdate = false
    }
  }
  function update(p, time, ride, mode, clock, queue) {
    const px = p[0],
      pz = p[1]
    for (let i = 0; i < postChunks.length; i++) {
      const c = postChunks[i]
      c.mesh.castShadow = px >= c.minX - 50 && px <= c.maxX + 50 && pz >= c.minZ - 50 && pz <= c.maxZ + 50
    }
    const officeDistance = Math.hypot(px - counter.position.x, pz - counter.position.z)
    counter.visible = officeDistance < 265
    if (officeDistance < 65) office.animate(time)
    hut.visible = mode === 'meal' || Math.hypot(p[0] - hut.position.x, p[1] - hut.position.z) < 185
    if (mode === 'drive') vehicle.visible = true
    bridges.focus(px, pz)
    spill(p)
    piazzale(px, pz, clock.hour)
    town(p, time)
    marks.update(officeDistance, mode === 'drive')
    lifts(p, clock, queue)
    tracks(p)
  }
  return {
    update,
    snow,
    solids,
    flexible,
    lanes,
    barriers,
    addCafes,
    lanterns,
    stations: lines.stations,
    ticketMachine: (p) => atKiosk(plan.kiosks, p),
    traffic,
    buildings: plan.oldUnits,
    roadSurvey: lines.buildings,
    footprints: plan.footprints.concat(objects.boxes),
    bridgeFloor: bridges.floor,
    survey: { ...survey, inspect: () => ({ ...survey.inspect(), street: objects.inspect() }) },
    towers: a.towers.concat(plan.supports),
    laneBoxes: lines.lanes,
    dine,
    base,
    cable,
    road,
    vehicle,
    counter,
    hut,
    refreshTown: detail.refresh,
    landing: lines.landing,
    start: lines.start,
  }
}
