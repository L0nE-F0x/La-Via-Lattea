import {
  createIcons,
  ArrowRight,
  Map,
  MapPin,
  Gamepad2,
  Shirt,
  ChevronLeft,
  ChevronRight,
  Settings,
  Volume2,
  VolumeX,
  Maximize,
  Pause,
  X,
  ArrowUpRight,
  Play,
  Utensils,
  CableCar,
  Car,
  Ticket,
  Plus,
  Minus,
  LocateFixed,
  Home,
  MountainSnow,
  Check,
  Compass,
} from 'lucide'
import { openMap, drawRadar } from './map.js'
import { changeRoom, kitMarkup } from './changing-room.js'
import { normalizeKit, readKit, saveKit, riders, decks } from './rider-kit.js'
import { guideMarkup, showGuide } from './guide.js'
import { settingOptions, loadPreferences, savePreferences, validPreference } from './preferences.js'
import { sound } from './sound.js'
const icons = {
  ArrowRight,
  Map,
  MapPin,
  Gamepad2,
  Shirt,
  ChevronLeft,
  ChevronRight,
  Settings,
  Volume2,
  VolumeX,
  Maximize,
  Pause,
  X,
  ArrowUpRight,
  Play,
  Utensils,
  CableCar,
  Car,
  Ticket,
  Plus,
  Minus,
  LocateFixed,
  Home,
  MountainSnow,
  Check,
  Compass,
}
const $ = (s) => document.querySelector(s),
  panel = $('#panel')
const icon = (name) => `<i data-lucide="${name}"></i>`
const refresh = () => createIcons({ icons })
const prefs = loadPreferences()
let kit = readKit(),
  fitting,
  notice
const scenes = [
  ['02', 'Monti della Luna', 'Claviere, Italy'],
  ['04', 'Fraiteve', 'Sestriere, Italy'],
  ['12', 'Sestriere', 'Piemonte, Italy'],
  ['03', 'Pattemouche', 'Pragelato, Italy'],
]
function message(text) {
  clearTimeout(notice)
  const output = modal === 'settings' ? $('#setting-note') : $('#saved')
  output.textContent = text
  output.hidden = false
  notice = setTimeout(() => (output.hidden = true), 3500)
}
function persist() {
  if (!savePreferences(prefs)) message('Storage unavailable. Changes last until you reload.')
}
let photo = 0,
  game,
  loading = false,
  atlas,
  modal = '',
  mapCleanup
const photos = [$('#photos img')]
$('#pages').innerHTML = scenes
  .map(([, name], i) => `<button aria-label="${name}" data-act="slide:${i}"></button>`)
  .join('')
async function gallery(n) {
  const i = (n + scenes.length) % scenes.length
  photo = i
  const [file, name, area] = scenes[i]
  if (!photos[i]) {
    const el = (photos[i] = new Image())
    el.alt = ''
    el.src = '/art/' + file + '.webp'
    $('#photos').append(el)
  }
  if (!photos[i].complete || !photos[i].naturalWidth) {
    try {
      await photos[i].decode()
    } catch {
      photos[i]?.remove()
      delete photos[i]
      if (i === photo) message('Scene unavailable. Try another view.')
      return
    }
  }
  if (i !== photo) return
  photos.forEach((el, j) => el.classList.toggle('selected', i === j))
  $('.location b').textContent = name
  $('.location span').textContent = area
  for (const [j, button] of [...$('#pages').children].entries()) {
    button.classList.toggle('current', i === j)
    button.setAttribute('aria-pressed', String(i === j))
  }
}
gallery(0)
const snow = $('#flakes'),
  ctx = snow.getContext('2d')
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
let flakes
function runSnow() {
  cancelAnimationFrame(flakes)
  ctx.clearRect(0, 0, snow.width, snow.height)
  if (!reduce.matches) flakes = requestAnimationFrame(menuSnow)
}
reduce.addEventListener('change', runSnow)
const dust = Array.from({ length: 145 }, () => [Math.random(), Math.random(), Math.random() ** 2])
function menuSnow(t) {
  if ($('#home').hidden) return
  const w = innerWidth,
    h = innerHeight
  if (snow.width !== w || snow.height !== h) {
    snow.width = w
    snow.height = h
  }
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = '#fff'
  for (const [x, y, r] of dust) {
    ctx.globalAlpha = 0.28 + 0.26 * Math.sin(t * 0.001 + x * 45)
    ctx.beginPath()
    ctx.arc(
      (x * w + 30 * Math.sin(t * 0.00055 + y * 22) + w) % w,
      (y * h + t * (0.004 + 0.021 * r)) % h,
      0.6 + r * 2,
      0,
      7,
    )
    ctx.fill()
  }
  flakes = requestAnimationFrame(menuSnow)
}
runSnow()
function setAudio() {
  $('#volume').innerHTML = icon(prefs.audio ? 'volume-2' : 'volume-x')
  $('#volume').title = prefs.audio ? 'Mute sound' : 'Enable sound'
  sound.configure(prefs)
  refresh()
}
setAudio()
document.addEventListener('visibilitychange', sound.visibility)
for (const event of ['keydown', 'pointerup', 'touchend', 'pageshow'])
  addEventListener(event, sound.resume, { passive: true })
function dismiss() {
  fitting?.close()
  fitting = undefined
  mapCleanup?.()
  mapCleanup = null
  panel.close()
  modal = ''
  game?.clear()
}
function show(type, title, body) {
  dismiss()
  if (document.pointerLockElement) document.exitPointerLock()
  sound.pause()
  modal = type
  panel.className = type
  panel.innerHTML = `<div class="top"><h2>${title}</h2><button data-act="close" class="close" aria-label="Close">${icon('x')}</button></div>${body}`
  panel.showModal()
  refresh()
}
function primary(label, action) {
  return `<button class="primary" data-act="${action}"><span>${label}${icon('arrow-right')}</span></button>`
}
const row = (a, b) => `<div class="row"><span>${a}</span><div>${b}</div></div>`
let guidePage = 0,
  touchGuide = matchMedia('(pointer:coarse)').matches
function controls() {
  guidePage = 0
  show('controls', 'Controls', guideMarkup(touchGuide))
  showGuide(panel, guidePage, touchGuide)
}
function settings() {
  show(
    'settings',
    'Settings',
    Object.entries(settingOptions)
      .map(([k, v]) =>
        row(
          {
            quality: 'Graphics',
            clockRate: 'Clock speed',
            weather: 'Weather & light',
            camera: 'Camera',
            music: 'Music',
            voices: 'Spoken dialogue',
          }[k],
          `<select aria-label="${k}" name="${k}">${v.map((x) => `<option value="${x}" ${prefs[k] === x ? 'selected' : ''}>${k === 'clockRate' ? (+x ? x + '×' : 'Frozen') : x}</option>`).join('')}</select>`,
        ),
      )
      .join('') +
      row('Sound', `<button data-act="audio" class="plain">${prefs.audio ? 'On' : 'Off'}</button>`) +
      `<p class="mini">${game?.backend || 'Three.js · WebGPU / WebGL 2'}</p>` +
      '<p id="setting-note" role="status" hidden></p>' +
      primary('Done', 'close'),
  )
}

async function data() {
  return (atlas ??= fetch('./atlas.json', { signal: AbortSignal.timeout(25000) })
    .then((r) => {
      if (!r.ok) throw Error('Map unavailable')
      return r.json()
    })
    .catch((error) => {
      atlas = null
      throw error
    }))
}

const stages = {
  map: 'Opening the piste map…',
  engine: 'Starting the graphics engine…',
  renderer: 'Building the mountains…',
  terrain: 'Fitting your gear…',
  actors: 'Preparing the lifts…',
  resort: 'Setting the light…',
  frame: 'Drawing the first view…',
  ready: 'Ready',
}
function onStage(id) {
  const index = Object.keys(stages).indexOf(id)
  const bar = $('#loading progress')
  bar.value = index
  $('#loading .ascent').style.setProperty('--arrival', (100 * index) / bar.max + '%')
  $('#loading p').textContent = stages[id]
}
async function start(dest) {
  dismiss()
  // Travel returns input to the mountain, even if opening the map
  // originally moved focus from a keyboard-accessible HUD action.
  if (document.activeElement?.matches('button')) document.activeElement.blur()
  $('#saved').hidden = true
  if (!game) {
    loading = true
    document.body.classList.add('entering')
    $('#home').inert = $('#tools').inert = true
    $('#loading').hidden = false
    $('#loading h2').textContent = dest ? 'Via Lattea' : 'Sestriere'
    onStage('map')
    let timeout
    const init = async () => {
      const [engine, network] = await Promise.all([import('./game.js'), data()])
      const [, key, n] = dest?.match(/^(\D+)(\d+)$/) || []
      const item = network[key]?.[n]
      const area = key === 'areas' ? item : network.areas[item?.area ?? 0]
      $('#loading h2').textContent = area.name
      onStage('engine')
      const instance = await engine.createGame(network, prefs, {
        show,
        primary,
        icon,
        refresh,
        dismiss,
        drawRadar,
        kit,
        onStage,
        paused: () => loading || !!modal || $('#play').hidden,
      })
      await instance.go(dest || 'home')
      return instance
    }
    try {
      const deadline = new Promise((_, fail) => {
        timeout = setTimeout(() => fail(Error('Loading timed out')), 90000)
      })
      game = await Promise.race([init(), deadline])
      onStage('ready')
    } catch (err) {
      console.warn('Could not start the game', err)
      show(
        'error',
        'Unable to start',
        '<p>Check your connection and graphics acceleration, then try again.</p>' +
          primary('Reload game', 'reload'),
      )
      return
    } finally {
      clearTimeout(timeout)
      loading = false
      $('#home').inert = $('#tools').inert = false
      document.body.classList.remove('entering')
      $('#loading').hidden = true
    }
  } else await game.go(dest || 'home')
  $('#home').hidden = true
  $('#play').hidden = false
  document.body.classList.add('playing')
  window.viaLattea = { state: () => ({ ...game.snapshot(), kit: { ...kit } }) }
}
async function act(value) {
  if (!value || loading) return
  const [a, b] = value.split(':')
  if (a !== 'audio') {
    sound.unlock()
    sound.click()
  }
  switch (a) {
    case 'reload':
      location.reload()
      break
    case 'rider':
      show('rider', 'Your rider', kitMarkup(icon, primary))
      fitting = changeRoom(panel, kit, () => sound.click())
      break
    case 'save-kit': {
      if (!fitting) return
      const next = normalizeKit(fitting.draft)
      const button = panel.querySelector('[data-act="save-kit"]')
      button.disabled = true
      if (game) {
        const options = panel.querySelector('.kit-options')
        options.inert = true
        const current = () => button.isConnected && modal === 'rider'
        try {
          await game.changeRider(next, current)
        } catch {
          if (current()) {
            options.inert = false
            button.disabled = false
            const note = panel.querySelector('.kit-wait')
            note.textContent = 'Could not fit gear. Try again.'
            note.hidden = false
          }
          return
        }
        if (!current()) return
      }
      kit = next
      dismiss()
      message(
        saveKit(kit)
          ? riders[kit.rider].name + ' · ' + decks[kit.deck] + ' · Rider saved'
          : 'Rider selected for this visit. Storage unavailable.',
      )
      break
    }
    case 'guide':
    case 'device':
      if (a === 'guide') guidePage = Number(b)
      else touchGuide = b === 'touch'
      showGuide(panel, guidePage, touchGuide)
      break
    case 'next':
      gallery(photo + 1)
      break
    case 'prev':
      gallery(photo - 1)
      break
    case 'slide':
      gallery(+b)
      break
    case 'audio':
      prefs.audio = !prefs.audio
      setAudio()
      if (prefs.audio) {
        sound.unlock()
        sound.click()
      }
      if (modal === 'settings') settings()
      persist()
      break
    case 'full':
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen?.()
      break
    case 'close':
      dismiss()
      break
    case 'controls':
      controls()
      break
    case 'settings':
      settings()
      break
    case 'start':
      await start()
      break
    case 'map': {
      show('map', 'Piste map', '<p>Loading terrain…</p>')
      const current = panel.querySelector('p')
      try {
        const network = await data()
        if (modal === 'map' && current.isConnected)
          mapCleanup = openMap(panel, network, game?.position(), { icon, refresh, primary })
      } catch {
        if (modal === 'map' && current.isConnected)
          show(
            'error',
            'Map unavailable',
            '<p>Check your connection to load the piste map.</p>' + primary('Try again', 'map'),
          )
      }
      break
    }
    case 'travel':
      await start(b)
      break
    case 'pause':
      show(
        'pause',
        'Paused',
        primary('Resume', 'close') +
          [
            ['map', 'Piste map'],
            ['controls', 'Controls'],
            ['settings', 'Settings'],
            ['start', 'Return to Sestriere'],
            ['newday', 'Restart day · reset wallet & points'],
            ['title', 'Title screen'],
          ]
            .map(([k, name]) => `<div><button class="plain" data-act="${k}">${name}</button></div>`)
            .join(''),
      )
      break
    case 'title':
      sound.stopVoice()
      dismiss()
      $('#home').hidden = false
      $('#play').hidden = true
      document.body.classList.remove('playing')
      runSnow()
      break
    default:
      game?.action(a, b)
  }
}
panel.oncancel = (e) => {
  e.preventDefault()
  dismiss()
}
panel.onclick = (e) => {
  if (e.target === panel) {
    const r = panel.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss()
  }
}
panel.onchange = (e) => {
  if (modal === 'settings') {
    if (!validPreference(e.target.name, e.target.value)) return
    prefs[e.target.name] = e.target.value
    persist()
    setAudio()
    game?.configure()
  }
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-act]')
  // A pointer click on the HUD shouldn't leave Space bound to that
  // button after a dialog closes. Tab users keep their focus.
  if (e.detail && button?.matches('#tools button, #play button')) button.blur()
  act(button?.dataset.act)
})
addEventListener('keydown', (e) => {
  if (loading || e.repeat || e.target.matches('select,input')) return
  const k = e.key.toLowerCase()
  if (modal) {
    if (k === 'm' && modal === 'map') dismiss()
    return
  }
  if ([' ', 'enter'].includes(k) && e.target.closest('button') && e.target.matches(':focus-visible')) return
  if (k === 'm') act('map')
  else if ($('#play').hidden) {
    if (k === 'enter') act('start')
    if (k === 'arrowright' || k === 'arrowleft') act(k === 'arrowright' ? 'next' : 'prev')
  } else if (k === 'escape') {
    e.preventDefault()
    act('pause')
  }
})
