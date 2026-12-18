import './stats-replay.css'
import { REPLAY_SPEEDS } from './replay-contract.js'
import { formatTimecode } from './rider-stats.js'
import {
  createReplayPhotoController,
  photoDeckMarkup,
  photoNoticeMarkup,
  photoOverlayMarkup,
  photoTriggerMarkup,
  syncPhotoDOM,
} from './replay-photo.js'

const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

function formatSpeedChip(rate) {
  return `${rate}×`
}

export function createReplayUI({
  root,
  adapter,
  icon,
  refresh,
  getRiderName = () => '',
  onExit = null,
  onClickSound = null,
  captureFrame = null,
  rememberCamera = null,
}) {
  let cleanView = false
  let drawerOpen = false
  let loopInTemp = null
  let rafId = 0
  let flashTimer = 0
  let lastWallMs = 0
  let lastStructureKey = ''
  let lastRenderedActive = false
  let lastCameraId = ''
  const activePointers = new Map()
  let lastPinchDist = 0

  function triggerPhotoFlash() {
    const flashEl = root.querySelector('[data-photo-el="flash"]')
    if (!flashEl) return
    clearTimeout(flashTimer)
    flashEl.hidden = false
    flashEl.classList.remove('is-active')
    void flashEl.offsetWidth
    flashEl.classList.add('is-active')
    flashTimer = setTimeout(() => {
      flashEl.classList.remove('is-active')
      flashEl.hidden = true
      flashTimer = 0
    }, 240)
  }

  const photo = createReplayPhotoController({
    adapter,
    captureFrame,
    rememberCamera,
    getViewState: () => ({ cleanView, drawerOpen }),
    setViewState: (view = {}) => {
      if ('drawerOpen' in view) drawerOpen = Boolean(view.drawerOpen)
      if ('cleanView' in view) setCleanView(Boolean(view.cleanView))
    },
    onChange: () => {
      if (isOpen()) render(adapter.getState())
    },
    onFlash: triggerPhotoFlash,
  })

  function isOpen() {
    return typeof adapter.isActive === 'function' ? adapter.isActive() : Boolean(adapter.getState().active)
  }

  // The active button may have moved outside the scrollable strip on
  // rotation. Reveal it once on the next frame, then leave swipes alone.
  function revealCamera() {
    lastCameraId = ''
  }

  function setCleanView(next) {
    cleanView = Boolean(next)
    if (!cleanView) revealCamera()
    root.classList.toggle('is-clean', cleanView)
    const pill = root.querySelector('.replay-clean-pill')
    if (pill) pill.hidden = !cleanView
    const gridEl = root.querySelector('[data-photo-el="grid"]')
    if (gridEl) gridEl.hidden = !photo.isActive() || !photo.getState().grid || cleanView
  }

  function findActiveMoment(state) {
    if (!state.markers.length) return null
    let best = null
    let bestDelta = 0.85
    for (const m of state.markers) {
      const delta = Math.abs(m.time - state.currentTime)
      if (delta <= bestDelta) {
        bestDelta = delta
        best = m
      }
    }
    return best
  }

  function structureKey(state) {
    return [
      state.isLiveEngine ? '1' : '0',
      state.engineName,
      state.canReplay ? '1' : '0',
      state.cameras.map((c) => c.id).join(','),
      state.markers.map((m) => `${m.id}:${Math.round(m.time * 10)}`).join('|'),
      drawerOpen ? '1' : '0',
    ].join('#')
  }

  function buildShell(state) {
    const rider = getRiderName()
    const markers = state.markers
    const markerPins = markers
      .map((m, idx) => {
        const pct = state.duration > 0 ? ((m.time - state.startTime) / state.duration) * 100 : 0
        const clampedPct = Math.max(0, Math.min(100, pct))
        const title = `${m.label}${m.points ? ' · +' + m.points : ''} (${formatTimecode(m.time - state.startTime)})`
        return `<button type="button" class="replay-pin is-${m.kind}" data-marker-index="${idx}" style="left:${clampedPct.toFixed(2)}%" title="${esc(title)}" aria-label="${esc(title)}"></button>`
      })
      .join('')

    const drawerRows = markers.length
      ? markers
          .map((m, idx) => {
            const rel = formatTimecode(Math.max(0, m.time - state.startTime))
            const sub = [m.route, m.points ? `+${m.points} pts` : m.kind === 'wipeout' ? 'Wipeout' : '']
              .filter(Boolean)
              .join(' · ')
            return `<button type="button" class="replay-marker-item is-${m.kind}" data-marker-index="${idx}">
              <div><strong>${esc(m.label)}</strong><small>${esc(sub)}</small></div>
              <span class="replay-marker-time">${rel}</span>
            </button>`
          })
          .join('')
      : '<div class="stats-empty" style="padding:18px 10px"><strong>No trick markers in clip</strong><p>Land a trick or wipeout during a run to tag highlights automatically.</p></div>'

    root.innerHTML = `
      <div class="replay-stage ${state.camera === 'free' ? 'is-free' : ''}" data-r="stage" aria-hidden="true"></div>
      ${photoOverlayMarkup()}
      <div class="replay-top">
        <div class="replay-brand">
          <span class="replay-badge"><i></i><span data-r="badge-text">Replay</span></span>
          <span class="replay-engine-pill ${state.isLiveEngine ? 'is-live' : ''}">${esc(state.engineName)}</span>
          <span class="replay-context" data-r="context">${esc(rider || 'Via Lattea')}</span>
        </div>
        <div class="replay-top-right">
          <div class="replay-cameras" role="group" aria-label="Replay camera angle">
            ${state.cameras
              .map(
                (cam) =>
                  `<button type="button" class="replay-cam-btn" data-cam="${esc(cam.id)}" title="${esc(cam.hint || cam.label)}" aria-pressed="${state.camera === cam.id}">${esc(cam.label)}</button>`,
              )
              .join('')}
          </div>
          ${photoTriggerMarkup({ canReplay: state.canReplay, active: photo.isActive() })}
          <button type="button" class="replay-action-btn" data-replay="clean" title="Hide replay UI (H)">
            ${icon('eye-off')}<span>Hide UI</span>
          </button>
          <button type="button" class="replay-action-btn" data-replay="exit" title="Exit replay (Esc)">
            ${icon('x')}<span>Exit</span>
          </button>
        </div>
      </div>

      <div class="replay-middle">
        <div class="replay-telemetry" data-r="telemetry" aria-label="Replay telemetry">
          <div class="telem-item"><span>Speed</span><strong data-t="speed">0 km/h</strong></div>
          <div class="telem-item"><span>Altitude</span><strong data-t="alt">—</strong></div>
          <div class="telem-item"><span>Slope</span><strong data-t="pitch">0°</strong></div>
          <div class="telem-item" data-t-wrap="air"><span>Air</span><strong data-t="air">0.0 m</strong></div>
          <div class="telem-item"><span>Stance</span><strong data-t="stance">Regular</strong></div>
          <div class="telem-item"><span>Snow</span><strong data-t="surface">Groomed</strong></div>
        </div>

        <div class="replay-moment" data-r="moment" hidden>
          <span class="replay-moment-label" data-r="moment-label"></span>
          <span class="replay-moment-pts" data-r="moment-pts"></span>
        </div>

        <aside class="replay-drawer" ${drawerOpen ? '' : 'hidden'} aria-label="Replay highlights">
          <div class="replay-drawer-head">
            <span>Highlights (${markers.length})</span>
            <button type="button" class="replay-drawer-close" data-replay="drawer" aria-label="Close highlights">${icon('x')}</button>
          </div>
          <div class="replay-drawer-list">${drawerRows}</div>
        </aside>
      </div>

      <div class="replay-deck">
        ${
          !state.canReplay
            ? `<div class="replay-empty-notice">
                <span>Ride a slope or land a trick to capture replay footage — ${state.duration.toFixed(1)}s buffered so far.</span>
                <button type="button" class="replay-tool-btn" data-replay="exit">Return to ride</button>
              </div>`
            : ''
        }
        <div class="replay-meta-row">
          <div class="replay-timecode" data-r="timecode">00:00.0 <span>/ 00:00.0</span></div>
          <div data-r="camera-hint"></div>
          <div class="replay-loop-tag" data-r="loop-tag" hidden>
            <span data-r="loop-text"></span>
            <button type="button" data-replay="clear-loop" aria-label="Clear A-B loop">×</button>
          </div>
        </div>

        <div class="replay-timeline">
          <div class="replay-track">
            <div class="replay-loop-band" data-r="loop-band" hidden></div>
            <div class="replay-fill" data-r="fill" style="width:0%"></div>
            <div class="replay-head" data-r="head" style="left:0%"></div>
            <div class="replay-markers">${markerPins}</div>
          </div>
          <input
            type="range"
            class="replay-scrubber"
            min="0"
            max="1000"
            step="1"
            value="0"
            aria-label="Replay timeline scrubber"
            ${state.canReplay ? '' : 'disabled'}
          />
        </div>

        <div class="replay-controls">
          <div class="replay-speed-group" role="group" aria-label="Playback speed">
            ${REPLAY_SPEEDS.map(
              (rate) =>
                `<button type="button" class="replay-speed-btn" data-speed="${rate}" aria-pressed="${state.speed === rate}">${formatSpeedChip(rate)}</button>`,
            ).join('')}
          </div>

          <div class="replay-group" role="group" aria-label="Playback transport">
            <button type="button" class="replay-transport-btn" data-replay="prev-marker" title="Previous highlight (,)" aria-label="Previous highlight" ${markers.length ? '' : 'disabled'}>${icon('skip-back')}</button>
            <button type="button" class="replay-transport-btn" data-replay="step-back" title="Step back 1 frame (←)" aria-label="Step back 1 frame" ${state.canReplay ? '' : 'disabled'}>${icon('step-back')}</button>
            <button type="button" class="replay-play" data-replay="toggle-play" aria-label="Play or pause replay" ${state.canReplay ? '' : 'disabled'}>
              <span data-r="play-label" data-playing="${state.playing ? '1' : '0'}">${icon(state.playing ? 'pause' : 'play')}${state.playing ? 'Pause' : 'Play'}</span>
            </button>
            <button type="button" class="replay-transport-btn" data-replay="step-forward" title="Step forward 1 frame (→)" aria-label="Step forward 1 frame" ${state.canReplay ? '' : 'disabled'}>${icon('step-forward')}</button>
            <button type="button" class="replay-transport-btn" data-replay="next-marker" title="Next highlight (.)" aria-label="Next highlight" ${markers.length ? '' : 'disabled'}>${icon('skip-forward')}</button>
          </div>

          <div class="replay-group">
            <button type="button" class="replay-tool-btn" data-replay="loop" aria-pressed="${state.loop}" title="Toggle loop (L)">${icon('repeat')}Loop</button>
            <button type="button" class="replay-tool-btn" data-replay="set-in" title="Set loop start (I)">${icon('scissors')}In</button>
            <button type="button" class="replay-tool-btn" data-replay="set-out" title="Set loop end (O)">Out</button>
            <button type="button" class="replay-tool-btn" data-replay="drawer" aria-pressed="${drawerOpen}" title="Toggle highlights list">${icon('sparkles')}Highlights${markers.length ? ' · ' + markers.length : ''}</button>
          </div>
        </div>

        <div class="replay-hints" aria-hidden="true">
          <span><kbd>Space</kbd>Play / Pause</span>
          <span><kbd>←</kbd><kbd>→</kbd>Step / Seek</span>
          <span><kbd>,</kbd><kbd>.</kbd>Highlights</span>
          <span><kbd>C</kbd>Camera</span>
          <span><kbd>1</kbd>–<kbd>4</kbd>Speed</span>
          <span><kbd>I</kbd><kbd>O</kbd>Loop trim</span>
          <span><kbd>S</kbd>Photo</span>
          <span><kbd>H</kbd>Clean view</span>
          <span><kbd>Esc</kbd>Exit</span>
        </div>
        ${photoDeckMarkup({ canReplay: state.canReplay })}
      </div>

      <button type="button" class="replay-clean-pill" data-replay="clean" ${cleanView ? '' : 'hidden'}>
        ${icon('eye')}<span>Show controls · H</span>
      </button>
      ${photoNoticeMarkup()}
    `
    refresh()
  }

  function updateDynamic(state) {
    const rel = Math.max(0, state.currentTime - state.startTime)
    const pct = state.progress * 100
    const timecode = root.querySelector('[data-r="timecode"]')
    if (timecode) {
      if (state.hasFixedFps) {
        const frame = Math.round(rel * state.fps)
        const totalFrames = Math.max(1, Math.round(state.duration * state.fps))
        timecode.innerHTML = `${formatTimecode(rel)} <span>/ ${formatTimecode(state.duration)} · F ${frame}/${totalFrames}</span>`
      } else {
        timecode.innerHTML = `${formatTimecode(rel)} <span>/ ${formatTimecode(state.duration)}</span>`
      }
    }

    const stage = root.querySelector('[data-r="stage"]')
    if (stage) stage.classList.toggle('is-free', state.camera === 'free')

    const camObj = state.cameras.find((c) => c.id === state.camera)
    const camHint = root.querySelector('[data-r="camera-hint"]')
    if (camHint) {
      const baseHint = camObj ? `${camObj.label}${camObj.hint ? ' · ' + camObj.hint : ''}` : ''
      camHint.textContent =
        state.camera === 'free'
          ? `${baseHint || 'Free'} · Drag to look · Scroll to zoom`
          : baseHint
    }

    for (const btn of root.querySelectorAll('.replay-cam-btn')) {
      const selected = btn.dataset.cam === state.camera
      btn.setAttribute('aria-pressed', String(selected))
      if (selected && state.camera !== lastCameraId) {
        btn.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
      }
    }
    lastCameraId = state.camera
    for (const btn of root.querySelectorAll('.replay-speed-btn')) {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.speed) === state.speed))
    }
    const loopBtn = root.querySelector('[data-replay="loop"]')
    if (loopBtn) loopBtn.setAttribute('aria-pressed', String(state.loop))

    const playBtn = root.querySelector('[data-r="play-label"]')
    if (playBtn) {
      const playingAttr = playBtn.dataset.playing === '1'
      if (playingAttr !== state.playing) {
        playBtn.dataset.playing = state.playing ? '1' : '0'
        playBtn.innerHTML = `${icon(state.playing ? 'pause' : 'play')}${state.playing ? 'Pause' : 'Play'}`
        refresh()
      }
    }

    const fill = root.querySelector('[data-r="fill"]')
    const head = root.querySelector('[data-r="head"]')
    const scrubber = root.querySelector('.replay-scrubber')
    if (fill) fill.style.width = `${pct.toFixed(2)}%`
    if (head) head.style.left = `${pct.toFixed(2)}%`
    if (scrubber) {
      scrubber.value = String(Math.round(state.progress * 1000))
      scrubber.setAttribute('aria-valuetext', `${formatTimecode(rel)} of ${formatTimecode(state.duration)}`)
    }

    const loopBand = root.querySelector('[data-r="loop-band"]')
    const loopTag = root.querySelector('[data-r="loop-tag"]')
    const loopText = root.querySelector('[data-r="loop-text"]')
    const hasLoop = state.loopStart !== null && state.loopEnd !== null && state.duration > 0
    if (loopBand) {
      loopBand.hidden = !hasLoop
      if (hasLoop) {
        const left = ((state.loopStart - state.startTime) / state.duration) * 100
        const width = ((state.loopEnd - state.loopStart) / state.duration) * 100
        loopBand.style.left = `${Math.max(0, left).toFixed(2)}%`
        loopBand.style.width = `${Math.max(0.5, Math.min(100 - left, width)).toFixed(2)}%`
      }
    }
    if (loopTag && loopText) {
      loopTag.hidden = !hasLoop
      if (hasLoop) {
        loopText.textContent = `Loop ${formatTimecode(state.loopStart - state.startTime)} – ${formatTimecode(state.loopEnd - state.startTime)}`
      }
    }

    // Telemetry readout synced to playhead
    const tel = state.telemetry
    const ctxEl = root.querySelector('[data-r="context"]')
    if (ctxEl) {
      const route = tel?.route || ''
      const area = tel?.area || ''
      const parts = [route, area, getRiderName()].filter(Boolean)
      ctxEl.textContent = parts.join(' · ') || 'Via Lattea'
    }
    const setT = (key, value) => {
      const el = root.querySelector(`[data-t="${key}"]`)
      if (el && el.textContent !== value) el.textContent = value
    }
    if (tel) {
      setT('speed', `${Math.round((tel.speed || 0) * 3.6)} km/h`)
      setT('alt', tel.height ? `${Math.round(tel.height).toLocaleString('en-US')} m` : '—')
      setT('pitch', `${Math.round(tel.pitch || 0)}°`)
      const airVal = Number(tel.air || 0)
      setT('air', `${airVal.toFixed(1)} m`)
      root.querySelector('[data-t-wrap="air"]')?.classList.toggle('is-air', airVal >= 0.25)
      setT('stance', tel.switch ? 'Switch' : tel.mode === 'ski' ? 'Parallel' : 'Regular')
      const surf = String(tel.surface || 'groomed')
      setT('surface', surf[0].toUpperCase() + surf.slice(1))
    }

    // Active trick / moment banner
    const moment = findActiveMoment(state)
    const momentEl = root.querySelector('[data-r="moment"]')
    if (momentEl) {
      momentEl.hidden = !moment
      if (moment) {
        momentEl.classList.toggle('is-wipeout', moment.kind === 'wipeout')
        const lbl = root.querySelector('[data-r="moment-label"]')
        const pts = root.querySelector('[data-r="moment-pts"]')
        if (lbl) lbl.textContent = moment.label
        if (pts) pts.textContent = moment.kind === 'wipeout' ? 'Wipeout' : moment.points ? `+${moment.points}` : ''
      }
    }

    syncPhotoDOM(root, photo.getState(), state, { cleanView, drawerOpen })
  }

  function render(state = adapter.getState()) {
    const active = Boolean(state.active)
    if (active !== lastRenderedActive) {
      lastRenderedActive = active
      root.hidden = !active
      document.body.classList.toggle('replaying', active)
      if (!active) {
        clearTimeout(flashTimer)
        flashTimer = 0
        photo.onReplayClosed()
        root.classList.remove('is-photo', 'is-photo-capturing')
        setCleanView(false)
        drawerOpen = false
        loopInTemp = null
        lastCameraId = ''
        activePointers.clear()
        lastPinchDist = 0
        cancelAnimationFrame(rafId)
        rafId = 0
        return
      }
      lastStructureKey = ''
      lastWallMs = performance.now()
      loop()
    }
    if (!active) return

    const key = structureKey(state)
    if (key !== lastStructureKey) {
      lastStructureKey = key
      buildShell(state)
      setCleanView(cleanView)
    }
    updateDynamic(state)
  }

  function loop() {
    if (!isOpen()) return
    const now = performance.now()
    const dt = Math.min(0.12, Math.max(0, (now - lastWallMs) * 0.001))
    lastWallMs = now
    adapter.tick(dt)
    if (adapter.isLiveEngine) render(adapter.getState())
    rafId = requestAnimationFrame(loop)
  }

  function open(opts = {}) {
    if (document.pointerLockElement) document.exitPointerLock()
    photo.onReplayClosed()
    setCleanView(false)
    adapter.enter(opts)
    render(adapter.getState())
    root.querySelector('.replay-play')?.focus()
  }

  function close() {
    if (!isOpen()) return
    photo.abortForReplayClose()
    adapter.exit()
    render(adapter.getState())
    onExit?.()
  }

  function exitPhotoMode() {
    photo.exit({ restore: true })
    if (!cleanView) root.querySelector('[data-replay="photo"]')?.focus()
  }

  function handlePhotoAction(action) {
    switch (action) {
      case 'capture':
        photo.capture()
        break
      case 'exit':
        exitPhotoMode()
        break
      case 'grid':
        photo.toggleGrid()
        break
      case 'step-back':
        if (!photo.isCapturing()) {
          adapter.stepFrame(-1)
          photo.markAdjusted()
        }
        break
      case 'step-forward':
        if (!photo.isCapturing()) {
          adapter.stepFrame(1)
          photo.markAdjusted()
        }
        break
      case 'dismiss-notice':
        photo.dismissNotice()
        break
    }
  }

  function handleAction(action) {
    const s = adapter.getState()
    switch (action) {
      case 'exit':
        close()
        break
      case 'clean':
        setCleanView(!cleanView)
        break
      case 'photo':
        if (photo.isActive()) {
          exitPhotoMode()
        } else if (photo.enter()) {
          root.querySelector('[data-photo="capture"]')?.focus()
        }
        break
      case 'toggle-play':
        adapter.togglePlay()
        break
      case 'step-back':
        adapter.stepFrame(-1)
        break
      case 'step-forward':
        adapter.stepFrame(1)
        break
      case 'prev-marker':
        adapter.adjacentMarker(-1)
        break
      case 'next-marker':
        adapter.adjacentMarker(1)
        break
      case 'loop':
        adapter.setLoop(!s.loop)
        break
      case 'set-in':
        loopInTemp = s.currentTime
        if (s.loopEnd !== null && s.loopEnd > loopInTemp + 0.2) {
          adapter.setLoopRange(loopInTemp, s.loopEnd)
        } else {
          adapter.setLoopRange(loopInTemp, Math.min(s.endTime, loopInTemp + 4))
        }
        break
      case 'set-out': {
        const start = s.loopStart ?? loopInTemp ?? Math.max(s.startTime, s.currentTime - 4)
        if (s.currentTime > start + 0.2) adapter.setLoopRange(start, s.currentTime)
        break
      }
      case 'clear-loop':
        loopInTemp = null
        adapter.setLoopRange(null, null)
        break
      case 'drawer':
        drawerOpen = !drawerOpen
        render(adapter.getState())
        break
    }
  }

  root.addEventListener('click', (event) => {
    const btn = event.target.closest('button')
    if (!btn || !root.contains(btn) || btn.disabled) return
    onClickSound?.()
    if (btn.dataset.photo) {
      handlePhotoAction(btn.dataset.photo)
      return
    }
    if (btn.dataset.cam) {
      if (photo.isCapturing()) return
      adapter.setCamera(btn.dataset.cam)
      photo.markAdjusted()
      return
    }
    if (btn.dataset.speed) {
      adapter.setSpeed(Number(btn.dataset.speed))
      return
    }
    if (btn.dataset.markerIndex !== undefined) {
      if (photo.isCapturing()) return
      const idx = Number(btn.dataset.markerIndex)
      if (photo.isActive()) {
        adapter.pause()
        adapter.jumpToMarker(idx, 0)
        photo.markAdjusted()
      } else {
        adapter.jumpToMarker(idx, 1.2)
      }
      return
    }
    if (btn.dataset.replay) {
      handleAction(btn.dataset.replay)
    }
  })

  root.addEventListener('input', (event) => {
    if (!event.target.matches('.replay-scrubber')) return
    if (photo.isCapturing()) return
    // Capture the dragged value before pause() triggers a synchronous state
    // render that resets the range input back to the old playhead position.
    const u = Number(event.target.value) / 1000
    adapter.pause()
    adapter.seekProgress(u)
    photo.markAdjusted()
  })

  // Free camera orbit drag + pinch zoom + scroll wheel forwarded to engine.source.look / .zoom
  root.addEventListener('pointerdown', (event) => {
    if (photo.isCapturing()) return
    if (!event.target.matches('.replay-stage.is-free')) return
    try {
      event.target.setPointerCapture?.(event.pointerId)
    } catch {
      // Ignore synthetic or already-ended pointers
    }
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (activePointers.size === 2) {
      const [a, b] = [...activePointers.values()]
      lastPinchDist = Math.hypot(a.x - b.x, a.y - b.y)
    }
    event.target.classList.add('is-dragging')
  })

  root.addEventListener('pointermove', (event) => {
    const prev = activePointers.get(event.pointerId)
    if (!prev) return
    if (photo.isCapturing()) {
      prev.x = event.clientX
      prev.y = event.clientY
      return
    }
    const dx = event.clientX - prev.x
    const dy = event.clientY - prev.y
    prev.x = event.clientX
    prev.y = event.clientY
    if (activePointers.size === 1) {
      const touch = event.pointerType === 'touch'
      adapter.look(dx * (touch ? 0.006 : 0.0042), dy * (touch ? 0.004 : 0.0034))
      photo.markAdjusted()
    } else if (activePointers.size === 2) {
      const [a, b] = [...activePointers.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      if (lastPinchDist > 8 && dist > 8) {
        adapter.zoom(lastPinchDist / dist)
        photo.markAdjusted()
      }
      lastPinchDist = dist
    }
  })

  for (const ev of ['pointerup', 'pointercancel']) {
    root.addEventListener(ev, (event) => {
      if (!activePointers.has(event.pointerId)) return
      activePointers.delete(event.pointerId)
      if (activePointers.size < 2) lastPinchDist = 0
      if (!activePointers.size) root.querySelector('.replay-stage')?.classList.remove('is-dragging')
    })
  }

  root.addEventListener(
    'wheel',
    (event) => {
      if (!isOpen() || photo.isCapturing() || adapter.getState().camera !== 'free') return
      if (!event.target.matches('.replay-stage.is-free')) return
      event.preventDefault()
      const delta = Math.max(-200, Math.min(200, event.deltaY))
      if (delta) {
        adapter.zoom(Math.exp(delta * 0.0012))
        photo.markAdjusted()
      }
    },
    { passive: false },
  )

  function handleKeydown(event) {
    if (!isOpen()) return false
    const k = event.key.toLowerCase()
    if (photo.isActive()) {
      if (k === 'escape') {
        event.preventDefault()
        exitPhotoMode()
        return true
      }
      if (k === 'p') {
        event.preventDefault()
        close()
        return true
      }
      if (k === 'h') {
        event.preventDefault()
        setCleanView(!cleanView)
        return true
      }
      if (photo.isCapturing()) {
        const targetBtn = event.target?.closest?.('button')
        const allowed =
          targetBtn &&
          root.contains(targetBtn) &&
          !targetBtn.disabled &&
          (k === ' ' || k === 'enter')
        if (allowed) return false
        event.preventDefault()
        return true
      }
      if (k === 's') {
        event.preventDefault()
        photo.capture()
        return true
      }
      if (k === 'g') {
        event.preventDefault()
        photo.toggleGrid()
        return true
      }
      if (k === 'c') {
        event.preventDefault()
        adapter.cycleCamera(event.shiftKey ? -1 : 1)
        photo.markAdjusted()
        return true
      }
      if (k === ',' || (k === 'arrowleft' && event.shiftKey)) {
        event.preventDefault()
        adapter.pause()
        adapter.adjacentMarker(-1, 0)
        photo.markAdjusted()
        return true
      }
      if (k === '.' || (k === 'arrowright' && event.shiftKey)) {
        event.preventDefault()
        adapter.pause()
        adapter.adjacentMarker(1, 0)
        photo.markAdjusted()
        return true
      }
      if (k === 'arrowleft' || k === 'arrowright') {
        event.preventDefault()
        adapter.stepFrame(k === 'arrowright' ? 1 : -1)
        photo.markAdjusted()
        return true
      }
      if (k === ' ' || k === 'enter') {
        const targetBtn = event.target?.closest?.('button')
        if (targetBtn && root.contains(targetBtn) && targetBtn.dataset.photo !== 'capture') {
          return false
        }
        event.preventDefault()
        photo.capture()
        return true
      }
      return false
    }

    if (k === 'escape' || k === 'p') {
      event.preventDefault()
      close()
      return true
    }
    if (k === 's') {
      event.preventDefault()
      handleAction('photo')
      return true
    }
    if (k === 'h') {
      event.preventDefault()
      setCleanView(!cleanView)
      return true
    }
    if (k === ' ') {
      event.preventDefault()
      adapter.togglePlay()
      return true
    }
    if (k === 'c') {
      event.preventDefault()
      adapter.cycleCamera(event.shiftKey ? -1 : 1)
      return true
    }
    if (k === 'l') {
      event.preventDefault()
      adapter.setLoop(!adapter.getState().loop)
      return true
    }
    if (k === 'i') {
      event.preventDefault()
      handleAction('set-in')
      return true
    }
    if (k === 'o') {
      event.preventDefault()
      handleAction('set-out')
      return true
    }
    if (k === ',' || (k === 'arrowleft' && event.shiftKey)) {
      event.preventDefault()
      adapter.adjacentMarker(-1)
      return true
    }
    if (k === '.' || (k === 'arrowright' && event.shiftKey)) {
      event.preventDefault()
      adapter.adjacentMarker(1)
      return true
    }
    if (k === 'arrowleft' || k === 'arrowright') {
      event.preventDefault()
      const s = adapter.getState()
      const dir = k === 'arrowright' ? 1 : -1
      if (s.playing) adapter.seek(s.currentTime + dir * 1.5)
      else adapter.stepFrame(dir)
      return true
    }
    const speedIdx = ['1', '2', '3', '4'].indexOf(k)
    if (speedIdx !== -1) {
      event.preventDefault()
      adapter.setSpeed(REPLAY_SPEEDS[speedIdx])
      return true
    }
    return false
  }

  window.addEventListener('resize', revealCamera)
  const unsub = adapter.subscribe((state) => render(state))

  return {
    open,
    close,
    isOpen,
    isPhotoMode: () => photo.isActive(),
    blocksSimulation: () => adapter.blocksSimulation(),
    handleKeydown,
    refresh: () => render(adapter.getState()),
    dispose() {
      window.removeEventListener('resize', revealCamera)
      clearTimeout(flashTimer)
      flashTimer = 0
      photo.dispose()
      unsub()
      cancelAnimationFrame(rafId)
    },
  }
}
