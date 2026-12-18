// Canvas paths are in the atlas metre grid. Project the paths once per draw,
// then switch back to CSS pixels for signs, pins and collision-free labels.
import { villageDrives } from './village-drives.js'
import { streets, viaFraiteve } from './town-survey.js'
import { centreLine, promenade } from './sestriere-centre.js'
import { distanceFrom, wayLines } from './street-index.js'

const city = [...streets, ...centreLine, { p: viaFraiteve.nodes.map(([, x, z]) => [x, z]) }]
const foot = new Set(['steps', 'footway', 'path', 'pedestrian', 'bridleway', 'cycleway', 'track'])
const navy = '#0b2034',
  gold = '#ffce64',
  ivory = '#f2f9ff'
const limit = (a, b, v) => Math.max(a, Math.min(b, v))

function path(lines, closed = false) {
  const route = new Path2D()
  for (const p of lines) {
    if (!p?.length) continue
    route.moveTo(p[0][0], p[0][1])
    for (let j = 1; j < p.length; j++) route.lineTo(p[j][0], p[j][1])
    if (closed) route.closePath()
  }
  return route
}

function geometry(data) {
  const water = path((data.water ?? []).flatMap(w => w.rings), true)
  const blocks = new Path2D(),
    garages = new Path2D(),
    sports = new Path2D(),
    stations = new Path2D()
  for (const hill of data.jumpHills ?? []) sports.addPath(path([hill.strip], true))
  for (const site of data.sports ?? []) sports.addPath(path(site.court, true))
  for (const b of data.buildings) {
    if (!b.model && !b.station) continue
    const layer = b.station ? stations : ['garage', 'terrace'].includes(b.model?.finish) ? garages : blocks
    for (const poly of b.modelPolygons ?? b.polygons) layer.addPath(path(poly, true))
  }
  const route = villageDrives[data.area]
  const lanes = path((route?.lanes ?? city).map((l) => l.p))
  const drive = route?.entry ?? [-155, 152],
    parking = route?.lot ?? [-84, 429]
  const asphalt = new Path2D(),
    lot = new Path2D(),
    squares = new Path2D(),
    paths = new Path2D()
  const main = new Path2D(),
    ways = new Path2D(),
    osm = new Path2D()
  for (const r of data.ways) {
    if (r.grade === 'tunnel') continue
    if (r.rings) {
      const layer =
        r.kind === 'parking' ? lot : ['square', 'courtyard', 'trail'].includes(r.kind) ? squares : asphalt
      layer.addPath(path(r.rings, true))
    } else if (Array.isArray(r.p?.[0])) {
      const layer = foot.has(r.kind)
        ? paths
        : r.kind === 'road'
          ? ways
          : ['primary', 'secondary'].includes(r.kind)
            ? main
            : osm
      layer.addPath(path(wayLines(r)))
    }
  }
  for (const court of data.forecourts ?? []) squares.addPath(path(court.rings, true))
  return {
    water,
    blocks,
    garages,
    sports,
    stations,
    lanes,
    drive,
    parking,
    asphalt,
    lot,
    squares,
    paths,
    main,
    ways,
    osm,
    tour: data.area ? null : path([promenade]),
  }
}

function shape(c, p, fill, line, w) {
  if (fill) {
    c.fillStyle = fill
    c.fill(p, 'evenodd')
  }
  if (line) {
    c.strokeStyle = line
    c.lineWidth = w
    c.stroke(p)
  }
}

function fittedText(c, name, width) {
  if (c.measureText(name).width <= width) return name
  let s = name
  while (s && c.measureText(s + '…').width > width) s = s.slice(0, -1)
  return s + '…'
}

function plan(c, shapes, selected, scale) {
  const pixel = 1 / scale
  const line = (p, col, w) => shape(c, p, null, col, w)
  const min = (n, w = 1.5) => Math.max(n, w * pixel)
  c.lineJoin = c.lineCap = 'round'
  shape(c, shapes.water, '#12658f', '#49accc', 0.75 * pixel)
  shape(c, shapes.asphalt, '#627f92')
  shape(c, shapes.squares, '#42716f')
  shape(c, shapes.sports, '#166d8d', '#72c8d7', 0.85 * pixel)
  shape(c, shapes.lot, '#3e6185', '#80aadb', 0.58 * pixel)
  line(shapes.osm, '#688698', min(3.2))
  line(shapes.ways, '#829aaa', min(2.03, 1.37))
  line(shapes.main, '#a1b5c1', min(4.35, 2.14))
  c.setLineDash([3.1 * pixel, 3.46 * pixel])
  line(shapes.paths, '#a3c2c8', 1.1 * pixel)
  c.setLineDash([])
  line(shapes.lanes, navy, min(6, 4.39))
  line(shapes.lanes, gold, min(3.62, 2.58))
  if (shapes.tour) {
    c.setLineDash([4 * pixel, 2.5 * pixel])
    line(shapes.tour, '#76ffce', 1.75 * pixel)
    c.setLineDash([])
  }
  shape(c, shapes.garages, '#1d394f', '#637c8e', 0.6 * pixel)
  c.save()
  c.translate(1.9 * pixel, 2.1 * pixel)
  shape(c, shapes.blocks, '#0b20398a')
  c.restore()
  shape(c, shapes.blocks, '#163047', '#728fa1', 0.81 * pixel)
  shape(c, shapes.stations, '#295a6f', '#a7eaff', pixel)
  if (selected?.polys)
    for (const poly of selected.polys) shape(c, path(poly, true), '#bc6440', '#ffc89a', 1.6 * pixel)
  if (selected?.paths?.length) {
    const lineOnly = selected.kind === 'street'
    shape(c, path(selected.paths, !lineOnly), lineOnly ? null : '#d68250a8', '#ffe5a1', min(1.44, 3.2))
  }
}

function lettering(c, size) {
  c.font = '600 ' + size + 'px Barlow, sans-serif'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.lineJoin = 'round'
}

function tags(c, w, h, k, at, shapes, results, active, player, home, filtered) {
  const placed = [],
    hits = []
  const taken = [
    [w - 58, 0, w, 185],
    [0, h - 48, 140, h],
    [0, 0, 46, 60],
  ]
  if (w >= 480) taken.push([w - 295, h - 46, w, h])
  const fits = (x, y, a, b) => {
    if (x - a < 4 || x + a > w - 4 || y - b < 4 || y + b > h - 4) return false
    if (taken.some(([l, t, r, d]) => x + a > l && x - a < r && y + b > t && y - b < d)) return false
    taken.push([x - a, y - b, x + a, y + b])
    return true
  }
  function pin(x, y, color, r, edge = navy) {
    c.fillStyle = color
    c.strokeStyle = edge
    c.lineWidth = r > 6 ? 2.4 : 1.6
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
    c.fill()
    c.stroke()
  }
  function tag(x, y, text, color = ivory, radius = 0) {
    const half = c.measureText(text).width / 2 + 4
    for (const [a, b] of [
      [x, y - radius - 12],
      [x, y + radius + 12],
      [x + radius + half + 4, y],
      [x - radius - half - 4, y],
    ]) {
      if (!fits(a, b, half, 9)) continue
      c.strokeStyle = navy
      c.lineWidth = 3.7
      c.strokeText(text, a, b)
      c.fillStyle = color
      c.fillText(text, a, b)
      return
    }
  }
  if (active) {
    const [x, y] = at(active.p)
    if (x > -8 && x < w + 8 && y > -8 && y < h + 8) {
      lettering(c, 14)
      const v = y < 50 ? y + 32 : Math.min(y - 30, h - 65)
      const left = v < 76 ? 47 : 5
      const right = w - (v < 201 ? 58 : 5)
      const name = fittedText(c, active.name, Math.min(w * 0.72, right - left - 25))
      const a = 0.5 * c.measureText(name).width + 12
      const u = limit(left + a, right - a, x)
      taken.push([u - a - 3, v - 18, u + a + 3, v + 18], [x - 14, y - 14, x + 14, y + 14])
      c.beginPath()
      c.roundRect(u - a, v - 14, 2 * a, 28, 6)
      c.fillStyle = navy
      c.fill()
      c.strokeStyle = '#ff9366'
      c.lineWidth = 1.5
      c.stroke()
      c.fillStyle = ivory
      c.fillText(name, u, v)
      pin(x, y, '#ff7136', 7.4, ivory)
      hits.push({ x, y, q: active })
    }
  }

  for (const [p, title, bg, fg] of [
    [shapes.parking, 'P', '#215c92', ivory],
    [shapes.drive, '▶', gold, navy],
  ]) {
    const [x, y] = at(p)
    if (!fits(x, y, 12, 12)) continue
    pin(x, y, bg, 10.6)
    lettering(c, 13)
    c.fillStyle = fg
    c.fillText(title, x + (title === 'P' ? 0 : 0.8), y)
  }
  if (player) {
    const [x, y] = at(player)
    if (x >= 0 && x < w && y >= 0 && y < h) {
      taken.push([x - 10, y - 10, x + 10, y + 10])
      pin(x, y, '#54efe2', 6.65, ivory)
    }
  }
  lettering(c, k < 0.85 ? 11.7 : 12.7)
  const eligible = results.filter((q) => q !== active && q.kind !== 'street' && (filtered || !q.anonymous))
  // Treat close pairs as a single hit area until the player zooms. Results
  // in the list remain reachable even for several tenants at one address.
  for (const q of eligible) {
    const [x, y] = at(q.p)
    if (x < 3 || y < 3 || x > w - 4 || y > h - 3) continue
    const radius = q.partner ? 5.9 : filtered ? 5.2 : 4.03
    if (!fits(x, y, radius + 1, radius + 1)) continue
    hits.push({ q, x, y })
    pin(x, y, q.color, radius)
    if (
      !q.anonymous &&
      placed.length < (filtered ? 15 : 10) &&
      (filtered || k > 0.47 || q.individual || q.partner)
    )
      placed.push([x, y, fittedText(c, q.name, Math.min(164, w * 0.4)), q.color, radius])
  }
  for (const args of placed) tag(...args)
  if (k >= 0.62 || (results.length && results.every((q) => q.kind === 'street'))) {
    lettering(c, 11.7)
    for (const q of results) {
      if (q.kind !== 'street' || q === active || q.length * k < 35) continue
      const [x, y] = at(q.p)
      if (!fits(x, y, 0.5 * c.measureText(q.name).width + 8, 9)) continue
      c.strokeStyle = '#16293bdc'
      c.fillStyle = '#d0e6f6'
      c.lineWidth = 3.2
      c.strokeText(q.name, x, y)
      c.fillText(q.name, x, y)
      hits.push({ x, y, q, half: c.measureText(q.name).width / 2 })
    }
  }
  const [hx, hy] = at(home)
  if (!active && !filtered && fits(hx, hy, 5, 5)) pin(hx, hy, '#ff844e', 4)
  return hits
}

export function streetMap(canvas, town, base, player, bounds, select) {
  const c = canvas.getContext('2d')
  const shapes = geometry(town)
  const [l, t, r, b] = bounds
  const grid = canvas.parentElement
  const scaleBar = grid.querySelector('[data-distance]')
  let w = 0,
    h = 0,
    k = 1,
    centre = base.p,
    active = null,
    results = [],
    hits = [],
    frame = 0
  const at = ([x, z]) => [(x - centre[0]) * k + w / 2, (z - centre[1]) * k + h / 2]
  const locate = (p) => [(p[0] - w / 2) / k + centre[0], (p[1] - h / 2) / k + centre[1]]
  const minScale = () => Math.min(w / (r - l + 90), h / (b - t + 90)) * 0.84
  const sizeFor = (width, height) => limit(minScale(), 6.4, Math.min(w / width, h / height))
  const constrain = () => {
    centre = [limit(l - 16, r + 16, centre[0]), limit(t - 16, b + 16, centre[1])]
  }
  function draw() {
    frame = 0
    if (!canvas.isConnected || !w || !h) return
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
    }
    c.setTransform(ratio, 0, 0, ratio, 0, 0)
    c.fillStyle = '#2c4d63'
    c.fillRect(0, 0, w, h)
    c.save()
    c.translate(w / 2, h / 2)
    c.scale(k, k)
    c.translate(-centre[0], -centre[1])
    plan(c, shapes, active, k)
    c.restore()
    hits = tags(c, w, h, k, at, shapes, results, active, player, base.p, filtered)
    const metres = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1000].filter((n) => n * k < 108).at(-1) ?? 1
    scaleBar.style.width = Math.round(metres * k) + 'px'
    scaleBar.textContent = metres === 1000 ? '1 km' : metres + ' m'
  }
  function refresh() {
    constrain()
    if (!frame) frame = requestAnimationFrame(draw)
  }
  function home(all = false) {
    const local = player && player[0] >= l && player[0] <= r && player[1] >= t && player[1] <= b
    centre = all ? [(l + r) / 2, (t + b) / 2] : local ? player : town.area ? base.p : [-32, 283]
    k = all ? sizeFor(r - l + 70, b - t + 70) : sizeFor(566, 484)
    refresh()
  }
  let filtered = false
  function focus(next, items, move = false, reduced = false) {
    active = next
    results = items
    filtered = reduced
    if (move && active) {
      if (active.bounds && active.paths?.length) {
        const [x, z, u, v] = active.bounds
        centre = [(x + u) / 2, (z + v) / 2]
        k = sizeFor(u - x + 76, v - z + 76)
      } else {
        centre = active.p
        k = sizeFor(167, 175)
      }
    } else if (move && filtered && items.length) {
      let x0 = Infinity,
        z0 = Infinity,
        x1 = -Infinity,
        z1 = -Infinity
      for (const q of items) {
        const [x, z, u, v] = q.bounds ?? [...q.p, ...q.p]
        x0 = Math.min(x, x0)
        z0 = Math.min(z, z0)
        x1 = Math.max(u, x1)
        z1 = Math.max(v, z1)
      }
      centre = [(x0 + x1) / 2, (z0 + z1) / 2]
      k = sizeFor((x1 - x0) * 1.15 + 110, (z1 - z0) * 1.15 + 110)
    }
    refresh()
  }
  function zoom(ratio, anchor = [w / 2, h / 2]) {
    const target = locate(anchor)
    k = limit(minScale(), 7.49, k * ratio)
    const updated = locate(anchor)
    centre = [centre[0] + target[0] - updated[0], centre[1] + target[1] - updated[1]]
    refresh()
  }
  function resize() {
    if (!grid.isConnected) return stop()
    const first = !w
    w = canvas.clientWidth
    h = canvas.clientHeight
    if (first && w && h) home()
    else refresh()
  }
  const observer = new ResizeObserver(resize)
  function stop() {
    observer.disconnect()
    if (frame) cancelAnimationFrame(frame)
  }
  observer.observe(canvas)
  resize()
  document.fonts.ready.then(refresh)
  const pointers = new Map()
  let start = null,
    moved = false
  const xy = (e) => {
    const box = canvas.getBoundingClientRect()
    return [e.clientX - box.left, e.clientY - box.top]
  }
  function pair() {
    const [a, b] = pointers.values()
    return b
      ? { centre: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], length: Math.max(2, distanceFrom(a, b)) }
      : { centre: a, length: 0 }
  }
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || pointers.size >= 2) return
    const p = xy(e)
    pointers.set(e.pointerId, p)
    canvas.setPointerCapture(e.pointerId)
    if (pointers.size === 1) {
      start = p
      moved = false
    } else moved = true
  }
  canvas.onpointermove = (e) => {
    if (!pointers.has(e.pointerId)) return
    const previous = pair()
    pointers.set(e.pointerId, xy(e))
    const now = pair()
    if (!moved && distanceFrom(now.centre, start) < 4) return
    const from = moved ? previous.centre : start
    moved = true
    centre = [centre[0] - (now.centre[0] - from[0]) / k, centre[1] - (now.centre[1] - from[1]) / k]
    if (previous.length) zoom(now.length / previous.length, now.centre)
    else refresh()
  }
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    pointers.delete(e.pointerId)
  }
  canvas.onpointerup = (e) => {
    if (!pointers.delete(e.pointerId) || moved) return
    const pos = xy(e)
    let best,
      dist = e.pointerType === 'mouse' ? 13 : 23
    for (const hit of hits) {
      const dx = Math.max(0, Math.abs(pos[0] - hit.x) - (hit.half ?? 0))
      const d = Math.hypot(dx, pos[1] - hit.y)
      if (d < dist) {
        best = hit.q
        dist = d
      }
    }
    if (best) select(best)
  }
  canvas.onwheel = (e) => {
    e.preventDefault()
    zoom(Math.exp(-limit(-0.46, 0.46, e.deltaY * (e.deltaMode ? 0.087 : 0.00296))), xy(e))
  }
  canvas.ondblclick = (e) => zoom(1.6, xy(e))
  canvas.onkeydown = (e) => {
    const step = (e.shiftKey ? 120 : 45) / k
    switch (e.key) {
      case 'ArrowLeft':
        centre = [centre[0] - step, centre[1]]
        break
      case 'ArrowRight':
        centre = [centre[0] + step, centre[1]]
        break
      case 'ArrowUp':
        centre = [centre[0], centre[1] - step]
        break
      case 'ArrowDown':
        centre = [centre[0], centre[1] + step]
        break
      case 'Home':
      case '0':
        home()
        break
      case '+':
      case '=':
        zoom(1.52)
        break
      case '-':
      case '_':
        zoom(1 / 1.52)
        break
      default:
        return
    }
    refresh()
    e.preventDefault()
    e.stopPropagation()
  }
  for (const el of grid.querySelectorAll('[data-zoom]'))
    el.onclick = () => {
      const op = el.dataset.zoom
      if (op === 'home' || op === 'all') home(op === 'all')
      else zoom(op === 'in' ? 1.54 : 1 / 1.54)
    }
  return { focus, home, stop }
}
