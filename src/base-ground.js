import { V } from './geometry.js'
import { bearing, point } from './routes.js'

// Keep map markers on their survey points. The Claviere arrival needs
// room on the village side of the covered Baby lift for both the parked
// car and the chase camera. In Cesana face clear of the station posts.
export function baseArrival(area, lift) {
  const { p, name } = area
  if (name === 'Sestriere') return { p, yaw: -1.83 }
  const yaw = bearing(p, lift.p[0])
  if (name === 'Claviere') return { p: point(p, yaw + Math.PI / 2, 4.3), yaw: yaw + 0.79 }
  return { p, yaw: name === 'Cesana Torinese' ? yaw + 0.18 : yaw }
}

// Sample the two triangles the near terrain ring draws, including its
// diagonal. A smooth height at the same point can miss a tyre by centimetres.
export function villageSurface(height, snow, step) {
  return (x, z) => {
    const u = Math.floor(x / step) * step
    const v = Math.floor(z / step) * step
    const a = (x - u) / step,
      b = (z - v) / step
    const left = height(u, v + step),
      right = height(u + step, v)
    const ground =
      a + b <= 1
        ? height(u, v) * (1 - a - b) + right * a + left * b
        : height(u + step, v + step) * (a + b - 1) + left * (1 - a) + right * (1 - b)
    return ground + snow.pisteHeight(x, z)
  }
}

// Keep both leaves above the snow on sloping streets. The outside
// interaction stays on the pavement, clear of the last stone tread.
export const treadDepth = (steps) => 0.53 + 0.25 * steps

export function fitDoor(door, ground) {
  const { wall, yaw, h } = door
  const front = point(wall, yaw, 0.53)
  const ends = [-0.9, 0, 0.9].map((u) => ground(...point(front, yaw + Math.PI / 2, u)))
  const low = Math.min(...ends)
  const high = Math.max(...ends)
  const sill = Math.max(h, high + 0.03)
  const steps = high > h + 0.065 || low < h - 0.09 ? Math.min(3, Math.ceil((sill - low) / 0.205)) : 0
  const depth = treadDepth(steps)
  const block = [...point(wall, yaw, depth / 2), 2.7, depth, yaw]
  return { ...door, h: steps ? sill : h, steps, block }
}

// Anchor the counter at the service window. Keep the building upright
// and settle the rack and guests separately on the surrounding grade.
export function placeOffice(counter, office, base, angle, fr, surface) {
  const [x, z] = point(point(base, angle + Math.PI / 2, 2.86), angle, 6.85)
  counter.position.set(x, 0, z)
  counter.rotation.y = angle + Math.PI - 0.115
  function ground(u, v) {
    const q = counter.localToWorld(V(u, 0, v))
    return surface(q.x, q.z)
  }
  counter.position.y = ground(0, 1.5)
  office.place(fr, (x, z) => ground(x, z) - counter.position.y)
}

// Centres of the four tyre contact patches in the parked crossover.
export const halfTrack = 0.785,
  rearAxle = -1.28,
  frontAxle = 1.34

export function parkCar(car, base, angle, ground) {
  const [x, z] = point(base, angle - 1.035, 7.45)
  const yaw = angle - 1.075 + Math.PI
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const tire = (u, v) => ground(x + u * c + v * s, z - u * s + v * c)
  const backLeft = tire(-halfTrack, rearAxle),
    backRight = tire(halfTrack, rearAxle),
    frontLeft = tire(-halfTrack, frontAxle),
    frontRight = tire(halfTrack, frontAxle)
  // Fit a plane to both axles. Allow a little compression in the powder.
  const rear = (backLeft + backRight) * 0.5
  const rise = ((frontLeft + frontRight) * 0.5 - rear) / (frontAxle - rearAxle)
  const cross = (backRight + frontRight - backLeft - frontLeft) / (4 * halfTrack)
  const pitch = -Math.atan(rise)
  car.position.set(x, rear - rearAxle * rise - 0.013, z)
  car.rotation.set(pitch, yaw, Math.atan(cross * Math.cos(pitch)), 'YXZ')
}
