import { distance, nearest, at } from './routes.js'
const relief = new Image()
const colors = ['#4ed797', '#329afe', '#ff525c', '#171d2c', '#f59f43']
const types = ['Beginner', 'Blue', 'Red', 'Black', 'Itinerary']
const sections = { areas: 'Bases', lifts: 'Lifts', runs: 'Pistes', huts: 'Chalets' }
const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
function paint(c, a, x, z, scale, active, pos, compact = false) {
  const { width: w, height: h } = c.canvas
  c.fillStyle = '#162d43'
  c.fillRect(0, 0, w, h)
  const project = ([X, Z]) => [(X - x) * scale + w / 2, (Z - z) * scale + h / 2]
  if (relief.naturalWidth) c.drawImage(relief, ...project([-32768, -24576]), 49152 * scale, 49152 * scale)
  c.fillStyle = '#07172854'
  c.fillRect(0, 0, w, h)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  function path(p, col, size) {
    c.strokeStyle = col
    c.lineWidth = size
    c.beginPath()
    for (const q of p) c.lineTo(...project(q))
    c.stroke()
  }
  function dot(p, col, r) {
    c.fillStyle = col
    c.beginPath()
    c.arc(...project(p), r, 0, 7)
    c.fill()
  }
  c.setLineDash([8, 6])
  for (const p of a.border) path(p, '#ffffff95', 1.6)
  c.setLineDash([])
  path(a.road, '#ebd1a6', compact ? 4 : 2)
  const size = compact ? 6 : Math.min(5, 1.3 + scale * 7)
  for (const r of a.runs) path(r.p, colors[r.diff], size)
  for (const l of a.lifts) {
    path(l.p, '#e7f2ff', compact ? 3 : 1.35)
    dot(l.p[0], 'white', size)
    dot(l.p.at(-1), 'white', size)
  }
  if (compact || scale > 0.11) for (const h of a.huts) dot(h.p, '#ffc267', compact ? 5 : 3)
  if (active) {
    if (Array.isArray(active.p[0])) {
      path(active.p, 'white', 7)
      path(active.p, '#ff641f', 4)
      dot(active.p[0], '#ff641f', 8)
    } else dot(active.p, '#ff641f', 9)
  }
  if (!compact) {
    c.font = '700 14px Barlow'
    c.textAlign = 'center'
    c.lineWidth = 4
    c.strokeStyle = '#102138'
    for (const l of a.areas) {
      let [u, v] = project(l.p)
      c.fillStyle = '#fff'
      c.strokeText(l.name, u, v - 9)
      c.fillText(l.name, u, v - 9)
      dot(l.p, '#fff', 3)
    }
  }
  if (compact && pos?.route) {
    const pts = Array.from({ length: 36 }, (_, i) => at(pos.route, pos.s + i * 9))
    path(pts, '#fff', 11)
    path(pts, '#ff5b1e', 6)
  }
  if (pos) {
    const [u, v] = project(pos.p)
    c.save()
    c.translate(u, v)
    c.rotate(-pos.rot)
    c.beginPath()
    c.moveTo(0, 18)
    c.lineTo(-11, -12)
    c.lineTo(0, -7)
    c.lineTo(11, -12)
    c.closePath()
    c.fillStyle = '#ff5b1e'
    c.strokeStyle = '#fff'
    c.lineWidth = 3
    c.stroke()
    c.fill()
    c.restore()
  }
}
export function drawRadar(a, pos) {
  if (!relief.src) relief.src = './relief.png'
  const c = document.querySelector('#radar canvas').getContext('2d')
  paint(c, a, ...pos.p, 0.49, null, pos, true)
}
export function openMap(panel, a, pos, { icon, refresh, primary }) {
  panel.querySelector('p').outerHTML = `<section class="atlas"><aside>
 <nav>${Object.entries(sections)
   .map(([key, v]) => `<button data-tab="${key}">${v}</button>`)
   .join('')}</nav>
 <input type="search" placeholder="Search by name or number" aria-label="Search map">
 <div class="list"></div><div id="jump"></div></aside>
 <div class="chart"><canvas></canvas>
 <div class="zoom"><button title="Zoom in">${icon('plus')}</button><button title="Zoom out">${icon('minus')}</button><button title="Recenter">${icon('locate-fixed')}</button></div>
 <div class="source">Game map · <a href="https://www.openstreetmap.org/copyright" target="_blank">© OpenStreetMap contributors</a> · Copernicus DEM</div></div></section>`
  refresh()
  const $ = (q) => panel.querySelector(q),
    canvas = $('canvas'),
    ctx = canvas.getContext('2d')
  let tab = 'areas',
    selected = -1,
    cx = -5700,
    cz = -800,
    scale,
    drag
  function draw() {
    if (!panel.open) return
    canvas.width = canvas.clientWidth
    canvas.height = canvas.clientHeight
    scale ??= Math.min(canvas.width / 24300, canvas.height / 17500)
    paint(ctx, a, cx, cz, scale, a[tab][selected], pos)
  }
  function reset() {
    cx = pos?.p[0] ?? -5700
    cz = pos?.p[1] ?? -800
    scale = pos ? 0.23 : undefined
    draw()
  }
  function list() {
    const query = $('input').value.toLowerCase()
    panel.querySelectorAll('nav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab))
    const filtered = a[tab]
      .map((item, i) => ({ item, i }))
      .filter(({ item: r }) => (r.name + ' ' + (a.areas[r.area]?.name || '')).toLowerCase().includes(query))
    $('.list').innerHTML =
      filtered
        .map(
          ({ item: r, i }) =>
            `<button data-index="${i}" class="${i === selected ? 'active' : ''}">${tab === 'runs' ? `<b class="dot" style="background:${colors[r.diff]}"></b>` : icon({ areas: 'mountain-snow', huts: 'utensils', lifts: 'cable-car' }[tab])}<span>${esc(r.name === 'Link' ? 'Connecting trail' : r.name)}<small>${esc([a.areas[r.area]?.name, types[r.diff] || r.type?.replaceAll('_', ' '), r.h && r.h + ' m'].filter(Boolean).join(' · '))}</small></span></button>`,
        )
        .join('') || '<p>No matches</p>'
    $('#jump').innerHTML =
      selected >= 0
        ? primary(
            { areas: 'Visit base', lifts: 'Go to lift', runs: 'Ride piste', huts: 'Visit chalet' }[tab],
            'travel:' + tab + selected,
          )
        : `<span class="mini">${filtered.length} ${sections[tab]}</span>`
    refresh()
  }
  function choose(k, i) {
    selected = i
    tab = k
    const q = a[k][i].p,
      p = Array.isArray(q[0]) ? q : [q]
    const bounds = (j) => [Math.min(...p.map((r) => r[j])), Math.max(...p.map((r) => r[j]))]
    const [l, r] = bounds(0),
      [t, b] = bounds(1)
    cx = (l + r) / 2
    cz = (t + b) / 2
    scale = Math.min(canvas.width / (r - l + 780), canvas.height / (b - t + 780), 0.36)
    list()
    draw()
    $('.list .active')?.scrollIntoView({ block: 'nearest' })
  }
  $('input').oninput = () => {
    selected = -1
    list()
    draw()
  }
  $('nav').onclick = (e) => {
    if (e.target.dataset.tab) {
      tab = e.target.dataset.tab
      selected = -1
      $('input').value = ''
      list()
      draw()
      $('.list').scrollTop = 0
    }
  }
  $('.list').onclick = (e) => {
    const b = e.target.closest('button')
    if (b) choose(tab, +b.dataset.index)
  }
  panel.querySelectorAll('.zoom button').forEach(
    (b, i) =>
      (b.onclick = () => {
        if (i === 2) return reset()
        scale = Math.min(4, Math.max(0.015, scale * (i ? 0.6 : 1.6)))
        draw()
      }),
  )
  canvas.onwheel = (e) => {
    e.preventDefault()
    const old = scale
    scale = Math.min(4, Math.max(0.015, scale * Math.exp(-e.deltaY * 0.002)))
    cx += (e.offsetX - canvas.width / 2) * (1 / old - 1 / scale)
    cz += (e.offsetY - canvas.height / 2) * (1 / old - 1 / scale)
    draw()
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    drag = [e.offsetX, e.offsetY, cx, cz]
  }
  canvas.onpointermove = (e) => {
    if (!drag) return
    cx = drag[2] - (e.offsetX - drag[0]) / scale
    cz = drag[3] - (e.offsetY - drag[1]) / scale
    draw()
  }
  canvas.onpointerup = (e) => {
    if (!drag) return
    if (distance(drag, [e.offsetX, e.offsetY]) < 5) {
      const p = [cx + (e.offsetX - canvas.width / 2) / scale, cz + (e.offsetY - canvas.height / 2) / scale]
      let d = 14 / scale,
        pick
      for (const k of new Set([tab, 'lifts', 'runs', 'areas', 'huts']))
        a[k].forEach((l, i) => {
          const dd = Array.isArray(l.p[0]) ? nearest(l, p).d : distance(l.p, p)
          if (dd < d) {
            d = dd
            pick = [k, i]
          }
        })
      if (pick) {
        $('input').value = ''
        choose(...pick)
      }
    }
    drag = null
  }
  if (!relief.src) relief.src = './relief.png'
  relief.onload = draw
  list()
  draw()
  window.addEventListener('resize', draw)
  return () => {
    relief.onload = null
    window.removeEventListener('resize', draw)
  }
}
