import { slideBox } from './contacts.js'
import { distance, point } from './routes.js'
import { elevations } from './quarter.js'
import { applyPartnerDoors, partnerShopByKey } from './sestriere-shops.js'
import { applyAlpineRoomDoors } from './alpine-rooms.js'

const names = {
  cafe: ['Caffè Stella', 'Caffè Bosco', 'Caffè Luna', 'Caffè Rosa', 'Caffè Alpino', 'Caffè Sole'],
  shop: ['Neve Sport', 'Sci & Tavole', 'Noleggio Sci', 'Sci Alpino', 'Tavole Sport', 'Alta Neve'],
  lodge: ['Hotel Larice', 'Hotel Aurora', 'Hotel Cervo', 'Hotel Gran Roc', 'Hotel Pino', 'Hotel Alba'],
}

// The wall collider alone cannot reject an arrival inside a neighbouring
// arcade when two complex shop outlines overlap.
export function insideQuarter([x, z], quarter) {
  return quarter.some(({ p }) => {
    let inside = false
    for (let i = 0; i < p.length; i++) {
      const [a, b] = p[i],
        [c, d] = p[(i + 1) % p.length]
      if (b > z !== d > z && x < a + ((z - b) * (c - a)) / (d - b)) inside = !inside
    }
    return inside
  })
}

// Keep the directory, walking interactions and exterior signs on the same
// surveyed wall. +Z is out of the building. The map drops you on the pavement.
export function entrances(a, lines, H, districts = []) {
  const boxes = lines.footprints.concat(lines.lanes, lines.buildings)
  const doors = []
  const clear = (p) =>
    !boxes.some(
      (b) =>
        Math.abs(p[0] - b[0]) < b[2] + b[3] + 2 &&
        Math.abs(p[1] - b[1]) < b[2] + b[3] + 2 &&
        slideBox([...p], b, 0.62),
    )
  for (const [area, base] of a.areas.entries()) {
    const counts = { shop: 0, cafe: 0, lodge: 0 }
    const hosts = []
    // The ticket booth is moved when the active village changes. Exclude
    // its entire orbit and all movable restaurant decks even if off screen.
    const eligible = ([x, z, w]) =>
      !a.areas.some((b) => distance([x, z], b.p) < w * 0.58 + 14) &&
      !a.huts.some((h) => distance([x, z], h.p) < w * 0.58 + 9)
    for (const [building, house] of lines.buildings.entries()) {
      const [x, z, w, d, yaw, f] = house
      const dist = distance(base.p, house)
      if (dist > 420 || Math.min(w, d) < 5 || !eligible(house)) continue
      const faces = []
      for (let i = 0; i < 4; i++) {
        const r = yaw + (i * Math.PI) / 2
        const width = i % 2 ? d : w,
          depth = i % 2 ? w : d
        const n = Math.max(1, Math.round(width / (f > 4 || Math.max(w, d) > 27 ? 3.34 : 3.729)))
        const mid = point([x, z], r, depth / 2)
        const wall = point(mid, r + Math.PI / 2, n % 2 ? 0 : width / n / 2)
        faces.push({ wall, yaw: r, existing: width === Math.max(w, d) })
      }
      hosts.push({ dist, faces, building })
    }
    if (area === 0)
      for (const b of a.quarter) {
        if (b.use === 'church' || (b.survey && b.use !== 'residence') || b.site) continue
        const faces = []
        for (const [x, z, w, , yaw] of elevations(b.p)) {
          if (w < 5.5) continue
          const arcade = b.use === 'shop' && Math.abs(Math.cos(yaw)) > 0.55
          const n = Math.max(1, Math.round(w / 3.8))
          const wall = arcade && !(n % 2) ? point([x, z], yaw + Math.PI / 2, w / n / 2) : [x, z]
          faces.push({ wall, yaw, arcade, existing: arcade })
        }
        hosts.push({ dist: Math.min(...faces.map((f) => distance(base.p, f.wall))), faces, use: b.use })
      }
    for (const { faces, use, building } of hosts.sort((a, b) => a.dist - b.dist)) {
      if (counts.shop + counts.cafe + counts.lodge >= 18) break
      let best
      for (const { wall, yaw, arcade, existing } of faces) {
        const p = point(wall, yaw, 1.95)
        const approach = point(wall, yaw, 4.6)
        const h = H(...wall)
        const grade = Math.abs(H(...approach) - h) / 4.6
        const score = distance(base.p, approach) + grade * 15 - (existing ? 3 : 0)
        if (grade > 0.38 || score >= (best?.score ?? Infinity)) continue
        if (
          a.towers.some(([x, z, , r]) => distance(p, [x, z]) < r + 3) ||
          a.areas.some((ar) => distance(p, ar.p) < 12) ||
          a.huts.some((ht) => distance(p, ht.p) < 16) ||
          lines.stations.some((st) => distance(p, st.entrance) < 5)
        )
          continue
        if (doors.some((d) => distance(p, d.p) < 5) || (area === 0 && insideQuarter(p, a.quarter))) continue
        if (
          !clear(p) ||
          !clear(approach) ||
          [0.8, 1.35, 2.5, 3.1, 3.75, 4.15].some((s) => !clear(point(wall, yaw, s)))
        )
          continue
        best = { wall, yaw, p, h, score, arcade }
      }
      if (!best) continue
      const kind =
        use === 'shop'
          ? 'shop'
          : use === 'hotel'
            ? 'lodge'
            : ['cafe', 'shop', 'lodge'].sort((x, y) => counts[x] - counts[y])[0]
      const i = counts[kind]++
      const name = names[kind][i % 6] + (i >= 6 ? ' ' + (Math.floor(i / 6) + 1) : '')
      doors.push({ ...best, name, kind, area, building })
    }
  }
  applyAlpineRoomDoors(applyPartnerDoors(doors))
  // Use the same street-facing arcade bays as the signs, the map and the
  // interior windows. Keep generated lodge entrances off the new shop rows.
  for (const d of doors) {
    if (d.area !== 0) continue
    const bay =
      d.service === 'market' ? { wall: [-83.36, 173.89], edgeYaw: -0.944629 } : partnerShopByKey(d.partner)
    if (!bay) continue
    const wall = [...bay.wall],
      yaw = bay.edgeYaw
    Object.assign(d, {
      wall,
      yaw,
      p: point(wall, yaw, 1.95),
      h: H(...wall),
      arcade: true,
      building: undefined,
    })
  }
  // Stable indices still resolve the original room, trip and interactions.
  // Only the approach changes when the old rectangular host is replaced.
  // Check both identities before applying a survey from another build.
  for (const district of districts) {
    for (const [index, building, host, x, z, yaw] of district.rooms ?? []) {
      const d = doors[index]
      if (!d || d.area !== district.area || d.building !== building || d.partner) continue
      const wall = [x, z]
      Object.assign(d, { host, wall, yaw, p: point(wall, yaw, 1.95), h: H(x, z) })
    }
  }
  return doors
}

export function doorAt(doors, p) {
  return doors.find(({ wall, yaw }) => {
    const x = p[0] - wall[0],
      z = p[1] - wall[1]
    return x * x + z * z < 8 && x * Math.sin(yaw) + z * Math.cos(yaw) > 0
  })
}

// Building and tree tiles stream independently. Avoid scanning every
// entrance for every tree generation candidate.
export function approachMask(doors) {
  const cells = new Set()
  const key = (x, z) => Math.floor(x / 4) + 4096 * Math.floor(z / 4)
  for (const { p } of doors)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.add(key(...p) + i + 4096 * j)
  return (x, z) => cells.has(key(x, z))
}
