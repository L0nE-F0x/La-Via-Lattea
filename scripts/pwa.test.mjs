import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import {
  PWA_PROMPT_STORAGE_KEY,
  isStandalone,
  detectPlatform,
  readPromptState,
  writePromptState,
  resolveInstallUI,
  getInstallActionLabel,
  buildInstallGuideMarkup,
} from '../src/pwa.js'

const root = resolve(import.meta.dirname, '..')

function mockStorage(initial = null) {
  const map = new Map()
  if (initial !== null) map.set(PWA_PROMPT_STORAGE_KEY, initial)
  return {
    localStorage: {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
    },
  }
}

function parsePngHeader(filePath) {
  const buf = readFileSync(filePath)
  const sig = buf.subarray(0, 8)
  assert.deepEqual(sig, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), `${filePath} must be valid PNG`)
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR')
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  const colorType = buf.readUInt8(25)
  const hasTransparencyChunk = buf.includes(Buffer.from('tRNS', 'ascii'))
  return { width, height, colorType, hasTransparencyChunk }
}

test('detectPlatform distinguishes iOS Safari, iPadOS desktop UA, iOS other browsers, Android, and desktop', () => {
  assert.equal(
    detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      5,
      true,
    ),
    'ios-safari',
  )
  // iPadOS requesting desktop site sends Macintosh UA with maxTouchPoints > 1
  assert.equal(
    detectPlatform(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
      5,
      true,
    ),
    'ios-safari',
  )
  // Real macOS desktop Safari has maxTouchPoints = 0 and fine pointer
  assert.equal(
    detectPlatform(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
      0,
      false,
    ),
    'desktop',
  )
  // Chrome on iOS
  assert.equal(
    detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0.6367.88 Mobile/15E148 Safari/604.1',
      5,
      true,
    ),
    'ios-other',
  )
  // Firefox on iOS
  assert.equal(
    detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/124.0 Mobile/15E148 Safari/605.1.15',
      5,
      true,
    ),
    'ios-other',
  )
  // iOS in-app WKWebView (no Safari token)
  assert.equal(
    detectPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 326.0.0',
      5,
      true,
    ),
    'ios-other',
  )
  // Android Chrome
  assert.equal(
    detectPlatform(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
      5,
      true,
    ),
    'android',
  )
  // Desktop Chrome
  assert.equal(
    detectPlatform(
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      0,
      false,
    ),
    'desktop',
  )
})

test('isStandalone checks navigator.standalone and display-mode media queries', () => {
  assert.equal(isStandalone({ navigator: { standalone: true } }), true)
  assert.equal(
    isStandalone({
      navigator: { standalone: false },
      matchMedia: (q) => ({ matches: q === '(display-mode: standalone)' }),
    }),
    true,
  )
  assert.equal(
    isStandalone({
      navigator: { standalone: false },
      document: { fullscreenElement: null },
      matchMedia: (q) => ({ matches: q === '(display-mode: fullscreen)' }),
    }),
    true,
  )
  // Regular browser tab entering HTML Fullscreen API must NOT be misclassified as standalone PWA
  assert.equal(
    isStandalone({
      navigator: { standalone: false },
      document: { fullscreenElement: {} },
      matchMedia: (q) => ({ matches: q === '(display-mode: fullscreen)' }),
    }),
    false,
  )
  assert.equal(
    isStandalone({
      navigator: { standalone: false },
      document: { webkitFullscreenElement: {} },
      matchMedia: (q) => ({ matches: q === '(display-mode: fullscreen)' }),
    }),
    false,
  )
  assert.equal(
    isStandalone({
      navigator: { standalone: false },
      matchMedia: () => ({ matches: false }),
    }),
    false,
  )
})

test('prompt state persists safely and handles blocked storage gracefully', () => {
  const env = mockStorage()
  assert.equal(readPromptState(env), null)
  assert.equal(writePromptState('dismissed', env), true)
  assert.equal(readPromptState(env), 'dismissed')
  assert.equal(writePromptState('installed', env), true)
  assert.equal(readPromptState(env), 'installed')
  assert.equal(writePromptState('bogus', env), false)
  assert.equal(readPromptState(mockStorage('corrupt')), null)

  const blocked = {
    get localStorage() {
      throw new Error('SecurityError')
    },
  }
  assert.equal(readPromptState(blocked), null)
  assert.equal(writePromptState('dismissed', blocked), false)
})

test('resolveInstallUI transitions cleanly across first-time, returning, desktop, and standalone modes', () => {
  // First-time mobile visitors see the immediate main-menu proposal card
  for (const platform of ['ios-safari', 'ios-other', 'android']) {
    assert.deepEqual(
      resolveInstallUI({ standalone: false, platform, promptState: null, hasDeferredPrompt: false }),
      {
        canInstall: true,
        showFirstTimeBanner: true,
        showHomeButton: false,
        showSettingsAction: true,
      },
    )
    // Returning visitors after dismissal see persistent home button + settings row, never the first-time card
    assert.deepEqual(
      resolveInstallUI({ standalone: false, platform, promptState: 'dismissed', hasDeferredPrompt: false }),
      {
        canInstall: true,
        showFirstTimeBanner: false,
        showHomeButton: true,
        showSettingsAction: true,
      },
    )
    // Once installed (appinstalled / accepted native install), ALL install UI hides
    assert.deepEqual(
      resolveInstallUI({ standalone: false, platform, promptState: 'installed', hasDeferredPrompt: false }),
      {
        canInstall: false,
        showFirstTimeBanner: false,
        showHomeButton: false,
        showSettingsAction: false,
      },
    )
  }

  // Desktop without beforeinstallprompt stays clean with no install chrome
  assert.deepEqual(
    resolveInstallUI({ standalone: false, platform: 'desktop', promptState: null, hasDeferredPrompt: false }),
    {
      canInstall: false,
      showFirstTimeBanner: false,
      showHomeButton: false,
      showSettingsAction: false,
    },
  )

  // Desktop with beforeinstallprompt supports first-time + returning flows
  assert.deepEqual(
    resolveInstallUI({ standalone: false, platform: 'desktop', promptState: null, hasDeferredPrompt: true }),
    {
      canInstall: true,
      showFirstTimeBanner: true,
      showHomeButton: false,
      showSettingsAction: true,
    },
  )
  assert.deepEqual(
    resolveInstallUI({ standalone: false, platform: 'desktop', promptState: 'dismissed', hasDeferredPrompt: true }),
    {
      canInstall: true,
      showFirstTimeBanner: false,
      showHomeButton: true,
      showSettingsAction: true,
    },
  )

  // Standalone mode NEVER shows any install prompt, home button, or settings action
  for (const platform of ['ios-safari', 'ios-other', 'android', 'desktop']) {
    assert.deepEqual(
      resolveInstallUI({ standalone: true, platform, promptState: null, hasDeferredPrompt: true }),
      {
        canInstall: false,
        showFirstTimeBanner: false,
        showHomeButton: false,
        showSettingsAction: false,
      },
    )
  }
})

test('install action labels and visual guide markup match each platform', () => {
  assert.equal(getInstallActionLabel('ios-safari', false), 'Add to Home Screen')
  assert.equal(getInstallActionLabel('ios-other', false), 'Add to Home Screen')
  assert.equal(getInstallActionLabel('android', true), 'Install app')
  assert.equal(getInstallActionLabel('android', false), 'Install app')
  assert.equal(getInstallActionLabel('desktop', true), 'Install app')

  const primary = (label, act) => `<button data-act="${act}">${label}</button>`
  const iosSafariGuide = buildInstallGuideMarkup('ios-safari', primary)
  assert.match(iosSafariGuide, /\/icons\/icon-192\.png/)
  assert.match(iosSafariGuide, /Share/)
  assert.match(iosSafariGuide, /Add to Home Screen/)
  assert.match(iosSafariGuide, /Safari/)

  const iosOtherGuide = buildInstallGuideMarkup('ios-other', primary)
  assert.match(iosOtherGuide, /Open in Safari/)
  assert.match(iosOtherGuide, /Add to Home Screen/)

  const androidGuide = buildInstallGuideMarkup('android', primary)
  assert.match(androidGuide, /Install app/)
  assert.match(androidGuide, /Add to Home screen/)
})

test('manifest.webmanifest is valid and all icon & screenshot assets exist with exact opaque PNG headers', () => {
  const manifestPath = resolve(root, 'public/manifest.webmanifest')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))

  assert.equal(manifest.id, '/')
  assert.equal(manifest.name, 'Via Lattea')
  assert.equal(manifest.short_name, 'Via Lattea')
  assert.equal(manifest.start_url, '/?source=pwa')
  assert.equal(manifest.scope, '/')
  assert.equal(manifest.display, 'standalone')
  assert.deepEqual(manifest.display_override, ['fullscreen', 'standalone'])
  assert.equal(manifest.background_color, '#091525')
  assert.equal(manifest.theme_color, '#091525')
  assert(Array.isArray(manifest.icons) && manifest.icons.length === 4)

  const expectedIcons = [
    ['/icons/icon-192.png', 192, 'any'],
    ['/icons/icon-512.png', 512, 'any'],
    ['/icons/icon-maskable-192.png', 192, 'maskable'],
    ['/icons/icon-maskable-512.png', 512, 'maskable'],
  ]
  for (const [src, size, purpose] of expectedIcons) {
    const entry = manifest.icons.find((ic) => ic.src === src)
    assert(entry, `manifest missing icon ${src}`)
    assert.equal(entry.sizes, `${size}x${size}`)
    assert.equal(entry.type, 'image/png')
    assert.equal(entry.purpose, purpose)
    const filePath = resolve(root, 'public', src.slice(1))
    assert(existsSync(filePath), `missing file ${filePath}`)
    const header = parsePngHeader(filePath)
    assert.equal(header.width, size)
    assert.equal(header.height, size)
    assert.equal(header.colorType, 2, `${src} must be opaque RGB (colorType 2)`)
    assert.equal(header.hasTransparencyChunk, false, `${src} must not contain tRNS alpha chunk`)
  }

  // Strictly opaque 180x180 apple-touch-icon.png (zero alpha so iOS never fills black corners)
  const appleIconPath = resolve(root, 'public/icons/apple-touch-icon.png')
  assert(existsSync(appleIconPath), 'missing apple-touch-icon.png')
  const appleHeader = parsePngHeader(appleIconPath)
  assert.equal(appleHeader.width, 180)
  assert.equal(appleHeader.height, 180)
  assert.equal(appleHeader.colorType, 2, 'apple-touch-icon.png must be opaque RGB (no alpha channel)')
  assert.equal(appleHeader.hasTransparencyChunk, false)

  // Verify manifest screenshots exist
  assert(Array.isArray(manifest.screenshots) && manifest.screenshots.length >= 1)
  for (const shot of manifest.screenshots) {
    assert(existsSync(resolve(root, 'public', shot.src.slice(1))), `missing screenshot ${shot.src}`)
  }
})

test('service worker has valid syntax, skips Range and /progress/ requests, and never precaches heavy GLBs', () => {
  const swPath = resolve(root, 'public/sw.js')
  const source = readFileSync(swPath, 'utf8')
  // Verify syntactically valid JS
  assert.doesNotThrow(() => new vm.Script(source, { filename: 'sw.js' }))
  assert.match(source, /skipWaiting/)
  assert.match(source, /clients\.claim/)
  assert.match(source, /headers\.has\(['"]range['"]\)/)
  assert.match(source, /\/progress\//)
  assert.doesNotMatch(source, /\.glb\b/)
  assert.doesNotMatch(source, /\.vl\b/)
  assert.doesNotMatch(source, /\/audio\//)
})

test('index.html and netlify.toml wire PWA manifest, iOS meta tags, and cache headers', () => {
  const html = readFileSync(resolve(root, 'index.html'), 'utf8')
  assert.match(html, /<link rel="manifest" href="\/manifest\.webmanifest"/)
  assert.match(html, /<link rel="apple-touch-icon" sizes="180x180" href="\/icons\/apple-touch-icon\.png"/)
  assert.match(html, /name="apple-mobile-web-app-capable" content="yes"/)
  assert.match(html, /name="mobile-web-app-capable" content="yes"/)
  assert.match(html, /name="apple-mobile-web-app-status-bar-style" content="black-translucent"/)
  assert.match(html, /name="apple-mobile-web-app-title" content="Via Lattea"/)

  const toml = readFileSync(resolve(root, 'netlify.toml'), 'utf8')
  assert.match(toml, /for = "\/sw\.js"[\s\S]*?no-cache, no-store, must-revalidate/)
  assert.match(toml, /for = "\/manifest\.webmanifest"[\s\S]*?application\/manifest\+json; charset=utf-8/)
  assert.match(toml, /for = "\/icons\/\*"[\s\S]*?immutable/)
})
