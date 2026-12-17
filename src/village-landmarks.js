import { disposeGroup, group } from './geometry.js'
import { villageSurface } from './base-ground.js'
import { distance } from './routes.js'
import { VILLAGE_SITES, landmarkClearMask, localToWorld, resolveVillagePlaces } from './village-landmark-sites.js'
import {
  createLandmarkMaterials,
  solarElevation,
  solarGoldenWarmth,
  solarNightLevel,
} from './village-landmark-materials.js'
import { buildVillageLandmark } from './village-landmark-builders.js'

export { VILLAGE_SITES, landmarkClearMask, localToWorld, resolveVillagePlaces, solarElevation, solarGoldenWarmth, solarNightLevel }

const DRAW_RANGE = 440
const DECAL_RANGE = 135
const SPILL_RANGE = 240
const ANIM_RANGE = 95

// Build distinctive regional 3D gathering places for all nine Via Lattea bases.
// Call after scenery(view, atlas, snow). Lead wires world.places, world.laneBoxes,
// solids/camera contacts and surround() -> landmarks.update(p, clock.hour, time).
export function createVillageLandmarks(view, atlas, world = null) {
  const {
    scene,
    terrain: { height: H, nearStep = 1.5 },
  } = view
  const snow = world?.snow ?? null
  const surface = snow ? villageSurface(H, snow, nearStep) : H
  const resolved = resolveVillagePlaces(atlas, H, snow, nearStep)
  const materials = createLandmarkMaterials(resolved)
  const root = group(scene)
  root.name = 'VillageLandmarks'

  const builtSlots = new Array(resolved.length).fill(null)

  function ensureBuilt(index) {
    let item = builtSlots[index]
    if (!item) {
      item = buildVillageLandmark(resolved[index], surface, materials, root)
      item.root.visible = false
      builtSlots[index] = item
    }
    return item
  }

  function ensureAll() {
    for (let i = 0; i < resolved.length; i++) ensureBuilt(i)
    return builtSlots
  }

  const places = resolved.map((place) => ({
    area: place.area,
    areaName: place.areaName,
    name: place.name,
    cafe: place.cafe,
    country: place.country,
    lang: place.lang,
    style: place.style,
    p: [...place.p],
    service: [...place.service],
    yaw: place.yaw,
    visit: { p: [...place.visit.p], yaw: place.visit.yaw },
    elevation: place.elevation,
    boxes: place.boxes.map((b) => [...b]),
    footprint: [...place.footprint],
  }))

  const boxes = places.flatMap((place) => place.boxes)
  const clear = landmarkClearMask(resolved)

  function nearbyBoxes(p, range = 220) {
    const out = []
    for (const place of places) {
      if (distance(p, place.p) <= range) out.push(...place.boxes)
    }
    return out
  }

  function update(p, hour = 9, time = 0) {
    const { night } = materials.updateLighting(hour)
    const spillOn = materials.snowSpill.opacity > 0.005
    const h = Number.isFinite(hour) ? hour : 9
    const t = Number.isFinite(time) ? time : 0
    const hourAngle = -((((h % 12) + 12) % 12) / 12) * Math.PI * 2
    const minAngle = -(((h % 1) + 1) % 1) * Math.PI * 2

    for (let i = 0; i < resolved.length; i++) {
      const place = resolved[i]
      const dist = p ? distance(p, place.p) : 0
      let item = builtSlots[i]
      if (!item) {
        if (dist >= DRAW_RANGE + 150) continue
        item = ensureBuilt(i)
      }
      const visible = dist < DRAW_RANGE
      item.root.visible = visible
      if (!visible) continue

      item.decalMesh.visible = dist < DECAL_RANGE
      item.spillMesh.visible = spillOn && dist < SPILL_RANGE

      if (dist < DECAL_RANGE && item.hands.length) {
        for (const hand of item.hands) {
          hand.hourPivot.rotation.z = hourAngle
          hand.minPivot.rotation.z = minAngle
        }
      }

      const animate = dist < ANIM_RANGE
      item.animRoot.visible = animate
      if (animate && item.wisps.length) {
        for (const w of item.wisps) {
          const cycle = (((t * 0.28 + w.phase) % 1) + 1) % 1
          const lift = cycle * 1.15 * w.origin.scale
          const drift = Math.sin(cycle * Math.PI * 2 + w.phase * 6.28) * 0.14 * w.origin.scale
          const swell = (0.35 + Math.sin(cycle * Math.PI) * 0.95) * w.origin.scale
          w.mesh.position.set(w.origin.x + drift, w.origin.y + lift, w.origin.z + drift * 0.5)
          w.mesh.scale.setScalar(Math.max(0.01, swell))
        }
      }
    }
    return { night }
  }

  function dispose() {
    disposeGroup(root)
    root.removeFromParent()
    materials.dispose()
  }

  let cachedStats = null

  return {
    places,
    boxes,
    nearbyBoxes,
    clear,
    update,
    group: root,
    materials,
    get built() {
      return ensureAll()
    },
    get stats() {
      if (!cachedStats) {
        cachedStats = {
          materialCount: 11,
          landmarks: ensureAll().map((b) => ({
            area: b.place.area,
            name: b.place.name,
            style: b.place.style,
            drawCount: b.drawCount,
            lightCount: b.lightCount,
            clockCount: b.clockCount,
            windowTriangles: b.windowTriangles,
            signQuads: b.signQuads,
          })),
        }
      }
      return cachedStats
    },
    dispose,
  }
}
