const STORAGE_KEY = 'viaStats'
const SCHEMA_VERSION = 1
const MAX_HISTORY_SESSION = 80
const MAX_HISTORY_STORED = 50
const MAX_VISITED_PISTES = 128
const MAX_VISITED_LIFTS = 64
const MAX_VISITED_AREAS = 16

const SESTRIERE_LIFTS = new Set([
  'Baby 1',
  'Baby 2',
  'Cit Roc',
  'Garnel',
  'Jolly',
  'Jolly DX',
  'Principi',
  'Sestriere - Fraiteve',
  'Sises',
])

const SESTRIERE_PISTES = new Set([
  'Piste 1',
  'Piste 1 bis',
  'Piste 1 tris',
  'Piste 2',
  'Piste 3',
  'Piste 3 bis',
  'Piste 32',
  'Piste 4',
  'Piste 4 bis',
  'Piste 5 alta',
  'Piste 5 bassa',
  'Piste 8',
  'Piste 82 bassa',
  'Baby dx',
  'Baby sx',
  'Boulevard Garnel',
  'Boulevard Golf',
  'Jolly',
  'Kandahar Agnelli',
  'Kandahar Nasi bis',
  'La Ciclabile alta',
  'Principi DX',
  'Principi SX',
  'Standard',
  'ex pista 7 (Grangesises)',
  'Sestriere Snowpark',
])

function nonNeg(v, fallback = 0) {
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

function nonNegInt(v, fallback = 0) {
  return Math.floor(nonNeg(v, fallback))
}

function round1(v) {
  return Math.round(nonNeg(v) * 10) / 10
}

function cleanText(v, maxLen = 96) {
  if (typeof v !== 'string') return ''
  return v.trim().slice(0, maxLen)
}

function cleanList(raw, limit) {
  if (!Array.isArray(raw)) return []
  const out = []
  const seen = new Set()
  for (const item of raw) {
    const s = cleanText(item, 64)
    if (!s || seen.has(s)) continue
    seen.add(s)
    out.push(s)
    if (out.length >= limit) break
  }
  return out
}

function addUnique(list, value, limit) {
  const s = cleanText(value, 64)
  if (!s || list.includes(s)) return false
  if (list.length >= limit) return false
  list.push(s)
  return true
}

export function isInParkZone(p, park = null) {
  if (!Array.isArray(p) || p.length < 2 || !park || typeof park !== 'object') return false
  const { startPoint, endPoint, halfWidth } = park
  if (!Array.isArray(startPoint) || !Array.isArray(endPoint)) return false
  const width = Number(halfWidth)
  if (!Number.isFinite(width) || width <= 0) return false
  const [x, z] = p
  const [ax, az] = startPoint
  const [bx, bz] = endPoint
  const vx = bx - ax
  const vz = bz - az
  const len2 = vx * vx + vz * vz
  if (len2 < 1e-6) return Math.hypot(x - ax, z - az) <= width
  const u = ((x - ax) * vx + (z - az) * vz) / len2
  if (u < 0 || u > 1) return false
  const px = ax + vx * u
  const pz = az + vz * u
  return Math.hypot(x - px, z - pz) <= width
}

export function isSestriereLocation(area, route, lift, p = null, park = null) {
  if (area === 'Sestriere') return true
  if (park?.area === 'Sestriere' && p && isInParkZone(p, park)) return true
  if (route && (SESTRIERE_PISTES.has(route) || /sestriere|snowpark|kandahar|cit roc/i.test(route))) return true
  if (lift && SESTRIERE_LIFTS.has(lift)) return true
  return false
}

export function createEmptySestriereStats() {
  return {
    verticalDropM: 0,
    distanceM: 0,
    tricksLanded: 0,
    bestTrickPoints: 0,
    topSpeedKmh: 0,
    parkHits: 0,
    longestJumpM: 0,
    linesLinked: 0,
    pistes: [],
    lifts: [],
  }
}

export function createEmptyBucket() {
  return {
    points: 0,
    bestLinkedTurns: 0,
    turnPoints: 0,
    verticalDropM: 0,
    distanceM: 0,
    switchDistanceM: 0,
    powderDistanceM: 0,
    groomedDistanceM: 0,
    topSpeedKmh: 0,
    airTimeS: 0,
    longestAirS: 0,
    highestAirM: 0,
    longestJumpM: 0,
    tricksLanded: 0,
    cleanLandings: 0,
    savedLandings: 0,
    flipsLanded: 0,
    grabsLanded: 0,
    spinsLanded: 0,
    switchLandings: 0,
    bestSpinDeg: 0,
    bestTrickPoints: 0,
    bestTrickLabel: '',
    wipeouts: 0,
    runsCompleted: 0,
    liftsRidden: 0,
    parkHits: 0,
    currentStreak: 0,
    bestStreak: 0,
    rideTimeS: 0,
    pistesVisited: [],
    liftsVisited: [],
    areasVisited: [],
    sestriere: createEmptySestriereStats(),
  }
}

function normalizeSestriere(raw) {
  const base = createEmptySestriereStats()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base
  return {
    verticalDropM: round1(raw.verticalDropM),
    distanceM: round1(raw.distanceM),
    tricksLanded: nonNegInt(raw.tricksLanded),
    bestTrickPoints: nonNegInt(raw.bestTrickPoints),
    topSpeedKmh: round1(raw.topSpeedKmh),
    parkHits: nonNegInt(raw.parkHits),
    longestJumpM: round1(raw.longestJumpM),
    linesLinked: nonNegInt(raw.linesLinked),
    pistes: cleanList(raw.pistes, MAX_VISITED_PISTES),
    lifts: cleanList(raw.lifts, MAX_VISITED_LIFTS),
  }
}

export function normalizeBucket(raw) {
  const base = createEmptyBucket()
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base
  return {
    points: nonNegInt(raw.points),
    bestLinkedTurns: nonNegInt(raw.bestLinkedTurns),
    turnPoints: nonNegInt(raw.turnPoints),
    verticalDropM: round1(raw.verticalDropM),
    distanceM: round1(raw.distanceM),
    switchDistanceM: round1(raw.switchDistanceM),
    powderDistanceM: round1(raw.powderDistanceM),
    groomedDistanceM: round1(raw.groomedDistanceM),
    topSpeedKmh: round1(raw.topSpeedKmh),
    airTimeS: round1(raw.airTimeS),
    longestAirS: round1(raw.longestAirS),
    highestAirM: round1(raw.highestAirM),
    longestJumpM: round1(raw.longestJumpM),
    tricksLanded: nonNegInt(raw.tricksLanded),
    cleanLandings: nonNegInt(raw.cleanLandings),
    savedLandings: nonNegInt(raw.savedLandings),
    flipsLanded: nonNegInt(raw.flipsLanded),
    grabsLanded: nonNegInt(raw.grabsLanded),
    spinsLanded: nonNegInt(raw.spinsLanded),
    switchLandings: nonNegInt(raw.switchLandings),
    bestSpinDeg: nonNegInt(raw.bestSpinDeg),
    bestTrickPoints: nonNegInt(raw.bestTrickPoints),
    bestTrickLabel: cleanText(raw.bestTrickLabel, 96),
    wipeouts: nonNegInt(raw.wipeouts),
    runsCompleted: nonNegInt(raw.runsCompleted),
    liftsRidden: nonNegInt(raw.liftsRidden),
    parkHits: nonNegInt(raw.parkHits),
    currentStreak: nonNegInt(raw.currentStreak),
    bestStreak: nonNegInt(raw.bestStreak),
    rideTimeS: round1(raw.rideTimeS),
    pistesVisited: cleanList(raw.pistesVisited, MAX_VISITED_PISTES),
    liftsVisited: cleanList(raw.liftsVisited, MAX_VISITED_LIFTS),
    areasVisited: cleanList(raw.areasVisited, MAX_VISITED_AREAS),
    sestriere: normalizeSestriere(raw.sestriere),
  }
}

export function grabLabel(grab, skis = false) {
  if (typeof grab === 'string') return cleanText(grab, 32)
  if (grab === 1) return skis ? 'Left grab' : 'Indy'
  if (grab === -1) return skis ? 'Right grab' : 'Melon'
  return ''
}

export function formatTrickLabel({
  skis = false,
  flip = 0,
  grab = 0,
  degrees = 0,
  switchLanding = false,
  save = false,
  feature = '',
  trick = '',
  label = '',
} = {}) {
  const custom = cleanText(label, 96)
  if (custom) return custom
  const turn = flip > 0 ? 'Frontflip' : flip < 0 ? 'Backflip' : ''
  const hold = grabLabel(grab, skis)
  const feat = cleanText(feature, 40)
  const named = cleanText(trick, 40)
  const base = !turn && !hold && !feat && !named ? (degrees ? 'Spin' : skis ? 'Straight air' : 'Ollie') : ''
  const parts = [
    save && 'Saved',
    feat,
    named,
    turn,
    hold,
    base,
    degrees > 0 && `${Math.round(degrees)}°`,
    switchLanding && 'Switch',
  ].filter(Boolean)
  return parts.join(' · ') || 'Ollie'
}

export function wipeoutReasonLabel(kind) {
  return (
    {
      edge: 'Caught edge',
      'under-rotated': 'Under-rotated flip',
      tree: 'Tree impact',
      rock: 'Rock impact',
      ski: 'Skier collision',
      board: 'Rider collision',
      walk: 'Pedestrian collision',
      obstacle: 'Obstacle impact',
    }[kind] || 'Wipeout'
  )
}

export function jumpZoneLabel(zone) {
  return { deck: 'Deck', landing: 'Landing', runout: 'Runout' }[zone] || ''
}

function normalizeHistoryEntry(raw, fallbackSeq = 1) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const outcome = ['clean', 'saved', 'wipeout'].includes(raw.outcome) ? raw.outcome : 'clean'
  const flip = raw.flip > 0 ? 1 : raw.flip < 0 ? -1 : 0
  const degrees = nonNegInt(raw.degrees)
  const grab = grabLabel(raw.grab)
  const feature = cleanText(raw.feature, 40)
  const jumpSize = ['S', 'M', 'L'].includes(raw.jumpSize) ? raw.jumpSize : ''
  const jumpDistanceM = round1(raw.jumpDistanceM)
  const jumpZone = ['deck', 'landing', 'runout'].includes(raw.jumpZone) ? raw.jumpZone : ''
  const slideDistanceM = round1(raw.slideDistanceM)
  const switchLanding = Boolean(raw.switchLanding)
  const wipeoutKind = cleanText(raw.wipeoutKind, 32)
  const label =
    cleanText(raw.label, 96) ||
    (outcome === 'wipeout'
      ? wipeoutReasonLabel(wipeoutKind)
      : formatTrickLabel({ flip, grab, degrees, switchLanding, save: outcome === 'saved', feature }))
  return {
    id: cleanText(raw.id, 32) || `tr-${fallbackSeq}`,
    seq: nonNegInt(raw.seq, fallbackSeq),
    timestamp: nonNeg(raw.timestamp, 0),
    gameTime: Number.isFinite(Number(raw.gameTime)) ? round1(Number(raw.gameTime)) : null,
    replayTime: Number.isFinite(Number(raw.replayTime)) ? round1(Number(raw.replayTime)) : null,
    hour: Number.isFinite(Number(raw.hour)) ? Math.round(Number(raw.hour) * 100) / 100 : null,
    area: cleanText(raw.area, 48) || 'Sestriere',
    route: cleanText(raw.route, 64) || 'On piste',
    outcome,
    label,
    points: outcome === 'wipeout' ? 0 : nonNegInt(raw.points),
    degrees,
    flip,
    grab,
    feature,
    jumpSize,
    jumpDistanceM,
    jumpZone,
    slideDistanceM,
    switchLanding,
    airTimeS: round1(raw.airTimeS),
    airHeightM: round1(raw.airHeightM),
    speedKmh: nonNegInt(raw.speedKmh),
    wipeoutKind,
    inCurrentSession: false,
  }
}

export function loadStoredStats(env = globalThis) {
  let saved
  try {
    saved = JSON.parse(env.localStorage.getItem(STORAGE_KEY))
  } catch {
    // Private browsing or blocked storage falls back to an in-memory session.
  }
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return { version: SCHEMA_VERSION, lifetime: createEmptyBucket(), history: [] }
  }
  const lifetime = normalizeBucket(saved.lifetime)
  const rawHistory = Array.isArray(saved.history) ? saved.history : []
  const history = []
  for (let i = 0; i < rawHistory.length && history.length < MAX_HISTORY_STORED; i++) {
    const entry = normalizeHistoryEntry(rawHistory[i], rawHistory.length - i)
    if (entry) history.push(entry)
  }
  return { version: SCHEMA_VERSION, lifetime, history }
}

export function saveStoredStats(payload, env = globalThis) {
  try {
    const clean = {
      version: SCHEMA_VERSION,
      lifetime: normalizeBucket(payload.lifetime),
      history: (Array.isArray(payload.history) ? payload.history : [])
        .slice(0, MAX_HISTORY_STORED)
        .map((entry, idx) => normalizeHistoryEntry(entry, idx + 1))
        .filter(Boolean),
    }
    env.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean))
    return true
  } catch {
    return false
  }
}

export function formatDistance(metres) {
  const m = nonNeg(metres)
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`
  return `${Math.round(m).toLocaleString('en-US')} m`
}

export function formatVertical(metres) {
  return `${Math.round(nonNeg(metres)).toLocaleString('en-US')} m`
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(nonNeg(seconds)))
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const rem = s % 60
  if (m < 60) return `${m}m ${String(rem).padStart(2, '0')}s`
  const h = Math.floor(m / 60)
  return `${h}h ${String(m % 60).padStart(2, '0')}m`
}

export function formatTimecode(seconds) {
  const total = Math.max(0, Number(seconds) || 0)
  const mins = Math.floor(total / 60)
  const secs = total - mins * 60
  return `${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`
}

export function formatResortClock(hour) {
  if (!Number.isFinite(Number(hour))) return '09:00'
  const clamped = ((Number(hour) % 24) + 24) % 24
  const h = Math.floor(clamped)
  const m = Math.floor((clamped - h) * 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function cleanLandingRate(bucket) {
  const attempts = nonNegInt(bucket?.tricksLanded) + nonNegInt(bucket?.wipeouts)
  if (!attempts) return null
  return Math.round((nonNegInt(bucket?.tricksLanded) / attempts) * 100)
}

function cloneBucket(b) {
  return {
    ...b,
    pistesVisited: [...b.pistesVisited],
    liftsVisited: [...b.liftsVisited],
    areasVisited: [...b.areasVisited],
    sestriere: {
      ...b.sestriere,
      pistes: [...b.sestriere.pistes],
      lifts: [...b.sestriere.lifts],
    },
  }
}

export function createRiderStats(env = globalThis) {
  const stored = loadStoredStats(env)
  let lifetime = stored.lifetime
  let session = createEmptyBucket()
  let sessionHistory = []
  let lifetimeHistory = stored.history
  let seq = lifetimeHistory.reduce((m, e) => Math.max(m, e.seq || 0), 0)
  let storageAvailable = true
  let dirty = false
  let lastPersistMs = 0
  let activeRun = null
  const listeners = new Set()

  function emit(event) {
    for (const fn of listeners) fn(event)
  }

  function flush(force = false) {
    if (!dirty && !force) return storageAvailable
    const now = Date.now()
    if (!force && now - lastPersistMs < 2000) return storageAvailable
    lastPersistMs = now
    dirty = false
    storageAvailable = saveStoredStats({ lifetime, history: lifetimeHistory }, env)
    return storageAvailable
  }

  function applyBoth(fn) {
    fn(session)
    fn(lifetime)
    dirty = true
  }

  function ensureActiveRun(area, route, gameTime) {
    const cleanRoute = cleanText(route, 64)
    if (!cleanRoute) return
    if (!activeRun || activeRun.route !== cleanRoute) {
      activeRun = {
        route: cleanRoute,
        area: cleanText(area, 48) || 'Sestriere',
        startTime: nonNeg(gameTime),
        verticalDropM: 0,
        distanceM: 0,
        topSpeedKmh: 0,
        tricks: 0,
        points: 0,
      }
    }
  }

  function recordMotion({
    dt = 0,
    distanceM = 0,
    verticalDropM = 0,
    speedKmh = 0,
    isSwitch = false,
    surface = 'groomed',
    air = 0,
    area = 'Sestriere',
    route = '',
    piste = '',
    gameTime = 0,
  }) {
    if (dt <= 0 || dt > 1.5) return
    const dist = nonNeg(distanceM)
    const drop = nonNeg(verticalDropM)
    const speed = nonNeg(speedKmh)
    const pisteName = cleanText(piste || route, 64)
    const inSestriere = isSestriereLocation(area, pisteName || route, '')

    applyBoth((b) => {
      b.rideTimeS += dt
      b.distanceM += dist
      if (isSwitch) b.switchDistanceM += dist
      if (surface === 'powder') b.powderDistanceM += dist
      else b.groomedDistanceM += dist
      b.verticalDropM += drop
      if (speed > b.topSpeedKmh) b.topSpeedKmh = round1(speed)
      if (air > 0.05) {
        b.airTimeS += dt
        if (air > b.highestAirM) b.highestAirM = round1(air)
      }
      addUnique(b.areasVisited, area, MAX_VISITED_AREAS)
      if (pisteName && pisteName !== 'On piste' && pisteName !== 'Off piste') {
        addUnique(b.pistesVisited, pisteName, MAX_VISITED_PISTES)
      }
      if (inSestriere) {
        b.sestriere.distanceM += dist
        b.sestriere.verticalDropM += drop
        if (speed > b.sestriere.topSpeedKmh) b.sestriere.topSpeedKmh = round1(speed)
        if (pisteName && pisteName !== 'On piste' && pisteName !== 'Off piste') {
          addUnique(b.sestriere.pistes, pisteName, MAX_VISITED_PISTES)
        }
      }
    })

    if (route) {
      ensureActiveRun(area, route, gameTime)
      if (activeRun) {
        activeRun.distanceM += dist
        activeRun.verticalDropM += drop
        if (speed > activeRun.topSpeedKmh) activeRun.topSpeedKmh = round1(speed)
      }
    }
  }

  function recordJumpAir({ airTimeS = 0, airHeightM = 0 } = {}) {
    const t = round1(airTimeS)
    const h = round1(airHeightM)
    if (t <= 0 && h <= 0) return
    applyBoth((b) => {
      if (t > b.longestAirS) b.longestAirS = t
      if (h > b.highestAirM) b.highestAirM = h
    })
  }

  function pushHistory(entry) {
    const stamped = { ...entry, inCurrentSession: true }
    sessionHistory.unshift(stamped)
    if (sessionHistory.length > MAX_HISTORY_SESSION) sessionHistory.length = MAX_HISTORY_SESSION
    lifetimeHistory.unshift(stamped)
    if (lifetimeHistory.length > MAX_HISTORY_STORED) lifetimeHistory.length = MAX_HISTORY_STORED
  }

  function recordTrick({
    skis = false,
    points = 0,
    degrees = 0,
    grab = 0,
    flip = 0,
    save = false,
    switchLanding = false,
    feature = '',
    jump = null,
    jumpSize = '',
    jumpDistanceM = 0,
    jumpZone = '',
    trick = '',
    slideDistanceM = 0,
    label = '',
    airTimeS = 0,
    airHeightM = 0,
    speedKmh = 0,
    area = 'Sestriere',
    route = 'On piste',
    piste = '',
    gameTime = null,
    replayTime = null,
    hour = null,
  } = {}) {
    const pts = nonNegInt(points)
    const deg = nonNegInt(degrees)
    const flipDir = flip > 0 ? 1 : flip < 0 ? -1 : 0
    const grabText = grabLabel(grab, skis)
    const parkJump = jump && typeof jump === 'object' ? jump : null
    const featText = cleanText(feature || parkJump?.name || parkJump?.feature, 40)
    const sizeRaw = String(parkJump?.size || jumpSize || '').toUpperCase()
    const cleanSize = ['S', 'M', 'L'].includes(sizeRaw) ? sizeRaw : ''
    const cleanDist = round1(parkJump?.distance ?? jumpDistanceM)
    // Metres along a box or a rail. Keep them out of the longest jump.
    const cleanSlide = round1(slideDistanceM)
    const zoneRaw = String(parkJump?.zone || jumpZone || '').toLowerCase()
    const cleanZone = ['deck', 'landing', 'runout'].includes(zoneRaw) ? zoneRaw : ''
    const finalAirTime = round1(parkJump?.time ?? parkJump?.airtime ?? airTimeS)
    const finalAirHeight = round1(parkJump?.peak ?? parkJump?.height ?? airHeightM)
    const finalSpeedKmh =
      parkJump && Number.isFinite(Number(parkJump.speed))
        ? nonNegInt(Math.round(Number(parkJump.speed) * 3.6))
        : nonNegInt(speedKmh)
    const isParkHit = Boolean(parkJump || featText || cleanSize || cleanDist > 0 || cleanSlide > 0)
    const cleanArea = cleanText(area, 48) || 'Sestriere'
    const cleanRoute = cleanText(route, 64) || 'On piste'
    const pisteName = cleanText(piste || (/snowpark/i.test(cleanRoute) ? '' : cleanRoute), 64)
    const fullLabel = formatTrickLabel({
      skis,
      flip: flipDir,
      grab: grabText,
      degrees: deg,
      switchLanding: Boolean(switchLanding),
      save: Boolean(save),
      feature: featText,
      trick,
      label,
    })
    const inSestriere = isSestriereLocation(cleanArea, pisteName || cleanRoute, '')

    seq += 1
    const entry = {
      id: `tr-${seq}`,
      seq,
      timestamp: Date.now(),
      gameTime: gameTime === null ? null : round1(gameTime),
      replayTime: replayTime === null ? (gameTime === null ? null : round1(gameTime)) : round1(replayTime),
      hour: hour === null ? null : Math.round(Number(hour) * 100) / 100,
      area: cleanArea,
      route: cleanRoute,
      outcome: save ? 'saved' : 'clean',
      label: fullLabel,
      points: pts,
      degrees: deg,
      flip: flipDir,
      grab: grabText,
      feature: featText,
      jumpSize: cleanSize,
      jumpDistanceM: cleanDist,
      jumpZone: cleanZone,
      slideDistanceM: cleanSlide,
      switchLanding: Boolean(switchLanding),
      airTimeS: finalAirTime,
      airHeightM: finalAirHeight,
      speedKmh: finalSpeedKmh,
      wipeoutKind: '',
    }

    applyBoth((b) => {
      b.points += pts
      b.tricksLanded += 1
      if (save) b.savedLandings += 1
      else b.cleanLandings += 1
      if (flipDir) b.flipsLanded += 1
      if (grabText) b.grabsLanded += 1
      if (deg >= 180) b.spinsLanded += 1
      if (deg > b.bestSpinDeg) b.bestSpinDeg = deg
      if (switchLanding) b.switchLandings += 1
      if (isParkHit) b.parkHits += 1
      if (cleanDist > b.longestJumpM) b.longestJumpM = cleanDist
      if (finalAirTime > b.longestAirS) b.longestAirS = finalAirTime
      if (finalAirHeight > b.highestAirM) b.highestAirM = finalAirHeight
      if (pts >= b.bestTrickPoints && pts > 0) {
        b.bestTrickPoints = pts
        b.bestTrickLabel = fullLabel
      }
      b.currentStreak += 1
      if (b.currentStreak > b.bestStreak) b.bestStreak = b.currentStreak
      addUnique(b.areasVisited, cleanArea, MAX_VISITED_AREAS)
      if (pisteName && pisteName !== 'On piste' && pisteName !== 'Off piste') {
        addUnique(b.pistesVisited, pisteName, MAX_VISITED_PISTES)
      }
      if (inSestriere) {
        b.sestriere.tricksLanded += 1
        if (isParkHit) b.sestriere.parkHits += 1
        if (cleanDist > b.sestriere.longestJumpM) b.sestriere.longestJumpM = cleanDist
        if (pts > b.sestriere.bestTrickPoints) b.sestriere.bestTrickPoints = pts
        if (pisteName && pisteName !== 'On piste' && pisteName !== 'Off piste') {
          addUnique(b.sestriere.pistes, pisteName, MAX_VISITED_PISTES)
        }
      }
    })

    if (activeRun) {
      activeRun.tricks += 1
      activeRun.points += pts
    }

    pushHistory(entry)
    flush(true)
    emit({ type: 'trick', entry })
    return entry
  }

  function recordWipeout({
    kind = 'obstacle',
    impact = 0,
    feature = '',
    jump = null,
    airTimeS = 0,
    airHeightM = 0,
    speedKmh = 0,
    area = 'Sestriere',
    route = 'On piste',
    gameTime = null,
    replayTime = null,
    hour = null,
    logInHistory = true,
  } = {}) {
    const cleanKind = cleanText(kind, 32) || 'obstacle'
    const cleanArea = cleanText(area, 48) || 'Sestriere'
    const cleanRoute = cleanText(route, 64) || 'On piste'
    const parkJump = jump && typeof jump === 'object' ? jump : null
    const featText = cleanText(feature || parkJump?.name || parkJump?.feature, 40)
    const sizeRaw = String(parkJump?.size || '').toUpperCase()
    const cleanSize = ['S', 'M', 'L'].includes(sizeRaw) ? sizeRaw : ''
    const cleanDist = round1(parkJump?.distance ?? 0)
    const zoneRaw = String(parkJump?.zone || '').toLowerCase()
    const cleanZone = ['deck', 'landing', 'runout'].includes(zoneRaw) ? zoneRaw : ''
    const finalAirTime = round1(parkJump?.time ?? parkJump?.airtime ?? airTimeS)
    const finalAirHeight = round1(parkJump?.peak ?? parkJump?.height ?? airHeightM)
    const finalSpeedKmh =
      parkJump && Number.isFinite(Number(parkJump.speed))
        ? nonNegInt(Math.round(Number(parkJump.speed) * 3.6))
        : nonNegInt(speedKmh || impact * 3.6)

    applyBoth((b) => {
      b.wipeouts += 1
      b.currentStreak = 0
    })

    let entry = null
    if (logInHistory) {
      seq += 1
      const baseReason = wipeoutReasonLabel(cleanKind)
      entry = {
        id: `tr-${seq}`,
        seq,
        timestamp: Date.now(),
        gameTime: gameTime === null ? null : round1(gameTime),
        replayTime: replayTime === null ? (gameTime === null ? null : round1(gameTime)) : round1(replayTime),
        hour: hour === null ? null : Math.round(Number(hour) * 100) / 100,
        area: cleanArea,
        route: cleanRoute,
        outcome: 'wipeout',
        label: featText ? `${featText} · ${baseReason}` : baseReason,
        points: 0,
        degrees: 0,
        flip: 0,
        grab: '',
        feature: featText,
        jumpSize: cleanSize,
        jumpDistanceM: cleanDist,
        jumpZone: cleanZone,
        slideDistanceM: 0,
        switchLanding: false,
        airTimeS: finalAirTime,
        airHeightM: finalAirHeight,
        speedKmh: finalSpeedKmh,
        wipeoutKind: cleanKind,
      }
      pushHistory(entry)
    }

    flush(true)
    emit({ type: 'wipeout', entry, kind: cleanKind })
    return entry
  }

  function recordTurns(count, points) {
    const pts = nonNegInt(points)
    applyBoth((b) => {
      b.points += pts
      b.turnPoints += pts
      b.bestLinkedTurns = Math.max(b.bestLinkedTurns, nonNegInt(count))
    })
    if (activeRun) activeRun.points += pts
    flush()
  }

  function recordRunComplete({ route = '', area = 'Sestriere', bonusPoints = 250 } = {}) {
    const pts = nonNegInt(bonusPoints)
    const cleanRoute = cleanText(route, 64)
    const cleanArea = cleanText(area, 48) || 'Sestriere'
    applyBoth((b) => {
      b.runsCompleted += 1
      b.points += pts
      if (cleanRoute) addUnique(b.pistesVisited, cleanRoute, MAX_VISITED_PISTES)
      addUnique(b.areasVisited, cleanArea, MAX_VISITED_AREAS)
    })
    if (activeRun) activeRun.points += pts
    flush(true)
    emit({ type: 'run-complete', route: cleanRoute, area: cleanArea, points: pts })
  }

  // The snowpark line on Standard. Its tricks are already counted and paid,
  // so this only keeps the tally.
  function recordLine() {
    applyBoth((b) => (b.sestriere.linesLinked += 1))
    flush(true)
    emit({ type: 'line' })
  }

  function recordLiftRide({ lift = '', area = 'Sestriere' } = {}) {
    const cleanLift = cleanText(lift, 64)
    const cleanArea = cleanText(area, 48) || 'Sestriere'
    const inSestriere = isSestriereLocation(cleanArea, '', cleanLift)
    applyBoth((b) => {
      b.liftsRidden += 1
      if (cleanLift) addUnique(b.liftsVisited, cleanLift, MAX_VISITED_LIFTS)
      addUnique(b.areasVisited, cleanArea, MAX_VISITED_AREAS)
      if (inSestriere && cleanLift) addUnique(b.sestriere.lifts, cleanLift, MAX_VISITED_LIFTS)
    })
    flush(true)
    emit({ type: 'lift', lift: cleanLift, area: cleanArea })
  }

  function getHistory({ scope = 'session', filter = 'all', query = '' } = {}) {
    const source = scope === 'lifetime' ? lifetimeHistory : sessionHistory
    const needle = cleanText(query, 64).toLowerCase()
    return source
      .filter((entry) => {
        if (filter === 'landed' && entry.outcome === 'wipeout') return false
        if (filter === 'clean' && entry.outcome !== 'clean') return false
        if (filter === 'saved' && entry.outcome !== 'saved') return false
        if (filter === 'wipeout' && entry.outcome !== 'wipeout') return false
        if (filter === 'big' && !(entry.flip || entry.degrees >= 180 || entry.points >= 200 || entry.feature || entry.jumpSize))
          return false
        if (filter === 'park' && !(entry.feature || entry.jumpSize || entry.jumpDistanceM > 0)) return false
        if (filter === 'sestriere' && !isSestriereLocation(entry.area, entry.route, '')) return false
        if (needle) {
          const hay = `${entry.label} ${entry.route} ${entry.area} ${entry.feature} ${entry.jumpZone}`.toLowerCase()
          if (!hay.includes(needle)) return false
        }
        return true
      })
      .map((entry) => ({ ...entry }))
  }

  function resetSession() {
    session = createEmptyBucket()
    sessionHistory = []
    lifetimeHistory = lifetimeHistory.map((e) => ({ ...e, inCurrentSession: false }))
    activeRun = null
    emit({ type: 'reset-session' })
  }

  function resetAll() {
    session = createEmptyBucket()
    lifetime = createEmptyBucket()
    sessionHistory = []
    lifetimeHistory = []
    activeRun = null
    dirty = true
    const ok = flush(true)
    emit({ type: 'reset-all' })
    return ok
  }

  function snapshot() {
    return {
      session: cloneBucket(session),
      lifetime: cloneBucket(lifetime),
      activeRun: activeRun ? { ...activeRun } : null,
      recentTricks: sessionHistory.slice(0, 6).map((e) => ({ ...e })),
      totalHistoryCount: {
        session: sessionHistory.length,
        lifetime: lifetimeHistory.length,
      },
      storageAvailable,
    }
  }

  return {
    recordMotion,
    recordJumpAir,
    recordTrick,
    recordWipeout,
    recordRunComplete,
    recordTurns,
    recordLine,
    recordLiftRide,
    getSessionStats: () => cloneBucket(session),
    getLifetimeStats: () => cloneBucket(lifetime),
    getActiveRun: () => (activeRun ? { ...activeRun } : null),
    getHistory,
    resetSession,
    resetAll,
    flush,
    snapshot,
    get storageAvailable() {
      return storageAvailable
    },
    subscribe(fn) {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
  }
}
