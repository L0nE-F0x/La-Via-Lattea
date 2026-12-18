export const settingOptions = {
  sport: ['Snowboard', 'Skis'],
  quality: ['High', 'Balanced', 'Performance'],
  clockRate: ['1', '6', '12', '30', '0'],
  weather: ['Live', 'Clear', 'Golden hour', 'Snowfall'],
  camera: ['Chase', 'Wide', 'First person'],
  motion: ['System', 'Reduced'],
  vibration: ['On', 'Off'],
  music: ['On', 'Off'],
  voices: ['On', 'Off'],
}

export function validPreference(name, value) {
  if (name === 'audio') return typeof value === 'boolean'
  return (
    typeof name === 'string' && Object.hasOwn(settingOptions, name) && settingOptions[name].includes(value)
  )
}

function preferences(saved) {
  const prefs = {
    sport: 'Snowboard',
    quality: 'High',
    clockRate: '12',
    weather: 'Live',
    camera: 'Chase',
    motion: 'System',
    vibration: 'On',
    music: 'On',
    voices: 'On',
    audio: true,
  }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return prefs
  for (const key of Object.keys(prefs)) {
    if (!Object.hasOwn(saved, key)) continue
    let value = saved[key]
    // Earlier clock options stored their display text instead of a rate.
    if (key === 'clockRate' && typeof value === 'string')
      value = value === 'Frozen' ? '0' : value.replace(/×$/, '')
    if (validPreference(key, value)) prefs[key] = value
  }
  if (prefs.weather === 'Clear' && !saved.clockRate) prefs.weather = 'Live'
  return prefs
}

const storageKey = 'viaSettings'
export function loadPreferences(env = globalThis) {
  let saved
  try {
    saved = JSON.parse(env.localStorage.getItem(storageKey))
  } catch {
    // A privacy setting can block access to the storage object itself.
  }
  return preferences(saved)
}

export function savePreferences(prefs, env = globalThis) {
  try {
    env.localStorage.setItem(storageKey, JSON.stringify(preferences(prefs)))
    return true
  } catch {
    return false
  }
}
