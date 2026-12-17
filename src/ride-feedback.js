import { clamp, mix } from './math.js'
import { snowRush } from './snow-contact.js'

// Closing speed, not proximity. A skier safely alongside should never
// set this off. The 22 m contact pool only sees half a second of a fast
// run, so use the same visible guests as the renderer for the warning.
export function crossingAhead(visitors, position, rider) {
  const [x, z] = position
  if (rider.speed < 10 || rider.lift > 1.6) return null
  let warning = null
  for (const { g, q, d } of visitors) {
    if (d > 110) continue
    const dx = q.x - x,
      dz = q.z - z
    if (dx * rider.vx + dz * rider.vz < 0) continue
    const u = rider.vx - Math.sin(q.yaw) * q.speed
    const v = rider.vz - Math.cos(q.yaw) * q.speed
    const relative = u * u + v * v
    if (relative < 25) continue
    const seconds = (dx * u + dz * v) / relative
    if (!(seconds > 0 && seconds < (warning?.seconds ?? 2.2))) continue
    const side = (v * dx - u * dz) / Math.sqrt(relative)
    if (Math.abs(side) > 1.6 + 0.65 * seconds) continue
    warning = { p: [q.x, q.z], kind: q.walk ? 'walk' : g.kind, seconds, side, distance: d }
  }
  return warning
}

// The camera moves closer to the snow as the rider compresses. Only the
// eye moves, so reading the line and aiming the board remain independent.
export function rideFeedback() {
  let lastPulse = -Infinity
  let pressed = false
  let pastHundred = false
  const view = {
    rush: 0,
    lower: 0,
    lens: 0,
    pulse: 0,
    reset() {
      view.rush = view.lower = view.lens = view.pulse = 0
      pressed = pastHundred = false
      lastPulse = -Infinity
    },
    update(dt, time, speed, rider, air, calm, impact = 0) {
      if (calm || !rider) {
        view.reset()
        return
      }
      const fast = snowRush(speed)
      const rate = fast > view.rush ? 4.5 : 7
      view.rush = mix(view.rush, fast, 1 - Math.exp(-dt * rate))
      view.lens = 5.5 * clamp(speed / 24) + view.rush * (11 + 2.5 * rider.tuck)
      const contact = 1 - clamp(air / 0.25)
      const load = Math.max(Math.abs(rider.edge), rider.braking)
      const buzz = Math.sin(47 * time) * 0.65 + Math.sin(69 * time) * 0.35
      view.lower =
        view.rush *
        (0.22 + 0.12 * rider.tuck + contact * buzz * (0.004 + 0.018 * rider.chatter + 0.006 * load))

      // Short, distinct pulses for crossing 100 km/h, biting into a
      // turn and touching down. Never buzz continuously or during replay.
      const over = speed * 3.6 >= (pastHundred ? 89 : 100)
      const biting = !air && load > (pressed ? 0.35 : 0.78) && speed > 18
      const hit = impact > 3.2 ? Math.min(33, 9 + 3 * impact) : 0
      const pulse = hit || (biting && !pressed ? 11 + 8 * fast : over && !pastHundred && !air ? 14 : 0)
      view.pulse = 0
      if (pulse && time - lastPulse > (hit ? 0.19 : 0.65)) {
        view.pulse = Math.round(pulse)
        lastPulse = time
      }
      pastHundred = over
      pressed = biting
    },
  }
  return view
}
