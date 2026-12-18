import { clamp, mesh } from './geometry.js'
import { Craft, stone } from './craft.js'
import { quoins, rect, rubbleWall, wall } from './stonework.js'
import { terraceAngle } from './terrace-angle.js'
import { dressChalet } from './chalet.js'
import { stairFlight } from './terrace-stairs.js'

// The same chalet moves between sites. On steep pitches the rear of the
// house can be ten metres above the snow even when the steps meet it.
function foundations(ground, floor) {
  const rock = new Craft(82)
  function support(half, back, front, top, existingBottom, cellar = false) {
    // Sample the whole rim in the rotated chalet frame. Bury the footing
    // slightly to allow for the terrain mesh interpolating between samples.
    function foot(x, z, dx, dz) {
      let low = floor
      for (let i = 0; i <= 14; i++) low = Math.min(low, ground(x + (dx * i) / 14, z + (dz * i) / 14))
      return low - floor - 0.4
    }
    const z = (front + back) / 2
    const depth = front - back
    const rear = foot(-half, back, 2 * half, 0)
    const left = foot(-half, back, 0, depth)
    const right = foot(half, back, 0, depth)
    const bottom = Math.min(rear, left, right, foot(-half, front, 2 * half, 0))
    if (bottom >= existingBottom) return
    rock.box(0x746e62, 0, (top + bottom) / 2, z, 2 * half, top - bottom, depth)
    rock.box(0x938578, 0, top - 0.08, z, 2 * half + 0.24, 0.18, depth + 0.24)
    function face(frame, span, low, bays) {
      if (low > top - 0.2) return
      const holes = []
      // Small recessed grilles break up the tall downhill cellar wall.
      for (const u of bays) {
        const [x, , v] = frame.point(u, 0, 0)
        if (ground(x, v) > floor - 3.8) continue
        const panel = (color, y, d, w, h, depth) =>
          rock.box(color, ...frame.point(u, y, d), w, h, depth, 0, Math.atan2(frame.n.x, frame.n.z))
        holes.push(rect(u, -2.7, 1.42, 0.83))
        panel(0x31281e, -2.7, 0.014, 1.44, 0.84, 0.04)
        for (let i = -2; i <= 2; i++) panel(0x64412c, -2.7 + i * 0.14, 0.052, 1.3, 0.09, 0.068)
        panel(0x948778, -2.25, 0.062, 1.76, 0.16, 0.25)
        panel(0xb2a89b, -3.13, 0.08, 1.68, 0.14, 0.28)
      }
      rubbleWall(rock, frame, [-span, span], [low, top - 0.17], { size: 0.64, depth: 0.07, holes })
    }
    if (cellar) face(wall([0, 0, back], [-1, 0, 0]), half, rear, [-4, 0, 4])
    for (const s of [-1, 1]) {
      face(wall([s * half, 0, z], [0, 0, -s]), depth / 2, s < 0 ? left : right, cellar ? [-2, 2] : [])
      quoins(rock, s * half, back, bottom, top - 0.17, s, -1, 0.42)
    }
  }
  // Match the stone courses on the shell and the wider terrace. Overlap
  // beneath the serving hatch so no daylight shows between the two.
  support(6.1, -11.7, -3.7, -1.2, -4.2, true)
  support(6.91, -3.93, 4.02, -2.5, -3.85)
  return rock.p.length ? rock.geom() : null
}

// The chalet faces uphill. Keep the full deck above the snow and join it
// to the uphill approach with steps sampled from the same height function
// as the walkable ramp. All furniture positions are in the chalet frame.
export function terraceAccess(hut, H) {
  let x = Infinity,
    z = Infinity,
    c = 1,
    s = 0,
    run = 3,
    steps
  const boxes = [],
    diners = []
  const nameboard = dressChalet(hut)
  const anchor = (h) => hut.userData.terraces?.get(h.name)
  const spot = (h) => anchor(h)?.p ?? h.p
  const local = ([X, Z]) => [c * (X - x) - s * (Z - z), s * (X - x) + c * (Z - z)]
  const ground = (u, v) => H(x + u * c + v * s, z - u * s + v * c)
  const stepHeight = (u, v) =>
    Math.max(
      ground(u, v),
      hut.position.y - clamp((v - 4) / run) * Math.max(0, hut.position.y - ground(u, 4 + run)),
    )
  function place(h, approach) {
    const deck = anchor(h)
    ;[x, z] = spot(h)
    const seed = Math.abs(Math.round(h.p[0] * 10 + h.p[1] * 7))
    hut.userData.localBuilding?.(!!deck)
    nameboard(h.name, seed, !!deck)
    const r = deck?.yaw ?? terraceAngle(h, H, approach)
    // A shop terrace faces the street below. Allow a longer stair flight
    // and retain the full height of the sheltered side under the deck.
    const street = h.front != null
    run = street ? 6.9 : 3
    c = Math.cos(r)
    s = Math.sin(r)
    let floor = H(x, z)
    for (const u of [-7, 0, 7]) for (const v of [-4, 0, 4]) floor = Math.max(floor, ground(u, v))
    if (!deck && h.name === 'Il Capret') {
      // The back wall reaches the uphill bank behind the east entrance.
      for (const u of [-6, 0, 6]) floor = Math.max(floor, ground(u, -11.75))
    }
    hut.position.set(x, floor + 0.24, z)
    hut.rotation.y = r
    diners.length = 0
    const group = [
      ['Nina', 'Paolo', 'Agathe', 'Rémi'],
      ['Chiara', 'Davide', 'Manon', 'Jules'],
      ['Clara', 'Marco', 'Ada', 'Bruno'],
      ['Elisa', 'Renzo', 'Camille', 'Hugo'],
      ['Giulia', 'Franco', 'Emma', 'Louis'],
    ][seed % 5]
    hut.userData.diners.forEach(({ root, pose }, i) => {
      root.visible = (seed + i * 3) % 7 !== 1
      if (!root.visible) return
      const { x: u, z: v } = root.position
      diners.push({
        root,
        pose,
        seated: true,
        id: i + (seed % 5),
        name: group[i],
        contact: [x + c * u + s * v, z - s * u + c * v],
      })
    })
    if (steps) {
      hut.remove(steps)
      steps.traverse((part) => part.geometry.dispose())
    }
    steps = stairFlight(hut, ground, stepHeight, run)
    if (street) {
      new Craft().box(0x736b63, 0, -4.48, 0, 13.72, 1.72, 7.72).bake(steps, stone)
    } else if (!deck) {
      const base = foundations(ground, hut.position.y)
      if (base) mesh(base, stone, steps)
    }
    boxes.length = 0
    const add = (u, v, w, d) => boxes.push([x + u * c + v * s, z - u * s + v * c, w, d, r])
    // Surveyed walls already collide. Close only the hatch and the short
    // return behind the terrace so the gate behind the building stays free.
    if (deck) add(0, -3.278, 13.84, 0.276)
    else add(0, -7.44, 12, 8.6)
    add(-2.12, -2.16, 1.8, 0.55)
    add(2.54, -2.16, 1.8, 0.55)
    for (const u of [-4, 0, 4]) add(u, 0, 2.49, 2.57)
    add(-6.68, 0, 0.19, 8)
    add(6.8, 0, 0.19, 8)
  }
  function height(X, Z) {
    if (Math.abs(X - x) > 14 || Math.abs(Z - z) > 14) return H(X, Z)
    const [u, v] = local([X, Z])
    if (Math.abs(u) > 7 || v > 4 + run || v < -4) return H(X, Z)
    return v <= 4 ? hut.position.y : stepHeight(u, v)
  }
  return { place, local, height, boxes, diners, spot }
}
