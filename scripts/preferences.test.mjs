import assert from 'node:assert/strict'
import test from 'node:test'
import { loadPreferences, savePreferences, settingOptions, validPreference } from '../src/preferences.js'

function browser(raw, coarse = false) {
  const store = new Map([['viaSettings', raw]])
  return {
    matchMedia: (q) => ({ matches: coarse && q === '(pointer:coarse)' }),
    localStorage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, value),
    },
  }
}

test('every menu choice round trips through viaSettings, including mute and a frozen clock', () => {
  const env = browser()
  const prefs = loadPreferences(env)
  assert.equal(prefs.quality, 'High')
  assert.equal(loadPreferences(browser(null, true)).quality, 'Performance')
  prefs.audio = false
  for (const [key, choices] of Object.entries(settingOptions)) {
    for (const value of choices) {
      assert(validPreference(key, value))
      prefs[key] = value
      assert(savePreferences(prefs, env))
      assert.deepEqual(loadPreferences(env), prefs)
    }
  }
  assert.deepEqual(JSON.parse(env.localStorage.getItem('viaSettings')), prefs)
})

test('old display labels and pre-clock clear weather migrate without losing current choices', () => {
  const read = (clockRate) => loadPreferences(browser(JSON.stringify({ weather: 'Clear', clockRate })))
  assert.equal(read().weather, 'Live')
  for (const [label, rate] of [
    ['6×', '6'],
    ['30×', '30'],
    ['Frozen', '0'],
    ['0', '0'],
  ]) {
    assert.equal(read(label).clockRate, rate)
    assert.equal(read(label).weather, 'Clear')
  }
})

test('malformed records fall back to defaults and invalid fields leave valid neighbours intact', () => {
  const defaults = loadPreferences(browser())
  for (const raw of ['{', 'null', 'true', '5', '"data"', '[]'])
    assert.deepEqual(loadPreferences(browser(raw)), defaults)
  const env = browser(
    '{"camera":"Wide","music":"Off","audio":"false","weather":[],"clockRate":"99×","__proto__":{}}',
  )
  const prefs = { ...defaults, camera: 'Wide', music: 'Off' }
  assert.deepEqual(loadPreferences(env), prefs)
  assert(!validPreference('constructor', 'Wide'))
  assert(!validPreference('audio', 'Off'))
  assert(!validPreference('clockRate', 'Frozen'))
  assert(savePreferences({ ...prefs, quality: null, unknown: true }, env))
  assert.deepEqual(JSON.parse(env.localStorage.getItem('viaSettings')), prefs)
})

test('blocked storage and quota errors leave a usable in-memory session', () => {
  const blocked = {
    get localStorage() {
      throw Error('Access denied')
    },
  }
  const prefs = loadPreferences(blocked)
  prefs.audio = false
  assert.equal(savePreferences(prefs, blocked), false)
  const full = browser()
  full.localStorage.setItem = () => {
    throw Error('Quota exceeded')
  }
  assert.equal(savePreferences(prefs, full), false)
  assert.equal(prefs.audio, false)
})
