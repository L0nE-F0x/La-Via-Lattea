import assert from 'node:assert/strict'
import test from 'node:test'
import { createReplayAdapter, createTelemetryReplayBuffer } from '../src/replay-contract.js'
import {
  buildPhotoFilename,
  createReplayPhotoController,
  parsePngDimensions,
  photoDeckMarkup,
  photoIcon,
  photoNoticeMarkup,
  photoOverlayMarkup,
  photoTriggerMarkup,
  slugifyPart,
  syncPhotoDOM,
  triggerLocalDownload,
  validatePhotoBlob,
} from '../src/replay-photo.js'

function makeFakePngBytes(width = 1440, height = 810, extraBytes = 32) {
  const bytes = new Uint8Array(24 + extraBytes)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  const dv = new DataView(bytes.buffer)
  dv.setUint32(8, 13, false)
  bytes.set([0x49, 0x48, 0x44, 0x52], 12)
  dv.setUint32(16, width, false)
  dv.setUint32(20, height, false)
  return bytes
}

function makeFakePngBlob(width = 1440, height = 810, type = 'image/png') {
  return new Blob([makeFakePngBytes(width, height)], { type })
}

function createPopulatedAdapter() {
  const fallback = createTelemetryReplayBuffer({ maxDuration: 30 })
  for (let i = 0; i <= 100; i++) {
    const t = 10 + i * 0.1
    fallback.recordFrame({
      time: t,
      p: [566.9, 667.8 + i * 2],
      height: 2050 - i * 0.4,
      air: i === 60 ? 2.4 : 0,
      speed: 18.5,
      pitch: 16,
      route: 'Standard',
      area: 'Sestriere',
      surface: 'groomed',
      switch: false,
    })
  }
  fallback.addMarker({
    id: 'black-jump',
    time: 16.0,
    kind: 'highlight',
    label: 'Black kicker · Backflip',
    points: 650,
    route: 'Standard',
  })
  return createReplayAdapter({ fallback })
}

function deferred() {
  let resolve, reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

test('slugifyPart and buildPhotoFilename sanitize accents and separate close frames', () => {
  assert.equal(slugifyPart('Montgenèvre · 16 bis'), 'montgenevre-16-bis')
  assert.equal(slugifyPart('   ', 'fallback'), 'fallback')

  const a = buildPhotoFilename({
    route: 'Standard · Snowpark',
    camera: 'planted',
    currentTime: 18.4,
    startTime: 10.0,
  })
  const b = buildPhotoFilename({
    route: 'Standard · Snowpark',
    camera: 'planted',
    currentTime: 18.6,
    startTime: 10.0,
  })
  assert.equal(a, 'via-lattea-standard-snowpark-planted-00m08-4s.png')
  assert.equal(b, 'via-lattea-standard-snowpark-planted-00m08-6s.png')
  assert.notEqual(a, b)
  assert.match(a, /^[a-z0-9-]+\.png$/)

  const labeled = buildPhotoFilename({
    route: 'Standard',
    camera: 'As ridden',
    currentTime: 18.0,
    startTime: 10.0,
  })
  assert.equal(labeled, 'via-lattea-standard-as-ridden-00m08-0s.png')
})

test('parsePngDimensions and validatePhotoBlob accept real PNG headers and reject invalid payloads', async () => {
  const valid = makeFakePngBlob(1920, 1080)
  const meta = await validatePhotoBlob(valid)
  assert.equal(meta.width, 1920)
  assert.equal(meta.height, 1080)
  assert.equal(meta.bytes, valid.size)

  assert.deepEqual(parsePngDimensions(makeFakePngBytes(390, 844)), { width: 390, height: 844 })

  await assert.rejects(() => validatePhotoBlob(null), /no image data/i)
  await assert.rejects(() => validatePhotoBlob(new Blob([], { type: 'image/png' })), /empty image/i)
  await assert.rejects(
    () => validatePhotoBlob(new Blob([makeFakePngBytes(640, 480)], { type: 'image/jpeg' })),
    /Expected PNG/i,
  )
  await assert.rejects(
    () => validatePhotoBlob(new Blob([new Uint8Array(64).fill(0x41)], { type: 'image/png' })),
    /not a valid PNG/i,
  )
  const zeroDim = makeFakePngBytes(0, 810)
  await assert.rejects(() => validatePhotoBlob(new Blob([zeroDim], { type: 'image/png' })), /invalid dimensions/i)
})

test('triggerLocalDownload creates, clicks, cleans up anchor and revokes object URLs', () => {
  const events = []
  let scheduled = null
  const link = {
    href: '',
    download: '',
    rel: '',
    style: {},
    click() {
      events.push(['click', this.href, this.download])
    },
    remove() {
      events.push(['remove'])
    },
  }
  const doc = {
    body: {
      appendChild(el) {
        events.push(['append', el === link])
      },
    },
    createElement(tag) {
      events.push(['create', tag])
      return link
    },
  }
  const urlApi = {
    createObjectURL() {
      events.push(['createObjectURL'])
      return 'blob:test-still'
    },
    revokeObjectURL(url) {
      events.push(['revokeObjectURL', url])
    },
  }

  const blob = makeFakePngBlob(800, 600)
  const res = triggerLocalDownload(blob, 'via-lattea-shot.png', {
    doc,
    urlApi,
    revokeDelayMs: 5000,
    scheduleRevoke(fn, ms) {
      scheduled = { fn, ms }
    },
  })
  assert.equal(res.filename, 'via-lattea-shot.png')
  assert.equal(scheduled.ms, 5000)
  assert.deepEqual(events, [
    ['createObjectURL'],
    ['create', 'a'],
    ['append', true],
    ['click', 'blob:test-still', 'via-lattea-shot.png'],
    ['remove'],
  ])
  scheduled.fn()
  assert.deepEqual(events.at(-1), ['revokeObjectURL', 'blob:test-still'])

  // Immediate revoke on click failure
  const failEvents = []
  assert.throws(() => {
    triggerLocalDownload(blob, 'fail.png', {
      doc: {
        body: { appendChild() {} },
        createElement() {
          return {
            style: {},
            click() {
              throw new Error('Download blocked')
            },
            remove() {
              failEvents.push('removed')
            },
          }
        },
      },
      urlApi: {
        createObjectURL: () => 'blob:fail',
        revokeObjectURL: (u) => failEvents.push('revoked:' + u),
      },
    })
  }, /Download blocked/)
  assert.deepEqual(failEvents, ['revoked:blob:fail', 'removed'])
})

test('photo mode pauses replay, saves PNG locally, and restores camera via rememberCamera(), playhead, controls and play state on exit', async () => {
  const adapter = createPopulatedAdapter()
  adapter.enter({ time: 15.0, autoplay: true })
  adapter.setCamera('free')

  let freeOrbit = { yaw: 1.25, pitch: 0.35, distance: 6.4 }
  let rememberCalls = 0
  let restoreCalls = 0
  let captureArgCounts = []
  const downloads = []
  let flashes = 0
  let viewState = { cleanView: false, drawerOpen: true }

  const photo = createReplayPhotoController({
    adapter,
    rememberCamera() {
      rememberCalls++
      const savedCamera = adapter.getState().camera
      const savedOrbit = { ...freeOrbit }
      return () => {
        restoreCalls++
        adapter.setCamera(savedCamera)
        freeOrbit = { ...savedOrbit }
      }
    },
    async captureFrame(...args) {
      captureArgCounts.push(args.length)
      assert.equal(adapter.getState().playing, false, 'replay must stay paused during captureFrame')
      return makeFakePngBlob(1440, 810)
    },
    getViewState: () => ({ ...viewState }),
    setViewState: (next) => {
      viewState = { ...viewState, ...next }
    },
    onFlash: () => {
      flashes++
    },
    download: (blob, filename) => {
      downloads.push({ size: blob.size, filename })
    },
    noticeDurationMs: 0,
  })

  assert.equal(photo.enter(), true)
  assert.equal(rememberCalls, 1)
  assert.equal(photo.isActive(), true)
  assert.equal(adapter.getState().playing, false, 'entering photo mode pauses replay')
  assert.deepEqual(viewState, { cleanView: false, drawerOpen: false })

  // Compose: move playhead, switch camera, adjust free orbit, toggle grid
  adapter.setCamera('trackside')
  adapter.seek(16.0)
  freeOrbit = { yaw: -2.0, pitch: 0.8, distance: 3.1 }
  assert.equal(photo.toggleGrid(), true)

  const res = await photo.capture()
  assert.equal(res.ok, true)
  assert.equal(res.width, 1440)
  assert.equal(res.height, 810)
  assert.deepEqual(captureArgCounts, [0], 'captureFrame is called with no arguments')
  assert.equal(downloads.length, 1)
  assert.match(downloads[0].filename, /^via-lattea-standard-trackside-00m06-0s\.png$/)
  assert.equal(flashes, 1)
  assert.equal(photo.getState().status, 'saved')

  // Adjusting camera transitions saved -> composing for another shot
  photo.markAdjusted()
  assert.equal(photo.getState().status, 'composing')

  // Exit photo mode: restores exact camera + Free orbit, playhead, drawer/cleanView, and resumes playing
  assert.equal(photo.exit({ restore: true }), true)
  assert.equal(photo.isActive(), false)
  assert.equal(restoreCalls, 1, 'restoreCamera() must be called once')
  assert.equal(adapter.getState().camera, 'free')
  assert.deepEqual(freeOrbit, { yaw: 1.25, pitch: 0.35, distance: 6.4 })
  assert(Math.abs(adapter.getState().currentTime - 15.0) < 1e-6)
  assert.equal(adapter.getState().playing, true, 'prior playing state restored')
  assert.deepEqual(viewState, { cleanView: false, drawerOpen: true })

  // Calling exit again must not call restoreCamera a second time
  assert.equal(photo.exit({ restore: true }), false)
  assert.equal(restoreCalls, 1)
  adapter.dispose()
})

test('photo mode restores prior paused state, cleanView, and camera fallback when rememberCamera is omitted', () => {
  const adapter = createPopulatedAdapter()
  adapter.enter({ time: 14.2, autoplay: false })
  adapter.setCamera('orbit')
  let viewState = { cleanView: true, drawerOpen: false }

  const photo = createReplayPhotoController({
    adapter,
    getViewState: () => ({ ...viewState }),
    setViewState: (next) => {
      viewState = { ...viewState, ...next }
    },
    noticeDurationMs: 0,
  })

  assert.equal(photo.enter(), true)
  assert.equal(viewState.cleanView, false, 'photo composer becomes visible even if entered from Hide UI')

  adapter.setCamera('drone')
  adapter.seek(17.5)
  assert.equal(photo.exit({ restore: true }), true)

  assert.equal(adapter.getState().camera, 'orbit')
  assert(Math.abs(adapter.getState().currentTime - 14.2) < 1e-6)
  assert.equal(adapter.getState().playing, false, 'prior paused state preserved')
  assert.equal(viewState.cleanView, true, 'prior Hide UI state restored')
  adapter.dispose()
})

test('failure path restores camera, playhead, controls and play/pause state and shows dismissible alert', async () => {
  const adapter = createPopulatedAdapter()
  adapter.enter({ time: 13.5, autoplay: true })
  adapter.setCamera('drone')
  let restoreCalls = 0
  const downloads = []
  let viewState = { cleanView: false, drawerOpen: true }
  let noticeTimerFn = null

  const photo = createReplayPhotoController({
    adapter,
    rememberCamera() {
      const cam = adapter.getState().camera
      return () => {
        restoreCalls++
        adapter.setCamera(cam)
      }
    },
    async captureFrame() {
      throw new Error('WebGPU device lost')
    },
    getViewState: () => ({ ...viewState }),
    setViewState: (next) => {
      viewState = { ...viewState, ...next }
    },
    download: (blob, filename) => downloads.push({ blob, filename }),
    setTimer(fn) {
      noticeTimerFn = fn
      return 42
    },
    clearTimer() {
      noticeTimerFn = null
    },
  })

  photo.enter()
  adapter.setCamera('chase')
  adapter.seek(16.2)

  const res = await photo.capture()
  assert.equal(res.ok, false)
  assert.match(res.error, /WebGPU device lost/)
  assert.equal(downloads.length, 0, 'no download triggered on failure')
  assert.equal(photo.isActive(), false, 'photo mode exits on failure')
  assert.equal(restoreCalls, 1)
  assert.equal(adapter.getState().camera, 'drone')
  assert(Math.abs(adapter.getState().currentTime - 13.5) < 1e-6)
  assert.equal(adapter.getState().playing, true)
  assert.deepEqual(viewState, { cleanView: false, drawerOpen: true })
  assert.equal(photo.getState().notice?.kind, 'error')
  assert.match(photo.getState().notice?.text, /WebGPU device lost/)

  // Auto-dismiss timer clears notice cleanly
  assert.equal(typeof noticeTimerFn, 'function')
  noticeTimerFn()
  assert.equal(photo.getState().notice, null)

  // Missing captureFrame hook also cleanly fails & restores
  const photoNoHook = createReplayPhotoController({
    adapter,
    noticeDurationMs: 0,
  })
  adapter.pause()
  adapter.seek(14.0)
  adapter.setCamera('orbit')
  photoNoHook.enter()
  adapter.setCamera('free')
  const res2 = await photoNoHook.capture()
  assert.equal(res2.ok, false)
  assert.equal(photoNoHook.isActive(), false)
  assert.equal(adapter.getState().camera, 'orbit')
  assert.equal(adapter.getState().playing, false)
  assert.equal(photoNoHook.getState().notice?.kind, 'error')
  photoNoHook.dismissNotice()
  assert.equal(photoNoHook.getState().notice, null)
  adapter.dispose()
})

test('cancellation mid-capture restores immediately and ignores stale resolution or rejection', async () => {
  const adapter = createPopulatedAdapter()
  adapter.enter({ time: 12.5, autoplay: true })
  adapter.setCamera('trackside')

  const pending = deferred()
  let captureCalls = 0
  let restoreCalls = 0
  const downloads = []
  let flashes = 0

  const photo = createReplayPhotoController({
    adapter,
    rememberCamera() {
      const cam = adapter.getState().camera
      return () => {
        restoreCalls++
        adapter.setCamera(cam)
      }
    },
    captureFrame() {
      captureCalls++
      return pending.promise
    },
    onFlash: () => flashes++,
    download: (blob, filename) => downloads.push({ blob, filename }),
    noticeDurationMs: 0,
  })

  photo.enter()
  adapter.setCamera('free')
  adapter.seek(16.8)

  const firstCapture = photo.capture()
  assert.equal(photo.isCapturing(), true)
  // Double-trigger while in flight must be ignored
  const duplicate = await photo.capture()
  assert.deepEqual(duplicate, { ok: false, reason: 'busy' })
  assert.equal(captureCalls, 1)

  // Cancel while captureFrame() is still pending
  assert.equal(photo.exit({ restore: true }), true)
  assert.equal(photo.isActive(), false)
  assert.equal(photo.isCapturing(), false)
  assert.equal(restoreCalls, 1)
  assert.equal(adapter.getState().camera, 'trackside')
  assert(Math.abs(adapter.getState().currentTime - 12.5) < 1e-6)
  assert.equal(adapter.getState().playing, true)

  // Stale completion resolves later -> must NOT download, flash, or mutate state
  pending.resolve(makeFakePngBlob(1280, 720))
  const outcome = await firstCapture
  assert.deepEqual(outcome, { ok: false, cancelled: true })
  assert.equal(downloads.length, 0)
  assert.equal(flashes, 0)
  assert.equal(photo.getState().notice, null)

  // Same guarantee for stale rejection after replay closes
  const pendingReject = deferred()
  const photo2 = createReplayPhotoController({
    adapter,
    rememberCamera() {
      const cam = adapter.getState().camera
      return () => {
        restoreCalls++
        adapter.setCamera(cam)
      }
    },
    captureFrame: () => pendingReject.promise,
    download: (blob, filename) => downloads.push({ blob, filename }),
    noticeDurationMs: 0,
  })
  adapter.setCamera('chase')
  photo2.enter()
  adapter.setCamera('drone')
  const secondCapture = photo2.capture()
  photo2.abortForReplayClose()
  adapter.exit()
  assert.equal(adapter.getState().active, false)
  assert.equal(adapter.getState().camera, 'chase', 'camera restored before replay exit')
  pendingReject.reject(new Error('late error after close'))
  const outcome2 = await secondCapture
  assert.deepEqual(outcome2, { ok: false, cancelled: true })
  assert.equal(downloads.length, 0)
  assert.equal(photo2.getState().notice, null)
  adapter.dispose()
})

test('photo mode refuses entry when replay is closed or buffer is empty', () => {
  const emptyBuf = createTelemetryReplayBuffer()
  const adapter = createReplayAdapter({ fallback: emptyBuf })
  let rememberCalled = false
  const photo = createReplayPhotoController({
    adapter,
    rememberCamera: () => {
      rememberCalled = true
      return () => {}
    },
  })
  assert.equal(photo.enter(), false)
  adapter.enter()
  assert.equal(adapter.getState().canReplay, false)
  assert.equal(photo.enter(), false)
  assert.equal(rememberCalled, false)
  adapter.dispose()
})

test('markup helpers and syncPhotoDOM keep HUD state, grid, capturing lock and notice in sync', () => {
  assert.match(photoIcon('camera'), /<svg /)
  assert.match(photoTriggerMarkup({ canReplay: true, active: false }), /data-replay="photo"/)
  assert.match(photoOverlayMarkup(), /data-photo-el="grid"/)
  assert.match(photoDeckMarkup({ canReplay: true }), /data-photo="capture"/)
  assert.match(photoNoticeMarkup(), /data-photo-el="notice"/)

  function makeEl() {
    const attrs = new Map()
    const classes = new Set()
    return {
      hidden: false,
      disabled: false,
      textContent: '',
      attrs,
      classes,
      setAttribute(k, v) {
        attrs.set(k, String(v))
      },
      classList: {
        toggle(name, on) {
          if (on) classes.add(name)
          else classes.delete(name)
        },
        add(...names) {
          for (const n of names) classes.add(n)
        },
        remove(...names) {
          for (const n of names) classes.delete(n)
        },
        contains: (name) => classes.has(name),
      },
    }
  }

  const els = {
    '[data-r="badge-text"]': makeEl(),
    '[data-replay="photo"]': makeEl(),
    '[data-photo-el="grid"]': makeEl(),
    '[data-photo-el="bar"]': makeEl(),
    '[data-photo-el="hints"]': makeEl(),
    '.replay-controls': makeEl(),
    '.replay-hints': makeEl(),
    '[data-r="telemetry"]': makeEl(),
    '[data-r="moment"]': makeEl(),
    '.replay-drawer': makeEl(),
    '[data-photo="grid"]': makeEl(),
    '[data-photo="capture"]': makeEl(),
    '[data-photo-el="capture-label"]': makeEl(),
    '[data-photo-el="exit-label"]': makeEl(),
    '[data-photo="step-back"]': makeEl(),
    '[data-photo="step-forward"]': makeEl(),
    '.replay-scrubber': makeEl(),
    '[data-photo-el="status"]': makeEl(),
    '[data-photo-el="status-text"]': makeEl(),
    '[data-photo-el="notice"]': makeEl(),
    '[data-photo-el="notice-text"]': makeEl(),
  }
  const camButtons = [makeEl(), makeEl()]
  const pins = [makeEl()]
  const root = {
    classes: new Set(),
    classList: {
      toggle(name, on) {
        if (on) root.classes.add(name)
        else root.classes.delete(name)
      },
    },
    querySelector: (sel) => els[sel] || null,
    querySelectorAll: (sel) => (sel === '.replay-cam-btn' ? camButtons : sel === '.replay-pin' ? pins : []),
  }

  // Capturing state locks cameras, scrubber, step and capture while keeping exit labeled Cancel
  syncPhotoDOM(
    root,
    { active: true, status: 'capturing', grid: true, lastCapture: null, notice: null },
    { canReplay: true },
    { cleanView: false, drawerOpen: true },
  )
  assert.equal(root.classes.has('is-photo'), true)
  assert.equal(root.classes.has('is-photo-capturing'), true)
  assert.equal(els['[data-r="badge-text"]'].textContent, 'Photo')
  assert.equal(els['[data-photo-el="grid"]'].hidden, false)
  assert.equal(els['.replay-controls'].hidden, true)
  assert.equal(els['.replay-drawer'].hidden, true)
  assert.equal(els['[data-photo="capture"]'].disabled, true)
  assert.equal(els['[data-photo-el="capture-label"]'].textContent, 'Saving…')
  assert.equal(els['[data-photo-el="exit-label"]'].textContent, 'Cancel')
  assert.equal(camButtons[0].disabled, true)
  assert.equal(els['.replay-scrubber'].disabled, true)
  assert.equal(pins[0].disabled, true)

  // Clean view hides grid
  syncPhotoDOM(
    root,
    {
      active: true,
      status: 'saved',
      grid: true,
      lastCapture: { width: 1440, height: 810, bytes: 204800, filename: 'shot.png' },
      notice: null,
    },
    { canReplay: true },
    { cleanView: true, drawerOpen: false },
  )
  assert.equal(els['[data-photo-el="grid"]'].hidden, true)
  assert.equal(els['[data-photo="capture"]'].disabled, false)
  assert.equal(camButtons[0].disabled, false)
  assert.match(els['[data-photo-el="status-text"]'].textContent, /1440×810 PNG/)

  // Error notice stays visible after exiting photo mode
  syncPhotoDOM(
    root,
    { active: false, status: 'idle', grid: false, lastCapture: null, notice: { kind: 'error', text: 'Failed' } },
    { canReplay: true },
    { cleanView: true, drawerOpen: false },
  )
  assert.equal(root.classes.has('is-photo'), false)
  assert.equal(els['[data-r="badge-text"]'].textContent, 'Replay')
  assert.equal(els['[data-photo-el="notice"]'].hidden, false)
  assert.equal(els['[data-photo-el="notice-text"]'].textContent, 'Failed')
})
