import { clamp } from './geometry.js'

// A fast display can draw the same simulation tick twice. Keep both the
// stride and the weight on the planted foot until time actually advances.
// The speed used by collisions and sound stays independent of the pose.
export function advanceGait(guest, distance, dt, skis = false) {
  if (dt <= 0) return
  guest.speed = distance / dt
  guest.step += distance * (skis ? 2.9 : 4.76)
  const target = clamp(guest.speed * 0.25, 0, 0.7)
  // Walkers plant their feet over about a sixth of a second on stopping.
  const change = 1.6 * dt
  guest.pace = skis ? target : clamp(target, guest.pace - change, guest.pace + change)
}
