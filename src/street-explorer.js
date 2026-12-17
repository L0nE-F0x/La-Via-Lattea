import { categories, streetsIndex, matches, distanceFrom } from './street-index.js'
import { streetMap } from './street-map.js'

const svg = (d) =>
  `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const lens = svg('<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>')
const centre = svg(
  '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/>',
)
const expand = svg('<path d="M3 8V3h5m8 0h5v5m0 8v5h-5m-8 0H3v-5"/>')
const control = (k, name, mark) =>
  `<button data-zoom="${k}" title="${name}" aria-label="${name}" type="button">${mark}</button>`
const magnify =
  control('in', 'Zoom in', '+') +
  control('out', 'Zoom out', '−') +
  control('home', 'Return to centre', centre) +
  control('all', 'Whole village', expand)
const bySource = (q) => {
  if (q.links?.length) {
    try {
      const url = new URL(q.links[0])
      if (url.protocol === 'https:') return url.href
    } catch {}
  }
  for (const id of Object.keys(q.source)) {
    const m = /^([nwr])(\d+)v\d+$/.exec(id)
    if (m) return 'https://www.openstreetmap.org/' + { n: 'node', w: 'way', r: 'relation' }[m[1]] + '/' + m[2]
  }
  return './data.html'
}

export function explore(panel, controls, town, base, player) {
  const { entries, bounds } = streetsIndex(town)
  controls.innerHTML = `<label class="streetSearch">${lens}<input type="search" autocomplete="off" spellcheck="false" aria-label="Search village" placeholder="Find a hotel, shop or street"></label>
  <select name="category" aria-label="Show places by type"><option value="">All places</option></select>`
  const search = controls.querySelector('input')
  const groups = controls.querySelector('select')
  for (const key of categories) if (entries.some((p) => p.category === key)) groups.add(new Option(key, key))

  panel.innerHTML = `<div class="streetExplorer">
    <div class="guideStage">
      <canvas tabindex="0" aria-describedby="street-help"></canvas>
      <div class="guideNorth" aria-hidden="true">N<svg viewBox="0 0 16 18" width="16" height="18"><path d="M8 0 1 17 8 14 15 17Z" fill="#fff"/><path d="M8 0V14L15 17Z" fill="#7eb2c9"/></svg></div>
      <div class="guideZoom">${magnify}</div>
      <div class="guideScale"><span data-distance></span></div>
      <div class="guideKey"><span>Town drive</span><span>Paths</span><span>Game bays</span></div>
    </div>
    <div class="guideRail">
      <section class="placeDetail" aria-live="polite" aria-atomic="true"></section>
      <div class="resultCount"><span></span><button type="button">Clear</button></div>
      <div class="guideResults" role="group" aria-label="Map results"></div>
    </div>
  </div>
  <small id="street-help">Drag or use the arrow keys to move. Pinch or use + and − to zoom. Names can change. Real locations and playable game services are separate.</small>`
  const canvas = panel.querySelector('canvas')
  canvas.setAttribute('aria-label', town.name + ' street map')
  const rail = panel.querySelector('.guideResults')
  const title = panel.querySelector('.resultCount span')
  const clear = panel.querySelector('.resultCount button')
  const detail = panel.querySelector('.placeDetail')

  let items = [],
    active = null
  const map = streetMap(canvas, town, base, player, bounds, (q) => choose(q, true))
  const basePoint =
    player &&
    player[0] >= bounds[0] &&
    player[0] <= bounds[2] &&
    player[1] >= bounds[1] &&
    player[1] <= bounds[3]
      ? player
      : base.p
  function describe(q) {
    if (!q) {
      const { coverage } = town
      detail.innerHTML = `<div class="trip-kicker">Town survey</div>
       <strong></strong><small></small>`
      detail.querySelector('strong').textContent = town.name
      detail.querySelector('small').textContent =
        coverage.models.toLocaleString('en-GB') +
        ' buildings · ' +
        coverage.businesses +
        ' business locations. Select a marker or search the directory.'
      return
    }
    detail.innerHTML = `<div class="placeType"><span></span><a target="_blank" rel="noopener noreferrer">Source ↗</a></div>
      <strong></strong><span class="guideAddress"></span><small></small>`
    detail.querySelector('.placeType span').textContent = q.type
    detail.querySelector('.placeType span').style.color = q.color
    detail.querySelector('strong').textContent = q.name
    const source = detail.querySelector('a')
    source.href = bySource(q)
    source.title = 'Source · ' + Object.values(q.source)[0]
    const address = detail.querySelector('.guideAddress')
    address.textContent = q.address || (typeof q.gameLabel === 'string' ? q.gameLabel : '')
    detail.querySelector('small').textContent = q.note
    if (q.destination) {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.act = 'travel:' + q.destination
      button.className = 'guideWalk'
      button.textContent = q.partner ? 'Go to game entrance →' : 'Walk nearby →'
      detail.append(button)
    }
  }
  function choose(q, scroll = false, move = true) {
    active = q
    for (const btn of rail.querySelectorAll('[aria-current]')) btn.removeAttribute('aria-current')
    if (active) {
      const btn = rail.querySelector('[data-place="' + active.index + '"]')
      if (btn) {
        btn.setAttribute('aria-current', 'true')
        if (scroll) rail.scrollTop = Math.max(0, btn.offsetTop - rail.clientHeight * 0.38)
      }
    }
    describe(active)
    clear.hidden = !(active || groups.value || search.value)
    map.focus(active, items, move, !!(search.value.trim() || groups.value))
  }
  function list() {
    items = matches(entries, search.value, groups.value, basePoint)
    title.textContent = items.length + (items.length === 1 ? ' result' : ' results')
    const fragment = document.createDocumentFragment()
    for (const q of items) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.dataset.place = q.index
      btn.innerHTML =
        '<i aria-hidden="true"></i><span><b></b><small></small></span><span class="guideMore" aria-hidden="true">›</span>'
      btn.querySelector('i').style.background = q.color
      btn.querySelector('b').textContent = q.name
      const d = Math.round(distanceFrom(basePoint, q.p))
      const location =
        q.address ||
        (d < 1000 ? d + ' m' : (d / 1000).toFixed(1) + ' km') +
          (basePoint === player ? ' from you' : ' from centre')
      btn.querySelector('small').textContent = q.type + ' · ' + location
      fragment.append(btn)
    }
    if (!items.length) {
      const no = document.createElement('p')
      no.textContent = 'No matching places. Try a street name or clear the filters.'
      fragment.append(no)
    }
    rail.replaceChildren(fragment)
    rail.scrollTop = 0
    const best = search.value.trim() || items.length === 1 ? items[0] : null
    choose(best ?? null)
    if (!best && (!groups.value || !items.length)) map.home()
  }
  rail.onclick = (e) => {
    const btn = e.target.closest('[data-place]')
    if (btn) choose(entries[Number(btn.dataset.place)])
  }
  rail.onkeydown = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const next = e.key === 'ArrowDown' ? e.target.nextElementSibling : e.target.previousElementSibling
      if (next) {
        next.focus()
        choose(entries[Number(next.dataset.place)])
      } else if (e.key === 'ArrowUp') search.focus()
    }
  }
  function reset() {
    search.value = groups.value = ''
    list()
  }
  clear.onclick = reset
  groups.onchange = list
  search.oninput = list
  search.onkeydown = (e) => {
    if (e.key === 'Escape' && search.value) {
      e.preventDefault()
      e.stopPropagation()
      reset()
    } else if ((e.key === 'ArrowDown' || e.key === 'Enter') && items.length && !e.isComposing) {
      e.preventDefault()
      choose(items[0])
      if (e.key === 'ArrowDown') rail.querySelector('button').focus()
      else search.blur()
    }
  }
  list()
  return map
}
