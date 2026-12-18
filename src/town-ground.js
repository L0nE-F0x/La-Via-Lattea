// Static street dressing shares the walkable triangles and the drivable
// surface. Seats and plinths stay level. Tyres and outdoor tables follow a
// least-squares tangent through all four feet, including the crossfall.
import { onFace } from './town-massing.js'

// Track half-width, front and rear axle offsets as fractions of each
// Blender envelope. The bus has a particularly long rear overhang.
const axles = {
  citycar: [0.369, 0.306, -0.341],
  familiare: [0.404, 0.308, -0.272],
  navetta: [0.365, 0.336, -0.293],
  pulmino: [0.308, 0.34, -0.223],
}
const visitors = new Set(['gianni', 'marta', 'guida'])
const footings = new Set(['panchina', 'portasci', 'vasca', 'bidone', 'Raccolta'])

export function objectAt([asset, x, z, width, depth, angle, variant], country) {
  const car = Object.hasOwn(axles, asset)
  const person = visitors.has(asset)
  const name = asset === 'Bandiera' && country === 'montgenevre' ? 'Drapeau' : asset
  return { name, x, z, width, depth, angle, variant, car, person, box: [x, z, width, depth, angle] }
}

export function contacts(o) {
  const [x, front, rear] = axles[o.name] ?? (o.person ? [0.264, 0.12, -0.12] : [0.422, 0.425, -0.425])
  return { w: x * o.width, front: front * o.depth, rear: rear * o.depth }
}

export function seat(o, ground) {
  const { name, car, person } = o
  const { w, front, rear } = contacts(o)
  const height = (side, t) => ground(...onFace(o, side * w, t))
  const a = height(-1, rear),
    b = height(1, rear),
    c = height(-1, front),
    e = height(1, front)
  const slope = (c + e - a - b) / (2 * (front - rear))
  const mean = (a + b + c + e) * 0.25 - slope * (front + rear) * 0.5
  const high = Math.max(a, b, c, e, ground(o.x, o.z))
  const low = Math.min(a, b, c, e)
  const roll = Math.atan((b + e - a - c) / (4 * w))
  const pitch = -Math.atan(slope * Math.cos(roll))
  const spread = high - low
  const warp = Math.abs(a + e - b - c) * 0.25
  const pad = footings.has(name) && spread > 0.044
  const tilt = car || name === 'terrazza' || (!pad && footings.has(name))
  // Settle wheels by the residual crossfall so even the lightest wheel
  // touches the ground. The planner rejects badly twisted parking sites.
  const stone = name === 'Ottagono' || name === 'Napoleon' || name === 'Fontana' || name === 'Obelisco' || name === 'Acqua' || name === 'Getto'
  const y = pad
    ? high + 0.014
    : stone
      ? high - 0.018
      : person
        ? low - 0.002
        : mean - Math.min(0.027, warp + 0.006)
  return { y, roll: tilt ? roll : 0, pitch: tilt ? pitch : 0, pad, spread, warp }
}
