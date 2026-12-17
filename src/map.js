import './atlas.css'
import { loadTowns, surveyedDistricts } from './town-field.js'
import { villageDrives } from './village-drives.js'
import { SESTRIERE_PARTNER_SHOPS } from './sestriere-shops.js'
import { streets, viaFraiteve } from './town-survey.js'
import { centreLine, promenade, squarePlaces } from './sestriere-centre.js'
import { fraiteveSquare, kandaharLot } from './centre-survey.js'
const localStreets = [...streets, ...centreLine, { p: viaFraiteve.nodes.map(([, x, z]) => [x, z]) }]
import { displayName, ensurePrepared, planRoute, validPoint } from './navigation.js'
import { distance, nearest, at } from './routes.js'
import { boxSite, parkRun, parkSite } from './park-shape.js'

const relief = new Image()
const polyBounds = new WeakMap()
const townBounds = new WeakMap()

function limits(district) {
  let box = townBounds.get(district)
  if (!box) {
    box = [Infinity, -Infinity, Infinity, -Infinity]
    for (const b of district.blocks) {
      const [x0, x1, z0, z1] = boundsOf(b.rings[0])
      box[0] = Math.min(box[0], x0)
      box[1] = Math.max(box[1], x1)
      box[2] = Math.min(box[2], z0)
      box[3] = Math.max(box[3], z1)
    }
    townBounds.set(district, box)
  }
  return box
}
function boundsOf(pts) {
  let b = polyBounds.get(pts)
  if (b) return b
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity
  for (let i = 0; i < pts.length; i++) {
    const px = pts[i][0],
      pz = pts[i][1]
    if (px < minX) minX = px
    if (px > maxX) maxX = px
    if (pz < minZ) minZ = pz
    if (pz > maxZ) maxZ = pz
  }
  b = [minX, maxX, minZ, maxZ]
  polyBounds.set(pts, b)
  return b
}
const colors = ['#4ed797', '#329afe', '#ff525c', '#171d2c', '#f59f43']
const types = ['Beginner', 'Blue', 'Red', 'Black', 'Itinerary']
const shortTypes = ['Green', 'Blue', 'Red', 'Black', 'Off-piste']
const sections = { areas: 'Bases', lifts: 'Lifts', runs: 'Pistes', huts: 'Chalets', doors: 'Places' }
const travelLabels = {
  areas: 'Visit base',
  lifts: 'Go to lift',
  runs: 'Ride piste',
  huts: 'Visit chalet',
  doors: 'Go to door',
}
const tabIcons = { areas: 'mountain-snow', huts: 'utensils', lifts: 'cable-car', doors: 'home' }
const places = {
  square: 'Pedestrian square',
  cinema: 'Cinema · Exterior',
  parking: 'Parking',
  walk: 'Pedestrian street',
  shop: 'Ski shop',
  cafe: 'Café',
  lodge: 'Hotel lounge',
}

// The walk-in game rooms have names and trip roles that predate the
// survey. Avoid presenting those names as real business listings.
function placeType(item) {
  const kind = { home: 'Home', apartment: 'Apartment', market: 'Grocer' }[item.service] || places[item.kind] || ''
  return item.wall && !item.partner ? kind + ' · Game interior' : kind
}

const PIN_COLOR = '#ffd43b'
const PIN_DARK = '#081728'
const ACCENT = '#ff5722'

const SEARCH_SVG =
  '<svg class="search-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>'

const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/^piste\s+/, '')
    .trim()

// Sampled along the mapped centre line, independent of local cross slope.
// A sustained pitch is more useful here than the steepest single DEM cell.
function profile({ profile: h, len, h: start }) {
  if (!h || !len) return ''
  const min = Math.min(...h),
    max = Math.max(...h),
    n = h.length - 1
  const stride = Math.min(n, Math.max(1, Math.round((50 * n) / len)))
  let steepest = 0
  for (let i = stride; i <= n; i++) steepest = Math.max(steepest, h[i - stride] - h[i])
  const degrees = Math.round((Math.atan((steepest * n) / (stride * len)) * 180) / Math.PI)
  const path = h
    .map(
      (y, i) =>
        (i ? 'L' : 'M') +
        ((i * 132) / n).toFixed(1) +
        ' ' +
        (3 + (30 * (max - y)) / Math.max(1, max - min)).toFixed(1),
    )
    .join(' ')
  const descent = h[n] <= 0 ? -h[n] + ' m drop' : h[n] + ' m climb'
  return `<div class="piste-profile" title="Steepest section over about ${Math.round((stride * len) / n)} m along the piste">
    <div class="profile-line">
    <svg viewBox="0 0 132 36" role="img" aria-label="Elevation profile from ${start} m to ${start + h[n]} m" preserveAspectRatio="none">
      <path d="${path}L132 36H0Z" fill="#79bcff" opacity=".16"/>
      <path d="M0 18H132" fill="none" stroke="#b9d8ff" stroke-dasharray="2 4" opacity=".36"/>
      <path d="${path}" fill="none" stroke="#98d5ff" stroke-width="1.65" stroke-linejoin="round"/>
    </svg>
    <input type="range" min="0" max="${n}" value="0" aria-label="Explore piste elevation" title="Move along the graph to find this section on the map">
    </div>
    <div class="profile-info"><strong>${descent}</strong><span>${degrees}° steepest</span></div>
  </div>`
}

function inspectProfile(el, run, mark) {
  const slider = el.querySelector('input')
  const info = el.querySelector('.profile-info')
  const summary = info.innerHTML
  const n = run.profile.length - 1
  function show() {
    const i = slider.valueAsNumber
    const a = Math.max(0, i - 1),
      b = Math.min(n, i + 1)
    const dz = run.profile[a] - run.profile[b]
    const angle = Math.round((Math.atan((dz * n) / ((b - a) * run.len)) * 180) / Math.PI)
    const alt = formatAlt(run.h + run.profile[i])
    info.querySelector('strong').textContent = alt
    info.querySelector('span').textContent =
      (angle < 0 ? '↑ ' : '↓ ') + Math.abs(angle) + '° · ' + Math.round((i * run.len) / n) + ' m'
    slider.setAttribute(
      'aria-valuetext',
      alt + ', ' + Math.abs(angle) + ' degrees ' + (angle < 0 ? 'uphill' : 'downhill'),
    )
    slider.parentNode.style.setProperty('--position', (100 * i) / n + '%')
    slider.parentNode.classList.add('probing')
    mark(at(run, (run.len * i) / n))
  }
  slider.oninput = slider.onfocus = show
  slider.onpointermove = (event) => {
    if (event.pointerType !== 'mouse') return
    const rect = slider.getBoundingClientRect()
    slider.value = Math.round((n * (event.clientX - rect.left)) / rect.width)
    show()
  }
  // Touch dispatches pointerleave as soon as the finger lifts. Keep the
  // reading and the corresponding map point until the control loses focus.
  slider.onblur = slider.onpointerleave = (event) => {
    if (event.pointerType === 'touch') return
    info.innerHTML = summary
    slider.parentNode.classList.remove('probing')
    mark(null)
  }
}

function prettyType(t) {
  if (!t) return ''
  const s = t.replaceAll('_', ' ')
  return s[0].toUpperCase() + s.slice(1)
}

function formatDist(m) {
  if (!Number.isFinite(m)) return ''
  if (m < 1000) return Math.round(m) + ' m'
  return (m / 1000).toFixed(1) + ' km'
}

function formatAlt(h) {
  return h ? Math.round(h).toLocaleString('en-US') + ' m' : ''
}

function itemCenter(item) {
  if (!item?.p) return [0, 0]
  if (!Array.isArray(item.p[0])) return item.p
  return at(item, (item.len || 0) * 0.5)
}

function itemDist(tab, item, fromP) {
  if (!fromP || !item?.p) return null
  if (tab === 'lifts') return distance(item.p[0], fromP)
  if (Array.isArray(item.p[0])) return nearest(item, fromP).d
  return distance(item.p, fromP)
}

function normalizePin(raw) {
  if (!raw || !validPoint(raw.p)) return null
  return { p: [raw.p[0], raw.p[1]], name: String(raw.name || 'Waypoint') }
}

function isItemPinned(tab, item, pin) {
  if (!pin || !item?.p) return false
  if (Array.isArray(item.p[0])) {
    return distance(item.p[0], pin.p) < 8 && norm(pin.name) === norm(displayName(tab, item))
  }
  return distance(item.p, pin.p) < 8
}

// Per-village smart label anchors so Sauze d'Oulx & Jouvenceaux and Sestriere & Borgata never collide
const areaAnchor = {
  'Sauze d’Oulx': { dx: 0, dy: -12, align: 'center' },
  Jouvenceaux: { dx: -8, dy: 14, align: 'right' },
  Borgata: { dx: 8, dy: -10, align: 'left' },
  Sestriere: { dx: 0, dy: 16, align: 'center' },
  Pragelato: { dx: 0, dy: -11, align: 'center' },
  Sansicario: { dx: -8, dy: -9, align: 'right' },
  'Cesana Torinese': { dx: 0, dy: 15, align: 'center' },
  Claviere: { dx: 0, dy: -11, align: 'center' },
  Montgenèvre: { dx: -6, dy: 15, align: 'right' },
}

function drawRoundedRect(c, x, y, w, h, r) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
}

function paint(c, a, x, z, scale, opts = {}) {
  const {
    active = null,
    hovered = null,
    pos = null,
    pin = null,
    pinRoute = null,
    compact = false,
    tab = 'areas',
    diffFilter = null,
    w = c.canvas.width,
    h = c.canvas.height,
  } = opts

  c.fillStyle = '#12273c'
  c.fillRect(0, 0, w, h)

  const halfW = w * 0.5,
    halfH = h * 0.5
  const pad = 60 / scale
  const visMinX = x - halfW / scale - pad,
    visMaxX = x + halfW / scale + pad
  const visMinZ = z - halfH / scale - pad,
    visMaxZ = z + halfH / scale + pad

  const project = ([X, Z]) => [(X - x) * scale + halfW, (Z - z) * scale + halfH]
  const visiblePoly = (pts) => {
    if (!pts || pts.length < 2) return false
    const b = boundsOf(pts)
    return !(b[1] < visMinX || b[0] > visMaxX || b[3] < visMinZ || b[2] > visMaxZ)
  }

  if (relief.naturalWidth) {
    const rx = (-32768 - x) * scale + halfW
    const ry = (-24576 - z) * scale + halfH
    c.drawImage(relief, rx, ry, 49152 * scale, 49152 * scale)
  }

  c.fillStyle = compact ? '#0717284a' : '#07172848'
  c.fillRect(0, 0, w, h)
  c.lineJoin = 'round'
  c.lineCap = 'round'

  function path(p, col, size, dash = null, cull = true) {
    if (!p || p.length < 2) return
    if (cull && !visiblePoly(p)) return
    if (dash) c.setLineDash(dash)
    c.strokeStyle = col
    c.lineWidth = size
    c.beginPath()
    const p0 = p[0]
    c.moveTo((p0[0] - x) * scale + halfW, (p0[1] - z) * scale + halfH)
    for (let i = 1; i < p.length; i++) {
      const pi = p[i]
      c.lineTo((pi[0] - x) * scale + halfW, (pi[1] - z) * scale + halfH)
    }
    c.stroke()
    if (dash) c.setLineDash([])
  }

  function dot(p, col, r, strokeCol = null, strokeW = 0) {
    const px = p[0],
      pz = p[1]
    if (px < visMinX || px > visMaxX || pz < visMinZ || pz > visMaxZ) return
    const u = (px - x) * scale + halfW
    const v = (pz - z) * scale + halfH
    c.beginPath()
    c.arc(u, v, r, 0, Math.PI * 2)
    if (col) {
      c.fillStyle = col
      c.fill()
    }
    if (strokeCol && strokeW) {
      c.strokeStyle = strokeCol
      c.lineWidth = strokeW
      c.stroke()
    }
  }

  function drawChevrons(pts, spacingPx, fillCol, sizePx, casingCol) {
    if (!pts || pts.length < 2) return
    let acc = spacingPx * 0.55
    for (let i = 1; i < pts.length; i++) {
      const a0 = pts[i - 1],
        b0 = pts[i]
      const ax = (a0[0] - x) * scale + halfW,
        ay = (a0[1] - z) * scale + halfH
      const bx = (b0[0] - x) * scale + halfW,
        by = (b0[1] - z) * scale + halfH
      const seg = Math.hypot(bx - ax, by - ay)
      if (seg < 1) continue
      const ang = Math.atan2(by - ay, bx - ax)
      let posOnSeg = spacingPx - acc
      while (posOnSeg <= seg - sizePx) {
        const t = posOnSeg / seg
        const ux = ax + (bx - ax) * t
        const uy = ay + (by - ay) * t
        if (ux > -20 && ux < w + 20 && uy > -20 && uy < h + 20) {
          c.save()
          c.translate(ux, uy)
          c.rotate(ang)
          c.beginPath()
          c.moveTo(-sizePx * 0.7, -sizePx * 0.65)
          c.lineTo(sizePx * 0.65, 0)
          c.lineTo(-sizePx * 0.7, sizePx * 0.65)
          if (casingCol) {
            c.strokeStyle = casingCol
            c.lineWidth = compact ? 5 : 3.5
            c.stroke()
          }
          c.strokeStyle = fillCol
          c.lineWidth = compact ? 2.6 : 1.9
          c.stroke()
          c.restore()
        }
        posOnSeg += spacingPx
      }
      acc = (acc + seg) % spacingPx
    }
  }

  // 1. Border IT / FR
  for (const p of a.border) path(p, 'rgba(255,255,255,0.52)', compact ? 2.2 : 1.5, [7, 6])

  if (!compact && scale < 0.22) {
    const [bx, by] = project([-8750, -3400])
    c.save()
    c.font = '700 10px Barlow, sans-serif'
    c.fillStyle = 'rgba(210, 229, 248, 0.52)'
    c.textAlign = 'right'
    c.fillText('F R A N C E', bx - 22, by)
    c.textAlign = 'left'
    c.fillText('I T A L I A', bx + 22, by)
    c.restore()
  }

  // 2. Mountain pass road
  const roadW = compact ? 4.2 : Math.min(3.5, 1.6 + scale * 4)
  path(a.road, 'rgba(8, 22, 37, 0.55)', roadW + (compact ? 2.5 : 1.6))
  path(a.road, '#ebd1a6', roadW)

  if (scale > 0.24 && Math.abs(x) < 500 + w / scale && Math.abs(z - 200) < 500 + h / scale) {
    function fill(p, color) {
      if (!visiblePoly(p)) return
      c.fillStyle = color
      c.beginPath()
      for (let i = 0; i < p.length; i++) {
        const v = p[i]
        c.lineTo((v[0] - x) * scale + halfW, (v[1] - z) * scale + halfH)
      }
      c.closePath()
      c.fill()
    }
    fill(fraiteveSquare, '#44867e')
    fill(kandaharLot, '#37597a')
    if (!surveyedDistricts()?.some((d) => d.area === 0))
      for (const b of a.quarter) fill(b.p, '#162e44cb')
    for (const l of localStreets) path(l.p, '#f6d497', Math.max(1.4, 4 * scale))
    path(promenade, '#76ffce', Math.max(1.6, 2 * scale), [4, 3])
  }

  if (scale > 0.24) {
    for (const district of surveyedDistricts() ?? []) {
      const [x0, x1, z0, z1] = limits(district)
      if (x1 < visMinX || x0 > visMaxX || z1 < visMinZ || z0 > visMaxZ) continue
      c.beginPath()
      for (const b of district.blocks) {
        if (!visiblePoly(b.rings[0])) continue
        for (const ring of b.rings) {
          c.moveTo((ring[0][0] - x) * scale + halfW, (ring[0][1] - z) * scale + halfH)
          for (let j = 1; j < ring.length; j++) {
            c.lineTo((ring[j][0] - x) * scale + halfW, (ring[j][1] - z) * scale + halfH)
          }
          c.closePath()
        }
      }
      c.fillStyle = '#162e44cb'
      c.fill('evenodd')
      if (district.area) {
        for (const lane of villageDrives[district.area].lanes) path(lane.p, '#f6d497', Math.max(1.4, 4 * scale))
      }
    }
  }

  // 3. Downhill pistes (with frost casing for Black runs + optional filter dimming)
  const size = compact ? 5.6 : Math.min(4.6, 1.35 + scale * 7.2)
  const filteringRuns = !compact && tab === 'runs' && diffFilter !== null

  for (const r of a.runs) {
    if (!visiblePoly(r.p)) continue
    const dimmed = filteringRuns && r.diff !== diffFilter
    const isBlack = r.diff === 3
    if (dimmed) c.globalAlpha = 0.2
    const wLine = filteringRuns && !dimmed ? size * 1.25 : size
    if (isBlack) {
      path(r.p, 'rgba(190, 216, 244, 0.65)', wLine + (compact ? 3.2 : 2.2), null, false)
      path(r.p, '#141c2b', wLine, null, false)
    } else {
      if (!compact && scale > 0.1) path(r.p, 'rgba(7, 19, 34, 0.42)', wLine + 1.5, null, false)
      path(r.p, colors[r.diff], wLine, null, false)
    }
    if (dimmed) c.globalAlpha = 1
  }

  // 4. Lifts (pylon ticks at medium/close zoom + hollow base station + solid summit)
  const liftW = compact ? 3 : Math.min(2.4, 1.2 + scale * 2.5)
  const stationR = compact ? 4.6 : Math.min(3.8, 1.8 + scale * 4.5)
  for (const l of a.lifts) {
    if (!visiblePoly(l.p)) continue
    path(l.p, 'rgba(8, 22, 37, 0.48)', liftW + (compact ? 2 : 1.4), null, false)
    path(l.p, '#e7f2ff', liftW, null, false)
    if (!compact && scale > 0.14 && l.p.length >= 2) {
      const [ax, ay] = project(l.p[0])
      const [bx, by] = project(l.p.at(-1))
      const lenPx = Math.hypot(bx - ax, by - ay)
      if (lenPx > 34) {
        const nx = -(by - ay) / lenPx
        const ny = (bx - ax) / lenPx
        const count = Math.min(12, Math.floor(lenPx / 32))
        c.strokeStyle = 'rgba(231, 242, 255, 0.72)'
        c.lineWidth = 1.2
        c.beginPath()
        for (let k = 1; k <= count; k++) {
          const t = k / (count + 1)
          const mx = ax + (bx - ax) * t
          const my = ay + (by - ay) * t
          c.moveTo(mx - nx * 3.2, my - ny * 3.2)
          c.lineTo(mx + nx * 3.2, my + ny * 3.2)
        }
        c.stroke()
      }
    }
    dot(l.p[0], '#0d2238', stationR, '#ffffff', compact ? 2.2 : 1.4)
    dot(l.p.at(-1), '#ffffff', stationR * 0.85)
  }

  // 5. Chalets / Huts
  if (tab === 'doors' || (compact && scale > 0.45)) {
    for (const door of a.doors || []) dot(door.p, '#9bf4db', compact ? 3.2 : 4, PIN_DARK, 1.4)
  }
  if (compact || scale > 0.085 || tab === 'huts') {
    const hr = compact ? 5.2 : tab === 'huts' ? 4.2 : 3.2
    for (const ht of a.huts) dot(ht.p, '#ffc267', hr, PIN_DARK, compact ? 2.2 : 1.4)
  }

  // 6. Hovered feature preview (desktop full map)
  if (!compact && hovered && hovered !== active) {
    if (Array.isArray(hovered.p[0])) {
      path(hovered.p, 'rgba(255, 255, 255, 0.45)', 7)
    } else {
      dot(hovered.p, 'rgba(255, 255, 255, 0.25)', 13, 'rgba(255,255,255,0.85)', 1.5)
    }
  }

  // 7. Selected feature highlight (full map)
  if (!compact && active) {
    if (Array.isArray(active.p[0])) {
      path(active.p, '#ffffff', 8)
      path(active.p, ACCENT, 4.4)
      drawChevrons(active.p, 48, '#ffffff', 4.5, ACCENT)
      dot(active.p[0], ACCENT, 6.5, '#ffffff', 2.2)
      dot(active.p.at(-1), '#ffffff', 4, ACCENT, 2)
    } else {
      dot(active.p, 'rgba(255, 87, 34, 0.26)', 16)
      dot(active.p, ACCENT, 7, '#ffffff', 2.4)
    }
  }

  // 8. Guided Waypoint Route (Alpine Beacon Gold, rendered on BOTH radar and full map!)
  if (pinRoute?.segments?.length) {
    const caseW = compact ? 11 : 7
    const coreW = compact ? 5.6 : 3.6
    const walkDash = compact ? [14, 10] : [6, 6]
    for (const seg of pinRoute.segments) {
      const dash = seg.mode === 'walk' ? walkDash : null
      path(seg.points, PIN_DARK, seg.mode === 'walk' ? caseW * 0.84 : caseW, dash)
    }
    for (const seg of pinRoute.segments) {
      const dash = seg.mode === 'walk' ? walkDash : null
      path(seg.points, PIN_COLOR, seg.mode === 'walk' ? coreW * 0.85 : coreW, dash)
    }
    for (const seg of pinRoute.segments) {
      if (seg.mode !== 'walk') {
        drawChevrons(seg.points, compact ? 70 : 54, '#fff8d6', compact ? 6.5 : 4.2, PIN_DARK)
      }
    }
  }

  // 9. Active downhill piste ribbon on radar (preserved!)
  if (compact && pos?.route) {
    const pts = Array.from({ length: 36 }, (_, i) => at(pos.route, pos.s + i * 9))
    path(pts, '#ffffff', 10.5)
    path(pts, '#ff5b1e', 5.6)
  }

  // 10. Waypoint Pin Marker (full map & radar)
  if (pin?.p) {
    const [pu, pv] = project(pin.p)
    if (compact) {
      const dx = pu - w / 2
      const dy = pv - h / 2
      const rDist = Math.hypot(dx, dy)
      const maxR = w / 2 - 24
      if (rDist <= maxR) {
        // Pin inside radar circle: luminous gold beacon
        c.beginPath()
        c.arc(pu, pv, 23, 0, Math.PI * 2)
        c.fillStyle = 'rgba(255, 212, 59, 0.28)'
        c.fill()
        dot(pin.p, PIN_COLOR, 11.5, PIN_DARK, 4)
        dot(pin.p, '#ffffff', 4)
      } else {
        // Pin outside radar circle: bold Alpine Gold directional rim chevron
        const ang = Math.atan2(dy, dx)
        const rimR = w / 2 - 18
        const rx = w / 2 + Math.cos(ang) * rimR
        const ry = h / 2 + Math.sin(ang) * rimR
        c.save()
        c.translate(rx, ry)
        c.rotate(ang)
        c.beginPath()
        c.moveTo(15, 0)
        c.lineTo(-10, -11)
        c.lineTo(-5, 0)
        c.lineTo(-10, 11)
        c.closePath()
        c.fillStyle = PIN_COLOR
        c.strokeStyle = PIN_DARK
        c.lineWidth = 5
        c.stroke()
        c.fill()
        c.beginPath()
        c.arc(2, 0, 2.8, 0, Math.PI * 2)
        c.fillStyle = '#ffffff'
        c.fill()
        c.restore()
      }

      // High-contrast compact distance pill at top of radar
      if (pos?.p) {
        const distLabel = formatDist(pinRoute ? pinRoute.totalDist : distance(pos.p, pin.p))
        c.save()
        c.font = '700 20px Barlow, sans-serif'
        const tw = c.measureText(distLabel).width
        const pw = tw + 26
        const ph = 30
        const px = w / 2 - pw / 2
        const py = 18
        drawRoundedRect(c, px, py, pw, ph, 15)
        c.fillStyle = 'rgba(8, 23, 40, 0.88)'
        c.fill()
        c.strokeStyle = PIN_COLOR
        c.lineWidth = 2.5
        c.stroke()
        c.fillStyle = PIN_COLOR
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillText(distLabel, w / 2, py + ph / 2 + 1)
        c.restore()
      }
    } else {
      // Full map: Alpine Beacon Gold teardrop pin + halo
      c.save()
      c.beginPath()
      c.arc(pu, pv, 17, 0, Math.PI * 2)
      c.fillStyle = 'rgba(255, 212, 59, 0.24)'
      c.fill()

      c.translate(pu, pv)
      c.beginPath()
      c.moveTo(0, 0)
      c.bezierCurveTo(-9, -10, -11, -18, -11, -22)
      c.arc(0, -22, 11, Math.PI, 0, false)
      c.bezierCurveTo(11, -18, 9, -10, 0, 0)
      c.closePath()
      c.fillStyle = PIN_COLOR
      c.strokeStyle = PIN_DARK
      c.lineWidth = 2.4
      c.stroke()
      c.fill()

      c.beginPath()
      c.arc(0, -22, 4, 0, Math.PI * 2)
      c.fillStyle = PIN_DARK
      c.fill()
      c.restore()
    }
  } else if (compact) {
    // Subtle North indicator when no top distance pill is occupying 12 o'clock
    c.save()
    c.font = '700 18px Barlow, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'top'
    c.lineWidth = 4
    c.strokeStyle = 'rgba(8, 23, 40, 0.85)'
    c.strokeText('N', w / 2, 12)
    c.fillStyle = 'rgba(230, 241, 252, 0.88)'
    c.fillText('N', w / 2, 12)
    c.restore()
  }

  // 11. Progressive collision-rejected labels (full map only)
  if (!compact) {
    const boxes = []
    const canPlace = (x0, y0, x1, y1) => {
      if (x0 < 4 || x1 > w - 4 || y0 < 4 || y1 > h - 4) return false
      for (const b of boxes) {
        if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false
      }
      return true
    }
    const reserve = (x0, y0, x1, y1) => boxes.push([x0 - 3, y0 - 2, x1 + 3, y1 + 2])

    reserve(w - 65, 0, w, 220)
    reserve(0, h - 69, Math.min(w, 314), h)
    if (pin) reserve(0, 0, Math.min(265, w), 72)
    if (pos?.p) {
      const [pu, pv] = project(pos.p)
      reserve(pu - 14, pv - 14, pu + 14, pv + 14)
      if (scale < 0.09) reserve(pu - 20, pv + 12, pu + 20, pv + 32)
    }

    // Reserve space for the destination marker. Its name is also in the map header.
    if (pin?.p) {
      const [pu, pv] = project(pin.p)
      reserve(pu - 14, pv - 34, pu + 14, pv + 4)
    }

    // Priority 2: Selected item floating pill (if distinct from pin)
    let activeLabeledPt = null
    if (active && (!pin || !isItemPinned(tab, active, pin))) {
      const anchorPt = itemCenter(active)
      const [au, av] = project(anchorPt)
      const labelText = displayName(tab, active)
      c.save()
      c.font = '700 12px Barlow, sans-serif'
      const tw = c.measureText(labelText).width
      const pw = tw + 16
      const ph = 22
      const lx = Math.max(8, Math.min(w - pw - 8, au - pw / 2))
      const ly = Math.max(8, av - 30)
      if (canPlace(lx, ly, lx + pw, ly + ph)) {
        drawRoundedRect(c, lx, ly, pw, ph, 6)
        c.fillStyle = 'rgba(8, 23, 40, 0.92)'
        c.fill()
        c.strokeStyle = ACCENT
        c.lineWidth = 1.4
        c.stroke()
        c.fillStyle = '#ffffff'
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillText(labelText, lx + pw / 2, ly + ph / 2 + 0.5)
        reserve(lx, ly, lx + pw, ly + ph)
        activeLabeledPt = anchorPt
      }
      c.restore()
    }

    if (scale > 0.42 && tab === 'doors') {
      c.save()
      c.font = '700 12px Barlow, sans-serif'
      c.lineWidth = 3
      c.strokeStyle = '#102637'
      c.fillStyle = '#c4ffeb'
      c.textBaseline = 'middle'
      c.textAlign = 'left'
      for (const d of a.doors) {
        if (d.area || (!d.outdoor && !d.partner && d.service !== 'market') || d === active) continue
        const [u, v] = project(d.p),
          width = c.measureText(d.name).width
        for (const left of [u + 9, u - width - 9]) {
          if (!canPlace(left, v - 8, left + width, v + 8)) continue
          c.strokeText(d.name, left, v)
          c.fillText(d.name, left, v)
          reserve(left, v - 8, left + width, v + 8)
          break
        }
      }
      c.restore()
    }

    // Base village names
    c.save()
    c.textBaseline = 'middle'
    for (const ar of a.areas) {
      const [u, v] = project(ar.p)
      dot(ar.p, '#ffffff', 3.4, PIN_DARK, 1.5)
      if (pin && distance(ar.p, pin.p) < 12) continue
      if (activeLabeledPt && distance(ar.p, activeLabeledPt) < 12) continue
      const cfg = areaAnchor[ar.name] || { dx: 0, dy: -12, align: 'center' }
      c.font = '700 13px Barlow, sans-serif'
      const tw = c.measureText(ar.name).width
      const showAlt = scale >= 0.085 && ar.h
      const candidates = [
        cfg,
        { dx: -19, dy: 0, align: 'right' },
        { dx: 19, dy: 0, align: 'left' },
        { dx: 0, dy: -22, align: 'center' },
      ]
      for (const cand of candidates) {
        const tx = u + cand.dx
        const ty = v + cand.dy
        const x0 = cand.align === 'center' ? tx - tw / 2 : cand.align === 'right' ? tx - tw : tx
        const x1 = x0 + tw
        const y0 = ty - 7
        const y1 = ty + (showAlt ? 17 : 7)
        if (canPlace(x0, y0, x1, y1)) {
          c.textAlign = cand.align
          c.lineWidth = 4
          c.strokeStyle = 'rgba(10, 24, 42, 0.92)'
          c.strokeText(ar.name, tx, ty)
          c.fillStyle = '#ffffff'
          c.fillText(ar.name, tx, ty)
          if (showAlt) {
            c.font = '600 10.5px Barlow, sans-serif'
            c.lineWidth = 3
            const altTxt = formatAlt(ar.h)
            c.strokeText(altTxt, tx, ty + 12)
            c.fillStyle = '#bdd5ee'
            c.fillText(altTxt, tx, ty + 12)
          }
          reserve(x0, y0, x1, y1)
          break
        }
      }
    }
    c.restore()

    // Chalet names at medium zoom
    if (scale >= 0.145 || (tab === 'huts' && scale >= 0.1)) {
      c.save()
      c.font = '600 11px Barlow, sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      for (const ht of a.huts) {
        if (pin && distance(ht.p, pin.p) < 12) continue
        if (activeLabeledPt && distance(ht.p, activeLabeledPt) < 12) continue
        const [u, v] = project(ht.p)
        const tw = c.measureText(ht.name).width
        const x0 = u - tw / 2,
          y0 = v - 17,
          x1 = u + tw / 2,
          y1 = v - 5
        if (canPlace(x0, y0, x1, y1)) {
          c.lineWidth = 3.2
          c.strokeStyle = 'rgba(10, 24, 42, 0.9)'
          c.strokeText(ht.name, u, v - 11)
          c.fillStyle = '#ffe1a6'
          c.fillText(ht.name, u, v - 11)
          reserve(x0, y0, x1, y1)
        }
      }
      c.restore()
    }

    // Priority 5: Classic numbered piste difficulty shields & lift names at close zoom
    if (scale >= 0.18) {
      c.save()
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      for (const r of a.runs) {
        if (r.name === 'Link' || r.len < 220) continue
        if (filteringRuns && r.diff !== diffFilter) continue
        const label = r.name.length <= 7 ? r.name : null
        if (!label) continue
        const mid = at(r, r.len * 0.5)
        const [u, v] = project(mid)
        c.font = '700 10px Barlow, sans-serif'
        const tw = Math.max(12, c.measureText(label).width)
        const pw = tw + 10
        const ph = 16
        const x0 = u - pw / 2,
          y0 = v - ph / 2
        if (canPlace(x0, y0, x0 + pw, y0 + ph)) {
          drawRoundedRect(c, x0, y0, pw, ph, 8)
          c.fillStyle = colors[r.diff]
          c.fill()
          c.strokeStyle = r.diff === 3 ? '#b8d2ef' : 'rgba(8, 23, 40, 0.85)'
          c.lineWidth = 1.2
          c.stroke()
          c.fillStyle = r.diff === 0 || r.diff === 4 ? '#081728' : '#ffffff'
          c.fillText(label, u, v + 0.5)
          reserve(x0, y0, x0 + pw, y0 + ph)
        }
      }

      if (scale >= 0.21) {
        c.font = '600 10.5px Barlow, sans-serif'
        for (const l of a.lifts) {
          if (l.len < 300) continue
          const mid = at(l, l.len * 0.5)
          const [u, v] = project(mid)
          const tw = c.measureText(l.name).width
          const x0 = u - tw / 2,
            y0 = v - 14,
            x1 = u + tw / 2,
            y1 = v - 2
          if (canPlace(x0, y0, x1, y1)) {
            c.lineWidth = 3
            c.strokeStyle = 'rgba(10, 24, 42, 0.92)'
            c.strokeText(l.name, u, v - 8)
            c.fillStyle = '#e7f2ff'
            c.fillText(l.name, u, v - 8)
            reserve(x0, y0, x1, y1)
          }
        }
      }
      c.restore()
    }
  }

  if (compact && pos?.traffic) {
    const [u, v] = project(pos.traffic.p)
    c.save()
    c.beginPath()
    c.arc(u, v, 7, 0, 2 * Math.PI)
    c.fillStyle = '#ffce54'
    c.fill()
    c.strokeStyle = '#12273c'
    c.lineWidth = 3
    c.stroke()
    c.restore()
  }

  // 12. Player Position Arrow (always on top, exact -pos.rot orientation)
  if (pos?.p) {
    const [u, v] = project(pos.p)
    c.save()
    c.beginPath()
    c.arc(u, v, compact ? 22 : 16, 0, Math.PI * 2)
    c.fillStyle = 'rgba(255, 91, 30, 0.22)'
    c.fill()

    c.translate(u, v)
    c.rotate(-(pos.rot || 0))
    const s = compact ? 1 : 0.76
    c.beginPath()
    c.moveTo(0, 18 * s)
    c.lineTo(-11 * s, -12 * s)
    c.lineTo(0, -7 * s)
    c.lineTo(11 * s, -12 * s)
    c.closePath()
    c.fillStyle = '#ff5b1e'
    c.strokeStyle = '#ffffff'
    c.lineWidth = compact ? 3 : 2.3
    c.stroke()
    c.fill()
    c.restore()

    if (!compact && scale < 0.09) {
      c.save()
      c.font = '700 10px Barlow, sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      drawRoundedRect(c, u - 16, v + 14, 32, 16, 4)
      c.fillStyle = 'rgba(255, 87, 34, 0.92)'
      c.fill()
      c.fillStyle = '#ffffff'
      c.fillText('YOU', u, v + 22.5)
      c.restore()
    }
  }
}

let radarCanvas = null,
  radarCtx = null,
  radarBtn = null
const lastRadar = {
  x: NaN,
  z: NaN,
  rot: NaN,
  route: null,
  s: NaN,
  pinX: NaN,
  pinZ: NaN,
  w: -1,
  h: -1,
  reliefReady: false,
  traffic: false,
}
const pinRouteCache = {
  atlas: null,
  pinX: NaN,
  pinZ: NaN,
  fromX: NaN,
  fromZ: NaN,
  route: null,
}
relief.onload = () => {
  lastRadar.w = -1
}

export function drawRadar(a, pos) {
  if (!relief.src) relief.src = './relief.webp'
  ensurePrepared(a)
  if (!radarCanvas || !radarCanvas.isConnected) {
    radarCanvas = document.querySelector('#radar canvas')
    radarCtx = radarCanvas ? radarCanvas.getContext('2d') : null
    radarBtn = document.querySelector('#radar')
    lastRadar.w = -1
  }
  if (!radarCanvas || !radarCtx || !pos?.p) return
  const pin = normalizePin(pos.pin)
  if (radarBtn) radarBtn.classList.toggle('has-pin', Boolean(pin))
  const px = pos.p[0],
    pz = pos.p[1]
  const rot = pos.rot || 0
  const s = pos.s || 0
  const pinX = pin ? pin.p[0] : NaN
  const pinZ = pin ? pin.p[1] : NaN
  const samePin =
    (Number.isNaN(pinX) && Number.isNaN(lastRadar.pinX)) ||
    (pinX === lastRadar.pinX && pinZ === lastRadar.pinZ)
  const reliefReady = Boolean(relief.naturalWidth)
  const w = radarCanvas.width,
    h = radarCanvas.height
  if (
    w === lastRadar.w &&
    h === lastRadar.h &&
    reliefReady === lastRadar.reliefReady &&
    !pos.traffic && !lastRadar.traffic &&
    pos.route === lastRadar.route &&
    samePin &&
    Math.abs(px - lastRadar.x) < 1.0 &&
    Math.abs(pz - lastRadar.z) < 1.0 &&
    Math.abs(rot - lastRadar.rot) < 0.015 &&
    Math.abs(s - lastRadar.s) < 1.5
  ) {
    return
  }
  lastRadar.x = px
  lastRadar.z = pz
  lastRadar.rot = rot
  lastRadar.route = pos.route
  lastRadar.s = s
  lastRadar.pinX = pinX
  lastRadar.pinZ = pinZ
  lastRadar.w = w
  lastRadar.h = h
  lastRadar.reliefReady = reliefReady
  lastRadar.traffic = !!pos.traffic

  let pinRoute = null
  if (pin) {
    const pinSame =
      pinRouteCache.atlas === a &&
      pinRouteCache.pinX === pinX &&
      pinRouteCache.pinZ === pinZ &&
      Math.hypot(px - pinRouteCache.fromX, pz - pinRouteCache.fromZ) <= 15
    if (pinSame) {
      pinRoute = pinRouteCache.route
    } else {
      pinRoute = planRoute(a, pos.p, pin.p)
      pinRouteCache.atlas = a
      pinRouteCache.pinX = pinX
      pinRouteCache.pinZ = pinZ
      pinRouteCache.fromX = px
      pinRouteCache.fromZ = pz
      pinRouteCache.route = pinRoute
    }
  } else {
    pinRouteCache.route = null
    pinRouteCache.pinX = NaN
  }

  paint(radarCtx, a, px, pz, 0.49, {
    pos,
    pin,
    pinRoute,
    compact: true,
    w,
    h,
  })
}

export function openMap(panel, a, pos, { icon, refresh, primary }) {
  // The directory can also select outside landmarks. Only actual doors
  // participate in interiors, service counters and pedestrian simulation.
  const doors =
    a.doors ??
    SESTRIERE_PARTNER_SHOPS.map((d) => ({
      ...d,
      p: d.wall,
      area: 0,
      kind: 'shop',
      destination: 'pilot' + d.partner,
    }))
  a = { ...a, doors: [...doors, ...squarePlaces] }
  ensurePrepared(a)
  // Both halves of Standard share a name. Label the park only in the map
  // so waypoints, route planning and ride history keep the atlas names.
  const park = parkRun(a.runs, parkSite.run)
  const box = parkRun(a.runs, boxSite.run)
  function mapName(tab, item) {
    const name = displayName(tab, item)
    if (tab === 'runs' && item === park) return name + ' · Snowpark'
    if (tab === 'runs' && item === box) return name + ' · Beginner box'
    return name
  }
  const hasPos = Boolean(pos && validPoint(pos.p))
  const pin = hasPos ? normalizePin(pos.pin) : null
  const guide = document.createElement('button')
  guide.type = 'button'
  guide.className = 'village-link'
  guide.innerHTML = icon('home') + 'Village guide'
  panel.querySelector('.close').before(guide)

  panel.querySelector('p').outerHTML = `<section class="atlas">
    <aside class="atlas-side">
      <nav role="tablist" aria-label="Map categories">${Object.entries(sections)
        .filter(([key]) => a[key])
        .map(
          ([key, label]) =>
            `<button type="button" role="tab" data-tab="${key}">${label}<span class="tab-n">${a[key].length}</span></button>`,
        )
        .join('')}</nav>
      <div class="atlas-tools">
        <div class="search-wrap">
          ${SEARCH_SVG}
          <input type="search" placeholder="Search name, piste or base…" aria-label="Search map" autocomplete="off">
          <button type="button" class="search-clear" aria-label="Clear search" hidden>${icon('x')}</button>
        </div>
        <div class="atlas-filters"></div>
      </div>
      <div class="list" role="listbox" aria-label="Map places"></div>
      <div id="jump"></div>
    </aside>
    <div class="chart">
      <canvas></canvas>
      <div class="pin-hud" hidden></div>
      <div class="zoom">
        <button type="button" data-zoom="in" title="Zoom in (+)" aria-label="Zoom in">${icon('plus')}</button>
        <button type="button" data-zoom="out" title="Zoom out (−)" aria-label="Zoom out">${icon('minus')}</button>
        <button type="button" data-zoom="fit" title="Full resort overview (0)" aria-label="Full resort overview">${icon('compass')}</button>
        <button type="button" data-zoom="me" title="${hasPos ? 'Center on me' : 'Reset view'}" aria-label="${hasPos ? 'Center on me' : 'Reset view'}">${icon('locate-fixed')}</button>
      </div>
      <div class="map-tip" hidden></div>
      <div class="chart-foot">
        <div class="legend" aria-label="Map key">
          <span class="lg"><i style="background:#4ed797"></i>Green</span>
          <span class="lg"><i style="background:#329afe"></i>Blue</span>
          <span class="lg"><i style="background:#ff525c"></i>Red</span>
          <span class="lg"><i class="lg-blk"></i>Black</span>
          <span class="lg"><i class="lg-lift"></i>Lift</span>
          <span class="lg"><i style="background:#ffc267"></i>Chalet</span>
        </div>
        <div class="scale-bar" aria-hidden="true"><span></span><b></b></div>
      </div>
      <div class="source">Game map · <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a> · <a href="./data.html" target="_blank">Terrain &amp; sources</a></div>
    </div>
  </section>`
  refresh()

  const $ = (q) => panel.querySelector(q)
  const canvas = $('canvas')
  const ctx = canvas.getContext('2d')
  const chart = $('.chart')
  const input = $('input')
  const clearBtn = $('.search-clear')
  const filtersEl = $('.atlas-filters')
  const listEl = $('.list')
  const jumpEl = $('#jump')
  const pinHud = $('.pin-hud')
  const tipEl = $('.map-tip')
  const scaleSpan = $('.scale-bar span')
  const scaleLabel = $('.scale-bar b')

  let tab = 'areas'
  let selected = -1
  let diffFilter = null
  let sortNearest = false
  let hovered = null
  let probe = null
  let cx = -5700
  let cz = -800
  let scale
  let animFrame = 0
  let drag = null
  let pinch = null
  let moved = false
  const pointers = new Map()
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  function getPinRoute() {
    return hasPos && pin ? planRoute(a, pos.p, pin.p) : null
  }

  function updateScaleBar(s) {
    if (!s || !scaleSpan || !scaleLabel) return
    const steps = [50, 100, 200, 500, 1000, 2000, 5000, 10000]
    let chosen = steps[0]
    for (const st of steps) {
      chosen = st
      if (st * s >= 56) break
    }
    const px = Math.max(26, Math.min(130, Math.round(chosen * s)))
    scaleSpan.style.width = px + 'px'
    scaleLabel.textContent = chosen >= 1000 ? chosen / 1000 + ' km' : chosen + ' m'
  }

  function draw() {
    if (!panel.open) return
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const bw = Math.round(w * dpr)
    const bh = Math.round(h * dpr)
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw
      canvas.height = bh
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    scale ??= Math.min(w / 22500, h / 16800)
    const active = selected >= 0 ? a[tab][selected] : null
    const pinRoute = getPinRoute()
    paint(ctx, a, cx, cz, scale, {
      active,
      hovered: hovered?.item || null,
      pos: hasPos ? pos : null,
      pin,
      pinRoute,
      compact: false,
      tab,
      diffFilter,
      w,
      h,
    })
    if (probe && active && tab === 'runs') {
      const x = (probe[0] - cx) * scale + w / 2,
        y = (probe[1] - cz) * scale + h / 2
      ctx.beginPath()
      ctx.arc(x, y, 6, 0, Math.PI * 2)
      ctx.lineWidth = 3
      ctx.strokeStyle = PIN_DARK
      ctx.stroke()
      ctx.fillStyle = PIN_COLOR
      ctx.fill()
    }
    updateScaleBar(scale)
  }

  function stopAnim() {
    if (animFrame) {
      cancelAnimationFrame(animFrame)
      animFrame = 0
    }
  }

  function flyTo(tx, tz, tScale) {
    stopAnim()
    const clampedScale = Math.min(4, Math.max(0.015, tScale))
    if (reducedMotion || !scale) {
      cx = tx
      cz = tz
      scale = clampedScale
      draw()
      return
    }
    const sx = cx,
      sz = cz,
      ls0 = Math.log(scale),
      ls1 = Math.log(clampedScale)
    const t0 = performance.now()
    const dur = 240
    function step(now) {
      const p = Math.min(1, (now - t0) / dur)
      const e = 1 - (1 - p) ** 3
      cx = sx + (tx - sx) * e
      cz = sz + (tz - sz) * e
      scale = Math.exp(ls0 + (ls1 - ls0) * e)
      draw()
      if (p < 1 && panel.open) animFrame = requestAnimationFrame(step)
      else animFrame = 0
    }
    animFrame = requestAnimationFrame(step)
  }

  function fitOverview() {
    const w = canvas.clientWidth || 800
    const h = canvas.clientHeight || 500
    flyTo(-5700, -800, Math.min(w / 22500, h / 16800))
  }

  function framePoints(pts, maxScale = 0.36, pad = 780) {
    const w = canvas.clientWidth || 800
    const h = canvas.clientHeight || 500
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity
    for (const [px, pz] of pts) {
      if (px < minX) minX = px
      if (px > maxX) maxX = px
      if (pz < minZ) minZ = pz
      if (pz > maxZ) maxZ = pz
    }
    const tx = (minX + maxX) / 2
    const tz = (minZ + maxZ) / 2
    const ts = Math.min(w / (maxX - minX + pad), h / (maxZ - minZ + pad), maxScale)
    flyTo(tx, tz, ts)
  }

  function recenter() {
    if (hasPos) flyTo(pos.p[0], pos.p[1], 0.24)
    else fitOverview()
  }

  function renderPinHud() {
    if (!hasPos || !pin) {
      pinHud.hidden = true
      pinHud.innerHTML = ''
      return
    }
    const pr = getPinRoute()
    const distTxt = formatDist(pr ? pr.totalDist : distance(pos.p, pin.p))
    const via = pr?.steps?.length
      ? pr.steps.slice(0, 3).join(' → ') + (pr.steps.length > 3 ? ' → …' : '')
      : 'Direct route'
    pinHud.hidden = false
    pinHud.innerHTML = `<button type="button" class="pin-hud-go" title="Show route on map">
        ${icon('map-pin')}
        <span class="pin-hud-text">
          <span class="pin-hud-name">${esc(pin.name)}</span>
          <span class="pin-hud-sub">${esc(distTxt + ' · ' + via)}</span>
        </span>
      </button>
      <button type="button" class="pin-hud-clear" data-act="unpin" title="Remove waypoint" aria-label="Remove waypoint">${icon('x')}</button>`
    refresh()
    pinHud.querySelector('.pin-hud-go').onclick = () => {
      const pts = [pos.p, pin.p]
      if (pr?.segments) for (const seg of pr.segments) for (const q of seg.points) pts.push(q)
      framePoints(pts, 0.34, 900)
    }
  }

  function renderFilters() {
    const parts = []
    if (hasPos) {
      parts.push(
        `<button type="button" class="chip chip-sort${sortNearest ? ' active' : ''}" data-sort="nearest">${icon('locate-fixed')}Nearest</button>`,
      )
    }
    if (tab === 'runs') {
      parts.push(
        `<button type="button" class="chip${diffFilter === null ? ' active' : ''}" data-diff="all">All</button>`,
      )
      for (let d = 0; d < shortTypes.length; d++) {
        parts.push(
          `<button type="button" class="chip${diffFilter === d ? ' active' : ''}" data-diff="${d}"><i class="chip-dot${d === 3 ? ' is-black' : ''}"${d === 3 ? '' : ` style="background:${colors[d]}"`}></i>${shortTypes[d]}</button>`,
        )
      }
    }
    filtersEl.innerHTML = parts.join('')
  }

  function itemSubtitle(k, r) {
    const areaName = k === 'areas' ? '' : a.areas[r.area]?.name
    const kind = k === 'runs' ? types[r.diff] : k === 'lifts' ? prettyType(r.type) : placeType(r)
    const alt = formatAlt(r.h)
    const len = r.len ? formatDist(r.len) : ''
    return [areaName, kind, alt, len].filter(Boolean).join(' · ')
  }

  function renderJump(filteredCount) {
    guide.dataset.act = 'villages'
    probe = null
    if (selected < 0 || !a[tab][selected]) {
      const total = a[tab].length
      const countText =
        filteredCount === total
          ? `${total} ${sections[tab]}`
          : `${filteredCount} of ${total} ${sections[tab]}`
      jumpEl.innerHTML = `<div class="jump-idle"><span class="mini">${esc(countText)}</span><span class="jump-hint">Select map or list</span></div>`
      return
    }

    const r = a[tab][selected]
    const name = mapName(tab, r)
    const d = hasPos ? itemDist(tab, r, pos.p) : null
    const pinnedHere = hasPos && isItemPinned(tab, r, pin)
    const leadIcon =
      tab === 'runs'
        ? `<b class="dot${r.diff === 3 ? ' dot-black' : ''}" style="background:${colors[r.diff]}"></b>`
        : icon(tabIcons[tab])
    const meta = [
      tab === 'areas' ? '' : a.areas[r.area]?.name,
      tab === 'runs' ? types[r.diff] : tab === 'lifts' ? prettyType(r.type) : placeType(r),
      r.len ? formatDist(r.len) : '',
      d !== null ? formatDist(d) + ' away' : '',
    ]
      .filter(Boolean)
      .join(' · ')

    if (tab === 'areas') guide.dataset.act = 'villages:' + selected
    const travelBtn = primary(
      r.outdoor ? 'Go here' : travelLabels[tab],
      'travel:' + (r.destination ?? tab + selected),
    )
    const pinBtn = hasPos
      ? pinnedHere
        ? `<button type="button" class="pin-btn is-active" data-act="unpin" title="Remove waypoint"><span>${icon('map-pin')}Unpin</span></button>`
        : `<button type="button" class="pin-btn" data-act="pin:${r.destination ?? tab + selected}" title="Set waypoint on map & radar"><span>${icon('map-pin')}Pin</span></button>`
      : ''

    jumpEl.innerHTML = `<div class="jump-card">
      <div class="jump-head">
        ${leadIcon}
        <span class="jump-title">${esc(name)}</span>
        ${r.h ? `<span class="jump-alt">${esc(formatAlt(r.h))}</span>` : ''}
        <button type="button" class="jump-close" aria-label="Clear selection" title="Clear selection">${icon('x')}</button>
      </div>
      ${meta ? `<div class="jump-meta">${esc(meta)}</div>` : ''}
      ${tab === 'runs' ? profile(r) : ''}
      <div class="jump-actions${hasPos ? ' has-pin-action' : ''}">${travelBtn}${pinBtn}</div>
    </div>`

    const chart = jumpEl.querySelector('.piste-profile')
    if (chart)
      inspectProfile(chart, r, (p) => {
        probe = p
        draw()
      })
    jumpEl.querySelector('.jump-close').onclick = (event) => {
      const previous = selected
      selected = -1
      list()
      const back = listEl.querySelector('[data-index="' + previous + '"]')
      if (back) {
        listEl.querySelector('[tabindex="0"]').tabIndex = -1
        back.tabIndex = 0
        back.scrollIntoView({ block: 'nearest' })
        if (!event.detail) back.focus({ preventScroll: true })
      }
      draw()
    }
  }

  function list() {
    const rawQuery = input.value
    const query = rawQuery.trim().toLowerCase()
    clearBtn.hidden = !rawQuery.length

    panel.querySelectorAll('nav button').forEach((b) => {
      const isAct = b.dataset.tab === tab
      b.classList.toggle('active', isAct)
      b.setAttribute('aria-selected', isAct ? 'true' : 'false')
    })

    renderFilters()

    let filtered = a[tab]
      .map((item, i) => ({
        item,
        i,
        d: hasPos ? itemDist(tab, item, pos.p) : null,
      }))
      .filter(({ item: r }) => {
        if (tab === 'runs' && diffFilter !== null && r.diff !== diffFilter) return false
        if (!query) return true
        const hay = [
          r.name,
          r.address || '',
          r.service === 'market' ? 'Supermarket Piazza Fraiteve' : '',
          mapName(tab, r),
          places[r.kind] || '',
          a.areas[r.area]?.name || '',
          types[r.diff] || '',
          shortTypes[r.diff] || '',
          r.type?.replaceAll('_', ' ') || '',
        ]
          .join(' ')
          .toLowerCase()
        return hay.includes(query)
      })

    if (sortNearest && hasPos) {
      filtered.sort((u, v) => (u.d ?? Infinity) - (v.d ?? Infinity))
    }

    if (query)
      filtered.sort(
        (u, v) => Number(v.item.name?.toLowerCase() === query) - Number(u.item.name?.toLowerCase() === query),
      )
    if (filtered.length) {
      listEl.innerHTML = filtered
        .map(({ item: r, i, d }) => {
          const isAct = i === selected
          const isPin = hasPos && isItemPinned(tab, r, pin)
          const lead =
            tab === 'runs'
              ? `<b class="dot${r.diff === 3 ? ' dot-black' : ''}" style="background:${colors[r.diff]}"></b>`
              : icon(tabIcons[tab])
          return `<button type="button" role="option" tabindex="-1" aria-selected="${isAct ? 'true' : 'false'}" data-index="${i}" class="${isAct ? 'active' : ''}${isPin ? ' is-pinned' : ''}">
            ${lead}
            <span class="item-body">
              <span class="item-title"><span class="item-name">${esc(mapName(tab, r))}</span>${isPin ? `<span class="pin-tag" title="Pinned waypoint">${icon('map-pin')}</span>` : ''}</span>
              <small>${esc(itemSubtitle(tab, r))}</small>
            </span>
            ${d !== null ? `<span class="item-dist">${esc(formatDist(d))}</span>` : ''}
          </button>`
        })
        .join('')
    } else {
      listEl.innerHTML = `<div class="list-empty"><p>No matching ${sections[tab].toLowerCase()}</p><button type="button" class="list-reset">Reset search & filters</button></div>`
      listEl.querySelector('.list-reset').onclick = () => {
        input.value = ''
        diffFilter = null
        list()
        draw()
      }
    }

    // The listbox is one tab stop even with all 459 pistes visible.
    const entry = listEl.querySelector('.active') || listEl.querySelector('[role="option"]')
    if (entry) entry.tabIndex = 0
    renderJump(filtered.length)
    refresh()
  }

  function choose(k, i, animate = true) {
    selected = i
    tab = k
    if (k === 'runs' && diffFilter !== null && a.runs[i]?.diff !== diffFilter) {
      diffFilter = null
    }
    const q = a[k][i].p
    const pts = Array.isArray(q[0]) ? q : [q]
    if (animate && k === 'doors' && a[k][i].area === 0) framePoints(pts, 1.45, 300)
    else if (animate) framePoints(pts, 0.36, 780)
    else {
      const w = canvas.clientWidth || 800
      const h = canvas.clientHeight || 500
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity
      for (const [px, pz] of pts) {
        if (px < minX) minX = px
        if (px > maxX) maxX = px
        if (pz < minZ) minZ = pz
        if (pz > maxZ) maxZ = pz
      }
      cx = (minX + maxX) / 2
      cz = (minZ + maxZ) / 2
      scale = Math.min(w / (maxX - minX + 780), h / (maxZ - minZ + 780), 0.36)
      draw()
    }
    list()
    listEl.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }

  function hitTest(ox, oy, hitPx) {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h || !scale) return null
    const p = [cx + (ox - w / 2) / scale, cz + (oy - h / 2) / scale]
    let bestD = hitPx / scale
    let pick = null
    const order = [...new Set([tab, 'areas', 'huts', 'lifts', 'runs'])]
    for (const k of order) {
      const isPointCat = k === 'areas' || k === 'huts' || k === 'doors'
      a[k].forEach((item, i) => {
        if (k === 'runs' && tab === 'runs' && diffFilter !== null && item.diff !== diffFilter) return
        const dd = Array.isArray(item.p[0]) ? nearest(item, p).d : distance(item.p, p)
        // Slight bias toward point features (chalets/bases) sitting directly over trails
        const scoreD = isPointCat ? dd * 0.78 : dd
        if (dd < hitPx / scale && scoreD < bestD) {
          bestD = scoreD
          pick = { k, i, item }
        }
      })
    }
    return pick
  }

  function hideTip() {
    if (!tipEl.hidden) tipEl.hidden = true
    if (hovered) {
      hovered = null
      canvas.classList.remove('is-hovering')
      draw()
    }
  }

  function showTip(pick, ox, oy) {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const name = mapName(pick.k, pick.item)
    const d = hasPos ? itemDist(pick.k, pick.item, pos.p) : null
    const sub = [
      pick.k === 'runs'
        ? types[pick.item.diff]
        : pick.k === 'lifts'
          ? prettyType(pick.item.type)
          : sections[pick.k].slice(0, -1),
      formatAlt(pick.item.h),
      d !== null ? formatDist(d) : '',
    ]
      .filter(Boolean)
      .join(' · ')
    tipEl.innerHTML = `<strong>${esc(name)}</strong><span>${esc(sub)}</span>`
    tipEl.hidden = false
    const tx = Math.max(96, Math.min(w - 96, ox))
    const ty = Math.max(54, Math.min(h - 14, oy))
    tipEl.style.left = tx + 'px'
    tipEl.style.top = ty + 'px'
  }

  input.oninput = () => {
    selected = -1
    list()
    draw()
  }

  clearBtn.onclick = () => {
    input.value = ''
    selected = -1
    list()
    draw()
    input.focus()
  }

  $('nav').onclick = (e) => {
    const btn = e.target.closest('[data-tab]')
    if (!btn) return
    tab = btn.dataset.tab
    selected = -1
    diffFilter = null
    input.value = ''
    list()
    draw()
    listEl.scrollTop = 0
  }

  filtersEl.onclick = (e) => {
    const sortBtn = e.target.closest('[data-sort]')
    if (sortBtn) {
      sortNearest = !sortNearest
      list()
      return
    }
    const diffBtn = e.target.closest('[data-diff]')
    if (diffBtn) {
      const val = diffBtn.dataset.diff
      const next = val === 'all' ? null : +val
      diffFilter = diffFilter === next ? null : next
      selected = -1
      list()
      draw()
      listEl.scrollTop = 0
    }
  }

  listEl.onclick = (e) => {
    const b = e.target.closest('button[data-index]')
    if (!b) return
    choose(tab, +b.dataset.index)
    if (!e.detail) jumpEl.querySelector('.primary')?.focus()
  }
  listEl.onkeydown = (event) => {
    const current = event.target.closest('[role="option"]')
    if (!current) return
    let target
    switch (event.key) {
      case 'ArrowDown':
        target = current.nextElementSibling
        break
      case 'ArrowUp':
        target = current.previousElementSibling
        break
      case 'Home':
        target = listEl.firstElementChild
        break
      case 'End':
        target = listEl.lastElementChild
        break
      default:
        return
    }
    event.preventDefault()
    if (!target) return
    current.tabIndex = -1
    target.tabIndex = 0
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: 'nearest' })
  }

  panel.querySelectorAll('.zoom button').forEach((b) => {
    b.onclick = () => {
      const kind = b.dataset.zoom
      if (kind === 'fit') return fitOverview()
      if (kind === 'me') return recenter()
      flyTo(cx, cz, scale * (kind === 'in' ? 1.65 : 0.6))
    }
  })

  canvas.onwheel = (e) => {
    e.preventDefault()
    stopAnim()
    hideTip()
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const old = scale
    scale = Math.min(4, Math.max(0.015, scale * Math.exp(-e.deltaY * 0.0018)))
    cx += (e.offsetX - w / 2) * (1 / old - 1 / scale)
    cz += (e.offsetY - h / 2) * (1 / old - 1 / scale)
    draw()
  }

  canvas.ondblclick = (e) => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    const wx = cx + (e.offsetX - w / 2) / scale
    const wz = cz + (e.offsetY - h / 2) / scale
    const nextScale = Math.min(4, scale * 1.85)
    const tx = wx - (e.offsetX - w / 2) / nextScale
    const tz = wz - (e.offsetY - h / 2) / nextScale
    flyTo(tx, tz, nextScale)
  }

  function pointerCoords(e) {
    const r = canvas.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }

  canvas.onpointerdown = (e) => {
    stopAnim()
    hideTip()
    canvas.setPointerCapture(e.pointerId)
    const pt = pointerCoords(e)
    pointers.set(e.pointerId, pt)
    if (pointers.size === 1) {
      drag = { x: pt[0], y: pt[1], cx, cz, type: e.pointerType }
      pinch = null
      moved = false
    } else if (pointers.size === 2) {
      const [p1, p2] = [...pointers.values()]
      pinch = {
        dist: Math.max(10, distance(p1, p2)),
        midX: (p1[0] + p2[0]) / 2,
        midY: (p1[1] + p2[1]) / 2,
        cx,
        cz,
        scale,
      }
      drag = null
      moved = true
    }
  }

  canvas.onpointermove = (e) => {
    const pt = pointerCoords(e)
    if (pointers.has(e.pointerId)) {
      pointers.set(e.pointerId, pt)
      if (pointers.size === 2 && pinch) {
        const [p1, p2] = [...pointers.values()]
        const distNow = Math.max(10, distance(p1, p2))
        const midX = (p1[0] + p2[0]) / 2
        const midY = (p1[1] + p2[1]) / 2
        const w = canvas.clientWidth
        const h = canvas.clientHeight
        const nextScale = Math.min(4, Math.max(0.015, pinch.scale * (distNow / pinch.dist)))
        const worldX = pinch.cx + (pinch.midX - w / 2) / pinch.scale
        const worldZ = pinch.cz + (pinch.midY - h / 2) / pinch.scale
        scale = nextScale
        cx = worldX - (midX - w / 2) / nextScale
        cz = worldZ - (midY - h / 2) / nextScale
        draw()
        return
      }
      if (drag && pointers.size === 1) {
        if (Math.hypot(pt[0] - drag.x, pt[1] - drag.y) > 5) moved = true
        cx = drag.cx - (pt[0] - drag.x) / scale
        cz = drag.cz - (pt[1] - drag.y) / scale
        draw()
        return
      }
    } else if (e.pointerType === 'mouse') {
      const pick = hitTest(pt[0], pt[1], 14)
      if (pick) {
        const changed = !hovered || hovered.item !== pick.item
        hovered = pick
        canvas.classList.add('is-hovering')
        showTip(pick, pt[0], pt[1])
        if (changed) draw()
      } else {
        hideTip()
      }
    }
  }

  function finishPointer(e) {
    const pt = pointerCoords(e)
    const wasSingleTap =
      pointers.size === 1 && drag && !moved && Math.hypot(pt[0] - drag.x, pt[1] - drag.y) < 6
    const pType = drag?.type || e.pointerType
    pointers.delete(e.pointerId)
    if (wasSingleTap) {
      const pick = hitTest(pt[0], pt[1], pType === 'touch' ? 24 : 15)
      if (pick) {
        input.value = ''
        choose(pick.k, pick.i)
      }
    }
    if (pointers.size === 1) {
      const [rem] = [...pointers.values()]
      drag = { x: rem[0], y: rem[1], cx, cz, type: e.pointerType }
      pinch = null
    } else if (pointers.size === 0) {
      drag = null
      pinch = null
    }
  }

  canvas.onpointerup = finishPointer
  canvas.onpointercancel = finishPointer
  canvas.onpointerleave = hideTip

  function onKeyDown(e) {
    if (!panel.open || e.target.matches('input,select,textarea')) return
    if (e.key === '+' || e.key === '=') {
      e.preventDefault()
      flyTo(cx, cz, scale * 1.55)
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault()
      flyTo(cx, cz, scale * 0.65)
    } else if (e.key === '0') {
      e.preventDefault()
      fitOverview()
    }
  }

  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('resize', draw)
  const resizeObs = typeof ResizeObserver === 'function' ? new ResizeObserver(draw) : null
  resizeObs?.observe(chart)

  if (!relief.src) relief.src = './relief.webp'
  relief.onload = draw
  if (!surveyedDistricts()) {
    loadTowns().then(() => {
      if (chart.isConnected) draw()
    }).catch(() => {}) // The original atlas remains usable offline.
  }

  renderPinHud()
  list()
  draw()

  return () => {
    stopAnim()
    relief.onload = null
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('resize', draw)
    resizeObs?.disconnect()
  }
}
