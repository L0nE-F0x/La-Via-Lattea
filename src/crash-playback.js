import { Quaternion } from 'three/webgpu'
import { V, clamp } from './geometry.js'
import { emptyFrame } from './replay-frames.js'

// Debris stays on the snow for this long, live and on the tape.
export const crashSeconds = 2.94

const guests = new Set(['ski', 'walk', 'board'])
const place = V(),
  size = V(),
  turn = new Quaternion()
const ease = (x, a, b) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// How much of a hit slides past: 0 is square on, 1 a scrape along the side.
// Uses the relative velocity, so clipping a guest who rides alongside reads
// as a brush and meeting one head on does not.
export function glancing({ vx, vz }, { nx = 0, nz = 0, body }) {
  const u = vx - (body?.vx ?? 0),
    v = vz - (body?.vz ?? 0)
  const speed = Math.hypot(u, v)
  return speed < 0.01 ? 0 : ease(Math.abs(u * nz - v * nx) / speed, 0.6, 0.94)
}

// Poles are strapped to a skier's wrists and the model keeps its gloves on.
// Others can lose their outer mitts to a square hit.
export const shedsMitts = (kind, glance = 0) => (kind === 'board' || kind === 'walk') && glance < 0.5

// Without the contact normal, compare the rider's heading with the line
// between the two bodies.
function estimate(yaw, x, z, other) {
  const dx = other.x - x,
    dz = other.z - z
  const d = Math.hypot(dx, dz)
  if (d < 0.01) return 0
  return ease(Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d, 0.6, 0.94)
}

// Everything the debris needs, as plain numbers and strings. It holds no
// actor, mesh or crowd slot, so it can sit on the tape and be saved with it.
export function crashSnapshot([x, z], yaw, speed, kind, surface, air = 0, other, glance, seed) {
  const { depth, roughness, wetness } = surface
  const crash = { v: 1, seed, life: crashSeconds, kind, x, z, yaw, speed, air: air || 0 }
  crash.surface = { depth, roughness, wetness }
  crash.glance = glance ?? (other && guests.has(kind) ? estimate(yaw, x, z, other) : 0)
  crash.guest = null
  // Cues from an earlier build have no seed. Derive one that never changes.
  crash.seed ??= Math.floor(Math.abs(Math.sin(x * 12.99 + z * 78.23 + speed * 3.7)) * 2 ** 31)
  if (!other || !guests.has(kind)) return crash
  const { outfit = null, variant = 0, scale = 1, skiLegs } = other
  crash.guest = { outfit, variant, scale, print: null, skis: null }
  for (const key of ['x', 'z', 'yaw', 'vx', 'vz']) crash.guest[key] = other[key]
  const blades = kind === 'ski' ? skiLegs?.map(({ shoe }) => shoe.children[0]) : null
  // Freeze the last visible boots before the crowd hands their slot on.
  if (blades?.every(Boolean))
    crash.guest.skis = blades.map((blade) => {
      blade.updateWorldMatrix(true, false)
      blade.matrixWorld.decompose(place, turn, size)
      turn.normalize()
      // Adding zero turns -0 into 0, which is all that JSON would keep of it.
      return [...place, ...turn, Math.abs(size.x), size.y, size.z].map((v) => v + 0)
    })
  return crash
}

const restore = (data) => (Array.isArray(data) ? crashSnapshot(...data) : data)

// A crowd of one clip rarely shows more than a couple of falls at a time.
const reels = 3

// Draw the debris of a clip at any moment. The recorded frames drive each
// burst, never the frames of the playback, so speed and seeking cannot change
// it: the same second is the same picture, whichever way it is reached.
export function crashPlayback(wipeout, clip) {
  const bursts = clip.cues
    .filter((cue) => cue.type === 'burst')
    .map((cue) => ({ at: cue.time - clip.from, crash: restore(cue.data), film: null }))
  if (!wipeout.film) return impulses(wipeout, clip, bursts)
  const frame = emptyFrame()
  const recent = []

  function open(burst) {
    if (recent.length === reels) recent.shift().film = null
    recent.push(burst)
    burst.film = wipeout.film(burst.crash)
    let next = clip.indexAt(burst.at)
    if (clip.frameTime(next) < burst.at - 1e-6) next++
    burst.next = next
    burst.filmed = -Infinity
    // The hit came a few ticks before the frame that first showed it. The
    // fall has kept count since, even if the clip begins halfway through.
    clip.sample(clip.frameTime(next), frame)
    const late = frame.fall ? frame.fall.age - (clip.frameTime(next) - burst.at) : 0
    burst.late = clamp(late, 0, 0.12)
  }

  return {
    show(seconds) {
      const burst = bursts.findLast(({ at }) => at <= seconds + 1e-6)
      const age = burst && seconds - burst.at
      if (!burst || age >= crashSeconds) return wipeout.blank()
      if (!burst.film) open(burst)
      while (burst.filmed < seconds && burst.next < clip.count) {
        const at = (burst.filmed = clip.frameTime(burst.next++))
        clip.sample(at, frame)
        burst.film.add(at - burst.at + burst.late, frame.fall, [frame.p.x, frame.p.z], frame.effects?.surface)
      }
      burst.film.show(age + burst.late)
    },
    // Hand the snow back to the live game, exactly as it was left.
    close() {
      recent.length = 0
      for (const burst of bursts) burst.film = null
      wipeout.resume()
    },
    get open() {
      return recent.length
    },
  }
}

// Any other effects object still gets its one-off impulses in playback.
function impulses(wipeout, clip, bursts) {
  const frame = emptyFrame()
  let shown = -1
  return {
    show(seconds) {
      const dt = seconds - shown
      const runs = dt >= 0 && dt < 0.25
      if (!runs) wipeout.clear?.()
      else
        for (const { at, crash } of bursts)
          if (Math.max(0, at) > shown && at <= seconds) {
            const { x, z, yaw, speed, kind, surface, air } = crash
            wipeout.burst([x, z], yaw, speed, kind, surface, air)
          }
      clip.sample(seconds, frame)
      wipeout.update?.(runs ? dt : 0, frame.fall, [frame.p.x, frame.p.z], frame.effects?.surface)
      shown = seconds
    },
    close: () => wipeout.clear?.(),
    open: 0,
  }
}
