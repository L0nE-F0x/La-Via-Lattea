import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { PerspectiveCamera } from 'three/webgpu'
import { avoid, playerRadius } from '../src/contacts.js'
import { decodeWoodland } from '../src/woodland.js'
import { forest } from '../src/forest.js'
import { V, clamp } from '../src/geometry.js'
import { fallLine, fly, launch, motion, rideStep, tick } from '../src/motion.js'
import { parkShape, parkSite } from '../src/park-shape.js'
import { drawInputs } from '../src/replay-frames.js'
import {
  boardRotation,
  boardSlope,
  carvePose,
  fallStep,
  flex,
  settleLanding,
  touchdown,
  wipeout,
} from '../src/riding.js'
import { at, bearing, distance, nearest, point, prepare, widthAt, wrap } from '../src/routes.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { height } from './height.mjs'

const read = (file) => readFileSync(new URL('../public/' + file, import.meta.url))
export const atlas = JSON.parse(read('atlas.json'))
atlas.runs.forEach(prepare)
const snow = createSnowSurface(atlas.runs)
// The camera fixture uses hand-timed ollies on the bare survey. Keep the
// same raked approach as the playable jump lane under those tricks.
const park = parkShape(atlas.runs[parkSite.run], height)
const mask = gunzipSync(read('cover.vl'))
const woodland = decodeWoodland(gunzipSync(read('woodland.vl')))
function land(x, z) {
  const i = Math.floor((x + 20000) / 5),
    j = Math.floor((z + 9000) / 5)
  return (mask[(i + j * 5600) >>> 2] >>> ((i & 3) * 2)) & 3
}
export const snowHeight = (x, z) => height(x, z) + snow.pisteHeight(x, z)
export const piste = (name, longest = true) =>
  atlas.runs.filter((r) => r.name === name).sort((a, b) => (longest ? b.len - a.len : a.len - b.len))[0]

// The parts of createView() that a replay touches, with the real mountain and
// the real forest but no renderer.
// The flexible markers along both edges, placed the way scenery.js does it.
// Each is [x, z, metres along the piste].
export function markers(line) {
  const posts = []
  for (let j = 52; j < line.len; j += 52)
    for (const sign of [-1, 1]) {
      const across = bearing(at(line, j - 7), at(line, j + 7)) + Math.PI / 2
      posts.push([...point(at(line, j), across, widthAt(line, j) * 0.5 * sign), j])
    }
  return posts
}
// The same piste, ridden this far to the left of its middle.
export function beside(line, metres) {
  const p = []
  for (let s = 0; s <= line.len; s += 6)
    p.push(point(at(line, s), bearing(at(line, Math.max(0, s - 7)), at(line, s + 7)) + Math.PI / 2, metres))
  return prepare({ ...line, p })
}
export function standIn({ trees = true } = {}) {
  const calls = []
  const trunks = []
  const visit = forest({ height, land, woodland, forestClear: (x, z) => snow.contains(x, z) }, true)
  let last = null
  const view = {
    camera: new PerspectiveCamera(56, 16 / 9),
    terrain: { height, walkHeight: height, snowHeight },
    trunks,
    calls,
    moveTrees(x, z) {
      if (!trees || (last && distance(last, [x, z]) < 18)) return
      last = [x, z]
      trunks.length = 0
      visit(
        x,
        z,
        (X, Z, h, d2, seed, k) => {
          if (d2 < 45 ** 2) trunks.push([X, Z, playerRadius + 0.34 * k, 'tree', 11.5 * k])
        },
        () => {},
      )
    },
    setHour(hour) {
      view.hour = hour
    },
    draw(...args) {
      calls.push(args)
    },
  }
  return view
}

// Drive the real rider model down a piste at any display rate and draw it the
// way game.js does. `pilot(t, m)` returns what the player holds:
//   { steer, tuck, brake, jump, grab, flip, crash }
// Without `steer` the rider follows the middle of the piste.
export function ride(
  view,
  { line, s = 20, seconds = 8, fps = 60, speed = 12, pilot = () => ({}), fx, hour = 10 },
) {
  let p = [...at(line, s)]
  let m = motion(bearing(at(line, s), at(line, s + 8)), speed)
  let time = ride.clock ?? 0,
    charge = 0,
    fall = null,
    landing = null,
    owed = 0,
    released = false
  const start = time
  const log = []
  while (time - start < seconds) {
    owed += 1 / fps
    while (owed >= tick) {
      owed -= tick
      time += tick
      const keys = pilot(time - start, m)
      const here = nearest(line, p)
      const ahead = bearing(p, at(line, here.s + 9 + m.speed * 0.5))
      const steer = keys.steer ?? clamp(wrap(ahead - m.yaw) * 2.4, -1, 1)
      const slope = { ...fallLine(height, p), tilled: park.tilled(p) }
      const before = height(...p)
      if (fall) {
        if (fallStep(fall, tick, slope, snow.sample(p, hour))) fall = null
        else p = [p[0] + fall.vx * tick, p[1] + fall.vz * tick]
        continue
      }
      if (keys.crash) {
        fall = wipeout(m, { kind: 'tree', nx: -Math.sin(m.yaw), nz: -Math.cos(m.yaw) }, m.speed)
        fx?.wipeout.burst(p, m.yaw, fall.impact, fall.kind, snow.sample(p, hour), fall.air)
        continue
      }
      if (!m.lift) {
        rideStep(m, tick, slope, steer, !!keys.tuck, !!keys.brake, snow.sample(p, hour), charge)
        if (keys.jump) charge = clamp(charge + tick, 0, 0.75)
        else if (charge) {
          launch(m, slope, charge, snow.sample(p, hour), 0)
          charge = 0
          released = true
        }
      }
      p = [p[0] + m.vx * tick, p[1] + m.vz * tick]
      avoid(p, [], view.trunks, [], m.lift)
      if (m.lift) {
        if (
          fly(
            m,
            tick,
            before,
            height(...p),
            fallLine(height, p),
            keys.steer ?? 0,
            keys.grab ?? 0,
            keys.flip ?? 0,
          )
        ) {
          const result = touchdown(m)
          if (result.caught) fall = wipeout(m, { kind: 'edge' }, 8)
          else landing = { p: [...p], yaw: m.yaw, speed: m.groundSpeed, skid: result.skid, impact: m.impact }
        }
      } else if (!fall) settleLanding(m, tick)
      flex(m, charge, time, tick)
    }
    ride.clock = time
    view.moveTrees(...p)
    const rot = m.yaw + m.slip
    const plane = boardSlope(fallLine(height, p, 0.83), rot)
    const up = snowHeight(...p) + 0.008 + m.lift
    const carve = fall ? null : carvePose(m)
    const air = fall ? fall.air : m.lift
    fx?.(
      ...[p, m.yaw, 'ride', time, fall?.speed ?? m.groundSpeed, carve?.cant ?? 0, air, m.slip + m.skidAngle],
      ...[true, true, hour, snow.sample(p, hour), landing, fall],
    )
    const given = {
      p: V(p[0], up, p[1]),
      kind: 'board',
      aim: V(p[0], up + 1.36, p[1]),
      cam: V(p[0] - Math.sin(m.yaw) * 4, up + 2.2, p[1] - Math.cos(m.yaw) * 4),
      rot,
      t: time * 3,
      pace: clamp(m.groundSpeed / 12),
      grab: m.grasp,
      tilt: plane.pitch * (m.lift > 0.2 ? 0.3 : 1),
      spin: boardRotation(m),
      roll: m.lift ? 0 : plane.roll,
      lift: false,
      edge: m.edge,
      slip: carve || fall ? m.twist : m.slip,
      compression: m.compression,
      clock: time,
      stand: 0,
      scan: 0,
      showBoard: false,
      glide: 0,
      jump: 0,
      landing: 0,
      fall,
      skating: null,
      carve,
    }
    view.draw(...drawInputs.map((name) => given[name]))
    log.push({
      time,
      ...given,
      fall: fall && { ...fall },
      air,
      lifted: m.lift,
      p3: [p[0], up, p[1]],
      landing,
      speed: m.groundSpeed,
    })
    landing = null
  }
  return { log, released }
}
ride.clock = 0

// A charged jump at `when`, with an optional flip, grab and spin.
export const jumpAt =
  (when, { flip = 0, grab = 0, spin = 0, charge = 0.75 } = {}) =>
  (t, m) => ({
    jump: t > when - charge && t < when,
    flip: m.flightTime > 0.06 && m.flightTime < 0.12 ? flip : 0,
    grab: m.lift ? grab : 0,
    ...(m.lift && spin ? { steer: m.flightTime < 0.5 ? spin : 0 } : {}),
  })
