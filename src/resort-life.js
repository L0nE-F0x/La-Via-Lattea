import { distance } from './routes.js'
import { createVillageLandmarks } from './village-landmarks.js'
import { createRoadTraffic } from './road-traffic.js'
import { createPisteOperations, shiftFor } from './piste-operations.js'

// These three parts of the scene share the same live clock and the same
// focus point, including when the camera leaves the rider for a replay.
export function resortLife(view, atlas, world, clock) {
  const villages = createVillageLandmarks(view, atlas, world)
  world.places = villages.places
  world.addCafes(villages.places)
  world.laneBoxes.push(...villages.boxes)
  const traffic = createRoadTraffic(view, atlas, world)
  const operations = createPisteOperations(view, atlas, world)
  function update(p, time, liveTime, mode, drive, people) {
    villages.update(p, clock.hour, time)
    traffic.update(p, time, clock, mode, drive, people)
    operations.update(
      p,
      liveTime,
      clock,
      mode,
      people.map((body) => [body.x, body.z]),
    )
  }
  function visit(i, key) {
    if (key === 'shift' || key === 'night') {
      const active = key === 'night' || shiftFor(i, clock.hour)
      const watch = operations.watch(i, active ? 'night' : 'day')
      if (watch)
        return {
          ...watch,
          name: atlas.areas[i].name + ' · Groomer',
          note: active ? 'On shift · Keep clear of the tracks' : 'Parked · Watch the night shift at 19:00',
        }
    }
    const place = villages.places[i]
    const h = view.terrain.height
    const rise = h(...place.p) - h(...place.visit.p)
    const grade = rise / Math.max(1, distance(place.p, place.visit.p))
    return { ...place.visit, grade, name: place.name, note: place.cafe + ' · Walk up to the counter' }
  }
  function groomer(area) {
    const crew = operations.crew(area)
    if (!crew) return null
    const activity = !crew.engine
      ? 'Back at the depot'
      : crew.yielding
        ? 'Waiting for a clear run'
        : crew.work > 0.5
          ? 'Grooming'
          : 'Moving into position'
    return {
      area,
      stage: 'groomer',
      p: [crew.x, crew.z],
      engine: crew.engine,
      speed: crew.speed,
      yaw: crew.yaw,
      present: true,
      activity: activity + ' · ' + crew.plan.runName,
    }
  }
  function start(i, key) {
    return key === 'night' ? groomer(i) : world.traffic.journeys.start(i)
  }
  function subject(row) {
    return row.stage === 'groomer' ? groomer(row.area) : world.traffic.journeys.get(row.id)
  }
  function visitor(row) {
    return { ...row, p: [...row.p], runs: [...row.runs] }
  }
  function snapshot(row) {
    return {
      guest: row && row.stage !== 'groomer' ? visitor(row) : null,
      journeys: world.traffic.journeys.records.map(visitor),
      road: traffic.status(),
      operations: operations.status(),
    }
  }
  return {
    update,
    visit,
    start,
    subject,
    snapshot,
    keepRight: traffic.keepRight,
    cafeLevel(p) {
      const d = Math.min(...villages.places.map((place) => distance(p, place.service)))
      return Math.min(1, Math.max(0, (15 - d) / 10))
    },
    counter: (p) => villages.places.find((place) => distance(p, place.service) < 2.25),
    boxes: (onMachine = false) => [
      ...villages.boxes,
      ...(onMachine ? [] : operations.boxes()),
      ...traffic.boxes(),
    ],
  }
}
