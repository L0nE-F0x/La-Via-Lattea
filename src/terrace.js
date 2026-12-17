import { Batch, clamp, mesh, solid } from './geometry.js'
import { bearing, wrap } from './routes.js'
import { dressChalet } from './chalet.js'
import { fallLine } from './motion.js'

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
  const local = ([X, Z]) => [c * (X - x) - s * (Z - z), s * (X - x) + c * (Z - z)]
  const ground = (u, v) => H(x + u * c + v * s, z - u * s + v * c)
  const stepHeight = (u, v) =>
    Math.max(
      ground(u, v),
      hut.position.y - clamp((v - 4) / run) * Math.max(0, hut.position.y - ground(u, 4 + run)),
    )
  function place(h, approach) {
    ;[x, z] = h.p
    const seed = Math.abs(Math.round(x * 10 + z * 7))
    nameboard(h.name, seed)
    const uphill = fallLine(H, h.p, 5).yaw + Math.PI
    // Face the nearest station when possible without burying the front
    // steps in the hillside. The ramp matches the local height per column.
    const r = h.front ?? uphill + (approach ? clamp(wrap(bearing(h.p, approach) - uphill), -0.91, 0.91) : 0)
    // A shop terrace faces the street below. Allow a longer stair flight
    // and retain the full height of the sheltered side under the deck.
    const street = h.front != null
    run = street ? 6.9 : 3
    c = Math.cos(r)
    s = Math.sin(r)
    let floor = H(x, z)
    for (const u of [-7, 0, 7]) for (const v of [-4, 0, 4]) floor = Math.max(floor, ground(u, v))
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
      steps.geometry.dispose()
    }
    // Each tread spans the full approach. Adjacent samples share the
    // same top edge so the wood follows the cross slope without gaps.
    const b = new Batch()
    if (street) b.box(0x736b63, 0, -4.48, 0, 13.72, 1.72, 7.72)
    for (let j = 0; j < Math.round(run / 0.3); j++) {
      const v = 4.15 + j * 0.3
      for (let u = -7; u < 7; u++) {
        const start = b.p.length
        b.box(j % 2 ? 0x98603c : 0x794527, u + 0.5, -1.5, v, 1, 3, 0.3)
        for (let k = start; k < b.p.length; k += 3) b.p[k + 1] += stepHeight(b.p[k], v) - hut.position.y
      }
    }
    const treads = b.geom()
    treads.computeVertexNormals()
    steps = mesh(treads, solid, hut)
    boxes.length = 0
    const add = (u, v, w, d) => boxes.push([x + u * c + v * s, z - u * s + v * c, w, d, r])
    add(0, -7.44, 12, 8.6)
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
  return { place, local, height, boxes, diners }
}
