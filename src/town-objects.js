import * as T from 'three/webgpu'
import { instanceColor, materialColor, mix, positionGeometry, positionLocal, uniform, vec3 } from 'three/tsl'
import { instanceLayer, placement } from './town-kits.js'
import { objectAt, seat } from './town-ground.js'
import { streetInk } from './town-ink.js'
import { streetWindows } from './town-shops.js'
import { courtFence, courtRuns } from './town-courts.js'
import { peekModel } from './resort-models.js'

const paints = [0xa83026, 0x2e474d, 0xd3d8d6, 0x475b78, 0xd2d5de, 0x35353b, 0x8d908e, 0x76665e, 0x31516b].map(
  (color) => new T.Color(color),
)
const jackets = [0xffffff, 0xddf2ef, 0xf6ebd8, 0xb7c8d8, 0xf6f6e2].map((color) => new T.Color(color))

// Select the painted body in linear colour. Three multiplies the result
// by instanceColor. Cancel that multiplication on glass, tyres and trim.
function repaint(part, name) {
  const m = new T.MeshStandardNodeMaterial().copy(part.material)
  const p = materialColor.rgb
  const base = p.div(instanceColor.max(0.001))
  const red = name === 'citycar'
  const light = red ? p.r : p.b
  const mask = red
    ? p.r.sub(p.g.max(p.b)).smoothstep(0.042, 0.21)
    : name === 'familiare'
      ? p.b.sub(p.r).smoothstep(0.021, 0.084).mul(p.b.sub(p.g).smoothstep(0.009, 0.048))
      : p.r.min(p.b).min(p.g).smoothstep(0.29, 0.63)
  const sheen = light.mul(red ? 1.39 : name === 'familiare' ? 5.4 : 1.14).min(1.28)
  m.colorNode = mix(base, vec3(sheen), mask)
  return m
}
function idle(part, clock) {
  const m = new T.MeshStandardNodeMaterial().copy(part.material)
  const phase = clock.add(instanceColor.g.mul(57.1))
  const torso = positionGeometry.y.smoothstep(0.31, 1.89)
  // Both feet remain planted through the entire weight shift.
  m.positionNode = positionLocal.add(
    vec3(phase.mul(0.91).sin().mul(0.015), phase.mul(2.3).sin().mul(0.0046), 0).mul(torso),
  )
  return m
}

function reach(o, compact) {
  if (o.name === 'Fontana' || o.name === 'Napoleon') return compact ? 330 : 570
  if (o.name === 'Obelisco' || o.name === 'Lampione' || o.name === 'Bandiera' || o.name === 'Drapeau')
    return compact ? 162 : 251
  if (o.car) return compact ? 154 : 224
  return compact ? 83 : 132
}

export function townObjects(scene, towns, ground, compact, calm) {
  const windows = streetWindows(scene, towns, ground, compact)
  const objects = [],
    fences = [],
    crossings = []
  for (const d of towns?.districts ?? []) {
    fences.push(...courtRuns(d), ...courtRuns({ fences: d.edges }))
    for (const row of d.decor ?? []) {
      const o = objectAt(row, d.id)
      objects.push({ ...o, asset: /^[A-Z]/.test(o.name) ? 'arredo' : o.name, range: reach(o, compact) })
    }
    for (const [x, z, angle, length] of d.crossings ?? []) crossings.push({ x, z, angle, length })
  }
  let stale = false
  const props = instanceLayer(scene, true, () => {
    stale = true
  })
  const clock = uniform(0)
  const ink = streetInk(scene, ground)
  let px = Infinity,
    pz = Infinity
  function dress(o, dist) {
    const { name, asset, x, z, angle, width, depth, person, car, variant } = o
    const { y, roll, pitch, pad } = (o.fitted ??= seat(o, ground))
    function metal(name, level = y, w = 1, h = 1, d = 1, shade = true) {
      props.show(placement(name, x, level, z, angle, w, h, d), 'arredo', undefined, shade)
    }
    if (pad) metal('Piedistallo', y, width + 0.098, 1, depth + 0.097)
    if (name === 'Fontana') {
      if (dist > (compact ? 65 : 118)) metal('Spira', y, 1, 1, 1, false)
      else {
        metal(name)
        for (let j = 0; j < 57; j++) {
          const t = j / 57,
            r = 1.53 * (1 - t) + 0.066
          metal('Anello', y + 2.28 + 12.23 * t, r, 1, r)
        }
      }
    } else if (asset === 'arredo') {
      metal(name)
    } else {
      const close = dist < (compact ? (car ? 27 : 23) : car ? 45 : 36)
      let material = null,
        tint = null
      if (car && name !== 'pulmino') {
        material = (part) => repaint(part, name)
        tint = paints[variant]
      } else if (person) {
        material = (part) => idle(part, clock)
        tint = jackets[Math.abs(Math.floor(x * 13 + z)) % jackets.length]
      }
      const matrix = placement(close ? 'Street' : 'District', x, y, z, angle, 1, 1, 1, roll, pitch)
      props.show(matrix, asset, material, close, tint)
      if (name === 'vasca') {
        metal('Brina', y + 0.568)
        const size = 0.099 + 0.016 * Math.cos(x)
        props.show(
          placement('Peccio', x, y + 0.572, z, z, size * 1.3, size, size * 1.3),
          '/peccio',
          null,
          true,
        )
      }
    }
    if (dist < (compact ? 33 : 67) && peekModel('towns/' + asset)) ink.add(o)
  }
  function focus(x, z, time) {
    if (!calm()) clock.value = time
    if (!stale && (x - px) ** 2 + (z - pz) ** 2 < (compact ? 36 : 64)) return false
    px = x
    pz = z
    stale = false
    props.start()
    windows(x, z, props)
    for (const f of fences) {
      const d = Math.hypot(x - f.x, z - f.z)
      if (d < (compact ? 197 : 280)) courtFence(f, props, ground, d < (compact ? 51 : 92))
    }
    for (const o of objects) {
      const d2 = (x - o.x) ** 2 + (z - o.z) ** 2
      if (d2 < o.range * o.range) dress(o, Math.sqrt(d2))
    }
    for (const c of crossings) if ((x - c.x) ** 2 + (z - c.z) ** 2 < 95 * 95) ink.add(c, true)
    ink.flush()
    props.finish()
    return true
  }
  function solid(x, z, into) {
    if (fences.length && peekModel('towns/campi'))
      for (const f of fences) if (Math.hypot(x - f.x, z - f.z) < 108) into.push(f.box)
    for (const o of objects)
      if ((x - o.x) ** 2 + (z - o.z) ** 2 < o.range * o.range && peekModel('towns/' + o.asset))
        into.push(o.box)
  }
  return { focus, solid, boxes: objects.concat(fences).map((o) => o.box), inspect: props.inspect }
}
