export const PWA_PROMPT_STORAGE_KEY = 'via-lattea.pwa.prompt.v1'

const VALID_PROMPT_STATES = new Set(['dismissed', 'installed'])

/**
 * Detect whether the app is currently running as an installed standalone PWA.
 */
export function isStandalone(env = globalThis) {
  try {
    if (env?.navigator?.standalone === true) return true
    const mm = env?.matchMedia?.bind(env)
    if (typeof mm === 'function') {
      if (mm('(display-mode: standalone)')?.matches) return true
      if (mm('(display-mode: window-controls-overlay)')?.matches) return true
      const inHtmlFullscreen = Boolean(env?.document?.fullscreenElement || env?.document?.webkitFullscreenElement)
      if (mm('(display-mode: fullscreen)')?.matches && !inHtmlFullscreen) return true
    }
  } catch {
    // Ignore environments without matchMedia/navigator access
  }
  return false
}

/**
 * Distinguish install platforms:
 * - 'ios-safari'  (iPhone / iPad Safari)
 * - 'ios-other'   (Chrome, Firefox, Edge, or in-app webview on iOS/iPadOS)
 * - 'android'     (Android phone/tablet browsers)
 * - 'desktop'     (macOS / Windows / Linux desktop browsers)
 */
export function detectPlatform(ua = '', maxTouchPoints = 0, coarsePointer = false) {
  const s = String(ua || '')
  const touchPoints = Number(maxTouchPoints) || 0
  const isIOS = /iPhone|iPad|iPod/i.test(s) || (/(Macintosh|MacIntel)/i.test(s) && (touchPoints > 1 || Boolean(coarsePointer)))
  if (isIOS) {
    const isOtherIOSBrowser =
      /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA|FBAN|FBAV|Instagram|Twitter|WhatsApp|Snapchat|Line\/|MicroMessenger|LinkedInApp|TikTok|Brave/i.test(
        s,
      )
    const isSafariEngine = /Safari\//i.test(s) && /AppleWebKit/i.test(s)
    return !isOtherIOSBrowser && isSafariEngine ? 'ios-safari' : 'ios-other'
  }
  if (/Android/i.test(s)) return 'android'
  return 'desktop'
}

export function isMobilePlatform(platform) {
  return platform === 'ios-safari' || platform === 'ios-other' || platform === 'android'
}

export function readPromptState(env = globalThis) {
  try {
    const raw = env?.localStorage?.getItem(PWA_PROMPT_STORAGE_KEY)
    return VALID_PROMPT_STATES.has(raw) ? raw : null
  } catch {
    return null
  }
}

export function writePromptState(state, env = globalThis) {
  if (!VALID_PROMPT_STATES.has(state)) return false
  try {
    env?.localStorage?.setItem(PWA_PROMPT_STORAGE_KEY, state)
    return true
  } catch {
    return false
  }
}

/**
 * Pure UI visibility state machine for first-time and returning install UX.
 */
export function resolveInstallUI({ standalone = false, platform = 'desktop', promptState = null, hasDeferredPrompt = false }) {
  if (standalone || promptState === 'installed') {
    return {
      canInstall: false,
      showFirstTimeBanner: false,
      showHomeButton: false,
      showSettingsAction: false,
    }
  }
  const canInstall = isMobilePlatform(platform) || Boolean(hasDeferredPrompt)
  const isFirstTime = promptState !== 'dismissed'
  const showFirstTimeBanner = canInstall && isFirstTime
  return {
    canInstall,
    showFirstTimeBanner,
    showHomeButton: canInstall && !showFirstTimeBanner,
    showSettingsAction: canInstall,
  }
}

export function getInstallActionLabel(platform, hasDeferredPrompt = false) {
  if (hasDeferredPrompt) return 'Install app'
  if (platform === 'ios-safari' || platform === 'ios-other') return 'Add to Home Screen'
  return 'Install app'
}

const IOS_SHARE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="m8 7 4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>`
const ADD_HOME_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8"/><path d="M8 12h8"/></svg>`
const CHECK_BADGE_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`
const ANDROID_MENU_SVG = `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>`
const SAFARI_COMPASS_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polygon points="15.5 8.5 13.6 13.6 8.5 15.5 10.4 10.4 15.5 8.5"/></svg>`

/**
 * Build the HTML body for the platform-tailored visual Home Screen install guide.
 */
export function buildInstallGuideMarkup(platform, primary) {
  const isIOS = platform === 'ios-safari' || platform === 'ios-other'
  const subtitle = isIOS
    ? 'Launch Via Lattea full-screen right from your iPhone or iPad Home Screen.'
    : 'Launch Via Lattea full-screen directly from your Android Home Screen.'

  let steps
  if (platform === 'ios-safari') {
    steps = [
      {
        icon: IOS_SHARE_SVG,
        text: 'Tap the <strong>Share</strong> button in Safari\u2019s toolbar.',
      },
      {
        icon: ADD_HOME_SVG,
        text: 'Scroll down and tap <strong>Add to Home Screen</strong>.',
      },
      {
        icon: CHECK_BADGE_SVG,
        text: 'Tap <strong>Add</strong> in the top-right corner.',
      },
    ]
  } else if (platform === 'ios-other') {
    steps = [
      {
        icon: IOS_SHARE_SVG,
        text: 'Tap the <strong>Share</strong> button in your browser\u2019s address bar.',
      },
      {
        icon: ADD_HOME_SVG,
        text: 'Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.',
      },
      {
        icon: SAFARI_COMPASS_SVG,
        text: 'In an in-app browser without that option? Choose <strong>Open in Safari</strong> first, then share from Safari.',
      },
    ]
  } else {
    steps = [
      {
        icon: ANDROID_MENU_SVG,
        text: 'Tap your browser\u2019s menu button (<strong>\u22ee</strong>) in the top-right corner.',
      },
      {
        icon: ADD_HOME_SVG,
        text: 'Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>, then confirm <strong>Install</strong>.',
      },
    ]
  }

  const listMarkup = steps
    .map(
      (step, index) => `
      <li>
        <span class="pwa-step-num">${index + 1}</span>
        <span class="pwa-step-icon">${step.icon}</span>
        <span class="pwa-step-text">${step.text}</span>
      </li>`,
    )
    .join('')

  return `
    <div class="pwa-guide-hero">
      <img src="/icons/icon-192.png" width="56" height="56" alt="Via Lattea app icon" />
      <div>
        <strong>Via Lattea</strong>
        <p>${subtitle}</p>
      </div>
    </div>
    <ol class="pwa-guide-steps">${listMarkup}</ol>
    ${primary('Got it', 'close')}
  `
}

// Capture beforeinstallprompt immediately on module load so we never miss early browser firing.
let earlyDeferredPrompt = null
let earlyInstalled = false
const earlyListeners = new Set()

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    earlyDeferredPrompt = event
    for (const fn of earlyListeners) fn('beforeinstallprompt', event)
  })
  window.addEventListener('appinstalled', () => {
    earlyDeferredPrompt = null
    earlyInstalled = true
    for (const fn of earlyListeners) fn('appinstalled')
  })
}

export function registerServiceWorker(env = globalThis) {
  try {
    const sw = env?.navigator?.serviceWorker
    const loc = env?.location
    if (!sw || !loc) return
    const secure = loc.protocol === 'https:' || loc.hostname === 'localhost' || loc.hostname === '127.0.0.1'
    if (!secure) return
    const run = () => {
      sw.register('/sw.js', { scope: '/' }).catch(() => {})
    }
    if (env?.document?.readyState === 'complete') run()
    else env?.addEventListener?.('load', run, { once: true })
  } catch {
    // Ignore unsupported SW environments
  }
}

/**
 * Mount and coordinate Via Lattea's PWA install UX across #home and Settings.
 */
export function createPWA({ promptEl, homeBtn, show, primary, message, onStateChange } = {}) {
  let deferredPrompt = earlyDeferredPrompt
  let sessionState = readPromptState()
  if (earlyInstalled) {
    sessionState = 'installed'
    writePromptState('installed')
  }

  const getPlatform = () =>
    detectPlatform(
      typeof navigator !== 'undefined' ? navigator.userAgent : '',
      typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0,
      typeof matchMedia === 'function' ? matchMedia('(pointer: coarse)').matches : false,
    )

  const getState = () => {
    const standalone = isStandalone()
    const platform = getPlatform()
    const ui = resolveInstallUI({
      standalone,
      platform,
      promptState: sessionState,
      hasDeferredPrompt: Boolean(deferredPrompt),
    })
    return { standalone, platform, hasDeferredPrompt: Boolean(deferredPrompt), ...ui }
  }

  const syncDocumentClasses = (state) => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    root.classList.toggle('pwa-standalone', state.standalone)
    root.classList.toggle('pwa-mobile', isMobilePlatform(state.platform))
    root.classList.toggle('pwa-ios', state.platform === 'ios-safari' || state.platform === 'ios-other')
  }

  const syncUI = () => {
    const state = getState()
    syncDocumentClasses(state)
    const label = getInstallActionLabel(state.platform, state.hasDeferredPrompt)

    if (promptEl) {
      promptEl.hidden = !state.showFirstTimeBanner
      const cta = promptEl.querySelector('[data-act="pwa:install"]')
      if (cta) cta.textContent = label
    }

    if (homeBtn) {
      homeBtn.hidden = !state.showHomeButton
      const span = homeBtn.querySelector('span')
      if (span) span.textContent = label
      homeBtn.setAttribute('aria-label', `${label} — Via Lattea`)
    }

    onStateChange?.(state)
    return state
  }

  const persistState = (next) => {
    sessionState = next
    writePromptState(next)
    syncUI()
  }

  const dismissPrompt = () => {
    if (sessionState !== 'installed') persistState('dismissed')
    else syncUI()
  }

  const openGuide = (platform) => {
    if (sessionState !== 'installed') {
      sessionState = 'dismissed'
      writePromptState('dismissed')
      syncUI()
    }
    const isIOS = platform === 'ios-safari' || platform === 'ios-other'
    show?.('pwa-guide', isIOS ? 'Add to Home Screen' : 'Install Via Lattea', buildInstallGuideMarkup(platform, primary))
  }

  const install = async () => {
    const state = getState()
    if (state.standalone) return false

    if (deferredPrompt) {
      const promptEvent = deferredPrompt
      deferredPrompt = null
      earlyDeferredPrompt = null
      try {
        await promptEvent.prompt()
        const choice = await promptEvent.userChoice
        if (choice?.outcome === 'accepted') {
          persistState('installed')
          message?.('Via Lattea added to your Home Screen')
          return true
        }
        persistState('dismissed')
        return false
      } catch {
        // Fall through to manual platform guide if the native prompt could not open
        if (isMobilePlatform(state.platform)) {
          openGuide(state.platform)
        } else {
          syncUI()
        }
        return false
      }
    }

    if (isMobilePlatform(state.platform)) {
      openGuide(state.platform)
      return true
    }

    return false
  }

  const handleEarlyEvent = (type, event) => {
    if (type === 'beforeinstallprompt') {
      deferredPrompt = event
      // Browsers only fire beforeinstallprompt when the app is not currently installed.
      if (sessionState === 'installed') {
        sessionState = 'dismissed'
        writePromptState('dismissed')
      }
      syncUI()
    } else if (type === 'appinstalled') {
      deferredPrompt = null
      persistState('installed')
      message?.('Via Lattea installed on your Home Screen')
    }
  }
  earlyListeners.add(handleEarlyEvent)

  if (typeof matchMedia === 'function') {
    for (const query of ['(display-mode: standalone)', '(display-mode: fullscreen)']) {
      try {
        matchMedia(query).addEventListener?.('change', syncUI)
      } catch {
        // Ignore older browsers
      }
    }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('fullscreenchange', syncUI)
    document.addEventListener('webkitfullscreenchange', syncUI)
  }

  registerServiceWorker()
  syncUI()

  return {
    getState,
    getActionLabel: () => {
      const state = getState()
      return getInstallActionLabel(state.platform, state.hasDeferredPrompt)
    },
    canShowSettingsAction: () => getState().showSettingsAction,
    dismissPrompt,
    install,
    syncUI,
  }
}
