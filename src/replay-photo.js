/**
 * Replay photography controller, PNG validation, local download and HUD helpers.
 *
 * Designed to integrate into `createReplayUI` using Codex's `captureFrame()`
 * and `rememberCamera()` options while staying pure-ESM and testable in Node.
 * Styles live in `./replay-photo.css` (imported by `src/main.js`).
 */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const IHDR_TAG = [0x49, 0x48, 0x44, 0x52]
const MAX_PNG_DIM = 32768
const DEFAULT_NOTICE_MS = 6000
const DEFAULT_REVOKE_DELAY_MS = 15000

const SVG_BASE =
  'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"'

const ICONS = {
  camera:
    '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>',
  grid:
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M3 15h18"/><path d="M9 3v18"/><path d="M15 3v18"/>',
  'step-back':
    '<line x1="6" x2="6" y1="4" y2="20"/><polygon points="18,20 8,12 18,4"/>',
  'step-forward':
    '<line x1="18" x2="18" y1="4" y2="20"/><polygon points="6,4 16,12 6,20"/>',
  'rotate-ccw':
    '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  alert:
    '<circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
}

export function photoIcon(name) {
  const body = ICONS[name] || ICONS.camera
  return `<svg ${SVG_BASE}>${body}</svg>`
}

export function slugifyPart(value, fallback = 'shot') {
  const raw = String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
    .replace(/-+$/g, '')
  return raw || fallback
}

export function buildPhotoFilename({ route = '', area = '', camera = 'camera', currentTime = 0, startTime = 0 } = {}) {
  const place = slugifyPart(route || area, 'sestriere')
  const cam = slugifyPart(camera, 'camera')
  const rel = Math.max(0, Number.isFinite(Number(currentTime) - Number(startTime)) ? Number(currentTime) - Number(startTime) : 0)
  const tenths = Math.round(rel * 10)
  const mins = Math.floor(tenths / 600)
  const secs = Math.floor((tenths % 600) / 10)
  const dec = tenths % 10
  const stamp = `${String(mins).padStart(2, '0')}m${String(secs).padStart(2, '0')}-${dec}s`
  return `via-lattea-${place}-${cam}-${stamp}.png`
}

export function parsePngDimensions(bytes) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  if (view.byteLength < 24) throw new Error('Captured file is too small to be a PNG')
  for (let i = 0; i < PNG_SIGNATURE.length; i++) {
    if (view[i] !== PNG_SIGNATURE[i]) throw new Error('Captured file is not a valid PNG')
  }
  for (let i = 0; i < IHDR_TAG.length; i++) {
    if (view[12 + i] !== IHDR_TAG[i]) throw new Error('Captured PNG is missing IHDR header')
  }
  const dv = new DataView(view.buffer, view.byteOffset, view.byteLength)
  const width = dv.getUint32(16, false)
  const height = dv.getUint32(20, false)
  if (width < 1 || height < 1 || width > MAX_PNG_DIM || height > MAX_PNG_DIM) {
    throw new Error(`Captured PNG has invalid dimensions (${width}×${height})`)
  }
  return { width, height }
}

export async function validatePhotoBlob(blob) {
  if (!blob || typeof blob !== 'object' || typeof blob.size !== 'number') {
    throw new Error('Capture returned no image data')
  }
  if (blob.size < 24) {
    throw new Error('Capture returned an empty image')
  }
  const mime = String(blob.type || '')
    .split(';')[0]
    .trim()
    .toLowerCase()
  if (mime && mime !== 'image/png') {
    throw new Error(`Expected PNG capture, received ${mime}`)
  }
  const head = typeof blob.slice === 'function' ? blob.slice(0, 24) : blob
  if (typeof head.arrayBuffer !== 'function') {
    throw new Error('Capture blob cannot be read')
  }
  const buf = await head.arrayBuffer()
  const { width, height } = parsePngDimensions(new Uint8Array(buf))
  return { width, height, bytes: blob.size }
}

export function triggerLocalDownload(
  blob,
  filename,
  {
    doc = globalThis.document,
    urlApi = globalThis.URL,
    revokeDelayMs = DEFAULT_REVOKE_DELAY_MS,
    scheduleRevoke = (fn, ms) => {
      const id = setTimeout(fn, ms)
      if (typeof id === 'object' && typeof id?.unref === 'function') id.unref()
      return id
    },
  } = {},
) {
  if (!doc || typeof doc.createElement !== 'function') {
    throw new Error('Document unavailable for local download')
  }
  if (!urlApi || typeof urlApi.createObjectURL !== 'function') {
    throw new Error('Object URL unavailable for local download')
  }
  const url = urlApi.createObjectURL(blob)
  let link = null
  try {
    link = doc.createElement('a')
    link.href = url
    link.download = filename
    link.rel = 'noopener'
    if (link.style) link.style.display = 'none'
    doc.body?.appendChild(link)
    link.click()
  } catch (err) {
    try {
      urlApi.revokeObjectURL?.(url)
    } catch {
      // Ignore cleanup error during throw
    }
    throw err
  } finally {
    try {
      link?.remove?.()
    } catch {
      // Ignore detach error
    }
  }
  scheduleRevoke(() => {
    try {
      urlApi.revokeObjectURL?.(url)
    } catch {
      // Ignore late revoke error
    }
  }, revokeDelayMs)
  return { filename, url }
}

function cleanErrorReason(err) {
  const msg = String(err?.message || err || '').trim()
  if (!msg) return 'Could not save still'
  return msg.length > 96 ? msg.slice(0, 93) + '…' : msg
}

function formatSavedBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

export function photoTriggerMarkup({ canReplay = false, active = false } = {}) {
  return `<button type="button" class="replay-action-btn replay-photo-trigger" data-replay="photo" aria-pressed="${active}" title="Photo mode (S)" ${canReplay ? '' : 'disabled'}>
    ${photoIcon('camera')}<span>Photo</span>
  </button>`
}

export function photoOverlayMarkup() {
  return `
    <div class="replay-photo-grid" data-photo-el="grid" hidden aria-hidden="true">
      <span class="rpg-line is-v1"></span>
      <span class="rpg-line is-v2"></span>
      <span class="rpg-line is-h1"></span>
      <span class="rpg-line is-h2"></span>
      <span class="rpg-corner is-tl"></span>
      <span class="rpg-corner is-tr"></span>
      <span class="rpg-corner is-bl"></span>
      <span class="rpg-corner is-br"></span>
    </div>
    <div class="replay-photo-flash" data-photo-el="flash" hidden aria-hidden="true"></div>
  `
}

export function photoDeckMarkup({ canReplay = false } = {}) {
  return `
    <div class="replay-photo-bar" data-photo-el="bar" hidden>
      <div class="replay-photo-group" role="group" aria-label="Frame composition">
        <button type="button" class="replay-transport-btn" data-photo="step-back" title="Step back 1 frame (←)" aria-label="Step back 1 frame" ${canReplay ? '' : 'disabled'}>${photoIcon('step-back')}</button>
        <button type="button" class="replay-transport-btn" data-photo="step-forward" title="Step forward 1 frame (→)" aria-label="Step forward 1 frame" ${canReplay ? '' : 'disabled'}>${photoIcon('step-forward')}</button>
        <button type="button" class="replay-tool-btn replay-photo-grid-btn" data-photo="grid" aria-pressed="false" title="Toggle framing grid (G)" aria-label="Toggle framing grid">${photoIcon('grid')}<span>Grid</span></button>
      </div>

      <button type="button" class="replay-photo-capture" data-photo="capture" title="Save clean still PNG (S or Enter)" ${canReplay ? '' : 'disabled'}>
        <span>${photoIcon('camera')}<em data-photo-el="capture-label">Save PNG</em></span>
      </button>

      <div class="replay-photo-group">
        <button type="button" class="replay-tool-btn replay-photo-back" data-photo="exit" title="Return to replay (Esc)">
          ${photoIcon('rotate-ccw')}<span data-photo-el="exit-label">Back</span>
        </button>
      </div>
    </div>

    <div class="replay-photo-status" data-photo-el="status" role="status" aria-live="polite" hidden>
      <span class="replay-photo-status-icon" data-photo-el="status-icon">${photoIcon('check')}</span>
      <span class="replay-photo-status-text" data-photo-el="status-text"></span>
    </div>

    <div class="replay-photo-hints" data-photo-el="hints" hidden aria-hidden="true">
      <span><kbd>S</kbd>Save PNG</span>
      <span><kbd>←</kbd><kbd>→</kbd>Step frame</span>
      <span><kbd>C</kbd>Camera</span>
      <span><kbd>G</kbd>Grid</span>
      <span><kbd>H</kbd>Hide UI</span>
      <span><kbd>Esc</kbd>Back</span>
    </div>
  `
}

export function photoNoticeMarkup() {
  return `
    <div class="replay-photo-notice" data-photo-el="notice" role="alert" aria-live="assertive" hidden>
      <span class="replay-photo-notice-icon">${photoIcon('alert')}</span>
      <span class="replay-photo-notice-text" data-photo-el="notice-text"></span>
      <button type="button" class="replay-photo-notice-close" data-photo="dismiss-notice" aria-label="Dismiss photo notice">${photoIcon('x')}</button>
    </div>
  `
}

export function syncPhotoDOM(root, photoState, replayState, { cleanView = false, drawerOpen = false } = {}) {
  if (!root) return
  const active = Boolean(photoState?.active)
  const capturing = photoState?.status === 'capturing'
  const canReplay = Boolean(replayState?.canReplay)

  root.classList.toggle('is-photo', active)
  root.classList.toggle('is-photo-capturing', capturing)

  const badgeText = root.querySelector('[data-r="badge-text"]')
  if (badgeText) badgeText.textContent = active ? 'Photo' : 'Replay'

  const trigger = root.querySelector('[data-replay="photo"]')
  if (trigger) {
    trigger.setAttribute('aria-pressed', String(active))
    trigger.disabled = !canReplay || capturing
  }

  const gridEl = root.querySelector('[data-photo-el="grid"]')
  if (gridEl) gridEl.hidden = !active || !photoState.grid || cleanView

  const barEl = root.querySelector('[data-photo-el="bar"]')
  if (barEl) barEl.hidden = !active

  const hintsEl = root.querySelector('[data-photo-el="hints"]')
  if (hintsEl) hintsEl.hidden = !active

  const controlsEl = root.querySelector('.replay-controls')
  if (controlsEl) controlsEl.hidden = active

  const replayHintsEl = root.querySelector('.replay-hints')
  if (replayHintsEl) replayHintsEl.hidden = active

  const telemEl = root.querySelector('[data-r="telemetry"]')
  if (telemEl) telemEl.hidden = active

  if (active) {
    const momentEl = root.querySelector('[data-r="moment"]')
    if (momentEl) momentEl.hidden = true
  }

  const drawerEl = root.querySelector('.replay-drawer')
  if (drawerEl) drawerEl.hidden = active || !drawerOpen

  const gridBtn = root.querySelector('[data-photo="grid"]')
  if (gridBtn) {
    gridBtn.setAttribute('aria-pressed', String(Boolean(photoState?.grid)))
    gridBtn.disabled = !active || capturing
  }

  const captureBtn = root.querySelector('[data-photo="capture"]')
  if (captureBtn) {
    captureBtn.disabled = !active || !canReplay || capturing
    captureBtn.setAttribute('aria-busy', String(capturing))
  }
  const captureLabel = root.querySelector('[data-photo-el="capture-label"]')
  if (captureLabel) {
    captureLabel.textContent = capturing ? 'Saving…' : 'Save PNG'
  }

  const exitLabel = root.querySelector('[data-photo-el="exit-label"]')
  if (exitLabel) {
    exitLabel.textContent = capturing ? 'Cancel' : 'Back'
  }

  for (const sel of ['[data-photo="step-back"]', '[data-photo="step-forward"]']) {
    const el = root.querySelector(sel)
    if (el) el.disabled = !active || !canReplay || capturing
  }

  for (const camBtn of root.querySelectorAll('.replay-cam-btn')) {
    camBtn.disabled = capturing
  }

  const scrubber = root.querySelector('.replay-scrubber')
  if (scrubber) scrubber.disabled = !canReplay || capturing

  for (const pin of root.querySelectorAll('.replay-pin')) {
    pin.disabled = capturing
  }

  const statusEl = root.querySelector('[data-photo-el="status"]')
  const statusText = root.querySelector('[data-photo-el="status-text"]')
  if (statusEl && statusText) {
    if (active && capturing) {
      statusEl.hidden = false
      statusEl.classList.remove('is-saved')
      statusEl.classList.add('is-busy')
      statusText.textContent = 'Capturing clean still…'
    } else if (active && photoState.status === 'saved' && photoState.lastCapture) {
      const { width, height, bytes, filename } = photoState.lastCapture
      const sizePart = formatSavedBytes(bytes)
      statusEl.hidden = false
      statusEl.classList.remove('is-busy')
      statusEl.classList.add('is-saved')
      statusText.textContent = `Saved ${width}×${height} PNG${sizePart ? ` · ${sizePart}` : ''} · ${filename}`
    } else {
      statusEl.hidden = true
      statusEl.classList.remove('is-busy', 'is-saved')
      statusText.textContent = ''
    }
  }

  const noticeEl = root.querySelector('[data-photo-el="notice"]')
  const noticeText = root.querySelector('[data-photo-el="notice-text"]')
  if (noticeEl && noticeText) {
    const notice = photoState?.notice
    if (notice && notice.text) {
      noticeEl.hidden = false
      noticeEl.classList.toggle('is-error', notice.kind === 'error')
      noticeText.textContent = notice.text
    } else {
      noticeEl.hidden = true
      noticeEl.classList.remove('is-error')
      noticeText.textContent = ''
    }
  }
}

export function createReplayPhotoController({
  adapter,
  captureFrame = null,
  rememberCamera = null,
  getViewState = () => ({ cleanView: false, drawerOpen: false }),
  setViewState = () => {},
  onChange = () => {},
  onFlash = () => {},
  download = triggerLocalDownload,
  noticeDurationMs = DEFAULT_NOTICE_MS,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
} = {}) {
  let active = false
  let status = 'idle'
  let grid = false
  let lastCapture = null
  let notice = null
  let captureToken = 0
  let entrySnapshot = null
  let noticeTimer = null

  function clearNoticeTimer() {
    if (noticeTimer !== null) {
      clearTimer(noticeTimer)
      noticeTimer = null
    }
  }

  function scheduleNoticeDismiss() {
    clearNoticeTimer()
    if (!notice || !noticeDurationMs || noticeDurationMs <= 0) return
    noticeTimer = setTimer(() => {
      noticeTimer = null
      if (!notice) return
      notice = null
      emit()
    }, noticeDurationMs)
  }

  function getState() {
    return {
      active,
      status,
      grid,
      lastCapture: lastCapture ? { ...lastCapture } : null,
      notice: notice ? { ...notice } : null,
    }
  }

  function emit() {
    onChange(getState())
  }

  function restoreCameraOnce(snap) {
    if (!snap) return
    const fn = snap.restoreCamera
    snap.restoreCamera = null
    if (typeof fn === 'function') {
      try {
        fn()
        return
      } catch {
        // Fall through to adapter camera fallback
      }
    }
    if (adapter.getState().active && snap.camera) {
      adapter.setCamera(snap.camera)
    }
  }

  function enter() {
    const s = adapter.getState()
    if (!s.active || !s.canReplay) return false
    if (active) return true

    clearNoticeTimer()
    let restoreCamera = null
    if (typeof rememberCamera === 'function') {
      try {
        const candidate = rememberCamera()
        if (typeof candidate === 'function') restoreCamera = candidate
      } catch {
        restoreCamera = null
      }
    }

    const view = getViewState() || {}
    entrySnapshot = {
      wasPlaying: Boolean(s.playing),
      time: s.currentTime,
      camera: s.camera,
      view: {
        cleanView: Boolean(view.cleanView),
        drawerOpen: Boolean(view.drawerOpen),
      },
      restoreCamera,
    }

    active = true
    status = 'composing'
    grid = false
    lastCapture = null
    notice = null

    adapter.pause()
    setViewState({ cleanView: false, drawerOpen: false })
    emit()
    return true
  }

  function exit({ restore = true, nextNotice = null } = {}) {
    clearNoticeTimer()
    if (!active) {
      if (nextNotice) {
        notice = nextNotice
        scheduleNoticeDismiss()
        emit()
      }
      return false
    }

    captureToken++
    const snap = entrySnapshot
    entrySnapshot = null
    active = false
    status = 'idle'
    grid = false
    lastCapture = null
    notice = nextNotice

    if (restore && snap) {
      const replayActive = Boolean(adapter.getState().active)
      if (replayActive) {
        adapter.pause()
        adapter.seek(snap.time)
        restoreCameraOnce(snap)
      } else {
        snap.restoreCamera = null
      }
      setViewState(snap.view)
      if (replayActive) {
        if (snap.wasPlaying) adapter.play()
        else adapter.pause()
      }
    } else if (snap) {
      if (adapter.getState().active) restoreCameraOnce(snap)
      else snap.restoreCamera = null
    }

    scheduleNoticeDismiss()
    emit()
    return true
  }

  function abortForReplayClose() {
    clearNoticeTimer()
    captureToken++
    notice = null
    if (!active && !entrySnapshot) {
      status = 'idle'
      grid = false
      lastCapture = null
      return false
    }
    const snap = entrySnapshot
    entrySnapshot = null
    active = false
    status = 'idle'
    grid = false
    lastCapture = null
    if (snap) {
      if (adapter.getState().active) {
        adapter.seek(snap.time)
        restoreCameraOnce(snap)
      } else {
        snap.restoreCamera = null
      }
    }
    return true
  }

  function onReplayClosed() {
    clearNoticeTimer()
    captureToken++
    if (entrySnapshot) entrySnapshot.restoreCamera = null
    entrySnapshot = null
    active = false
    status = 'idle'
    grid = false
    lastCapture = null
    notice = null
  }

  function toggleGrid() {
    if (!active || status === 'capturing') return false
    grid = !grid
    emit()
    return grid
  }

  function markAdjusted() {
    if (!active || status !== 'saved') return
    status = 'composing'
    emit()
  }

  function dismissNotice() {
    if (!notice) return
    clearNoticeTimer()
    notice = null
    emit()
  }

  async function capture() {
    if (!active || status === 'capturing') {
      return { ok: false, reason: 'busy' }
    }
    const current = adapter.getState()
    if (!current.active || !current.canReplay) {
      exit({
        restore: true,
        nextNotice: { kind: 'error', text: 'Still capture unavailable — no replay frame ready.' },
      })
      return { ok: false, error: 'Replay frame unavailable' }
    }

    const token = ++captureToken
    status = 'capturing'
    notice = null
    clearNoticeTimer()
    adapter.pause()
    emit()

    try {
      if (typeof captureFrame !== 'function') {
        throw new Error('Still capture hook unavailable')
      }
      const blob = await captureFrame()
      if (token !== captureToken || !active || !adapter.getState().active) {
        return { ok: false, cancelled: true }
      }
      const meta = await validatePhotoBlob(blob)
      if (token !== captureToken || !active || !adapter.getState().active) {
        return { ok: false, cancelled: true }
      }
      const shotState = adapter.getState()
      const camObj = Array.isArray(shotState.cameras)
        ? shotState.cameras.find((c) => c.id === shotState.camera)
        : null
      const filename = buildPhotoFilename({
        route: shotState.telemetry?.route || '',
        area: shotState.telemetry?.area || '',
        camera: camObj?.label || shotState.camera,
        currentTime: shotState.currentTime,
        startTime: shotState.startTime,
      })
      download(blob, filename)
      if (typeof window !== 'undefined' && window.dispatchEvent && typeof CustomEvent === 'function')
        window.dispatchEvent(new CustomEvent('via-photo', { detail: blob }))
      lastCapture = {
        filename,
        width: meta.width,
        height: meta.height,
        bytes: meta.bytes,
        camera: shotState.camera,
        time: shotState.currentTime,
      }
      status = 'saved'
      onFlash()
      emit()
      return { ok: true, ...lastCapture }
    } catch (err) {
      if (token !== captureToken || !active) {
        return { ok: false, cancelled: true }
      }
      const reason = cleanErrorReason(err)
      exit({
        restore: true,
        nextNotice: {
          kind: 'error',
          text: `Still capture failed (${reason}). Replay restored.`,
        },
      })
      return { ok: false, error: reason }
    }
  }

  return {
    enter,
    exit,
    abortForReplayClose,
    onReplayClosed,
    capture,
    toggleGrid,
    markAdjusted,
    dismissNotice,
    getState,
    isActive: () => active,
    isCapturing: () => status === 'capturing',
    dispose() {
      onReplayClosed()
    },
  }
}
