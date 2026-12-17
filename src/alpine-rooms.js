// Walk-in alpine neighbourhood grocer, family homes and holiday rental
// apartments in Sestriere and Pragelato. Pure door metadata has zero DOM
// dependencies so pure-Node entrance and terrain tests stay fast and isolated.

const WALNUT = 0x653922,
  OAK = 0xbc8150,
  PALE_OAK = 0xcf9b6c,
  SPRUCE = 0x93552c,
  BRASS = 0xe0ac58,
  COPPER = 0xc87042,
  IRON = 0x27272b,
  SLATE = 0x2a4e6c,
  STEEL = 0xa8b4be
const CREAM = 0xfff1da,
  LINEN = 0xf5ead4,
  WINE = 0x9d2428,
  TOMATO = 0xc83a2c,
  SAGE = 0x225c40,
  PINE = 0x1b4b38,
  TERRACOTTA = 0xa84630,
  OCHRE = 0xe4a440,
  BUTTER = 0xf4d26b,
  CRUST = 0xc87e34,
  SALAMI = 0x6f2320,
  INK = 0x14354e
const HALF_PI = Math.PI / 2

// Reuses existing non-partner entrances in Sestriere (area 0) and Pragelato
// (area 2) while leaving doors[0] (Neve Sport), partner shops and the first
// original lodge (Hotel Larice) in each town untouched. Private residences
// carry no real street address.
export const ALPINE_ROOM_DOORS = Object.freeze([
  Object.freeze({
    area: 0,
    kind: 'shop',
    service: 'market',
    name: 'Mercato Alpino',
    replaces: 'Tavole Sport',
    wall: Object.freeze([-83.36, 173.89]),
  }),
  Object.freeze({
    area: 0,
    kind: 'lodge',
    service: 'apartment',
    name: 'Appartamenti Colle',
    replaces: 'Hotel Aurora',
    wall: Object.freeze([23.91, 325.44]),
  }),
  Object.freeze({
    area: 0,
    kind: 'lodge',
    service: 'home',
    name: 'Casa del Colle',
    replaces: 'Hotel Pino',
    wall: Object.freeze([36.08, 259.23]),
  }),
  Object.freeze({
    area: 2,
    kind: 'lodge',
    service: 'home',
    name: 'Casa Pragelato',
    replaces: 'Hotel Aurora',
    wall: Object.freeze([3019.65, -3188.0]),
  }),
  Object.freeze({
    area: 2,
    kind: 'lodge',
    service: 'apartment',
    name: 'Appartamenti Pineta',
    replaces: 'Hotel Cervo',
    wall: Object.freeze([3000.85, -3194.04]),
  }),
])

export const ALPINE_ROOM_SERVICES = Object.freeze({
  market: Object.freeze({
    service: 'market',
    bg: '#1d4f38',
    accent: SAGE,
    subtitle: 'FRESH BREAD · CHEESE · SALAMI · GROCERIES',
    counterSign: 'ALIMENTARI · DELI & CHECKOUT',
    hasClerk: true,
    hasHearth: false,
  }),
  home: Object.freeze({
    service: 'home',
    bg: '#7b3526',
    accent: TERRACOTTA,
    subtitle: 'ALPINE FAMILY HOME · KITCHEN & HEARTH',
    counterSign: 'CUCINA · FAMILY KITCHEN',
    hasClerk: false,
    hasHearth: true,
  }),
  apartment: Object.freeze({
    service: 'apartment',
    bg: '#24425c',
    accent: SLATE,
    subtitle: 'HOLIDAY APARTMENT · SELF-CATERING STAY',
    counterSign: 'APPARTAMENTO · KITCHENETTE',
    hasClerk: false,
    hasHearth: false,
  }),
})

export function alpineRoomByService(service) {
  return (service && ALPINE_ROOM_SERVICES[service]) || null
}

// Attach d.service and legible exterior d.name onto selected non-partner doors
// in place, preserving d.kind, coordinates, normals, steps and every hotel's
// first original lodge per town.
export function applyAlpineRoomDoors(doors) {
  const firstLodgeByArea = new Map()
  for (let i = 0; i < doors.length; i++) {
    const d = doors[i]
    if (d.kind === 'lodge' && !firstLodgeByArea.has(d.area)) firstLodgeByArea.set(d.area, i)
  }
  const claimed = new Set()
  for (const spec of ALPINE_ROOM_DOORS) {
    for (let i = 0; i < doors.length; i++) {
      if (i === 0 || claimed.has(i)) continue
      const d = doors[i]
      if (!d || d.partner || d.area !== spec.area || d.kind !== spec.kind) continue
      if (d.kind === 'lodge' && firstLodgeByArea.get(d.area) === i) continue
      const byName = d.name === spec.replaces || d.name === spec.name
      const byWall = d.wall && Math.hypot(d.wall[0] - spec.wall[0], d.wall[1] - spec.wall[1]) < 0.75
      if (!byName && !byWall) continue
      d.service = spec.service
      d.name = spec.name
      claimed.add(i)
      break
    }
  }
  return doors
}

// Cached unit geometries reused across all alpine room props.
const geoPool = new WeakMap()
function sharedGeos(T, RoundedBoxGeometry) {
  if (!geoPool.has(T)) {
    const wedge = new T.BufferGeometry()
    const r = 1,
      h = 0.5,
      a = 0.58
    const ax = Math.cos(a) * r,
      az = Math.sin(a) * r
    // Triangular cheese wedge prism: origin (0,z=0), (r,0), (ax,az) from y=-h to +h.
    const pos = [
      // Top (+y)
      0,
      h,
      0,
      r,
      h,
      0,
      ax,
      h,
      az,
      // Bottom (-y)
      0,
      -h,
      0,
      ax,
      -h,
      az,
      r,
      -h,
      0,
      // Side 1 (along +x)
      0,
      -h,
      0,
      r,
      -h,
      0,
      r,
      h,
      0,
      0,
      -h,
      0,
      r,
      h,
      0,
      0,
      h,
      0,
      // Side 2 (along angle a)
      0,
      -h,
      0,
      0,
      h,
      0,
      ax,
      h,
      az,
      0,
      -h,
      0,
      ax,
      h,
      az,
      ax,
      -h,
      az,
      // Rind back face
      r,
      -h,
      0,
      ax,
      -h,
      az,
      ax,
      h,
      az,
      r,
      -h,
      0,
      ax,
      h,
      az,
      r,
      h,
      0,
    ]
    wedge.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    wedge.computeVertexNormals()
    geoPool.set(T, {
      dome: new T.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, HALF_PI),
      cushion: new RoundedBoxGeometry(1, 1, 1, 2, 0.16),
      pillow: new RoundedBoxGeometry(1, 1, 1, 2, 0.24),
      fruit: new T.IcosahedronGeometry(1, 1),
      poleRing: new T.TorusGeometry(0.145, 0.015, 6, 18).rotateX(HALF_PI),
      mugHandle: new T.TorusGeometry(0.032, 0.007, 6, 12),
      cutWheel: new T.CylinderGeometry(1, 1, 1, 22, 1, false, 0.62, Math.PI * 2 - 0.62),
      wedge,
    })
  }
  return geoPool.get(T)
}

export function alpineRoomRug(service, painted, random) {
  const meta = alpineRoomByService(service)
  const bg = meta.bg
  return painted(768, 512, (g) => {
    if (service === 'market') {
      // Woven natural jute runner mat with alpine-green grocer border stripes.
      g.fillStyle = '#c8a878'
      g.fillRect(0, 0, 768, 512)
      g.fillStyle = '#1d4f38'
      g.fillRect(22, 22, 724, 24)
      g.fillRect(22, 466, 724, 24)
      g.fillRect(22, 22, 24, 468)
      g.fillRect(722, 22, 24, 468)
      g.strokeStyle = '#9c2d26'
      g.lineWidth = 6
      g.strokeRect(58, 58, 652, 396)
      g.strokeStyle = '#6f5132'
      g.lineWidth = 3
      for (let x = 84; x < 684; x += 28) {
        g.beginPath()
        g.moveTo(x, 76)
        g.lineTo(x, 436)
        g.stroke()
      }
      g.strokeStyle = '#eedbbd'
      g.lineWidth = 4
      for (let y = 96; y < 420; y += 36) {
        g.beginPath()
        g.moveTo(76, y)
        g.lineTo(692, y)
        g.stroke()
      }
    } else if (service === 'home') {
      // Warm terracotta, oatmeal & pine woven family chalet hearth rug.
      g.fillStyle = '#7c3424'
      g.fillRect(0, 0, 768, 512)
      g.strokeStyle = '#f2dfc0'
      g.lineWidth = 10
      g.strokeRect(20, 20, 728, 472)
      g.fillStyle = '#1f533e'
      g.fillRect(42, 42, 684, 428)
      g.fillStyle = '#8b3a28'
      g.fillRect(74, 74, 620, 364)
      g.strokeStyle = '#e5b869'
      g.lineWidth = 5
      g.strokeRect(86, 86, 596, 340)
      const star = (cx, cy, r) => {
        g.beginPath()
        g.moveTo(cx, cy - r)
        g.lineTo(cx + r * 0.65, cy)
        g.lineTo(cx, cy + r)
        g.lineTo(cx - r * 0.65, cy)
        g.closePath()
        g.stroke()
      }
      g.strokeStyle = '#f6e7cb'
      g.lineWidth = 4
      for (const cx of [192, 384, 576]) {
        star(cx, 256, 84)
        star(cx, 256, 44)
      }
      for (let i = 0; i < 12; i++) {
        g.fillStyle = i % 2 ? '#e5b869' : '#f6e7cb'
        g.fillRect(102 + i * 48, 102, 26, 12)
        g.fillRect(102 + i * 48, 398, 26, 12)
      }
    } else {
      // Sunlit Nordic-alpine oatmeal wool rug with slate-blue & ochre bands.
      g.fillStyle = '#e5d8c1'
      g.fillRect(0, 0, 768, 512)
      g.strokeStyle = '#24425c'
      g.lineWidth = 12
      g.strokeRect(24, 24, 720, 464)
      g.fillStyle = '#2a4e6c'
      g.fillRect(54, 72, 660, 26)
      g.fillRect(54, 414, 660, 26)
      g.fillStyle = '#d9993c'
      g.fillRect(54, 114, 660, 12)
      g.fillRect(54, 386, 660, 12)
      g.strokeStyle = '#24425c'
      g.lineWidth = 4
      for (let j = 0; j < 3; j++) {
        const y = 178 + j * 78
        g.beginPath()
        for (let i = 0; i <= 10; i++) {
          const x = 84 + i * 60
          const dy = i % 2 ? -18 : 18
          if (i === 0) g.moveTo(x, y + dy)
          else g.lineTo(x, y + dy)
        }
        g.stroke()
      }
    }
    const yarn = random(service === 'market' ? 41 : service === 'home' ? 53 : 67)
    for (let i = 0; i < 512; i++) {
      g.fillStyle = i % 2 ? '#23141022' : '#fff6e018'
      g.fillRect(0, i, 768, yarn())
    }
    void bg
  })
}

export function alpineRoomBackdrop(service, painted) {
  if (service === 'market') {
    // Chalkboard grocer specials & Piedmontese produce header behind counter.
    return painted(1024, 224, (g) => {
      g.fillStyle = '#18362a'
      g.fillRect(0, 0, 1024, 224)
      g.strokeStyle = '#e0ac58'
      g.lineWidth = 7
      g.strokeRect(10, 10, 1004, 204)
      g.fillStyle = '#234c3a'
      g.fillRect(24, 22, 976, 48)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillStyle = '#fff2d0'
      g.font = '700 34px "Barlow Condensed", sans-serif'
      g.fillText('MERCATO ALPINO · ALIMENTARI & SALUMERIA', 512, 46, 940)
      const cols = [
        ['PANETTERIA', 'SOURDOUGH · BAGUETTE', '#e6a844'],
        ['FORMAGGI', 'TOMA · FONTINA · BURRO', '#f4d26b'],
        ['SALUMI', 'SALAME · SPECK · PROSCIUTTO', '#d95340'],
        ['DISPENSA', 'PASTA · OLIO · FRUTTA', '#68b878'],
      ]
      cols.forEach(([head, sub, pill], i) => {
        const cx = 136 + i * 250
        g.fillStyle = '#122920'
        g.fillRect(cx - 110, 84, 220, 114)
        g.fillStyle = pill
        g.fillRect(cx - 110, 84, 220, 10)
        g.fillStyle = '#ffefc4'
        g.font = '700 30px "Barlow Condensed", sans-serif'
        g.fillText(head, cx, 124, 200)
        g.fillStyle = '#d9e8dc'
        g.font = '700 20px "Barlow Condensed", sans-serif'
        g.fillText(sub, cx, 168, 204)
      })
    })
  }
  if (service === 'home') {
    // Hand-glazed alpine ceramic kitchen tile backsplash with alpine peaks & herbs.
    return painted(1024, 224, (g) => {
      g.fillStyle = '#f2e4ca'
      g.fillRect(0, 0, 1024, 224)
      const tile = 48
      for (let r = 0; r < 5; r++) {
        for (let c = 0; c < 22; c++) {
          const x = c * tile,
            y = r * tile
          g.fillStyle = (r + c) % 2 === 0 ? '#f6ebda' : '#ead9be'
          g.fillRect(x + 2, y + 2, tile - 4, tile - 4)
          if ((r + c) % 4 === 1) {
            g.fillStyle = r % 2 === 0 ? '#a84630' : '#235a43'
            g.beginPath()
            g.arc(x + tile / 2, y + tile / 2, 7, 0, Math.PI * 2)
            g.fill()
          }
        }
      }
      // Framed sunlit valley landscape window motif centred over the prep area.
      g.fillStyle = '#653922'
      g.fillRect(284, 18, 456, 188)
      const sky = g.createLinearGradient(0, 26, 0, 160)
      sky.addColorStop(0, '#4f86ab')
      sky.addColorStop(1, '#f7dfb8')
      g.fillStyle = sky
      g.fillRect(294, 28, 436, 168)
      g.fillStyle = '#536f85'
      g.beginPath()
      g.moveTo(294, 196)
      g.lineTo(392, 82)
      g.lineTo(486, 134)
      g.lineTo(596, 62)
      g.lineTo(730, 146)
      g.lineTo(730, 196)
      g.closePath()
      g.fill()
      g.fillStyle = '#f8f2e6'
      g.beginPath()
      g.moveTo(392, 82)
      g.lineTo(432, 118)
      g.lineTo(372, 126)
      g.closePath()
      g.fill()
      g.beginPath()
      g.moveTo(596, 62)
      g.lineTo(646, 112)
      g.lineTo(568, 116)
      g.closePath()
      g.fill()
      g.fillStyle = '#1f4d3b'
      for (let i = 0; i < 16; i++) {
        const px = 304 + i * 28
        g.beginPath()
        g.moveTo(px - 14, 196)
        g.lineTo(px, 148 + (i % 3) * 8)
        g.lineTo(px + 14, 196)
        g.closePath()
        g.fill()
      }
    })
  }
  // Holiday apartment: crisp herringbone ceramic backsplash with alpine art print.
  return painted(1024, 224, (g) => {
    g.fillStyle = '#e6dfd1'
    g.fillRect(0, 0, 1024, 224)
    g.strokeStyle = '#c8beae'
    g.lineWidth = 2
    for (let y = 0; y < 224; y += 28) {
      for (let x = 0; x < 1024; x += 64) {
        const off = (Math.floor(y / 28) % 2) * 32
        g.fillStyle = (Math.floor((x + off) / 64) + Math.floor(y / 28)) % 3 === 0 ? '#eef2f5' : '#f7f3ea'
        g.fillRect(x + off - 32, y + 1, 62, 26)
        g.strokeRect(x + off - 32, y + 1, 62, 26)
      }
    }
    // Modern minimalist alpine mountain print in oak frame.
    g.fillStyle = '#c49060'
    g.fillRect(306, 18, 412, 188)
    g.fillStyle = '#faf6ee'
    g.fillRect(318, 30, 388, 164)
    const sky = g.createLinearGradient(0, 36, 0, 148)
    sky.addColorStop(0, '#24425c')
    sky.addColorStop(0.65, '#6a97b8')
    sky.addColorStop(1, '#f4dec0')
    g.fillStyle = sky
    g.fillRect(334, 42, 356, 120)
    g.fillStyle = '#f2b857'
    g.beginPath()
    g.arc(624, 76, 20, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = '#2a4e6c'
    g.beginPath()
    g.moveTo(334, 162)
    g.lineTo(426, 76)
    g.lineTo(504, 126)
    g.lineTo(582, 68)
    g.lineTo(690, 146)
    g.lineTo(690, 162)
    g.closePath()
    g.fill()
    g.fillStyle = '#ffffff'
    g.beginPath()
    g.moveTo(426, 76)
    g.lineTo(458, 108)
    g.lineTo(404, 114)
    g.closePath()
    g.fill()
    g.beginPath()
    g.moveTo(582, 68)
    g.lineTo(618, 106)
    g.lineTo(558, 108)
    g.closePath()
    g.fill()
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#24425c'
    g.font = '700 20px "Barlow Condensed", sans-serif'
    g.fillText('VIA LATTEA · ALPINE STAY · 2035 M', 512, 178, 340)
  })
}

function smallSign(painted, bg, fg, accent, title, sub) {
  return painted(512, 160, (g) => {
    g.fillStyle = bg
    g.fillRect(0, 0, 512, 160)
    g.strokeStyle = accent
    g.lineWidth = 8
    g.strokeRect(10, 10, 492, 140)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = fg
    g.font = '700 46px "Barlow Condensed", sans-serif'
    g.fillText(title, 256, 58, 456)
    g.fillStyle = accent
    g.font = '700 26px "Barlow Condensed", sans-serif'
    g.fillText(sub, 256, 114, 460)
  })
}

// Furnish one of the three new alpine rooms inside the shared room shell.
// Returns { fire, hearth } if the room includes an animated hearth fireplace.
export function furnishAlpineRoom(service, ctx) {
  const {
    T,
    RoundedBoxGeometry,
    Batch,
    mesh,
    label,
    glow,
    loft,
    attachEquipment,
    kitPrint,
    scene,
    wood,
    rock,
    b,
    lamps,
    prop,
    patch,
    obstacle,
    plane,
    lamp,
    painted,
    rng,
  } = ctx
  const geos = sharedGeos(T, RoundedBoxGeometry)
  const meta = alpineRoomByService(service)
  const { bg, accent } = meta

  // Shared props helpers using cached geometries.
  const cushion = (col, x, y, z, w, h, d, ry = 0, rz = 0) => {
    const q = new T.Quaternion().setFromEuler(new T.Euler(0, ry, rz, 'YXZ'))
    b.add(geos.cushion, col, x, y, z, w, h, d, q)
  }
  const pillow = (col, x, y, z, w, h, d, ry = 0, rz = 0) => {
    const q = new T.Quaternion().setFromEuler(new T.Euler(0, ry, rz, 'YXZ'))
    b.add(geos.pillow, col, x, y, z, w, h, d, q)
  }
  const mug = (x, y, z, col = CREAM, coffee = 0x5c2b18) => {
    patch(x, y + 0.002, z, 0.14, 0.14, 0.04, 0.5, 'round')
    b.line(col, x, y, z, x, y + 0.105, z, 0.042, 0.048, 14)
    b.line(coffee, x, y + 0.102, z, x, y + 0.106, z, 0.039, 0.039, 14)
    b.add(geos.mugHandle, col, x + 0.048, y + 0.056, z)
  }
  const loaf = (x, y, z, w = 0.24, h = 0.12, d = 0.15, ry = 0) => {
    const q = new T.Quaternion().setFromEuler(new T.Euler(0, ry, 0, 'YXZ'))
    b.add(geos.dome, CRUST, x, y, z, w * 0.5, h, d * 0.5, q)
    b.box(0xefd9b2, x, y + h * 0.72, z, w * 0.52, 0.014, 0.018, 0, ry + 0.28, 0)
    b.box(0xefd9b2, x, y + h * 0.72, z, w * 0.52, 0.014, 0.018, 0, ry - 0.28, 0)
  }
  const baguette = (x, y, z, len = 0.52, lean = 0.12, dir = 1) => {
    b.line(0xd48d3b, x, y, z, x + dir * lean, y + len, z, 0.038, 0.034, 10)
    b.ball(0xc97e2f, x + dir * lean, y + len, z, 0.034, 0.042, 0.034)
    for (let k = 1; k <= 3; k++) {
      const t = k * 0.22
      b.box(0xf4deb6, x + dir * lean * t, y + len * t, z + 0.032, 0.042, 0.012, 0.012, 0, 0, 0.45)
    }
  }
  const salamiLink = (x, y, z, len = 0.34, r = 0.038, vertical = false) => {
    if (vertical) {
      b.line(LINEN, x, y + len * 0.5, z, x, y + len * 0.5 + 0.14, z, 0.005)
      b.line(SALAMI, x, y - len * 0.5, z, x, y + len * 0.5, z, r, r * 0.92, 12)
      b.ball(SALAMI, x, y - len * 0.5, z, r, r * 0.85, r)
      b.ball(SALAMI, x, y + len * 0.5, z, r * 0.9, r * 0.8, r * 0.9)
      for (let k = -1; k <= 1; k++)
        b.line(LINEN, x, y + k * len * 0.26, z, x, y + k * len * 0.26 + 0.012, z, r * 1.04, r * 1.04, 12)
    } else {
      b.line(SALAMI, x - len * 0.5, y + r, z, x + len * 0.5, y + r, z, r, r * 0.96, 12)
      b.ball(SALAMI, x - len * 0.5, y + r, z, r * 0.85, r, r)
      b.ball(0xe8c7b8, x + len * 0.5, y + r, z, 0.012, r * 0.92, r * 0.92)
      b.ball(0x8e2c26, x + len * 0.5 + 0.008, y + r, z, 0.006, r * 0.82, r * 0.82)
      for (let k = -1; k <= 1; k++)
        b.line(
          LINEN,
          x + k * len * 0.25,
          y + r,
          z,
          x + k * len * 0.25 + 0.012,
          y + r,
          z,
          r * 1.04,
          r * 1.04,
          12,
        )
    }
  }
  const fruitCrate = (x, y, z, w, d, fruitCol, dirX = 1) => {
    patch(x, y + 0.003, z, w, d, 0.04, 0.45)
    wood.box(SPRUCE, x, y + 0.09, z, w, 0.18, d)
    b.box(0x4c2d18, x, y + 0.165, z, w - 0.05, 0.03, d - 0.05)
    const cols = Math.max(2, Math.floor((d - 0.08) / 0.12))
    const rows = Math.max(2, Math.floor((w - 0.08) / 0.12))
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const fx = x + (r - (rows - 1) / 2) * 0.11 + dirX * 0.008
        const fz = z + (c - (cols - 1) / 2) * 0.11
        const fy = y + 0.205 + ((r + c) % 2) * 0.024
        b.add(geos.fruit, fruitCol, fx, fy, fz, 0.046, 0.044, 0.046)
        if ((r + c) % 2 === 0) b.box(PINE, fx, fy + 0.044, fz, 0.012, 0.02, 0.022)
      }
    }
  }
  const skiBoot = (x, y, z, dirZ, col) => {
    b.box(IRON, x, y + 0.024, z + dirZ * 0.03, 0.108, 0.048, 0.28)
    b.box(col, x, y + 0.086, z + dirZ * 0.025, 0.102, 0.084, 0.265)
    b.box(col, x, y + 0.206, z - dirZ * 0.045, 0.104, 0.175, 0.122, dirZ * 0.11, 0, 0)
    b.box(CREAM, x, y + 0.298, z - dirZ * 0.052, 0.096, 0.04, 0.114)
    for (const by of [0.135, 0.22]) b.box(BRASS, x, y + by, z + dirZ * 0.02, 0.112, 0.022, 0.024)
  }
  const helmetProp = (x, y, z, col, lens) => {
    patch(x, y + 0.003, z, 0.25, 0.25, 0.07, 0.5, 'round')
    b.line(IRON, x, y, z, x, y + 0.085, z, 0.11, 0.102, 14)
    b.ball(col, x, y + 0.14, z, 0.152, 0.136, 0.162)
    b.ball(IRON, x, y + 0.126, z - 0.126, 0.132, 0.064, 0.066)
    b.ball(lens, x, y + 0.128, z - 0.144, 0.118, 0.05, 0.056)
  }
  const curtains = (drapeCol, rodCol, trimCol) => {
    // Draped fabric panels neatly gathered beside the 4 side windows without
    // obstructing mountain views or infringing on the walkable bounds.
    for (const s of [-1, 1]) {
      for (const z of [-1.94, 1.94]) {
        b.line(rodCol, s * 5.26, 3.16, z - 1.72, s * 5.26, 3.16, z + 1.72, 0.022)
        for (const t of [-1, 1]) {
          b.ball(BRASS, s * 5.26, 3.16, z + t * 1.74, 0.036, 0.036, 0.036)
          const pz = z + t * 1.5
          for (let fold = -1; fold <= 1; fold++) {
            b.box(
              fold === 0 ? trimCol : drapeCol,
              s * 5.27 + (fold === 0 ? -s * 0.015 : 0),
              2.12,
              pz + fold * 0.078,
              0.052,
              2.06,
              0.076,
            )
          }
          b.box(BRASS, s * 5.24, 1.72, pz, 0.024, 0.044, 0.24)
        }
      }
    }
  }

  // Shared counter & focal-wall framework (matching existing counter clearance z > 0, |x| < 2.7).
  wood.box(WALNUT, 0, 1.716, 3.93, 4.68, 1.043, 0.152)
  plane(
    new T.MeshLambertMaterial({ map: alpineRoomBackdrop(service, painted) }),
    0,
    1.716,
    3.847,
    4.55,
    0.929,
    Math.PI,
  )
  patch(0, 1.675, 3.984, 4.69, 1.054, 0.134, 0.64, 'wall')
  obstacle(0, 2.51, 4.683, 1.039)
  ctx.boxes.push([0, 3.477, 4.55, 0.998, 0])

  const counterWood = service === 'apartment' ? PALE_OAK : WALNUT
  const slatA = service === 'apartment' ? PALE_OAK : OAK
  const slatB = service === 'apartment' ? OAK : SPRUCE
  const topCol = service === 'apartment' ? 0x3b434d : service === 'market' ? 0xede2ce : OAK
  wood.box(counterWood, 0, 0.546, 2.51, 4.546, 1.091, 0.848)
  for (let i = -13; i <= 13; i++)
    wood.box(i % 2 ? slatA : slatB, i * 0.167, 0.531, 2.065, 0.159, 0.896, 0.075)
  if (service === 'home') wood.box(OAK, 0, 1.104, 2.51, 4.683, 0.136, 1.039)
  else rock.box(topCol, 0, 1.104, 2.51, 4.683, 0.136, 1.039)
  wood.box(WALNUT, 0, 0.12, 2.5, 4.58, 0.153, 0.988)
  for (const s of [-1, 1]) {
    wood.box(WALNUT, 2.203 * s, 0.546, 2.04, 0.143, 0.978, 0.155)
    for (const x of [1.48, 1.95]) wood.box(WALNUT, x * s, 0.567, 2.02, 0.047, 0.86, 0.055)
  }
  b.box(BRASS, 0, 0.195, 2.002, 4.53, 0.022, 0.038)
  b.box(BRASS, 0, 1.023, 2.02, 4.621, 0.045, 0.064)
  wood.box(WALNUT, 0, 0.601, 2.013, 2.47, 0.584, 0.099)
  b.box(BRASS, 0, 0.601, 1.96, 2.316, 0.468, 0.029)
  plane(label(meta.counterSign, bg, '#fff2d0'), 0, 0.601, 1.938, 2.245, 0.414, Math.PI)

  let fire, hearth

  if (service === 'market') {
    // === MERCATO ALPINO: SESTRIERE ALPINE SUPERMARKET & SALUMERIA ===
    // 1. Deli & Checkout Countertop (cheese wheels, cut wedge, salamis, bread, scale, POS).
    // Brass sneeze-guard frame rails over left deli bay (zero extra transparent meshes).
    for (const px of [-2.12, -1.14, -0.18]) {
      b.line(BRASS, px, 1.172, 2.1, px, 1.56, 2.16, 0.016)
      b.line(BRASS, px, 1.172, 2.74, px, 1.62, 2.74, 0.018)
      b.line(BRASS, px, 1.56, 2.16, px, 1.62, 2.74, 0.014)
    }
    b.line(BRASS, -2.14, 1.56, 2.16, -0.16, 1.56, 2.16, 0.015)
    b.line(BRASS, -2.14, 1.62, 2.74, -0.16, 1.62, 2.74, 0.016)
    lamps.box(0xfff0c8, -1.15, 1.585, 2.46, 1.88, 0.022, 0.055)
    // Large alpine Toma/Fontina cheese wheel with cut wedge pulled forward.
    patch(-1.66, 1.176, 2.44, 0.46, 0.46, 0.06, 0.5, 'round')
    wood.line(OAK, -1.66, 1.172, 2.44, -1.66, 1.2, 2.44, 0.25, 0.25, 18)
    b.add(geos.cutWheel, 0xdca038, -1.66, 1.26, 2.44, 0.21, 0.12, 0.21)
    b.box(BUTTER, -1.56, 1.26, 2.44, 0.19, 0.114, 0.016)
    b.box(BUTTER, -1.58, 1.26, 2.51, 0.19, 0.114, 0.016, 0, -0.62, 0)
    // Pulled-out triangular cheese wedge showing pale buttery face.
    patch(-1.26, 1.176, 2.28, 0.24, 0.22, 0.05, 0.45)
    b.add(geos.wedge, BUTTER, -1.34, 1.235, 2.26, 0.2, 0.115, 0.2)
    // Smaller aged Tomino cheese stack + knife.
    b.line(0xc98134, -1.04, 1.174, 2.52, -1.04, 1.26, 2.52, 0.13, 0.13, 16)
    b.line(CREAM, -1.04, 1.262, 2.52, -1.04, 1.32, 2.52, 0.092, 0.092, 16)
    b.line(CREAM, -1.04, 1.322, 2.52, -1.04, 1.375, 2.52, 0.088, 0.088, 16)
    // Cured Salame Piemontese & speck carving board on right deli half.
    patch(-0.56, 1.176, 2.38, 0.54, 0.38, 0.06, 0.5)
    prop('fonduta', -0.56, 1.174, 2.38, Math.PI, 1.1, () => {
      wood.box(OAK, -0.56, 1.19, 2.38, 0.52, 0.032, 0.36)
      salamiLink(-0.62, 1.206, 2.44, 0.32, 0.038, false)
      salamiLink(-0.58, 1.206, 2.33, 0.28, 0.034, false)
      for (let sl = 0; sl < 5; sl++)
        b.line(0x9b312a, -0.44 + sl * 0.028, 1.206, 2.25, -0.44 + sl * 0.028, 1.216, 2.25, 0.032, 0.032, 10)
      b.box(STEEL, -0.74, 1.215, 2.24, 0.14, 0.008, 0.032, 0, 0.2, 0)
      b.box(WALNUT, -0.64, 1.22, 2.22, 0.09, 0.022, 0.024, 0, 0.2, 0)
    })
    // Overhead brass salumi rail (z = 2.74, clear behind counter front) with 5 hanging salamis.
    for (const px of [-2.12, -0.18]) b.line(BRASS, px, 1.62, 2.74, px, 2.16, 2.74, 0.018)
    b.line(BRASS, -2.14, 2.15, 2.74, -0.16, 2.15, 2.74, 0.018)
    for (let k = 0; k < 5; k++) {
      const sx = -1.88 + k * 0.36
      salamiLink(sx, 1.84 + (k % 2) * 0.04, 2.74, 0.3 + (k % 2) * 0.06, 0.038 + (k % 2) * 0.006, true)
    }
    // Countertop fresh rustic bread basket & vintage grocer scale.
    patch(0.24, 1.176, 2.32, 0.56, 0.36, 0.06, 0.52)
    prop('forno', 0.24, 1.174, 2.32, Math.PI, 1.08, () => {
      wood.box(SPRUCE, 0.24, 1.23, 2.32, 0.54, 0.11, 0.34)
      loaf(0.12, 1.26, 2.32, 0.24, 0.11, 0.16, 0.18)
      loaf(0.36, 1.26, 2.32, 0.22, 0.105, 0.15, -0.22)
    })
    patch(0.84, 1.176, 2.34, 0.28, 0.28, 0.05, 0.5, 'round')
    b.box(SAGE, 0.84, 1.23, 2.34, 0.24, 0.11, 0.24)
    b.line(SAGE, 0.84, 1.28, 2.34, 0.84, 1.46, 2.34, 0.095, 0.095, 16)
    b.line(CREAM, 0.84, 1.38, 2.25, 0.84, 1.38, 2.238, 0.075, 0.075, 16)
    b.line(BRASS, 0.84, 1.46, 2.34, 0.84, 1.5, 2.34, 0.145, 0.11, 16)
    for (let f = -1; f <= 1; f++) b.add(geos.fruit, TOMATO, 0.84 + f * 0.055, 1.525, 2.34, 0.042, 0.04, 0.042)
    // Checkout register & kraft paper grocery bags.
    patch(1.56, 1.176, 2.36, 0.38, 0.29, 0.1, 0.6)
    b.box(IRON, 1.56, 1.193, 2.36, 0.362, 0.042, 0.286)
    b.box(IRON, 1.56, 1.237, 2.36, 0.113, 0.11, 0.12)
    b.box(IRON, 1.56, 1.395, 2.36, 0.512, 0.297, 0.098, 0.16)
    b.box(0x2a5459, 1.56, 1.397, 2.308, 0.462, 0.212, 0.021, 0.16)
    for (let j = 0; j < 3; j++)
      lamps.box(
        j === 2 ? 0x8bdbc2 : 0xf9d291,
        1.595 - j * 0.034,
        1.451 - j * 0.048,
        2.298 - j * 0.008,
        0.288 - j * 0.068,
        0.015,
        0.01,
        0.16,
      )
    for (const [bx, bz] of [
      [1.98, 2.34],
      [1.18, 2.44],
    ]) {
      patch(bx, 1.176, bz, 0.24, 0.18, 0.04, 0.45)
      b.box(0xc99c68, bx, 1.31, bz, 0.22, 0.27, 0.15)
      baguette(bx - 0.03, 1.32, bz, 0.34, 0.05, 1)
      b.line(0x4f9952, bx + 0.04, 1.36, bz, bx + 0.06, 1.56, bz, 0.022, 0.015, 8)
    }

    // 2. Left Aisle Wall (-3.96, -0.537): 4-Tier Timber Grocery & Bakery Gondola.
    obstacle(-3.96, -0.537, 1.04, 3.36)
    wood.box(WALNUT, -3.96, 0.11, -0.537, 1.0, 0.22, 3.36)
    wood.box(WALNUT, -4.4, 1.24, -0.537, 0.1, 2.28, 3.32)
    for (const uz of [-2.16, 1.09]) wood.box(WALNUT, -3.96, 1.24, uz, 0.96, 2.28, 0.09)
    wood.box(WALNUT, -4.33, 1.24, -0.537, 0.08, 2.28, 0.1)
    wood.box(WALNUT, -3.96, 2.38, -0.537, 1.02, 0.11, 3.36)
    b.box(SAGE, -3.48, 2.38, -0.537, 0.04, 0.18, 3.32)
    b.box(BRASS, -3.455, 2.38, -0.537, 0.016, 0.04, 3.26)
    const shelfYs = [0.24, 0.8, 1.34, 1.88]
    for (const sy of shelfYs) {
      wood.box(OAK, -3.94, sy, -0.537, 0.86, 0.05, 3.24)
      b.box(BRASS, -3.5, sy, -0.537, 0.025, 0.032, 3.24)
    }
    // Tier 1 (y = 0.265): 5 timber crates of apples, oranges, lemons, tomatoes & pears.
    const crateCols = [TOMATO, 0xe87b22, 0x7db342, 0xf2c938, 0xc83a2c]
    for (let k = 0; k < 5; k++) fruitCrate(-3.88, 0.265, -1.84 + k * 0.65, 0.68, 0.56, crateCols[k], 1)
    // Tier 2 (y = 0.825): Fresh Alpine Bakery — sourdough loaves, focaccia & baguette crock.
    for (let k = 0; k < 5; k++) {
      const bz = -1.84 + k * 0.56
      wood.box(PALE_OAK, -3.82, 0.855, bz, 0.56, 0.04, 0.44, 0, 0, -0.14)
      loaf(-3.82, 0.885, bz - 0.1, 0.24, 0.11, 0.16, 0.12)
      loaf(-3.76, 0.875, bz + 0.1, 0.22, 0.105, 0.15, -0.16)
    }
    // Tall wicker baguette basket on the north end of Tier 2.
    wood.line(SPRUCE, -3.82, 0.825, 0.78, -3.82, 1.12, 0.78, 0.19, 0.22, 14)
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2
      baguette(-3.82 + Math.cos(a) * 0.08, 0.96, 0.78 + Math.sin(a) * 0.08, 0.44, 0.06, Math.cos(a))
    }
    // Tier 3 (y = 1.365): Italian Dry Goods — pasta boxes, tomato tins, olive oil & honey jars.
    const boxCols = [0x1c4e8a, 0xd93c2e, OCHRE, SAGE, 0x266c8c, TERRACOTTA]
    for (let k = 0; k < 14; k++) {
      const gz = -1.96 + k * 0.22
      if (k < 6) {
        // Pasta & cereal cartons.
        b.box(boxCols[k % boxCols.length], -3.76, 1.52, gz, 0.22, 0.3, 0.16)
        b.box(CREAM, -3.646, 1.55, gz, 0.012, 0.11, 0.11)
      } else if (k < 10) {
        // Stacked red tomato tins.
        b.line(TOMATO, -3.78, 1.365, gz, -3.78, 1.52, gz, 0.062, 0.062, 12)
        b.line(CREAM, -3.78, 1.4, gz, -3.78, 1.49, gz, 0.064, 0.064, 12)
        b.line(TOMATO, -3.78, 1.522, gz, -3.78, 1.66, gz, 0.06, 0.06, 12)
        b.line(STEEL, -3.78, 1.66, gz, -3.78, 1.672, gz, 0.062, 0.062, 12)
      } else {
        // Amber mountain honey & jam jars with brass lids.
        b.line(k % 2 ? 0xe09628 : 0x7c2238, -3.78, 1.365, gz, -3.78, 1.54, gz, 0.062, 0.06, 12)
        b.line(BRASS, -3.78, 1.54, gz, -3.78, 1.575, gz, 0.056, 0.056, 12)
        b.box(CREAM, -3.714, 1.45, gz, 0.01, 0.075, 0.08)
      }
    }
    // Tier 4 (y = 1.905): Piedmontese Wine Bottles & Olive Oil Flasks.
    for (let k = 0; k < 14; k++) {
      const wz = -1.96 + k * 0.22
      const col = k % 3 === 0 ? 0x224a2b : k % 3 === 1 ? 0x4b241c : 0x3b6628
      b.line(col, -3.76, 1.905, wz, -3.76, 2.13, wz, 0.052, 0.048, 12)
      b.line(col, -3.76, 2.13, wz, -3.76, 2.26, wz, 0.022, 0.02, 10)
      b.line(k % 2 ? WINE : BRASS, -3.76, 2.24, wz, -3.76, 2.285, wz, 0.024, 0.024, 10)
      b.box(CREAM, -3.704, 2.04, wz, 0.01, 0.11, 0.068)
    }

    // 3. Right Aisle Wall (+3.96, -0.537): Fresh Produce Stand (south) + Cold Chiller (north).
    obstacle(3.96, -0.537, 1.04, 3.36)
    // South half: Two-tier slanted produce market stand (z in [-2.20, -0.58]).
    wood.box(WALNUT, 3.96, 0.36, -1.39, 0.96, 0.72, 1.62)
    wood.box(OAK, 3.92, 0.74, -1.39, 0.92, 0.06, 1.62, 0, 0, 0.16)
    fruitCrate(3.86, 0.74, -1.82, 0.64, 0.62, TOMATO, -1)
    fruitCrate(3.86, 0.74, -1.0, 0.64, 0.62, 0xe87b22, -1)
    wood.box(WALNUT, 4.18, 1.24, -1.39, 0.54, 0.06, 1.6, 0, 0, 0.12)
    fruitCrate(4.12, 1.26, -1.8, 0.44, 0.58, 0x6ea842, -1)
    fruitCrate(4.12, 1.26, -1.02, 0.44, 0.58, 0xf2c938, -1)
    // Striped grocer canopy over the produce stand.
    for (const pz of [-2.14, -0.64]) wood.box(WALNUT, 4.38, 1.48, pz, 0.08, 1.56, 0.08)
    for (let st = 0; st < 6; st++) {
      b.box(st % 2 ? SAGE : CREAM, 3.98, 2.16, -2.06 + st * 0.27, 0.92, 0.07, 0.27, 0, 0, 0.18)
    }
    // North half: Open-front Illuminated Refrigerated Dairy & Chilled Drinks Cabinet (z in [-0.46, 1.12]).
    b.box(SAGE, 4.4, 1.18, 0.33, 0.12, 2.36, 1.58)
    b.box(0xeaf2f6, 4.32, 1.28, 0.33, 0.04, 1.88, 1.44)
    for (const cz of [-0.42, 1.08]) {
      b.box(SAGE, 3.98, 1.18, cz, 0.96, 2.36, 0.08)
      b.box(0xeaf2f6, 3.94, 1.28, cz + (cz < 0 ? 0.048 : -0.048), 0.78, 1.88, 0.02)
    }
    b.box(SAGE, 3.98, 0.19, 0.33, 0.96, 0.38, 1.58)
    b.box(SAGE, 3.98, 2.28, 0.33, 0.96, 0.18, 1.58)
    b.box(BRASS, 3.495, 2.28, 0.33, 0.018, 0.04, 1.5)
    b.box(IRON, 3.495, 0.18, 0.33, 0.024, 0.22, 1.38)
    lamps.box(0xdff5ff, 3.6, 2.18, 0.33, 0.04, 0.035, 1.38)
    for (const [tier, cy] of [0.46, 0.92, 1.38, 1.82].entries()) {
      b.box(STEEL, 3.9, cy, 0.33, 0.74, 0.035, 1.4)
      lamps.box(0xeef9ff, 3.56, cy - 0.025, 0.33, 0.02, 0.015, 1.36)
      for (let k = 0; k < 6; k++) {
        const dz = -0.24 + k * 0.225
        if (tier === 0) {
          // Chilled sparkling water & alpine soda cans/bottles.
          const c = [0x2a78c4, 0x39a468, 0xe87b22, TOMATO][k % 4]
          b.line(c, 3.74, cy + 0.02, dz, 3.74, cy + 0.26, dz, 0.046, 0.044, 12)
          b.line(CREAM, 3.74, cy + 0.26, dz, 3.74, cy + 0.31, dz, 0.024, 0.022, 10)
        } else if (tier === 1) {
          // Pre-cut mountain cheese wedges & cured salumi packs.
          b.add(geos.wedge, BUTTER, 3.66, cy + 0.065, dz, 0.15, 0.09, 0.14)
          b.box(k % 2 ? SALAMI : 0xa63a2e, 3.94, cy + 0.07, dz, 0.14, 0.1, 0.16)
        } else if (tier === 2) {
          // Mountain yoghurt tubs & yellow alpine butter bricks.
          b.line(CREAM, 3.74, cy + 0.02, dz, 3.74, cy + 0.16, dz, 0.052, 0.062, 12)
          b.line(k % 2 ? 0x3a82c4 : TOMATO, 3.74, cy + 0.16, dz, 3.74, cy + 0.18, dz, 0.064, 0.064, 12)
          b.box(0xf4d45b, 3.96, cy + 0.06, dz, 0.12, 0.075, 0.16)
        } else {
          // Tall glass alpine milk bottles with foil caps.
          b.line(0xfcfaf2, 3.74, cy + 0.02, dz, 3.74, cy + 0.24, dz, 0.048, 0.044, 12)
          b.line(0xfcfaf2, 3.74, cy + 0.24, dz, 3.74, cy + 0.31, dz, 0.026, 0.024, 10)
          b.line(k % 2 ? 0x2665b0 : TOMATO, 3.74, cy + 0.305, dz, 3.74, cy + 0.33, dz, 0.027, 0.027, 10)
        }
      }
    }

    // 4. Back-Left Corner (-3.812, 3.311): Artisan Bakery & Flour Credenza.
    obstacle(-3.812, 3.311, 2.312, 0.72)
    wood.box(WALNUT, -3.812, 0.45, 3.311, 2.26, 0.9, 0.68)
    wood.box(OAK, -3.812, 0.935, 3.311, 2.31, 0.075, 0.72)
    for (let k = 0; k < 3; k++) {
      const fx = -4.48 + k * 0.66
      // Wicker bread baskets on top of bakery credenza.
      wood.box(SPRUCE, fx, 1.03, 3.28, 0.52, 0.12, 0.4)
      loaf(fx - 0.1, 1.09, 3.28, 0.22, 0.11, 0.16, 0.2)
      loaf(fx + 0.1, 1.09, 3.28, 0.22, 0.105, 0.15, -0.25)
    }
    wood.box(WALNUT, -3.812, 2.32, 3.89, 1.84, 0.54, 0.09)
    plane(
      new T.MeshBasicMaterial({
        map: smallSign(painted, '#1d4f38', '#fff2d0', '#e0ac58', 'PANETTERIA', 'FRESH SOURDOUGH · BAGUETTES'),
      }),
      -3.812,
      2.32,
      3.835,
      1.74,
      0.46,
      Math.PI,
    )

    // 5. Back-Right Corner (+3.812, 3.311): Open-front Piedmontese Wine & Specialties Rack.
    obstacle(3.812, 3.311, 2.312, 0.72)
    wood.box(WALNUT, 3.812, 0.45, 3.311, 2.26, 0.9, 0.68)
    wood.box(OAK, 3.812, 0.935, 3.311, 2.31, 0.075, 0.72)
    wood.box(WALNUT, 3.812, 1.59, 3.7, 2.16, 1.24, 0.08)
    for (const sx of [2.78, 4.84]) wood.box(WALNUT, sx, 1.59, 3.53, 0.09, 1.24, 0.4)
    wood.box(WALNUT, 3.812, 2.22, 3.53, 2.18, 0.07, 0.42)
    for (const sy of [0.98, 1.38, 1.78]) {
      if (sy > 1.0) wood.box(OAK, 3.812, sy, 3.52, 2.02, 0.05, 0.34)
      for (let k = 0; k < 8; k++) {
        const bx = 2.94 + k * 0.25
        const col = k % 3 === 0 ? 0x224a2b : k % 3 === 1 ? 0x5d281f : OCHRE
        b.line(col, bx, sy + 0.025, 3.46, bx, sy + 0.24, 3.46, 0.046, 0.042, 10)
        b.line(BRASS, bx, sy + 0.24, 3.46, bx, sy + 0.3, 3.46, 0.02, 0.02, 8)
      }
    }
    wood.box(WALNUT, 3.812, 2.54, 3.89, 1.84, 0.5, 0.09)
    plane(
      new T.MeshBasicMaterial({
        map: smallSign(
          painted,
          '#1d4f38',
          '#fff2d0',
          '#e0ac58',
          'PRODOTTI TIPICI',
          'VINI · OLIO · MIELE ALPINO',
        ),
      }),
      3.812,
      2.54,
      3.835,
      1.74,
      0.42,
      Math.PI,
    )
  } else if (service === 'home') {
    // === ALPINE FAMILY HOME (SESTRIERE & PRAGELATO) ===
    curtains(LINEN, WALNUT, TERRACOTTA)

    // 1. Warm Family Kitchen Countertop (cast-iron range, copper pot, bread, sink).
    // Cast-iron 4-burner hob & simmering copper stockpot on left (-1.45).
    patch(-1.42, 1.176, 2.48, 0.94, 0.62, 0.06, 0.55)
    b.box(IRON, -1.42, 1.19, 2.48, 0.9, 0.032, 0.58)
    for (const [bx, bz, hot] of [
      [-1.66, 2.34, true],
      [-1.18, 2.34, false],
      [-1.66, 2.62, false],
      [-1.18, 2.62, false],
    ]) {
      b.line(hot ? 0x3b1f18 : 0x1a1a1d, bx, 1.206, bz, bx, 1.216, bz, 0.11, 0.11, 16)
      if (hot) lamps.line(0xff6b22, bx, 1.214, bz, bx, 1.218, bz, 0.09, 0.09, 16)
    }
    // Burnished copper stockpot simmering on the front-left burner.
    prop('polenta', -1.66, 1.216, 2.34, Math.PI, 1, () => {
      b.line(COPPER, -1.66, 1.216, 2.34, -1.66, 1.43, 2.34, 0.125, 0.132, 18)
      b.add(geos.dome, COPPER, -1.66, 1.425, 2.34, 0.132, 0.05, 0.132)
      b.ball(BRASS, -1.66, 1.482, 2.34, 0.022, 0.018, 0.022)
      for (const s of [-1, 1]) b.box(BRASS, -1.66 + s * 0.145, 1.38, 2.34, 0.036, 0.022, 0.05)
    })
    // Cast-iron skillet on front-right burner.
    b.line(IRON, -1.18, 1.216, 2.34, -1.18, 1.265, 2.34, 0.115, 0.125, 16)
    b.line(IRON, -1.06, 1.25, 2.34, -0.88, 1.28, 2.26, 0.014)
    // Overhead copper pot & utensil rail behind stove (z = 2.78, safely clear of player).
    for (const rx of [-2.02, -0.82]) b.line(IRON, rx, 2.16, 2.78, rx, 3.46, 2.78, 0.014)
    b.line(BRASS, -2.06, 2.16, 2.78, -0.78, 2.16, 2.78, 0.018)
    for (let u = 0; u < 4; u++) {
      const ux = -1.86 + u * 0.28
      b.line(COPPER, ux, 1.88, 2.78, ux, 2.15, 2.78, 0.01)
      b.line(COPPER, ux, 1.83, 2.78, ux, 1.88, 2.78, u % 2 ? 0.068 : 0.048, u % 2 ? 0.072 : 0.052, 12)
    }
    // Centre prep station: oak cutting board with bread loaf, cheese, salami, kettle & mugs.
    patch(-0.18, 1.176, 2.34, 0.56, 0.38, 0.06, 0.5)
    prop('fonduta', -0.18, 1.174, 2.34, Math.PI + 0.08, 1.13, () => {
      wood.box(PALE_OAK, -0.18, 1.19, 2.34, 0.52, 0.032, 0.34)
      loaf(-0.28, 1.206, 2.34, 0.24, 0.115, 0.16, 0.15)
      b.add(geos.wedge, BUTTER, -0.02, 1.245, 2.3, 0.16, 0.085, 0.15)
    })
    // Red enamel alpine kettle & coffee mugs.
    patch(0.46, 1.176, 2.48, 0.24, 0.24, 0.05, 0.5, 'round')
    b.line(TOMATO, 0.46, 1.174, 2.48, 0.46, 1.32, 2.48, 0.105, 0.085, 16)
    b.add(geos.dome, TOMATO, 0.46, 1.318, 2.48, 0.086, 0.042, 0.086)
    b.line(IRON, 0.46, 1.35, 2.38, 0.46, 1.43, 2.48, 0.012)
    b.line(IRON, 0.46, 1.43, 2.48, 0.46, 1.35, 2.58, 0.012)
    mug(0.32, 1.174, 2.18, TERRACOTTA)
    mug(0.56, 1.174, 2.2, CREAM)
    // Bowl of fresh mountain apples.
    b.line(SAGE, 0.86, 1.174, 2.36, 0.86, 1.255, 2.36, 0.085, 0.145, 16)
    for (const [ax, az] of [
      [0.82, 2.34],
      [0.9, 2.36],
      [0.85, 2.4],
    ])
      b.add(geos.fruit, TOMATO, ax, 1.275, az, 0.042, 0.04, 0.042)
    // Right: Inset ceramic farmhouse sink, brass swan-neck faucet & stacked plates.
    b.box(CREAM, 1.56, 1.176, 2.46, 0.72, 0.048, 0.5)
    b.box(0xddd2be, 1.56, 1.196, 2.46, 0.62, 0.012, 0.4)
    b.line(BRASS, 1.56, 1.19, 2.74, 1.56, 1.46, 2.74, 0.018)
    b.line(BRASS, 1.56, 1.46, 2.74, 1.56, 1.48, 2.6, 0.016)
    b.line(BRASS, 1.56, 1.48, 2.6, 1.56, 1.4, 2.57, 0.014)
    for (let p = 0; p < 4; p++)
      b.line(CREAM, 2.08, 1.174 + p * 0.022, 2.36, 2.08, 1.192 + p * 0.022, 2.36, 0.115, 0.128, 16)
    // Floating spice & crockery shelf above kitchen backsplash.
    wood.box(WALNUT, 0, 2.26, 3.74, 4.44, 0.07, 0.34)
    for (let k = -4; k <= 4; k++) {
      const jx = k * 0.44
      b.line(k % 2 ? CREAM : COPPER, jx, 2.295, 3.72, jx, 2.48, 3.72, 0.056, 0.052, 12)
      b.line(WALNUT, jx, 2.48, 3.72, jx, 2.51, 3.72, 0.05, 0.05, 10)
    }

    // 2. Back-Left Corner (-3.812, 3.24): Crackling Stone Family Hearth Fireplace.
    obstacle(-3.812, 3.24, 2.28, 1.04)
    rock.box(0x584437, -3.812, 0.12, 3.24, 2.26, 0.24, 1.02)
    rock.box(0x837468, -3.812, 0.26, 3.24, 2.22, 0.07, 0.98)
    rock.box(0x251b18, -3.812, 0.92, 3.66, 1.24, 1.24, 0.22)
    for (const s of [-1, 1]) {
      rock.box(0x6e5f55, -3.812 + s * 0.68, 0.92, 3.3, 0.34, 1.26, 0.76)
      for (let i = 0; i < 3; i++)
        rock.box(i % 2 ? 0xa3907c : 0x8d7b6b, -3.812 + s * 0.68, 0.46 + i * 0.36, 2.91, 0.35, 0.34, 0.12)
    }
    wood.box(WALNUT, -3.812, 1.58, 3.2, 2.26, 0.18, 0.84)
    rock.box(0x88796c, -3.812, 2.74, 3.42, 1.66, 2.16, 0.72)
    // Mantel candles & family mountain snapshot.
    for (const cx of [-4.54, -3.08]) {
      b.line(BRASS, cx, 1.67, 2.96, cx, 1.82, 2.96, 0.036, 0.018, 10)
      b.line(CREAM, cx, 1.82, 2.96, cx, 2.02, 2.96, 0.018, 0.018, 10)
      lamps.ball(0xffd278, cx, 2.05, 2.96, 0.016, 0.034, 0.016)
    }
    wood.box(WALNUT, -3.812, 1.9, 2.98, 0.56, 0.4, 0.05)
    b.box(0x7ca2bf, -3.812, 1.9, 2.95, 0.48, 0.32, 0.018)
    // Iron grate & split larch logs inside the open firebox.
    b.box(0x2d1a14, -3.812, 0.33, 3.26, 0.94, 0.05, 0.54)
    for (let i = -2; i <= 2; i++) {
      wood.line(0x3a1f16, -3.812 + i * 0.16, 0.42, 2.98, -3.812 + i * 0.15, 0.44, 3.46, 0.078)
    }
    // Firewood basket stacked with split logs resting cleanly beside right jamb.
    prop('legna', -2.8, 0.285, 3.06, Math.PI - 0.24, 0.78, () => {
      wood.box(SPRUCE, -2.79, 0.44, 3.06, 0.3, 0.3, 0.38)
      for (let lg = 0; lg < 4; lg++)
        wood.line(
          0x6d4226,
          -2.9,
          0.48 + (lg % 2) * 0.1,
          2.95 + Math.floor(lg / 2) * 0.16,
          -2.68,
          0.49 + (lg % 2) * 0.1,
          2.95 + Math.floor(lg / 2) * 0.16,
          0.048,
        )
    })
    // Animated hearth flames anchored at userData.baseX = -3.812.
    fire = [0, 1, 2].map((group) => {
      const blaze = new Batch()
      for (let i = 0; i < 8; i++) {
        const x = (i - 3.5) * 0.13 + rng() * 0.05 - 0.025
        const z = rng() * 0.1 + group * 0.1
        const h = (0.18 + rng() * 0.34 + group * 0.12) * (1 - 0.45 * Math.abs(x))
        const bend = 0.22 * (rng() - 0.5)
        loft(
          blaze,
          0xffd047,
          [
            [0, 0.056, 0.04, z, 0xff7012, 1, x],
            [h * 0.25, 0.1, 0.076, z, 0xfff398, 1, x + bend * 0.5],
            [h * 0.52, 0.078, 0.06, z + 0.022, 0xffbc26, 1, x + bend * 0.7],
            [h * 0.76, 0.036, 0.038, z + 0.046, 0xff6212, 1, x - bend * 0.4],
            [h, 0.002, 0.002, z + 0.08, 0xed3d14, 1, x - bend * 0.25],
          ],
          7,
        )
      }
      const flameMesh = mesh(blaze.geom(), glow, scene, -3.812, 0.48, 3.12)
      flameMesh.userData.baseX = -3.812
      return flameMesh
    })
    hearth = lamp(-3.812, 0.88, 2.66, 6, 0xff752a)

    // 3. Left Side (-3.86, -0.46): Deep Family Wool Sofa & Warm Reading Lamp.
    obstacle(-3.86, -0.46, 1.24, 3.04)
    wood.box(WALNUT, -3.86, 0.07, -0.78, 1.06, 0.14, 2.26)
    cushion(WALNUT, -3.86, 0.21, -0.78, 1.14, 0.26, 2.34)
    cushion(PINE, -4.3, 0.76, -0.78, 0.26, 0.86, 2.34)
    for (let s = -1; s <= 1; s++) {
      cushion(PINE, -3.84, 0.46, -0.78 + s * 0.71, 1.08, 0.22, 0.7)
    }
    for (const j of [-1, 1]) {
      cushion(PINE, -3.84, 0.64, -0.78 + j * 1.12, 1.08, 0.44, 0.2)
    }
    // Plump throw pillows & draped plaid throw blanket.
    pillow(TERRACOTTA, -4.08, 0.76, -1.52, 0.22, 0.44, 0.44, 0.18, 0.28)
    pillow(LINEN, -4.08, 0.76, -0.76, 0.22, 0.42, 0.42, -0.1, 0.25)
    pillow(OCHRE, -4.08, 0.76, -0.02, 0.22, 0.44, 0.44, -0.22, 0.28)
    cushion(TERRACOTTA, -3.66, 0.59, 0.34, 0.56, 0.08, 0.32)
    // Oak end-table + glowing bedside/reading lamp at north end of sofa.
    wood.box(OAK, -3.86, 0.56, 0.72, 0.64, 0.06, 0.58)
    for (const lx of [-4.12, -3.6])
      for (const lz of [0.48, 0.96]) wood.box(WALNUT, lx, 0.28, lz, 0.06, 0.56, 0.06)
    patch(-3.86, 0.594, 0.72, 0.24, 0.24, 0.06, 0.5, 'round')
    prop('cervo', -3.86, 0.59, 0.72, Math.PI, 1, () => {
      b.line(TERRACOTTA, -3.86, 0.59, 0.72, -3.86, 0.82, 0.72, 0.085, 0.052, 14)
      lamps.line(0xffe7b8, -3.86, 0.82, 0.72, -3.86, 1.08, 0.72, 0.165, 0.115, 18)
      b.line(BRASS, -3.86, 0.81, 0.72, -3.86, 0.83, 0.72, 0.06, 0.06, 12)
    })
    // 4. Right Side (+3.86, -0.46): Solid Oak Family Dining Table & 4 Alpine Chairs.
    obstacle(3.86, -0.46, 1.36, 2.6)
    // Heavy trestle table (seated cleanly at y = 0).
    for (const tz of [-1.18, 0.26]) {
      wood.box(WALNUT, 3.86, 0.06, tz, 0.86, 0.12, 0.14)
      wood.box(WALNUT, 3.86, 0.39, tz, 0.16, 0.66, 0.14)
    }
    wood.box(WALNUT, 3.86, 0.24, -0.46, 0.12, 0.12, 1.46)
    wood.box(OAK, 3.86, 0.76, -0.46, 1.04, 0.08, 1.96)
    // Tablecloth runner, 4 place settings, wine carafe, bread & candle.
    b.box(LINEN, 3.86, 0.805, -0.46, 0.34, 0.012, 1.88)
    for (const s of [-1, 1]) {
      for (const pz of [-0.94, 0.02]) {
        const px = 3.86 + s * 0.3
        b.line(CREAM, px, 0.802, pz, px, 0.82, pz, 0.115, 0.128, 16)
        b.box(WINE, px - s * 0.14, 0.808, pz, 0.075, 0.012, 0.12)
      }
      // Tucked wooden dining chairs on both sides inside the obstacle box.
      for (const cz of [-0.94, 0.02]) {
        const cx = 3.86 + s * 0.5
        wood.box(OAK, cx, 0.45, cz, 0.34, 0.05, 0.38)
        b.box(TERRACOTTA, cx, 0.49, cz, 0.3, 0.036, 0.34)
        wood.box(WALNUT, cx + s * 0.15, 0.72, cz, 0.05, 0.56, 0.38)
        for (const lx of [-0.13, 0.13])
          for (const lz of [-0.15, 0.15]) wood.box(WALNUT, cx + lx, 0.225, cz + lz, 0.045, 0.45, 0.045)
      }
    }
    // Wine carafe, rustic bread & glowing table candle at table centre.
    b.line(0x4b1b1e, 3.86, 0.81, -0.68, 3.86, 1.04, -0.68, 0.068, 0.028, 14)
    loaf(3.86, 0.81, -0.22, 0.22, 0.1, 0.14, 0.3)
    b.line(BRASS, 3.86, 0.81, -0.46, 3.86, 0.89, -0.46, 0.048, 0.022, 12)
    b.line(CREAM, 3.86, 0.89, -0.46, 3.86, 1.05, -0.46, 0.02, 0.02, 10)
    lamps.ball(0xffd478, 3.86, 1.08, -0.46, 0.018, 0.036, 0.018)

    // 5. Back-Right Corner (+3.812, 3.311): Family Ski & Boot Mudroom Alcove.
    obstacle(3.812, 3.311, 2.312, 0.74)
    // Open-underneath chalet mudroom bench so alpine ski boots sit visibly below.
    for (const lx of [2.74, 4.88]) wood.box(WALNUT, lx, 0.22, 3.311, 0.11, 0.44, 0.66)
    wood.box(WALNUT, 3.812, 0.22, 3.61, 2.24, 0.44, 0.08)
    wood.box(OAK, 3.812, 0.46, 3.311, 2.31, 0.07, 0.72)
    patch(3.812, 0.014, 3.22, 1.9, 0.46, 0.06, 0.45)
    b.box(IRON, 3.812, 0.015, 3.22, 1.88, 0.03, 0.44)
    // Two pairs of family alpine ski boots resting openly on mudroom mat.
    skiBoot(3.16, 0.03, 3.2, -1, 0x1c7a7c)
    skiBoot(3.32, 0.03, 3.2, -1, 0x1c7a7c)
    skiBoot(3.64, 0.03, 3.2, -1, TOMATO)
    skiBoot(3.8, 0.03, 3.2, -1, TOMATO)
    // Wall-mounted family skis, snowboard & pole caddy resting on the bench top.
    wood.box(WALNUT, 3.812, 1.68, 3.52, 2.22, 0.1, 0.14)
    const skiCols = [TOMATO, SLATE, OCHRE]
    for (let j = 0; j < 3; j++) {
      const u = 3.04 + j * 0.42
      for (const s of [-1, 1]) {
        const X = u + s * 0.068
        const blade = new Batch().box(skiCols[j], 0, 0, 0, 0.112, 0.038, 1.6).bake(scene, X, 1.3, 3.44)
        blade.rotation.x = -HALF_PI - 0.06
        attachEquipment(blade, 'ski', kitPrint(j + 1))
        b.box(IRON, X, 1.18, 3.4, 0.088, 0.32, 0.082)
      }
    }
    const board = new Batch().box(SAGE, 0, 0, 0, 0.3, 0.044, 1.56).bake(scene, 4.38, 1.28, 3.44)
    board.rotation.x = -HALF_PI - 0.06
    attachEquipment(board, 'snowboard', kitPrint(5))
    b.add(geos.poleRing, BRASS, 4.74, 1.14, 3.36)
    for (let p = 0; p < 4; p++) {
      const a = (p / 4) * Math.PI * 2
      const px = 4.74 + Math.cos(a) * 0.06,
        pz = 3.36 + Math.sin(a) * 0.06
      b.line(p % 2 ? IRON : TOMATO, px, 0.495, pz, px, 1.68, pz, 0.011)
    }
    // Upper oak helmet & goggles shelf (y = 2.24, clear above ski tips).
    wood.box(OAK, 3.812, 2.24, 3.52, 2.24, 0.065, 0.38)
    helmetProp(3.16, 2.275, 3.48, TOMATO, 0xeb9b41)
    helmetProp(3.76, 2.275, 3.48, SLATE, 0x6ec3d8)
    helmetProp(4.36, 2.275, 3.48, SAGE, 0xeb9b41)
  } else {
    // === HOLIDAY RENTAL APARTMENT (SESTRIERE & PRAGELATO) ===
    curtains(LINEN, IRON, SLATE)

    // 1. Modern Alpine Kitchenette Countertop (induction hob, Bialetti moka, fruit bowl, welcome binder, sink).
    // Sleek black 2-zone induction cooktop + sculpted octagonal Bialetti moka pot.
    patch(-1.44, 1.176, 2.48, 0.86, 0.58, 0.05, 0.5)
    b.box(IRON, -1.44, 1.186, 2.48, 0.82, 0.022, 0.54)
    b.line(0x3a434e, -1.64, 1.198, 2.48, -1.64, 1.202, 2.48, 0.11, 0.11, 16)
    lamps.line(0xff8e38, -1.24, 1.198, 2.48, -1.24, 1.202, 2.48, 0.095, 0.095, 16)
    // Iconic Italian octagonal silver moka espresso pot.
    b.line(STEEL, -1.24, 1.202, 2.48, -1.24, 1.285, 2.48, 0.055, 0.04, 8)
    b.line(STEEL, -1.24, 1.285, 2.48, -1.24, 1.385, 2.48, 0.038, 0.056, 8)
    b.add(geos.dome, STEEL, -1.24, 1.385, 2.48, 0.056, 0.03, 0.056)
    b.ball(IRON, -1.24, 1.425, 2.48, 0.015, 0.014, 0.015)
    b.box(IRON, -1.17, 1.335, 2.48, 0.042, 0.082, 0.016)
    // Copper milk pitcher + two espresso cups.
    b.line(COPPER, -1.64, 1.202, 2.48, -1.64, 1.33, 2.48, 0.052, 0.042, 14)
    mug(-0.82, 1.174, 2.24, CREAM)
    mug(-0.62, 1.174, 2.26, SLATE)
    // Bamboo breakfast board, fresh bread, fruit bowl & Guest Welcome Binder.
    prop('forno', -0.22, 1.174, 2.34, Math.PI - 0.09, 0.92, () => {
      wood.box(PALE_OAK, -0.22, 1.186, 2.34, 0.44, 0.026, 0.3)
      loaf(-0.24, 1.2, 2.34, 0.22, 0.1, 0.14, 0.2)
    })
    b.line(OCHRE, 0.26, 1.174, 2.44, 0.26, 1.255, 2.44, 0.085, 0.145, 16)
    b.add(geos.fruit, 0xe87b22, 0.22, 1.275, 2.42, 0.042, 0.04, 0.042)
    b.add(geos.fruit, 0x72ad44, 0.3, 1.275, 2.46, 0.042, 0.04, 0.042)
    b.add(geos.fruit, TOMATO, 0.25, 1.28, 2.48, 0.04, 0.04, 0.04)
    // Holiday Apartment Guest Welcome Folder & brass key fob.
    patch(0.76, 1.176, 2.32, 0.36, 0.28, 0.04, 0.48)
    b.box(SLATE, 0.76, 1.188, 2.32, 0.32, 0.024, 0.24, 0, -0.14, 0)
    b.box(CREAM, 0.76, 1.202, 2.32, 0.22, 0.008, 0.14, 0, -0.14, 0)
    b.line(BRASS, 0.98, 1.178, 2.24, 1.05, 1.178, 2.2, 0.012)
    // Brushed-steel mini sink & matte iron tap on right (+1.56).
    b.box(STEEL, 1.56, 1.176, 2.46, 0.66, 0.044, 0.48)
    b.box(0x7c8791, 1.56, 1.194, 2.46, 0.56, 0.012, 0.38)
    b.line(IRON, 1.56, 1.19, 2.74, 1.56, 1.45, 2.74, 0.016)
    b.line(IRON, 1.56, 1.45, 2.74, 1.56, 1.47, 2.6, 0.014)
    b.line(IRON, 1.56, 1.47, 2.6, 1.56, 1.39, 2.57, 0.012)
    // Floating pale-oak upper kitchenette cabinet shelf + under-cabinet warm LED bar.
    wood.box(PALE_OAK, 0, 2.26, 3.74, 4.44, 0.075, 0.36)
    lamps.box(0xffe7b5, 0, 2.215, 3.68, 4.18, 0.02, 0.05)
    for (let k = -3; k <= 3; k++) {
      const gx = k * 0.54
      b.line(k % 2 ? CREAM : SLATE, gx, 2.3, 3.72, gx, 2.46, 3.72, 0.055, 0.052, 12)
    }

    // 2. Left Side (-3.86, -0.45): Inviting Alpine Double Bed & Glowing Bedside Lamps.
    obstacle(-3.86, -0.45, 2.02, 2.48)
    // Pale-oak platform frame grounded cleanly on legs at y = 0.
    for (const lx of [-4.72, -2.96])
      for (const lz of [-1.14, 0.24]) wood.box(PALE_OAK, lx, 0.14, lz, 0.09, 0.28, 0.09)
    wood.box(PALE_OAK, -3.84, 0.28, -0.45, 1.92, 0.16, 1.54)
    // Slatted alpine timber headboard grounded flush at y = 0.
    wood.box(PALE_OAK, -4.78, 0.68, -0.45, 0.1, 1.36, 1.62)
    for (let sl = -2; sl <= 2; sl++) wood.box(OAK, -4.72, 0.96, -0.45 + sl * 0.28, 0.04, 0.76, 0.18)
    // Plush cream duvet mattress + slate & ochre folded alpine throw runner.
    cushion(0xfcf7ec, -3.82, 0.52, -0.45, 1.82, 0.34, 1.46)
    cushion(SLATE, -3.26, 0.55, -0.45, 0.64, 0.36, 1.5)
    b.box(OCHRE, -3.26, 0.735, -0.45, 0.12, 0.018, 1.51)
    // Plump white sleeping pillows & warm accent bolsters.
    pillow(0xffffff, -4.48, 0.78, -0.82, 0.34, 0.24, 0.58, 0, 0.32)
    pillow(0xffffff, -4.48, 0.78, -0.08, 0.34, 0.24, 0.58, 0, 0.32)
    pillow(TERRACOTTA, -4.26, 0.76, -0.8, 0.22, 0.26, 0.42, 0, 0.22)
    pillow(OCHRE, -4.26, 0.76, -0.1, 0.22, 0.26, 0.42, 0, 0.22)
    // Flanking pale-oak nightstands with glowing warm bedside lamps (clear of headboard).
    for (const nz of [-1.5, 0.6]) {
      wood.box(PALE_OAK, -4.52, 0.27, nz, 0.48, 0.54, 0.38)
      b.box(IRON, -4.275, 0.36, nz, 0.018, 0.024, 0.14)
      patch(-4.52, 0.544, nz, 0.22, 0.22, 0.05, 0.45, 'round')
      prop('cervo', -4.52, 0.54, nz, Math.PI, 0.86, () => {
        b.line(SLATE, -4.52, 0.54, nz, -4.52, 0.74, nz, 0.072, 0.046, 14)
        lamps.line(0xffe8ba, -4.52, 0.74, nz, -4.52, 0.96, nz, 0.135, 0.095, 16)
      })
    }

    // 3. Right Side (+3.96, -0.52): Modern Holiday Lounge Couch & Side Coffee Table.
    obstacle(3.96, -0.52, 1.18, 2.92)
    // Pale-oak framed 2.5-seater couch (z in [-1.18, +0.86]).
    for (const lx of [3.5, 4.4])
      for (const lz of [-1.08, 0.76]) wood.box(PALE_OAK, lx, 0.1, lz, 0.07, 0.2, 0.07)
    wood.box(PALE_OAK, 3.96, 0.22, -0.16, 1.06, 0.1, 2.02)
    cushion(SLATE, 4.34, 0.72, -0.16, 0.24, 0.78, 2.0)
    for (const cz of [-0.62, 0.3]) cushion(SLATE, 3.92, 0.42, cz, 0.96, 0.22, 0.92)
    for (const j of [-1, 1]) cushion(SLATE, 3.94, 0.58, -0.16 + j * 0.96, 0.98, 0.4, 0.16)
    pillow(OCHRE, 4.14, 0.72, -0.78, 0.2, 0.4, 0.4, 0.18, -0.26)
    pillow(LINEN, 4.14, 0.72, 0.46, 0.2, 0.4, 0.4, -0.18, -0.26)
    // Side coffee table (z = -1.62) with hot chocolate mugs & folded Via Lattea map.
    wood.box(PALE_OAK, 3.92, 0.5, -1.62, 0.62, 0.06, 0.62)
    for (const lx of [3.68, 4.16])
      for (const lz of [-1.86, -1.38]) wood.box(PALE_OAK, lx, 0.25, lz, 0.06, 0.5, 0.06)
    mug(3.8, 0.532, -1.5, CREAM, 0x5c2b18)
    mug(4.02, 0.532, -1.72, OCHRE, 0x5c2b18)
    b.box(0xd9e8f5, 3.96, 0.54, -1.52, 0.22, 0.014, 0.16, 0, 0.3, 0)

    // 4. Back-Left Corner (-3.812, 3.311): Tall Oak Wardrobe & Travel Suitcase Bench.
    obstacle(-3.812, 3.311, 2.312, 0.74)
    // Tall two-door wardrobe closet (-4.34).
    wood.box(PALE_OAK, -4.34, 1.18, 3.311, 1.16, 2.36, 0.64)
    wood.box(OAK, -4.34, 2.38, 3.311, 1.22, 0.07, 0.7)
    for (const s of [-1, 1]) {
      wood.box(OAK, -4.34 + s * 0.28, 1.18, 2.985, 0.5, 2.12, 0.03)
      b.line(IRON, -4.34 + s * 0.07, 0.98, 2.958, -4.34 + s * 0.07, 1.44, 2.958, 0.012)
    }
    // Slatted luggage bench (-3.18) with mustard alpine hardshell suitcase & sweater.
    wood.box(PALE_OAK, -3.18, 0.44, 3.311, 0.98, 0.07, 0.64)
    for (const lx of [-3.6, -2.76])
      for (const lz of [3.04, 3.58]) wood.box(OAK, lx, 0.22, lz, 0.07, 0.44, 0.07)
    cushion(OCHRE, -3.28, 0.65, 3.311, 0.62, 0.34, 0.42)
    b.box(SLATE, -3.28, 0.65, 3.311, 0.08, 0.352, 0.432)
    b.line(IRON, -3.59, 0.65, 3.24, -3.68, 0.65, 3.24, 0.012)
    b.line(IRON, -3.59, 0.65, 3.38, -3.68, 0.65, 3.38, 0.012)
    b.line(IRON, -3.68, 0.65, 3.24, -3.68, 0.65, 3.38, 0.014)
    cushion(SLATE, -2.86, 0.53, 3.311, 0.28, 0.11, 0.34)

    // 5. Back-Right Corner (+3.812, 3.311): Holiday Ski Locker & Boot Dryer Corner.
    obstacle(3.812, 3.311, 2.312, 0.74)
    // Open-underneath bench for visible alpine boots on drying mat.
    for (const lx of [2.74, 4.88]) wood.box(PALE_OAK, lx, 0.22, 3.311, 0.11, 0.44, 0.66)
    wood.box(PALE_OAK, 3.812, 0.22, 3.61, 2.24, 0.44, 0.08)
    wood.box(OAK, 3.812, 0.46, 3.311, 2.31, 0.07, 0.72)
    patch(3.812, 0.014, 3.22, 1.9, 0.46, 0.06, 0.45)
    b.box(IRON, 3.812, 0.015, 3.22, 1.88, 0.03, 0.44)
    skiBoot(3.14, 0.03, 3.2, -1, SLATE)
    skiBoot(3.3, 0.03, 3.2, -1, SLATE)
    skiBoot(3.64, 0.03, 3.2, -1, OCHRE)
    skiBoot(3.8, 0.03, 3.2, -1, OCHRE)
    // Wall gear rack: 1 live snowboard, 2 pairs of skis & poles seated on bench.
    wood.box(OAK, 3.812, 1.68, 3.52, 2.22, 0.1, 0.14)
    const aptBoard = new Batch().box(SLATE, 0, 0, 0, 0.3, 0.044, 1.56).bake(scene, 3.22, 1.28, 3.44)
    aptBoard.rotation.x = -HALF_PI - 0.06
    attachEquipment(aptBoard, 'freestyle', kitPrint(2))
    for (let j = 0; j < 2; j++) {
      const u = 3.84 + j * 0.44
      for (const s of [-1, 1]) {
        const X = u + s * 0.068
        const blade = new Batch()
          .box(j ? OCHRE : TOMATO, 0, 0, 0, 0.112, 0.038, 1.6)
          .bake(scene, X, 1.3, 3.44)
        blade.rotation.x = -HALF_PI - 0.06
        attachEquipment(blade, 'ski', kitPrint(4 + j))
        b.box(IRON, X, 1.18, 3.4, 0.088, 0.32, 0.082)
      }
    }
    b.add(geos.poleRing, BRASS, 4.74, 1.14, 3.36)
    for (let p = 0; p < 4; p++) {
      const a = (p / 4) * Math.PI * 2
      b.line(
        p % 2 ? IRON : OCHRE,
        4.74 + Math.cos(a) * 0.06,
        0.495,
        3.36 + Math.sin(a) * 0.06,
        4.74 + Math.cos(a) * 0.06,
        1.68,
        3.36 + Math.sin(a) * 0.06,
        0.011,
      )
    }
    // Upper oak shelf with 2 ski helmets & goggles + wall locker plaque.
    wood.box(PALE_OAK, 3.812, 2.24, 3.52, 2.24, 0.065, 0.38)
    helmetProp(3.26, 2.275, 3.48, SLATE, 0x6ec3d8)
    helmetProp(4.18, 2.275, 3.48, OCHRE, 0xeb9b41)
    wood.box(OAK, 3.812, 2.8, 3.89, 1.72, 0.44, 0.08)
    plane(
      new T.MeshBasicMaterial({
        map: smallSign(painted, '#24425c', '#fff2d0', '#e4a440', 'SKI LOCKER', 'DRYING RACK · HELMET SHELF'),
      }),
      3.812,
      2.8,
      3.84,
      1.62,
      0.36,
      Math.PI,
    )
  }

  return { fire, hearth }
}
