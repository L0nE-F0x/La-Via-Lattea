import { chaseView, followSlope, slopeAhead } from './chase.js'
import { V, clamp } from './geometry.js'
import { ease } from './motion.js'
import { wrap } from './routes.js'

const stages = new Map([
  ['street', 'Walk to the lift'],
  ['queue', 'In the lift line'],
  ['lift', 'Riding up'],
  ['unload', 'At the top'],
  ['piste', 'On the piste'],
  ['cafe', 'Café break'],
])

// Use the same wall, tree and rolling terrain checks as the rider's
// camera. Only the lens follows the guest. The rider stays in the village.
export function guestCamera(state, row, dt, obstacles, offset = 0, lookUp = 0) {
  const { p, yaw, stage } = row
  const machine = stage === 'groomer'
  const lift = stage === 'lift'
  const riding = stage === 'piste' || stage === 'unload'
  const ground = row.y ?? obstacles.height(...p)
  const facing = yaw + (machine ? 0.98 : lift ? 2.24 : stage === 'queue' ? 0.68 : stage === 'cafe' ? 2.5 : 0)
  const old = state.heading ?? facing
  state.heading = old + clamp(wrap(facing - old) * ease(4, dt), -2 * dt, 2 * dt)
  const angle = state.heading + offset
  const slope = riding || machine ? slopeAhead(obstacles.height, p, angle) : 0
  state.slope = followSlope(state.slope, slope, dt)
  // Split the extra width between lens and distance on a phone. The
  // snowcat spans over nine metres from blade to tiller.
  const scale = machine ? Math.sqrt(clamp(1.21 / (obstacles.aspect || 1.78), 1, 3)) : 1
  const lens = machine ? (360 / Math.PI) * Math.atan(Math.tan((23 * Math.PI) / 180) * scale) : 53
  const shot = chaseView(state, dt, {
    ...obstacles,
    p,
    ground,
    angle,
    lookUp,
    desired: machine ? 11.8 * scale : lift ? 6.1 : riding ? 5.8 : 3.95,
    shoulder: 0,
    slope: state.slope,
    air: 0,
    walk: !riding,
    pullback: machine ? 6 : 0,
  })
  return {
    focus: V(p[0], ground, p[1]),
    aim: V(p[0], shot.aim, p[1]),
    eye: V(p[0] - Math.sin(angle) * shot.range, shot.eye, p[1] - Math.cos(angle) * shot.range),
    fov: lens + shot.widen,
  }
}

function departureText(seconds) {
  const minutes = Math.floor(seconds / 60)
  return minutes
    ? 'Departs in ' + minutes + 'm ' + String(seconds % 60).padStart(2, '0') + 's'
    : 'Departs in ' + seconds + 's'
}

export function journeyPanel(panel) {
  const name = panel.querySelector('strong')
  const caption = panel.querySelector('small')
  const timer = panel.querySelector('[role="timer"]')
  const rate = panel.querySelector('[data-act="guest-rate"]')
  const meter = panel.querySelector('progress')
  let previous,
    previousWait,
    village,
    speed = 1
  const setRate = (value) => {
    speed = value
    rate.textContent = speed + '×'
    rate.setAttribute('aria-label', 'Speed ' + speed + '×. Switch to ' + (speed === 1 ? 4 : 1) + '×')
  }
  return {
    get rate() {
      return speed
    },
    toggle() {
      setRate(speed === 1 ? 4 : 1)
    },
    show(area) {
      setRate(1)
      village = area
      name.textContent = area
      caption.textContent = 'Meeting the guest…'
      previous = null
      timer.hidden = true
      previousWait = 0
      meter.value = 0
      panel.hidden = false
      document.body.classList.add('following')
    },
    update(row) {
      // The departure clock ticks independently of the live activity caption.
      const wait = row.stage === 'queue' && row.wait > 0 ? Math.ceil(row.wait) : 0
      if (wait !== previousWait) {
        previousWait = wait
        timer.hidden = !wait
        timer.textContent = wait ? departureText(wait) : ''
      }
      const label = row.activity ?? stages.get(row.stage)
      if (!label || previous === label) return
      previous = label
      const machine = row.stage === 'groomer'
      name.textContent = (machine ? 'Piste crew' : row.name) + ' · ' + village
      meter.hidden = machine
      meter.value = [...stages.keys()].indexOf(row.stage) + 1
      caption.textContent = label
    },
    hide() {
      panel.hidden = true
      document.body.classList.remove('following')
    },
  }
}
