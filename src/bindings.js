import { clamp } from './geometry.js'
import { smooth } from './lift-system.js'

// The boot travels first, then the two buckles close in turn under
// the glove. Reversing the sequence frees the boot before a push.
export function bindingChange(from, to) {
  const fastening = to === 'ride'
  const rear = fastening ? 1.16 : from === 'ride' ? 0.94 : 0
  const front = to === 'walk' ? 0.48 : 0
  const duration = rear + front
  let elapsed = 0
  return {
    to,
    get started() {
      return elapsed > 0
    },
    step(dt, speed, click) {
      if (speed > 0) return false
      const previous = elapsed
      elapsed = Math.min(duration, elapsed + dt)
      if (click) {
        const at = (t, toe) => {
          if (previous < t && t <= elapsed) click(toe)
        }
        if (rear) {
          at(rear * (fastening ? 0.48 : 0.37), !fastening)
          at(rear * (fastening ? 0.63 : 0.52), fastening)
        }
        if (front) {
          at(rear + front * 0.52, true)
          at(rear + front * 0.61, false)
        }
      }
      return elapsed === duration
    },
    pose() {
      if (front && elapsed >= rear) return { loose: 1, bend: smooth(0, front * 0.68, elapsed - rear) }
      const t = clamp(elapsed / rear)
      const phase = fastening ? t : 1 - t
      return {
        loose: 1 - 0.65 * smooth(0, 0.32, phase) - 0.35 * smooth(0.32, 0.74, phase),
        bend: smooth(0, 0.32, phase) * (1 - smooth(0.75, 1, phase)),
      }
    },
  }
}
