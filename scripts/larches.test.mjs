import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import {
  BoxGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Scene,
  Texture,
} from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { cutout, prepareLarches } from '../src/conifers.js'
import { playerRadius } from '../src/contacts.js'
import { forest, kinds, larchMix, species } from '../src/forest.js'
import { V, random } from '../src/geometry.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { terrainShade } from '../src/terrainShade.js'
import { woodland } from '../src/woods.js'
import { height } from './height.mjs'

const larches = ['golden', 'bare']

test('the distant shadow transmits more light through bare branches and still overlaps', () => {
  const shade = terrainShade(false)
  shade.direction.value.set(0.6, 0.8, 0)
  function shadow(cover, copies = 1) {
    shade.reset(0, 0)
    for (let i = 0; i < copies; i++) shade.tree(0, 0, 1, cover)
    return shade.texture.image.data.reduce((a, b) => a + b, 0)
  }
  const full = shadow()
  assert(full > 0)
  for (const cover of [0.45, 0.75, 1]) {
    const single = shadow(cover)
    assert(Math.abs(single / full - cover) < 0.015)
    const pair = shadow(cover, 2)
    assert(pair > single && pair < 2 * single)
  }
})

test('a missing or failed painter falls back to inline art and releases its worker', async (t) => {
  const before = { Worker: globalThis.Worker, OffscreenCanvas: globalThis.OffscreenCanvas }
  t.after(() => Object.assign(globalThis, before))
  globalThis.OffscreenCanvas = undefined
  assert.deepEqual(await prepareLarches(), {})
  globalThis.OffscreenCanvas = class {}
  let terminated = 0
  globalThis.Worker = class {
    postMessage() {
      queueMicrotask(() => this.onerror(new Event('error')))
    }
    terminate() {
      terminated++
    }
  }
  assert.deepEqual(await prepareLarches(), {})
  assert.equal(terminated, 1)
})

// Stand in for the canvas so the real woodland can be built without a page.
const pen = new Proxy(
  {},
  {
    get: (state, key) => {
      if (key in state) return state[key]
      if (key === 'getImageData') return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
      return () => ({ addColorStop() {} })
    },
    set: (state, key, value) => ((state[key] = value), true),
  },
)
function plantWoods(t, small, terrain) {
  const before = { document: globalThis.document, matchMedia: globalThis.matchMedia }
  t.after(() => Object.assign(globalThis, before))
  globalThis.document = { createElement: () => ({ getContext: () => pen }) }
  globalThis.matchMedia = () => ({ matches: small })
  const scene = new Scene()
  const contacts = []
  const shade = { direction: { value: V(0, 1, 0) }, texture: {}, reset() {}, tree() {}, house() {} }
  const woods = woodland(scene, { grain: new Texture(), shade, ...terrain }, [], contacts)
  return { scene, contacts, ...woods }
}

// Every drawn tree by position, with the layer, matrix and colour it was given.
function standing(scene) {
  const trees = new Map()
  for (const mesh of scene.children) {
    const [kind, layer] = mesh.name.split('-')
    if (!kinds.includes(kind) || layer === 'branches') continue
    for (let i = 0; i < mesh.count; i++) {
      const matrix = [...mesh.instanceMatrix.array.slice(i * 16, i * 16 + 16)]
      const id = matrix[12] + ',' + matrix[14]
      assert(!trees.has(id), 'a tree is drawn twice')
      const color = [...mesh.instanceColor.array.slice(i * 3, i * 3 + 3)]
      trees.set(id, { kind, layer, matrix, color })
    }
  }
  return trees
}
function sculpture(kind) {
  const model = new Group()
  const mesh = new Mesh(new BoxGeometry(1, 3, 1), new MeshBasicMaterial())
  mesh.name = kind + '-model'
  return model.add(mesh)
}

function census(h, across = 3600) {
  const count = [0, 0, 0, 0]
  for (let x = 0; x < across; x += 24)
    for (let z = 0; z < across; z += 24)
      count[species(x, z, h, Math.imul(x + 7, 7049383) ^ Math.imul(z, 85115771))]++
  const total = count.reduce((a, b) => a + b)
  return Object.fromEntries(kinds.map((kind, i) => [kind, count[i] / total]))
}

test('larches thicken towards the treeline and lose their needles on the way up', () => {
  const [valley, middle, high] = [1400, 1900, 2250].map((h) => census(h))
  const larch = (stand) => stand.golden + stand.bare
  assert(larch(valley) > 0.06 && larch(valley) < larch(middle) && larch(middle) < larch(high))
  assert(larch(high) < 0.5, 'evergreens still hold the forest together')
  assert(valley.golden > valley.bare * 3)
  assert(middle.golden > middle.bare && middle.bare > valley.bare)
  assert(high.bare > high.golden * 2)
  for (const stand of [valley, middle, high]) assert(stand.spruce > 0.2 && stand.snowy > 0.2)
})

test('groves along one contour range from evergreen to mostly larch', () => {
  const shares = [],
    needles = []
  for (let x = -6000; x < 6000; x += 90)
    for (let z = -6000; z < 6000; z += 90) {
      const { larch, golden } = larchMix(x, z, 2050)
      assert(larch > 0 && larch < 1 && golden > 0 && golden < 1)
      shares.push(larch)
      needles.push(golden)
      // A grove fades into its neighbour without a visible border.
      const near = larchMix(x + 2, z + 2, 2051)
      assert(Math.abs(near.larch - larch) < 0.08 && Math.abs(near.golden - golden) < 0.06)
    }
  for (const list of [shares, needles]) list.sort((a, b) => a - b)
  const at = (list, f) => list[Math.floor(list.length * f)]
  assert(at(shares, 0.1) < 0.12 && at(shares, 0.9) > 0.5)
  assert(at(needles, 0.9) - at(needles, 0.1) > 0.3)
})

test('a tree is the same species on every device and after its tile is reloaded', () => {
  const visited = (visit, x, z) => {
    const trees = new Map()
    visit(
      x,
      z,
      (X, Z, h, d, id, k, kind) => {
        assert.equal(kind, species(X, Z, h, id))
        if (d < 120 ** 2) trees.set(X + ',' + Z, kind)
      },
      () => {},
    )
    return trees
  }
  const terrain = { land: () => 1, height: (x) => 1950 + x * 0.3 }
  const visit = forest(terrain, false)
  const first = visited(visit, 0, 0)
  assert.equal(new Set(first.values()).size, 4)
  assert.deepEqual(visited(forest(terrain, true), 0, 0), first)
  visited(visit, 9000, 9000)
  assert.deepEqual(visited(visit, 0, 0), first)
})

for (const small of [false, true]) {
  const device = small ? 'touch' : 'desktop'
  test(device + ' backing away changes the detail of a larch and nothing else', (t) => {
    const ground = (x, z) => 2040 + x * 0.12 - z * 0.05
    const { scene, contacts, move, sculpt } = plantWoods(t, small, { land: () => 1, height: ground })
    const span = small ? 19 : 22
    const known = new Map(),
      layers = new Map(),
      circles = new Map()
    let touched = 0
    function look(x) {
      move(x, 0)
      const trees = standing(scene)
      for (const [id, { kind, layer, matrix, color }] of trees) {
        const seen = known.get(id)
        if (seen) assert.deepEqual({ kind, matrix, color }, seen)
        else known.set(id, { kind, matrix, color })
        if (larches.includes(kind)) layers.set(id, (layers.get(id) ?? new Set()).add(layer))
      }
      const placed = new Set()
      for (const circle of contacts) {
        if (circle[3] !== 'tree') continue
        const id = circle[0] + ',' + circle[1]
        const { matrix, layer, kind } = trees.get(id)
        // The footprint comes from the tree itself, however it is drawn.
        const breadth = Math.hypot(matrix[0], matrix[2])
        assert(Math.abs(circle[2] - playerRadius - 0.32 * breadth) < 1e-5)
        assert(Math.abs(circle[4] - 11.51 * matrix[5]) < 1e-4)
        if (circles.has(id)) assert.deepEqual(circle, circles.get(id))
        else circles.set(id, [...circle])
        if (larches.includes(kind) && layer === 'far') touched++
        placed.add(id)
      }
      // Everything within reach is solid, including trees on the simple card.
      for (const [id, { matrix }] of trees)
        assert.equal(placed.has(id), (matrix[12] - x) ** 2 + matrix[14] ** 2 < 45 ** 2, id)
    }
    function backUp() {
      for (let i = 0; i <= 6; i++) look(i * span)
      for (let i = 5; i >= 0; i--) look(i * span)
    }
    // First on the procedural trees alone, as when a model is missing.
    assert.equal(sculpt('golden', null), false)
    assert.equal(sculpt('bare', new Group()), false)
    backUp()
    const swapped = () => [...layers.values()].filter((set) => set.size > 1).length
    assert(swapped() > 20, swapped() + ' larches changed detail')
    assert(![...layers.values()].some((set) => set.has('model')))
    assert(touched > 0, 'some solid trees are already on the simple card')
    // Then with models arriving in the middle of the ride.
    for (const kind of larches) assert.equal(sculpt(kind, sculpture(kind)), true)
    backUp()
    for (const kind of larches) {
      const used = [...layers].filter(([id, set]) => known.get(id).kind === kind && set.has('model'))
      assert(used.length > 2, kind + ' models in use')
      const { geometry } = scene.getObjectByName(kind + '-model')
      geometry.computeBoundingBox()
      assert(Math.abs(geometry.boundingBox.min.y) < 1e-6 && Math.abs(geometry.boundingBox.max.y - 12) < 1e-6)
    }
  })
}

function resort() {
  const read = (file) => readFileSync(new URL('../public/' + file, import.meta.url))
  const snow = createSnowSurface(JSON.parse(read('atlas.json')).runs)
  const mask = gunzipSync(read('cover.vl'))
  function land(x, z) {
    const i = Math.floor((x + 20000) / 5),
      j = Math.floor((z + 9000) / 5)
    return (mask[(i + j * 5600) >>> 2] >>> ((i & 3) * 2)) & 3
  }
  const forestClear = (x, z) => snow.contains(x, z)
  return { height, land, forestClear }
}

test('the fullest views in the resort fit their buffers without borrowing a species', (t) => {
  const terrain = resort()
  // The stands with the most spruce, golden and bare larch beside any piste.
  for (const small of [false, true]) {
    const { scene, move } = plantWoods(t, small, terrain)
    for (const [x, z] of [
      [-2518, -5881],
      [-1759, -6023],
      [-3866, -1263],
      [-1406, -4743],
    ]) {
      move(x, z)
      let drawn = 0
      for (const kind of kinds) {
        const far = scene.getObjectByName(kind + '-far')
        assert(far.count < far.instanceMatrix.count * 0.95, kind + ' ' + far.count)
        drawn += far.count
      }
      assert(drawn > (small ? 15000 : 30000))
      for (const { kind, matrix } of [...standing(scene).values()].slice(0, 4000)) {
        const [X, Z] = [matrix[12], matrix[14]]
        const id = Math.imul(X * 100, 7049383) ^ Math.imul(Z * 100, 85115771)
        assert.equal(kind, kinds[species(X, Z, height(X, Z), id)])
      }
    }
  }
})

test('every larch beside the rider keeps its model in the densest groves', (t) => {
  const terrain = resort()
  for (const small of [false, true]) {
    const { scene, move, sculpt } = plantWoods(t, small, terrain)
    for (const kind of larches) sculpt(kind, sculpture(kind))
    let most = 0
    // On and off piste, the peaks for golden and bare on each device.
    for (const [x, z] of [
      [-1360, -5840],
      [-160, 1520],
      [560, -6640],
      [-320, -5440],
    ]) {
      move(x, z)
      for (const kind of larches) {
        const [model, close] = ['model', 'close'].map((layer) => scene.getObjectByName(kind + '-' + layer))
        assert(model.count < model.instanceMatrix.count, kind + ' ' + model.count)
        assert(close.count < close.instanceMatrix.count, kind + ' ' + close.count)
        most = Math.max(most, model.count)
      }
    }
    assert(most > (small ? 20 : 60), 'these are still the densest groves')
  }
})

test('all four species keep their models in dense off-piste groves', (t) => {
  const terrain = resort()
  for (const small of [false, true]) {
    const { scene, move, sculpt } = plantWoods(t, small, terrain)
    for (const kind of kinds) sculpt(kind, sculpture(kind))
    // Peak stands sampled every 8 m on the resort cover map. Count only the
    // trees eligible for a sculpted model at this device's detail distance.
    const groves = small
      ? [
          [-17128, 9136, 'spruce', 79],
          [6320, 336, 'snowy', 86],
          [-4904, 5632, 'golden', 38],
          [-15248, 6968, 'bare', 42],
        ]
      : [
          [-17280, -3328, 'spruce', 212],
          [-16848, 10240, 'snowy', 156],
          [-4904, 5624, 'golden', 81],
          [-15264, 6976, 'bare', 90],
        ]
    for (const [x, z, kind, eligible] of groves) {
      const model = scene.getObjectByName(kind + '-model')
      const close = scene.getObjectByName(kind + '-close')
      // Move far enough to refresh the stand. A tree still inside the near
      // radius must never trade places with a newly visible neighbour.
      const before = new Map()
      const step = small ? 14 : 19
      for (const offset of [0, step, -step]) {
        move(x + offset, z)
        if (!offset) assert.equal(model.count, eligible, kind)
        if (!larches.includes(kind)) assert.equal(close.count, 0, kind)
        for (const mesh of [model, close]) {
          const m = mesh.instanceMatrix.array
          for (let i = 0; i < mesh.count * 16; i += 16) {
            const id = m[i + 12] + ',' + m[i + 14]
            if (!offset) before.set(id, mesh.name)
            else if (before.has(id)) assert.equal(mesh.name, before.get(id), id)
          }
        }
      }
    }
  }
})

test('thin twigs keep their density and colour through every mipmap', () => {
  const size = 128,
    threshold = 0.29
  const source = new Uint8ClampedArray(size * size * 4)
  const rng = random(8)
  // One texel wide golden twigs over a third of an otherwise empty sheet.
  for (let i = 0; i < 40; i++) {
    const y = Math.floor(rng() * size)
    for (let x = 0; x < size; x++) source.set([210, 150, 60, 255], (x + y * size) * 4)
  }
  const levels = cutout(source, size, size, threshold)
  assert.deepEqual(
    levels.map((l) => l.width),
    [128, 64, 32, 16, 8, 4, 2, 1],
  )
  // Canvas rows start at the top and texture rows at the bottom.
  const corner = new Uint8ClampedArray(64)
  corner.set([10, 20, 30, 255], 0)
  assert.deepEqual([...cutout(corner, 4, 4, threshold)[0].data.slice(48, 52)], [10, 20, 30, 255])
  const cover = ({ data }) =>
    data.filter((v, i) => i % 4 === 3 && v / 255 > threshold).length / (data.length / 4)
  const first = cover(levels[0])
  for (const level of levels.slice(1, 4))
    assert(cover(level) > first * 0.85, 'twigs thin out at ' + level.width)
  for (const { data } of levels.slice(0, 4))
    for (let i = 0; i < data.length; i += 4) assert(data[i] > 150, 'dark fringe')
  // An empty sheet has nothing to preserve.
  for (const { data } of cutout(new Uint8ClampedArray(64), 4, 4, threshold))
    assert(data.every((v) => v === 0))
})

test('each larch model can be missing on its own', (t) => {
  const terrain = { land: () => 1, height: () => 2040 }
  let expected
  for (const present of [[], ['golden'], ['bare'], larches]) {
    const { scene, contacts, move, sculpt } = plantWoods(t, false, terrain)
    for (const kind of larches)
      assert.equal(sculpt(kind, present.includes(kind) ? sculpture(kind) : null), present.includes(kind))
    move(600, 300)
    const trees = [...standing(scene).values()]
    for (const kind of larches) {
      const layers = new Set(trees.filter((tree) => tree.kind === kind).map((tree) => tree.layer))
      assert.deepEqual(
        [...layers].sort(),
        present.includes(kind) ? ['close', 'far', 'model'] : ['close', 'far'],
      )
    }
    // Trees and footprints are the same whichever files arrived.
    const forest = trees.map(({ kind, matrix, color }) => [kind, ...matrix, ...color].join()).sort()
    const solid = contacts.map(String)
    expected ??= { forest, solid }
    assert.deepEqual({ forest, solid }, expected)
  }
})

test('loading evergreen models changes neither tree positions nor trunk collisions', (t) => {
  const terrain = { land: () => 1, height: () => 1570 }
  for (const primary of [false, true]) {
    const { scene, contacts, move, sculpt } = plantWoods(t, false, terrain)
    const record = () => {
      move(600, 300)
      const forest = [...standing(scene).values()]
        .filter(({ kind }) => !larches.includes(kind))
        .map(({ kind, matrix, color }) => [kind, ...matrix, ...color].join())
        .sort()
      return { forest, contacts: contacts.map(String) }
    }
    const expected = record()
    assert(expected.contacts.length)
    for (const variant of [!primary, primary]) {
      for (const kind of ['spruce', 'snowy']) assert(sculpt(kind, sculpture(kind), variant))
      assert.deepEqual(record(), expected)
    }
    for (const kind of ['spruce', 'snowy']) {
      assert.equal(scene.getObjectByName(kind + '-close').count, 0)
      assert(scene.getObjectByName(kind + '-model').count > 0)
      assert(scene.getObjectByName(kind + '-alternate').count > 0)
    }
  }
})

test('a cut-out model keeps its alpha threshold', (t) => {
  const { scene, sculpt } = plantWoods(t, false, { land: () => 1, height: () => 2040 })
  const model = sculpture('golden')
  model.children[0].material = new MeshStandardMaterial({ alphaTest: 0.5, side: DoubleSide })
  assert.equal(sculpt('golden', model), true)
  const { material } = scene.getObjectByName('golden-model')
  assert.equal(material.alphaTest, 0.5)
  assert.equal(material.side, DoubleSide)
})

// These files are optional. Check each one against the agreed dimensions and
// the procedural tree it replaces as soon as it is added.
for (const [name, budget] of [
  ['larch-golden', 2800],
  ['larch-bare', 2400],
  ['larice', 4600],
  ['peccio', 4950],
  ['cembra', 4500],
  ['fir', 2600],
  ['spruce', 2750],
]) {
  const path = new URL('../public/' + name + '.glb', import.meta.url)
  test(
    name + ' stands 12 m tall with its trunk inside the collision circle',
    { skip: !existsSync(path) },
    async () => {
      const raw = readFileSync(path)
      assert(raw.length < 512 * 1024, name + ' exceeds the close tree budget')
      const gltf = JSON.parse(raw.toString('utf8', 20, 20 + raw.readUInt32LE(12)))
      assert.equal(gltf.materials.length, 1)
      const material = gltf.materials[0]
      assert.equal(material.alphaMode, 'MASK')
      assert(material.doubleSided && material.alphaCutoff > 0)
      assert.equal(material.pbrMetallicRoughness.metallicFactor, 0)
      assert(material.normalTexture.scale > 0 && material.normalTexture.scale < 0.55)
      assert.equal(gltf.images.length, 3)
      assert(gltf.images.every((image) => !image.uri && Number.isInteger(image.bufferView)))
      const loader = new GLTFLoader().register(() => ({
        name: 'geometry',
        loadMaterial: async () => new MeshBasicMaterial(),
      }))
      const { scene } = await loader.parseAsync(Uint8Array.from(raw).buffer, '')
      scene.updateMatrixWorld()
      const meshes = []
      scene.traverse((node) => node.isMesh && meshes.push(node))
      assert.equal(meshes.length, 1, 'one mesh with one material')
      const geometry = meshes[0].geometry.applyMatrix4(meshes[0].matrixWorld)
      geometry.computeBoundingBox()
      const { min, max } = geometry.boundingBox
      assert(Math.abs(min.y) < 0.02 && Math.abs(max.y - 12) < 0.02, `from ${min.y} to ${max.y} m`)
      const { position } = geometry.attributes
      const index = geometry.index?.array ?? Array.from({ length: position.count }, (_, i) => i)
      assert(index.length / 3 <= budget, index.length / 3 + ' triangles')
      // Slice every edge at the snow line, 49 cm above the base of the model.
      let root = 0,
        crown = 0
      const a = V(),
        b = V()
      for (let i = 0; i < position.count; i++) {
        const radius = Math.hypot(position.getX(i), position.getZ(i))
        // The game adds lean per instance. Keep the exported leader upright.
        if (position.getY(i) === max.y) assert(radius < 0.21, 'tip leans more than one degree')
        crown = Math.max(crown, radius)
      }
      for (let i = 0; i < index.length; i++) {
        a.fromBufferAttribute(position, index[i])
        b.fromBufferAttribute(position, index[i % 3 === 2 ? i - 2 : i + 1])
        if (a.y > 0.49 === b.y > 0.49) continue
        a.lerp(b, (0.49 - a.y) / (b.y - a.y))
        root = Math.max(root, Math.hypot(a.x, a.z))
      }
      // The narrowest tree at full lean on both axes still has to fit inside
      // its circle of 0.32 m times its breadth. That allows about 0.28 m.
      const shift = Math.hypot(0.044, 0.044) * 0.49
      assert(root > 0.08, 'the trunk meets the snow')
      assert(root * 0.79 + shift <= 0.32 * 0.79, `trunk reaches ${root.toFixed(3)} m at the snow`)
      assert(crown < 3.31, `crown reaches ${crown.toFixed(2)} m`)
    },
  )
}
