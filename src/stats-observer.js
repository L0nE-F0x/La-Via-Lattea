import { grabLabel, isInParkZone } from './rider-stats.js'
import { createLineChallenge } from './line-challenge.js'

const AREAS = [
  ['Sestriere', [0, 0]],
  ['Borgata', [1050, -1850]],
  ['Pragelato', [2700, -3450]],
  ['Sauze d’Oulx', [-2400, -4700]],
  ['Jouvenceaux', [-3900, -5200]],
  ['Sansicario', [-4850, -900]],
  ['Cesana Torinese', [-7250, -1100]],
  ['Claviere', [-10500, 1200]],
  ['Montgenèvre', [-12600, 1950]],
]

export function formatRouteDisplayName(name, surface) {
  if (!name) return surface === 'powder' ? 'Off piste' : 'On piste'
  if (/^\d/.test(name)) return 'Piste ' + name
  if (name === 'Link') return 'Connecting trail'
  return name
}

export function resolveAreaName(p, areas = null) {
  if (!Array.isArray(p) || p.length < 2) return 'Sestriere'
  const px = p[0]
  const pz = p[1]
  if (Array.isArray(areas) && areas.length) {
    let best = areas[0].name
    let bestD2 = Infinity
    for (let i = 0; i < areas.length; i++) {
      const item = areas[i]
      const dx = px - item.p[0]
      const dz = pz - item.p[1]
      const d2 = dx * dx + dz * dz
      if (d2 < bestD2) {
        bestD2 = d2
        best = item.name
      }
    }
    return best
  }
  let best = AREAS[0][0]
  let bestD2 = Infinity
  for (let i = 0; i < AREAS.length; i++) {
    const entry = AREAS[i]
    const dx = px - entry[1][0]
    const dz = pz - entry[1][1]
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      best = entry[0]
    }
  }
  return best
}

export function createStatsObserver({
  stats,
  replayBuffer = null,
  shouldRecordFrame = null,
  onFeed = null,
  getToastText = null,
  onLine = null,
} = {}) {
  let prev = null
  let areas = null
  let flight = null
  let pendingLanding = null
  let handledLanding = false
  let lastLiftKey = ''
  let lastWipeoutAge = Infinity
  let activeParkJump = null
  let lastParkLanding = null
  // Kicker landings and box slides already settled, by the game's own ids.
  const counted = new Set()
  const challenge = createLineChallenge({
    onChange(state) {
      if (state.status === 'complete') stats.recordLine()
      onLine?.(state)
    },
  })

  function setAtlas(network) {
    if (Array.isArray(network?.areas)) areas = network.areas
  }

  // Call this for a new day or a new game. Its first snapshot is only a
  // starting point, so whatever it still holds isn't counted again.
  function resetTracking() {
    prev = null
    flight = null
    pendingLanding = null
    handledLanding = false
    lastLiftKey = ''
    lastWipeoutAge = Infinity
    activeParkJump = null
    lastParkLanding = null
    counted.clear()
    challenge.reset()
  }

  // True the first time a result with this id comes up.
  function claim(kind, id) {
    if (id === undefined || id === null) return true
    const key = kind + ':' + id
    if (counted.has(key)) return false
    counted.add(key)
    return true
  }

  function currentPiste(snap) {
    if (snap?.park?.route && isInParkZone(snap.p, snap.park)) {
      return formatRouteDisplayName(snap.park.route, snap.surface)
    }
    return formatRouteDisplayName(snap?.route, snap?.surface)
  }

  function currentRoute(snap) {
    if (snap?.park && isInParkZone(snap.p, snap.park)) {
      return snap.park.name || currentPiste(snap)
    }
    return formatRouteDisplayName(snap?.route, snap?.surface)
  }

  function currentArea(snap) {
    if (snap?.park?.area && isInParkZone(snap.p, snap.park)) return snap.park.area
    return resolveAreaName(snap?.p, areas)
  }

  function onParkJump(detail) {
    if (!detail || typeof detail !== 'object') return
    activeParkJump = { ...detail }
  }

  function onParkLanding(detail) {
    if (!detail || typeof detail !== 'object') return
    lastParkLanding = { ...detail }
  }

  // Snowpark v2: snapshot() is the sole trick counter so vialattea:trick never
  // double-counts. Keep the event listener for park metadata / future hooks only.
  function onParkTrick(detail) {
    if (!detail || typeof detail !== 'object') return
    lastParkLanding = { ...detail }
  }

  function emitTrick(landing, snap, airStats) {
    const area = currentArea(snap)
    const rawJump = landing.jump && typeof landing.jump === 'object' ? landing.jump : null
    const recentEvent =
      lastParkLanding && Math.abs((lastParkLanding.at ?? snap.time) - snap.time) < 2.0 ? lastParkLanding : null
    const jump = rawJump || null
    const featureName = landing.feature || jump?.name || jump?.feature || ''
    const route = jump?.park || recentEvent?.park || currentRoute(snap)
    const piste = currentPiste(snap)
    activeParkJump = null
    lastParkLanding = null

    const entry = stats.recordTrick({
      points: landing.points,
      skis: snap.sport === 'Skis',
      degrees: landing.degrees || 0,
      grab: landing.grab || 0,
      flip: landing.flip || 0,
      save: Boolean(landing.save),
      switchLanding: Boolean(snap.switch),
      feature: featureName,
      jump,
      label: landing.label || '',
      airTimeS: jump?.time ?? jump?.airtime ?? airStats?.airTimeS ?? 0,
      airHeightM: jump?.peak ?? jump?.height ?? airStats?.airHeightM ?? 0,
      speedKmh:
        jump && Number.isFinite(Number(jump.speed))
          ? Math.round(Number(jump.speed) * 3.6)
          : Math.round((snap.speed || 0) * 3.6),
      area,
      route,
      piste,
      gameTime: snap.time,
      replayTime: snap.time,
      hour: snap.hour,
    })
    const highlight = Boolean(
      entry.flip || entry.degrees >= 360 || entry.points >= 350 || entry.feature || entry.jumpSize,
    )
    replayBuffer?.addMarker?.({
      time: snap.time,
      kind: highlight ? 'highlight' : 'trick',
      label: entry.jumpDistanceM > 0 ? `${entry.label} · ${entry.jumpDistanceM.toFixed(1)} m` : entry.label,
      points: entry.points,
      outcome: entry.outcome,
      route: entry.route,
      area: entry.area,
      trickId: entry.id,
    })
    onFeed?.(entry)
    return entry
  }

  // Settle one landing for the stats and the line together. A kicker that
  // paid nothing isn't a trick, but the line still needs to hear about it.
  function settleTrick(landing, snap, airStats) {
    const { jump } = landing
    if (!claim('jump', jump?.id)) return null
    const entry = landing.points > 0 ? emitTrick(landing, snap, airStats) : null
    if (!jump?.name) return null
    return { kicker: jump.name, points: landing.points, save: Boolean(landing.save), label: entry?.label ?? '' }
  }

  // A finished slide on the box arrives as one settled result with its own
  // time. Repeated snapshots hold on to it until the next slide.
  function settleSlide(slide, snap) {
    if (!slide || slide.id === undefined || !(slide.points > 0) || !claim('box', slide.id)) return 0
    const at = Number.isFinite(slide.at) ? slide.at : snap.time
    const entry = stats.recordTrick({
      points: slide.points,
      trick: slide.label,
      feature: slide.feature,
      slideDistanceM: slide.distance,
      switchLanding: Boolean(slide.switch),
      speedKmh: Math.round((snap.speed || 0) * 3.6),
      area: currentArea(snap),
      route: currentRoute(snap),
      piste: currentPiste(snap),
      gameTime: at,
      replayTime: at,
      hour: snap.hour,
    })
    replayBuffer?.addMarker?.({
      time: at,
      kind: 'highlight',
      label: entry.label,
      points: entry.points,
      outcome: entry.outcome,
      route: entry.route,
      area: entry.area,
      trickId: entry.id,
    })
    onFeed?.(entry)
    return entry.points
  }

  function observe(snap) {
    if (!snap || typeof snap !== 'object') return
    // The live clock only runs forward. Anything older is replay footage or
    // a stale copy, and has already been counted.
    if (prev && snap.time < prev.time) return

    const area = currentArea(snap)
    const route = currentRoute(snap)

    // Feed fallback telemetry timeline buffer only when active (skip when live 3D replay engine owns recording)
    const recordFallback = replayBuffer?.recordFrame && (!shouldRecordFrame || shouldRecordFrame())
    if (recordFallback && (!prev || snap.time > prev.time)) {
      replayBuffer.recordFrame({
        time: prev ? snap.time : snap.time || 0,
        p: snap.p ? [snap.p[0], snap.p[1]] : [0, 0],
        height: snap.height || 0,
        air: snap.air || 0,
        speed: snap.speed || 0,
        pitch: snap.pitch || 0,
        rot: snap.rot || 0,
        camYaw: snap.camYaw || 0,
        mode: snap.mode || 'walk',
        route,
        area,
        surface: snap.surface || 'groomed',
        switch: Boolean(snap.switch),
        wipeout: Boolean(snap.wipeout),
        score: snap.score || 0,
        hour: snap.hour ?? 9,
      })
    }

    if (!prev) {
      prev = snap
      claim('box', snap.boxResult?.id)
      if (snap.landing?.settled) claim('jump', snap.landing.jump?.id)
      challenge.step(snap)
      return
    }

    const dt = snap.time - prev.time
    if (dt === 0) return

    const dx = (snap.p?.[0] ?? 0) - (prev.p?.[0] ?? 0)
    const dz = (snap.p?.[1] ?? 0) - (prev.p?.[1] ?? 0)
    const ds = Math.hypot(dx, dz)
    const maxPlausible = Math.max(35, ((snap.speed || 0) + (prev.speed || 0) + 12) * Math.min(dt, 1) * 2.5)
    const teleported = ds > maxPlausible || dt > 1.5

    // 1. Lift rides
    if (snap.mode === 'lift' && snap.lift) {
      const key = `${snap.lift}:${snap.departure ?? ''}:${snap.direction ?? 1}`
      if (key !== lastLiftKey) {
        lastLiftKey = key
        stats.recordLiftRide({ lift: snap.lift, area })
      }
    }

    // 2. Continuous riding/skating telemetry
    if (!teleported && (snap.mode === 'ride' || snap.mode === 'skate') && !snap.wipeout) {
      const dh = (prev.height || 0) - (snap.height || 0)
      stats.recordMotion({
        dt,
        distanceM: ds,
        verticalDropM: dh > 0 && dh < 30 ? dh : 0,
        speedKmh: (snap.speed || 0) * 3.6,
        isSwitch: Boolean(snap.switch),
        surface: snap.surface || 'groomed',
        air: snap.air || 0,
        area,
        route,
        piste: currentPiste(snap),
        gameTime: snap.time,
      })
    }

    // 3. Track jump flight envelope
    if (teleported || snap.mode !== 'ride') {
      flight = null
      pendingLanding = null
      handledLanding = false
    } else {
      if ((snap.air || 0) > 0.04) {
        if (!flight) {
          flight = {
            airTimeS: 0,
            airHeightM: snap.air || 0,
            takeoffSpeedKmh: Math.round((snap.speed || 0) * 3.6),
            wasFlipping: false,
          }
          handledLanding = false
          pendingLanding = null
        }
        flight.airTimeS += dt
        if ((snap.air || 0) > flight.airHeightM) flight.airHeightM = snap.air
        if (Math.abs(snap.flip || 0) > 0.25) flight.wasFlipping = true
      } else if (flight && (prev.air || 0) > 0.04) {
        stats.recordJumpAir({ airTimeS: flight.airTimeS, airHeightM: flight.airHeightM })
      }
    }

    // 4. Detect wipeouts
    if (snap.wipeout) {
      const isNewWipeout = !prev.wipeout || snap.wipeout.age < lastWipeoutAge - 0.05
      lastWipeoutAge = snap.wipeout.age
      if (isNewWipeout) {
        const toast = getToastText?.() || ''
        const kind =
          /under-rotated/i.test(toast) || (flight?.wasFlipping && snap.wipeout.kind === 'edge')
            ? 'under-rotated'
            : snap.wipeout.kind || 'obstacle'
        const airStats = flight || { airTimeS: 0, airHeightM: 0, takeoffSpeedKmh: 0 }
        const recentParkJump =
          (lastParkLanding && Math.abs((lastParkLanding.at ?? snap.time) - snap.time) < 1.5 && lastParkLanding) ||
          (activeParkJump && Math.abs((activeParkJump.at ?? snap.time) - snap.time) < 5 && activeParkJump) ||
          null
        const entry = stats.recordWipeout({
          kind,
          impact: snap.wipeout.impact || 0,
          feature: recentParkJump?.name || recentParkJump?.feature || '',
          jump: recentParkJump,
          airTimeS: airStats.airTimeS,
          airHeightM: airStats.airHeightM,
          speedKmh: airStats.takeoffSpeedKmh || Math.round((prev.speed || 0) * 3.6),
          area,
          route: recentParkJump?.park || route,
          gameTime: snap.time,
          replayTime: snap.time,
          hour: snap.hour,
          logInHistory: true,
        })
        activeParkJump = null
        lastParkLanding = null
        if (entry) {
          replayBuffer?.addMarker?.({
            time: snap.time,
            kind: 'wipeout',
            label: entry.label,
            points: 0,
            outcome: 'wipeout',
            route: entry.route,
            area: entry.area,
            trickId: entry.id,
          })
          onFeed?.(entry)
        }
        flight = null
        pendingLanding = null
        handledLanding = true
      }
    } else {
      lastWipeoutAge = Infinity
    }

    // 5. Detect landed & settled tricks. The box pays for itself, so take
    // its points out before matching the score against anything else.
    const slidePoints = settleSlide(snap.boxResult, snap)
    // An edge change can pay on the same frame as a landing or finish.
    const turnPoints = Math.max(0, (snap.turnPoints || 0) - (prev.turnPoints || 0))
    if (turnPoints) stats.recordTurns(snap.linkedTurns, turnPoints)
    const scoreDelta = (snap.score || 0) - (prev.score || 0) - slidePoints - turnPoints
    const landing = snap.landing
    let result = null
    if (!landing) {
      // Handle rare buffered-hop case where a trick settled and scored between two rAF ticks
      if (pendingLanding && !handledLanding && scoreDelta === pendingLanding.points && scoreDelta > 0) {
        result = settleTrick(pendingLanding, snap, flight)
        handledLanding = true
      }
      pendingLanding = null
      if ((snap.air || 0) <= 0.04) flight = null
    } else {
      if (prev.landing && landing.age < prev.landing.age - 0.02) {
        handledLanding = false
      }
      if (landing.points > 0 && !landing.caught) pendingLanding = landing
      if (landing.settled && !handledLanding && (landing.points > 0 || landing.jump)) {
        result = settleTrick(landing, snap, flight)
        handledLanding = true
        pendingLanding = null
        flight = null
      }
    }

    challenge.step(snap, result)

    // 6. Detect run completions (+250 pts toast)
    if (scoreDelta === 250 && !landing?.settled) {
      const toast = getToastText?.() || ''
      if (/run complete/i.test(toast)) {
        stats.recordRunComplete({ route, area, bonusPoints: 250 })
        replayBuffer?.addMarker?.({
          time: snap.time,
          kind: 'run',
          label: `Run complete · ${route}`,
          points: 250,
          outcome: 'clean',
          route,
          area,
        })
      }
    }

    prev = snap
  }

  // Imperative external trick API (window.viaLattea.stats.recordTrick) for tests & tools.
  function recordExternalTrick(event = {}) {
    if (!event || typeof event !== 'object') return null
    const snap = prev || {}
    const jumpObj =
      event.jump && typeof event.jump === 'object'
        ? event.jump
        : event.size || event.distance !== undefined || event.zone || event.peak !== undefined
          ? event
          : null
    const entry = stats.recordTrick({
      points: event.points || 0,
      degrees: event.degrees || 0,
      grab: grabLabel(event.grab),
      flip: event.flip || 0,
      save: Boolean(event.save),
      switchLanding: Boolean(event.switch ?? event.switchLanding ?? snap.switch),
      feature: event.feature || jumpObj?.name || jumpObj?.feature || '',
      jump: jumpObj,
      jumpSize: event.jumpSize || event.size || '',
      jumpDistanceM: event.jumpDistanceM ?? event.distance ?? 0,
      jumpZone: event.jumpZone || event.zone || '',
      label: event.label || '',
      airTimeS: event.airTimeS ?? jumpObj?.time ?? event.airtime ?? 0,
      airHeightM: event.airHeightM ?? jumpObj?.peak ?? event.height ?? 0,
      speedKmh:
        event.speedKmh !== undefined
          ? event.speedKmh
          : Number.isFinite(Number(event.speed))
            ? Math.round(Number(event.speed) * 3.6)
            : Math.round((snap.speed || 0) * 3.6),
      area: event.area || currentArea(snap),
      route: event.route || event.park || currentRoute(snap),
      gameTime: event.gameTime ?? event.at ?? snap.time ?? null,
      replayTime: event.replayTime ?? event.gameTime ?? event.at ?? snap.time ?? null,
      hour: event.hour ?? snap.hour ?? null,
    })
    replayBuffer?.addMarker?.({
      time: entry.replayTime ?? snap.time ?? 0,
      kind: entry.points >= 350 || entry.flip || entry.feature || entry.jumpSize ? 'highlight' : 'trick',
      label: entry.jumpDistanceM > 0 ? `${entry.label} · ${entry.jumpDistanceM.toFixed(1)} m` : entry.label,
      points: entry.points,
      outcome: entry.outcome,
      route: entry.route,
      area: entry.area,
      trickId: entry.id,
    })
    onFeed?.(entry)
    return entry
  }

  return {
    observe,
    setAtlas,
    resetTracking,
    onParkJump,
    onParkLanding,
    onParkTrick,
    recordExternalTrick,
  }
}
