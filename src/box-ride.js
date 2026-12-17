import { clamp, mix } from './geometry.js'
import { boardDrag, pitchAcceleration, ease, fallLine, releaseEdge, resetFlip } from './motion.js'
import { bearing, wrap } from './routes.js'

const g = 9.81

const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// How the box rides. Distances in metres, angles in radians.
export const boxFeel = {
  // Waxed plastic. A slide keeps the speed the same line keeps on the snow.
  friction: 0.013,
  scrape: 0.03,
  brake: 0.12,
  // Holding a direction turns the board this far across the box. Letting go
  // brings it straight again.
  across: 1.45,
  pivot: 7.6,
  // Draws a rider who is nearly straight back to the middle. It has a limit,
  // so a crooked approach still slips off the side.
  centre: 5.5,
  settle: 4.8,
  hold: 4,
  // Past this angle the board counts as sideways, for this many metres.
  sideways: 1.05,
  boardslide: 4,
  // Share of the deck to slide, and then over the end, for a result.
  complete: 0.65,
  // A board this far below the deck meets its side.
  step: 0.12,
  // Clearance the sides keep from a board, and how fast they make that room
  // for someone who comes down right beside them.
  room: 0.25,
  widen: 0.6,
  // Least speed away from the edge after slipping off the side.
  clear: 0.95,
  // Jump inside the last stretch waits for the end of the deck.
  patience: 0.22,
  // The back foot still stands on the deck this far past its end.
  overhang: 0.3,
}
// Half the length and width of a board, to keep its edges out of the deck.
const board = [0.78, 0.14]

export const boxPoints = { '50-50': 100, Boardslide: 150 }

// What the sound, spray and HUD hear under the board, in the form that
// snow-surface.js gives. Nothing loose, so no spray and a clean hiss.
export const deckSurface = {
  kind: 'box',
  groomed: 1,
  powder: 0,
  roughness: 0,
  grip: 0.3,
  drag: boxFeel.friction,
  depth: 0,
  wetness: 0,
}

// One player on the box: where they stand, the slide, the drop off the end
// and the one result it pays. It moves nobody by itself. `now` is the game
// clock. The order in each tick of the game, all in src/game.js:
//
//   slide(dt, m, p, steer, brake)   in place of rideStep while `sliding`
//   track(dt, p, air, m, charge)    once contacts have settled the position
//   settle(dt, m)                   on the snow, after settleLanding
//
// `floor` is the height under the player before and after the move, and
// `slope` the angle of the board. Both leave the snow beside the box alone.
export function boxRide(shape, { now = () => 0 } = {}) {
  const { size, heading, plane, local, place, wall, half } = shape
  const { length } = size
  const [sin, cos] = heading
  // `up` while the player is carried by the deck, or above it.
  let up = false,
    riding = false,
    run = null,
    exit = null,
    result = null,
    missed = '',
    sag = 0,
    room = boxFeel.room,
    count = 0

  const along = (m) => m.vx * sin + m.vz * cos
  const aside = (m) => m.vx * cos - m.vz * sin
  function steerTo(m, a, b) {
    m.vx = a * sin + b * cos
    m.vz = a * cos - b * sin
    m.speed = Math.hypot(a, b)
    if (m.speed > 0.05) m.yaw += wrap(Math.atan2(m.vx, m.vz) - m.yaw)
  }
  const carries = (u, v) =>
    u >= 0 && u <= length + (up && riding ? boxFeel.overhang : 0) && Math.abs(v) <= half
  const onDeck = (p) => up && carries(...local(...p))
  // Deck or snow, with the last of a step down still easing out.
  function floor(p, snow = shape.height(...p)) {
    if (onDeck(p)) return plane(local(...p)[0])
    return snow + sag
  }
  // On the ramp and lined up with the deck.
  function leading([x, z]) {
    const [u, v] = local(x, z)
    return u >= -size.ramp && u < 0 && Math.abs(v) <= half
  }
  const level = (u, feet) => feet >= plane(clamp(u, 0, length)) - boxFeel.step

  function begin(m, p) {
    const [u] = local(...p)
    run = { u, metres: 0, sideways: 0 }
    exit = result = null
    missed = ''
    // Hopping on is part of the slide. It never pays as a landing as well.
    if (m.landing && !m.landing.settled) m.landing.points = 0
  }

  // Slide along the deck. A flat base on plastic keeps its way: no carving,
  // little friction, and the board turns under the rider without steering.
  function slide(dt, m, p, steer = 0, brake = false) {
    if (!run) begin(m, p)
    const [, v] = local(...p)
    const stretch = Math.hypot(1, shape.grade)
    let a = along(m) * stretch,
      b = aside(m)
    const sideways = Math.abs(Math.sin(m.slip))
    const speed = Math.hypot(a, b)
    const drag = boxFeel.friction + boxFeel.scrape * sideways + (brake ? boxFeel.brake : 0)
    const loss = (g * drag) / stretch + boardDrag(speed, m.tuck)
    const next = Math.max(0, speed - loss * dt)
    if (speed) {
      a *= next / speed
      b *= next / speed
    }
    a += dt * pitchAcceleration(shape.grade / stretch, clamp((speed - 5) / 4))
    // Guide the rider by turning the momentum, so it never adds any speed.
    const pull = clamp(-boxFeel.centre * v - boxFeel.settle * b, -boxFeel.hold, boxFeel.hold)
    const total = Math.hypot(a, b)
    b = clamp(b + pull * dt, -total, total)
    a = (Math.sign(a) || 1) * Math.sqrt(Math.max(0, total * total - b * b))
    steerTo(m, a / stretch, b)
    m.metric = m.speed > 0.05 ? total / m.speed : stretch
    m.groundSpeed = total

    // The hips stay over the board while it turns, and the shoulders keep
    // looking down the hill. `slip` is the board's angle to its path.
    const target = boxFeel.across * clamp(steer * 1.25, -1, 1)
    const rate = boxFeel.pivot * dt
    m.slip += clamp(wrap(target - m.slip) * ease(12, dt), -rate, rate)
    m.twist += clamp(clamp(m.slip, -Math.PI / 2, Math.PI / 2) - m.twist, -rate, rate)
    const keep = Math.exp(-dt * 12)
    m.skidAngle *= keep
    m.wind *= keep
    m.edge *= Math.exp(-dt * 9)
    m.spin = m.spinRate = 0
    releaseEdge(m, dt)
    if (Math.abs(m.slip) > 0.3) m.skid = Math.sign(m.slip)
    // Knees soft, and lower when broadside. The panels buzz a little.
    m.tuck = mix(m.tuck, 0.5 + 0.35 * sideways, ease(6, dt))
    m.chatter = 0.12 * clamp(m.groundSpeed / 13) * (1 + sideways)
  }

  // Off the deck: over the end, or off the side before it. Carry the speed
  // along the plastic into the air, as a board leaves the crest of a hill.
  // It counts as coasting, so the snow pays no trick for the drop.
  function leave(m, p, charge) {
    const [u, v] = local(...p)
    if (u < 0) {
      // Back onto the ramp, which meets the deck flush.
      run = null
      return
    }
    const over = u > length
    const a = along(m)
    let b = aside(m)
    if (!over) {
      // Step clear of the edge instead of scraping down the side of the box.
      const side = Math.sign(v) || Math.sign(b) || 1
      if (b * side < boxFeel.clear) b = boxFeel.clear * side
      steerTo(m, a, b)
    }
    const pop = over && charge ? 0.5 + 0.9 * clamp(charge / 0.75) : 0
    m.lift = 0.001
    m.vertical = -shape.grade * a + pop
    m.groundSpeed = Math.hypot(m.speed, m.vertical)
    m.coastingAir = true
    m.landing = null
    m.flightTime = m.spin = m.spinRate = m.impact = 0
    m.grab = m.grasp = m.grabTime = 0
    resetFlip(m)
    if (!run) return
    if (over) run.metres += Math.max(0, length - run.u)
    const enough = run.metres >= boxFeel.complete * length
    missed = !over ? 'side' : enough ? '' : 'short'
    const rise = plane(clamp(u, 0, length + boxFeel.overhang)) - shape.height(...p)
    exit = { ...run, m, done: over && enough, rise, age: 0, snow: 0 }
    run = null
  }

  // Until the whole board has cleared the edge, its tail rests there and the
  // nose drops first. Tip the plane so that it never cuts into the deck.
  function tip(p, slope) {
    const { m } = exit
    const [u, v] = local(...p)
    const du = clamp(u, 0, length) - u,
      dv = clamp(v, -half, half) - v
    const gap = Math.hypot(du, dv)
    if (!m.lift || gap < 0.02) return slope
    const nx = (sin * du + cos * dv) / gap,
      nz = (cos * du - sin * dv) / gap
    const facing = Math.abs(Math.cos(m.yaw + m.slip - Math.atan2(nx, nz)))
    const reach = mix(board[1], board[0], facing)
    const short = plane(u + du) - shape.height(...p) - m.lift + (slope.dx * nx + slope.dz * nz) * gap
    const more = clamp(short / gap, 0, 0.7) * smooth(reach, reach * 0.75, gap)
    return { ...slope, dx: slope.dx - nx * more, dz: slope.dz - nz * more }
  }

  // Call once the position for this tick is final. `air` is the clearance
  // over whatever carried the player before the move. Pass the motion only
  // while riding: a walker, a skater and a fallen rider step or slide off.
  function track(dt, p, air = 0, m = null, charge = 0) {
    const [u, v] = local(...p)
    const was = up
    riding = !!m
    if (!carries(u, v)) up = false
    else if (!up) up = level(u, shape.height(...p) + sag + air)
    sag = Math.max(0, sag - 2.6 * dt)
    // Coming off the edge or the shoulder of the ramp, the sides start at the
    // player and ease out. Full clearance at once would be a shove.
    const gap = Math.min(boxFeel.room, Math.max(-u, u - length, Math.abs(v) - half, 0))
    const clear = up || level(u, shape.height(...p) + sag + air)
    room = clear ? gap : Math.min(boxFeel.room, Math.max(room, gap) + boxFeel.widen * dt)
    if (m) {
      if (was && !up && !m.lift) leave(m, p, charge)
      else if (run && m.lift) {
        // Jumped off partway. The jump stands on its own from here.
        run = null
        missed = 'jump'
      } else if (run && up) {
        const step = Math.max(0, Math.min(u, length) - run.u)
        run.metres += step
        if (Math.abs(m.slip) >= boxFeel.sideways) run.sideways += step
        run.u = Math.max(run.u, Math.min(u, length))
      }
      if (exit && m.lift) exit.age += dt
    } else if (was && !up && !air) {
      sag = Math.max(0, plane(clamp(u, 0, length)) - shape.height(...p))
      run = null
    }
    return was && !up
  }

  // Pay once, when the board has tracked on the snow after the drop. The
  // wait is the one settleLanding keeps, so a buffered jump cannot beat it.
  function settle(dt, m) {
    if (!exit || m.lift || up) return null
    exit.snow += dt
    if (exit.snow < 0.09 || Math.abs(m.skidAngle) > 0.2) return null
    const { done, metres, sideways } = exit
    exit = null
    if (!done) return null
    const label = sideways >= boxFeel.boardslide ? 'Boardslide' : '50-50'
    result = {
      id: 'box-' + ++count,
      at: now(),
      points: boxPoints[label],
      feature: shape.site.name,
      label,
      distance: metres,
      switch: !!m.switch,
    }
    return result
  }

  return {
    floor,
    slide,
    track,
    settle,
    leading,
    // The gradient under the board: the deck itself, or the ramp with the
    // deck beyond it, so the nose never dips at the join. Null elsewhere.
    slope(p, d) {
      if (onDeck(p)) return shape.slope
      return leading(p) ? fallLine(shape.support, p, d) : null
    },
    // The same for drawing, with the board tipping off the edge.
    plane(p, d) {
      if (onDeck(p)) return shape.slope
      if (exit?.m.lift) return tip(p, fallLine(shape.height, p, d))
      return leading(p) ? fallLine(shape.support, p, d) : null
    },
    // The same choice as a height function, for a probe ahead of the board.
    surface: (p) => (up || leading(p) ? shape.support : null),
    // Straighten up on the ramp while the player isn't steering. A nudge for
    // someone already on it, never for a rider passing by.
    guide(p, m, steer) {
      if (Math.abs(steer) > 0.08 || m.lift || up || m.groundSpeed < 2) return steer
      const [u, v] = local(...p)
      if (u < -size.ramp - 3 || u >= 0 || Math.abs(v) > half + 0.8) return steer
      const turn = wrap(bearing(p, place(Math.max(2.5, u + 5), 0)) - m.yaw)
      if (Math.abs(turn) > 0.35) return steer
      return clamp(2.6 * turn - 0.1 * m.edge, -0.6, 0.6)
    },
    // Hold a jump released near the end until the board gets there.
    waits(p, m) {
      if (!run || !onDeck(p)) return false
      const left = length - local(...p)[0]
      return left < Math.max(0.9, along(m) * boxFeel.patience)
    },
    // The sides are solid to anyone below the deck, and open to a player on
    // it or above it.
    walls(p, air = 0) {
      const [u] = local(...p)
      if (up || level(u, shape.height(...p) + sag + air)) return []
      const [x, z, width, depth, yaw] = wall
      const less = 2 * (boxFeel.room - room)
      return [[x, z, width - less, depth - less, yaw]]
    },
    // The chase camera follows a blend of the floor and the rider. Ease the
    // step off the deck into that blend, as the kickers do at the lip.
    framing({ ground, air }) {
      if (!exit || !air) return { ground, air }
      const step = Math.min(air, exit.rise * (1 - smooth(0.04, 0.3, exit.age)))
      return { ground: ground + step, air: air - step }
    },
    // Arms out for balance, hips low and shoulders square to the hill.
    pose(carve, m) {
      if (!carve || !run) return carve
      const sideways = Math.abs(Math.sin(m.slip))
      return { ...carve, brake: Math.max(carve.brake, 0.7 * sideways) }
    },
    // A fall ends the slide where it is. The last result stays readable.
    drop() {
      if (run || exit) missed = 'fall'
      run = exit = null
    },
    // Travel, a restart or a change of gear. `standing` keeps the player on
    // the deck when only the boots change.
    clear(standing = false) {
      run = exit = result = null
      missed = ''
      sag = 0
      if (standing) return
      up = false
      room = boxFeel.room
    },
    get sliding() {
      return up
    },
    get dropping() {
      return !!exit?.m.lift
    },
    get under() {
      return up ? deckSurface : null
    },
    get result() {
      return result
    },
    // For a HUD, a challenge or a test. `progress` is the share of the deck
    // behind the rider and `missed` says why the last slide paid nothing.
    state() {
      const now = run ?? exit
      return {
        on: up,
        sliding: !!run,
        dropping: !!exit,
        progress: run ? clamp(run.u / length) : exit ? 1 : 0,
        metres: now?.metres ?? 0,
        sideways: now?.sideways ?? 0,
        label: now && (now.sideways >= boxFeel.boardslide ? 'Boardslide' : '50-50'),
        missed,
      }
    },
  }
}
