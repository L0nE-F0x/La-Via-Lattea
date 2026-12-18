// A 72 km/h rider on level corduroy. Measure steering, release and
// speed loss independently of camera easing, terrain and render cadence.
import { motion, tick, rideStep } from '../src/motion.js'
import { groomedSnow } from '../src/snow-surface.js'

const flat = { dx: 0, dz: 0 }
const round = (n) => Math.round(n * 100) / 100
const degrees = (n) => round((n * 180) / Math.PI)
const millis = (n) => round(n * 1000)
function response(skis, input, from = 0) {
  const rider = Object.assign(motion(0, 20), { skis, edge: from })
  let time = 0
  while (time < 1 && Math.abs(rider.edge - input) > (input ? 0.5 : 0.1)) {
    rideStep(rider, tick, flat, input, false, false, groomedSnow)
    time += tick
  }
  return millis(time)
}

export function turnSurvey(skis) {
  function measure(steer, brake = false) {
    const rider = Object.assign(motion(0, 20), { skis })
    for (let i = 0; i < 0.6 / tick; i++)
      rideStep(rider, tick, flat, steer, false, brake && i < 0.2 / tick, groomedSnow)
    const angle = degrees(rider.yaw)
    const speed = round(3.6 * rider.groundSpeed)
    return { angle, speed }
  }
  return {
    halfEdgeMs: response(skis, 1),
    reverseToHalfMs: response(skis, -1, 1),
    releaseToTenPercentMs: response(skis, 0, 1),
    coast: measure(0),
    carve: measure(1),
    brakeTap: measure(1, true),
  }
}
if (import.meta.main)
  for (const skis of [false, true]) console.log(skis ? 'Skis' : 'Snowboard', turnSurvey(skis))
