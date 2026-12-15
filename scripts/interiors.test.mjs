import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { height } from './height.mjs'
import { liftLines } from '../src/lift-lines.js'
import { entrances, doorAt, approachMask, insideQuarter } from '../src/entrances.js'
import { slideBox } from '../src/contacts.js'
import { point, distance } from '../src/routes.js'

const atlas = JSON.parse(readFileSync('public/atlas.json'))
const lines = liftLines(atlas, height)
const doors = entrances(atlas, lines, height)

test('every base has an accessible café, ski shop and hotel near its pistes', () => {
  for (const [i, area] of atlas.areas.entries()) {
    const places = doors.filter((d) => d.area === i)
    assert(
      places.some((d) => distance(area.p, d.p) < 65),
      area.name,
    )
    assert.deepEqual(new Set(places.map((d) => d.kind)), new Set(['cafe', 'shop', 'lodge']), area.name)
    assert.equal(new Set(places.map((d) => d.name)).size, places.length, area.name)
  }
  assert(doors.some((d) => d.arcade && distance(d.p, atlas.areas[0].p) < 35))
})

test('all map arrivals resolve to a real exterior wall with a clear approach', () => {
  const protectedFromTrees = approachMask(doors)
  const boxes = lines.footprints.concat(lines.lanes, lines.buildings)
  for (const d of doors) {
    const tag = atlas.areas[d.area].name + ' · ' + d.name
    assert.equal(doorAt(doors, d.p), d, tag)
    assert(!insideQuarter(d.p, atlas.quarter), tag)
    assert(!doorAt([d], point(d.wall, d.yaw, -0.25)), tag)
    assert(!doorAt([d], point(d.wall, d.yaw, 3.1)), tag)
    const walls = d.building === undefined ? lines.footprints : [lines.buildings[d.building]]
    assert(
      walls.some((b) => slideBox([...d.wall], b, 0.16) > 0),
      tag,
    )
    for (const delta of [0.81, 1.95, 3.1, 4.6]) {
      const p = point(d.wall, d.yaw, delta)
      assert(protectedFromTrees(...p), tag)
      assert(!boxes.some((b) => slideBox([...p], b, 0.33) > 0), tag)
    }
  }
})
