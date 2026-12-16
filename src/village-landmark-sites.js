import { baseArrival, villageSurface } from './base-ground.js'
import { bearing, distance } from './routes.js'

// Local landmark frame matches base-ground.js and terrace.js:
// +u is local +X (right when facing -Z), +v is local +Z (front along yaw).
export function localToWorld(center, yaw, u, v) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  return [center[0] + u * c + v * s, center[1] - u * s + v * c]
}

export function worldToLocal(center, yaw, p) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const dx = p[0] - center[0],
    dz = p[1] - center[1]
  return [c * dx - s * dz, s * dx + c * dz]
}

// Original artistic gathering places surveyed against the live atlas,
// baseArrival, villageSurface, lift lanes, pistes, roads, doors and trees.
// None of these are claimed to be surveyed replicas of real-world buildings.
export const VILLAGE_SITES = [
  {
    area: 0,
    areaName: 'Sestriere',
    country: 'IT',
    lang: 'it',
    style: 'sestriere',
    name: 'Piazza del Colle',
    cafe: 'Bar del Colle',
    menuLine: 'ESPRESSO · BOMBARDINO · CIOCCOLATA',
    p: [32.5, 400.0],
    w: 9.2,
    d: 5.4,
    svcFwd: 4.4,
    visitDist: 14.5,
    visitLat: 0.8,
    hasClock: true,
    signBg: '#ede2cf',
    signBorder: '#9e3c28',
    signFg: '#281d18',
    signAccent: '#9e3c28',
    menuBg: '#27201c',
    menuAccent: '#c45132',
    localBoxes: [
      [0, -0.4, 8.8, 4.4],
      [-2.8, 2.05, 2.2, 0.75],
    ],
  },
  {
    area: 1,
    areaName: 'Borgata',
    country: 'IT',
    lang: 'it',
    style: 'borgata',
    name: 'Corte della Borgata',
    cafe: 'Osteria del Forno',
    menuLine: 'VIN BRÛLÉ · FOCACCIA · POLENTA',
    p: [835.0, -918.5],
    w: 8.6,
    d: 5.4,
    svcFwd: 4.3,
    visitDist: 11.5,
    visitLat: 0.8,
    hasClock: false,
    signBg: '#34363c',
    signBorder: '#caa05a',
    signFg: '#f6ead3',
    signAccent: '#caa05a',
    menuBg: '#3a261b',
    menuAccent: '#d29d4c',
    localBoxes: [
      [-0.4, -0.35, 7.6, 4.4],
      [3.35, 1.35, 1.55, 1.55],
    ],
  },
  {
    area: 2,
    areaName: 'Pragelato',
    country: 'IT',
    lang: 'it',
    style: 'pragelato',
    name: 'Portico di Pattemouche',
    cafe: 'Baita del Fondo',
    menuLine: 'POLENTA CONCIA · TÈ CALDO · STRUDEL',
    p: [3045.5, -3129.0],
    w: 9.2,
    d: 5.6,
    svcFwd: 4.5,
    visitDist: 11.5,
    visitLat: 0.8,
    hasClock: true,
    signBg: '#244537',
    signBorder: '#e2b563',
    signFg: '#faf0d7',
    signAccent: '#b8422b',
    menuBg: '#20382e',
    menuAccent: '#dca44a',
    localBoxes: [
      [0, -0.35, 8.8, 4.6],
      [-3.5, 2.15, 1.7, 0.85],
    ],
  },
  {
    area: 3,
    areaName: 'Sauze d’Oulx',
    country: 'IT',
    lang: 'it',
    style: 'sauze',
    name: 'Belvedere Clotes',
    cafe: 'Terrazza del Sole',
    menuLine: 'APERITIVO · CAFFÈ · TAGLIERE',
    p: [-1545.0, -7349.5],
    w: 9.0,
    d: 5.2,
    svcFwd: 4.3,
    visitDist: 11.5,
    visitLat: 0.8,
    hasClock: false,
    signBg: '#8c292b',
    signBorder: '#f0c577',
    signFg: '#fff4dc',
    signAccent: '#e4a86e',
    menuBg: '#5e1f22',
    menuAccent: '#f2bf6d',
    localBoxes: [
      [0, -0.3, 8.6, 4.4],
      [3.15, 2.0, 2.1, 0.8],
    ],
  },
  {
    area: 4,
    areaName: 'Jouvenceaux',
    country: 'IT',
    lang: 'it',
    style: 'jouvenceaux',
    name: 'Antica Fontana',
    cafe: 'Ristoro della Grangia',
    menuLine: 'CIOCCOLATA · GENEPÌ · CROSTATA',
    p: [-2389.0, -7042.0],
    w: 8.8,
    d: 5.4,
    svcFwd: 4.4,
    visitDist: 10.2,
    visitLat: -6.8,
    hasClock: false,
    signBg: '#553320',
    signBorder: '#d9a75c',
    signFg: '#faeed8',
    signAccent: '#c48341',
    menuBg: '#3d2518',
    menuAccent: '#d39a52',
    localBoxes: [
      [-1.05, -0.35, 6.4, 4.4],
      [3.05, 0.45, 2.3, 2.3],
    ],
  },
  {
    area: 5,
    areaName: 'Sansicario',
    country: 'IT',
    lang: 'it',
    style: 'sansicario',
    name: 'Terrazza Sole',
    cafe: 'Chiosco Moderno',
    menuLine: 'ESPRESSO · PANINI CALDI · SPRITZ',
    p: [-4841.5, -386.5],
    w: 8.8,
    d: 5.0,
    svcFwd: 4.3,
    visitDist: 11.5,
    visitLat: 0.8,
    hasClock: true,
    signBg: '#272e37',
    signBorder: '#d95826',
    signFg: '#f7f4ec',
    signAccent: '#d95826',
    menuBg: '#222830',
    menuAccent: '#e26a34',
    localBoxes: [
      [-0.55, -0.25, 7.4, 4.2],
      [3.65, 0.65, 1.25, 1.25],
    ],
  },
  {
    area: 6,
    areaName: 'Cesana Torinese',
    country: 'IT',
    lang: 'it',
    style: 'cesana',
    name: 'Arco della Dora',
    cafe: 'Caffè del Ponte',
    menuLine: 'ESPRESSO · BRIOCHE · BICERIN',
    p: [-6546.0, 1532.5],
    w: 9.4,
    d: 4.8,
    svcFwd: 4.2,
    visitDist: 11.5,
    visitLat: 0.8,
    hasClock: true,
    signBg: '#9b3d2c',
    signBorder: '#efe1c6',
    signFg: '#fff6e4',
    signAccent: '#294a3f',
    menuBg: '#243c34',
    menuAccent: '#e5b86d',
    localBoxes: [
      [0, -0.25, 9.0, 4.1],
      [-3.4, 1.9, 1.9, 0.75],
    ],
  },
  {
    area: 7,
    areaName: 'Claviere',
    country: 'IT',
    lang: 'it',
    style: 'claviere',
    name: 'La Dogana',
    cafe: 'Bistrot del Confine',
    menuLine: 'CAFFÈ · VIN BRÛLÉ · ZUPPA ALPINA',
    p: [-10160.0, 2366.5],
    w: 8.6,
    d: 5.2,
    svcFwd: 4.3,
    visitDist: 9.2,
    visitLat: -1.8,
    hasClock: false,
    signBg: '#214738',
    signBorder: '#efe7d6',
    signFg: '#fcf6e8',
    signAccent: '#b83227',
    menuBg: '#1c372d',
    menuAccent: '#d9aa5b',
    localBoxes: [
      [-0.55, -0.3, 7.2, 4.3],
      [3.45, 1.15, 1.35, 1.35],
    ],
  },
  {
    area: 8,
    areaName: 'Montgenèvre',
    country: 'FR',
    lang: 'fr',
    style: 'montgenevre',
    name: 'Place du Col',
    cafe: 'Buvette du Col',
    menuLine: 'CAFÉ · VIN CHAUD · CRÊPES · CHOCOLAT',
    p: [-12347.0, 3305.5],
    w: 9.4,
    d: 5.2,
    svcFwd: 4.4,
    visitDist: 13.8,
    visitLat: 0.9,
    hasClock: true,
    signBg: '#1b3f66',
    signBorder: '#f4ead4',
    signFg: '#fff8ea',
    signAccent: '#b53133',
    menuBg: '#16314f',
    menuAccent: '#e8bc6b',
    localBoxes: [
      [-1.05, -0.35, 6.9, 4.3],
      [3.45, 0.55, 2.0, 2.0],
    ],
  },
]

const round1 = (v) => Math.round(v * 10) / 10

export function nearestAreaLift(atlas, area) {
  let best = atlas.lifts[0],
    bestD = Infinity
  for (const lift of atlas.lifts) {
    const d = distance(area.p, lift.p[0])
    if (d < bestD) {
      bestD = d
      best = lift
    }
  }
  return best
}

export function resolveVillagePlaces(atlas, height, snow = null, nearStep = 1.5) {
  const surface = snow ? villageSurface(height, snow, nearStep) : height
  return VILLAGE_SITES.map((site) => {
    const area = atlas.areas[site.area]
    const lift = nearestAreaLift(atlas, area)
    const arrival = baseArrival(area, lift)
    const yaw = bearing(site.p, arrival.p)
    const service = localToWorld(site.p, yaw, 0, site.svcFwd).map(round1)
    const visitP = localToWorld(site.p, yaw, site.visitLat, site.visitDist).map(round1)
    const visitYaw = bearing(visitP, site.p)
    const baseY = surface(site.p[0], site.p[1])
    let minY = baseY,
      maxY = baseY,
      maxFrontY = baseY
    for (const u of [-site.w / 2, 0, site.w / 2]) {
      for (const v of [-site.d / 2, 0, site.d / 2]) {
        const [x, z] = localToWorld(site.p, yaw, u, v)
        const y = surface(x, z)
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        if (v >= 0 && y > maxFrontY) maxFrontY = y
      }
    }
    const serviceY = surface(service[0], service[1])
    const deckY = Math.max(0.14, maxFrontY - baseY + 0.14, serviceY - baseY + 0.12)
    const plinthBottom = minY - baseY - 1.9
    const boxes = site.localBoxes.map(([u, v, w, d]) => [...localToWorld(site.p, yaw, u, v), w, d, yaw])
    const footprint = [site.p[0], site.p[1], site.w, site.d, yaw]
    return {
      ...site,
      areaName: area?.name ?? site.areaName,
      p: [...site.p],
      service,
      yaw,
      visit: { p: visitP, yaw: visitYaw },
      elevation: Math.round(height(site.p[0], site.p[1])),
      baseY,
      minY,
      maxY,
      serviceY,
      deckY,
      plinthBottom,
      boxes,
      footprint,
    }
  })
}

export function landmarkClearMask(places, pad = 2.6) {
  return (x, z) => {
    for (const place of places) {
      const dx = x - place.p[0],
        dz = z - place.p[1]
      const reach = Math.hypot(place.w, place.d) * 0.5 + pad
      if (dx * dx + dz * dz > reach * reach) continue
      const [u, v] = worldToLocal(place.p, place.yaw, [x, z])
      if (Math.abs(u) <= place.w * 0.5 + pad && Math.abs(v) <= place.d * 0.5 + pad) return true
    }
    return false
  }
}
