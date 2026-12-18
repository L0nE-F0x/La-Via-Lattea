import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { height } from './height.mjs'
import { mountainRoad } from '../src/road.js'
import { liftLines } from '../src/lift-lines.js'
import { quarterWalls } from '../src/quarter.js'
import { slideBox } from '../src/contacts.js'
import { doorAt, entrances } from '../src/entrances.js'
import { fitDoor, villageSurface } from '../src/base-ground.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { point, prepare } from '../src/routes.js'
import { promenade } from '../src/sestriere-centre.js'
import { decodeTowns } from '../src/town-field.js'
import { atKiosk, bayLayout, bounds, districtPlan, onFace } from '../src/town-massing.js'

const read = (path) => JSON.parse(readFileSync('public/' + path, 'utf8'))
const atlas = read('atlas.json')
atlas.runs.forEach(prepare)
const ground = mountainRoad(atlas.road, height).terrain
const lines = liftLines(atlas, ground)
const bytes = new Uint8Array(gunzipSync(readFileSync('public/towns/districts.vl')))
const sample = decodeTowns(bytes.buffer)
const plan = districtPlan(sample, atlas.quarter, lines)

test('the smart point accepts a walk-up sale only from the front of the covered recess', () => {
  const q = read('towns/borgata.json').places.find((q) => q.name === 'Cassa Borgata')
  assert.equal(q.machine.announced, '2024-01-12')
  assert(q.machine.estimated.includes('position'))
  const box = plan.kiosks.find((b) => b[0] === q.machine.box[0])
  assert.deepEqual(box, q.machine.box)
  assert(plan.footprints.includes(box))
  assert(atKiosk(plan.kiosks, q.walk.p))
  assert(!plan.walls.some((b) => slideBox([...q.walk.p], b, 0.47)))
  const [x, z, , , yaw] = box
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  assert(atKiosk(plan.kiosks, [x + s, z + c]))
  assert(!atKiosk(plan.kiosks, [x - s, z - c]))
  assert(!atKiosk(plan.kiosks, [x + s - c * 2, z + c + s * 2]))
  assert(!atKiosk([], q.walk.p))
})

test('truncated towns cannot create phantom collisions, the base town still works offline', () => {
  assert.throws(() => decodeTowns(bytes.buffer.slice(0, -4)), /Incomplete/)
  assert.throws(() => decodeTowns(new ArrayBuffer(16)), /Unknown/)
  const base = districtPlan(null, atlas.quarter, lines)
  assert.equal(base.original, null)
  assert.equal(base.blocks.length, 0)
  assert.deepEqual(base.oldUnits, lines.buildings)
  assert.deepEqual(base.footprints, lines.footprints)
  assert.deepEqual(base.contacts, atlas.quarter)
  assert.deepEqual(plan.reserved, lines.footprints.slice(quarterWalls(atlas.quarter).length))
})

test('each visible outline has a traceable source, no duplicate boxes, no inverted or missing roof', () => {
  for (const d of sample.districts) {
    const source = read('towns/' + d.id + '.json')
    assert.equal(source.area, d.area)
    assert.equal(source.coverage.models, new Set(d.blocks.map((b) => b.i)).size)
    for (const id of d.hides) assert(!plan.oldUnits.includes(lines.buildings[id]))
    for (const s of d.blocks) {
      const b = source.buildings[s.i]
      assert(b.day && b.ref && b.model)
      assert.deepEqual(
        s.rings,
        (b.modelPolygons ?? b.polygons).find((poly) => JSON.stringify(poly) === JSON.stringify(s.rings)),
      )
      assert(s.y > b.model.terrain[2])
      assert(s.floor < b.model.terrain[0])
      for (const [i, ring] of s.rings.entries()) assert.equal(ring.length, s.walls[i].length)
      if (s.original !== undefined) {
        assert(plan.original.has(s.original))
        continue
      }
      const [vertices, faces] = s.roof
      assert(faces.length && faces.length % 3 === 0)
      let projected = 0
      for (let i = 0; i < faces.length; i += 3) {
        const [a, b, c] = faces.slice(i, i + 3).map((idx) => vertices[idx])
        const area = (c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])
        assert(area > -0.006, b.ref)
        projected += area * 0.5
      }
      const surface = s.rings.reduce(
        (sum, ring) =>
          sum +
          ring.reduce((area, [x, z], i) => {
            const [u, v] = ring[(i + 1) % ring.length]
            return area + (z * u - x * v) * 0.5
          }, 0),
        0,
      )
      assert(Math.abs(projected - surface) < Math.max(0.17, surface * 0.002), b.ref)
    }
  }
})

test('terrain and trees share the same sparse cells, including negative world coordinates and padded seams', () => {
  const { samples, grid, width, slot, stride, pad, bias, edge } = sample
  assert.equal(sample.sample(1e6, 1e6), 0)
  assert.equal(sample.sample(-1e6, -1e6), 0)
  assert(width <= 4096 && sample.height <= 4096)
  for (const [offset, read] of [
    [0, sample.sample],
    [2, sample.water],
  ]) {
    let dark = 0
    for (let i = 0; i < grid.length; i += 4) {
      if (!grid[i + offset] && !grid[i + offset + 1]) continue
      const x = (((i / 4) % edge) - bias[0]) * stride,
        z = (Math.floor(i / (edge * 4)) - bias[1]) * stride
      const u = grid[i + offset] * slot + pad,
        v = grid[i + offset + 1] * slot + pad
      for (let k = 0; k < stride; k += 5) {
        assert.equal(samples[(v + k) * width + u - 1], read(x - 0.05, z + k))
        assert.equal(samples[(v - 1) * width + u + k], read(x + k, z - 0.05))
        if (read(x + k, z + k) > 72) dark++
      }
    }
    assert(dark > 70)
  }
})

test('Sestriere holiday doors, the promenade and lift exits stay clear after the fitted walls replace the old rectangles', () => {
  const near = plan.walls.filter(([x, z]) => Math.abs(x) < 1250 && Math.abs(z) < 820)
  const free = (p, what, margin = 0.4) => {
    const clash = near.find((box) => slideBox([...p], box, margin))
    assert(!clash, what + ' ' + p + ' by ' + clash)
  }
  for (const d of entrances(atlas, lines, ground).filter((d) => !d.area)) {
    for (const t of [1, 1.95, 2.6, 3.8, 4.6]) free(point(d.wall, d.yaw, t), d.name)
  }
  for (let i = 1; i < promenade.length; i++) {
    const [x, z] = promenade[i - 1],
      [u, v] = promenade[i]
    for (let k = 0; k < 20; k++) free([x + (u - x) * 0.05 * k, z + (v - z) * 0.05 * k], 'promenade')
  }
  for (const l of atlas.lifts.filter((l) => !l.area)) {
    for (const top of [false, true]) free(lines.landing(l, top), l.name)
  }
})

test('playable rooms keep their identities and have a clear walk to a real wall on both terrain grids', () => {
  const old = entrances(atlas, lines, ground)
  const doors = entrances(atlas, lines, ground, sample.districts)
  const identity = ({ name, kind, area, building, service, partner }) => [
    name,
    kind,
    area,
    building,
    service,
    partner,
  ]
  assert.deepEqual(doors.map(identity), old.map(identity))
  const snow = createSnowSurface(atlas.runs)
  const moved = new Set()
  for (const district of sample.districts) {
    const town = read('towns/' + district.id + '.json')
    for (const r of town.rooms ?? []) {
      const door = doors[r.index]
      assert(!door.partner && !moved.has(r.index))
      moved.add(r.index)
      assert.equal(door.host, r.host)
      assert.deepEqual(door.wall, r.wall)
      assert.equal(door.yaw, r.yaw)
      assert(district.hides.includes(door.building))
      const b = town.buildings[r.host]
      assert.equal(r.source[b.ref], b.day)
      assert(r.estimated.includes('gameEntrance'))
      const block = district.blocks.find(
        (q) =>
          q.i === r.host && q.shops?.some(([x, z]) => Math.hypot(x - door.wall[0], z - door.wall[1]) < 0.002),
      )
      assert(block)
      if (block.art || block.annex) assert.equal(b.model.roomBays, true)
      const side = bayLayout(block).find((w) => {
        if (w.ring || w.edge !== r.module[0]) return false
        const [x, z] = onFace(w, (r.module[1] + 0.5 - w.count / 2) * w.width)
        return (
          Math.hypot(x - door.wall[0], z - door.wall[1]) < 0.008 && Math.cos(w.angle - door.yaw) > 0.99999
        )
      })
      assert(side, district.id + ' ' + door.name + ' detached from bay')
      assert.equal(doorAt(doors, door.p), door)
      for (const step of [1.5, 2]) {
        const d = fitDoor(door, villageSurface(ground, snow, step))
        assert(!slideBox([...door.p], d.block, 0.455))
      }
      const near = plan.footprints.filter(
        ([x, z, w, d]) => Math.hypot(x - door.p[0], z - door.p[1]) < 8 + w + d,
      )
      for (const u of [0.84, 1.56, 1.95, 2.6, 3.8, 4.6, 5.5]) {
        const p = point(door.wall, door.yaw, u)
        assert(!near.some((b) => slideBox([...p], b, 0.46)), door.name + ' blocked ' + p)
      }
    }
  }
  assert(moved.size >= 17)
  for (const [i, d] of old.entries()) {
    if (!d.area || !plan.replaces.has(d.building)) assert.deepEqual(doors[i], d)
    else assert(moved.has(i), d.name + ' lost its building')
  }
})

test('every rendered wall has a finite bay pitch and a consistently outward axis', () => {
  for (const block of plan.blocks) {
    for (const face of bayLayout(block)) {
      const [u, v] = onFace(face, 0, 1)
      const [x, z] = block.rings[face.ring][face.edge]
      assert(Math.hypot(...onFace(face, -face.length * 0.5).map((c, i) => c - [x, z][i])) < 0.0001)
      assert((u - face.x) * (face.z - z) - (v - face.z) * (face.x - x) < 0)
      assert(face.pitch > 0 && face.count > 0 && Number.isFinite(face.width))
      assert(face.open >= 0 && face.open <= 2)
    }
  }
})

test('Blender pieces reuse a named mesh, match the roof and stay out of doors and the uphill pavement', async () => {
  const { equip } = await import('../src/town-fit.js')
  const file = readFileSync('public/towns/joinery.glb')
  const model = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)))
  const known = new Set(model.nodes.map((t) => t.name))
  assert(file.length < 600 * 1024)
  for (const mesh of model.meshes) {
    const part = mesh.primitives[0]
    assert.deepEqual(Object.keys(part.attributes).sort(), [
      'COLOR_0',
      'NORMAL',
      'POSITION',
      'TEXCOORD_0',
      'TEXCOORD_1',
    ])
    assert(model.accessors[part.indices].count < 3 * 1250)
  }
  const doors = entrances(atlas, lines, ground, sample.districts)
  const used = new Set()
  let balconies = 0
  for (const block of plan.blocks) {
    for (const { p } of equip(block, ground, ground, doors)) {
      assert(known.has(p.name), p.name)
      assert(p.matrix.every((v) => Number.isFinite(v)))
      used.add(p.name)
      const y = p.matrix[13]
      if (p.name.startsWith('Rail')) {
        assert(y - ground(p.x, p.z) > 2.87)
        balconies++
      }
      if (p.name === 'Rafter' || p.name === 'Cornice') {
        const max = block.y + Math.max(...block.roof[0].map((v) => v[2]))
        assert(y > block.y + 0.16 && y < max + 0.18)
      }
      if (p.name.endsWith('Door') || p.name === 'Garage') {
        assert(Math.abs(y - ground(p.x, p.z)) < 0.3)
        for (const { wall } of doors) assert(Math.hypot(wall[0] - p.x, wall[1] - p.z) > 2.8)
      }
    }
  }
  assert.deepEqual(used, known)
  assert(balconies > 500)
})

test('measured drums keep their plinths, room count and crown when switching distance', async () => {
  const { towerParts, dial } = await import('../src/agnelli.js')
  const file = readFileSync('public/towns/torri.glb')
  const model = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)))
  const known = new Set(model.nodes.map((t) => t.name))
  const used = new Set()
  const d = sample.districts.find((t) => t.area === 0)
  assert.equal(plan.supports.length, 2)
  for (const p of d.parts) {
    const close = towerParts(p, true)
    const far = towerParts(p, false)
    assert.equal(close.length, far.length)
    const base = close.filter((m) => m.name.endsWith('Base'))
    if (p.kind !== 'orologio') {
      assert(base.length >= 10)
      assert.equal(close.length, p.floors * base.length)
      const crown = close.find((m) => m.name.endsWith('Crown'))
      assert(Math.abs(crown.matrix[13] - p.base - p.pitch * (p.floors - 1)) < 0.001)
      const surveyed = atlas.towers.find(([x, z]) => Math.hypot(x - p.x, z - p.z) < 0.02)
      if (p.kind === 'atleti') assert(p.support > 5 && p.support < p.radius)
      else assert.equal(surveyed[4], p.floors)
    }
    for (let i = 0; i < close.length; i++) {
      used.add(close[i].name)
      used.add(far[i].name)
      assert.equal(close[i].name + 'Hill', far[i].name)
      assert.deepEqual(close[i].matrix, far[i].matrix)
    }
  }
  const clock = d.parts.find((p) => p.kind === 'orologio')
  const noon = dial(clock, 720)
  assert.equal(noon.length, 8)
  used.add(noon[0].name)
  assert.deepEqual(known, used)
  for (const hand of noon) assert(hand.matrix[5] > 0.7)
  for (const [i, hand] of dial(clock, 915).entries()) {
    if (i % 2) assert(Math.abs(hand.matrix[5]) < 1e-5)
    else assert(hand.matrix[5] < 0)
  }
})

test('checked businesses retain their evidence and distinguish a civic estimate from a map pin', () => {
  const { places, buildings, unresolved, coverage } = read('towns/sestriere.json')
  const match = (id) => places.find((p) => Object.hasOwn(p.source, 'operator/' + id))
  assert.equal(buildings[match('nest').host].ref, '001263/edifc/614')
  assert.equal(buildings[match('uappalasestriere').host].ref, '001263/edifc/606')
  assert.equal(match('passet').accuracy, 'address')
  assert.equal(places.filter((q) => q.name.startsWith('Passet Sport')).length, 2)
  assert(!places.some((q) => q.name === 'Bar Kandahar'))
  assert(unresolved.some((q) => q.name === 'Bar Kandahar' && q.reason))
  assert.equal(
    coverage.businesses,
    Object.values(coverage.location).reduce((a, b) => a + b),
  )
  for (const q of places) {
    assert(q.estimated.includes('entrance'))
    if (q.accuracy !== 'point') assert(q.estimated.includes('position'))
    if (q.host !== undefined) assert(buildings[q.host] && q.estimated.includes('host'))
    if (Object.keys(q.source).some((k) => k.startsWith('anncsu/'))) {
      assert(
        q.precision.some((s) => s.startsWith('ANNCSU method ')),
        q.name,
      )
    }
  }
})

test('a low terrace masks just the rooms below it, while projecting joinery clears the roof', async () => {
  const { wallRow } = await import('../src/town-fit.js')
  const building = sample.districts[0].blocks.find((b) => b.style === 'grand')
  const side = bayLayout(building).find((s) => s.length > 10 && Number.isFinite(s.above))
  assert(side && side.open)
  const ground = () => building.base
  assert.equal(wallRow(building, side, 0, ground), undefined)
  assert.notEqual(wallRow(building, side, building.n - 1, ground), undefined)
  for (const block of plan.fronts) {
    for (const s of bayLayout(block)) {
      if (Number.isFinite(s.above)) assert(s.open && s.above < block.y - 2.35)
    }
  }
})

test('landmark GLBs have two aligned LODs on the same survey footing, with no photo textures', () => {
  const files = new Set()
  for (const district of sample.districts) {
    const data = read('towns/' + district.id + '.json')
    for (const wing of district.blocks.filter((q) => q.annex)) {
      assert(!wing.art)
      const main = district.blocks.find((q) => q.art === wing.annex)
      assert(main && main.floor <= wing.floor)
      assert(data.buildings[main.i].model.joined.includes(data.buildings[wing.i].ref))
    }
    for (const b of district.blocks.filter((q) => q.art)) {
      const row = data.buildings[b.i]
      const wings = district.blocks.filter((q) => q.annex === b.art)
      assert.equal(wings.length, row.model.joined?.length ?? 0)
      const center = bounds(b)
      assert.equal(row.model.landmark, b.art)
      assert(
        (row.model.photo || row.model.groupReference) &&
          row.model.checked &&
          row.model.estimated.includes('facade'),
      )
      assert(!files.has(b.art))
      files.add(b.art)
      const file = readFileSync('public/towns/' + b.art + '.vlm')
      const glb = gunzipSync(file)
      assert.equal(glb.subarray(0, 4).toString(), 'glTF')
      assert.equal(glb.length, glb.readUInt32LE(8))
      const model = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)))
      assert.equal(model.images, undefined)
      const variants = ['Street', 'Ridge'].map((id) => {
        const node = model.nodes.find((q) => q.name === id)
        const [primitive] = model.meshes[node.mesh].primitives
        assert(Object.hasOwn(primitive.attributes, 'COLOR_0'))
        assert(Object.hasOwn(primitive.attributes, 'TEXCOORD_1'))
        const positions = model.accessors[primitive.attributes.POSITION]
        const [x, y, z] = positions.min
        const [u, v, w] = positions.max
        assert(Math.abs(y + b.base - b.floor) < 0.012, b.art + ' footing')
        assert(v + b.base >= b.y - 0.03, b.art + ' skyline')
        assert(x < 0 && u > 0 && z < 0 && w > 0)
        for (const wing of wings) {
          for (const [a, c] of wing.rings[0]) {
            assert(a - center.x >= x - 0.01 && a - center.x <= u + 0.01, b.art + ' east extent')
            assert(c - center.z >= z - 0.01 && c - center.z <= w + 0.01, b.art + ' south extent')
          }
        }
        return { triangles: model.accessors[primitive.indices].count / 3, v }
      })
      assert(variants[1].triangles < variants[0].triangles * 0.55)
      assert(Math.abs(variants[0].v - variants[1].v) < 0.3)
    }
  }
  assert(files.has('nest') && files.has('principi') && files.has('grand'))
})

test('both Blender meshes leave the walk-in room frames clear of trim, glazing and balconies', async () => {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const { Box3, Vector3, Triangle } = await import('three')
  const doors = entrances(atlas, lines, ground, sample.districts)
  const loader = new GLTFLoader()
  let checked = 0
  for (const district of sample.districts) {
    for (const [index, , site] of district.rooms ?? []) {
      const host = district.blocks.find((q) => q.i === site)
      const art = host.art ?? host.annex
      if (!art) continue
      const block = district.blocks.find((q) => q.art === art)
      const center = bounds(block)
      const { wall, yaw, h } = doors[index]
      const bytes = gunzipSync(readFileSync('public/towns/' + art + '.vlm'))
      const { scene } = await loader.parseAsync(
        bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
        '',
      )
      const keep = new Box3(new Vector3(-1.326, 0.04, 0.031), new Vector3(1.326, 2.863, 1.549))
      // Same anchor and axis order as the production model and room frame.
      for (const name of ['Street', 'Ridge']) {
        const { geometry: g } = scene.getObjectByName(name)
        const coords = new Array(g.attributes.position.count)
        for (let i = 0; i < coords.length; i++) {
          const p = new Vector3().fromBufferAttribute(g.attributes.position, i)
          const dx = center.x + p.x - wall[0],
            dz = center.z + p.z - wall[1]
          coords[i] = p.set(
            Math.cos(yaw) * dx - Math.sin(yaw) * dz,
            p.y + block.base - h,
            Math.sin(yaw) * dx + Math.cos(yaw) * dz,
          )
        }
        const idx = g.index.array
        const tri = new Triangle()
        for (let j = 0; j < idx.length; j += 3) {
          tri.set(coords[idx[j]], coords[idx[j + 1]], coords[idx[j + 2]])
          if (keep.intersectsTriangle(tri))
            assert.fail(art + ' ' + name + ' obstructs door ' + index + ' at ' + JSON.stringify(tri.a))
        }
      }
      checked++
    }
  }
  assert(checked >= 5)
})

test('porphyry surfaces follow the documented internal lanes and stop at the chapel wall', () => {
  const { paving, ways } = read('towns/borgata.json')
  assert.equal(paving.material, 'porfido')
  assert(paving.estimated.includes('extent') && paving.estimated.includes('pattern'))
  assert(paving.notice.startsWith('https://www.comune.sestriere.to.it/') && paving.checked)
  for (const [ref, day] of Object.entries(paving.source)) {
    const r = ways.find((w) => w.ref === ref)
    assert.equal(day, r.day)
    assert(r.kind === 'courtyard' || ['VIA VISITAZIONE', 'VIA SAN FILIPPO'].includes(r.name))
  }
  for (const p of [
    [1205, -1348],
    [1155, -1334],
    [1172, -1379],
  ])
    assert.equal(sample.sample(...p), 255)
  assert.equal(sample.sample(1199, -1355), 10)
  assert.equal(sample.sample(1145, -1258), 136)
})

test('the five new landmark walks are in the same districts as their source footprints', () => {
  for (const [id, art] of [
    ['pragelato', 'olimpico'],
    ['montgenevre', 'durancia'],
    ['cesana', 'battista'],
    ['sauze', 'latorre'],
    ['jouvenceaux', 'antonio'],
    ['jouvenceaux', 'cheznous'],
  ]) {
    const d = read('towns/' + id + '.json')
    const packed = sample.districts.find((s) => s.id === id)
    const host = d.buildings.findIndex((b) => b.model?.landmark === art)
    assert(host >= 0 && packed.blocks.some((b) => b.art === art && b.i === host), art)
    const q = d.places.find((q) => q.host === host && q.walk)
    assert(q && Object.hasOwn(packed.visits, q.walk.key), art)
  }
  assert.equal(read('towns/pragelato.json').jumpHills.length, 5)
  assert.equal(read('towns/montgenevre.json').baths.length, 3)
  const hotel = read('towns/sauze.json').buildings.find((b) => b.model?.landmark === 'latorre')
  assert.equal(hotel.drum.levels, 10)
  assert(hotel.drum.radius > 14 && hotel.drum.radius < 14.5 && hotel.related[hotel.drum.ref])
})

test('Jouvenceaux keeps the chapel square clear and the inn on the lodging parcel', () => {
  const d = read('towns/jouvenceaux.json')
  const plaza = d.buildings.find((b) => b.ref === '001259/edifc/188')
  assert(plaza.edits.includes('piazza') && !plaza.model && plaza.polygons.length)
  const fountain = d.decor.find((o) => o.asset === 'Ottagono')
  assert.equal(fountain.placement, 'mapped')
  assert.deepEqual(fountain.p, d.furniture.find((o) => o.ref === fountain.source.ref).p)
  const inn = d.places.find((q) => q.sign?.text === 'CHALET CHEZ NOUS')
  assert(inn.checks.includes('operator') && inn.precision.length && inn.estimated.includes('host'))
  assert.match(d.buildings[inn.host].use, /ricettive/)
})
