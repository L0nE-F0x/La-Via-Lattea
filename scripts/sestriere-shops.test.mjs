import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Raycaster, Scene, Texture, TextureLoader, Vector3 } from 'three/webgpu'
import { height } from './height.mjs'
import { fitDoor, villageSurface } from '../src/base-ground.js'
import { slideBox } from '../src/contacts.js'
import { approachMask, doorAt, entrances, insideQuarter } from '../src/entrances.js'
import { liftLines } from '../src/lift-lines.js'
import { elevations } from '../src/quarter.js'
import { distance, point } from '../src/routes.js'
import { SESTRIERE_PARTNER_SHOPS, matchShopfrontBay, arcadeEdge } from '../src/sestriere-shops.js'
import { createSnowSurface } from '../src/snow-surface.js'

const atlas = JSON.parse(readFileSync('public/atlas.json', 'utf8'))
const lines = liftLines(atlas, height)
const snow = createSnowSurface(atlas.runs)
const surfaceAt = villageSurface(height, snow, 1.5)
const rawDoors = entrances(atlas, lines, height)
const doors = rawDoors.map((d) => fitDoor(d, surfaceAt))

function withMockDom(t) {
  const calls = []
  const paint = new Proxy(
    {},
    {
      get(_target, prop) {
        if (
          prop === 'textAlign' ||
          prop === 'textBaseline' ||
          prop === 'fillStyle' ||
          prop === 'strokeStyle' ||
          prop === 'font' ||
          prop === 'lineWidth'
        )
          return ''
        return (...args) => {
          if (prop === 'fillText') calls.push(String(args[0]))
          return paint
        }
      },
      set() {
        return true
      },
    },
  )
  t.mock.method(TextureLoader.prototype, 'load', () => new Texture())
  t.mock.method(GLTFLoader.prototype, 'loadAsync', () => new Promise(() => {}))
  globalThis.matchMedia = () => ({ matches: false })
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => paint }) }
  t.after(() => {
    delete globalThis.document
    delete globalThis.matchMedia
  })
  return calls
}

test('Sestriere partner doors reuse surveyed arcade entrances while preserving Neve Sport and clearances', () => {
  assert.equal(SESTRIERE_PARTNER_SHOPS.length, 2)
  assert.equal(doors[0].area, 0)
  assert.equal(doors[0].kind, 'shop')
  assert.equal(doors[0].name, 'Neve Sport')
  assert.equal(doors[0].partner, undefined, 'doors[0] stays a generic shop for playtest doors0')

  const surf = doors.find((d) => d.area === 0 && d.partner === 'surf')
  const school = doors.find((d) => d.area === 0 && d.partner === 'school')
  assert(surf, 'Surf Shoppe door must exist in Sestriere')
  assert(school, 'Preskige door must exist in Sestriere')

  assert.equal(surf.kind, 'shop')
  assert.equal(surf.name, 'Surf Shoppe')
  assert.equal(surf.address, 'Via Pinerolo 14/D, 10058 Sestriere (TO)')
  assert.equal(surf.approximate, true)
  assert.equal(surf.arcade, true)

  assert.equal(school.kind, 'shop')
  assert.equal(school.name, 'Preskige')
  assert.equal(school.address, 'Piazza Fraiteve 5/P, 10058 Sestriere (TO)')
  assert.equal(school.meetingPoint, 'Cit Roc')
  assert.equal(school.approximate, true)
  assert.equal(school.arcade, true)

  const sestriere = doors.filter((d) => d.area === 0)
  assert.equal(
    new Set(sestriere.map((d) => d.name)).size,
    sestriere.length,
    'Sestriere door names stay unique',
  )

  const protectedFromTrees = approachMask(doors)
  const boxes = lines.footprints.concat(lines.lanes, lines.buildings)
  for (const d of [surf, school]) {
    assert.equal(doorAt(doors, d.p), d, d.name)
    assert(!insideQuarter(d.p, atlas.quarter), d.name)
    const block = atlas.quarter.find((b) => b.site === (d === surf ? 'du-col' : 'fraiteve'))
    assert(insideQuarter(point(d.wall, d.yaw, -0.1), [block]), d.name + ' is on its own surveyed block')
    assert(distance(d.p, d === surf ? [165, 199] : [-68, 208]) < 2, d.name + ' correct frontage')
    for (const delta of [0.81, 1.95, 3.1, 4.6]) {
      const q = point(d.wall, d.yaw, delta)
      assert(protectedFromTrees(...q), `${d.name} approach at ${delta}m cleared of trees`)
      assert(
        !boxes.some((b) => slideBox([...q], b, 0.33) > 0),
        `${d.name} approach at ${delta}m clear of buildings`,
      )
    }
  }
})

test('partner shopfronts match surveyed arcade bays with bounded draws and clean street clearance', async (t) => {
  const texts = withMockDom(t)
  const { shopfronts } = await import('../src/shopfronts.js')
  const shops = shopfronts()
  const matched = { surf: 0, school: 0 }

  for (const [seed, building] of atlas.quarter.entries()) {
    const hs = building.p.map((q) => height(...q)).sort((a, b) => a - b)
    const ground = hs[hs.length >> 1]
    const roof = Math.max(hs.at(-1) + 2.2, ground + (building.height ?? 7))
    for (const [j, [x, z, len, , angle]] of elevations(building.p).entries()) {
      if (len <= 5.5 || !arcadeEdge(building, angle)) continue
      const base = Math.min(height(x, z), roof - 2.66)
      const count = Math.max(1, Math.round(len / 3.8))
      const w = len / count
      for (let i = 0; i < count; i++) {
        const u = -len / 2 + (i + 0.5) * w
        const doorBay = i === Math.floor(count / 2)
        const tile = doorBay ? (seed + j) % 3 : 3 + ((seed + j + i * 5) % 9)
        const hit = matchShopfrontBay(x + u * Math.cos(angle), z - u * Math.sin(angle), angle)
        if (hit) matched[hit.partner]++
        shops.add(x, base, z, angle, u, w - 0.37, tile)
      }
    }
  }

  assert.equal(matched.surf, 2, 'Surf Shoppe matches both bays of its surveyed arcade')
  assert.equal(matched.school, 2, 'Preskige matches both bays of its surveyed arcade')

  const scene = new Scene()
  const holder = shops.finish(scene)
  assert.equal(
    holder.children.length,
    3,
    'glazing + batched 3D props + batched partner signs (3 static draws)',
  )

  // Verify signage labels carry the verified venue names, addresses and meeting point.
  assert(
    texts.some((s) => s.includes('SURF SHOPPE')),
    'Surf Shoppe signage rendered',
  )
  assert(
    texts.some((s) => s.includes('VIA PINEROLO 14/D')),
    'Surf Shoppe address rendered',
  )
  assert(
    texts.some((s) => s.includes('PRESKIGE')),
    'Preskige signage rendered',
  )
  assert(
    texts.some((s) => s.includes('PIAZZA FRAITEVE 5/P')),
    'Preskige address rendered',
  )
  assert(
    texts.some((s) => s.includes('CIT ROC')),
    'Preskige Cit Roc meeting point rendered',
  )

  // Verify every exterior 3D prop and sign vertex stays tight against the facade
  // and clear of both partner entrance arrival points (door.p).
  const surfDoor = doors.find((d) => d.area === 0 && d.partner === 'surf')
  const schoolDoor = doors.find((d) => d.area === 0 && d.partner === 'school')
  for (const child of holder.children.slice(1)) {
    const pos = child.geometry.attributes.position
    assert(pos.count > 0)
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i),
        vy = pos.getY(i),
        vz = pos.getZ(i)
      assert(Number.isFinite(vx) && Number.isFinite(vy) && Number.isFinite(vz))
      assert(distance([vx, vz], surfDoor.p) > 1.55, 'exterior props clear Surf Shoppe doorway arrival')
      assert(distance([vx, vz], schoolDoor.p) > 1.55, 'exterior props clear Preskige doorway arrival')
      // Confirm vertex lies within 0.56 m outward from whichever partner facade owns it.
      const owner =
        distance([vx, vz], surfDoor.wall) < distance([vx, vz], schoolDoor.wall) ? surfDoor : schoolDoor
      const out = (vx - owner.wall[0]) * Math.sin(owner.yaw) + (vz - owner.wall[1]) * Math.cos(owner.yaw)
      assert(
        out > 0.15 && out <= 0.56,
        `${owner.name} facade fixture protrusion ${out.toFixed(3)} m stays <= 0.56 m`,
      )
    }
  }
})

test('Surf Shoppe and Preskige interiors are distinctive, grounded, navigable and lit day and night', async (t) => {
  const texts = withMockDom(t)
  const { interiors, moveInside, viewInside } = await import('../src/interiors.js')
  const enter = interiors()

  const generic = enter(doors[0], doors[0].p, doors[0].h)
  const surfDoor = doors.find((d) => d.area === 0 && d.partner === 'surf')
  const schoolDoor = doors.find((d) => d.area === 0 && d.partner === 'school')
  const surfRoom = enter(surfDoor, surfDoor.p, surfDoor.h)
  const schoolRoom = enter(schoolDoor, schoolDoor.p, schoolDoor.h)

  assert.notEqual(surfRoom.scene, generic.scene, 'Surf Shoppe uses its own cached interior scene')
  assert.notEqual(schoolRoom.scene, generic.scene, 'Preskige uses its own cached interior scene')
  assert.notEqual(surfRoom.scene, schoolRoom.scene, 'Surf Shoppe and Preskige are distinct rooms')
  assert.equal(enter(surfDoor, surfDoor.p, surfDoor.h).scene, surfRoom.scene, 're-entry reuses cached room')

  assert(
    texts.some((s) => s.includes('RENTAL · WORKSHOP')),
    'Surf Shoppe counter sign painted',
  )
  assert(
    texts.some((s) => s.includes('LESSONS · MEET AT CIT ROC')),
    'Preskige counter sign painted',
  )
  assert(
    texts.some((s) => s.includes('OFFICINA')),
    'Surf Shoppe workshop sign painted',
  )
  assert(
    texts.some((s) => s.includes('PRESKIGE · LESSON SCHEDULE')),
    'Preskige timetable board painted',
  )

  const genericMeshCount = generic.scene.children.filter((m) => m.isMesh).length
  for (const [label, room] of [
    ['Surf Shoppe', surfRoom],
    ['Preskige', schoolRoom],
  ]) {
    const { scene, p } = room
    scene.updateMatrixWorld()
    const walk = (vx, vz) => {
      for (let i = 0; i < 180; i++) moveInside(room, { vx, vz, yaw: 0 }, 1 / 60)
    }
    const hit = (x, y, z, dx, dy, dz) => {
      const ray = new Raycaster(new Vector3(x, y, z), new Vector3(dx, dy, dz))
      return ray.intersectObjects(scene.children).find(({ object }) => !object.material.transparent)
    }

    // Counter approach preserves existing game.js interaction zone (z > 0, |x| < 2.7).
    walk(0, 3)
    assert(p[1] > 1.55 && p[1] < 1.8, `${label} reaches counter (${p[1].toFixed(2)})`)
    const front = hit(0, 0.025, p[1], 0, 0, 1)
    assert(front && front.distance > 0.28 && front.distance < 0.46, `${label} counter front clearance`)

    // Exit return preserves existing game.js exit zone (hypot(x, z+4) < 2) and camera clearance.
    walk(0, -3)
    assert(p[1] < -2 && Math.hypot(p[0], p[1] + 4) < 2, `${label} returns to exit`)
    assert(hit(0, 1.59, p[1], 0, 0, -1).distance > 0.16, `${label} exit camera clearance`)

    // Side fixtures seated cleanly on floor with clear camera distance when walking up to them.
    for (const side of [-1, 1]) {
      const base = hit(side * 3.96, 0.004, -3, 0, 0, 1)
      assert(base && Math.abs(base.point.z + 2.2) < 0.025, `${label} side ${side} fixture seated on floor`)
      p[0] = 0
      p[1] = -0.537
      walk(side * 3, 0)
      const camGap = hit(p[0], 1.59, p[1], side, 0, 0)
      assert(
        camGap && camGap.distance > 0.26,
        `${label} side ${side} camera stays clear (${camGap?.distance?.toFixed(2)})`,
      )
    }

    // Back-corner fixtures keep eye-level camera clear when approached.
    for (const side of [-1, 1]) {
      p[0] = side * 3.5
      p[1] = 1.6
      walk(0, 3)
      const backGap = hit(p[0], 1.59, p[1], 0, 0, 1)
      assert(backGap && backGap.distance > 0.26, `${label} back-corner ${side} camera clear`)
    }

    // Distinctive bespoke 3D props verified by raycasts inside each room.
    if (label === 'Surf Shoppe') {
      assert(hit(0, 1.49, -0.537, -1, 0, 0).distance < 3.6, 'Surf Shoppe left board rack reaches aisle')
      for (const tierY of [0.72, 1.16, 1.6]) {
        const bootHit = hit(0, tierY, -0.402, 1, 0, 0)
        assert(bootHit && bootHit.distance < 3.9, `Surf Shoppe boot tier at y=${tierY} populated`)
      }
      const benchHit = hit(3.7, 1.1, 2.0, 0, 0, 1)
      assert(benchHit && benchHit.distance < 1.25, 'Surf Shoppe workshop bench has clamped board')
    } else {
      const boardHit = hit(0, 1.48, -0.45, -1, 0, 0)
      assert(boardHit && boardHit.distance < 3.9, 'Preskige lesson briefing board faces aisle')
      const flagHit = hit(0, 2.08, -1.6, -1, 0, 0)
      assert(flagHit && flagHit.distance < 3.95, 'Preskige slalom gate flag stands on left plinth')
      const benchHit = hit(0, 0.51, -0.537, 1, 0, 0)
      assert(benchHit && benchHit.distance < 3.6, 'Preskige upholstered guest bench faces aisle')
      const trophyHit = hit(0, 2.08, -0.53, 1, 0, 0)
      assert(trophyHit && trophyHit.distance < 4.25, 'Preskige open trophy shelf visible from aisle')
    }

    // Daylight and night lighting verification + bounded transparent/static draws.
    const draw = (hour) =>
      viewInside(room, { camera: room.camera, drawInterior() {} }, 0, 0, 0, 0, 0, 0, hour)
    draw(12)
    const noonSun = room.sun.intensity
    assert.equal(room.daylight.opacity, 1, `${label} daylight pool on at 12:00`)
    draw(21)
    assert(room.sun.intensity < noonSun && room.light.intensity > 0, `${label} night ambient lit at 21:00`)
    assert.equal(room.daylight.opacity, 0, `${label} daylight pool off at 21:00`)
    assert.equal(
      scene.children.filter((m) => m.material?.transparent).length,
      2,
      `${label} keeps exactly 2 transparent shading layers`,
    )
    assert(
      scene.children.filter((m) => m.isMesh).length <= genericMeshCount,
      `${label} keeps interior draw count at or below generic shop (${genericMeshCount})`,
    )
  }
})
