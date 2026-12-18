import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { decodeTowns, visitKey } from '../src/town-field.js'
import { spelling, streetsIndex, matches, categories } from '../src/street-index.js'

const read = (path) => readFileSync('public/towns/' + path)
const bytes = new Uint8Array(gunzipSync(read('districts.vl')))
const { districts } = decodeTowns(bytes.buffer)
const survey = (id) => JSON.parse(read(id + '.json'))

test('each map result has coordinates and dated sources, even anonymous parking areas', () => {
  for (const { id } of districts) {
    const town = survey(id)
    const { entries, bounds } = streetsIndex(town)
    assert(bounds.every(Number.isFinite))
    assert(entries.length >= town.places.length)
    const spaces = entries.filter((q) => q.kind === 'parking')
    assert(spaces.length >= town.coverage.parkingGroups)
    for (const [idx, q] of entries.entries()) {
      const why = id + ' ' + q.name
      assert.equal(q.index, idx, why)
      assert(q.name && q.note && q.text, why)
      assert(categories.includes(q.category), why)
      assert(q.p.length === 2 && q.p.every(Number.isFinite), why)
      assert(!q.paths || q.bounds.every(Number.isFinite), why)
      const dates = Object.values(q.source)
      assert(dates.length && dates.every((d) => /^\d{4}-\d\d-\d\d$/.test(d)), why)
      if (q.anonymous) assert(!q.destination && q.note.includes('unconfirmed'), why)
    }
  }
})

test('all offered walks have the same town, place, viewpoint and heading on the mountain', () => {
  const keys = new Set()
  for (const d of districts) {
    const town = survey(d.id)
    const { entries } = streetsIndex(town)
    const routes = entries.filter((q) => q.walk)
    assert.equal(routes.length, town.coverage.walks)
    assert.equal(routes.length, Object.keys(d.visits).length)
    for (const q of routes) {
      const { area, key } = visitKey(q.destination)
      assert.equal(area, d.area)
      assert(!keys.has(key), q.destination)
      keys.add(key)
      assert.equal(key, q.walk.key)
      const { p, yaw, look } = q.walk
      assert.deepEqual(d.visits[key], [...p, yaw, look, q.name], q.name)
      assert(p.every(Number.isFinite) && Math.abs(yaw) <= Math.PI + 0.00001 && Math.abs(look) < 0.5, q.name)
    }
  }
  for (const stale of [
    'visit1-33',
    'visit9-123456abcdef',
    'visit0-123456abcdef0',
    'visit0-123456abcdef/x',
    'visit0-__proto__',
    'motor',
    'pilotsurf',
    undefined,
  ])
    assert.equal(visitKey(stale), null)
})

test('the directory distinguishes street names, aliases, addresses and same-name shops', () => {
  const { entries } = streetsIndex(survey('sestriere'))
  assert.equal(spelling('Église de l’Étoile'), 'eglise de l etoile')
  const first = (s, category = '') => matches(entries, s, category)[0]
  assert.equal(first('principi di Piemonte').name, 'Hotel Principi di Piemonte')
  assert.equal(first('via principi di piemonte').kind, 'street')
  assert.equal(first('principi di piemonte', 'Streets').name, 'Via Principi di Piemonte')
  assert.equal(first('Shackleton').name, 'Nest Hotel')
  assert.equal(first('Preskige').destination, 'pilotschool')
  assert.equal(first('Surf Shoppe').destination, 'pilotsurf')
  assert(matches(entries, 'piazza fraiteve 5/P').some((q) => q.partner === 'school'))
  const shops = matches(entries, 'pAsSeT spórt', 'Shopping')
  assert.equal(shops.length, 2)
  assert.notEqual(shops[0].destination, shops[1].destination)
  assert.equal(matches(entries, 'zzzznotaplace').length, 0)
  assert.match(first('combetta').note, /Game station/)
})

test('regional road names and OSM street spans keep their dates without drawing across a roof', () => {
  const town = survey('sestriere')
  const piave = town.ways.find((r) => r.ref === '001263/el_str_tp_str/260')
  const w = town.ways.find((r) => r.ref === 'w436357303v4')
  assert.equal(piave.name, 'VIA PIAVE')
  assert(piave.traces)
  assert.deepEqual(w.estimated, ['alignment'])
  assert.deepEqual(w.aligned[0], w.p[0])
  assert.deepEqual(w.aligned.at(-1), w.p.at(-1))
  const { entries } = streetsIndex(town)
  assert.deepEqual(town, survey('sestriere'), 'reopening the guide must not add extra paths')
  const street = entries.find((q) => q.name === 'Via Piave')
  assert(street.paths.length)
  assert(!street.paths.includes(piave.p))
  assert(entries.find((q) => q.name === 'Via Monterotta').paths.includes(w.aligned))
  assert.equal(entries.find((q) => q.name === 'Via Monterotta').source[w.ref], w.day)
})

test('the road material reaches each side of junctions between the two surveys', () => {
  const grid = decodeTowns(bytes.buffer)
  for (const [x, z] of [
    [-505.1, 916.7],
    [-83.1, 253.3],
    [-436.4, 943.3],
    [-510.4, 326],
    [-201, 410.3],
    [-77.4, 492.5],
  ]) {
    assert(grid.sample(x, z) > 143, x + ', ' + z)
  }
})

test('lettering on individual models comes from one dated listing and a reviewed facade', () => {
  const panels = new Set()
  for (const { id } of districts) {
    const town = survey(id)
    for (const place of town.places) {
      const { sign, name, kind, host, walk } = place
      if (!sign) continue
      const b = town.buildings[host]
      assert(b.model?.landmark && !place.partner && !place.front, name)
      const key = b.ref + '/' + kind
      assert(!panels.has(key))
      panels.add(key)
      assert.match(sign.day, /^\d{4}-\d\d-\d\d$/)
      assert.match(sign.photo, /^https?:\/\//)
      assert(sign.text && spelling(name).includes(spelling(sign.text)), name)
      assert(place.estimated.includes('lettering') && place.estimated.includes('frontage'))
      const ring = (b.modelPolygons ?? b.polygons)[0][0]
      const [a, c] = sign.wall.map((i) => ring[i])
      assert(a && c && a !== c)
      if (!walk) continue
      const f = sign.frame ?? 0.5
      assert(f >= 0 && f <= 1)
      const target = Math.atan2(
        a[0] + f * (c[0] - a[0]) - walk.p[0],
        a[1] + f * (c[1] - a[1]) - walk.p[1],
      )
      assert(Math.abs(walk.yaw - target) < 0.00001, name)
    }
  }
  assert(panels.has('001263/edifc/177/restaurant'))
})

test('all Borgata directory places offer a walk and Camping Chisonetto shows the whole site', () => {
  const town = survey('borgata')
  const { entries } = streetsIndex(town)
  for (const place of town.places) assert(place.walk && place.estimated.includes('viewpoint'), place.name)
  const [camp] = matches(entries, 'Chisonetto')
  const huts = town.buildings.flatMap((b, i) => (b.use === 'campeggio' && b.model ? [i] : []))
  assert.equal(huts.length, 125)
  assert.deepEqual(camp.siteBuildings, huts)
  assert.equal(camp.polys.length, huts.length)
  assert(camp.estimated.includes('extent'))
})
