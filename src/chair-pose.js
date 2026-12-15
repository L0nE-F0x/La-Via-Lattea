import { mix } from './geometry.js'
import { smooth } from './lift-system.js'

// Use the carrier's clock for every motion tied to the terminals. The
// player can skip ahead and a pooled guest can first appear mid-journey.
export function chairPose({ t, exitAge, lane }, id, rise) {
  const seated = 1 - rise
  const hang = smooth(2.65, 4.5, t) * smooth(-1.65, -4.6, exitAge)
  const phase = t * (1.47 + 0.047 * id) + 2.07 * id
  const delay = 0.11 * (id % 4)
  // The rail finishes closing at 3.4 s and starts opening 3.45 s
  // before arrival. Reach over it from above and pull back in time.
  const rest = smooth(3.51 + delay, 4.19 + delay, t) * smooth(-3.62, -4.31, exitAge)
  const other = smooth(0.12, 0.71, Math.sin(0.36 * t + 1.64 * id))
  const main = -lane || 1
  // Glance across the chair, then down towards the snow. Give each
  // guest time to look at something before turning back to the line.
  const turn = Math.sin((0.415 + id * 0.017) * t + id * 2.83)
  const glance = main * hang * (smooth(0.45, 0.93, turn) - 0.79 * smooth(-0.51, -0.96, turn))
  const down = smooth(0.15, 0.85, Math.cos(0.83 * t + id)) * (1 - Math.abs(glance))
  return {
    seated,
    hang,
    phase,
    glance,
    lane,
    nod: seated * (0.19 * down + 0.08 * (1 - hang)),
    left: main < 0 ? rest : rest * other,
    right: main > 0 ? rest : rest * other,
  }
}

// Rock the shins a little out of phase. Keep the loose snowboard boot
// on its side of the deck. Both skis go flat before the boots take weight.
export function dangle(foot, s, board, { phase, hang, seated }) {
  const swing = hang * (0.071 * Math.sin(phase + s * 0.76) + 0.044 * Math.sin(0.69 * phase))
  foot.z += 0.53 * swing
  foot.y += (board ? 0.018 : 0.065) * seated + 0.26 * swing * swing
  return (board ? 0.152 * seated : 0) - swing
}

export function restGlove(wrist, pole, s, { seated, lane, left, right }) {
  const rest = s < 0 ? left : right
  wrist.x = mix(wrist.x, 0.177 * s, rest)
  wrist.y = mix(wrist.y - 0.018 * seated, 0.951, rest) + 0.105 * Math.sin(Math.PI * rest)
  wrist.z = mix(wrist.z - 0.059 * seated, 0.465, smooth(0.29, 1, rest))
  pole.x = mix(pole.x, s === lane ? 0 : s * 0.16, seated)
  pole.y = mix(pole.y, -1, seated)
  pole.z = mix(pole.z, 0.12, seated)
  return rest
}
