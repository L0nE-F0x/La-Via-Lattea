/// <reference types="vite/client" />
import './street-guide.css'
import { centreLine } from './sestriere-centre.js'
import { villageDrives } from './village-drives.js'
import { streets as sestriere, viaFraiteve } from './town-survey.js'

// x points east and z south, in the same local metres as the piste atlas.
let streets
async function load() {
  if (!streets) {
    const res = await fetch('/streets.json')
    if (!res.ok) throw Error('Street map unavailable')
    streets = await res.json()
  }
  return streets
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const names = [
  'sestriere',
  'borgata',
  'pragelato',
  'sauze',
  'jouvenceaux',
  'sansicario',
  'cesana',
  'claviere',
  'montgenevre',
]
const files = new Set(Object.keys(import.meta.glob('/public/towns/*.json')).map((s) => s.split('/').at(-1)))

function actions(i) {
  const buttons = [
    [i ? 'tour' + i : 'upper', 'Drive to parking'],
    [i ? 'streets' + i : 'motor', 'Start at the bays'],
    ...(!i
      ? [
          ['aisle', 'Drive through Kandahar'],
          ['kandahar', 'Park by Surf Shoppe'],
          ['centre0', 'Walk in Piazza Fraiteve'],
        ]
      : []),
    ['areas' + i, 'Walk here'],
  ]
  return buttons
    .map(
      ([key, title], i) =>
        `<button class="${i ? 'trip-alt' : 'trip-go'}" data-act="travel:${key}">${title} →</button>`,
    )
    .join('')
}

export async function streetGuide(root, player, data) {
  try {
    const places = await load()
    if (!root.isConnected) return
    root.innerHTML = `<div class="guideTools">
      <label class="guideBase"><span>Base</span><select name="village"></select></label>
      <div data-filters></div></div>
      <div data-district></div>
      <div class="guideDestinations" data-visit></div>
      <div class="trip-links guideLinks">
        <button data-act="villages" data-village>Village guide →</button>
        <a target="_blank" rel="noopener noreferrer" data-google>Google Maps ↗</a>
      </div>
      <small class="street-sources">
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>
        <span data-credit></span> · <a href="/data.html" target="_blank" rel="noopener">Data &amp; licences</a>
      </small>`
    const select = root.querySelector('select')
    const panel = root.querySelector('[data-district]')
    const controls = root.querySelector('[data-filters]')
    const credit = root.querySelector('[data-credit]')
    for (const [i, place] of places.entries()) select.add(new Option(place.name, String(i)))
    if (player)
      select.selectedIndex = places.reduce(
        (i, row, j) => (dist(row.p, player) < dist(places[i].p, player) ? j : i),
        0,
      )
    let current, map
    select.onchange = async () => {
      current?.abort()
      current = new AbortController()
      const { signal } = current
      map?.stop()
      map = null
      panel.textContent = 'Loading streets…'
      controls.replaceChildren()
      credit.textContent = ''
      const i = select.selectedIndex,
        place = places[i]
      root.querySelector('[data-village]').dataset.act = 'villages:' + i
      root.querySelector('[data-google]').href =
        'https://www.google.com/maps/search/?api=1&query=' +
        encodeURIComponent(
          [44.96 - place.p[1] / 111130, 6.88 + place.p[0] / 78900].map((n) => n.toFixed(5)).join(','),
        )
      root.querySelector('[data-visit]').innerHTML = actions(i)
      const file = names[i] + '.json'
      let missing = false
      if (files.has(file)) {
        try {
          const [resp, tool] = await Promise.all([
            fetch('./towns/' + file, { signal }),
            import('./street-explorer.js'),
          ])
          if (!resp.ok) throw Error('Missing street guide')
          const town = await resp.json()
          if (!root.isConnected || signal.aborted) return
          if (town.id !== names[i] || town.area !== i) throw Error('Street guide changed')
          map = tool.explore(panel, controls, town, place, player)
          credit.textContent = [
            town.sources.piemonte && 'Regione Piemonte',
            town.sources.agea && '© AGEA',
            town.sources.ign && 'IGN',
            town.sources.anncsu && 'ANNCSU',
          ]
            .filter(Boolean)
            .map((s) => ' · ' + s)
            .join('')
          return
        } catch (error) {
          if (signal.aborted) return
          controls.replaceChildren()
          missing = true
        }
      }
      try {
        const a = await data()
        if (signal.aborted || !root.isConnected) return
        panel.innerHTML = `<div class="trip-grid street-layout"><canvas width="1080" height="1080"></canvas><div>
        <div class="trip-kicker">Western Alps · 9 bases</div>
        <div class="street-key">▤ Streets &amp; buildings<br>┄ Tracks &amp; paths<br><b>●</b> Village centre <i>●</i> Rider<br><span style="color:#ffcc69">▶ Town drive</span> · P Parking</div>
        <small>${missing ? 'Detailed survey unavailable. Showing the original atlas. ' : ''}North is up. Gold marks playable streets. Parking is simulated for the game.</small></div></div>`
        credit.innerHTML =
          ' · <a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> · <a href="https://openmaptiles.org/" target="_blank" rel="noopener">© OpenMapTiles</a>'
        const canvas = panel.querySelector('canvas')
        canvas.setAttribute('aria-label', place.name + ' street map')
        draw(canvas, place, a, player, i)
      } catch {
        if (!signal.aborted)
          panel.textContent = 'Unable to load the map. You can still choose a starting point.'
      }
    }
    select.onchange()
  } catch {
    root.textContent = 'Unable to load streets. Try again when connected.'
  }
}
function draw(canvas, place, a, player, index) {
  const ctx = canvas.getContext('2d')
  const [x, z] = place.p
  ctx.setTransform(1080 / 1280, 0, 0, 1080 / 1280, 540, 540)
  ctx.fillStyle = '#203f59'
  ctx.fillRect(-640, -640, 1280, 1280)
  ctx.fillStyle = '#426580'
  for (const [u, v, w, d, r] of a.houses) {
    if (Math.max(Math.abs(u - x), Math.abs(v - z)) > 700) continue
    ctx.save()
    ctx.translate(u - x, v - z)
    ctx.rotate(-r)
    ctx.fillRect(-w / 2, -d / 2, w, d)
    ctx.restore()
  }
  for (const building of a.quarter) {
    ctx.beginPath()
    for (const [u, v] of building.p) ctx.lineTo(u - x, v - z)
    ctx.fill()
  }
  function path(pts) {
    ctx.beginPath()
    pts.forEach(([u, v], i) => (i ? ctx.lineTo(u, v) : ctx.moveTo(u, v)))
    ctx.stroke()
  }
  ctx.lineJoin = ctx.lineCap = 'round'
  place.layers.forEach((lines, i) => {
    ctx.setLineDash(i ? [] : [6, 10])
    ctx.lineWidth = [2.5, 5, 10][i]
    ctx.strokeStyle = ['#7ea9ba', '#b4cedc', '#fff'][i]
    lines.forEach(path)
  })
  ctx.setLineDash([])
  const district = villageDrives[index]
  const lanes = district?.lanes ?? [
    ...sestriere,
    ...centreLine,
    { p: viaFraiteve.nodes.map(([, x, z]) => [x, z]) },
  ]
  for (const [color, width] of [
    ['#122d42', 21],
    ['#ffca5f', 12],
  ]) {
    ctx.strokeStyle = color
    ctx.lineWidth = width
    for (const lane of lanes) path(lane.p.map(([u, v]) => [u - x, v - z]))
  }
  ctx.strokeStyle = '#102840'
  ctx.lineWidth = 8
  ctx.font = '600 37px Barlow, sans-serif'
  ctx.textAlign = 'center'
  const taken = [
    [0, 0, 42],
    [-480, 570, 160],
  ]
  function pin(u, v, color, r) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(u, v, r, 0, 2 * Math.PI)
    ctx.stroke()
    ctx.fill()
  }
  const [sx, sz] = district?.entry ?? [-155, 152]
  pin(sx - x, sz - z, '#ffca5f', 31)
  ctx.fillStyle = '#102840'
  ctx.fillText('▶', sx - x + 2, sz - z + 12)
  taken.push([sx - x, sz - z, 46])
  pin(0, 0, '#ff7740', 24)
  const [px, pz] = district?.lot ?? [-84, 429]
  pin(px - x, pz - z, '#176797', 33)
  ctx.fillStyle = '#fff'
  ctx.fillText('P', px - x, pz - z + 13)
  taken.push([px - x, pz - z, 50])
  if (player) {
    const u = player[0] - x,
      v = player[1] - z
    pin(u, v, '#67f4e5', 16)
    taken.push([u, v, 28])
  }
  ctx.fillStyle = '#fff'
  for (const [label, u, v] of place.labels) {
    const span = ctx.measureText(label).width / 2 + 16
    if (
      Math.abs(u) + span > 630 ||
      Math.abs(v) > 590 ||
      taken.some(([i, j, s]) => Math.abs(i - u) < s + span && Math.abs(j - v) < 60)
    )
      continue
    taken.push([u, v, span])
    ctx.strokeText(label, u, v + 12)
    ctx.fillText(label, u, v + 12)
  }
  ctx.fillStyle = '#102840'
  ctx.fillRect(-635, 533, 286, 95)
  ctx.fillStyle = '#fff'
  ctx.fillRect(-592, 599, 200, 6)
  ctx.fillText('200 m', -492, 588)
}
