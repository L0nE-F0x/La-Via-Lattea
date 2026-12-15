import { clamp } from './geometry.js'

// A captured pointer can roll continuously between a carve and a brake.
// Keep the other hand free to drag the camera, jump, or press an action.
export function thumbstick(container, paused) {
  const state = { x: 0, y: 0, run: false, reset }
  let id, stick, cx, cy, radius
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
    if (e.pointerId !== id) return
    const dx = (e.clientX - cx) / radius,
      dy = (e.clientY - cy) / radius
    const d = Math.hypot(dx, dy)
    const scale = d ? clamp((d - 0.12) / 0.72) / d : 0
    state.x = dx * scale
    state.y = dy * scale
    state.run = d > 0.91
    stick.style.setProperty('--dx', (dx / Math.max(1, d)) * radius * 0.61 + 'px')
    stick.style.setProperty('--dy', (dy / Math.max(1, d)) * radius * 0.61 + 'px')
  }
  container.addEventListener('pointerdown', (e) => {
    if (paused() || !e.target.matches('.stick') || id != null) return
    stick = e.target
    id = e.pointerId
    const b = stick.getBoundingClientRect()
    cx = b.x + b.width / 2
    cy = b.y + b.height / 2
    radius = b.width / 2
    stick.setPointerCapture(id)
    move(e)
  })
  container.addEventListener('pointermove', move)
  for (const type of ['pointercancel', 'pointerup', 'lostpointercapture'])
    container.addEventListener(type, (e) => {
      if (id === e.pointerId) reset()
    })
  return state
}
