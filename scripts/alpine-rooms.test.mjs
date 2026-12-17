import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Raycaster, Scene, Texture, TextureLoader, Vector3 } from 'three/webgpu'
import { height } from './height.mjs'
import { ALPINE_ROOM_DOORS, alpineRoomByService } from '../src/alpine-rooms.js'
import { fitDoor, villageSurface } from '../src/base-ground.js'
import { slideBox } from '../src/contacts.js'
import { approachMask, doorAt, entrances, insideQuarter } from '../src/entrances.js'
import { liftLines } from '../src/lift-lines.js'
import { distance, point } from '../src/routes.js'
import { createSnowSurface } from '../src/snow-surface.js'

const atlas = JSON.parse(readFileSync('public/atlas.json', 'utf8'))
const lines = liftLines(atlas, height)
const snow = createSnowSurface(atlas.runs)
const surfaceAt = villageSurface(height, snow, 1.5)
const rawDoors = entrances(atlas, lines, height)
const doors = rawDoors.map((d) => fitDoor(d, surfaceAt))

function withMockDom(t) {
  const texts = []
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
          if (prop === 'fillText') texts.push(String(args[0]))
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
  return texts
}

test('alpine market, home and apartment doors reuse non-partner entrances while preserving hotels and clearances', async (t) => {
  assert.equal(ALPINE_ROOM_DOORS.length, 5)
  assert.equal(doors[0].area, 0)
  assert.equal(doors[0].kind, 'shop')
  assert.equal(doors[0].name, 'Neve Sport')
  assert.equal(doors[0].service, undefined, 'doors[0] remains generic shop')
  assert.equal(doors[0].partner, undefined, 'doors[0] remains non-partner')

  // Preserve partner shops in Sestriere.
  const surf = doors.find((d) => d.area === 0 && d.partner === 'surf')
  const school = doors.find((d) => d.area === 0 && d.partner === 'school')
  assert(surf && surf.service === undefined, 'Surf Shoppe untouched')
  assert(school && school.service === undefined, 'Preskige untouched')

  // Preserve the first original lodge in Sestriere (area 0) and Pragelato (area 2) as hotels.
  for (const [area, town] of [
    [0, 'Sestriere'],
    [2, 'Pragelato'],
  ]) {
    const firstLodge = doors.find((d) => d.area === area && d.kind === 'lodge')
    assert(firstLodge, `${town} has a first lodge`)
    assert.equal(firstLodge.name, 'Hotel Larice', `${town} keeps Hotel Larice as first lodge`)
    assert.equal(firstLodge.service, undefined, `${town} first lodge stays a hotel`)
  }

  // Verify the 5 service doors across Sestriere and Pragelato.
  const market = doors.find((d) => d.area === 0 && d.service === 'market')
  const sestriereHome = doors.find((d) => d.area === 0 && d.service === 'home')
  const sestriereApt = doors.find((d) => d.area === 0 && d.service === 'apartment')
  const pragelatoHome = doors.find((d) => d.area === 2 && d.service === 'home')
  const pragelatoApt = doors.find((d) => d.area === 2 && d.service === 'apartment')

  assert(market && market.kind === 'shop' && market.name === 'Mercato Alpino')
  assert(sestriereHome && sestriereHome.kind === 'lodge' && sestriereHome.name === 'Casa del Colle')
  assert(sestriereApt && sestriereApt.kind === 'lodge' && sestriereApt.name === 'Appartamenti Colle')
  assert(pragelatoHome && pragelatoHome.kind === 'lodge' && pragelatoHome.name === 'Casa Pragelato')
  assert(pragelatoApt && pragelatoApt.kind === 'lodge' && pragelatoApt.name === 'Appartamenti Pineta')

  const serviceDoors = [market, sestriereHome, sestriereApt, pragelatoHome, pragelatoApt]
  assert.equal(
    doors.filter((d) => d.service).length,
    5,
    'exactly 5 doors carry a Phase 7 market/home/apartment service',
  )

  const protectedFromTrees = approachMask(doors)
  const boxes = lines.footprints.concat(lines.lanes, lines.buildings)
  for (const d of serviceDoors) {
    assert.equal(d.address, undefined, `${d.name} has no real private street address`)
    assert(d.name.length <= 20, `${d.name} stays legible on exterior storefront signboard`)
    assert.equal(doorAt(doors, d.p), d, `${d.name} resolves via doorAt`)
    if (d.area === 0) assert(!insideQuarter(d.p, atlas.quarter), `${d.name} outside quarter footprints`)
    for (const delta of [0.81, 1.95, 3.1, 4.6]) {
      const q = point(d.wall, d.yaw, delta)
      assert(protectedFromTrees(...q), `${d.name} tree clearance at ${delta}m`)
      assert(!boxes.some((b) => slideBox([...q], b, 0.33) > 0), `${d.name} building clearance at ${delta}m`)
    }
  }
  assert(distance([-78.9, 172.3], market.p) < 8, 'Sestriere supermarket at the mapped shop in the square')
  assert(distance(atlas.areas[2].p, pragelatoHome.p) < 65, 'Pragelato family home sits close to village base')
  assert(distance(atlas.areas[2].p, pragelatoApt.p) < 65, 'Pragelato apartment sits close to village base')

  // Verify exterior storefront signs render every new venue name legibly.
  const texts = withMockDom(t)
  const { storefronts } = await import('../src/storefronts.js')
  const scene = new Scene()
  const showDoors = storefronts(scene, doors)
  showDoors(...atlas.areas[0].p)
  for (const d of serviceDoors) showDoors(...d.p)
  showDoors(...atlas.areas[2].p)
  for (const d of serviceDoors) {
    assert(
      texts.some((s) => s.includes(d.name.toUpperCase())),
      `exterior storefront sign painted for ${d.name}`,
    )
  }
})

test('market, family home and holiday apartment interiors are cached, navigable, grounded and well-furnished', async (t) => {
  const texts = withMockDom(t)
  const { interiors, moveInside, viewInside } = await import('../src/interiors.js')
  const enter = interiors()

  const genericShop = enter(doors[0], doors[0].p, doors[0].h)
  const genericLodge = enter(
    doors.find((d) => d.area === 0 && d.kind === 'lodge' && !d.service),
    [0, 0],
    0,
  )
  const marketDoor = doors.find((d) => d.area === 0 && d.service === 'market')
  const sHomeDoor = doors.find((d) => d.area === 0 && d.service === 'home')
  const pHomeDoor = doors.find((d) => d.area === 2 && d.service === 'home')
  const sAptDoor = doors.find((d) => d.area === 0 && d.service === 'apartment')
  const pAptDoor = doors.find((d) => d.area === 2 && d.service === 'apartment')

  const marketRoom = enter(marketDoor, marketDoor.p, marketDoor.h)
  const homeRoom = enter(sHomeDoor, sHomeDoor.p, sHomeDoor.h)
  const pragelatoHomeRoom = enter(pHomeDoor, pHomeDoor.p, pHomeDoor.h)
  const aptRoom = enter(sAptDoor, sAptDoor.p, sAptDoor.h)
  const pragelatoAptRoom = enter(pAptDoor, pAptDoor.p, pAptDoor.h)

  // Distinct scenes vs generic rooms and vs each other; shared cache across towns per service.
  assert.notEqual(marketRoom.scene, genericShop.scene)
  assert.notEqual(homeRoom.scene, genericLodge.scene)
  assert.notEqual(aptRoom.scene, genericLodge.scene)
  assert.notEqual(marketRoom.scene, homeRoom.scene)
  assert.notEqual(homeRoom.scene, aptRoom.scene)
  assert.equal(pragelatoHomeRoom.scene, homeRoom.scene, 'Pragelato home reuses cached home scene')
  assert.equal(pragelatoAptRoom.scene, aptRoom.scene, 'Pragelato apartment reuses cached apartment scene')
  assert.equal(enter(marketDoor, marketDoor.p, marketDoor.h).scene, marketRoom.scene, 'market reuses cache')

  // Clerk & hearth expectations.
  assert(marketRoom.clerk, 'supermarket has a grocer clerk behind the counter')
  assert.equal(homeRoom.clerk, undefined, 'family home has no commercial clerk')
  assert.equal(aptRoom.clerk, undefined, 'holiday apartment has no commercial clerk')
  assert(
    homeRoom.fire && homeRoom.fire.length === 3 && homeRoom.hearth,
    'family home has animated hearth fire',
  )
  assert.equal(marketRoom.fire, undefined)
  assert.equal(aptRoom.fire, undefined)

  // Verify interior signs and live nameboard updates for both Sestriere and Pragelato doors.
  for (const expected of [
    'MERCATO ALPINO',
    'ALIMENTARI · DELI & CHECKOUT',
    'PANETTERIA',
    'PRODOTTI TIPICI',
    'CASA DEL COLLE',
    'CASA PRAGELATO',
    'CUCINA · FAMILY KITCHEN',
    'APPARTAMENTI COLLE',
    'APPARTAMENTI PINETA',
    'APPARTAMENTO · KITCHENETTE',
    'SKI LOCKER',
  ]) {
    assert(
      texts.some((s) => s.includes(expected)),
      `interior signage includes "${expected}"`,
    )
  }

  const genericMeshCount = genericShop.scene.children.filter((m) => m.isMesh).length

  for (const [service, room] of [
    ['market', marketRoom],
    ['home', homeRoom],
    ['apartment', aptRoom],
  ]) {
    const { scene, p } = room
    assert(alpineRoomByService(service))
    scene.updateMatrixWorld()
    const walk = (vx, vz) => {
      for (let i = 0; i < 180; i++) moveInside(room, { vx, vz, yaw: 0 }, 1 / 60)
    }
    const hit = (x, y, z, dx, dy, dz) => {
      const ray = new Raycaster(new Vector3(x, y, z), new Vector3(dx, dy, dz))
      return ray.intersectObjects(scene.children).find(({ object }) => !object.material.transparent)
    }

    // 1. Straight counter / focal zone approach (preserves game.js z > 0 && |x| < 2.7).
    p[0] = 0
    p[1] = -2.93
    walk(0, 3)
    assert(p[1] > 1.55 && p[1] < 1.8, `${service} reaches focal counter zone (${p[1].toFixed(2)})`)
    const front = hit(0, 0.025, p[1], 0, 0, 1)
    assert(front && front.distance > 0.28 && front.distance < 0.46, `${service} counter front clearance`)

    // 2. Return to exit (preserves game.js Math.hypot(x, z + 4) < 2 and camera clearance).
    walk(0, -3)
    assert(p[1] < -2 && Math.hypot(p[0], p[1] + 4) < 2, `${service} returns cleanly to exit`)
    assert(hit(0, 1.59, p[1], 0, 0, -1).distance > 0.16, `${service} exit eye-height clearance`)

    // 3. Side fixtures & back-corner eye-height camera clearance (> 0.26 m).
    for (const side of [-1, 1]) {
      p[0] = 0
      p[1] = -0.5
      walk(side * 3, 0)
      const sideGap = hit(p[0], 1.59, p[1], side, 0, 0)
      assert(
        sideGap && sideGap.distance > 0.26,
        `${service} side ${side} eye-height clearance (${sideGap?.distance?.toFixed(2)})`,
      )

      p[0] = side * 3.55
      p[1] = 1.65
      walk(0, 3)
      const backGap = hit(p[0], 1.59, p[1], 0, 0, 1)
      assert(
        backGap && backGap.distance > 0.26,
        `${service} back-corner ${side} eye-height clearance (${backGap?.distance?.toFixed(2)})`,
      )
    }

    // 4. Distinctive bespoke 3D props verified by raycasts inside each room.
    if (service === 'market') {
      // Cheese wheel + cut wedge on counter.
      const cheeseHit = hit(-1.66, 1.26, 1.6, 0, 0, 1)
      assert(cheeseHit && cheeseHit.distance < 1.1, 'market Toma cheese wheel on deli counter')
      const wedgeHit = hit(-1.3, 1.24, 1.6, 0, 0, 1)
      assert(wedgeHit && wedgeHit.distance < 0.9, 'market cut cheese wedge on deli counter')
      // Hanging salamis on overhead deli rail.
      const salamiHit = hit(-1.52, 1.88, 1.6, 0, 0, 1)
      assert(salamiHit && salamiHit.distance < 1.3, 'market hanging salamis above deli counter')
      // Left 4-tier grocery & bakery gondola populated at all 4 tiers (fruit, bread, pantry, wine).
      for (const [ty, tz] of [
        [0.36, -0.54],
        [0.94, -0.62],
        [1.5, -0.64],
        [2.04, -0.64],
      ]) {
        const shelfHit = hit(0, ty, tz, -1, 0, 0)
        assert(
          shelfHit && shelfHit.distance < 4.1,
          `market left gondola tier y=${ty} stocked (${shelfHit?.distance?.toFixed(2)})`,
        )
      }
      // Right produce stand (south) & open-front refrigerated milk/dairy chiller (north).
      assert(hit(0, 0.92, -1.82, 1, 0, 0).distance < 4.1, 'market produce stand stocked with crates')
      for (const cy of [0.6, 0.99, 1.48, 1.98]) {
        const coldHit = hit(0, cy, 0.21, 1, 0, 0)
        assert(
          coldHit && coldHit.point.x > 3.6 && coldHit.point.x < 4.1,
          `market chiller tier y=${cy} visibly open (${coldHit?.point.x.toFixed(2)})`,
        )
      }
      // Ray between milk bottles must reach the white recessed chiller back liner (proves cavity is open).
      const chillerBack = hit(0, 2.02, 0.32, 1, 0, 0)
      assert(
        chillerBack && chillerBack.point.x > 4.25,
        `market chiller cavity open to back liner (${chillerBack?.point.x.toFixed(2)})`,
      )
      // Open-front back-right wine rack: hit bottle, and penetrate between bottles to back panel.
      const wineHit = hit(2.94, 1.54, 2.0, 0, 0, 1)
      assert(
        wineHit && wineHit.point.z > 3.38 && wineHit.point.z < 3.56,
        'market wine bottle visible in open rack',
      )
      const wineBack = hit(3.07, 1.54, 2.0, 0, 0, 1)
      assert(wineBack && wineBack.point.z > 3.62, 'market wine rack cavity open to back panel')
      // Left gondola grounded at floor.
      const leftBase = hit(-3.96, 0.015, -3.0, 0, 0, 1)
      assert(leftBase && Math.abs(leftBase.point.z + 2.217) < 0.03, 'market left gondola seated on floor')
    } else if (service === 'home') {
      // Simmering copper pot on stove & bread/cheese on kitchen counter.
      assert(hit(-1.66, 1.34, 1.6, 0, 0, 1).distance < 0.9, 'home copper stockpot on stove')
      assert(hit(-0.28, 1.26, 1.6, 0, 0, 1).distance < 0.9, 'home bread loaf on cutting board')
      // Left family wool sofa seated on floor & right oak dining table.
      assert(hit(0, 0.46, -0.78, -1, 0, 0).distance < 3.6, 'home family sofa on left')
      assert(hit(0, 0.76, -0.46, 1, 0, 0).distance < 3.6, 'home oak dining table on right')
      // Back-left stone hearth mantel & open firebox cavity.
      assert(hit(-3.812, 1.58, 1.6, 0, 0, 1).distance < 1.3, 'home stone hearth mantel at back-left')
      const firebox = hit(-3.812, 0.65, 2.0, 0, 0, 1)
      assert(firebox && firebox.point.z > 3.05, 'home hearth firebox open to living room')
      // Back-right open-underneath mudroom ski boots & skis.
      const bootHit = hit(3.16, 0.16, 2.2, 0, 0, 1)
      assert(
        bootHit && bootHit.point.z > 3.0 && bootHit.point.z < 3.35,
        'home family ski boots visible under mudroom bench',
      )
      const underBench = hit(4.35, 0.2, 2.2, 0, 0, 1)
      assert(underBench && underBench.point.z > 3.52, 'home mudroom bench open underneath')
      assert(hit(2.972, 1.3, 2.2, 0, 0, 1).distance < 1.4, 'home family left ski on mudroom rack')
      assert(hit(3.108, 1.3, 2.2, 0, 0, 1).distance < 1.4, 'home family right ski on mudroom rack')
    } else {
      // Kitchenette Bialetti moka pot & fruit bowl.
      assert(hit(-1.24, 1.32, 1.6, 0, 0, 1).distance < 1.0, 'apartment moka pot on induction hob')
      assert(hit(0.26, 1.26, 1.6, 0, 0, 1).distance < 1.0, 'apartment fruit bowl on counter')
      // Left alpine double bed & right lounge couch.
      assert(hit(0, 0.52, -0.45, -1, 0, 0).distance < 3.2, 'apartment alpine double bed on left')
      assert(hit(0, 0.42, -0.16, 1, 0, 0).distance < 3.6, 'apartment lounge couch on right')
      // Back-left wardrobe + travel suitcase & back-right ski locker boots + board.
      assert(hit(-4.34, 1.4, 2.0, 0, 0, 1).distance < 1.15, 'apartment timber wardrobe at back-left')
      assert(hit(-3.28, 0.65, 2.0, 0, 0, 1).distance < 1.25, 'apartment suitcase on luggage bench')
      const bootHit = hit(3.14, 0.16, 2.2, 0, 0, 1)
      assert(
        bootHit && bootHit.point.z > 3.0 && bootHit.point.z < 3.35,
        'apartment ski boots visible under bench',
      )
      const underBench = hit(4.35, 0.2, 2.2, 0, 0, 1)
      assert(underBench && underBench.point.z > 3.52, 'apartment ski locker bench open underneath')
      assert(hit(3.22, 1.28, 2.2, 0, 0, 1).distance < 1.4, 'apartment snowboard on locker rack')
    }

    // 5. All mesh vertices are finite and stay inside room bounds (solid shell vs feathered shadow skirt).
    for (const obj of scene.children) {
      if (!obj.isMesh || !obj.geometry?.attributes?.position) continue
      const pos = obj.geometry.attributes.position
      const v = new Vector3()
      const maxX = obj.material?.transparent ? 6.1 : 5.75
      const maxZ = obj.material?.transparent ? 4.6 : 4.25
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld)
        assert(
          Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z),
          `${service} finite vertex`,
        )
        assert(
          Math.abs(v.x) <= maxX && v.y >= -0.25 && v.y <= 4.15 && Math.abs(v.z) <= maxZ,
          `${service} vertex inside bounds (${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`,
        )
      }
    }

    // 6. Daylight, night lighting, off-centre hearth animation and bounded draw counts.
    const draw = (hour, time = 0) =>
      viewInside(room, { camera: room.camera, drawInterior() {} }, 0, 0, 0, 0, 0, time, hour)
    draw(12, 0.5)
    const noonSun = room.sun.intensity
    assert.equal(room.daylight.opacity, 1, `${service} daylight pool lit at noon`)
    if (service === 'home') {
      for (const flame of room.fire) {
        assert(
          Math.abs(flame.position.x + 3.812) < 0.05,
          `home hearth flame stays centred on firebox (${flame.position.x.toFixed(3)})`,
        )
      }
    }
    draw(21, 1.3)
    assert(room.sun.intensity < noonSun && room.light.intensity > 0, `${service} warm night lighting`)
    assert.equal(room.daylight.opacity, 0, `${service} daylight pool off at night`)
    assert.equal(
      scene.children.filter((m) => m.material?.transparent).length,
      2,
      `${service} keeps strictly 2 transparent shading layers`,
    )
    assert(
      scene.children.filter((m) => m.isMesh).length <= genericMeshCount,
      `${service} keeps mesh draw count (${scene.children.filter((m) => m.isMesh).length}) <= generic shop (${genericMeshCount})`,
    )
  }
})
