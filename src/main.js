import {
  createIcons,
  ArrowRight,
  Map,
  MapPin,
  Gamepad2,
  Sun,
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
import { sound } from './sound.js'
const icons = {
  ArrowRight,
  Map,
  MapPin,
  Gamepad2,
  Sun,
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
const saved = JSON.parse(localStorage.viaSettings || '{}')
const prefs = {
  quality: matchMedia('(pointer:coarse)').matches ? 'Performance' : 'High',
  weather: 'Golden hour',
  camera: 'Chase',
  music: 'On',
  voices: 'On',
  audio: true,
  ...saved,
}
sound.enabled = prefs.audio
const images = ['02', '04', '12', '03'].map((n) => '/art/' + n + '.webp')
let photo = 0,
  game,
  loading = false,
  atlas,
  modal = '',
  mapCleanup
function gallery(n) {
  photo = (n + images.length) % images.length
  let el = $('#photos').children[photo]
  if (!el) {
    for (let i = $('#photos').children.length; i <= photo; i++) {
      el = new Image()
      el.src = images[i]
      $('#photos').append(el)
    }
  }
  Array.from($('#photos').children).forEach((item, i) => item.classList.toggle('selected', i === photo))
  $('#pages').innerHTML = images
    .map(
      (_, i) =>
        `<button aria-label="Scene ${i + 1}" class="${photo === i ? 'current' : ''}" data-act="slide:${i}"></button>`,
    )
    .join('')
}
gallery(0)
const snow = $('#flakes'),
  ctx = snow.getContext('2d')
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
  requestAnimationFrame(menuSnow)
}
requestAnimationFrame(menuSnow)
function setAudio() {
  $('#volume').innerHTML = icon(prefs.audio ? 'volume-2' : 'volume-x')
  $('#volume').title = prefs.audio ? 'Mute sound' : 'Enable sound'
  sound.enabled = prefs.audio
  sound.music = prefs.music === 'On'
  if (!prefs.audio || !sound.music) sound.silence()
  refresh()
}
setAudio()
function dismiss() {
  mapCleanup?.()
  mapCleanup = null
  panel.close()
  modal = ''
  game?.clear()
}
function show(type, title, body) {
  dismiss()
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
function controls() {
  show(
    'controls',
    'Controls',
    [
      ['Move or carve', 'W A S D'],
      ['Push / brake', '↑ ↓'],
      ['Jump · hold for height', 'Space'],
      ['Spin in the air', 'A D'],
      ['Indy / melon grab', 'Q E'],
      ['Interact / board lift', 'E'],
      ['Choose a branch', '← →'],
      ['Look around', 'Drag'],
      ['Reset to route', 'R'],
      ['Map / pause', 'M Esc'],
    ]
      .map(([a, b]) =>
        row(
          a,
          b
            .split(' ')
            .map((k) => `<kbd>${k}</kbd>`)
            .join(' '),
        ),
      )
      .join('') +
      '<p>The orange line on the minimap follows your piste. Press F to switch between walking and riding, L for lifts or C for the car while walking. Use the map to travel to a base, lift, run or chalet.</p>',
  )
}
function settings() {
  show(
    'settings',
    'Settings',
    Object.entries({
      quality: ['High', 'Balanced', 'Performance'],
      weather: ['Clear', 'Golden hour', 'Snowfall'],
      camera: ['Chase', 'Wide', 'First person'],
      music: ['On', 'Off'],
      voices: ['On', 'Off'],
    })
      .map(([k, v]) =>
        row(
          {
            quality: 'Graphics',
            weather: 'Weather & light',
            camera: 'Camera',
            music: 'Music',
            voices: 'Spoken dialogue',
          }[k],
          `<select aria-label="${k}" name="${k}">${v.map((x) => `<option ${prefs[k] === x ? 'selected' : ''}>${x}</option>`).join('')}</select>`,
        ),
      )
      .join('') +
      row('Sound', `<button data-act="audio" class="plain">${prefs.audio ? 'On' : 'Off'}</button>`) +
      `<p class="mini">${game?.backend || 'Three.js · WebGPU / WebGL 2'}</p>` +
      primary('Done', 'close'),
  )
}
async function data() {
  return (atlas ??= fetch('./atlas.json').then((r) => {
    if (!r.ok) throw Error('Map unavailable')
    return r.json()
  }))
}
async function start(dest) {
  dismiss()
  if (!game) {
    loading = true
    $('#loading').hidden = false
    try {
      const [engine, network] = await Promise.all([import('./game.js'), data()])
      game = await engine.createGame(network, prefs, {
        show,
        primary,
        icon,
        refresh,
        dismiss,
        drawRadar,
        paused: () => !!modal || $('#play').hidden,
      })
    } catch (err) {
      console.error(err)
      atlas = null
      show('error', 'Unable to start', 'Check that graphics acceleration is enabled and reload the game.<p></p>')
      $('dialog p').textContent = err.message
      return
    } finally {
      loading = false
      $('#loading').hidden = true
    }
  }
  $('#home').hidden = true
  $('#play').hidden = false
  document.body.classList.add('playing')
  game.go(dest || 'home')
}
async function act(value) {
  if (!value || loading) return
  const [a, b] = value.split(':')
  sound.click()
  switch (a) {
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
      localStorage.viaSettings = JSON.stringify(prefs)
      if (modal === 'settings') settings()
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
      const network = await data()
      if (modal === 'map') mapCleanup = openMap(panel, network, game?.position(), { icon, refresh, primary })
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
      dismiss()
      $('#home').hidden = false
      $('#play').hidden = true
      document.body.classList.remove('playing')
      requestAnimationFrame(menuSnow)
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
    prefs[e.target.name] = e.target.value
    localStorage.viaSettings = JSON.stringify(prefs)
    setAudio()
    game?.configure()
  }
}
document.addEventListener('click', (e) => act(e.target.closest('[data-act]')?.dataset.act))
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
  } else if (k === 'escape') act('pause')
})
