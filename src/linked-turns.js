import { wrap } from './routes.js'

const linkWindow = 2.6

// A turn needs both travel and a real change of heading on a loaded edge.
// Don't award straight traverses, tapping keys, or spinning in place.
export function linkedTurns() {
  let count, last, remaining, direction, arc, distance
  function reset() {
    count = last = remaining = direction = arc = distance = 0
  }
  reset()
  return {
    reset,
    get count() {
      return count
    },
    get fraction() {
      return remaining / linkWindow
    },
    step(dt, rider, before, onSnow) {
      if ((rider.braking > 0.6 && rider.brakeTime > 0.24) || rider.groundSpeed < 5) {
        reset()
        return 0
      }
      if (last) {
        remaining -= dt
        if (remaining <= 0) reset()
      }
      const side = Math.sign(rider.edge)
      if (!onSnow || Math.abs(rider.edge) < 0.24 || Math.abs(rider.slip) > 0.36) {
        arc = distance = 0
        return 0
      }
      if (side === last) return 0
      if (direction !== side) {
        direction = side
        arc = distance = 0
      }
      distance += dt * rider.groundSpeed
      arc += side * wrap(rider.yaw - before)
      if (distance < 2.4 || arc < 0.19) return 0
      remaining = linkWindow
      last = side
      count++
      return count < 2 ? 0 : Math.min(count, 5) * 15
    },
  }
}
