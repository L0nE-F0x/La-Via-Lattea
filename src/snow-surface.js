import { OPEN, CLOSE, demand } from './resort.js'
import { clamp, mix } from './geometry.js'

function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// Integrate the lift demand schedule once. Time skips and late arrivals see
// the same cumulative traffic. Nearby riders also stamp actual tracks.
const traffic = [0]
for (let minute = 0; minute < (CLOSE - OPEN) * 60; minute++)
  traffic.push(traffic.at(-1) + demand(OPEN + (minute + 0.5) / 60))
function trafficFraction(hour) {
  const m = clamp((hour - OPEN) * 60, 0, traffic.length - 1)
  const i = Math.floor(m)
  return mix(traffic[i], traffic[Math.ceil(m)], m - i) / traffic.at(-1)
}

// The same clock drives the piste shader and the board. Fresh corduroy at
// opening gives way to tracks and clumps. Wet snow firms up again at dusk
// before the next grooming pass. These are game conditions, not a forecast.
export function snowConditions(hour = 9) {
  return {
    wear: trafficFraction(hour) * (1 - smooth(19, 23, hour)),
    wetness: smooth(10.3, 14.5, hour) * (1 - smooth(15.1, 18.25, hour)),
    frost: 1 - smooth(8.2, 11.75, hour) + smooth(16.1, 19, hour),
  }
}

// Metre-scale rolls and short ridges. Use the same world coordinates as
// the shader so the track feels the same on every pass and at every FPS.
export function snowTexture(x, z) {
  return (
    0.5 +
    0.25 * Math.sin(0.219 * x + 0.137 * z) * Math.sin(0.326 * z - 0.075 * x) +
    0.15 * Math.sin(1.47 * x - 0.74 * z) +
    0.1 * Math.sin(2.88 * z + 2.13 * x)
  )
}

function properties(groomed, texture, { wear, wetness, frost }) {
  const powder = 1 - groomed
  const roughness = mix(0.035 + wear * (0.21 + 0.72 * texture), 0.44 + 0.47 * texture, powder)
  const depth = mix(0.006 + roughness * 0.085, (0.19 + 0.29 * texture) * (1 - 0.16 * wetness), powder)
  // Drag is the dimensionless sliding friction coefficient. Edge purchase
  // and the boot-deep ploughing resistance in powder are separate effects.
  const drag = mix(0.018 + 0.022 * roughness + wetness * 0.014, 0.043 + depth * 0.05, powder)
  const grip = mix(1 - frost * 0.091 - 0.22 * roughness, 0.75 - depth * 0.28, powder)
  const kind = powder >= 0.5 ? 'powder' : roughness > 0.3 ? 'tracked' : 'groomed'
  return { kind, groomed, powder, roughness, grip, drag, depth, wetness }
}

export const groomedSnow = properties(1, 0.5, snowConditions(9))
export const deepSnow = properties(0, 0.5, snowConditions(9))
export const pisteThickness = 0.07

// The selected route doesn't say what's under the board. Index all piste
// segments once and take the union at junctions, including unselected runs.
export function createSnowSurface(runs) {
  const cells = new Map(),
    size = 48
  const key = (x, z) => x + z * 65536
  for (const run of runs) {
    if (run.diff === 4) continue // A freeride route is a line on the map only.
    for (let i = 1; i < run.p.length; i++) {
      const [x, z] = run.p[i - 1],
        [X, Z] = run.p[i]
      const a = (run.widths?.[i - 1] ?? run.width) * 0.5
      const b = (run.widths?.[i] ?? run.width) * 0.5
      const radius = Math.max(a, b)
      const u = X - x,
        v = Z - z
      if (!(radius > 0) || !(u || v)) continue
      const segment = { x, z, u, v, a, b, inv: 1 / (u * u + v * v) }
      const right = Math.floor((Math.max(x, X) + radius) / size)
      const bottom = Math.floor((Math.max(z, Z) + radius) / size)
      for (let j = Math.floor((Math.min(z, Z) - radius) / size); j <= bottom; j++)
        for (let k = Math.floor((Math.min(x, X) - radius) / size); k <= right; k++) {
          const id = key(k, j)
          if (!cells.has(id)) cells.set(id, [])
          cells.get(id).push(segment)
        }
    }
  }
  function insideDistance(x, z, stopAt) {
    const segments = cells.get(key(Math.floor(x / size), Math.floor(z / size)))
    let verge = 0
    if (segments)
      for (const s of segments) {
        const dx = x - s.x,
          dz = z - s.z
        const t = clamp((dx * s.u + dz * s.v) * s.inv)
        const distance = Math.hypot(dx - t * s.u, dz - t * s.v)
        verge = Math.max(verge, mix(s.a, s.b, t) - distance)
        if (verge > stopAt) break
      }
    return verge
  }
  // The same index keeps trees and marker poles out of the skiable lanes.
  function contains(x, z, inset = 0) {
    return insideDistance(x, z, inset) > inset
  }
  function groomedAt(x, z) {
    return smooth(0.6, 3.65, insideDistance(x, z, 3.65))
  }
  // A groomer's last pass stops short of the shoulder, but the raised
  // snow continues out to the ribbon edge. Ease over the lip separately.
  function pisteHeight(x, z) {
    return pisteThickness * smooth(0, 0.55, insideDistance(x, z, 0.55))
  }
  function sample([x, z], hour) {
    return properties(groomedAt(x, z), snowTexture(x, z), snowConditions(hour))
  }
  return { sample, contains, groomedAt, pisteHeight }
}
