// The dimensions and floor counts come from the survey. A bay uses a
// fixed arc in Blender. Scale about the common axis so adjacent bays meet.
import { instanceLayer, placement } from './town-kits.js'
import { loadModel } from './resort-models.js'

const turn = Math.PI * 2
const patterns = {
  rossa: ['Rossa', 10.39, 20],
  bianca: ['Bianca', 12.87, 26],
  atleti: ['Atleti', 11.15, 10],
}

export function towerParts(tower, near) {
  const { kind, x, z, base, pitch, radius, floors } = tower
  const suffix = near ? '' : 'Hill'
  if (kind === 'orologio') {
    const s = tower.size / 6.52
    return [placement('Orologio' + suffix, x, base, z, tower.yaw, s, tower.height / 16.25, s)]
  }
  const [name, template, n] = patterns[kind]
  const items = []
  const scale = radius / template
  for (let j = 0; j < n; j++) {
    const yaw = (j * turn) / n
    for (let i = 0; i < floors; i++) {
      const part = i === 0 ? 'Base' : i === floors - 1 ? 'Crown' : 'Room'
      items.push(placement(name + part + suffix, x, base + pitch * i, z, yaw, scale, pitch / 3.05, scale))
    }
  }
  return items
}

export function dial(tower, minute) {
  const s = tower.size / 6.52
  const y = tower.base + (13.223 * tower.height) / 16.25
  const hands = []
  for (let side = 0; side < 4; side++) {
    const yaw = tower.yaw + (Math.PI / 2) * side
    for (const long of [false, true]) {
      const dist = s * (long ? 3.404 : 3.367)
      const x = tower.x + Math.sin(yaw) * dist,
        z = tower.z + Math.cos(yaw) * dist
      const angle = (-turn * minute) / (long ? 60 : 720)
      hands.push(
        placement('ClockHand', x, y, z, yaw, (long ? 0.76 : 1.21) * s, (long ? 1.02 : 0.733) * s, 0.43, angle),
      )
    }
  }
  return hands
}

export function agnelli(scene, plan, originals, compact) {
  const pieces = plan.parts.filter((p) => patterns[p.kind] || p.kind === 'orologio')
  if (!pieces.length) return () => {}
  const clock = pieces.find((p) => p.kind === 'orologio')
  const body = instanceLayer(scene, true),
    hands = instanceLayer(scene, true)
  let minute = -1,
    requested = false,
    ready = false
  const cache = new Map()
  function order() {
    requested = true
    loadModel('towns/torri').then((asset) => {
      if (!asset) return
      ready = true
      for (const item of originals) item.visible = false
    })
  }
  return (x, z, hour) => {
    if (!ready) {
      if (!requested && Math.hypot(x + 175, z - 470) < 3650) order()
      return
    }
    let change = false
    for (const p of pieces) {
      const distance = Math.hypot(p.x - x, p.z - z)
      const next =
        distance > (p.kind === 'orologio' ? 1840 : 4950)
          ? 0
          : distance < (compact ? 199 : 362) + (p.lod === 2 ? 41 : 0)
            ? 2
            : 1
      if (p.lod !== next) {
        p.lod = next
        change = true
      }
    }
    if (change) {
      body.start()
      for (const p of pieces) {
        if (!p.lod) continue
        if (!cache.has(p)) cache.set(p, [])
        const variants = cache.get(p)
        const near = p.lod === 2
        variants[p.lod] ??= towerParts(p, near)
        for (const part of variants[p.lod]) body.show(part, 'torri', undefined, near)
      }
      body.finish()
    }
    const tick = clock?.lod === 2 ? Math.floor(hour * 60) : -1
    if (minute !== tick) {
      minute = tick
      hands.start()
      if (minute !== -1) for (const hand of dial(clock, minute)) hands.show(hand, 'torri', undefined, false)
      hands.finish()
    }
  }
}
