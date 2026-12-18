import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { matches, streetsIndex } from '../src/street-index.js'

const district = JSON.parse(readFileSync('public/towns/borgata.json', 'utf8'))
const { entries } = streetsIndex(district)

test('one residence highlights all three verified parcels and preserves their separate source records', () => {
  const found = matches(entries, 'Residence Nube')
  assert.equal(found.length, 1)
  const [q] = found
  assert.equal(q.kind, 'stay')
  assert.equal(q.siteBuildings.length, 3)
  assert.equal(q.siteBuildings[0], q.host)
  const parcels = q.siteBuildings.map((i) => district.buildings[i])
  assert.deepEqual(
    q.polys,
    parcels.flatMap((b) => b.modelPolygons ?? b.polygons),
  )
  const [main, ...wings] = parcels
  assert.equal(main.model.landmark, 'nube')
  assert.deepEqual(
    main.model.joined,
    wings.map((b) => b.ref),
  )
  assert(wings.every((b) => b.model.annex === 'nube'))
  const feature = Object.keys(q.source).find((id) => id.startsWith('w287737218v'))
  assert(feature)
  for (const b of parcels) {
    assert.equal(b.related[feature], q.source[feature])
    assert(b.model.siteOverlap >= 0.75)
    assert(b.model.estimated.includes('sharedRoof'))
    assert(b.model.foot >= main.model.foot)
  }
  assert.equal(
    district.coverage.estimated.sharedRoof,
    district.buildings.filter((b) => b.model?.estimated.includes('sharedRoof')).length,
  )
})

test('Borgata preserves conflicting records as search terms and avoids guessed signs', () => {
  for (const [a, b] of [
    ['Poloni', 'Dispensa del borgo'],
    ['Yaya Sport', 'Iaya Sport'],
    ['antica spelonca', 'ristorante la spelonca'],
  ]) {
    const found = matches(entries, a)
    assert.equal(found.length, 1)
    const [q] = found
    assert.equal(matches(entries, b)[0], q)
    assert.match(q.note, /Conflicting records/)
    assert(!q.front)
    assert(Object.keys(q.source).length >= 2 && q.links.length >= 1)
  }
  const teit = matches(entries, 'teit')
  assert.deepEqual(teit.map((q) => q.kind).sort(), ['restaurant', 'stay'])
  assert(teit[0].host !== undefined && teit[0].host === teit[1].host)
  assert.notEqual(teit[0].address, teit[1].address)
})

test('camping pitches retain their individual footprints in the survey, with explicit group estimates', () => {
  const pitches = district.buildings.filter((b) => b.use === 'campeggio')
  assert.equal(new Set(pitches.map((b) => b.ref)).size, 125)
  for (const b of pitches) {
    assert(b.model.groupReference && b.model.checked && !b.model.photo)
    assert.equal(b.model.floors, 1)
    assert(b.model.estimated.includes('floors'))
  }
  assert.equal(matches(entries, 'Camping Chisonetto').length, 1)
})

test('the paved court connects both chapel lanes and the walk looks through the porch', () => {
  const [chapel] = matches(entries, 'Visitazione')
  const b = district.buildings[chapel.host]
  assert.equal(b.model.landmark, 'visitazione')
  assert.equal(b.height, 3)
  assert(b.model.estimated.includes('height'))
  const [a, c] = b.polygons[0][0].slice(7, 9)
  const { p, yaw } = chapel.walk
  const dx = (a[0] + c[0]) / 2 - p[0],
    dz = (a[1] + c[1]) / 2 - p[1]
  assert(Math.hypot(dx, dz) > 9)
  assert(Math.abs(Math.atan2(dx, dz) - yaw) < 0.00001)
  const courts = district.ways.filter((w) => w.kind === 'courtyard')
  assert(courts.some((w) => w.ref === '001263/aatt/142'))
  for (const id of [74, 108, 150]) {
    const way = district.ways.find((w) => w.ref === '001263/el_str_tp_str/' + id)
    assert(way && (!way.traces || way.traces.length > 0))
  }
})

test('Valleverde preserves the civic pin, all fifteen source footprints and five distinct roofs', () => {
  const [q] = matches(entries, 'Valleverde')
  assert.equal(q.kind, 'building')
  assert.equal(q.address, 'Via del Colle 58')
  assert.equal(q.accuracy, 'address')
  assert(q.estimated.includes('extent'))
  assert(Object.keys(q.source).some((k) => k.startsWith('anncsu/')))
  assert.equal(q.polys.length, 15)
  const parcels = q.siteBuildings.map((i) => district.buildings[i])
  const roots = parcels.filter((b) => b.model.landmark)
  assert.equal(roots.length, 5)
  assert.equal(new Set(parcels.map((b) => b.ref)).size, 15)
  for (const b of parcels) {
    assert(b.model.groupReference && b.model.checked && !b.model.photo)
    for (const key of ['sharedRoof', 'courtDatum', 'floors', 'height', 'facade']) {
      assert(b.model.estimated.includes(key))
    }
    const root = roots.find((a) => a.model.landmark === (b.model.landmark ?? b.model.annex))
    assert.equal(b.model.eave, root.model.eave)
    assert.equal(b.model.floors, 4)
    assert.equal(b.model.roomBays, true)
  }
  assert.equal(district.rooms.filter((r) => q.siteBuildings.includes(r.host)).length, 5)
  assert(!district.buildings.find((b) => b.ref === '001263/edifc/371').model.groupReference)
})

test('all five mapped stations have both a cable and a dated equipment reference', async () => {
  const { surveyedLifts } = await import('../src/surveyed-lifts.js')
  const atlas = JSON.parse(readFileSync('public/atlas.json'))
  const rows = district.buildings.filter((b) => b.status === 'station')
  assert.equal(rows.length, 5)
  for (const row of rows) {
    const it = row.installation
    const line = atlas.lifts.find((q) => q.id === it.way)
    assert.equal(line.name, row.station)
    assert.equal(surveyedLifts.get(it.way)[it.end === 'valley' ? 0 : 1], it.design)
    assert(it.reviewed && it.reference && it.estimated.includes('finish'))
    if (!it.coupling) continue
    assert(it.estimated.includes('oppositeTerminal'))
    if (it.coupling === 'detachable') {
      const [a, z, b, v] = it.envelope
      assert(a < -2.55 && b > 2.55 && v - z > 19)
    } else {
      assert(it.envelope[0] > 2.55)
      assert(it.estimated.includes('canopy'))
    }
  }
})
