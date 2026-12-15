// Vertical motion in metres. The clearance is measured against the actual
// support after horizontal collision resolution, including terrace decks.
export function footJump() {
  let height = 0,
    velocity = 0,
    request = 0,
    support,
    recovery = 0
  return {
    press() {
      request = 0.12
    },
    cancel() {
      request = 0
    },
    reset() {
      request = height = velocity = recovery = 0
      support = undefined
    },
    get bend() {
      return Math.sin((Math.PI * recovery) / 0.18)
    },
    step(dt, ground) {
      if (request > 0 && !height) {
        velocity = 3.27
        request = 0
        recovery = 0
      }
      recovery = Math.max(0, recovery - dt)
      request = Math.max(0, request - dt)
      if (velocity || height) {
        // The moving ground never drags the jumping body up or down.
        height += (support ?? ground) - ground + dt * (velocity - 4.905 * dt)
        velocity -= 9.81 * dt
        if (height <= 0) {
          height = velocity = 0
          recovery = 0.18
        }
      }
      support = ground
      return height
    },
  }
}
