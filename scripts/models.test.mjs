import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Group, Quaternion } from 'three/webgpu'
import { Batch, V } from '../src/geometry.js'
import { cut, skinSuit } from '../src/wardrobe.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { person, liftBoard } from '../src/people.js'
import { bindingSide } from '../src/snowgear.js'
import { portrait, distantHead, wearsHat, expression } from '../src/portraits.js'
import { tower } from '../src/towers.js'
import { carriers, fitHanger } from '../src/lift-carriers.js'
import { liftLines } from '../src/lift-lines.js'
import { carrierAt, seatOffset } from '../src/lift-system.js'
import { height } from './height.mjs'
import { baseArrival, parkCar, villageSurface } from '../src/base-ground.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { distance } from '../src/routes.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const { cable } = liftLines(atlas, height)
const near = (a, b) => assert(Math.abs(a - b) < 1e-5, a + ' != ' + b)
const part = (actor, name) => actor.root.getObjectByName(name)
const position = (actor, name) => part(actor, name).getWorldPosition(V())
const rotation = (node) => node.getWorldQuaternion(new Quaternion())

function checkBinding(actor, i) {
  const boot = part(actor, i ? 'RearBoot' : 'LeadBoot'),
    board = part(actor, 'Snowboard')
  const binding = bindingSide[i]
  const center = board.localToWorld(V().copy(binding))
  near(center.distanceTo(boot.getWorldPosition(V())), 0)
  const toes = new Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2 + binding.yaw)
  near(rotation(board).multiply(toes).angleTo(rotation(boot)), 0)
}

test('both boots stay on the footbeds through a carve, tuck and grab', () => {
  const actor = person()
  actor.root.rotation.set(-0.35, 0.47, -0.2)
  for (const edge of [-0.7, 0, 0.7])
    for (const grab of [-1, 0, 1]) {
      actor.pose(edge, 1, 1, grab, 0.27, 0.68)
      checkBinding(actor, 0)
      checkBinding(actor, 1)
    }
})

test('the carrying glove follows the edge throughout a walk and a run', () => {
  const actor = person('walk')
  for (const pace of [0.4, 1])
    for (let i = 0; i < 24; i++) {
      actor.pose(0, (i * Math.PI) / 12, pace)
      const point = part(actor, 'Snowboard').localToWorld(V(0.218, 0.068, 0))
      near(position(actor, 'CarryGlove').distanceTo(point), 0)
    }
})

test('the day pass meets the reader for the player and different guest heights', () => {
  for (const kind of ['walk', 'seat'])
    for (const id of [0, 2, 4]) {
      const actor = person(kind, id, 'lift')
      actor.pose(0, 1, 0.2, 0, 0, 0, 1, true, {}, false, 1, 1)
      const card = part(actor, 'DayPass')
      near(
        card.localToWorld(V(0.036, -0.115, 0.052)).distanceTo(V(0.39, 1.15, kind === 'seat' ? 0.82 : 0.35)),
        0,
      )
      actor.pose()
      assert.equal(card.visible, false)
    }
})

test('the board glides straight, one boot pushes and the other stays bound through the ride', () => {
  const seat = person('seat')
  const deck = liftBoard()
  seat.root.add(deck)
  let low = Infinity,
    high = -Infinity,
    lift = 0
  for (let i = 0; i <= 120; i++) {
    seat.pose(0, (i * Math.PI) / 30, 0.42, 0, 0, 0, i / 60, true, {}, false, 1, 0, 1)
    checkBinding(seat, 0)
    const free = position(seat, 'RearBoot')
    assert(deck.worldToLocal(free.clone()).x > 0.23)
    near(deck.rotation.y, 0)
    low = Math.min(low, free.z)
    high = Math.max(high, free.z)
    lift = Math.max(lift, free.y)
  }
  assert(high - low > 0.5 && lift > 0.1)
  for (const scan of [0, 0.45, 1, 0]) {
    seat.pose(0, 3.4, 0, 0, 0, 0, 0, true, {}, false, 1, scan, 1)
    checkBinding(seat, 0)
    near(position(seat, 'RearBoot').y, 0)
    near(position(seat, 'RearBoot').z, 0.56)
  }
  for (let i = 0; i <= 180; i++) {
    const stand = Math.max(0, 1 - i / 30, (i - 150) / 30)
    seat.pose(0, 0, 0, 0, 0, 0, i / 60, true, {}, false, stand)
    checkBinding(seat, 0)
    if (i === 145) assert(deck.rotation.x < -0.12)
    if (i === 158) assert(deck.rotation.x > -0.13 && deck.rotation.x < -0.06)
  }
  near(deck.rotation.x, 0)
})

test('speech returns to neutral and distant guests retain their headgear colour', () => {
  const crown = (b) => {
    let k = 0
    for (let i = 3; i < b.p.length; i += 3) if (b.p[i + 1] > b.p[k + 1]) k = i
    return V().fromArray(b.c, k).normalize()
  }
  for (let id = 1; id <= 7; id++) {
    const far = new Batch()
    distantHead(far, id, 'walk', 0, 0)
    const { b, zones } = portrait(id, wearsHat('walk', id), true)
    near(crown(b).distanceTo(crown(far)), 0)
    const geometry = b.geom()
    const animate = expression(geometry, zones)
    const positions = geometry.attributes.position.array
    const neutral = positions.slice()
    animate(0.46, true)
    assert.notDeepEqual(positions, neutral)
    animate(1, false)
    assert.deepEqual(positions, neutral)
  }
})

test('carriers keep their grip on the rope and enclosed floors level in both directions', () => {
  const models = carriers()
  for (const [name, type] of [
    ['Cit Roc', 'six'],
    ['Pattemouche-Anfiteatro', 'cable_car'],
    ['Sestriere - Fraiteve', 'gondola'],
  ]) {
    const l = atlas.lifts.find((l) => l.name === name)
    const root = models.passing(type)
    for (const dir of [-1, 1]) {
      const r = l.ops.departure(5, dir, 10)
      assert.equal(r.type, type)
      for (const f of [0, 0.02, 0.33, 0.67, 0.98, 1]) {
        const q = carrierAt(r, l.ops.trip * f, cable)
        root.position.set(q.x, q.y, q.z)
        root.rotation.set(q.swing ?? 0, q.yaw, 0, 'YXZ')
        fitHanger(root, l, q)
        const [body, grip] = root.children
        const line = cable(l, q.s, dir)
        near(grip.getWorldPosition(V()).distanceTo(V(line.x, line.h, line.z)), 0)
        near(grip.rotation.x + root.rotation.x, line.pitch)
        near(body.rotation.x, 0)
        if (type !== 'six') near(root.rotation.x, 0)
      }
      if (type === 'six') {
        assert.deepEqual(
          [-1, 0, 1].map((lane) => seatOffset(r, lane)),
          [-0.93, 0.31, 1.55],
        )
        const body = root.children[0].geometry
        body.computeBoundingBox()
        const width = Math.max(body.boundingBox.max.x, -body.boundingBox.min.x)
        assert(width < l.gauge - 0.47)
        // Swinging around the bullwheel must clear the central pier.
        const station = l.stations[dir > 0 ? 1 : 0]
        for (let i = 0; i <= 100; i++) {
          const q = carrierAt(r, l.ops.trip + (l.ops.turn * i) / 100, cable)
          const [x, z] = station.local([q.x, q.z])
          const dx = Math.max(0, Math.abs(x) - 0.47),
            dz = Math.max(0, Math.abs(z - 3.8) - 0.8)
          assert(Math.hypot(dx, dz) > width)
        }
      }
    }
  }
})

test('Piazza tower cornices stay inside the established roof envelope', () => {
  for (const [, , color, radius, floors] of atlas.towers) {
    const g = tower(new Batch(), color, radius, floors)
    g.computeBoundingBox()
    near(g.boundingBox.max.y, (36.5 / 34) * floors * 3.05)
    near(g.boundingBox.max.x, (13.8 / 13) * radius)
    near(g.boundingBox.min.z, (-13.8 / 13) * radius)
  }
})

function modelData(name) {
  const bytes = readFileSync('public/' + name + '.glb')
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF')
  assert.equal(bytes.readUInt32LE(8), bytes.length)
  const data = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
  assert.equal(data.materials.length, 1)
  assert([...data.buffers, ...(data.images || [])].every((b) => !b.uri))
  return { data, bytes, start: 28 + bytes.readUInt32LE(12) }
}

function glb(name) {
  const { data, bytes, start: base } = modelData(name)
  return (name) => {
    const part = data.meshes[data.nodes.find((n) => n.name === name).mesh]
    const [p] = part.primitives
    const pos = data.accessors[p.attributes.POSITION]
    const buf = data.bufferViews[pos.bufferView]
    const start = base + (buf.byteOffset ?? 0) + (pos.byteOffset ?? 0)
    assert.equal(pos.componentType, 5126)
    assert.equal(buf.byteStride ?? 12, 12)
    return {
      ...pos,
      positions: new Float32Array(bytes.buffer, bytes.byteOffset + start, pos.count * 3),
      colors: p.attributes.COLOR_0 !== undefined,
      triangles: data.accessors[p.indices].count / 3,
      keys: part.extras?.targetNames,
    }
  }
}

test('the graded assets keep one embedded colour, tangent normal and roughness atlas across LODs', () => {
  const models = [
    'pietro',
    'nico',
    'alessio',
    'lou',
    'matteo',
    'celine',
    'kenji',
    'mara',
    'gioia',
    'noemie',
    'rider',
    'puffer',
    'shell',
    'anorak',
    'ski',
    'snowboard',
    'freestyle',
    'softboot',
    'hardboot',
    'spruce',
    'fir',
    'chalet',
    'cabin',
    'lodge',
    'hotel',
    'car',
    'boulder-granite',
    'boulder-slab',
  ]
  let added = 0
  for (const key of models) {
    const { data, bytes, start } = modelData(key)
    const { normalTexture, pbrMetallicRoughness: pbr } = data.materials[0]
    assert.equal(data.images.length, 3, key)
    assert.equal(data.textures.length, 3, key)
    assert(normalTexture.scale > 0 && normalTexture.scale <= 0.55, key)
    assert.equal(pbr.metallicFactor, key === 'car' ? 1 : 0, key)
    assert.equal(pbr.roughnessFactor, 1)
    const evergreen = key === 'spruce' || key === 'fir'
    const refs = [pbr.baseColorTexture, normalTexture, pbr.metallicRoughnessTexture]
    assert.deepEqual(
      refs.map((ref) => {
        const texture = data.textures[ref.index]
        return texture.source ?? texture.extensions?.EXT_texture_webp?.source
      }),
      evergreen ? [0, 2, 1] : [0, 1, 2],
      key,
    )
    data.images.forEach((im, i) => {
      const { byteOffset, byteLength } = data.bufferViews[im.bufferView]
      const offset = start + byteOffset
      assert.equal(byteOffset % 4, 0)
      assert(offset + byteLength <= bytes.length && byteLength > 64)
      if (evergreen && i === 0) {
        assert.equal(im.mimeType, 'image/webp')
        assert.equal(bytes.toString('ascii', offset, offset + 4), 'RIFF')
        assert.equal(bytes.toString('ascii', offset + 8, offset + 12), 'WEBP')
        assert.equal(data.materials[0].alphaMode, 'MASK')
      } else {
        const roughness = i === pbr.metallicRoughnessTexture.index
        assert.equal(im.mimeType, roughness ? 'image/png' : 'image/jpeg')
        assert.equal(bytes.readUInt16BE(offset), roughness ? 0x8950 : 0xffd8)
      }
      if (i > 0) added += byteLength
    })
    for (const m of data.meshes)
      for (const p of m.primitives) {
        assert.equal(p.material, 0, key)
        assert(Number.isInteger(p.attributes.NORMAL) && Number.isInteger(p.attributes.TEXCOORD_0), key)
      }
  }
  assert(added < 3 * 1024 * 1024, 'extra material maps exceed 3 MiB')
})

test('both rock LODs sit below the snow plane and fit the two collision circles', () => {
  for (const key of ['boulder-granite', 'boulder-slab']) {
    const rock = glb(key)
    for (const label of ['Outcrop', 'OutcropDistant']) {
      const m = rock(label)
      assert(m.triangles <= (label === 'OutcropDistant' ? 300 : 1800))
      assert(m.min[1] < -0.35 && m.max[1] > 0.95 && m.max[1] <= 0.98)
      for (let i = 0; i < m.positions.length; i += 3) {
        const x = m.positions[i],
          y = m.positions[i + 1],
          z = m.positions[i + 2]
        if (y <= 0) continue
        assert(Math.hypot(x, z) <= 0.93 || (y <= 0.46 && Math.hypot(x - 0.61, z + 0.41) <= 0.52), key)
      }
    }
  }
})

test('the two self-contained Blender exports share scale and origin between detail levels', () => {
  for (const [asset, name] of [
    ['pietro', 'Pietro'],
    ['cit-roc', 'Canopy'],
  ]) {
    const model = glb(asset)
    const near = model(name),
      far = model(name + 'Distant')
    assert(far.triangles < near.triangles * 0.2)
    for (const key of ['min', 'max'])
      for (let i = 0; i < 3; i++) assert(Math.abs(far[key][i] - near[key][i]) < 0.02)
    if (name === 'Pietro') {
      assert.deepEqual(near.keys, ['Speak', 'Blink'])
      assert(near.min[1] > -0.2 && near.max[1] > 0.17 && near.max[1] < 0.2)
    } else {
      assert(near.min[1] > 1 && near.max[2] > 8 && near.min[2] < -4)
    }
  }
})

test('ground-floor masonry sits on all four sides of the surveyed foundation', () => {
  for (const key of ['hotel', 'cabin', 'chalet', 'lodge']) {
    const g = glb(key)(key[0].toUpperCase() + key.slice(1))
    near(g.min[1], 0)
    near(g.max[1], 1)
    const p = g.positions
    // Sample both corners of the front and rear. A projecting porch can
    // leave metres of daylight under a lodge if used as the wall line.
    for (const x of [-0.5, 0.5])
      for (const z of [-0.5, 0.5]) {
        let delta = Infinity
        for (let i = 0; i < p.length; i += 3)
          if (p[i + 1] < 0.04) delta = Math.min(delta, Math.hypot(p[i] - x, p[i + 2] - z))
        assert(delta < 0.023, key + ' street corner error ' + delta)
      }
  }
})

test('board and ski lengths, boot soles, car contact and conifer scales match their rigs', () => {
  for (const [label, length] of [
    ['Snowboard', 1.692],
    ['Freestyle', 1.692],
    ['Ski', 1.6],
    ['Car', 4.4],
    ['Hardboot', 0.336],
    ['Softboot', 0.336],
  ]) {
    const g = glb(label.toLowerCase())(label)
    assert(Math.abs(g.max[2] - g.min[2] - length) < 0.002, label)
    assert(g.min[1] >= -0.0001 && g.min[1] < 0.012)
    if (label === 'Car' || label.endsWith('boot')) continue
    let highest = 0
    const p = g.positions
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 2]) < 0.36) highest = Math.max(highest, p[i + 1])
    assert(Math.abs(highest - 0.036) < 0.002, label + ' deck height ' + highest)
    assert(g.max[1] > 0.1)
  }
  for (const name of ['Fir', 'Spruce']) {
    const tree = glb(name.toLowerCase())(name)
    near(tree.min[1], 0)
    near(tree.max[1], 12)
    assert(tree.triangles < 3000)
  }
})

test('all four crossover tyres settle into the snow at each base on both terrain grids', () => {
  const car = new Group()
  const snow = createSnowSurface(atlas.runs)
  const vertices = glb('car')('Car').positions
  for (const area of atlas.areas) {
    const dist = (l) => distance(area.p, l.p[0])
    const lift = atlas.lifts.reduce((a, b) => (dist(a) < dist(b) ? a : b))
    const { p, yaw } = baseArrival(area, lift)
    for (const step of [1.5, 2]) {
      parkCar(car, p, yaw, villageSurface(height, snow, step))
      car.updateMatrixWorld()
      const clearance = [Infinity, Infinity, Infinity, Infinity]
      // Probe the shipped tread vertices against the continuous survey
      // surface, independently of the four anchors used for parking.
      for (let k = 0; k < vertices.length; k += 3) {
        if (vertices[k + 1] > 0.14) continue
        const wheel = Number(vertices[k] > 0) + 2 * Number(vertices[k + 2] > 0)
        const { x, y, z } = V().fromArray(vertices, k).applyMatrix4(car.matrixWorld)
        clearance[wheel] = Math.min(clearance[wheel], y - height(x, z) - snow.pisteHeight(x, z))
      }
      for (const gap of clearance) assert(gap > -0.035 && gap < 0.007, area.name + ' · tyre gap ' + gap)
    }
  }
})

test('each generated portrait retains speech and eye-line alignment when simplified', () => {
  const far = glb('guests')
  for (const label of [
    'Pietro',
    'Gioia',
    'Matteo',
    'Celine',
    'Noemie',
    'Kenji',
    'Mara',
    'Alessio',
    'Lou',
    'Nico',
  ]) {
    const read = glb(label.toLowerCase()),
      head = read(label)
    assert.deepEqual(head.keys, ['Speak', 'Blink'])
    const small = far(label)
    assert(small.colors && small.triangles <= 180)
    for (const lod of [read(label + 'Distant'), small]) {
      assert(lod.triangles < head.triangles * 0.4)
      assert(Math.abs(lod.max[1] - head.max[1]) < 0.025, label)
      assert(Math.abs(lod.min[1] - head.min[1]) < 0.025, label)
    }
  }
})

test('all 21 guest colour and cut combinations follow the same moving joints', async () => {
  const pack = await new GLTFLoader().parseAsync(
    Uint8Array.from(readFileSync('public/guests.glb')).buffer,
    '',
  )
  const looks = new Set()
  for (let id = 1; id <= 7; id++) {
    for (let variant = 0; variant < 3; variant++) {
      const name = cut(id, variant)
      const g = glb(name)(name[0].toUpperCase() + name.slice(1))
      assert(g.max[0] > 0.78 && g.min[0] < -0.78 && g.max[1] > 1.5)
      const rig = person('walk', id, 'sample')
      const skin = skinSuit(
        pack.scene.getObjectByName(name[0].toUpperCase() + name.slice(1)),
        'distant-' + name,
        id,
        rig,
      )
      looks.add(skin.geometry)
      const { position, skinWeight } = skin.geometry.attributes
      const left = V()
      for (const step of [0, 2.2]) {
        rig.pose(0, step, 0.8)
        rig.root.updateMatrixWorld()
        left.set(0, 0, 0)
        for (let i = 0; i < position.count; i++) {
          const v = skin.applyBoneTransform(i, V().fromBufferAttribute(position, i))
          assert(Number.isFinite(v.length()) && v.length() < 2.3)
          near(skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i), 1)
          if (position.getX(i) < -0.7) left.copy(v)
        }
        assert(left.distanceTo(rig.limbs[0].hand.getWorldPosition(V())) < 0.2)
      }
    }
  }
  assert.equal(looks.size, 21)
  const rider = glb('rider')('Rider')
  assert(rider.triangles < 15000 && rider.max[1] > 1.5)
})
