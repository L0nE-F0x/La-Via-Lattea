import { visitKey } from './town-field.js'
import { fraiteve } from './fraiteve.js'
import { baseArrival } from './base-ground.js'
import { guestCamera, journeyPanel } from './journey-view.js'
import { counterOrder, specials } from './resort-guide.js'
import { resortLife } from './resort-life.js'
import { doorAt } from './entrances.js'
import { interiors, moveInside, viewInside } from './interiors.js'
import { footJump } from './foot-jump.js'
import { createSnowSurface } from './snow-surface.js'
import { activity, clockText, hours, resortClock } from './resort.js'
import {
  release as gateLead,
  queueAt,
  waitPosition,
  gateV,
  queueDistance,
  approach,
  carrierAt,
  occupant,
  smooth,
  isChair,
  slidesIn,
  alignGlide,
  place,
  blendPose,
} from './lift-system.js'
import { towPose } from './lift-tow.js'
import { belowRope, boardingView, lineAngle, openSpan, terminalAngle } from './lift-view.js'
import { unloadPose, unloadTime, unloadSpeed } from './unload.js'
import { bindingChange } from './bindings.js'
import { chaseView, followSlope, slopeAhead } from './chase.js'
import { clearRange, avoid, contactSteps, playerRadius, slideTree, sweepContact } from './contacts.js'
import { grabLabel } from './rider-stats.js'
import { linkedTurns } from './linked-turns.js'
import { gateRace } from './gate-race.js'
import { raceCourse } from './race-course.js'
import { raceHud } from './race-hud.js'
import { crossingAhead, rideFeedback } from './ride-feedback.js'
import {
  boardRotation,
  boardStep,
  boardLaunch,
  popFromCrest,
  boardSlope,
  carvePose,
  touchdown,
  settleLanding,
  flex,
  impactSpeed,
  wipeout,
  fallStep,
  checkSlide,
  slideToContact,
} from './riding.js'
import { loadCitRoc } from './lift-hall.js'
import { createView } from './render.js'
import { effects } from './effects.js'
import { createReplay } from './replay.js'
import { createMountainArrival } from './mountain-arrival.js'
import { createCitRocSquare } from './cit-roc-square.js'
import { townRadar } from './town-radar.js'
import { villageMotors } from './village-motor.js'
import { squarePlaces } from './sestriere-centre.js'
import { createTownMotor } from './town-motor.js'
import { createSnowPicnic, picnicSite } from './snow-picnic.js'
import { stayOf, village } from './holiday.js'
import { kitchen, foodName } from './provisions.js'
import { createTownDrive } from './sestriere-drive.js'
import { boardProfiles } from './board-profiles.js'
import { tunnelDepth } from './road.js'
import { scenery } from './scenery.js'
import { parkBox } from './park-box.js'
import { snowpark } from './snowpark.js'
import { V, clamp, mix } from './geometry.js'
import {
  distance,
  point,
  wrap,
  bearing,
  prepare,
  at,
  widthAt,
  nearest,
  nearRoutes,
  nextFork,
} from './routes.js'
import { sound } from './sound.js'
import {
  crest,
  deflect,
  ease,
  fallLine,
  fly,
  motion,
  releaseEdge,
  skateStep,
  tick,
  walkStep,
} from './motion.js'
import { terraceAccess } from './terrace.js'
import { gamepadInput } from './gamepad.js'
import { thumbstick } from './stick.js'

const $ = (s) => document.querySelector(s)
const subtitles = {
  welcome: ['Welcome to Sestriere! Enjoy your day on the snow.', 'Welcome to Montgenèvre! Enjoy the snow.'],
  tickets: 'A pass for the whole Via Lattea?',
  lift: 'Come on through. Enjoy the ride up!',
  hut: 'Welcome! What can I get you?',
  food: 'Here you go. Enjoy your meal!',
  school: 'Well done, kids! Now turn left.',
  hello: 'What snow today! See you at the bottom!',
}
const grades = ['Green', 'Blue', 'Red', 'Black', 'Itinerary']
const cafes = [
  [
    ['Polenta concia', 13],
    ['Tagliatelle al ragù', 16],
    ['Cioccolata calda', 5],
  ],
  [
    ['Tartiflette', 17],
    ['Croque-monsieur', 11],
    ['Chocolat chaud', 5],
  ],
]
const safe = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const pretty = (s) => s.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())
const borderBounds = new WeakMap()
function getBorderBounds(border) {
  let cached = borderBounds.get(border)
  if (cached) return cached
  cached = border.map((p) => {
    let minZ = Infinity,
      maxZ = -Infinity,
      minX = Infinity
    for (let i = 0; i < p.length; i++) {
      const px = p[i][0],
        pz = p[i][1]
      if (pz < minZ) minZ = pz
      if (pz > maxZ) maxZ = pz
      if (px < minX) minX = px
    }
    return [minZ, maxZ, minX]
  })
  borderBounds.set(border, cached)
  return cached
}
function france(a, [x, z]) {
  if (z > 9500) return x < -4800
  const bounds = getBorderBounds(a.border)
  let crossings = 0
  for (let i = 0; i < a.border.length; i++) {
    const b = bounds[i]
    if (z < b[0] || z > b[1] || b[2] >= x) continue
    const p = a.border[i]
    for (let j = 1; j < p.length; j++) {
      const u = p[j - 1][0],
        v = p[j - 1][1],
        U = p[j][0],
        W = p[j][1]
      if (v > z !== W > z && u + ((U - u) * (z - v)) / (W - v) < x) crossings++
    }
  }
  return crossings % 2 === 0
}
function closest(items, p, coord) {
  let best = items[0]
  const px = p[0],
    pz = p[1]
  let q = coord ? coord(best) : best.p
  let bestD2 = (q[0] - px) ** 2 + (q[1] - pz) ** 2
  for (let i = 1; i < items.length; i++) {
    const item = items[i]
    q = coord ? coord(item) : item.p
    const dx = q[0] - px,
      dz = q[1] - pz
    const d2 = dx * dx + dz * dz
    if (d2 < bestD2) {
      bestD2 = d2
      best = item
    }
  }
  return best
}
const options = (items, act, name, hint) =>
  items
    .map(
      (item, i) =>
        `<button class="option" data-act="${act}:${i}"><span>${safe(name(item, i))}<small>${safe(hint(item, i))}</small></span><b>›</b></button>`,
    )
    .join('')
export async function createGame(a, prefs, ui) {
  const [view] = await Promise.all([
    createView(prefs, a, ui.onStage, ui.kit),
    loadCitRoc().catch((error) => console.warn('Using fallback Cit Roc canopy', error)),
  ])
  a.runs.forEach(prepare)
  const snow = createSnowSurface(a.runs)
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
  const world = scenery(view, a, snow, () => reducedMotion.matches || prefs.motion === 'Reduced')
  // The kickers sit on top of the finished piste. From here on the board,
  // camera, spray and guests all share the shaped height.
  const park = snowpark(view, a, world, { now: () => time })
  const box = parkBox(view, a, world, { now: () => time })
  const slide = box.ride
  const H = view.terrain.height
  const { holiday } = ui
  const town = createTownDrive(view, a, world)
  const valley = createMountainArrival(view, a, world)
  const motor = createTownMotor(view, a, world, town, valley)
  const showFraiteve = fraiteve(view, world, motor)
  const districts = villageMotors(view, a, world)
  const picnic = createSnowPicnic(view, { kit: ui.getKit })
  const pantry = kitchen(holiday)
  let road = world.road,
    driver = null,
    parked = null,
    gateway = null,
    outing = null
  const asphalt = (x, z) => (driver ? road.ground(x, z) : road.asphalt(x, z))
  const enterRoom = interiors()
  let room = null
  const clock = resortClock()
  const resort = resortLife(view, a, world, clock)
  const plaza = createCitRocSquare(view, a, world)
  world.laneBoxes.push(...plaza.guestBoxes)
  const clearForest = view.terrain.forestClear
  view.terrain.forestClear = (x, z) => plaza.clear(x, z) || !!clearForest?.(x, z)
  motor.obstacles.push(() => resort.boxes())
  districts.obstacles.push(() => resort.boxes())
  const toastEl = $('#toast'),
    touchEl = $('#touch'),
    shortcutsEl = $('#shortcuts'),
    resortTimeEl = $('#resortTime'),
    placeEl = $('#place'),
    tripTrackerEl = $('#tripTracker'),
    objectiveEl = $('#objective'),
    calloutEl = $('#callout'),
    gaugeEl = $('#gauge'),
    panelEl = $('#panel'),
    radarCanvasEl = $('#radar canvas')
  let viewW = innerWidth,
    viewH = innerHeight
  addEventListener(
    'resize',
    () => {
      viewW = innerWidth
      viewH = innerHeight
    },
    { passive: true },
  )
  const journey = journeyPanel($('#journey'))
  const kandahar = a.runs.find((line) => line.name === 'Kandahar Agnelli' && line.len > 800)
  const race = gateRace(kandahar)
  const showRace = raceHud($('#race'), placeEl)
  let showGates
  function leaveRace() {
    if (!race.state) return
    race.stop()
    showRace(null)
    nextHUD = 0
  }
  let following = null
  view.setResort(world, a.lifts)
  const resetService = () => {
    for (const l of a.lifts) l.ops.reset(clock)
    world.traffic.restartService?.()
  }
  resetService()
  let queue = null,
    nearGate = null,
    panorama = false
  const { counter, vehicle, hut } = world
  const { show, primary, dismiss, icon } = ui
  const deck = terraceAccess(hut, H)
  // The approach belongs to the piste. Only a board or boots on top
  // of the deck may use its plane. A side approach meets the wall.
  // Only the walkable surface crosses the town pavement. The surveyed
  // piste remains the input to terrace placement, jumps and crest detection.
  const walkingFloor = (x, z) =>
    Math.max(
      deck.height(x, z),
      world.bridgeFloor(x, z),
      town.walk(x, z),
      motor.walk(x, z),
      valley.walk(x, z),
      plaza.walk(x, z),
      districts.floor(x, z),
    )
  // At Ciclabile bassa the piste and SP23 share the same ledge.
  const boardFloor = (x, z) => Math.max(deck.height(x, z), world.bridgeFloor(x, z), valley.walk(x, z), districts.floor(x, z))
  let floorCacheX = NaN,
    floorCacheZ = NaN,
    floorCacheMode = '',
    floorCacheHut = null,
    floorCacheVal = 0
  let snowCacheX = NaN,
    snowCacheZ = NaN,
    snowCacheHour = NaN,
    snowCacheVal = null
  const floorAtPlayer = () => {
    if (
      !slide.sliding &&
      !slide.dropping &&
      p[0] === floorCacheX &&
      p[1] === floorCacheZ &&
      mode === floorCacheMode &&
      localHut === floorCacheHut
    )
      return floorCacheVal
    const val = slide.floor(p, mode === 'walk' ? walkingFloor(p[0], p[1]) : boardFloor(p[0], p[1]))
    floorCacheX = p[0]
    floorCacheZ = p[1]
    floorCacheMode = mode
    floorCacheHut = localHut
    floorCacheVal = val
    return val
  }
  const snowAtPlayer = () => {
    if (slide.under) return slide.under
    if (p[0] === snowCacheX && p[1] === snowCacheZ && clock.hour === snowCacheHour) return snowCacheVal
    snowCacheX = p[0]
    snowCacheZ = p[1]
    snowCacheHour = clock.hour
    return (snowCacheVal = snow.sample(p, clock.hour))
  }
  const gradient = (d) => slide.slope(p, d) ?? fallLine(boardFloor, p, d)
  const towers = world.towers.map(([x, z, , radius]) => [x, z, radius + playerRadius])
  const towerContacts = world.towers.map(([x, z, , radius]) => [x, z, radius + 0.35])
  const parkSiteInfo = park.shape.site
  const parkMidX = (parkSiteInfo.startPoint[0] + parkSiteInfo.endPoint[0]) * 0.5
  const parkMidZ = (parkSiteInfo.startPoint[1] + parkSiteInfo.endPoint[1]) * 0.5
  const boxBounds = box.shape.bounds
  let pausedResort = null
  // A 45-second clip can reach back beyond the draw distance of the park.
  // Reposition the scenery without rolling the live resort clock back.
  function surround(q, frameTime = time, racing = !!race.state) {
    // Seeking changes the visible vehicles and crews. Preserve the live
    // snapshot before the first seek, until the camera returns to the rider.
    if (replay.active) pausedResort ??= resort.snapshot(following?.row)
    else pausedResort = null
    world.update(q, time, ride, mode, clock, queue)
    town.update(q)
    valley.update(q)
    motor.update(q)
    showFraiteve(q)
    districts.update(q, clock.hour)
    plaza.update(q, frameTime, clock)
    const drive = driver
      ? road.pass(driver)
      : mode === 'drive' && road === world.road
        ? { dir: driveDir, s: routeS, speed, offset, yaw }
        : null
    resort.update(q, frameTime, time, following ? 'observer' : mode, drive, fx.bodies)
    park.update(q, frameTime)
    box.update(q)
    showGates?.(q, racing)
    floorCacheX = NaN
  }
  const replay = createReplay({
    view,
    prefs,
    boxes: () => [
      ...world.solids,
      ...world.barriers,
      ...plaza.cameraBoxes,
      ...motor.boxes,
      ...districts.boxes,
      ...resort.boxes(),
      ...deck.boxes,
      ...park.boxes(0),
      ...box.boxes(0),
    ],
    posts: () => towers,
    markers: () => [...world.flexible, ...(park.flags ?? []), ...box.flags],
    surround,
    calm: () => reducedMotion.matches || prefs.motion === 'Reduced',
    meta: (into = {}) => {
      into.route = !free && mode === 'ride' ? run?.name ?? '' : ''
      into.area = closest(a.areas, p).name
      into.race = !!race.state
      return into
    },
  })
  const liveEffects = effects(view, a, prefs, world)
  const fx = replay.effects(liveEffects)
  const held = ui.paused
  ui = { ...ui, paused: () => replay.active || held() }
  ui.onStage?.('resort')
  view.terrain.walkHeight = walkingFloor
  view.terrain.snowHeight = (x, z) => (box.shape.deck(x, z) ?? deck.height(x, z)) + snow.pisteHeight(x, z)
  const hop = footJump()
  const feedback = rideFeedback()
  const links = linkedTurns()
  let turnPoints = 0
  const skiing = () => prefs.sport === 'Skis'
  let nudge = 0,
    nudgeUntil = 0,
    brakeUntil = 0
  let traffic = null
  let liveFov = view.camera.fov
  const wideShortcuts = matchMedia('(min-width: 1160px) and (pointer: fine)')
  wideShortcuts.addEventListener('change', () => {
    if (mode === 'ride') hudKeys()
  })
  const stick = thumbstick(touchEl, ui.paused)
  let usePad = false
  const padKeys = new Set()
  const pad = gamepadInput(
    (key) => {
      if (key === 'pause') return ui.togglePause()
      if (key === 'r' && mode !== 'ride') return
      press(key, padKeys)
    },
    (key) => {
      if (key) release(key, padKeys)
      else {
        if (padKeys.has(' ') && !keys.has(' ')) charge = 0
        padKeys.clear()
        controllerHints(false)
      }
    },
  )
  function controllerHints(enabled) {
    if (enabled === usePad) return
    usePad = enabled
    if (onBoard()) hudKeys()
  }
  let body = motion(0),
    change = null,
    pin = null,
    streetArrival = null,
    exitLift = null,
    guest = null,
    landingSpray = null,
    finish = null
  let lookDelay = 0,
    anchorMouse = true,
    chase = {},
    cameraSlope
  let mode = 'walk',
    p = [0, 0],
    yaw = 0,
    camYaw = 0,
    speed = 0,
    tilt = 0,
    edge = 0,
    turn = 0,
    time = 0,
    step = 0,
    charge = 0,
    air = 0,
    fall = null,
    jumpUntil = 0
  let run = null,
    ride = null,
    area = a.areas[0],
    localHut,
    destination,
    selectedLift,
    selection = [],
    meal = '',
    dish = 0,
    bites = 0,
    foodTime = -2
  let routeS = 0,
    driveDir = 1,
    offset = 0,
    fr = false,
    pass = false,
    money = 150,
    score = 0
  let interact = '',
    viewOffset = 0,
    lookUp = 0,
    lastSpeech = -100,
    lastGate = -120,
    lastSchool = -60,
    keys = new Set(),
    heldButtons = new Map(),
    pendingJump = false,
    pendingGrab = 0,
    pendingFlip = 0,
    free = false
  let popupTimer,
    nextHUD = 0,
    drag = null,
    routeClock = 0,
    branch = null
  let crossSlope = 0,
    chosen = null
  let attempt = 0
  let lastFrX = Infinity,
    lastFrZ = Infinity
  let lastHintRun = null,
    lastHintSeg = 1
  function nearestHint(line, q) {
    if (!line.s) prepare(line)
    const pts = line.p
    const len = pts.length
    const x = q[0],
      z = q[1]
    if (line === lastHintRun && lastHintSeg >= 1 && lastHintSeg < len) {
      const lo = Math.max(1, lastHintSeg - 6)
      const hi = Math.min(len - 1, lastHintSeg + 6)
      let best = Infinity,
        bestI = lo,
        s = 0
      for (let i = lo; i <= hi; i++) {
        const a0 = pts[i - 1][0],
          b0 = pts[i - 1][1]
        const u = pts[i][0] - a0,
          v = pts[i][1] - b0
        const t = clamp(((x - a0) * u + (z - b0) * v) / (u * u + v * v || 1))
        const d = (x - a0 - t * u) ** 2 + (z - b0 - t * v) ** 2
        if (d < best) {
          best = d
          bestI = i
          s = mix(line.s[i - 1], line.s[i], t)
        }
      }
      if (best < 225 && (bestI > lo || lo === 1) && (bestI < hi || hi === len - 1)) {
        lastHintSeg = bestI
        return { line, s, d: Math.sqrt(best) }
      }
    }
    let best = Infinity,
      bestI = 1,
      s = 0
    for (let i = 1; i < len; i++) {
      const a0 = pts[i - 1][0],
        b0 = pts[i - 1][1]
      const u = pts[i][0] - a0,
        v = pts[i][1] - b0
      const t = clamp(((x - a0) * u + (z - b0) * v) / (u * u + v * v || 1))
      const d = (x - a0 - t * u) ** 2 + (z - b0 - t * v) ** 2
      if (d < best) {
        best = d
        bestI = i
        s = mix(line.s[i - 1], line.s[i], t)
      }
    }
    lastHintRun = line
    lastHintSeg = bestI
    return { line, s, d: Math.sqrt(best) }
  }
  const telBufs = [
    { p: [0, 0] },
    { p: [0, 0] },
  ]
  let telSlot = 0,
    lastTelMs = -Infinity,
    lastTelMode = '',
    lastTelAttempt = -1,
    lastTelAir = false,
    lastTelFall = false,
    lastTelLanding = false,
    lastTelScore = 0,
    lastTelBoxId = undefined
  function emitTelemetry(surface, floorHeight, slopeObj) {
    if (!ui.onTelemetry || following || ui.paused()) return
    const nowMs = performance.now()
    const fast = mode === 'ride' || mode === 'skate'
    const inAir = air > 0.04
    const hasFall = Boolean(fall)
    const hasLanding = Boolean(body.landing)
    const boxId = slide.result?.id
    const urgent =
      lastTelMs < 0 ||
      mode !== lastTelMode ||
      attempt !== lastTelAttempt ||
      inAir !== lastTelAir ||
      hasFall !== lastTelFall ||
      hasLanding !== lastTelLanding ||
      Boolean(body.landing?.settled) ||
      score !== lastTelScore ||
      boxId !== lastTelBoxId
    if (!urgent && nowMs - lastTelMs < (fast ? 32 : 100)) return
    lastTelMs = nowMs
    lastTelMode = mode
    lastTelAttempt = attempt
    lastTelAir = inAir
    lastTelFall = hasFall
    lastTelLanding = hasLanding
    lastTelScore = score
    lastTelBoxId = boxId
    const snap = telBufs[(telSlot ^= 1)]
    snap.p[0] = p[0]
    snap.p[1] = p[1]
    snap.rot = yaw
    // The line judge needs all three from the same simulation tick.
    // Keep this on the pooled path, including the first tick of a retry.
    snap.attempt = attempt
    snap.runIndex = run && !free ? a.runs.indexOf(run) : -1
    snap.s = routeS
    snap.mode = mode
    snap.time = time
    snap.speed = speed
    snap.surface = surface ? surface.kind : 'groomed'
    snap.pitch = slopeObj ? Math.round((Math.atan(slopeObj.grade) * 180) / Math.PI) : 0
    snap.air = air
    snap.switch = body.switch
    snap.spin = body.spin
    snap.flip = body.flip
    snap.landing = body.landing ? { ...body.landing } : null
    snap.park = park.shape.site
    snap.boxResult = slide.result ? { ...slide.result } : null
    snap.sport = prefs.sport
    snap.turnPoints = turnPoints
    snap.linkedTurns = links.count
    snap.score = score
    snap.wipeout = fall ? { kind: fall.kind, age: fall.age, impact: fall.impact } : null
    snap.height = floorHeight
    snap.camYaw = camYaw + viewOffset
    snap.hour = clock.hour
    snap.lift = ride?.l.name ?? queue?.st.l.name
    snap.departure = queue?.r.seq ?? ride?.seq
    snap.direction = ride?.dir
    snap.route = !free ? run?.name : null
    ui.onTelemetry(snap)
  }
  const pos = () => ({ p, rot: yaw, route: mode === 'ride' && !free ? run : null, s: routeS, pin })
  const onBoard = () => mode === 'ride' || mode === 'skate'
  const snapshot = (details = false) => ({
    ...pos(),
    trip: details ? holiday.status() : undefined,
    backend: view.backend,
    sport: prefs.sport,
    race: race.snapshot(),
    linkedTurns: links.count,
    street:
      driver?.street ??
      (mode === 'drive'
        ? road === town.road
          ? town.name
          : road === valley.road
            ? valley.name
            : undefined
        : undefined),
    driving: driver
      ? {
          area: road.area ?? 0,
          street: driver.street,
          parked: driver.parked,
          surface: driver.surface,
          blocked: driver.blocked,
          hint: driver.hint,
          wheel: driver.wheel,
          speed: driver.speed,
        }
      : null,
    gateway: gateway?.key,
    picnic: outing ? { food: outing.food, age: time - outing.at } : null,
    attempt,
    runIndex: run && !free ? a.runs.indexOf(run) : -1,
    interior: room?.door.name,
    interiorPosition: room && [...room.p],
    p: [...p],
    pin: pin && { ...pin, p: [...pin.p] },
    mode,
    time,
    money,
    resort: details
      ? pausedResort
        ? structuredClone(pausedResort)
        : resort.snapshot(following?.row)
      : undefined,
    speed,
    surface: snowAtPlayer().kind,
    pitch: pitch(),
    air,
    edge,
    slip: body.slip,
    switch: body.switch,
    spin: body.spin,
    flip: body.flip,
    landing: body.landing && { ...body.landing },
    park: park.shape.site,
    box: slide.state(),
    boxResult: slide.result && { ...slide.result },
    score,
    boardRotation: boardRotation(body),
    wipeout: fall && { kind: fall.kind, age: fall.age, impact: fall.impact },
    height: mode === 'drive' ? asphalt(...p) : floorAtPlayer(),
    camYaw: camYaw + viewOffset,
    fov: liveFov,
    traffic,
    lookUp,
    hour: clock.hour,
    day: clock.day,
    open: clock.open,
    activity: activity(clock.hour),
    pass,
    panorama,
    lift: ride?.l.name ?? queue?.st.l.name,
    departure: queue?.r.seq ?? ride?.seq,
    scanned: !!queue?.scanned,
    liftBoard: view.liftBoard,
    wait: queue ? queue.r.at - clock.now : null,
    passengers: (queue?.r ?? ride)?.seats.map((g) => g.outfit),
    direction: ride?.dir,
    interact,
    onDeck: isOnDeck(),
    route: !free ? run?.name : null,
  })
  function toast(text) {
    clearTimeout(popupTimer)
    toastEl.innerHTML = text
    toastEl.classList.add('show')
    popupTimer = setTimeout(() => toastEl.classList.remove('show'), 3450)
  }
  function say(key, dialog = false) {
    const line = sound.speak(key, fr)
    lastSpeech = time
    const caption = subtitles[key]
    const speech = `<b lang="${fr ? 'fr' : 'it'}">“${line}”</b><small>${Array.isArray(caption) ? caption[+fr] : caption}</small>`
    if (!dialog) toast(speech)
    return '<p>' + speech + '</p>'
  }
  const down = (...ids) => ids.some((id) => keys.has(id) || padKeys.has(id))
  const movementKeys = new Set([
    'w',
    'a',
    's',
    'd',
    'arrowup',
    'arrowdown',
    'arrowleft',
    'arrowright',
    'shift',
  ])
  function clear(keepMovement = false, keepStick = false) {
    // Keyup still runs while a menu is open. Keep the brake or direction
    // held across a pause, but never carry a jump or grab into a new mode.
    for (const key of keys) if (!keepMovement || !movementKeys.has(key)) keys.delete(key)
    for (const [pid, key] of heldButtons) {
      if (!keepMovement || !movementKeys.has(key)) {
        keys.delete(key)
        heldButtons.delete(pid)
      }
    }
    padKeys.clear()
    if (!keepStick) stick.reset()
    nudge = nudgeUntil = brakeUntil = 0
    charge = jumpUntil = pendingGrab = pendingFlip = 0
    hop.cancel()
    pendingJump = false
    drag = null
    if (!keepMovement) anchorMouse = true
  }
  function reset(next, q, r, changingGear = false) {
    attempt++
    leaveRace()
    clear(changingGear, changingGear)
    vehicle.userData.gear.rest()
    hop.reset()
    feedback.reset()
    links.reset()
    traffic = null
    streetArrival = null
    park.ride.clear()
    slide.clear(changingGear)
    if (outing) picnic.hide()
    outing = driver = gateway = null
    mode = next
    if (next !== 'drive') road = world.road
    room = null
    p = [...q]
    yaw = camYaw = r
    body = motion(r)
    change = null
    fall = null
    fx.wipeout.clear()
    speed = turn = edge = air = offset = viewOffset = lookUp = 0
    landingSpray = null
    lookDelay = 0
    if (!changingGear) {
      chase = {}
      cameraSlope = undefined
    }
    free = false
    ride = queue = nearGate = null
    panorama = false
    run = null
    branch = null
    chosen = null
    nextHUD = 0
    interact = ''
    fr = france(a, q)
    lastFrX = q[0]
    lastFrZ = q[1]
    lastHintRun = null
    routeClock = 0
    if (!changingGear || !onBoard()) tilt = crossSlope = 0
    toastEl.classList.remove('show')
    hudKeys()
  }
  function hudKeys() {
    const loose = mode === 'skate' || mode === 'unload'
    const controls = loose ? 'skate' : mode
    const def = {
      inside: [
        ['WASD', 'Walk'],
        ['Mouse', 'Look'],
        ['Space', 'Jump'],
        ['E', 'Interact'],
        ['F', 'Leave'],
      ],
      walk: [
        ['WASD', 'Walk'],
        ['Shift', 'Run'],
        ['Space', 'Jump'],
        ['Mouse', 'Look'],
        ['E', 'Interact'],
        ['L', 'Lifts'],
        ['C', 'Car'],
        ['F', 'Ride'],
      ],
      ride: [
        ['A D', 'Carve'],
        ['W', 'Tuck'],
        ['S', 'Brake'],
        ['Space', 'Jump'],
        ...(wideShortcuts.matches ? [['W S', 'Flip in air']] : []),
        ['Q E', 'Grab'],
        ['F', 'Walk'],
        ['R', race.state ? 'Retry' : 'Reset'],
      ],
      skate: [
        ['A D', 'Turn'],
        ['W', 'Push'],
        ['S', 'Brake'],
        ['Space', skiing() ? 'Ski' : 'Strap in'],
        ['F', 'Walk'],
      ],
      queue: [
        ['E', 'Scan pass'],
        ['W', 'Fast forward'],
        ['F', 'Leave line'],
      ],
      lift: [
        ['Mouse', 'Look around'],
        ['V', 'Panorama'],
        ['W', 'Fast forward'],
      ],
      picnic: [
        ['Mouse', 'Look'],
        ['E', 'Backpack'],
        ['F', 'Stand up'],
      ],
      drive: driver
        ? [
            ['W', 'Accelerate'],
            ['A D', 'Steer'],
            ['S', 'Brake / reverse'],
            ['E', 'Get out'],
            ['R', 'Reset'],
          ]
        : [
            ['W', 'Accelerate'],
            ['A D', 'Steer'],
            ['S', 'Brake'],
            ['E', 'Skip drive'],
          ],
      meal: [
        ['E', 'Eat'],
        ['F', 'Leave table'],
      ],
    }[controls]
    const shortcuts =
      usePad && controls === 'ride'
        ? [
            ['L', 'Carve'],
            ['RT', 'Tuck'],
            ['LT', 'Brake'],
            ['A', 'Jump'],
            ['LB RB', 'Grab'],
            ['R', 'Look'],
            ['X', race.state ? 'Retry' : 'Reset'],
            ['Y', 'Walk'],
          ]
        : def
    shortcutsEl.innerHTML = shortcuts.map(([k, v]) => `<span><kbd>${k}</kbd>${v}</span>`).join('')
    const buttons = {
      inside: [' ', 'f'],
      walk: [' ', 'l', 'c', 'f'],
      ride: [' ', 'q', 'e', 'f', 'r'],
      skate: [' ', 'f'],
      drive: driver ? ['r'] : [],
      picnic: ['f'],
      queue: ['w', 'f'],
      lift: ['w', 'v'],
      meal: ['f'],
    }[controls]
    const names = {
      w: 'Fast',
      v: 'View',
      l: 'Lifts',
      c: 'Car',
      f: outing
        ? 'Stand'
        : mode === 'queue' || mode === 'inside'
          ? 'Exit'
          : mode === 'walk'
            ? 'Ride'
            : 'Walk',
      ' ': loose ? (skiing() ? 'Ski' : 'Strap in') : 'Jump',
      r: race.state ? 'Retry' : 'Reset',
      q: skiing() ? 'Left' : 'Indy',
      e: skiing() ? 'Right' : 'Melon',
    }
    const joystick =
      mode === 'walk' || mode === 'inside' || mode === 'ride' || mode === 'drive' || loose
        ? '<button class="stick" aria-label="Drag to move or steer"></button>'
        : ''
    for (const [pid, k] of heldButtons) {
      if (!buttons.includes(k)) {
        release(k)
        heldButtons.delete(pid)
      }
    }
    const actions = buttons.map((k) => `<button data-key="${k}">${names[k]}</button>`).join('')
    // Replacing the thumbstick itself breaks an active pointer capture.
    if (joystick && touchEl.querySelector('.stick')) {
      touchEl.querySelectorAll('[data-key]').forEach((button) => button.remove())
      touchEl.insertAdjacentHTML('beforeend', actions)
    } else {
      if (!joystick && touchEl.querySelector('.stick')) stick.reset()
      touchEl.innerHTML = joystick + actions
    }
  }
  function setArea(ar) {
    area = ar
    const arrival = baseArrival(
      ar,
      closest(a.lifts, ar.p, (l) => l.p[0]),
    )
    world.base(arrival.p, arrival.yaw, france(a, ar.p))
    return arrival
  }
  function visit(ar) {
    exitLift = null
    const arrival = setArea(ar)
    reset('walk', arrival.p, arrival.yaw)
    if (ar === a.areas[0] || ar === a.areas[8]) say('welcome')
    else say('hello')
  }
  function tickets(dest) {
    if (!clock.open && !dest?.startsWith('runs')) return timePanel()
    destination = dest
    show(
      'tickets',
      'Day pass',
      `<span class="sub">${fr ? 'Montgenèvre · France' : safe(area.name) + ' · Italy'} · Ticket office</span>` +
        say('tickets', true) +
        `<div class="pass"><div class="sub">Via Lattea · International</div><h3>All lifts</h3><div>Italy & France <b>€65</b></div></div>
    <p>Wallet · €${money} in game</p>${holiday.active ? '<button class="plain" data-act="trip:today">See multi-day passes &amp; official tickets</button>' : ''}` +
        primary('Buy day pass · €65', 'purchase'),
    )
  }
  function liftList() {
    if (!clock.open) return timePanel()
    if (!pass) return tickets('liftList')
    selection = [...a.lifts].sort((l, k) => distance(p, l.p[0]) - distance(p, k.p[0])).slice(0, 12)
    show(
      'lifts',
      'Choose a lift',
      '<div class="sub">' +
        clockText(clock.hour) +
        ' · ' +
        activity(clock.hour) +
        ' · 08:00–16:30</div><p>Go to a queue entrance. Join the line and scan your pass at the reader.</p><div class="choices">' +
        options(
          selection,
          'board',
          (l) => l.name,
          (l) =>
            pretty(l.type) +
            ' · ' +
            Math.round(distance(p, l.p[0])) +
            ' m away · ' +
            (clock.open
              ? '~' + Math.ceil(queueAt(l.stations[0], clock.now, clock.hour).wait) + ' s wait'
              : 'Closed'),
        ) +
        '</div>',
    )
  }
  let currentMode = 'classic',
    currentTrip = null
  function syncHoliday(reload = false) {
    currentMode = holiday.mode
    currentTrip = holiday.trip
    money = holiday.active ? currentTrip.money : 150
    pass = !!holiday.hasPass
    nextHUD = 0
    if (reload) {
      score = holiday.active ? currentTrip.score : 0
      if (holiday.active) clock.restore(currentTrip.day, currentTrip.hour)
      else clock.set(9, true)
      resetService()
    }
  }
  function renew() {
    if (holiday.active) {
      holiday.advanceDay()
      if (holiday.active) currentTrip.hour = clock.hour
    }
    syncHoliday()
    resetService()
  }
  function timePanel() {
    const fixed = ['Clear', 'Golden hour'].includes(prefs.weather)
    const lead =
      '<div class="sub">Day ' +
      clock.day +
      ' · ' +
      clockText(clock.hour) +
      ' · ' +
      activity(clock.hour) +
      '</div>' +
      '<p>Simulated lifts run from 08:00 to 16:30. Choose an earlier time to start the next day. ' +
      (holiday.active
        ? 'Day rentals expire overnight. The last day ends your holiday.'
        : holiday.mode === 'free'
          ? 'Free ride includes lift access.'
          : 'Day passes expire at midnight.') +
      '</p>' +
      (fixed ? '<p>Choose Live in settings to see the light change with the time.</p>' : '')
    show(
      'hours',
      'Resort time',
      lead +
        (ride || queue
          ? '<p>Finish the ride or leave the line to change the time.</p>' + primary('Continue', 'close')
          : '<div class="choices">' +
            options(
              hours,
              'hour',
              ([h, name]) => clockText(h) + ' · ' + name,
              ([h]) => activity(h) + (h < clock.hour ? ' · Next day' : ''),
            ) +
            '</div>'),
    )
  }
  function setTime(hour) {
    if (ride || queue) return
    const day = clock.day
    clock.set(hour)
    if (day !== clock.day) renew()
    else resetService()
    if (holiday.active) {
      holiday.tick(clock.hour, score, 0, 0, 0)
      holiday.save()
    }
    dismiss()
    nextHUD = 0
    toast('Day ' + clock.day + ' · ' + clockText(hour) + ' · ' + activity(hour))
  }
  function board(l, dir = 1) {
    selectedLift = l
    if (!clock.open) return timePanel()
    if (!pass) return tickets(dir === -1 ? 'down' : 'board')
    dismiss()
    const st = l.stations[dir === 1 ? 0 : 1]
    if (!st) return
    if (pin && distance(pin.p, st.center) < 1) pin = null
    reset('walk', st.entrance, st.yaw)
    exitLift = dir < 0 ? l : null
  }
  function join(st) {
    if (!st) return
    if (!clock.open) return timePanel()
    if (!pass) return board(st.l, st.dir)
    const { last } = queueAt(st, clock.now, clock.hour)
    const r = st.l.ops.departure(last, st.dir, clock.hour)
    const entry = { x: p[0], z: p[1], y: deck.height(...p) + 0.05, yaw: slidesIn(r) ? st.yaw : yaw }
    const start = slidesIn(r) ? place(entry, 0, -0.47) : entry
    reset('queue', [start.x, start.z], st.yaw)
    step = 0
    queue = { st, r, start, at: clock.now, ready: false, scanned: false, pose: start }
    if (pin && distance(pin.p, st.center) < 1) pin = null
  }
  function scan() {
    if (!queue?.ready || queue.scanned || !pass || !clock.open) return
    queue.scanned = true
    queue.tap = clock.now
    interact = ''
    nextHUD = 0
  }
  function advanceLine() {
    const { st, start, at } = queue,
      op = st.l.ops
    const age = clock.now - at
    if (queue.scanned && !queue.beep && clock.now - queue.tap > 0.31) {
      queue.beep = true
      sound.click(1130)
    }
    let t = clock.now - queue.r.at
    // Wait until the sign above the reader has cleared the view. The
    // attendant greets the group as it reaches the boarding line.
    if (queue.scanned && !queue.greeted && t >= -4.9) {
      queue.greeted = true
      if (time - lastGate > 90 && time - lastSpeech > 4 && !down('w', 'arrowup')) {
        say('lift')
        lastGate = time
      }
    }
    if (!queue.scanned && t >= -gateLead - 1.28) {
      // A missed scan leaves the player at the reader. Other lanes
      // continue boarding, and the following carrier becomes available.
      queue.r = op.departure(
        queue.r.seq + (st.l.surface || st.l.type === 'mixed_lift' ? 2 : 1),
        st.dir,
        clock.hour,
      )
      t = clock.now - queue.r.at
      queue.held = true
    }
    if (t >= 0) {
      ride = { ...queue.r }
      queue = null
      mode = 'lift'
      hudKeys()
      nextHUD = 0
      return advanceLift()
    }
    const now = queue.held ? Math.max(t, -gateLead - op.spacing + 2.5) : t
    const target = approach(st, queue.r, 0, now)
    const duration = (queue.duration ??= Math.min(
      7,
      Math.max(1.2, distance([start.x, start.z], [target.x, target.z]) / 1.65),
    ))
    const q = blendPose(start, target, smooth(0, duration, age))
    const gliding = slidesIn(queue.r)
    if (gliding) alignGlide(st, q, t)
    const d = distance(p, [q.x, q.z])
    const stride = gliding ? Math.PI * 2 : Math.PI
    const progress = d * (gliding ? 3.22 : 4.46)
    if (Math.floor(step / stride) !== Math.floor((step + progress) / stride) && !down('w', 'arrowup'))
      sound.step(snow.sample(p, clock.hour).kind, speed, gliding ? 'push' : 'step')
    step += progress
    speed = mix(speed, Math.min(2.6, d / tick), 0.16)
    queue.ready = age >= duration && (queue.held || waitPosition(st, -t) >= gateV - 0.01)
    queue.pose = q
    p = [q.x, q.z]
    yaw = q.yaw
    // Keep the camera behind the file, then move to the front of the
    // loading line. A bench arriving from behind stays visible.
    camYaw = st.yaw
  }
  function advanceLift() {
    const t = clock.now - ride.at
    const age = t - ride.l.ops.trip
    if (age >= 0) {
      if (!slidesIn(ride)) return disembark()
      if (mode !== 'unload') {
        mode = 'unload'
        ride.end = carrierAt(ride, ride.l.ops.trip, world.cable)
        ride.s = ride.end.s
        panorama = false
        interact = ''
        nextHUD = 0
        hudKeys()
      }
      const duration = unloadTime(ride)
      const q = unloadPose(ride, ride.end, 0, Math.min(age, duration), H)
      ride.pose = q
      p = [q.x, q.z]
      yaw = q.yaw
      speed = unloadSpeed
      if (age >= duration) {
        // Keep the board at its actual offset from the seated rig as
        // free movement takes over, including the pitch of the ramp.
        const forward = 0.172 * Math.cos(q.pitch) - 0.125 * Math.sin(q.roll) * Math.sin(q.pitch)
        p = point(point(p, yaw, forward), yaw + Math.PI / 2, -0.125 * Math.cos(q.roll))
        tilt = q.pitch
        crossSlope = q.roll
        exitLift = ride.dir > 0 ? ride.l : null
        ride = null
        mode = 'skate'
        body = motion(yaw, speed)
        if (skiing() && change?.to !== 'walk') {
          change = null
          enterPiste()
        }
        nextHUD = 0
      }
      return
    }
    const q = carrierAt(ride, t, world.cable)
    const delta = (q.s - ride.s) * ride.dir
    // Only sound a crossing at riding speed. A skip or fast forward can
    // pass several sheaves before a single knock would have finished.
    if (
      isChair(ride.type) &&
      ride.pose?.roller > 0 &&
      q.roller <= delta &&
      delta <= ride.l.ops.fast * tick + 1e-6
    )
      sound.rollers()
    speed = (ride.l.ops.range(t) - ride.l.ops.range(t - tick)) / tick
    ride.s = q.s
    ride.pose = occupant(q, ride, 0)
    p = [ride.pose.x, ride.pose.z]
    yaw = q.yaw
  }
  function runsNear(q) {
    const candidates = nearRoutes(a.runs, q, 1000).filter((r) => r.line.len - r.s > 22)
    return candidates.sort(
      (r, s) => r.d + (r.line.name === 'Link' ? 190 : 0) - (s.d + (s.line.name === 'Link' ? 190 : 0)),
    )
  }
  function disembark() {
    const { l, dir } = ride
    const top = dir > 0
    const q = world.landing(l, top)
    exitLift = top ? l : null
    const cafe = closest(a.huts, q)
    const next = distance(q, cafe.p) < 125 ? cafe.p : top ? l.p[0] : a.areas[l.area].p
    reset('walk', q, bearing(q, next))
    toast(
      safe(l.name) +
        (top ? ' · Summit' : ' · Valley station') +
        '<small>Explore on foot or strap in here</small>',
    )
  }
  function stationGuide(l) {
    selection = runsNear(l ? l.p.at(-1) : p).slice(0, 9)
    const cafe = closest(a.huts, p)
    show(
      'summit',
      l ? safe(l.name) : 'Nearby pistes',
      '<span class="sub">Explore from here</span>' +
        '<button class="option" data-act="pin:huts' +
        a.huts.indexOf(cafe) +
        '"><span>' +
        icon('utensils') +
        ' ' +
        safe(cafe.name) +
        '<small>Show direction · ' +
        Math.round(distance(p, cafe.p)) +
        ' m</small></span><b>›</b></button>' +
        (l && !l.surface
          ? '<button class="option" data-act="down:' +
            a.lifts.indexOf(l) +
            '"><span>' +
            icon('cable-car') +
            ' Ride back down<small>' +
            safe(l.name) +
            ' · Valley station</small></span><b>›</b></button>'
          : '') +
        '<p class="sub">Choose a descent</p><div class="choices">' +
        options(
          selection,
          'descend',
          (r) => routeName(r.line),
          (r) =>
            grades[r.line.diff] +
            ' · ' +
            Math.round(r.line.len - r.s) +
            ' m · ' +
            Math.round(distance(p, at(r.line, r.s))) +
            ' m away',
        ) +
        '</div>' +
        primary('Keep exploring', 'close'),
    )
  }
  function landmark(key, item) {
    if (key === 'summits') return { p: item.p.at(-1), name: item.name + ' · Upper station' }
    if (key === 'huts') return { p: deck.spot(item), name: item.name }
    return {
      p: Array.isArray(item.p[0]) ? item.p[0] : item.p,
      name: key === 'runs' ? routeName(item) : item.name,
    }
  }
  function targetItem(key, n) {
    if (key === 'centre') return squarePlaces[n]
    return (key === 'summits' ? a.lifts : a[key])[n]
  }
  function mark(dest) {
    const [, key, n] = dest.match(/(\D+)(\d+)/)
    pin = landmark(key, targetItem(key, n))
    dismiss()
    nextHUD = 0
  }
  let portrait
  function showGuest(dt) {
    const { root, pose, contact, seated } = guest
    // Look across the table from just inside the opposite bench.
    const heading = seated ? root.rotation.y + root.parent.rotation.y + Math.PI : bearing(p, contact)
    if (!portrait) {
      portrait = { yaw: root.rotation.y, lens: view.camera.fov, t: 0 }
      if (!seated) root.rotation.y = heading + Math.PI - root.parent.rotation.y
      view.camera.fov = 44
      view.camera.updateProjectionMatrix()
    }
    portrait.t += dt
    pose(0.08 * Math.sin(portrait.t * 2), 0, 0, 0, 0, 0, portrait.t, false, undefined, true)
    const scale = root.scale.y
    const level = root.getWorldPosition(guestPosVec).y - (seated ? 0.32 : 0)
    const stacked = viewW < 660 || viewW < viewH
    const [x, z] = point(contact, heading, (seated ? -1.29 : -1.57) * scale)
    const offset = stacked ? 0 : Math.min(view.camera.aspect * 0.177, 0.44) * scale
    const [u, v] = point(contact, heading - Math.PI / 2, offset)
    guestAimVec.set(u, level + (stacked ? 1.29 : 1.45) * scale, v)
    guestEyeVec.set(x, level + 1.52 * scale, z)
    guestFocusVec.set(p[0], deck.height(p[0], p[1]), p[1])
    view.draw(guestFocusVec, 'none', guestAimVec, guestEyeVec, heading, 0, 0, 0, 0, 0, 0)
  }
  function chat() {
    if (!guest) return
    const cafe = closest(a.huts, p)
    const station = closest(a.lifts, p, (l) => l.p[0])
    const summit = closest(
      a.lifts.filter((l) => !l.surface),
      p,
      (l) => l.p.at(-1),
    )
    const options = []
    if (!guest.seated) options.push(['huts', cafe])
    if (distance(p, summit.p.at(-1)) < distance(p, station.p[0])) options.push(['summits', summit])
    else options.push(['lifts', station])
    const piste = runsNear(p).find((r) => r.line.name !== 'Link')
    if (piste) options.push(['runs', piste.line])
    const tips = guest.seated
      ? [
          'The middle table is free. Order at the terrace and they’ll bring your food over.',
          'We split the last piece of bread. I owe my friend the next round of hot chocolate.',
          'I like to stop here and watch everyone pick their line down the mountain.',
          'Try the ' + cafes[+fr][0][0] + '. That’s what I’m having.',
        ]
      : [
          'I’m heading for the terrace. The hot chocolate is worth the walk.',
          'Try a long turn across the hill. You can slow down just by changing your line.',
          'Want a view? Take a lift and spend some time up there before you drop in.',
          'These boots are heavy. I’m taking the shortest way to lunch.',
          'Out in the powder, carry a little speed. That deep snow will slow you down.',
        ]
    show(
      'conversation',
      safe(guest.name),
      say('hello', true) +
        '<p>' +
        tips[guest.id % tips.length] +
        '</p><span class="sub">Ask for directions</span>' +
        options
          .map(([key, item]) => {
            const target = landmark(key, item)
            return (
              '<button class="option" data-act="pin:' +
              key +
              (key === 'summits' ? a.lifts : a[key]).indexOf(item) +
              '"><span>' +
              safe(target.name) +
              '<small>' +
              Math.round(distance(p, target.p)) +
              ' m · Mark on map</small></span><b>›</b></button>'
            )
          })
          .join('') +
        primary('See you later', 'close'),
    )
  }
  function routeName(line) {
    return /^\d/.test(line.name)
      ? 'Piste ' + line.name
      : line.name === 'Link'
        ? 'Connecting trail'
        : line.name
  }
  function startRun(r, s = 0, quick = false) {
    if (!pass) return tickets('runs' + a.runs.indexOf(r))
    // Lift and trail ways can share the same station node.
    if (s < 10 && r.len > 30 && a.lifts.some((l) => distance(l.p.at(-1), at(r, s)) < 9))
      s = Math.min(20, r.len * 0.25)
    s = world.start(r, s)
    const loc = at(r, s)
    reset('ride', loc, bearing(at(r, Math.max(0, s - 1)), at(r, s + (quick ? 250 : 12))))
    run = r
    routeS = s
    speed = quick ? 5 : 3.25
    body = motion(yaw, speed)
    if (r === box.shape.line && s < box.shape.site.at)
      toast('Baby dx · Beginner box<small>Ride on to the left · Hold a turn to boardslide</small>')
    else toast(safe(routeName(run)) + ' · ' + grades[run.diff])
  }
  function ownKitchen() {
    return (
      holiday.active &&
      room?.door.area === village(currentTrip.plan) &&
      ['home', 'apartment'].includes(room.door.service) &&
      room.door.service === stayOf(currentTrip.plan)
    )
  }
  function foodStation() {
    if (outing) return 'picnic'
    if (!room || room.p[1] <= 0 || Math.abs(room.p[0]) >= 2.7) return null
    return room.door.service === 'market' ? 'market' : ownKitchen() ? 'kitchen' : null
  }
  // The same clearance rules apply whether the rider stopped here or used the guide.
  function checkClearing(q, r) {
    const site = picnicSite(H, q, r)
    if (!site.ok) return { error: 'Look for more even snow' }
    if (nearRoutes(a.runs, q, 65).some((n) => n.d < widthAt(n.line, n.s) / 2 + 2))
      return { error: 'Move clear of the piste first' }
    if (
      nearest(world.road, q).d < 10 ||
      nearest(valley.road, q).d < 8 ||
      nearest(town.road, q).d < 6 ||
      plaza.raised(...q) ||
      motor.street(...q) ||
      districts.onRoad(...q)
    )
      return { error: 'Find snow away from the road' }
    if (
      avoid(
        [...q],
        world.solids,
        view.trunks,
        [
          ...world.lanes,
          ...plaza.boxes,
          ...deck.boxes,
          ...resort.boxes(),
          ...park.boxes(0),
          ...box.boxes(0),
          footprint(vehicle, 2.07, 4.4),
        ],
        0,
        1,
      ) ||
      fx.bodies.some((b) => Math.hypot(b.x - q[0], b.z - q[1]) < 2) ||
      world.towers.some(([x, z, , radius]) => Math.hypot(x - q[0], z - q[1]) < radius + 1.5)
    )
      return { error: 'Leave more room around your blanket' }
    return site
  }
  function findGlade() {
    // Sample beside the run after streaming the local trees. Prefer a gap
    // with trees nearby and an uninterrupted downhill view.
    let fallback
    const stop = ({ target, yaw }) => {
      reset('walk', target, yaw)
      toast('Snowy clearing<small>Open My day → Backpack to sit down</small>')
    }
    for (const i of [0, 19, 8]) {
      const line = a.runs[i]
      for (const f of [0.68, 0.82, 0.5, 0.37]) {
        const s = line.len * f,
          q = at(line, s),
          r = bearing(q, at(line, s + 5))
        view.moveTrees(...q)
        for (const side of [1, -1]) {
          for (const d of [34, 27, 44, 18, 10]) {
            const target = point(q, r + (side * Math.PI) / 2, widthAt(line, s) / 2 + d)
            const site = checkClearing(target, r)
            if (
              site.error ||
              site.grade > 0.3 ||
              view.trunks.some(([x, z]) => Math.hypot(x - target[0], z - target[1]) < 3.6)
            )
              continue
            const spot = { target, yaw: site.yaw }
            fallback ??= spot
            if (view.trunks.filter(([x, z]) => Math.hypot(x - target[0], z - target[1]) < 20).length >= 5)
              return stop(spot)
          }
        }
      }
    }
    if (fallback) return stop(fallback)
    visit(a.areas[0])
    toast('Try a quiet patch of snow beside a run')
  }
  async function picnicAction(key) {
    if (!holiday.active) return
    if (key === 'pic-start') {
      if (outing) return
      if (!['walk', 'ride', 'skate'].includes(mode) || air || fall || change || Math.abs(speed) > 0.7) {
        dismiss()
        return toast('Stop on a quiet patch of snow first')
      }
      const site = checkClearing(p, yaw)
      if (site.error) {
        dismiss()
        return toast(site.error)
      }
      const start = attempt
      try {
        await picnic.prepare()
      } catch {
        dismiss()
        return toast('Picnic unavailable · your food is still packed')
      }
      if (start !== attempt || !holiday.active || outing) return
      dismiss()
      reset('picnic', p, site.yaw)
      outing = { at: time, food: null, bite: -Infinity }
      hudKeys()
      return
    }
    if (!outing) return
    const lunch = outing
    if (key === 'pic-photo') {
      try {
        const blob = await view.captureFrame(() => {
          if (outing === lunch) render(0)
        })
        if (outing !== lunch) return
        window.dispatchEvent(new CustomEvent('via-photo', { detail: blob }))
        dismiss()
        toast('Photo · Trip journal')
      } catch {
        if (outing === lunch) {
          dismiss()
          toast('Could not take photo')
        }
      }
      return
    }
    dismiss()
    if (key === 'pic-end') return reset('walk', p, yaw)
    const id = key.slice(6)
    if (key.startsWith('taste-') && pantry.consume(id)) {
      outing.food = id
      outing.bite = time
      sound.click(620)
      nextHUD = 0
    }
  }
  function driveTown(saved, index = saved?.area ?? 0, tour = saved?.tour ?? false) {
    if (saved !== parked || !saved) setArea(a.areas[index])
    road = index ? districts.get(index) : motor
    const state = road.state(saved ?? (tour ? road.entry : null))
    state.tour = tour
    reset('drive', state.p, state.yaw)
    driver = state
    if (saved === motor.starts.kandahar || saved === motor.starts.aisle) {
      lookUp = saved === motor.starts.aisle ? 0.112 : 0.18
      lookDelay = time + 6
    }
    parked = null
    hudKeys()
    toast(
      safe(area.name) +
        (tour
          ? ' · Town drive<small>Follow the streets to the P on your radar</small>'
          : ' · Town drive<small>Hold back to reverse · Stop to get out</small>'),
    )
  }
  function parkHere() {
    const spot = road.exit(driver, fx.bodies)
    if (!spot)
      return toast(
        Math.abs(speed) > 0.6
          ? 'Stop before getting out'
          : 'Move off the main road and leave space for the doors',
      )
    parked = { p: [...p], yaw, speed: 0, area: road.area ?? 0, tour: driver.tour }
    const bay = driver.parked
    if (bay) holiday.stamp('park')
    reset('walk', spot.p, spot.yaw)
    toast(bay ? safe(bay.name) + ' · Parked' : 'Back on foot')
  }
  function nearParked() {
    return (
      parked &&
      distance(parked.p, [vehicle.position.x, vehicle.position.z]) < 0.2 &&
      distance(parked.p, p) < 4
    )
  }
  function startMountainDrive(key) {
    const east = key === 'east'
    setArea(a.areas[east ? 2 : 6])
    road = east ? valley.road : world.road
    driveDir = east ? 1 : -1
    routeS = east ? valley.start.car.s : nearest(road, a.areas[6].p).s
    const q = at(road, routeS)
    reset('drive', q, bearing(q, at(road, routeS + driveDir * 8)))
    speed = 7
    offset = east ? (valley.lane ?? -1.75) : -1.75
    gateway = { key, start: routeS, distance: east ? valley.end.car.s - routeS : routeS }
    toast(
      (east ? 'Pragelato · via Borgata' : 'Cesana · via the pass') +
        '<small>' +
        (gateway.distance / 1000).toFixed(1) +
        ' km to Sestriere</small>',
    )
  }
  function townDrive() {
    road = town.road
    const car = town.start.car
    routeS = car.s
    driveDir = 1
    reset('drive', car.p, car.yaw)
    speed = 4
    offset = -Math.min(0.9, town.limit(routeS))
    toast('Via Fraiteve<small>Steer through Sestriere · brake to slow down</small>')
  }
  function drive() {
    road = world.road
    driveDir = distance(p, road.p[0]) < distance(p, road.p.at(-1)) ? 1 : -1
    routeS = driveDir === 1 ? 11 : road.len - 11
    reset('drive', at(road, routeS), bearing(at(road, routeS), at(road, routeS + driveDir * 10)))
    speed = 10
    offset = -1.85
    toast(
      (driveDir === 1 ? 'Montgenèvre' : 'Sestriere') +
        ' · ' +
        (road.len / 1000).toFixed(1) +
        ' km<small>Follow the road through Cesana and Claviere</small>',
    )
  }
  function arrive(completed = false) {
    if (driver) return parkHere()
    if (gateway) {
      if (completed) holiday.stamp('arrival')
      visit(a.areas[0])
      ui.openTrip('arrived')
      return
    }
    if (road === town.road) {
      if (completed) holiday.stamp('drive')
      reset('walk', town.end.p, town.end.yaw)
      toast('Sestriere · Via Fraiteve')
      return
    }
    visit(a.areas[driveDir === 1 ? 8 : 0])
  }
  function placeHut(h) {
    localHut = h
    const l = closest(a.lifts, h.p, (l) => l.p.at(-1))
    const approach = distance(l.p.at(-1), h.p) < 130 ? world.landing(l) : null
    deck.place(h, approach)
    world.refreshTown()
    floorCacheX = NaN
  }
  function isOnDeck() {
    const [u, v] = deck.local(p)
    return !!localHut && Math.abs(u) < 7 && v >= -3 && v <= 4
  }
  function restaurant(h, travel = false) {
    if (h !== localHut) placeHut(h)
    const r = hut.rotation.y
    if (travel) reset('walk', point(deck.spot(h), r, 3.25), r + Math.PI)
    selectedLift = null
    const menu = cafes[+fr]
    show(
      'cafe',
      safe(h.name),
      say('hut', true) +
        `<span class="sub">Terrace · Wallet €${money}</span>` +
        options(
          menu,
          'order',
          (d) => d[0],
          (d) => '€' + d[1] + ' · Sit at a table',
        ) +
        '<p><small>Menu and prices are fictional.</small></p>',
    )
  }
  function order(i) {
    const [name, price] = cafes[+fr][i]
    if (money - price < (pass ? 0 : 65)) {
      $('#panel p:last-child').textContent = pass ? 'Your wallet is empty.' : 'Keep €65 for the lift pass.'
      return
    }
    if (holiday.active && !holiday.charge(name, price, price >= 10 ? 55 : 20)) return
    money -= price
    meal = name
    dish = i === 2 ? 3 : i === 1 && fr ? 2 : i
    bites = 3
    dismiss()
    reset('meal', point(deck.spot(localHut), hut.rotation.y, 0.85), hut.rotation.y + Math.PI)
    say('food')
  }
  function leaveTable() {
    reset('walk', point(deck.spot(localHut), hut.rotation.y, 3.25), hut.rotation.y)
  }
  function go(dest) {
    sound.stopVoice()
    dismiss()
    pin = exitLift = null
    if (currentMode !== holiday.mode || currentTrip !== holiday.trip) syncHoliday(true)
    const street = visitKey(dest)
    if (street) {
      const town = view.terrain.towns?.districts.find((d) => d.area === street.area)
      const stop = town?.visits?.[street.key]
      if (!stop) {
        visit(a.areas[street.area])
        return toast('Street location unavailable · At the village base')
      }
      const [x, z, heading, pitch, name] = stop
      setArea(a.areas[street.area])
      reset('walk', [x, z], heading)
      lookUp = pitch
      streetArrival = [x, z]
      toast(safe(name) + '<small>Nearby on foot · Estimated viewpoint</small>')
      return
    }
    if (dest === 'motor') return driveTown()
    if (/^(streets|tour)[1-8]$/.test(dest))
      return driveTown(null, Number(dest.at(-1)), dest.startsWith('tour'))
    if (dest === 'aisle') return driveTown(motor.starts.aisle)
    if (dest === 'kandahar') return driveTown(motor.starts.kandahar)
    if (dest === 'upper') return driveTown(motor.starts.fraiteve)
    if (dest === 'garage') {
      const bay = motor.bays.filter((b) => b.kind === 'covered').at(-2)
      return driveTown({ p: point(bay.p, bay.yaw, 6), yaw: bay.yaw + Math.PI })
    }
    if (dest === 'east' || dest === 'west') return startMountainDrive(dest)
    if (dest === 'quick' || dest === 'race') {
      // Late sun across the open pitch, with the lifts still running.
      clock.set(16, true)
      resetService()
      setArea(a.areas[kandahar.area])
      startRun(kandahar, 82, true)
      if (dest === 'race') {
        showGates ??= raceCourse(view.scene, race.gates, (x, z) => H(x, z) + snow.pisteHeight(x, z))
        race.start(prefs.sport, p, time)
        showRace(race.state, 'ready')
        hudKeys()
        toast('Kandahar Sprint<small>9 gates · +2 s for each miss</small>')
      } else toast('Kandahar Agnelli<small>Link left and right turns to score</small>')
      return
    }
    if (dest === 'home') return visit(a.areas[0])
    if (dest.startsWith('pilot')) {
      let site = dest.slice(5)
      const base = site === 'stay' && holiday.active ? village(currentTrip.plan) : 0
      if (site === 'stay') site = holiday.active ? stayOf(currentTrip.plan) : 'hotel'
      setArea(a.areas[base])
      if (site === 'glade') return findGlade()
      if (site === 'square' || site === 'coffee') {
        const spot = site === 'coffee' ? plaza.spots.coffee : plaza.spots.parking
        reset('walk', spot.p, spot.yaw)
        toast(
          site === 'square'
            ? 'Cit Roc · Forecourt<small>Walk down the steps to the ski schools</small>'
            : 'Cit Roc · Coffee kiosk',
        )
        return
      }
      if (site === 'drive') return townDrive()
      if (site === 'meeting') {
        const st = a.lifts.find((l) => l.name === 'Cit Roc').stations[0]
        reset('walk', st.entrance, st.yaw)
        if (holiday.active && currentTrip.stamps.includes('school')) {
          holiday.stamp('meeting')
          toast('Cit Roc · Preskige<small>Ride a piste and link three turns · H for your trip</small>')
        } else toast('Cit Roc · Lesson meeting point')
        return
      }
      const door = a.doors.find(
        (d) =>
          d.area === base &&
          (site === 'hotel' ? d.kind === 'lodge' && !d.service : d.partner === site || d.service === site),
      )
      if (!door) return visit(a.areas[0])
      reset('walk', door.p, door.yaw + Math.PI)
      toast(safe(door.name) + '<small>Enter, then walk forward to the desk</small>')
      return
    }
    const [, key, n] = dest.match(/(\D+)(\d+)/)
    if (['square', 'guest', 'shift', 'night', 'road'].includes(key)) {
      setArea(a.areas[+n])
      if (key === 'road') {
        reset('walk', area.p, 0)
        return drive()
      }
      const target = resort.visit(+n, key)
      reset('walk', target.p, target.yaw)
      if (key === 'square') {
        // Frame the shopfront and sign, allowing for the slope of the square.
        lookUp = clamp(0.225 + target.grade * 0.84, -0.15, 0.5)
      }
      if (key === 'night') setTime(19)
      if (key === 'guest' || key === 'night') {
        if (key === 'guest' && !clock.open) return timePanel()
        const row = resort.start(+n, key)
        if (!row) return toast('Try another village')
        following = { row, state: {}, lens: view.camera.fov }
        journey.show(area.name)
        return
      }
      toast(safe(target.name) + '<small>' + safe(target.note) + '</small>')
      return
    }
    const item = targetItem(key, n)
    if (key === 'areas') return visit(item)
    setArea(a.areas[item.area])
    if (item.outdoor) {
      reset('walk', item.p, item.yaw)
      lookUp = item.kind === 'walk' ? 0.26 : 0.15
      return toast(item.name + '<small>Sestriere · On foot</small>')
    }
    if (key === 'doors') return reset('walk', item.p, item.yaw + Math.PI)
    if (key === 'huts') return restaurant(item, true)
    if (key === 'lifts' || key === 'runs') {
      if (!pass) {
        visit(area)
        tickets(dest)
        return
      }
      if (key === 'lifts') board(item)
      else startRun(item)
    }
  }
  function action(name, v) {
    switch (name) {
      case 'guest-end':
        return stopFollowing()
      case 'guest-rate':
        if (following) journey.toggle()
        break
      case 'pin':
        mark(v)
        break
      case 'unpin':
        pin = null
        dismiss()
        nextHUD = 0
        break
      case 'down':
        board(a.lifts[+v], -1)
        break
      case 'time':
        return timePanel()
      case 'hour':
        return setTime(hours[+v][0])
      case 'leave-race':
        leaveRace()
        hudKeys()
        dismiss()
        return
      case 'restart-run':
        if (mode === 'ride' && run && pass) {
          dismiss()
          startRun(run)
        }
        return
      case 'newday':
        if (holiday.active) return ui.openTrip('today')
        clock.set(9, true)
        renew()
        pin = exitLift = finish = null
        money = 150
        pass = !!holiday.hasPass
        score = 0
        dismiss()
        visit(a.areas[0])
        break
      case 'purchase':
        if (!pass) {
          if (holiday.active && !holiday.buy('day')) return ui.openTrip('today')
          money -= 65
          pass = true
        }
        dismiss()
        sound.click(940)
        if (destination === 'liftList') liftList()
        else if (destination === 'board' || destination === 'down')
          board(selectedLift, destination === 'down' ? -1 : 1)
        else if (destination) go(destination)
        else toast('Pass active · Italy & France')
        break
      case 'board':
        board(selection[+v])
        break
      case 'descend': {
        const r = selection[+v]
        dismiss()
        startRun(r.line, r.s)
        break
      }
      case 'order':
        order(+v)
        break
      case 'interact':
        use()
        break
      case 'branch':
        switchRun()
        break
    }
  }
  function entrance() {
    if (localHut) {
      const [u, v] = deck.local(p)
      // The arched chalet entrance is beyond the left end of the terrace tables.
      if (v > -3.2 && Math.hypot(u + 4.65, v + 3.44) < 2.3)
        return { name: localHut.name, yaw: hut.rotation.y, kind: 'cafe' }
    }
    return doorAt(a.doors, p)
  }
  function leaveRoom() {
    // Keep the outdoor position fixed while the camera moves in room space.
    reset('walk', p, room.door.yaw)
    sound.click(430)
  }
  function use() {
    if (change || (air && (mode === 'walk' || mode === 'inside'))) return
    switch (interact) {
      case 'meet':
        return go('pilotmeeting')
      case 'today':
      case 'market':
      case 'prep':
      case 'bag':
        return ui.openTrip(holiday.active ? interact : 'home')
      case 'counter': {
        const square = resort.counter(p)
        if (!square) return
        const order = counterOrder(square.area, money, pass)
        if (order.money !== money) {
          if (holiday.active) holiday.charge('Village café', money - order.money, 12)
          sound.click(940)
        }
        money = order.money
        toast(order.message)
        return
      }
      case 'enter': {
        const door = entrance()
        if (!door) return
        reset('inside', p, 0)
        room = enterRoom(door, p, deck.height(...p))
        sound.click(620)
        return
      }
      case 'outside':
        return leaveRoom()
      case 'coffee':
        if (money < (pass ? 2 : 67)) return toast(pass ? 'Wallet empty' : 'Keep €65 for the lift pass')
        if (holiday.active) holiday.charge('Espresso', 2, 12)
        money -= 2
        sound.click(940)
        toast('Espresso · €2')
        return
      case 'rent':
      case 'lesson':
      case 'hotel':
        return ui.openTrip(interact)
      case 'rest':
        return timePanel()
      case 'pass':
        tickets('liftList')
        break
      case 'lift':
        liftList()
        break
      case 'chat':
        chat()
        break
      case 'station':
        stationGuide(exitLift)
        break
      case 'join':
        return join(nearGate)
      case 'scan':
        return scan()
      case 'closed':
        return timePanel()
      case 'local':
        board(selectedLift)
        break
      case 'skip':
        // Preserve the last moments on the bench or the release of the tow.
        // From there the regular lift clock runs the unloading sequence.
        advanceClock(
          Math.max(
            0,
            ride.at +
              ride.l.ops.trip -
              clock.now -
              (isChair(ride.type) ? 1 : ride.l.surface && !ride.l.carpet ? 1.48 : 0),
          ),
          +prefs.clockRate ? 1 : 0,
        )
        panorama = false
        lookUp = viewOffset = 0
        advanceLift()
        break
      case 'drive':
        arrive()
        break
      case 'hut':
        restaurant(localHut)
        break
      case 'eat':
        if (bites > 0 && time - foodTime > 0.65) {
          foodTime = time
          bites--
          if (!bites) {
            score += 100
            toast('Enjoyed ' + safe(meal) + ' · +100 pts')
          }
          nextHUD = 0
        }
        break
      case 'leave':
        leaveTable()
        break
      case 'car':
        if (nearParked()) return driveTown(parked)
        drive()
        break
      case 'runs':
        stationGuide(null)
        break
    }
  }
  function switchRun() {
    if (fall || !branch) return
    chosen = chosen ? null : branch
    nextHUD = 0
  }
  function follow(link) {
    run = link.line
    routeS = link.entry
    free = false
    branch = null
    chosen = null
    routeClock = time + 0.8
    toast(safe(routeName(run)))
  }
  function changeGear(to) {
    change = bindingChange(mode === 'unload' ? 'skate' : mode, to)
    charge = jumpUntil = pendingGrab = pendingFlip = 0
    pendingJump = false
    interact = ''
    nextHUD = 0
  }
  function enterPiste() {
    mode = 'ride'
    const here = runsNear(p)[0]
    free = !here || here.d > widthAt(here.line, here.s) * 0.5
    run = here?.line || nearRoutes(a.runs, p, Infinity)[0].line
    routeS = nearest(run, p).s
    hudKeys()
  }
  function finishChange() {
    const { to } = change
    const heading = camYaw + viewOffset
    reset(to, p, yaw, true)
    camYaw = heading
    if (to === 'ride') enterPiste()
  }
  function press(k, source = keys) {
    if (ui.paused() || following) return
    const fresh = !down(k)
    if (k === ' ' && (mode === 'walk' || mode === 'inside') && fresh) hop.press()
    source.add(k)
    if (k === 'alt' && document.pointerLockElement) document.exitPointerLock()
    if (k === 'b' && holiday.active) return ui.openTrip('bag')
    if (k === 'r' && driver) return driveTown(null, road.area ?? 0, driver.tour)
    if (k === 'f' && outing) return picnicAction('pic-end')
    if (k === 't') return timePanel()
    if (k === 'v' && mode === 'lift') {
      panorama = !panorama
      viewOffset = lookUp = 0
      return
    }
    if (fall && k !== 'r') return
    if (change) {
      if (k === 'f' && !change.started) {
        change = null
        nextHUD = 0
      }
      return
    }
    if ((mode === 'skate' || mode === 'unload') && (k === ' ' || k === 'f'))
      return changeGear(k === ' ' ? 'ride' : 'walk')
    if (mode === 'ride' && (air || pendingJump)) {
      if (k === 'q' || k === 'e') {
        pendingGrab = k === 'q' ? 1 : -1
        return
      }
      // Retain a short tap even if both events arrive between physics ticks.
      if (fresh && (k === 'w' || k === 'arrowup')) pendingFlip = 1
      if (fresh && (k === 's' || k === 'arrowdown')) pendingFlip = -1
    }
    if (k === 'e' && !air) use()
    if (k === 'l' && mode === 'walk' && !air) liftList()
    if (k === 'c' && mode === 'walk' && !air) return nearParked() ? driveTown(parked) : drive()
    if (k === 'f' && !air) {
      if (room) return leaveRoom()
      if (queue) {
        if (!queue.scanned || queue.r.at - clock.now > gateLead)
          reset('walk', queue.st.entrance, queue.st.yaw)
        else toast('Loading in progress')
      } else if (mode === 'ride') {
        return changeGear('walk')
      } else if (mode === 'meal') leaveTable()
      else if (mode === 'walk') {
        if (plaza.raised(...p) || walkingFloor(...p) > deck.height(...p) + 0.15)
          return toast('Walk back onto the snow to put on your gear')
        const slope = fallLine(deck.height, p)
        const heading = camYaw + viewOffset
        reset('skate', p, slope.grade > 0.025 ? slope.yaw : yaw, true)
        camYaw = heading
        if (skiing()) {
          sound.buckle(true)
          return enterPiste()
        }
        return changeGear('ride')
      }
    }
    if (mode === 'ride') {
      // Keep a steering tap even if both key events arrive between frames.
      if (fresh && !air && (k === 'a' || k === 'd')) {
        nudge = k === 'a' ? 1 : -1
        nudgeUntil = time + 0.034
      }
      if (fresh && !air && (k === 's' || k === 'arrowdown')) brakeUntil = time + 0.05
      if (k === 'r') {
        if (race.state) return go('race')
        if (!pass) reset('walk', p, yaw)
        else startRun(run, Math.max(0, routeS - 4))
      }
      if (k === ' ') {
        if (air) jumpUntil = time + 0.15
        else charge = 0.01
      }
      if (!air && branch && k === (branch.side === 'left' ? 'arrowleft' : 'arrowright')) {
        source.delete(k)
        switchRun()
      }
    }
  }
  function release(k, source = keys) {
    source.delete(k)
    if (k === ' ' && charge > 0 && !down(' ')) pendingJump = true
  }
  addEventListener('keydown', (e) => {
    if (ui.paused() || e.repeat) return
    if (e.key === ' ' && e.target.closest?.('button')) return
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft'].includes(e.key)) e.preventDefault()
    controllerHints(false)
    press(e.key.toLowerCase())
  })
  addEventListener('keyup', (e) => release(e.key.toLowerCase()))
  addEventListener('blur', () => clear())
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clear()
  })
  touchEl.addEventListener('click', (e) => {
    const k = e.target.dataset.key
    if (['l', 'c', 'f', 'r', 'v'].includes(k)) {
      press(k)
      release(k)
    }
  })
  addEventListener('pointerdown', (e) => {
    if (ui.paused()) return
    const k = e.target.dataset.key
    if (k && !['l', 'c', 'f', 'r', 'v'].includes(k)) {
      try {
        e.target.setPointerCapture?.(e.pointerId)
      } catch {}
      heldButtons.set(e.pointerId, k)
      press(k)
    } else if (e.target.id === 'game' && !e.altKey) {
      if (e.pointerType === 'mouse') {
        // A plain mouse already looks around. One click enables unlimited
        // travel in browsers that support pointer lock.
        if (e.button === 0 && !document.pointerLockElement) e.target.requestPointerLock?.()?.catch?.(() => {})
      } else if (!drag) drag = [e.clientX, e.clientY, viewOffset, lookUp, e.pointerId]
    }
  })
  addEventListener('pointermove', (e) => {
    if (ui.paused() || e.altKey || down('alt')) return
    if (e.pointerType === 'mouse') {
      if (!document.pointerLockElement && e.target.id !== 'game') return
      if (!e.movementX && !e.movementY) return
      // The first unlocked movement can span the whole distance from
      // a menu button back to the snow. Start measuring at the canvas.
      if (anchorMouse) {
        anchorMouse = false
        if (!document.pointerLockElement) return
      }
      // The game faces +Z. Turning right reduces yaw. Screen Y grows
      // down, so subtract it from the vertical look angle as well.
      viewOffset = wrap(viewOffset - e.movementX * 0.0036)
      lookUp = clamp(lookUp - e.movementY * 0.0032, -0.86, 0.79)
    } else if (drag?.[4] === e.pointerId) {
      viewOffset = drag[2] - (e.clientX - drag[0]) * 0.006
      lookUp = clamp(drag[3] - (e.clientY - drag[1]) * 0.004, -0.86, 0.79)
    } else return
    lookDelay = time + 2
  })
  for (const key of ['pointerup', 'pointercancel', 'lostpointercapture'])
    addEventListener(key, (e) => {
      const k = heldButtons.get(e.pointerId)
      if (k) {
        release(k)
        heldButtons.delete(e.pointerId)
      }
      if (drag?.[4] === e.pointerId) {
        drag = null
        lookDelay = time + 1.25
      }
    })
  const footprint = (obj, w, d) => [obj.position.x, obj.position.z, w, d, obj.rotation.y]
  const boothFoot = [0, 0, 4.1, 3.06, 0]
  const carFoot = [0, 0, 2.07, 4.4, 0]
  const solidsBuf = []
  const wallsBuf = []
  const guestDownBuf = [0, 0, 0]
  const playerVec = V(),
    camVec = V(),
    aimVec = V(),
    guestPosVec = V(),
    guestFocusVec = V(),
    guestAimVec = V(),
    guestEyeVec = V()
  const soundPayload = {
    mode: 'walk',
    speed: 0,
    air: 0,
    surface: null,
    board: false,
    edge: 0,
    slip: 0,
    sliding: false,
    altitude: 0,
    storm: false,
    cabin: false,
    span: 0,
    clearing: 0,
    station: false,
    cafe: 0,
    bodies: null,
    p: null,
    yaw: 0,
    dt: 0,
  }
  function pushList(dst, src) {
    if (!src) return
    for (let i = 0; i < src.length; i++) dst.push(src[i])
  }
  function crash(hit, impact) {
    change = null
    park.ride.clear()
    slide.drop()
    body.stroke = body.push = body.brakeTime = 0
    links.reset()
    fall = wipeout(body, hit, impact)
    yaw = body.yaw
    speed = fall.speed
    const surface = snowAtPlayer()
    fx.wipeout.burst(p, yaw, impact, fall.kind, surface, fall.air, hit.body, fall.glance)
    sound.crash(impact, surface.powder)
    pendingJump = false
    charge = jumpUntil = pendingGrab = pendingFlip = edge = 0
    landingSpray = null
    nextHUD = 0
    interact = ''
    toastEl.classList.remove('show')
  }
  function solids(extra = 0) {
    boothFoot[0] = counter.position.x
    boothFoot[1] = counter.position.z
    boothFoot[4] = counter.rotation.y
    carFoot[0] = vehicle.position.x
    carFoot[1] = vehicle.position.z
    carFoot[4] = vehicle.rotation.y
    solidsBuf.length = 0
    solidsBuf.push(boothFoot, carFoot)
    pushList(solidsBuf, deck.boxes)
    pushList(solidsBuf, world.lanes)
    pushList(solidsBuf, town.posts)
    pushList(solidsBuf, valley.posts)
    pushList(solidsBuf, motor.posts)
    pushList(solidsBuf, motor.boxes)
    pushList(solidsBuf, districts.boxes)
    pushList(solidsBuf, plaza.boxes)
    if (mode !== 'walk') pushList(solidsBuf, plaza.rideBoxes)
    pushList(solidsBuf, resort.boxes())
    if (Math.abs(p[0] - parkMidX) < 350 && Math.abs(p[1] - parkMidZ) < 350)
      pushList(solidsBuf, park.boxes(air))
    if (
      p[0] > boxBounds[0] - 40 &&
      p[0] < boxBounds[2] + 40 &&
      p[1] > boxBounds[1] - 40 &&
      p[1] < boxBounds[3] + 40
    ) {
      pushList(solidsBuf, box.boxes(air))
      pushList(solidsBuf, slide.walls(p, air))
    }
    avoid(p, world.solids, view.trunks, solidsBuf, air, extra)
    const px = p[0],
      pz = p[1]
    for (let i = 0; i < towerContacts.length; i++) {
      const tc = towerContacts[i]
      const r = tc[2] + extra
      if (Math.abs(px - tc[0]) < r && Math.abs(pz - tc[1]) < r) slideTree(p, tc, extra)
    }
    if (counter.visible) {
      const cGuests = counter.userData.guests
      for (let i = 0; i < cGuests.length; i++) slideTree(p, cGuests[i].contact, extra)
    }
    if (air < 1.6) {
      const platform = world.traffic.platform
      for (let i = 0; i < platform.length; i++) slideTree(p, platform[i], extra)
    }
  }
  function contacts(dt) {
    const count = contactSteps(body.speed, dt)
    if (count === 1) return moveToContact(dt, time - dt)
    let travelled = 0
    const step = dt / count
    for (let i = 0; i < count && !fall; i++) travelled += moveToContact(step, time - dt + i * step)
    return travelled
  }
  function moveToContact(dt, start) {
    const previous = p
    p = [p[0] + body.vx * dt, p[1] + body.vz * dt]
    const hit = sweepContact(previous, p, view.trunks, fx.bodies, air, dt, start)
    if (hit) {
      const { nx, nz } = hit
      const impact = impactSpeed(body, hit)
      p = [hit.x, hit.z]
      if (onBoard() && impact >= 4.2) {
        crash(hit, impact)
        return 0
      }
      // Slide the rest of this tick along the moving contact, without
      // inheriting a passing skier's speed on the next tick.
      const remaining = (1 - hit.t) * dt
      p[0] += (body.vx + nx * impact) * remaining
      p[1] += (body.vz + nz * impact) * remaining
      deflect(body, nx, nz)
    }
    const [x, z] = p
    solids()
    const dx = p[0] - x,
      dz = p[1] - z
    const depth = Math.hypot(dx, dz)
    if (depth > 1e-6) {
      const wall = { kind: 'obstacle', nx: dx / depth, nz: dz / depth }
      const impact = impactSpeed(body, wall)
      if (onBoard() && impact >= 4.2) {
        crash(wall, impact)
        return 0
      }
      deflect(body, dx, dz)
    }
    const [u, v] = p
    if (avoid(p, world.flexible, [], [])) deflect(body, p[0] - u, p[1] - v)
    speed = onBoard() ? body.groundSpeed : body.speed
    yaw = body.yaw
    return distance(previous, p)
  }
  function recover(dt, brake) {
    const slope = gradient()
    const done = fallStep(fall, dt, slope, snowAtPlayer(), brake)
    air = fall.air
    p = slideToContact(fall, p, slope, dt, view.trunks, fx.bodies, time - dt)
    const [x, z] = p
    // As shoulders and bindings roll out beside the hips, make room for
    // the wider silhouette. Keep corrections small in crowded lift lanes.
    const extra = 0.46 * fall.tilt
    if (!air) {
      for (const guest of fx.bodies) {
        if (guest.down) {
          guestDownBuf[0] = guest.x
          guestDownBuf[1] = guest.z
          guestDownBuf[2] = guest.radius + playerRadius
          slideTree(p, guestDownBuf, extra * 0.6)
        }
      }
    }
    solids(extra)
    avoid(p, world.flexible, [], [])
    const dx = p[0] - x,
      dz = p[1] - z
    const depth = Math.hypot(dx, dz)
    if (depth > 1e-6) {
      checkSlide(fall, dx, dz, slope)
      const fraction = Math.min(1, (3.4 * dt) / depth)
      p[0] = x + dx * fraction
      p[1] = z + dz * fraction
    }
    slide.track(dt, p, air)
    speed = fall.speed
    body.slip = wrap(fall.boardYaw - yaw - (body.switch ? Math.PI : 0))
    body.twist += clamp(clamp(body.slip, -Math.PI / 2, Math.PI / 2) - body.twist, -6 * dt, 6 * dt)
    body.compression = mix(body.compression, fall.tilt, ease(13, dt))
    if (done) {
      if (mode === 'skate') {
        yaw = body.yaw = yaw + body.slip
        body.slip = body.twist = 0
      } else {
        body.skid = Math.sign(body.slip) || body.skid
        body.braking = brake ? 1 : 0
      }
      fall = null
      nextHUD = 0
    }
  }
  function advanceClock(dt, rate) {
    const wasOpen = clock.open,
      day = clock.day
    clock.advance(dt, rate, !!queue || !!ride)
    if (clock.day !== day) renew()
    if (!wasOpen && clock.open) resetService()
    if (wasOpen && !clock.open) {
      for (const l of a.lifts) l.ops.close(clock.now)
      if (queue && !queue.scanned) {
        reset('walk', queue.st.entrance, queue.st.yaw)
        toast('Lifts closed · First lift at 08:00')
      }
    }
  }
  function stepHop(dt, ground) {
    const height = hop.step(dt, ground)
    if (air > 0 && !height) {
      const deck = mode === 'inside' || isOnDeck() || plaza.raised(...p)
      sound.step(deck ? 'wood' : snow.sample(p, clock.hour).kind, speed, 'land')
      if (!deck) {
        fx.footfall(p, yaw, -1)
        fx.footfall(p, yaw, 1)
      }
    }
    return height
  }
  function land() {
    air = 0
    yaw = body.yaw
    const jump = park.ride.touch(body, p)
    const { skid, caught, missedFlip } = touchdown(body)
    if (jump) body.landing.jump = jump
    park.ride.landed(body.landing)
    if (caught) {
      crash({ kind: 'edge' }, Math.hypot(body.impact, body.groundSpeed * Math.sin(skid)))
      if (missedFlip) toast('Under-rotated · Start the flip sooner')
      return
    }
    sound.land(body.impact, snowAtPlayer().powder)
    if (!slide.under) landingSpray = { p: [...p], yaw, speed: body.groundSpeed, skid, impact: body.impact }
    // As on foot, accept a tap just before touchdown. Wait for purchase
    // before pushing off, even when the button has already been released.
    if (time < jumpUntil) {
      charge = 0.01
      pendingJump = !down(' ')
    }
    jumpUntil = 0
    nextHUD = 0
  }
  function award({ degrees, points, grab, save, flip, flipDenied }) {
    replay.mark('trick', { degrees, points, grab, flip, save, switch: body.switch })
    score += points
    const turn = flip && (flip > 0 ? 'Frontflip' : 'Backflip')
    const trick = grab
      ? grabLabel(grab, skiing())
      : !flip && (degrees ? 'Spin' : skiing() ? 'Straight air' : 'Ollie')
    const hint =
      flipDenied && (flipDenied === 'charge' ? 'Hold Jump longer to flip' : 'Flip sooner after takeoff')
    toast(
      [save && 'Saved', turn, trick, degrees && degrees + '°', body.switch && 'Switch', '+' + points, hint]
        .filter(Boolean)
        .join(' · '),
    )
    nextHUD = 0
  }
  function advance(dt) {
    if (following) {
      advanceClock(dt, Number(prefs.clockRate))
      return
    }
    const horizontal = stick.x || pad.x
    const vertical = stick.y || pad.y
    if (pad.lookX || pad.lookY) {
      viewOffset = wrap(viewOffset - pad.lookX * 2.72 * dt)
      lookUp = clamp(lookUp - pad.lookY * 1.38 * dt, -0.86, 0.79)
      lookDelay = time + 0.36
    }
    const steer = clamp(+down('a', 'arrowleft') - down('d', 'arrowright') - horizontal, -1, 1)
    const left = !steer && mode === 'ride' && !air && time < nudgeUntil ? nudge : steer,
      push = down('w', 'arrowup') || stick.y < -0.35 || pad.tuck,
      brake = down('s', 'arrowdown') || stick.y > 0.32 || (mode === 'ride' && time < brakeUntil) || pad.brake
    let rate = 1
    if (push && mode === 'lift') rate = 1 + 13 * smooth(1, 3.6, ride.at + ride.l.ops.trip - clock.now)
    if (push && queue) {
      const wait = queue.r.at - clock.now
      if (!queue.scanned) rate = queue.ready ? 1 : 8
      else if (clock.now - queue.tap > 1) rate = wait > 14 ? (queue.st.l.tram ? 90 : 10) : wait > 3 ? 4 : 1.8
    }
    const scale = Number(prefs.clockRate)
    advanceClock(dt * rate, scale ? (rate - 1 + scale) / rate : 0)
    if (outing) return
    if (fall) return recover(dt, brake)
    turn = mix(turn, left, ease(9, dt))
    if (room) {
      camYaw += (+down('arrowleft') - down('arrowright')) * dt * 2.2
      yaw = camYaw + viewOffset
      walkStep(
        body,
        dt,
        yaw,
        +down('a') - down('d') - horizontal,
        +down('w', 'arrowup') - down('s', 'arrowdown') - vertical,
        down('shift') || stick.run,
        { dx: 0, dz: 0 },
        air > 0,
      )
      const d = moveInside(room, body, dt)
      air = stepHop(dt, 0)
      speed = body.speed
      const phase = step
      if (!air) step += d * 4.4
      if (Math.floor(phase / Math.PI) !== Math.floor(step / Math.PI)) sound.step('wood', speed)
      return
    }
    if (mode === 'walk') {
      const orbit = +down('arrowleft') - down('arrowright')
      camYaw += orbit * dt * 2.2
      walkStep(
        body,
        dt,
        camYaw + viewOffset,
        +down('a') - down('d') - horizontal,
        +down('w', 'arrowup') - down('s', 'arrowdown') - vertical,
        down('shift') || stick.run,
        gradient(),
        air > 0,
      )
      const d = contacts(dt)
      slide.track(dt, p, air)
      air = stepHop(dt, floorAtPlayer())
      const stride = 1.32 + 1.12 * clamp((speed - 1.6) / 2.4)
      const phase = step
      if (!air) step += (Math.PI * 2 * Math.min(d, dt * speed)) / stride
      if (Math.floor(phase / Math.PI) !== Math.floor(step / Math.PI)) {
        const wood = isOnDeck() || plaza.raised(...p)
        sound.step(wood ? 'wood' : snow.sample(p, clock.hour).kind, speed)
        if (!wood) fx.footfall(p, yaw, Math.floor(step / Math.PI) % 2 ? -1 : 1)
      }
    } else if (mode === 'drive') {
      const entry = speed
      const townTrip = road !== world.road
      if (driver) {
        road.step(driver, dt, { steer: left, push, brake }, fx.bodies)
        p = [...driver.p]
        yaw = driver.yaw
        speed = driver.speed
      } else {
        const local = road === valley.road ? valley : town
        speed = clamp(
          speed + (push ? 12 : brake ? -24 : 0) * dt,
          0,
          townTrip ? (local.speedLimit?.(routeS) ?? local.cruise) : 42,
        )
        const bend = wrap(bearing(at(road, routeS + driveDir * 7), at(road, routeS + driveDir * 25)) - yaw)
        speed = mix(speed, Math.min(speed, Math.max(8, 42 - 31 * Math.abs(bend))), dt * 4)
        routeS = clamp(routeS + speed * dt * driveDir, 0, road.len)
        if (
          (townTrip && routeS >= local.end.car.s) ||
          (routeS === road.len && driveDir > 0) ||
          (routeS === 0 && driveDir < 0)
        )
          return arrive(true)
        offset = clamp(offset + turn * dt * 4, -2.9, 2.9)
        offset = townTrip
          ? clamp(offset, -local.limit(routeS), local.limit(routeS))
          : resort.keepRight(offset, dt, { dir: driveDir, s: routeS, speed })
        const r = bearing(at(road, routeS - 3 * driveDir), at(road, routeS + 7 * driveDir))
        yaw += wrap(r - yaw) * dt * 9
        p = point(at(road, routeS), yaw + Math.PI / 2, offset)
      }
      vehicle.position.set(p[0], asphalt(...p) + 0.019, p[1])
      const facing = driver ? yaw : yaw + turn * 0.06
      const slope = (angle) => Math.atan2(asphalt(...point(p, angle, 1)) - asphalt(...point(p, angle, -1)), 2)
      vehicle.rotation.set(-slope(facing), facing, slope(facing + Math.PI / 2), 'YXZ')
      // Slowing for a bend shows the brake lights as well as the pedal.
      vehicle.userData.gear.drive(dt, {
        turn: driver ? driver.wheel / 0.6 : turn,
        brake: brake || entry - speed > 3 * dt,
        ground: asphalt,
        tunnel: townTrip ? 0 : smooth(-18, 4, tunnelDepth(routeS)),
      })
    } else if (mode === 'queue') {
      advanceLine()
    } else if (ride) {
      advanceLift()
    } else if (change && !speed && !body.stroke) {
      // Both boots must be still before reaching for a buckle.
      // A quick release for a push across the flat. Keep both audible
      // clicks and the full glove movement before planting the boot.
      const done = change.step(change.to === 'skate' && push ? dt * 1.65 : dt, speed, sound.buckle)
      body.plant *= Math.exp(-dt * 10)
      releaseEdge(body, dt)
      body.slip *= Math.exp(-dt * 8)
      edge *= Math.exp(-dt * 10)
      if (change.to === 'ride') {
        const slope = fallLine(deck.height, p)
        if (slope.grade > 0.025) yaw += clamp(wrap(slope.yaw - yaw) * ease(6, dt), -3.5 * dt, 3.5 * dt)
      }
      if (done) finishChange()
    } else if (mode === 'skate') {
      const slope = gradient()
      const surface = snowAtPlayer()
      const plant = skateStep(body, dt, slope, change ? 0 : left, push && !change, brake || !!change, surface)
      if (plant) {
        sound.step(surface.kind, speed, 'push')
        fx.footfall(p, yaw, 1)
      }
      contacts(dt)
      if (fall) return
      slide.track(dt, p, air)
      edge = body.edge
      body.compression = mix(body.compression, body.push * 0.24, ease(15, dt))
    } else if (mode === 'ride') {
      const n = nearestHint(run, p)
      if (!free) routeS = n.s
      if (chosen && n.s >= chosen.exit - 1.2 && n.d < 14 && !air) {
        follow(chosen)
        return
      }
      if (!free && n.d > widthAt(run, n.s) * 0.62) {
        free = true
        chosen = branch = null
      }
      const slope = slide.slope(p) ?? park.shape.slope(boardFloor, p)
      const oldHeight = floorAtPlayer()
      const headingBefore = body.yaw
      body.skis = skiing()
      body.linked = links.count
      body.setup = holiday.active ? currentTrip.setup : null
      if (!air) {
        const surface = snowAtPlayer()
        // On a flat, stop to release the rear binding for a push. On
        // a slope gravity starts the run with both boots fastened.
        if (
          !body.skis &&
          !change &&
          !charge &&
          !body.switch &&
          push &&
          !brake &&
          speed < 0.42 &&
          slope.grade < 0.025
        )
          changeGear('skate')
        if (slide.sliding) slide.slide(dt, body, p, change ? 0 : left, brake || !!change)
        else
          boardStep(
            body,
            dt,
            slope,
            change ? 0 : slide.guide(p, body, left),
            push && !change,
            brake || !!change,
            surface,
            charge,
          )
        if (charge && !pendingJump) charge = clamp(charge + dt, 0, 0.75)
        const kicker = park.shape.lip(p, body, dt)
        if (kicker) {
          // Releasing on the ramp or holding through it springs from the lip.
          park.ride.launch(body, p, kicker, charge, -vertical)
          pendingJump = false
          charge = 0
        } else if (
          pendingJump &&
          !slide.waits(p, body) &&
          !park.ride.waits(p, body) &&
          (!body.landing || body.landing.settled)
        ) {
          boardLaunch(body, slope, charge, surface, -vertical)
          pendingJump = false
          charge = 0
        } else if (!charge && !slide.sliding && body.speed >= 8 && oldHeight === H(...p))
          crest(body, slide.surface(p) ?? H, p, oldHeight, dt)
      } else if (time < jumpUntil && popFromCrest(body, slope, snowAtPlayer(), -vertical)) {
        jumpUntil = 0
      }
      contacts(dt)
      if (fall) return
      if (slide.track(dt, p, body.lift, body, charge)) {
        pendingJump = false
        charge = 0
      }
      if (body.lift) {
        const hand = pendingGrab || (down('q') ? 1 : down('e') ? -1 : 0)
        // Keyboard flips use the press event only. Releasing one of two
        // held directions in the air must never count as a new press.
        const flip = pendingFlip || -vertical
        if (pendingFlip) body.flipLock = 0
        pendingGrab = pendingFlip = 0
        if (fly(body, dt, oldHeight, floorAtPlayer(), gradient(), left, hand, flip)) {
          land()
          if (fall) return
        } else park.ride.air(dt, body)
      } else {
        const result = settleLanding(body, dt)
        if (result) {
          award(result)
          park.ride.paid(result, body.switch)
        }
        const slideResult = slide.settle(dt, body)
        if (slideResult) {
          score += slideResult.points
          nextHUD = 0
          toast(
            [slideResult.label, slideResult.switch && 'Switch', '+' + slideResult.points]
              .filter(Boolean)
              .join(' · '),
          )
        }
      }
      speed = body.groundSpeed
      air = body.lift
      edge = body.edge
      const bonus = links.step(dt, body, headingBefore, !air && !slide.sliding && !change)
      if (bonus) {
        sound.link(links.count)
        turnPoints += bonus
        score += bonus
        nextHUD = 0
      }
      flex(body, charge, time, dt)
      if (time > routeClock || (!free && run.len - n.s < 2)) {
        routeClock = time + 0.22
        const routes = nearRoutes(a.runs, p, 32)
        if (
          free &&
          routes[0] &&
          routes[0].line.len - routes[0].s > 6 &&
          routes[0].d < widthAt(routes[0].line, routes[0].s) * 0.45 &&
          Math.abs(wrap(bearing(p, at(routes[0].line, routes[0].s + 12)) - yaw)) < 1.1
        ) {
          run = routes[0].line
          routeS = routes[0].s
          free = false
        }
        branch =
          free || race.state ? null : chosen || nextFork(a.runs, run, routeS, Math.max(42, speed * 3.5))
        if (!air && !free && n.line === run && run.len - n.s < 3) {
          const continuations = run.links
            .filter(([d]) => Math.abs(run.len - d) < 4)
            .map(([, i, entry]) => ({ line: a.runs[i], entry }))
          const cost = (link) =>
            Math.abs(wrap(bearing(at(link.line, link.entry), at(link.line, link.entry + 12)) - yaw)) +
            (link.line.name === run.name ? 0 : link.line.name === 'Link' ? 0.63 : 0.31)
          continuations.sort((a, b) => cost(a) - cost(b))
          if (continuations.length && cost(continuations[0]) < 1.87) {
            follow(continuations[0])
            return
          }
          const next = routes.find(
            (r) =>
              r.line !== run &&
              r.s < r.line.len - 15 &&
              r.d < 14 &&
              Math.abs(wrap(bearing(p, at(r.line, r.s + 14)) - yaw)) < 1.6,
          )
          if (next) {
            run = next.line
            routeS = next.s
            branch = null
            toast(safe(routeName(run)))
          } else {
            free = true
            branch = chosen = null
            if (finish !== run) {
              finish = run
              score += 250
              toast('Run complete · +250')
            }
            return
          }
        }
      }
    }
    if (p[0] < -17300 || p[0] > 6200 || p[1] < -9500 || p[1] > 9400) {
      visit(area)
      toast('Returned to base')
      return
    }
    if (Math.abs(p[0] - lastFrX) + Math.abs(p[1] - lastFrZ) > 2) {
      lastFrX = p[0]
      lastFrZ = p[1]
      if (france(a, p) !== fr) {
        fr = !fr
        if (mode === 'drive') toast(fr ? 'Bienvenue en France' : 'Benvenuti in Italia')
        else say(fr ? 'welcome' : 'hello')
      }
    }
    if (mode === 'walk' || mode === 'meal' || queue || (mode === 'ride' && speed <= 0.8 && !change)) return
    if (!drag && time > lookDelay && !ride) {
      viewOffset = wrap(viewOffset) * Math.exp(-dt * 3.4)
      lookUp *= Math.exp(-dt * 3.4)
    }
    const response = mode === 'drive' ? 4 : mode === 'ride' ? (skiing() ? 10.5 : 9) : 7
    // Let the board get around the tow post before the camera swings in.
    const pan = dt * (mode === 'unload' && ride.l.surface && !ride.l.carpet ? 0.88 : 3.4)
    camYaw += clamp(wrap(yaw - camYaw) * ease(response, dt), -pan, pan)
  }
  function pitch() {
    return Math.round((Math.atan(gradient().grade) * 180) / Math.PI)
  }
  let placeMiniEl = null,
    placeTitleEl = null,
    placeBalEl = null,
    lastPlaceMini = '',
    lastPlaceTitle = '',
    lastPlaceBal = '',
    lastClockText = '',
    lastTripHidden = null,
    lastTripText = '',
    lastObjHtml = null
  let gaugeActive = false,
    gaugeStrongEl = null,
    gaugeUnitNode = null,
    gaugeSmallEl = null,
    gaugeProgEl = null,
    lastGaugeVal = '',
    lastGaugeSmall = null,
    lastGaugeCharge = -1
  function hud(surface) {
    const walking = mode === 'walk',
      skating = mode === 'skate',
      riding = mode === 'ride',
      near = closest(a.areas, p),
      cafe = closest(a.huts, p)
    const d = distance(deck.spot(cafe), p),
      station = closest(a.lifts, p, (l) => l.p[0]),
      liftDistance = distance(station.p[0], p)
    const summit = closest(a.lifts, p, (l) => l.p.at(-1))
    if (!exitLift || distance(exitLift.p.at(-1), p) > 24)
      exitLift = distance(summit.p.at(-1), p) < 17 ? summit : null
    const atSummit = (walking || (onBoard() && speed < 2.5)) && exitLift
    if (cafe !== localHut && d < 250) placeHut(cafe)
    if (walking && area !== near && distance(near.p, p) < 55) setArea(near)
    const nearTown = distance(p, near.p) < 105
    const nextClock = clockText(clock.hour)
    if (nextClock !== lastClockText) {
      resortTimeEl.textContent = nextClock
      lastClockText = nextClock
    }
    const title = driver
      ? driver.street || area.name
      : gateway
        ? gateway.key === 'east'
          ? valley.name
          : 'Cesana → Sestriere'
        : outing
          ? 'Picnic break'
          : room
            ? room.door.name
            : queue
              ? queue.st.l.name
              : mode === 'drive'
                ? road === town.road
                  ? town.name
                  : driveDir === 1
                    ? 'To Montgenèvre'
                    : 'To Sestriere'
                : mode === 'meal'
                  ? localHut.name
                  : ride
                    ? ride.l.name
                    : skating
                      ? (exitLift?.name ?? (liftDistance < 18 ? station.name : near.name))
                      : riding
                        ? surface.kind === 'powder'
                          ? 'Off piste'
                          : free
                            ? 'On piste'
                            : routeName(run)
                        : d < 11
                          ? cafe.name
                          : atSummit
                            ? exitLift.name
                            : near.name
    const h = Math.round(ride ? ride.pose.y : mode === 'drive' ? asphalt(...p) : floorAtPlayer() + air)
    if (!placeMiniEl) {
      placeMiniEl = document.createElement('div')
      placeMiniEl.className = 'mini'
      placeTitleEl = document.createElement('h3')
      placeBalEl = document.createElement('div')
      placeBalEl.className = 'balance'
      placeEl.replaceChildren(placeMiniEl, placeTitleEl, placeBalEl)
    }
    const nextMini = `${fr ? 'France' : 'Italy'} · ${h.toLocaleString('en-US')} m`
    if (nextMini !== lastPlaceMini) {
      placeMiniEl.textContent = nextMini
      lastPlaceMini = nextMini
    }
    if (title !== lastPlaceTitle) {
      placeTitleEl.textContent = title
      lastPlaceTitle = title
    }
    const nextBal = `${holiday.mode === 'free' ? 'Free ride' : pass ? (holiday.active && currentTrip.until > currentTrip.day ? 'Lift pass' : 'Day pass') : 'No pass'} · €${money} · ${score} pts`
    if (nextBal !== lastPlaceBal) {
      placeBalEl.textContent = nextBal
      lastPlaceBal = nextBal
    }
    const nextTripHidden = !holiday.active
    if (nextTripHidden !== lastTripHidden) {
      tripTrackerEl.hidden = nextTripHidden
      lastTripHidden = nextTripHidden
    }
    if (holiday.active) {
      const t = currentTrip
      const status =
        t.hunger >= 70
          ? 'Hungry'
          : t.energy < 25
            ? 'Tired'
            : t.stamps.includes('meeting') && t.turns < 3
              ? 'Turns ' + t.turns + '/3'
              : t.setup
                ? boardProfiles[t.setup.board].name
                : 'My trip'
      const nextTripText = `Day ${t.day} · ${status} · ${Math.ceil(t.energy)}%`
      if (nextTripText !== lastTripText) {
        tripTrackerEl.textContent = nextTripText
        lastTripText = nextTripText
      }
    }
    let prompt = '',
      sub = ''
    interact = ''
    if (outing) {
      interact = 'bag'
      prompt = 'Open backpack'
      sub = outing.food
        ? safe(foodName(outing.food)) + ' · ' + Math.ceil(currentTrip.energy) + '% energy'
        : 'Look around'
    } else if (room) {
      const [x, z] = room.p
      if (Math.hypot(x, z + 4) < 2) {
        interact = 'outside'
        prompt = 'Go outside'
      } else if (z > 0 && Math.abs(x) < 2.7) {
        if (room.door.service === 'market') {
          interact = 'market'
          prompt = holiday.active ? 'Shop for groceries' : 'Plan a holiday to buy groceries'
        } else if (room.door.service) {
          if (ownKitchen()) {
            interact = 'prep'
            prompt = 'Kitchen & overnight'
          } else sub = 'Private residence · ' + safe(room.door.name)
        } else if (room.door.kind === 'cafe') {
          interact = 'coffee'
          prompt = 'Order espresso · €2'
        } else if (room.door.partner) {
          interact = room.door.partner === 'surf' ? 'rent' : 'lesson'
          prompt = interact === 'rent' ? 'Choose a board' : 'Snowboard lessons'
        } else if (room.door.kind === 'shop') {
          interact = 'lift'
          prompt = pass ? 'Browse nearby lifts' : 'Buy day pass'
        } else {
          const booked =
            holiday.active &&
            stayOf(currentTrip.plan) === 'hotel' &&
            room.door.area === village(currentTrip.plan)
          interact = booked ? 'hotel' : holiday.active ? 'today' : 'rest'
          prompt = booked ? 'Stay overnight' : holiday.active ? 'See your trip' : 'Rest by the fire'
        }
      } else sub = 'F · Leave ' + safe(room.door.name)
    } else if (fall) {
      const obstacle = {
        tree: 'Tree',
        rock: 'Rock',
        ski: 'Skier',
        board: 'Snowboarder',
        walk: 'Pedestrian',
        edge: 'Caught edge',
        obstacle: 'Obstacle',
      }
      sub = fall.age < fall.rise ? 'Wipeout · ' + obstacle[fall.kind] : 'Getting up'
    } else if (mode === 'unload') {
      sub = change
        ? change.to === 'ride'
          ? skiing()
            ? 'Ski after the ramp'
            : 'Strap in after the ramp'
          : 'Step off after the ramp'
        : 'Gliding clear'
    } else if (change) {
      sub = !change.started
        ? 'Braking'
        : change.to === 'ride'
          ? skiing()
            ? 'Setting skis'
            : 'Strapping in'
          : change.to === 'walk'
            ? 'Stepping off'
            : 'Releasing rear boot'
    } else if (walking || riding || skating) {
      nearGate = world.stations.find(
        (st) => distance(p, st.entrance) < 3.45 || (queueDistance(st, p) < 1.89 && st.local(p)[1] < gateV),
      )
      const boothDist = Math.hypot(p[0] - counter.position.x, p[1] - counter.position.z)
      const carDist = Math.hypot(p[0] - vehicle.position.x, p[1] - vehicle.position.z)
      guest = fx.locals
        .filter((g) => distance(g.contact, p) < 2.6)
        .sort((a, b) => distance(a.contact, p) - distance(b.contact, p))[0]
      const door = walking && entrance()
      const square = walking && resort.counter(p)
      const plazaService = walking && plaza.interaction(p)
      const diner = walking && isOnDeck() && closest(deck.diners, p, (g) => g.contact)
      if (nearGate && (walking || speed < 3)) {
        interact = clock.open ? 'join' : 'closed'
        prompt = clock.open ? (pass ? 'Join ' : 'Buy pass · ') + nearGate.l.name : 'Closed · See hours'
        if (clock.open)
          sub =
            activity(clock.hour) +
            ' · ~' +
            Math.ceil(queueAt(nearGate, clock.now, clock.hour).wait) +
            ' s wait'
      } else if (plazaService) {
        interact = plazaService === 'lesson' ? 'meet' : 'coffee'
        prompt = interact === 'meet' ? 'Meet your instructor at Cit Roc' : 'Kiosk · Espresso €2'
      } else if (square) {
        const [name, price] = specials[square.area]
        interact = 'counter'
        prompt = name + ' · €' + price
      } else if (door) {
        interact = 'enter'
        prompt = 'Enter ' + door.name
      } else if (walking && !pass && world.ticketMachine(p)) {
        interact = 'pass'
        prompt = 'Buy a day pass · €65'
      } else if (diner && distance(diner.contact, p) < 2.05) {
        guest = diner
        interact = 'chat'
        prompt = 'Talk to ' + guest.name
      } else if (
        d < 8 &&
        deck.local(p)[1] > -2.95 &&
        Math.abs(deck.local(p)[0]) < 6.8 &&
        (walking || speed < 3)
      ) {
        interact = 'hut'
        prompt = 'Eat at ' + cafe.name
      } else if (walking && guest && (!atSummit || distance(p, world.landing(exitLift)) > 2.5)) {
        interact = 'chat'
        prompt = 'Talk to ' + guest.name
      } else if (atSummit) {
        interact = 'station'
        prompt = 'Station & nearby pistes'
      } else if (walking && carDist < 3.6) {
        interact = 'car'
        prompt = nearParked() ? 'Continue town drive' : 'Get in car'
      } else if (walking && boothDist < 10 && !pass) {
        interact = 'pass'
        prompt = 'Talk to ticket seller'
      } else if (liftDistance < 13 && (walking || speed < 4)) {
        interact = 'local'
        selectedLift = station
        prompt = 'Go to queue · ' + station.name
      } else if (walking && (liftDistance < 55 || (nearTown && pass))) {
        interact = 'lift'
        prompt = pass ? 'Choose a lift' : 'Buy a day pass'
      } else if (walking) {
        interact = 'runs'
        prompt = 'Explore nearby'
      }
      if (!clock.open && ['local', 'pass', 'lift'].includes(interact)) {
        interact = 'closed'
        prompt = 'Lifts closed · See hours'
      }
      if (riding && branch)
        sub = `<button data-act="branch"><kbd>${branch.side === 'left' ? '←' : '→'}</kbd>${chosen ? 'Following' : 'Join'} ${safe(routeName(branch.line))} · ${Math.max(0, Math.round(branch.exit - routeS))} m</button>`
      if (pin && distance(pin.p, p) < 7) {
        toast('Reached ' + safe(pin.name))
        pin = null
      }
      // Leave the selected frontage or landmark in view until the player
      // sets off. A deliberately pinned destination always takes priority.
      if (streetArrival && distance(streetArrival, p) > 4) streetArrival = null
      const target = pin || (!streetArrival && (walking || skating) && d < 130 && d > 8 ? cafe : null)
      if (!sub && target) {
        const turn = wrap(camYaw + viewOffset - bearing(p, target.p))
        sub =
          '<span class="direction"><span style="transform:rotate(' +
          turn +
          'rad)">↑</span>' +
          safe(target.name) +
          ' · ' +
          Math.round(distance(p, target.p)) +
          ' m' +
          (pin ? '<button data-act="unpin" aria-label="Clear marker">×</button>' : '') +
          '</span>'
      }
    } else if (queue) {
      const wait = queue.r.at - clock.now
      if (queue.scanned) {
        if (shortcutsEl.firstElementChild) shortcutsEl.firstElementChild.hidden = true
        if (wait <= gateLead) {
          if (shortcutsEl.lastElementChild) shortcutsEl.lastElementChild.hidden = true
          const fBtn = touchEl.querySelector('[data-key="f"]')
          if (fBtn) fBtn.hidden = true
        }
      }
      const ahead = queue.ready ? 0 : Math.max(0, Math.floor((wait - gateLead) / queue.st.l.ops.spacing))
      if (!queue.scanned && queue.ready) {
        interact = 'scan'
        prompt = 'Scan day pass'
      }
      sub =
        (queue.scanned
          ? wait > gateLead
            ? 'Pass accepted'
            : wait > 2
              ? 'Moving into place'
              : 'Boarding'
          : queue.ready
            ? 'At the reader'
            : ahead
              ? ahead + (ahead === 1 ? ' group' : ' groups') + ' ahead'
              : 'Approaching reader') +
        ' · ' +
        Math.ceil(wait) +
        ' s'
    } else if (driver) {
      interact = 'drive'
      prompt = driver.parked ? 'Park here · ' + driver.parked.name : Math.abs(speed) < 0.55 ? 'Get out' : ''
      sub = safe(
        driver.hint ||
          (driver.parked
            ? 'Bay ' + driver.parked.bay
            : driver.blocked
              ? 'Reverse to back out'
              : driver.surface === 'snow'
                ? 'Snow · Low grip'
                : road.area && distance(p, road.bays[1].p) > 35
                  ? area.name + ' · P ' + Math.round(distance(p, road.bays[1].p)) + ' m'
                  : area.name + ' · Free steering'),
      )
    } else if (mode === 'lift' || mode === 'drive') {
      const lift = mode === 'lift',
        fraction = gateway
          ? Math.abs(routeS - gateway.start) / gateway.distance
          : lift
            ? ride.dir > 0
              ? ride.s / ride.l.len
              : 1 - ride.s / ride.l.len
            : driveDir === 1
              ? routeS / road.len
              : 1 - routeS / road.len
      sub = `<progress value="${fraction}" max="1"></progress> ${Math.round(fraction * 100)}%`
      interact = lift ? 'skip' : 'drive'
      prompt = lift ? (ride.dir > 0 ? 'Skip to summit' : 'Skip to valley') : 'Skip to arrival'
    } else {
      interact = bites ? 'eat' : 'leave'
      prompt = bites ? 'Enjoy ' + meal + ' · ' + bites : 'Leave table'
    }
    let progressFraction = -1
    if (mode === 'lift' || (mode === 'drive' && !driver)) {
      const lift = mode === 'lift'
      progressFraction = gateway
        ? Math.abs(routeS - gateway.start) / gateway.distance
        : lift
          ? ride.dir > 0
            ? ride.s / ride.l.len
            : 1 - ride.s / ride.l.len
          : driveDir === 1
            ? routeS / road.len
            : 1 - routeS / road.len
    }
    const hint = objectiveEl
    if (hint.firstElementChild?.matches('button') && sub.startsWith('<button')) {
      const current = hint.firstElementChild
      current.firstElementChild.textContent = branch.side === 'left' ? '←' : '→'
      current.lastChild.textContent =
        (chosen ? 'Following ' : 'Join ') +
        routeName(branch.line) +
        ' · ' +
        Math.max(0, Math.round(branch.exit - routeS)) +
        ' m'
      lastObjHtml = null
    } else if (hint.firstElementChild?.classList.contains('direction') && sub.startsWith('<span class="direction"')) {
      // Keep the dismiss button under the user's pointer between HUD updates.
      const direction = hint.firstElementChild
      const target = pin || cafe
      direction.firstChild.style.transform =
        'rotate(' + wrap(camYaw + viewOffset - bearing(p, target.p)) + 'rad)'
      direction.childNodes[1].textContent = target.name + ' · ' + Math.round(distance(p, target.p)) + ' m'
      if (!!direction.querySelector('button') !== !!pin) hint.innerHTML = sub
      lastObjHtml = null
    } else if (progressFraction >= 0 && hint.firstElementChild?.tagName === 'PROGRESS' && sub.startsWith('<progress')) {
      hint.firstElementChild.value = progressFraction
      const pctText = ` ${Math.round(progressFraction * 100)}%`
      if (hint.lastChild && hint.lastChild.nodeValue !== pctText) hint.lastChild.nodeValue = pctText
      lastObjHtml = null
    } else if (sub !== lastObjHtml) {
      hint.innerHTML = sub
      lastObjHtml = sub
    }
    const callout = calloutEl,
      html = prompt ? `<button data-act="interact"><kbd>E</kbd>${safe(prompt)}</button>` : ''
    if (callout.dataset.content !== html) {
      callout.classList.toggle('skip', interact === 'skip' || !!outing)
      callout.innerHTML = html
      callout.dataset.content = html
    }
    if (mode === 'drive' || riding || skating) {
      if (!gaugeActive) {
        if (!gaugeStrongEl) {
          gaugeStrongEl = document.createElement('strong')
          gaugeUnitNode = document.createTextNode(' km/h')
        }
        gaugeEl.replaceChildren(gaugeStrongEl, gaugeUnitNode)
        gaugeActive = true
        lastGaugeVal = ''
        lastGaugeSmall = null
        lastGaugeCharge = -1
      }
      const nextVal = `${speed < -0.05 ? 'R ' : ''}${Math.round(Math.abs(speed) * 3.6)}`
      if (nextVal !== lastGaugeVal) {
        gaugeStrongEl.textContent = nextVal
        lastGaugeVal = nextVal
      }
      const nextSmall = skating
        ? skiing()
          ? 'Skis'
          : 'One foot'
        : riding
          ? `${pitch()}° · ${surface.kind}${body.switch ? ' · Switch' : ''}`
          : null
      if (nextSmall !== null) {
        if (!gaugeSmallEl) gaugeSmallEl = document.createElement('small')
        if (gaugeSmallEl.parentNode !== gaugeEl) {
          if (gaugeProgEl && gaugeProgEl.parentNode === gaugeEl) gaugeEl.insertBefore(gaugeSmallEl, gaugeProgEl)
          else gaugeEl.appendChild(gaugeSmallEl)
        }
        if (nextSmall !== lastGaugeSmall) {
          gaugeSmallEl.textContent = nextSmall
          lastGaugeSmall = nextSmall
        }
      } else if (gaugeSmallEl && gaugeSmallEl.parentNode === gaugeEl) {
        gaugeSmallEl.remove()
        lastGaugeSmall = null
      }
      if (charge) {
        if (!gaugeProgEl) {
          gaugeProgEl = document.createElement('progress')
          gaugeProgEl.max = 0.75
        }
        if (gaugeProgEl.parentNode !== gaugeEl) gaugeEl.appendChild(gaugeProgEl)
        if (charge !== lastGaugeCharge) {
          gaugeProgEl.value = charge
          lastGaugeCharge = charge
        }
      } else if (gaugeProgEl && gaugeProgEl.parentNode === gaugeEl) {
        gaugeProgEl.remove()
        lastGaugeCharge = -1
      }
    } else if (gaugeActive || gaugeEl.firstChild) {
      gaugeEl.textContent = ''
      gaugeActive = false
      lastGaugeVal = ''
      lastGaugeSmall = null
      lastGaugeCharge = -1
    }
    const streak =
      riding && links.count >= 2 ? links.count + ' linked · +' + 15 * Math.min(links.count, 5) : ''
    if (streak !== gaugeEl.dataset.links) gaugeEl.dataset.links = streak
    if (streak) gaugeEl.style.setProperty('--remaining', Math.ceil(links.fraction * 100) + '%')
    traffic = riding && !fall ? crossingAhead(liveEffects.visitors, p, body) : null
    const warning = traffic
      ? (traffic.kind === 'walk' ? 'Walker' : traffic.kind === 'ski' ? 'Skier' : 'Rider') + ' ahead'
      : ''
    if (warning !== gaugeEl.dataset.warning) gaugeEl.dataset.warning = warning
    if (driver || gateway)
      townRadar(radarCanvasEl, driver ?? { p, yaw }, driver ? road : motor, town, gateway ? road : null)
    else ui.drawRadar(a, traffic ? { ...pos(), traffic } : pos())
  }
  function stopFollowing() {
    if (!following) return
    view.camera.fov = following.lens
    view.camera.updateProjectionMatrix()
    following = null
    journey.hide()
    clear()
    viewOffset = lookUp = 0
    nextHUD = 0
    document.exitPointerLock?.()
  }
  function renderObserver(dt) {
    const watch = following
    const focus = watch.row.p
    view.setHour(clock.hour)
    surround(focus)
    view.moveTrees(...focus)
    const surface = snow.sample(focus, clock.hour)
    fx(
      focus,
      watch.row.yaw,
      'observer',
      time,
      0,
      0,
      0,
      0,
      surface.groomed >= 0.5,
      clock.open,
      clock.hour,
      surface,
    )
    const target = resort.subject(watch.row)
    if (!target?.present || target.doneForDay) {
      stopFollowing()
      toast(
        target?.doneForDay ? safe(target.name) + ' has finished for the day' : 'Back in ' + safe(area.name),
      )
      return false
    }
    watch.row = target
    journey.update(target)
    const shot = guestCamera(
      watch.state,
      target,
      dt,
      {
        height: deck.height,
        aspect: view.camera.aspect,
        boxes: world.solids,
        walls: [
          ...world.barriers,
          ...plaza.cameraBoxes,
          ...motor.boxes,
          ...districts.boxes,
          ...resort.boxes(target.stage === 'groomer'),
          ...deck.boxes,
        ],
        trees: view.trunks,
        towers,
      },
      viewOffset,
      lookUp,
    )
    view.camera.fov = shot.fov
    view.camera.updateProjectionMatrix()
    view.draw(shot.focus, 'none', shot.aim, shot.eye, target.yaw, time, 0, 0, 0, 0, 0)
    const skiing = target.stage === 'piste' && target.carried === 'feet'
    sound.update({
      mode: skiing ? 'ride' : target.stage,
      speed: target.speed ?? 0,
      engine: target.engine,
      air: 0,
      board: skiing,
      edge: 0,
      slip: 0,
      surface,
      altitude: shot.focus.y,
      storm: prefs.weather === 'Snowfall',
      cafe: resort.cafeLevel(target.p),
      p: target.p,
      yaw: target.yaw,
      dt,
    })
    return true
  }
  function render(dt) {
    if (following && renderObserver(dt)) return
    if (outing) {
      view.setHour(clock.hour)
      surround(p)
      view.moveTrees(...p)
      const surface = snow.sample(p, clock.hour)
      fx(p, yaw, 'observer', time, 0, 0, 0, 0, surface.groomed >= 0.5, clock.open, clock.hour, surface)
      const food = ['veggie', 'panino'].includes(outing.food) ? 'sandwich' : outing.food
      const shot = picnic.show({
        p,
        yaw,
        ground: H,
        time,
        age: time - outing.at,
        food,
        actionAge: time - outing.bite,
        look: viewOffset + 0.28,
        lookUp: lookUp - 0.21,
        aspect: view.camera.aspect,
      })
      const [x, z] = [shot.aim.x, shot.aim.z]
      const reach = Math.hypot(shot.eye.x - x, shot.eye.z - z)
      const gap = clearRange(
        [x, z],
        shot.angle + Math.PI,
        reach,
        world.solids,
        view.trunks,
        0,
        shot.aim.y,
        shot.eye.y,
        H,
      )
      if (gap < reach) {
        const ratio = Math.max(0.34, gap / reach)
        shot.eye.x = x + (shot.eye.x - x) * ratio
        shot.eye.z = z + (shot.eye.z - z) * ratio
        shot.eye.y = Math.max(shot.eye.y, H(shot.eye.x, shot.eye.z) + 0.35)
      }
      view.camera.fov = shot.fov + 7
      view.camera.updateProjectionMatrix()
      view.draw(shot.focus, 'none', shot.aim, shot.eye, yaw, time, 0, 0, 0, 0, 0)
      if (time >= nextHUD) {
        hud(surface)
        nextHUD = time + 0.14
      }
      const alt = H(p[0], p[1])
      sound.update({ mode, speed: 0, air: 0, altitude: alt, surface, p, yaw, dt })
      emitTelemetry(surface, alt, null)
      return
    }
    if (room) {
      // The guest in the room is an observer of the street, never a pedestrian obstacle.
      view.setHour(clock.hour)
      surround(p)
      view.moveTrees(...p)
      const outside = snowAtPlayer()
      fx(p, room.door.yaw, 'observer', time, 0, 0, 0, 0, outside.groomed >= 0.5, clock.open, clock.hour, outside)
      viewInside(room, view, camYaw + viewOffset, lookUp, air, step, speed, time, clock.hour)
      if (time >= nextHUD) {
        hud()
        nextHUD = time + 0.14
      }
      sound.update({ mode, speed, air, altitude: 0, cafe: Number(room.door.kind === 'cafe') })
      emitTelemetry(outside, floorAtPlayer(), null)
      return
    }
    const walk = mode === 'walk',
      riding = onBoard(),
      lift = !!ride,
      unloading = mode === 'unload',
      car = mode === 'drive',
      sitting = mode === 'meal'
    const surface = snowAtPlayer()
    const departure = ride || queue?.r
    const t = departure ? clock.now - departure.at : 0
    const chair = departure && isChair(departure.type)
    const exitAge = ride ? t - ride.l.ops.trip : 0
    const clearing = unloading ? smooth(0, Math.min(unloadTime(ride), 4.15), exitAge) : 0
    const surfaceLift = lift && ride.l.surface
    const onLine = lift && !surfaceLift ? openSpan(ride) : 0
    const wideLift = panorama && ride ? (surfaceLift ? smooth(0, -4, exitAge) : onLine) : 0
    const gondola = departure?.type === 'gondola'
    const gliding = queue && slidesIn(departure)
    const loading = queue && (gliding || (gondola && t >= -1.35))
    const seated = loading || (lift && (chair || gondola || surfaceLift))
    const tram = lift && ride.l.tram
    const carpet = lift && ride.l.carpet
    // Boots clear the same raised ribbon as the board. The terrace
    // already supplies its own floor above the snow.
    const floor = car ? asphalt(...p) : floorAtPlayer()
    const standing = walk
      ? Math.max(floor, (box.shape.deck(...p) ?? H(...p)) + snow.pisteHeight(...p))
      : floor
    const h = queue
      ? queue.pose.y
      : lift
        ? ride.pose.y
        : sitting
          ? hut.position.y
          : standing + (riding ? 0.008 + snow.pisteHeight(...p) : 0.025)
    const player = playerVec.set(p[0], h + air, p[1])
    const rot = lift ? ride.pose.yaw : yaw + (riding ? body.slip : 0)
    const carve = mode === 'ride' && !fall ? slide.pose(carvePose(body), body) : null
    if (carve && slide.dropping) carve.boxExit = true
    const cut = carve ? Math.sign(body.cant) * carve.pressure : edge
    const scanTime = queue?.scanned ? clock.now - queue.tap : -1
    const tap = smooth(0, 0.38, scanTime) * (1 - smooth(0.77, 1.18, scanTime))
    const rise = chair
      ? 1 - smooth(0, 0.64, t) + smooth(-0.66, 0, t - departure.l.ops.trip)
      : gondola
        ? 1 - smooth(-1.35, -0.23, t)
        : gliding || surfaceLift
          ? 1
          : 0
    const slope = slide.plane(p, 0.83) ?? park.ride.plane(boardFloor, p, 0.83)
    const plane = boardSlope(slope, rot)
    // Keep both ends tangent as the nose swings across the slope. Only
    // ease away from the snow once the deck has clearance in the air.
    const framed = slide.framing(park.ride.framing(p, h, air))
    const airborne = smooth(0, 0.38, slide.dropping ? framed.air : air)
    tilt = riding
      ? plane.pitch * (1 - airborne * 0.7)
      : mix(tilt, surfaceLift ? plane.pitch : 0, ease(20, dt))
    crossSlope = riding ? plane.roll * (1 - airborne) : mix(crossSlope, 0, ease(20, dt))
    const loadingView = queue && boardingView(queue.st, departure, t, queue.pose)
    // Keep the camera in front until the three lanes have passed the
    // posts. Swing across the open apron on the way back to chase view.
    const swing = unloading && chair ? smooth(1.45, unloadTime(ride) - 0.1, exitAge) : 0
    const aerialAngle =
      unloading && chair
        ? (2 * Math.PI + terminalAngle(ride) + wrap(ride.end.yaw - camYaw)) * (1 - swing)
        : lift && !surfaceLift
          ? lineAngle(ride, onLine, t, panorama)
          : 0
    // Pass above the skier in the next lane on the way to chase view.
    const calm = reducedMotion.matches || prefs.motion === 'Reduced'
    const aboveSkier = calm ? 0 : 0.95 * Math.sin(Math.PI * swing) ** 2
    const handoff = surfaceLift && !carpet ? smooth(5.4, 1.61, t) : 0
    // Track straight through the last hoop of a covered belt before
    // following the rider's turn and moving out over their shoulder.
    const beltTurn = unloading && carpet ? smooth(1.45, 2.2, exitAge) : 1
    const r =
      camYaw +
      viewOffset +
      (sitting
        ? 1.11
        : queue && prefs.camera !== 'First person'
          ? loadingView.angle
          : handoff && prefs.camera !== 'First person'
            ? -1.13 * handoff
            : lift && !surfaceLift && prefs.camera !== 'First person'
              ? aerialAngle
              : unloading && carpet && prefs.camera !== 'First person'
                ? wrap(ride.end.yaw - camYaw) * (1 - beltTurn)
                : 0)
    const pullback = fall && !calm ? fall.tilt * (0.46 + 0.42 * fall.force) : 0
    feedback.update(dt, time, speed, mode === 'ride' && !fall ? body : null, air, calm, landingSpray?.impact)
    if (feedback.pulse && prefs.vibration === 'On') {
      if (usePad) pad.pulse(feedback.pulse)
      else navigator.vibrate?.(feedback.pulse)
    }
    // Give the arrival square a little more headroom on foot. Ease
    // back to the normal walking distance on the way to the lifts.
    const square = walk ? smooth(17, 8, distance(p, area.p)) : 0
    const wideRoom = queue ? 0 : lift ? (surfaceLift ? smooth(0, 2, t) : Math.max(onLine, clearing)) : 1
    const desired =
      (prefs.camera === 'Wide' ? 1 + 0.52 * wideRoom : 1) *
      (car
        ? 7.8
        : queue
          ? loadingView.range
          : tram
            ? 14
            : surfaceLift
              ? mix(mix(carpet ? 3.6 : mix(4.8, 3.15, handoff), 4, clearing), carpet ? 5 : 8, wideLift)
              : lift
                ? mix(chair ? 5.84 - 1.84 * clearing : 7.4, 11, wideLift)
                : sitting
                  ? 2.65
                  : walk
                    ? 4.1 + 0.87 * square
                    : 3.98 - 0.38 * feedback.rush + pullback)
    const shoulder = (riding ? 1 : clearing * beltTurn) * Math.min(0.56 + 0.21 * feedback.rush, view.camera.aspect * 0.415)
    // The lift pose includes a ski boot clearance. The snowboard runs
    // directly on the snow and crosses both groomed and ungroomed patches.
    const tow = towPose(departure, t, true, tilt)
    if (tow) {
      tow.drop =
        (0.106 - snow.pisteHeight(...p)) *
        smooth(-0.88, -0.27, t) *
        smooth(0, -0.36, t - departure.l.ops.trip)
      player.y -= tow.drop
    }
    world.traffic.tow = tow
    view.setHour(clock.hour)
    surround(p)
    view.moveTrees(...p)
    const grade = riding || unloading ? slopeAhead(H, p, r, feedback.rush) * (riding ? 1 : clearing) : 0
    cameraSlope = followSlope(cameraSlope, grade, dt)
    const first = prefs.camera === 'First person' && !sitting
    const cam = camVec,
      aim = aimVec
    let widen = 0
    if (first) {
      if (chase.range) chase = {}
      const [x, z] = point(p, r, 8)
      const eye = lift && !surfaceLift && !chair ? point(p, yaw, tram ? 3.95 : 1.35) : p
      // Follow the shoulder down without rolling the horizon.
      const drop = fall && !calm ? 0.89 * fall.tilt : feedback.lower * 0.6
      const eyeHeight = car ? 2.44 : tram ? 1.57 : lift ? mix(1.32, 1.58, clearing) : 1.58 - drop
      cam.set(eye[0], h + air + eyeHeight, eye[1])
      aim.set(
        x,
        cam.y +
          lookUp * 9 -
          (riding ? cameraSlope * 8 : lift ? mix(-1.18, cameraSlope * 8, clearing) : car ? 0.46 : 0.79),
        z,
      )
    } else if (walk || riding) {
      boothFoot[0] = counter.position.x
      boothFoot[1] = counter.position.z
      boothFoot[4] = counter.rotation.y
      carFoot[0] = vehicle.position.x
      carFoot[1] = vehicle.position.z
      carFoot[4] = vehicle.rotation.y
      wallsBuf.length = 0
      wallsBuf.push(boothFoot, carFoot)
      if (deck.boxes.length) wallsBuf.push(deck.boxes[0])
      pushList(wallsBuf, world.barriers)
      pushList(wallsBuf, plaza.cameraBoxes)
      pushList(wallsBuf, motor.boxes)
      pushList(wallsBuf, districts.boxes)
      pushList(wallsBuf, resort.boxes())
      if (
        p[0] > boxBounds[0] - 40 &&
        p[0] < boxBounds[2] + 40 &&
        p[1] > boxBounds[1] - 40 &&
        p[1] < boxBounds[3] + 40
      )
        pushList(wallsBuf, box.boxes(0))
      const shot = chaseView(chase, dt, {
        p,
        angle: r,
        desired,
        shoulder,
        speed,
        lower: feedback.lower,
        height: walk ? walkingFloor : boardFloor,
        ...framed,
        slope: cameraSlope,
        fall,
        pullback,
        walk,
        skating: mode === 'skate',
        lookUp,
        boxes: world.solids,
        walls: wallsBuf,
        trees: view.trunks,
        towers,
      })
      const x = p[0] - Math.cos(r) * shot.shift,
        z = p[1] + Math.sin(r) * shot.shift
      cam.set(x - Math.sin(r) * shot.range, shot.eye, z - Math.cos(r) * shot.range)
      aim.set(x, shot.aim, z)
      widen = shot.widen
    } else {
      let range = desired
      if (surfaceLift) {
        const approach = carpet
          ? smooth(-2, 1.2, exitAge) * (1 - smooth(2.2, 3.3, exitAge))
          : smooth(-1.7, 0.4, exitAge) * (1 - smooth(1.3, 2.7, exitAge))
        range = mix(desired, carpet ? 2.95 : 2.4, approach)
      }
      // The orbit eye must stay on the same side of the lining as the
      // vehicle, including a Wide camera looking across the road.
      if (car && road === world.road && tunnelDepth(routeS) > -14) {
        const across = Math.sin(r - yaw)
        const clearance = (4.75 + Math.sign(across) * offset) / Math.max(0.01, Math.abs(across))
        range = mix(range, Math.min(range, clearance), smooth(-14, -2, tunnelDepth(routeS)))
      }
      if (driver) {
        wallsBuf.length = 0
        pushList(wallsBuf, world.solids)
        pushList(wallsBuf, motor.boxes)
        pushList(wallsBuf, districts.boxes)
        const clearance = clearRange(p, r, range, wallsBuf, view.trunks)
        range = Math.max(1.8, clearance)
      }
      if (unloading) chase.range = range
      const [cx, cz] = point(p, r, -range)
      let eye =
        h +
        (queue
          ? loadingView.height
          : tram
            ? 3.5
            : carpet
              ? mix(1.35, 2.13, clearing)
              : lift
                ? mix(mix(chair ? 1.74 : 1.55 - 0.26 * handoff, 2.13, clearing), 2.95, wideLift) + aboveSkier
                : car
                  ? 3.65
                  : 1.5) +
        (unloading ? Math.sin(cameraSlope) * range * 0.82 : 0)
      if (lift && !surfaceLift && !unloading)
        eye = belowRope(ride, world.cable, range, r - camYaw, onLine, eye)
      const y = Math.max((car ? asphalt : H)(cx, cz) + (carpet ? 1.12 : 1.24), eye)
      const shoulderShift = shoulder * clamp(range / 3)
      const dx = Math.cos(r) * shoulderShift,
        dz = -Math.sin(r) * shoulderShift
      cam.set(cx - dx, y, cz - dz)
      const target = loadingView
        ? loadingView.target
        : chair
          ? mix(0.99, 1.05, clearing)
          : gondola
            ? 1.12
            : sitting
              ? 1.03
              : tram
                ? 2.8
                : lift
                  ? 1.33
                  : car
                    ? mix(0.94, 1.71, smooth(2.3, 6.8, range))
                    : 1.05
      aim.set(p[0] - dx, h + target + lookUp * range, p[1] - dz)
      if (surfaceLift) aim.y -= mix(0.51 * smooth(3.6, 2.4, range), 0.3, handoff)
    }
    if (driver && road.roof) {
      const { centre, soffit } = road.roof
      const gap = Math.min(distance(p, centre), distance([cam.x, cam.z], centre))
      cam.y = mix(cam.y, Math.min(cam.y, soffit - 0.25), smooth(14, 9, gap))
    }
    const lens =
      56 + widen + (riding ? feedback.lens + pullback * 7 : walk && !calm ? clamp(speed - 3) * 2.5 : 0)
    if (Math.abs(lens - view.camera.fov) > 0.02) {
      view.camera.fov = mix(view.camera.fov, lens, ease(widen ? 10 : lens < view.camera.fov ? 6 : 4, dt))
      view.camera.updateProjectionMatrix()
    }
    // Replay and photo lenses do not change the frozen rider state.
    liveFov = view.camera.fov
    if (hut.visible) world.dine(time, sitting ? bites : 0, sitting ? dish : 3)
    // Billows and their contact planes face the camera for this frame.
    view.camera.position.copy(cam)
    view.camera.lookAt(aim)
    const teacherDistance = fx(
      p,
      yaw,
      riding ? (skiing() ? 'ski' : 'ride') : mode,
      time,
      speed,
      cut,
      air,
      body.slip + body.skidAngle,
      surface.groomed >= 0.5,
      clock.open,
      clock.hour,
      surface,
      landingSpray,
      fall,
    )
    landingSpray = null
    fx.wipeout.update(dt, fall, p, surface)
    if (
      !fall &&
      (walk || riding) &&
      teacherDistance < 19 &&
      time - lastSpeech > 9 &&
      time - lastSchool > 45
    ) {
      say('school')
      lastSchool = time
    }
    const kind = seated
      ? 'seat'
      : walk || queue || tram
        ? 'walk'
        : riding
          ? 'board'
          : sitting
            ? 'seat'
            : 'none'
    let skating =
      surfaceLift || (chair && lift && exitAge > -4.6)
        ? { loose: 1, stand: surfaceLift ? 1 - smooth(0, 0.78, t) : 0, level: smooth(-4.6, -1.65, exitAge) }
        : change?.started
          ? { ...change.pose(), stand: body.plant }
          : mode === 'skate'
            ? { loose: 1, stand: body.plant, stroke: body.stroke, push: body.stroke ? 1 : 0 }
            : null
    if (skiing()) skating = { ...skating, skis: true, push: body.push, stroke: body.stroke }
    if (tow) skating = { ...skating, ...tow.timing }
    if (chair && lift) skating = { ...skating, chair: { t, exitAge, lane: 0 } }
    if (departure && (gondola || departure.l.tram))
      skating = { ...skating, cabin: { t, type: departure.type } }
    view.draw(
      player,
      kind,
      aim,
      cam,
      rot,
      walk || queue ? step : time * 3,
      walk || queue ? clamp(speed * 0.25) : riding ? (fall ? 0 : clamp(speed / 12)) : tram ? 0 : 0.6,
      sitting ? Math.sin(Math.PI * clamp((time - foodTime) / 1.18)) : body.grasp,
      unloading ? ride.pose.pitch : gliding ? (queue.pose.pitch ?? 0) : chair ? ride.pose.swing : tilt,
      boardRotation(body),
      unloading ? ride.pose.roll : gliding ? (queue.pose.roll ?? 0) : crossSlope,
      !!(lift || loading),
      edge,
      carve || fall ? body.twist : body.slip,
      body.compression,
      time,
      rise,
      tap,
      !!(gliding || (seated && chair) || surfaceLift),
      gliding ? 1 - smooth(-2.45, -1.1, t) : 0,
      walk ? air : 0,
      walk ? hop.bend : 0,
      fall,
      skating,
      carve,
    )
    if (time >= nextHUD) {
      hud(surface)
      nextHUD = time + 0.14
    }
    // Contact sounds follow the same foot, edge and camera as this frame.
    soundPayload.mode = mode
    soundPayload.speed = speed
    soundPayload.air = air
    soundPayload.surface = surface
    soundPayload.board = riding || unloading || gliding || (surfaceLift && !carpet)
    soundPayload.skis = skiing()
    soundPayload.edge = cut
    soundPayload.slip = body.slip + body.skidAngle
    soundPayload.sliding = !!fall
    soundPayload.altitude = h
    soundPayload.storm = prefs.weather === 'Snowfall'
    soundPayload.cabin = lift && (gondola || tram)
    soundPayload.span = onLine
    soundPayload.clearing = clearing
    soundPayload.station = clock.open && !!nearGate
    soundPayload.cafe = Math.max(localHut ? smooth(20, 5, distance(p, localHut.p)) : 0, walk ? resort.cafeLevel(p) : 0)
    soundPayload.bodies = !fall && (walk || riding) ? fx.bodies : null
    soundPayload.p = p
    soundPayload.yaw = r
    soundPayload.dt = dt
    sound.update(soundPayload)
    emitTelemetry(surface, floor, slope)
  }
  let started = false,
    last,
    accumulator = 0
  async function firstFrame() {
    // Draw the selected destination even when the HUD is still hidden or
    // arrival opened the day-pass dialog. Leave simulation time at zero.
    ui.onStage?.('frame')
    await view.present(() => render(tick))
    last = performance.now()
    started = true
    requestAnimationFrame(frame)
  }
  function frame(now) {
    const dt = clamp((now - last) * 0.001, 0, 0.12)
    last = now
    requestAnimationFrame(frame)
    if (document.hidden) return
    pad.poll(!ui.paused() && !following, document.hasFocus())
    if (pad.active) controllerHints(true)
    if (replay.active) {
      replay.frame(dt)
      return
    }
    const paused = ui.paused()
    if (paused && panelEl.open && panelEl.classList.contains('conversation')) {
      showGuest(dt)
      return
    }
    if (portrait) {
      guest.root.rotation.y = portrait.yaw
      view.camera.fov = portrait.lens
      view.camera.updateProjectionMatrix()
      portrait = null
    }
    if (paused) return
    const prev = time
    let crossing
    accumulator += following ? Math.min(0.12, dt * journey.rate) : dt
    while (accumulator >= tick) {
      time += tick
      advance(tick)
      if (race.state) crossing = race.step(p, time) || crossing
      accumulator -= tick
    }
    if (race.state) {
      if (crossing) sound.gate(crossing)
      showRace(race.state, crossing)
    }
    if (holiday.active) {
      const trip = currentTrip,
        turns = trip.turns
      holiday.tick(
        clock.hour,
        score,
        time - prev,
        mode === 'ride' && !air && !fall ? speed * (time - prev) : 0,
        body.edge,
      )
      if (trip.turns !== turns)
        toast(trip.turns === 3 ? 'Preskige · Lesson complete' : 'Linked turns · ' + trip.turns + '/3')
    }
    render(dt)
  }
  return {
    syncHoliday,
    foodStation,
    picnicAction,
    go(dest) {
      go(dest)
      if (!started) return firstFrame()
    },
    action,
    get following() {
      return !!following
    },
    replay: replay.engine,
    captureFrame: replay.captureFrame,
    rememberCamera: replay.rememberCamera,
    clear: () => clear(true),
    position: pos,
    snapshot,
    get racing() {
      return !!race.state
    },
    get raceResult() {
      return race.state?.status === 'finished' || race.state?.status === 'outside'
    },
    canRestartRun: () => mode === 'ride' && !!run && pass,
    configure(changed) {
      if (changed === 'sport') {
        if (race.state) {
          leaveRace()
          toast('Equipment changed · Sprint ended')
        }
        links.reset()
        body.stroke = body.push = 0
        if (skiing() && mode === 'skate' && change?.to !== 'walk') {
          change = null
          enterPiste()
        }
        if (skiing() && change?.to === 'skate') change = null
      }
      view.configure()
      if (mode === 'ride' || mode === 'skate' || mode === 'unload') hudKeys()
      nextHUD = 0
    },
    changeRider: view.changeRider,
    get backend() {
      return view.backend
    },
  }
}
