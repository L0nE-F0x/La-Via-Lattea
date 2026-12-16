// Verified public Sestriere partner venues placed approximately on existing
// surveyed arcade shop doors in central Sestriere. No affiliation or logos.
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
    // Surveyed Sestriere quarter[4] edge 14 (northeast Via Pinerolo approach).
    wall: Object.freeze([94.26, 368.39]),
    edgeMid: Object.freeze([93.03, 367.48]),
    edgeYaw: -0.644,
    edgeLength: 6.11,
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
    // Surveyed Sestriere quarter[0] edge 0 (central promenade toward Piazza Fraiteve).
    wall: Object.freeze([7.87, 437.45]),
    edgeMid: Object.freeze([10.16, 437.32]),
    edgeYaw: -3.085,
    edgeLength: 9.14,
  }),
])

export function partnerShopByKey(partner) {
  return SESTRIERE_PARTNER_SHOPS.find((shop) => shop.partner === partner) ?? null
}

// Match an existing Sestriere arcade shop door to its partner metadata without
// altering door coordinates, clearances or the flagship doors[0] shop.
export function matchPartnerDoor(door) {
  if (!door || door.area !== 0 || door.kind !== 'shop') return null
  for (const shop of SESTRIERE_PARTNER_SHOPS) {
    if (door.name === shop.replaces || door.name === shop.name) return shop
    if (door.wall && Math.hypot(door.wall[0] - shop.wall[0], door.wall[1] - shop.wall[1]) < 0.75) return shop
  }
  return null
}

// Apply partner fields onto selected Sestriere doors in place, preserving
// door.kind = 'shop' and every surveyed position, normal and step datum.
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
