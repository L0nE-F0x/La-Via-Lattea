import { clamp } from './math.js'

// A captured pointer can roll continuously between a carve and a brake.
// Keep the other hand free to drag the camera, jump, or press an action.
export function thumbstick(container, paused) {
  const state = { x: 0, y: 0, run: false, reset }
  let id = null,
    stick = null,
    cx = 0,
    cy = 0,
    radius = 1
  function reset() {
    if (stick) {
      stick.style.removeProperty('--dx')
      stick.style.removeProperty('--dy')
    }
    stick = id = null
    state.x = state.y = 0
    state.run = false
  }
  function move(e) {
    if (e.pointerId !== id || !stick) return
    const dx = (e.clientX - cx) / radius,
      dy = (e.clientY - cy) / radius
    const d = Math.hypot(dx, dy)
    const scale = d ? clamp((d - 0.12) / 0.72) / d : 0
    state.x = dx * scale
    state.y = dy * scale
    state.run = d > 0.91
    const inv = Math.max(1, d)
    stick.style.setProperty('--dx', (dx / inv) * radius * 0.61 + 'px')
    stick.style.setProperty('--dy', (dy / inv) * radius * 0.61 + 'px')
  }
  function release(e) {
    if (id !== null && e.pointerId === id) reset()
  }
  container.addEventListener('pointerdown', (e) => {
    if (paused() || !e.target.matches('.stick') || id != null) return
    const b = e.target.getBoundingClientRect()
    if (!b.width) return
    stick = e.target
    id = e.pointerId
    cx = b.x + b.width / 2
    cy = b.y + b.height / 2
    radius = b.width / 2
    try {
      stick.setPointerCapture(id)
    } catch {
      // Synthetic or already-cancelled pointer ids can throw in mobile Safari.
    }
    move(e)
  })
  container.addEventListener('pointermove', move)
  // Listen on window as well as container so releases outside the element or
  // OS gesture cancellations never strand a ghost thumbstick input.
  for (const type of ['pointercancel', 'pointerup', 'lostpointercapture']) {
    container.addEventListener(type, release)
    addEventListener(type, release)
  }
  addEventListener('touchcancel', reset, { passive: true })
  addEventListener('blur', reset)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) reset()
  })
  return state
}
