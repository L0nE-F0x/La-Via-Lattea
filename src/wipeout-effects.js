import * as T from 'three/webgpu'
import { Batch, V, clamp, group, random } from './geometry.js'
import { bake, gloves, textile } from './snowgear.js'
import { skiPair } from './travelling-gear.js'
import { cloudMap, particles } from './powder.js'
import { darkness } from './daylight.js'

const gravity = 9.81
const lifetime = 2.94
const up = V(0, 1, 0)

function cap(parent) {
  const b = new Batch()
  const wool = 0xe72e1d,
    cream = 0xffecd6
  b.ball(wool, 0, 0.004, 0, 0.14, 0.152, 0.14)
    .line(0x132d50, 0, -0.086, 0, 0, -0.006, 0, 0.151, 0.148, 24)
    .line(cream, 0, -0.069, 0, 0, -0.049, 0, 0.152, 0.151, 24)
    .line(wool, 0, -0.021, 0, 0, 0.003, 0, 0.149, 0.149, 24)
    .ball(cream, 0.012, 0.169, 0, 0.059, 0.059, 0.059)
  return bake(b, parent, textile)
}

function mitt(parent, side) {
  const b = gloves(side, true, false, false)
  b.line(0xe9401a, 0, 0.046, 0, 0, 0.001, 0, 0.071, 0.066, 16)
  b.line(0xffc347, 0, 0.009, 0, 0, 0.018, 0, 0.068, 0.069, 16)
  const m = bake(b, parent, textile)
  m.geometry.translate(0, 0.063, -0.009)
  m.scale.setScalar(1.26)
  return m
}

// A ski pivots on the tip, heel or bindings that touch first. Sampling the
// terrain under those points keeps either end from tunnelling into a bank.
const skiFootprint = [
  [0.027, -0.784, 0.052],
  [0.032, -0.43, 0.043],
  [0.065, -0.151, 0.052],
  [0.065, 0.225, 0.052],
  [0.032, 0.563, 0.043],
  [0.084, 0.79, 0.057],
]
const mittFootprint = [
  [-0.068, 0, 0.083],
  [0.055, 0, 0.085],
]
const capFootprint = [
  [0.013, 0, 0.146],
  [0.17, 0, 0.058],
]

export function wipeoutEffects(scene, terrain, camera) {
  const H = terrain.height
  const root = group(scene)
  root.name = 'Wipeout'
  const small = globalThis.matchMedia?.('(pointer: coarse)').matches
  const rng = random(38576)
  const haze = particles(root, new T.PlaneGeometry(1, 1), small ? 32 : 58, cloudMap())
  const ice = particles(root, new T.IcosahedronGeometry(1, 0), small ? 180 : 370)
  haze.mesh.name = 'PowderCloud'
  ice.mesh.name = 'SnowClumps'
  const snow = Array.from({ length: small ? 256 : 512 }, () => ({}))
  const moonlight = new T.Color(0x526996)
  const facing = new T.Quaternion()
  const dq = new T.Quaternion()
  const normal = V(),
    lever = V(),
    offset = V(),
    touch = V(),
    tangent = V()
  const body = (node, footprint, side) => ({ node, footprint, side, v: V(), spin: V() })
  const pieces = skiPair(root, 3).map((ski, i) => body(ski, skiFootprint, 2 * i - 1))
  for (const s of [-1, 1]) {
    const hand = mitt(root, s)
    hand.name = s < 0 ? 'LeftGlove' : 'RightGlove'
    pieces.push(body(hand, mittFootprint, s))
  }
  const hat = cap(root)
  hat.name = 'Beanie'
  pieces.push(body(hat, capFootprint, 0))
  let elapsed = 0,
    count = 0

  function groundNormal(x, z) {
    return normal.set(H(x - 0.15, z) - H(x + 0.15, z), 0.3, H(x, z - 0.15) - H(x, z + 0.15)).normalize()
  }

  // Wide, directed fans of loose snow, with a smaller kick at each landing.
  // The large grains arc freely. Fine powder drifts as it loses momentum.
  function spray(x, z, yaw, power, forward, primary, caught = false) {
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const n = groundNormal(x, z)
    const mist = primary ? Math.round((small ? 27 : 48) * (caught ? 0.38 : 1)) : 3
    const grains = primary ? Math.floor((small ? 139 : 291) * power) : 12
    for (let i = 0; i < mist + grains && count < snow.length; i++) {
      const s = snow[count++],
        dust = i < mist
      const side = i % 2 ? 1 : -1
      const across = side * power * (0.86 + (dust ? 8.1 : 7.04) * rng())
      const along = forward + power * (rng() * 5.3 - (dust ? 0.68 : 2.46))
      const shift = side * (primary ? 0.34 : 0.08) * rng()
      const drift = (rng() - 0.5) * (primary ? 1.18 : 0.16) + (primary && dust ? 0.25 : 0)
      s.x = x + cos * shift + sin * drift
      s.z = z - sin * shift + cos * drift
      s.y = H(s.x, s.z) + 0.087 + rng() * (primary ? 0.29 : 0.078)
      s.vx = cos * across + sin * along
      s.vz = -sin * across + cos * along
      const slope = -(s.vx * n.x + s.vz * n.z) / n.y
      s.vy = slope + power * (1.25 + rng() ** 1.27 * (dust ? 3.73 : 6.73))
      s.birth = elapsed + (primary ? 0.112 : 0.035) * rng() ** 3
      s.life = dust ? 0.47 + 0.89 * power * rng() : 0.49 + 0.88 * power * rng()
      s.phase = 6.283 * rng()
      s.size = dust ? (0.91 + 0.93 * rng()) * power : (0.008 + 0.046 * rng() ** 3) * power
      s.alpha = dust ? (0.23 + 0.14 * rng()) * (caught ? 0.7 : 1) : 0.83 + 0.17 * rng()
      s.dust = dust
    }
  }

  function drawSnow() {
    ice.mesh.count = haze.mesh.count = 0
    haze.mesh.material.color.setHex(0xffffff).lerp(moonlight, darkness.value)
    for (let i = 0; i < count; i++) {
      const s = snow[i],
        t = elapsed - s.birth
      if (t < 0 || t >= s.life) continue
      const f = t / s.life
      const span = s.dust ? (1 - Math.exp(-3.7 * t)) / 3.7 : t
      const x = s.x + span * s.vx + (s.dust ? 0.68 * (t - span) : 0)
      const z = s.z + span * s.vz
      const h = H(x, z)
      const y = s.y + s.vy * span - (s.dust ? 0.68 * (t - span) : gravity * 0.5 * t * t)
      if (s.dust) {
        const radius = s.size * (0.32 + 1.13 * Math.sqrt(f))
        const shade = 0.76 + 0.29 * clamp((y - h) * 1.32)
        haze.draw(
          x,
          Math.max(h + 0.045, y),
          z,
          radius * 1.21,
          radius,
          s.alpha * (1 - f * f) * (1 - 0.45 * f),
          shade,
          camera?.quaternion ?? facing,
          s.phase + 0.54 * t,
        )
      } else if (y > h) {
        const r = s.size * (1 - 0.57 * f)
        ice.draw(x, y, z, r, r * 1.44, (1 - f ** 4) * s.alpha, 1.2, null, s.phase + t * 14)
      } else s.life = 0
    }
    ice.finish()
    haze.finish()
  }

  function advancePiece(piece, dt) {
    const { node, v, spin, footprint } = piece
    const ski = footprint === skiFootprint
    const p = node.position,
      q = node.quaternion
    v.multiplyScalar(Math.exp(-(ski ? 0.18 : 0.54) * dt))
    p.addScaledVector(v, dt)
    p.y -= gravity * dt * dt * 0.5
    v.y -= gravity * dt
    dq.set(spin.x * dt * 0.5, spin.y * dt * 0.5, spin.z * dt * 0.5, 1).normalize()
    q.premultiply(dq).normalize()
    let penetration = 0
    for (const [y, z, radius] of footprint) {
      offset.set(0, y, z).applyQuaternion(q)
      const depth = H(p.x + offset.x, p.z + offset.z) + radius - (p.y + offset.y)
      if (depth > penetration) {
        penetration = depth
        touch.copy(offset)
      }
    }
    if (!penetration) return
    p.y += penetration
    const x = p.x + touch.x,
      z = p.z + touch.z
    const n = groundNormal(x, z)
    lever.crossVectors(touch, n)
    const incoming = -(v.dot(n) + spin.dot(lever))
    if (incoming <= 0) return
    // Impulse at the actual support point. A tip strike transfers momentum
    // into end-over-end rotation, while a flat landing slows the entire ski.
    const inertia = ski ? 4.55 : 24
    const bounce = incoming < 0.91 ? 0 : ski ? 0.32 : 0.23
    const impulse = ((1 + bounce) * incoming) / (1 + inertia * lever.lengthSq())
    v.addScaledVector(n, impulse)
    spin.addScaledVector(lever, impulse * inertia)
    tangent.copy(v).addScaledVector(n, -v.dot(n))
    const friction = clamp(((ski ? 0.48 : 0.9) * impulse) / Math.max(0.001, tangent.length()))
    v.addScaledVector(tangent, -friction)
    spin.multiplyScalar(Math.exp(-dt * 6 - Math.min(0.4, impulse * 0.12)))
    if (incoming > 2.2 && elapsed > piece.nextSpray) {
      spray(x, z, Math.atan2(v.x, v.z), clamp(incoming * 0.045, 0.21, 0.48), 0.3, false)
      piece.nextSpray = elapsed + 0.18
    }
  }

  function clear() {
    root.visible = false
    count = elapsed = ice.mesh.count = haze.mesh.count = 0
    for (const { node } of pieces) node.visible = false
  }

  function burst([x, z], yaw, speed, kind) {
    clear()
    root.visible = true
    facing.setFromAxisAngle(up, yaw + Math.PI)
    const power = 0.72 + 0.43 * clamp((speed - 3) / 18)
    const caught = kind === 'edge'
    const s = Math.sin(yaw),
      c = Math.cos(yaw)
    const n = groundNormal(x, z)
    for (const piece of pieces) {
      if (caught) break
      const { node, side, v, spin, footprint } = piece
      const ski = footprint === skiFootprint,
        cap = footprint === capFootprint
      if (ski && kind !== 'ski') continue
      node.visible = true
      const drift = side * (ski ? 0.17 : 0.34)
      const lead = ski ? 0.49 : 0.17
      const X = x + c * drift + s * lead,
        Z = z - s * drift + c * lead
      node.position.set(X, H(X, Z) + (ski ? 0.18 : cap ? 1.56 : 1.035), Z)
      const slope = -(n.x * s + n.z * c) / n.y
      node.rotation.set(
        ski ? -Math.atan(slope) : rng() * 3,
        yaw + (ski ? side * 0.1 : rng() * 3),
        ski ? 0 : rng() * 3,
        'YXZ',
      )
      const lateral = power * (cap ? rng() * 2 - 1 : side * (ski ? 2.74 + rng() * 0.86 : 2.54 + rng() * 1.36))
      const forward = power * (ski ? 1.95 + side * 0.6 : cap ? 2.82 : 0.24 + rng() * 1.61)
      v.set(c * lateral + s * forward, 0, -s * lateral + c * forward)
      const lift = ski ? 6.09 - side * 0.48 : cap ? 4.07 : 4.36 + side * 0.58
      v.y = power * lift - (v.x * n.x + v.z * n.z) / n.y
      spin.set(
        ski ? side * 7.2 : 5 + rng() * 7,
        ski ? side * 2.63 : rng() * 9,
        ski ? 3.3 + side * 2.17 : rng() * 14,
      )
      spin.applyAxisAngle(up, yaw)
      piece.nextSpray = 0.25
    }
    // An edge catch throws a lower fan of snow without loose gear.
    spray(x, z, yaw, caught ? power * 0.77 : power, clamp(speed * 0.14, 0.65, 3.2), true, caught)
    // Show powder immediately even when burst follows the frame's update.
    for (let i = 0; i < Math.min(8, count); i++) snow[i].birth = 0
    drawSnow()
  }

  function update(dt) {
    if (!root.visible) return
    if (elapsed + dt >= lifetime) return clear()
    // Substeps protect fast tips and retain the same bounce at low frame rates.
    while (dt > 1e-8) {
      const h = Math.min(dt, 1 / 120)
      elapsed += h
      for (const piece of pieces) if (piece.node.visible) advancePiece(piece, h)
      dt -= h
    }
    drawSnow()
  }
  clear()
  return { burst, update, clear }
}
