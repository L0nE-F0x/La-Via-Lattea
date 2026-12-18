import { menuGamepad } from './gamepad.js'
import { visitKey } from './town-field.js'
import {
  createIcons,
  ArrowRight,
  Flag,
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
  Trophy,
  Clapperboard,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Repeat,
  Eye,
  EyeOff,
  Sparkles,
  RotateCcw,
  Trash2,
  Activity,
  Gauge,
  Mountain,
  Flame,
  Award,
  Scissors,
  Smartphone,
  Download,
} from 'lucide'
import './holiday.css'
import { normalizeKit, readKit, saveKit, riders, decks } from './rider-kit.js'
import { settingOptions, loadPreferences, savePreferences, validPreference } from './preferences.js'
import { sound } from './sound.js'
import { createRiderStats } from './rider-stats.js'
import { createLineHUD } from './line-challenge.js'
import { createStatsObserver } from './stats-observer.js'
import { createReplayAdapter, createTelemetryReplayBuffer } from './replay-contract.js'
import { createHoliday } from './holiday.js'
import { createPWA } from './pwa.js'
const icons = {
  ArrowRight,
  Flag,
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
  Trophy,
  Clapperboard,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Repeat,
  Eye,
  EyeOff,
  Sparkles,
  RotateCcw,
  Trash2,
  Activity,
  Gauge,
  Mountain,
  Flame,
  Award,
  Scissors,
  Smartphone,
  Download,
}
const $ = (s) => document.querySelector(s),
  panel = $('#panel'),
  homeEl = $('#home'),
  playEl = $('#play'),
  toolsEl = $('#tools'),
  loadingEl = $('#loading'),
  loadingH2 = $('#loading h2'),
  loadingP = $('#loading p'),
  loadingBar = $('#loading progress'),
  loadingAscent = $('#loading .ascent'),
  toastEl = $('#toast'),
  savedEl = $('#saved'),
  volumeBtn = $('#volume'),
  replayEl = $('#replay'),
  trickFeedEl = $('#trick-feed'),
  lineEl = $('#line')
const icon = (name) => `<i data-lucide="${name}"></i>`
const refresh = () => createIcons({ icons })
const prefs = loadPreferences()
function syncSport() {
  for (const b of document.querySelectorAll('.sport-picker button'))
    b.setAttribute('aria-pressed', String(b.dataset.act === 'sport:' + prefs.sport))
}
syncSport()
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
  const output = modal === 'settings' ? $('#setting-note') : savedEl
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
  modalSeq = 0,
  mapCleanup,
  statsCleanup,
  trickFeed = null,
  lineHUD = null,
  replayUI = null,
  openTripFn = null

let mapModPromise,
  villageGuidePromise,
  controlsGuidePromise,
  changingRoomPromise,
  statsUIPromise,
  holidayViewPromise,
  playUIPromise

const loadMap = () => (mapModPromise ??= Promise.all([import('./map.js'), import('./resort-guide.css')]).then(([m]) => m))
const loadVillageGuide = () =>
  (villageGuidePromise ??= Promise.all([import('./resort-guide.js'), import('./resort-guide.css')]).then(([m]) => m))
const loadControlsGuide = () => (controlsGuidePromise ??= import('./guide.js'))
const loadChangingRoom = () => (changingRoomPromise ??= import('./changing-room.js'))
const loadStatsUI = () => (statsUIPromise ??= import('./stats-ui.js'))
async function loadHolidayView() {
  holidayViewPromise ??= Promise.all([import('./holiday-view.js'), import('./resort-life.css')]).then(([m]) => m)
  const mod = await holidayViewPromise
  if (!openTripFn)
    openTripFn = mod.createTripPanel({ holiday, panel, show, icon, data, start, prefs, game: () => game })
  return mod
}
async function openTrip(b) {
  const seq = ++modalSeq
  await loadHolidayView()
  if (loading || seq !== modalSeq) return
  return openTripFn(b)
}
function ensurePlayUI() {
  return (playUIPromise ??= Promise.all([
    loadStatsUI(),
    import('./line-challenge.css'),
    import('./replay-ui.js'),
    import('./replay-photo.css'),
  ]).then(([statsMod, , replayMod]) => {
    if (!trickFeed) trickFeed = statsMod.createTrickFeed(trickFeedEl)
    if (!lineHUD) lineHUD = createLineHUD(lineEl, { retryKey: 'Enter' })
    if (!replayUI) {
      replayUI = replayMod.createReplayUI({
        root: replayEl,
        captureFrame: () => game.captureFrame(),
        rememberCamera: () => game.rememberCamera(),
        adapter: replayAdapter,
        icon,
        refresh,
        getRiderName: () => riders[kit.rider].name,
        onExit() {
          if (replayEl.contains(document.activeElement)) document.activeElement.blur()
          game?.clear()
        },
        onClickSound: () => {
          sound.unlock()
          sound.click()
        },
      })
    }
  }))
}

const holiday = createHoliday()
addEventListener('via-photo', async (e) => {
  const { savePhoto } = await loadHolidayView()
  savePhoto(holiday, e.detail)
})
addEventListener('pagehide', () => {
  if (holiday.active) holiday.save()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && holiday.active) holiday.save()
})
const riderStats = createRiderStats()
const telemetryBuffer = createTelemetryReplayBuffer()
const replayAdapter = createReplayAdapter({ fallback: telemetryBuffer })
const statsObserver = createStatsObserver({
  onLine: (state) => lineHUD?.update(state),
  stats: riderStats,
  replayBuffer: telemetryBuffer,
  shouldRecordFrame: () => !replayAdapter.isLiveEngine,
  onFeed: (entry) => trickFeed?.push(entry),
  getToastText: () => toastEl?.textContent || '',
})
async function openReplay(opts = {}) {
  if (!game || playEl.hidden || game.following) return
  dismiss()
  const seq = ++modalSeq
  sound.pause()
  await ensurePlayUI()
  if (loading || modal || playEl.hidden || game.following || seq !== modalSeq) return
  replayUI.open(opts)
}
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
let flakes,
  snowW = innerWidth,
  snowH = innerHeight
function syncSnowSize() {
  snowW = innerWidth
  snowH = innerHeight
  if (snow.width !== snowW || snow.height !== snowH) {
    snow.width = snowW
    snow.height = snowH
  }
}
addEventListener('resize', syncSnowSize, { passive: true })
function runSnow() {
  cancelAnimationFrame(flakes)
  syncSnowSize()
  ctx.clearRect(0, 0, snowW, snowH)
  if (!reduce.matches) flakes = requestAnimationFrame(menuSnow)
}
reduce.addEventListener('change', runSnow)
const dust = Array.from({ length: 145 }, () => [Math.random(), Math.random(), Math.random() ** 2])
const snowBucketAlphas = [0.1, 0.24, 0.38, 0.5]
const snowBuckets = [[], [], [], []]
function menuSnow(t) {
  if (homeEl.hidden) return
  const w = snowW,
    h = snowH
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = '#fff'
  snowBuckets[0].length = snowBuckets[1].length = snowBuckets[2].length = snowBuckets[3].length = 0
  for (let i = 0; i < dust.length; i++) {
    const f = dust[i]
    const alpha = 0.28 + 0.26 * Math.sin(t * 0.001 + f[0] * 45)
    const b = alpha < 0.17 ? 0 : alpha < 0.31 ? 1 : alpha < 0.44 ? 2 : 3
    snowBuckets[b].push(f)
  }
  for (let b = 0; b < 4; b++) {
    const list = snowBuckets[b]
    if (!list.length) continue
    ctx.globalAlpha = snowBucketAlphas[b]
    ctx.beginPath()
    for (let i = 0; i < list.length; i++) {
      const [x, y, r] = list[i]
      const px = (x * w + 30 * Math.sin(t * 0.00055 + y * 22) + w) % w
      const py = (y * h + t * (0.004 + 0.021 * r)) % h
      const rad = 0.6 + r * 2
      ctx.moveTo(px + rad, py)
      ctx.arc(px, py, rad, 0, 6.283185307179586)
    }
    ctx.fill()
  }
  flakes = requestAnimationFrame(menuSnow)
}
runSnow()
function setAudio() {
  volumeBtn.innerHTML = icon(prefs.audio ? 'volume-2' : 'volume-x')
  volumeBtn.title = prefs.audio ? 'Mute sound' : 'Enable sound'
  sound.configure(prefs)
  refresh()
}
setAudio()
document.addEventListener('visibilitychange', () => {
  sound.visibility()
  if (document.hidden) riderStats.flush(true)
})
addEventListener('pagehide', () => riderStats.flush(true))
function wakeAudio(e) {
  const target = e?.target
  if (target?.closest?.('[data-act="audio"], [data-act^="pwa:"]')) return
  if (!playEl.hidden || target?.closest?.('[data-act]')) sound.unlock()
  sound.resume()
}
for (const event of ['pointerdown', 'touchstart'])
  addEventListener(event, wakeAudio, { passive: true })
for (const event of ['keydown', 'pointerup', 'touchend', 'pageshow'])
  addEventListener(event, sound.resume, { passive: true })
const watchMenuPad = menuGamepad(() => {
  if (loading) return
  if (modal === 'pause') return panel
  if (!modal && !homeEl.hidden) return homeEl
})
function dismiss() {
  modalSeq++
  fitting?.close()
  fitting = undefined
  mapCleanup?.()
  mapCleanup = null
  statsCleanup?.()
  statsCleanup = null
  panel.close()
  modal = ''
  if (!homeEl.hidden) watchMenuPad()
  game?.clear()
}
function show(type, title, body) {
  dismiss()
  riderStats.flush(true)
  if (document.pointerLockElement) document.exitPointerLock()
  sound.pause()
  modal = type
  panel.className = type
  panel.innerHTML = `<div class="top"><h2>${title}</h2><button data-act="close" class="close" aria-label="Close">${icon('x')}</button></div>${body}`
  // Map travel can request a day pass while the first frame is still rendering.
  // Keep the dialog closed until its buttons can receive input.
  if (!loading) panel.showModal()
  refresh()
}
function primary(label, action, shortcut = '') {
  const pad = shortcut ? ` data-pad="${shortcut}"` : ''
  return `<button class="primary" data-act="${action}"><span${pad}>${label}${icon('arrow-right')}</span></button>`
}
const row = (a, b) => `<div class="row"><span>${a}</span><div>${b}</div></div>`
const pwa = createPWA({
  promptEl: $('#pwa-prompt'),
  homeBtn: $('#pwa-home-btn'),
  show,
  primary,
  message,
  onStateChange: (state) => {
    if (modal === 'settings') {
      const btn = panel.querySelector('[data-act="pwa:install"]')
      if (btn && !state.showSettingsAction) btn.closest('.row')?.remove()
    }
  },
})
let guidePage = 0,
  guideInput = matchMedia('(pointer:coarse)').matches ? 'touch' : 'keys'
async function controls() {
  guidePage = 0
  show('controls', 'Controls', '<p>Loading controls…</p>')
  const current = panel.querySelector('p')
  const { guideMarkup, showGuide } = await loadControlsGuide()
  if (loading || modal !== 'controls' || !current.isConnected) return
  current.outerHTML = guideMarkup(guideInput)
  refresh()
  showGuide(panel, guidePage, guideInput, prefs.sport)
}
function settings() {
  show(
    'settings',
    'Settings',
    Object.entries(settingOptions)
      .filter(([key]) => key !== 'vibration' || navigator.vibrate || navigator.getGamepads)
      .map(([k, v]) =>
        row(
          {
            sport: 'Equipment',
            quality: 'Graphics',
            clockRate: 'Clock speed',
            weather: 'Weather & light',
            camera: 'Camera',
            motion: 'Ride motion',
            vibration: 'Vibration',
            music: 'Music',
            voices: 'Spoken dialogue',
          }[k],
          `<select aria-label="${k}" name="${k}">${v.map((x) => `<option value="${x}" ${prefs[k] === x ? 'selected' : ''}>${k === 'clockRate' ? (+x ? x + '×' : 'Frozen') : x}</option>`).join('')}</select>`,
        ),
      )
      .join('') +
      row('Sound', `<button data-act="audio" class="plain">${prefs.audio ? 'On' : 'Off'}</button>`) +
      (pwa.canShowSettingsAction()
        ? row(
            'Home Screen',
            `<button data-act="pwa:install" class="plain pwa-settings-btn">${icon('download')} ${pwa.getActionLabel()}</button>`,
          )
        : '') +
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
const stageKeys = Object.keys(stages)
function onStage(id) {
  const index = stageKeys.indexOf(id)
  loadingBar.value = index
  loadingAscent.style.setProperty('--arrival', (100 * index) / loadingBar.max + '%')
  loadingP.textContent = stages[id]
}
const isPaused = () => loading || !!modal || playEl.hidden || replayAdapter.blocksSimulation()
async function start(dest) {
  if (replayUI?.isOpen()) replayUI.close()
  dismiss()
  // Travel returns input to the mountain, even if opening the map
  // originally moved focus from a keyboard-accessible HUD action.
  if (document.activeElement?.matches('button')) document.activeElement.blur()
  savedEl.hidden = true
  if (!game) {
    loading = true
    document.body.classList.add('entering')
    homeEl.inert = toolsEl.inert = true
    loadingEl.hidden = false
    loadingH2.textContent = dest ? 'Via Lattea' : 'Sestriere'
    onStage('map')
    // Start computing the periodic alpine relief map in a Web Worker while chunks download.
    import('./alpine-relief.js').then((m) => m.warmAlpineRelief()).catch(() => {})
    let timeout
    const init = async () => {
      const [engine, network, mapMod] = await Promise.all([
        import('./game.js'),
        data(),
        loadMap(),
        ensurePlayUI(),
      ])
      const [, key, n] = dest?.match(/^(\D+)(\d+)$/) || []
      const item = network[key]?.[n]
      const area = ['areas', 'streets', 'tour', 'square', 'guest', 'shift', 'night', 'road'].includes(key)
        ? network.areas[n]
        : network.areas[visitKey(dest)?.area ?? item?.area ?? 0]
      loadingH2.textContent = area.name
      onStage('engine')
      const instance = await engine.createGame(network, prefs, {
        show,
        primary,
        icon,
        refresh,
        dismiss,
        drawRadar: mapMod.drawRadar,
        kit,
        getKit: () => kit,
        onStage,
        holiday,
        openTrip,
        stats: riderStats,
        onTelemetry: (snap) => statsObserver.observe(snap),
        onReplayReady: (replayEngine) => replayAdapter.attachEngine(replayEngine),
        paused: isPaused,
        togglePause() {
          if (modal === 'pause') dismiss()
          else if (!isPaused()) act('pause')
        },
      })
      statsObserver.setAtlas(network)
      const attachedReplay = instance.replay || instance.replayController || window.viaLatteaReplay
      if (attachedReplay) replayAdapter.attachEngine(attachedReplay)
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
      homeEl.inert = toolsEl.inert = false
      document.body.classList.remove('entering')
      loadingEl.hidden = true
      if (modal && !panel.open) panel.showModal()
    }
  } else await game.go(dest || 'home')
  homeEl.hidden = true
  playEl.hidden = false
  document.body.classList.add('playing')
  window.viaLattea = {
    state: () => ({ ...game.snapshot(true), kit: { ...kit } }),
    stats: {
      snapshot: () => riderStats.snapshot(),
      recordTrick: (event) => statsObserver.recordExternalTrick(event),
      resetSession: () => riderStats.resetSession(),
    },
    replay: {
      state: () => replayAdapter.getState(),
      attach: (replayEngine) => replayAdapter.attachEngine(replayEngine),
      open: (opts) => openReplay(opts),
      close: () => replayUI?.close(),
    },
  }
}
addEventListener('vialattea:jump', (e) => {
  if (e.detail) statsObserver.onParkJump(e.detail)
})
addEventListener('vialattea:landing', (e) => {
  if (e.detail) statsObserver.onParkLanding(e.detail)
})
addEventListener('vialattea:trick', (e) => {
  if (e.detail) statsObserver.onParkTrick(e.detail)
})
addEventListener('vialattea:replay-ready', (e) => {
  if (e.detail) replayAdapter.attachEngine(e.detail)
})
async function act(value) {
  if (!value || loading) return
  const [a, b] = value.split(':')
  if (a !== 'audio' && a !== 'pwa') {
    sound.unlock()
    sound.click()
  }
  switch (a) {
    case 'pwa':
      if (b === 'dismiss') pwa.dismissPrompt()
      else if (b === 'install') await pwa.install()
      return
    case 'trip':
      return openTrip(b)
    case 'reload':
      location.reload()
      break
    case 'rider': {
      show('rider', 'Your rider', '<p>Loading wardrobe…</p>')
      const current = panel.querySelector('p')
      const { changeRoom, kitMarkup } = await loadChangingRoom()
      if (loading || modal !== 'rider' || !current.isConnected) return
      current.outerHTML = kitMarkup(icon, primary, prefs.sport)
      refresh()
      fitting = changeRoom(panel, kit, () => sound.click(), prefs.sport)
      break
    }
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
    case 'device': {
      if (a === 'guide') guidePage = Number(b)
      else guideInput = b
      const { showGuide } = await loadControlsGuide()
      if (modal === 'controls') showGuide(panel, guidePage, guideInput, prefs.sport)
      break
    }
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
    case 'stats': {
      if (replayUI?.isOpen()) replayUI.close()
      show('stats', 'Rider Stats', '')
      const { openStatsDialog } = await loadStatsUI()
      if (loading || modal !== 'stats') return
      statsCleanup = openStatsDialog(panel, {
        stats: riderStats,
        replay: replayAdapter,
        riderLabel: riders[kit.rider].name + ' · ' + decks[kit.deck],
        inPlay: Boolean(game && !playEl.hidden),
        icon,
        refresh,
        onOpenReplay: (opts) => openReplay(opts),
        onNotice: (text) => message(text),
      })
      break
    }
    case 'replay':
      openReplay()
      break
    case 'settings':
      settings()
      break
    case 'sport':
      if (!validPreference('sport', b)) return
      prefs.sport = b
      syncSport()
      persist()
      break
    case 'race':
    case 'quick':
      holiday.enter('free')
      await start(a)
      break
    case 'start':
      if (playEl.hidden) holiday.enter('classic')
      await start()
      break
    case 'villages': {
      show('villages', 'Village guide', '<section>Opening the guide…</section>')
      const current = panel.querySelector('section')
      try {
        const [{ areas }, { villageGuide, nearestBase }] = await Promise.all([data(), loadVillageGuide()])
        if (!current.isConnected) return
        const index = b ? Number(b) : nearestBase(areas, game?.position().p)
        villageGuide(panel, areas, index, game?.snapshot().hour ?? 9, icon, refresh)
      } catch {
        if (current.isConnected) current.innerHTML = primary('Retry village guide', 'villages')
      }
      break
    }
    case 'map': {
      show('map', 'Piste map', '<p>Loading terrain…</p>')
      const current = panel.querySelector('p')
      try {
        const [network, { openMap }] = await Promise.all([data(), loadMap()])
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
        primary('Resume', 'close', 'A') +
          [
            ['trip:home', holiday.active ? 'My trip · Day ' + holiday.trip.day : 'Plan a trip'],
            ...(game?.racing
              ? [
                  ['race', 'Restart race', 'X'],
                  ['leave-race', 'Leave race and keep riding'],
                ]
              : game?.canRestartRun()
                ? [['restart-run', 'Ride from the top', 'X']]
                : []),
            ['stats', 'Rider stats & tricks'],
            ['replay', 'Instant replay'],
            ['map', 'Piste map'],
            ['villages', 'Village guide'],
            ['controls', 'Controls'],
            ['settings', 'Settings'],
            ['start', 'Return to Sestriere'],
            holiday.active
              ? ['trip:free', 'Save trip & free ride']
              : ['newday', 'Restart day · reset wallet & points'],
            ['title', 'Title screen', 'Y'],
          ]
            .map(([k, name, pad]) => {
              const shortcut = pad ? ` data-pad="${pad}"` : ''
              return `<div><button class="plain" data-act="${k}"${shortcut}>${name}</button></div>`
            })
            .join(''),
      )
      watchMenuPad()
      break
    case 'title':
      holiday.enter('classic')
      sound.stopVoice()
      if (replayUI?.isOpen()) replayUI.close()
      trickFeed?.clear()
      riderStats.flush(true)
      dismiss()
      homeEl.hidden = false
      playEl.hidden = true
      document.body.classList.remove('playing')
      pwa.syncUI()
      watchMenuPad()
      runSnow()
      break
    default:
      if (a === 'newday') {
        riderStats.resetSession()
        trickFeed?.clear()
        telemetryBuffer.clear()
        statsObserver.resetTracking()
      }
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
    syncSport()
    persist()
    setAudio()
    game?.configure(e.target.name)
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
  if (loading || e.repeat) return
  if (replayUI?.isOpen()) {
    replayUI.handleKeydown(e)
    return
  }
  if (e.target.matches('select,input')) return
  const k = e.key.toLowerCase()
  if (game?.following) {
    if (k === 'escape' || (k === ' ' && !e.target.closest('button'))) {
      e.preventDefault()
      act(k === 'escape' ? 'guest-end' : 'guest-rate')
    }
    return
  }
  if (modal) {
    if (
      (k === 'h' && modal === 'holiday') ||
      (k === 'm' && modal === 'map') ||
      (k === 'i' && modal === 'stats') ||
      (k === 'g' && modal === 'villages')
    )
      dismiss()
    return
  }
  if ([' ', 'enter'].includes(k) && e.target.closest('button') && e.target.matches(':focus-visible')) return
  if (k === 'h') act('trip:home')
  else if (k === 'm') act('map')
  else if (k === 'g') act('villages')
  else if (k === 'i') act('stats')
  else if (playEl.hidden) {
    if (k === 'enter') act('quick')
    if (k === 'arrowright' || k === 'arrowleft') act(k === 'arrowright' ? 'next' : 'prev')
  } else if (k === 'enter' && game?.raceResult) {
    e.preventDefault()
    act('race')
  } else if (k === 'enter' && lineHUD?.canRetry()) {
    e.preventDefault()
    $('#line button').click()
  } else if (k === 'p') {
    e.preventDefault()
    act('replay')
  } else if (k === 'escape') {
    e.preventDefault()
    act('pause')
  }
})
