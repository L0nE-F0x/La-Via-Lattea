import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three/webgpu'
import { uniform } from 'three/tsl'
import { probeAt } from '../src/alpine-surface.js'
import { daylight } from '../src/daylight.js'
import { sources, streetMap } from '../src/village-spill.js'
import { entrances } from '../src/entrances.js'
import { liftLines } from '../src/lift-lines.js'
import { fitDoor, villageSurface } from '../src/base-ground.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { height } from './height.mjs'
import { resolveVillagePlaces } from '../src/village-landmark-sites.js'
import { tower, rossa } from '../src/towers.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))

test('a complete turn in every village has a skyline strip, with a separate view at the cinema', () => {
  for (const [i, area] of atlas.areas.entries()) assert.equal(probeAt(...area.p), i ? i + 1 : 0)
  assert.equal(probeAt(-74, 186), 1)
  assert.equal(probeAt(165, 199), 0)
  for (const [name, w, h] of [
    ['surfaces', 2048, 2048],
    ['skyline', 1536, 3840],
  ]) {
    const map = readFileSync('public/village/' + name + '.webp')
    assert.equal(map.toString('ascii', 8, 16), 'WEBPVP8 ')
    assert.equal(map.readUInt16LE(26) & 16383, w)
    assert.equal(map.readUInt16LE(28) & 16383, h)
  }
})

test('the six Blender fittings are floor aligned, single part PBR meshes with measured sizes', () => {
  const dimensions = {
    rosone: [0.87, 0.87, 0.12],
    lanterna: [0.285, 0.57, 0.27],
    abete: [0.76, 1.38, 0.76],
    fioriera: [1.58, 0.61, 0.48],
    festone: [2.5, 0.48, 0.2],
    scuro: [0.54, 1.42, 0.085],
  }
  for (const [name, size] of Object.entries(dimensions)) {
    const f = readFileSync('public/' + name + '.glb')
    const g = JSON.parse(f.toString('utf8', 20, 20 + f.readUInt32LE(12)))
    assert.equal(g.meshes.length, 1, name)
    assert.equal(g.meshes[0].primitives.length, 1)
    const prim = g.meshes[0].primitives[0],
      mat = g.materials[prim.material]
    assert(
      mat.normalTexture &&
        mat.pbrMetallicRoughness.metallicRoughnessTexture &&
        mat.pbrMetallicRoughness.baseColorTexture,
    )
    const { min, max } = g.accessors[prim.attributes.POSITION]
    assert(Math.abs(min[1]) < 0.002)
    for (let i = 0; i < 3; i++) assert(Math.abs(max[i] - min[i] - size[i]) < 0.002, name)
  }
})

test('shop and café lamps use the public service coordinates and stay finite from day to dusk', () => {
  const ground = liftLines(atlas, height)
  const snow = createSnowSurface(atlas.runs)
  const surface = villageSurface(height, snow, 1.5)
  const doors = entrances(atlas, ground, height).map((d) => fitDoor(d, surface))
  const places = resolveVillagePlaces(atlas, height, snow).map(({ service }) => ({ service }))
  const { near, lights, addCafes } = sources(doors, [[162, 199]], height)
  addCafes(places)
  assert.equal(places.length, 9)
  assert.equal(near.length, doors.length + 5 + 9)
  assert(near.every((v) => Number.isFinite(v.lengthSq())))
  assert(lights.every((l) => l.every(Number.isFinite)))
  const scene = new T.Scene()
  const sky = daylight(
    scene,
    new T.Texture(),
    uniform(new T.Vector3()),
    uniform(0),
    uniform(0),
    uniform(new T.Vector2()),
  )
  sky.weather('Live', true)
  sky.setResort({ counter: new T.Group(), hut: new T.Group(), lanterns: near }, [])
  const bulbs = scene.children.filter((v) => v.isPointLight)
  assert.equal(bulbs.length, 3)
  for (const hour of [12, 17.45, 21]) {
    sky.setHour(hour)
    for (const {
      service: [x, z],
    } of places) {
      sky.focus(new T.Vector3(x, height(x, z), z))
      assert(bulbs.every((v) => Number.isFinite(v.intensity) && Number.isFinite(v.position.lengthSq())))
      assert.equal(
        bulbs.some((v) => v.intensity > 0 && Math.hypot(v.position.x - x, v.position.z - z) < 0.1),
        hour !== 12,
      )
    }
  }
})

test('street light map snaps to the same ground texels without thrashing at tile boundaries', (t) => {
  const rows = []
  const c = new Proxy({ setTransform: (...m) => rows.push(m) }, { get: (o, k) => o[k] ?? (() => {}) })
  globalThis.document = { createElement: () => ({ getContext: () => c }) }
  t.after(() => delete globalThis.document)
  const refresh = streetMap({ buildings: [[10, 20, 8, 5, 1.41]] }, [], [])
  for (const p of [
    [0, 0],
    [32, 0],
    [33, 0],
    [49, 0],
    [32, 0],
    [31, 0],
    [17, 0],
    [0, 0],
  ])
    refresh(p)
  assert.deepEqual(rows, [
    [2, 0, 0, 2, 256, 256],
    [2, 0, 0, 2, 128, 256],
    [2, 0, 0, 2, 256, 256],
  ])
})

test('timber coordinates and glass tags remain aligned after curved, pitched and plain faces', async (t) => {
  t.mock.method(T.TextureLoader.prototype, 'load', () => new T.Texture())
  const paint = new Proxy({}, { get: () => () => paint })
  globalThis.document = { createElement: () => ({ getContext: () => paint }) }
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    delete globalThis.document
    delete globalThis.matchMedia
  })
  const { Buildings } = await import('../src/lodges.js')
  const b = new Buildings()
  b.box(0xabaaca, 0, 0, 0, 0.28, 4, 0.35, 0.2, 1.41)
  const g = tower(b, rossa, 8, 7)
  const { position, cut, facade } = g.attributes
  assert.equal(cut.count, position.count)
  assert.equal(facade.count, position.count)
  assert.equal(cut.getZ(0), 4)
  assert.equal(cut.getY(0), 0)
  assert.equal(cut.getX(0), 4)
  for (const a of [cut, facade]) assert(a.array.every(Number.isFinite))
  assert(facade.array.some((v, i) => i % 2 && v === -2))
})
