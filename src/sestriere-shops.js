// Shop bays fitted to BDTRE 2026 facades. The business addresses are public,
// but individual thresholds have not been measured on site.
// Source pages checked for spelling and real details:
// - Surf Shoppe: https://surfshoppe.com/ (Via Pinerolo 14/D, 10058 Sestriere TO)
// - Preskige: https://preskige.com/contacts/ (Piazza Fraiteve 5/P, 10058 Sestriere TO; lessons meet at Cit Roc)

export const SESTRIERE_PARTNER_SHOPS = Object.freeze([
  Object.freeze({
    partner: 'surf',
    name: 'Surf Shoppe',
    replaces: 'Sci Alpino',
    address: 'Via Pinerolo 14/D, 10058 Sestriere (TO)',
    streetLabel: 'VIA PINEROLO 14/D',
    subtitle: 'SKI & SNOWBOARD RENTAL · WORKSHOP',
    counterSign: 'RENTAL · WORKSHOP',
    sourceUrl: 'https://surfshoppe.com/',
    approximate: true,
    // Kandahar frontage of the Du Col block, across from the parking aisle.
    wall: Object.freeze([163.34, 198.29]),
    edgeMid: Object.freeze([164.42, 196.7]),
    edgeYaw: 0.9743,
    edgeLength: 7.695,
  }),
  Object.freeze({
    partner: 'school',
    name: 'Preskige',
    replaces: 'Noleggio Sci',
    address: 'Piazza Fraiteve 5/P, 10058 Sestriere (TO)',
    streetLabel: 'PIAZZA FRAITEVE 5/P',
    subtitle: 'SKI & SNOWBOARD SCHOOL',
    meetingPoint: 'Cit Roc',
    meetingLabel: 'MEET AT CIT ROC',
    counterSign: 'LESSONS · MEET AT CIT ROC',
    sourceUrl: 'https://preskige.com/contacts/',
    approximate: true,
    // West-facing bays at the bend in the east side of Piazzale Fraiteve.
    wall: Object.freeze([-66.07, 207.93]),
    edgeMid: Object.freeze([-66.32, 209.84]),
    edgeYaw: -1.701771,
    edgeLength: 7.682,
  }),
])

export function partnerShopByKey(partner) {
  return SESTRIERE_PARTNER_SHOPS.find((shop) => shop.partner === partner) ?? null
}

// Preserve existing trip and directory slots across survey updates.
export function matchPartnerDoor(door) {
  if (!door || door.area !== 0 || door.kind !== 'shop') return null
  for (const shop of SESTRIERE_PARTNER_SHOPS) {
    if (door.name === shop.replaces || door.name === shop.name) return shop
    if (door.wall && Math.hypot(door.wall[0] - shop.wall[0], door.wall[1] - shop.wall[1]) < 0.75) return shop
  }
  return null
}

// The entrance builder fits the threshold after assigning its service.
export function applyPartnerDoors(doors) {
  for (const door of doors) {
    const shop = matchPartnerDoor(door)
    if (!shop) continue
    door.partner = shop.partner
    door.name = shop.name
    door.address = shop.address
    door.approximate = shop.approximate
    if (shop.meetingPoint) door.meetingPoint = shop.meetingPoint
  }
  return doors
}

// Match an arcade bay emitted by piazza.js to one of the two Sestriere partner
// shopfronts using the surveyed edge centre and outward facing angle.
export function matchShopfrontBay(x, z, angle) {
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  for (const shop of SESTRIERE_PARTNER_SHOPS) {
    const dot = Math.cos(shop.edgeYaw) * cos + Math.sin(shop.edgeYaw) * sin
    if (dot < 0.98) continue
    const dx = x - shop.edgeMid[0],
      dz = z - shop.edgeMid[1]
    const perp = Math.abs(dx * sin + dz * cos)
    const along = Math.abs(dx * cos - dz * sin)
    if (perp < 0.6 && along <= shop.edgeLength * 0.5 + 0.6) return shop
  }
  return null
}

// Upper floors belong to the hotel. The shops are at street level.
// Along Via Louset and the square, retail fronts also face west.
export function arcadeEdge(b, yaw) {
  if (b.site === 'du-col') return Math.sin(yaw) > 0.65 && Math.cos(yaw) > 0
  if (b.site === 'fraiteve' || b.site === 'louset') return Math.sin(yaw) < -0.55
  return b.use === 'shop' && Math.abs(Math.cos(yaw)) > 0.55
}
