import { mix } from './geometry.js'
import { gateV, isChair, smooth } from './lift-system.js'

// Look alongside the rope, leaving the centre of the front window clear.
export function terminalAngle(r) {
  return r.type === 'gondola' ? -2.9 : r.l.tram ? -3.02 : -3.035
}

export function lineAngle(r, span, t, panorama) {
  // The reversible tram has towers on one side of its single track.
  // Keep the view on the open side of the cabin in both directions.
  const side = r.l.tram ? -r.dir : 1
  const sweep = panorama ? 0.84 + 0.83 * Math.sin(t * 0.104) : 0
  return mix(terminalAngle(r), -Math.PI + side * (0.61 + sweep), span)
}

// The lens enters the destination hall several metres before the bench.
export function openSpan(r) {
  const start = r.dir > 0 ? r.s : r.l.len - r.s
  const end = r.l.len - start
  return smooth(5, 22, start) * (r.l.tram ? smooth(21, 42, end) : smooth(13, 32, end))
}

// On a steep descent the roof can already be below the riders' feet.
// Follow the rope ahead of the carrier until the lens is inside the hall.
export function belowRope(r, cable, range, angle, span, eye) {
  if (span === 1) return eye
  const s = r.s - r.dir * range * Math.cos(angle)
  const limit = cable(r.l, s, r.dir).h - 0.95
  return mix(Math.min(eye, limit), eye, span)
}

// Keep the loading shot inside the span between the piers. Both Wide
// and Chase pull back to their normal distance out on the line.
export function boardingView(st, r, t, pose) {
  const pass = smooth(-7.25, -5.65, t)
  const [x, z] = st.local([pose.x, pose.z])
  let angle = -0.12
  let range = 4.05
  let height = 2.22
  let target = 1.25
  if (isChair(r.type)) {
    const turn = smooth(-5.85, -1.92, t)
    const front = smooth(-3.06, -0.65, t)
    angle = mix(angle, Math.PI * 2 + terminalAngle(r), turn)
    range = mix(range - 1.37 * pass, 5.84, front)
    height = mix(height, 1.74, front) + 0.64 * Math.sin(Math.PI * turn) ** 2
    target = mix(target, 0.99, pass)
  } else if (r.l.surface) {
    angle = mix(angle, 0, pass)
    range = mix(range, r.l.carpet ? 3.6 : 4.8, smooth(-4, 0, t))
    height = mix(height, r.l.carpet ? 1.35 : 1.55, smooth(-4, 0, t))
    target = mix(target, 1.33, pass)
    // The downhill chase angle hides the handoff behind the backpack.
    if (!r.l.carpet) {
      const pickup = smooth(-2.7, -0.42, t)
      angle = mix(angle, -1.13, pickup)
      range = mix(range, 3.15, pickup)
      height = mix(height, 1.29, pickup)
      target = mix(target, 1.03, pickup)
    }
  } else {
    // Look diagonally along the boarding party, then slip around the
    // cabin nose through the gap between the sliding door and the post.
    const tram = r.l.tram
    const door = smooth(-6.45, -4, t)
    const front = smooth(-3.5, -1.18, t)
    const pull = smooth(-1.83, 0, t)
    const side = mix(st.rail + 1.12, tram ? 2.13 : 3.54, front)
    const end = mix(-2.22, tram ? 2.53 : 2.51, tram ? smooth(-3.5, -1.84, t) : smooth(-3.91, -2.02, t))
    const length = tram ? 14 : 7.4
    const dx = mix(-Math.sin(angle) * range, mix(side - x, -Math.sin(terminalAngle(r)) * length, pull), door)
    const dz = mix(-Math.cos(angle) * range, mix(end - z, -Math.cos(terminalAngle(r)) * length, pull), door)
    angle = Math.atan2(-dx, -dz)
    range = Math.hypot(dx, dz)
    height = mix(mix(height, 1.43, smooth(-4.95, -2.38, t)), tram ? 3.5 : 1.55, pull)
    // Pass above the last guest while the rider crosses the sill, then
    // drop below the roof line to watch the turn into the rear bench.
    if (!tram) height += 1.49 * smooth(-3.57, -2.78, t) * (1 - smooth(-2.58, -1.92, t))
    target = mix(target, tram ? 2.8 : 1.12, pull)
  }
  // Follow the reader in world height. The rider can be well above the
  // scanner by the time the camera reaches the lintel on a steep approach.
  const ahead = z - Math.cos(angle) * range - gateV
  const roof = st.header - pose.y - 0.8
  height = mix(height, Math.min(height, roof), smooth(-4.05, -2.24, ahead) * smooth(2.45, 0.55, ahead))
  return { angle, range, height, target }
}
