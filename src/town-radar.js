import { roundabout, highway } from './town-lanes.js'

// Heading up, with the car just below centre. These paths and spaces
// come from the same survey the tyres and parking checks use.
export function townRadar(canvas, car, motor, town, route) {
  if (!canvas) return
  const ctx = canvas.getContext('2d'),
    w = canvas.width,
    h = canvas.height
  const scale = w / (route ? 360 : 152)
  ctx.save()
  ctx.fillStyle = '#163447'
  ctx.fillRect(0, 0, w, h)
  ctx.translate(w / 2, h * 0.59)
  ctx.scale(scale, scale)
  ctx.save()
  ctx.rotate(car.yaw - Math.PI)
  ctx.translate(-car.p[0], -car.p[1])
  ctx.lineJoin = ctx.lineCap = 'round'
  const draw = (line, half, paint) => {
    ctx.lineWidth = half * 2
    ctx.strokeStyle = paint
    ctx.beginPath()
    for (const [x, z] of line.p) ctx.lineTo(x, z)
    ctx.stroke()
  }
  if (route) {
    draw(route, 8, '#eab778')
  } else {
    draw(motor.sites.sp, highway.half, '#eab778')
    draw(town.road, 3, '#cee4e9')
    for (const l of motor.lanes) draw(l.line, l.half, l.lot ? '#74c9c7' : '#cee4e9')
    ctx.strokeStyle = '#eab778'
    ctx.lineWidth = 2 * roundabout.half
    ctx.beginPath()
    ctx.arc(...roundabout.p, roundabout.radius, 0, 2 * Math.PI)
    ctx.stroke()
    for (const bay of motor.bays) {
      ctx.save()
      ctx.translate(...bay.p)
      ctx.rotate(-bay.yaw)
      ctx.fillStyle = car.parked?.bay === bay.number ? '#fff' : bay.kind === 'covered' ? '#c6acf8' : '#46b7b1'
      ctx.fillRect(-bay.w / 2, -bay.l / 2, bay.w - 0.4, bay.l - 0.4)
      ctx.restore()
    }
  }
  ctx.restore()
  if (route) ctx.scale(2, 2)
  ctx.beginPath()
  ctx.moveTo(0, -7)
  ctx.lineTo(5.6, 5.5)
  ctx.lineTo(0, 3.7)
  ctx.lineTo(-5.6, 5.5)
  ctx.closePath()
  ctx.lineWidth = 3.5
  ctx.strokeStyle = '#163447'
  ctx.stroke()
  ctx.fillStyle = '#ffc749'
  ctx.fill()
  ctx.restore()
}
