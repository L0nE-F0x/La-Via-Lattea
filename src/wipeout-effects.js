import * as T from 'three/webgpu'
import { Batch, V, clamp, group, mix, random } from './geometry.js'
import { bake, gloves, textile } from './snowgear.js'
import { skiPair } from './travelling-gear.js'
import { cloudMap, particles } from './powder.js'
import { darkness } from './daylight.js'
import { groomedSnow, pisteThickness } from './snow-surface.js'

const gravity = 9.81
const lifetime = 2.94
const up = V(0, 1, 0)
const planeNormal = V(0, 0, 1)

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

// Both edges of the running surface, the bindings, tail and upturned tip.
// Cover the printed ski and its procedural fallback with the same supports.
const skiFootprint = [
  [0.055, 0.006, -0.8],
  [0.055, 0.045, -0.8],
  [0.056, 0, -0.74],
  [0.055, 0, -0.38],
  [0.043, 0.098, -0.193],
  [0.055, 0, 0],
  [0.043, 0.108, 0.161],
  [0.043, 0.108, 0.289],
  [0.055, 0, 0.38],
  [0.065, 0, 0.67],
  [0.064, 0, 0.76],
  [0.055, 0.054, 0.826],
  [0.045, 0.125, 0.8],
].flatMap(([x, y, z]) => [V(-x, y, z), V(x, y, z)])

export function wipeoutEffects(scene, terrain, camera, pisteHeight) {
  const H = (x, z) => terrain.height(x, z) + (pisteHeight?.(x, z) ?? 0)
  const root = group(scene)
  root.name = 'Wipeout'
  const small = globalThis.matchMedia?.('(pointer: coarse)').matches
  const rng = random(38576)
  const launch = random(38576)
  const release = random(79013)
  const mistCap = small ? 32 : 58
  const chipCap = small ? 180 : 370
  const haze = particles(root, new T.PlaneGeometry(1, 1), mistCap, cloudMap())
  const ice = particles(root, new T.IcosahedronGeometry(1, 0), chipCap)
  const shade = particles(root, new T.PlaneGeometry(1, 1), 13, cloudMap())
  shade.mesh.name = 'GearShadows'
  shade.mesh.material.color.setHex(0x112550)
  shade.mesh.renderOrder = -1
  haze.mesh.name = 'PowderCloud'
  ice.mesh.name = 'SnowClumps'
  ice.mesh.material.color.setHex(0xe2eeff)
  const snow = Array.from({ length: mistCap + chipCap }, (_, i) => ({ dust: i < mistCap, life: 0 }))
  const moonlight = new T.Color(0x526996)
  const facing = new T.Quaternion()
  const dq = new T.Quaternion()
  const normal = V(),
    lever = V(),
    offset = V(),
    touch = V(),
    tangent = V(),
    axis = V(),
    torque = V()
  const body = (node, side, ski = false) => ({ node, ski, side, v: V(), spin: V() })
  const pieces = skiPair(root, 3).map((ski, i) => body(ski, 2 * i - 1, true))
  for (const s of [-1, 1]) {
    const hand = mitt(root, s)
    hand.name = s < 0 ? 'LeftGlove' : 'RightGlove'
    pieces.push(body(hand, s))
  }
  const hat = cap(root)
  hat.name = 'Beanie'
  pieces.push(body(hat, 0))
  let elapsed, steps, mist, chips, loose, wet, pending, landed, startYaw, startSpeed, lastX, lastZ, trail

  function snowType(surface) {
    loose = clamp(surface.depth * 2.9 + surface.roughness * 0.37)
    wet = surface.wetness
  }

  function groundNormal(x, z) {
    return normal.set(H(x - 0.15, z) - H(x + 0.15, z), 0.3, H(x, z - 0.15) - H(x, z + 0.15)).normalize()
  }

  // The two rings let a long slide keep displacing snow even after the first
  // fan has filled the buffers. Each release stays in world space.
  function spray(x, z, yaw, power, forward, clouds, grains, span = 0.15, birth = elapsed) {
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const n = groundNormal(x, z)
    const amount = (small ? 0.53 : 1) * (0.78 + 0.39 * loose)
    clouds = Math.round(clouds * amount * (1 - 0.43 * wet))
    grains = Math.round(grains * amount)
    for (let i = 0; i < clouds + grains; i++) {
      const dust = i < clouds
      const s = snow[dust ? mist++ % mistCap : mistCap + (chips++ % chipCap)]
      const side = i % 2 ? 1 : -1
      const across = side * power * (0.91 + (dust ? 6.7 : 5.4) * rng())
      const along = forward + power * (rng() * 4.2 - (dust ? 1 : 2.3))
      const shift = side * span * (0.045 + 0.28 * rng())
      const drift = (rng() - 0.5) * span
      s.x = x + cos * shift + sin * drift
      s.z = z - sin * shift + cos * drift
      s.y = H(s.x, s.z) + 0.035 + 0.11 * power * rng()
      s.vx = cos * across + sin * along
      s.vz = -sin * across + cos * along
      const slope = -(s.vx * n.x + s.vz * n.z) / n.y
      s.vy = slope + power * (0.97 + rng() ** 1.35 * (dust ? 2.7 : 4.76)) * (1 - 0.22 * wet)
      s.birth = birth + (i % 3 ? 0.09 * span * rng() ** 3 : 0)
      s.life = (0.32 + 0.77 * power * rng()) * (1 - 0.31 * wet)
      s.phase = 6.283 * rng()
      s.size = dust
        ? (0.65 + 0.62 * rng()) * (0.55 + power * 0.45)
        : (0.005 + 0.022 * rng() ** 3) * (0.47 + power * 0.53) * (1 + 0.27 * wet)
      s.alpha = dust ? (0.14 + 0.072 * rng()) * (1 - 0.24 * wet) * (1.72 - 0.65 * span) : 0.69 + 0.22 * rng()
    }
  }

  // Bilinear sample of the same canopy shadows used for the piste. Keep
  // drifting mist and ice in shade as they cross under a tree.
  function light(x, z) {
    const atlas = terrain.shade
    if (!atlas?.texture) return 1
    const { data, width: n } = atlas.texture.image
    const u = (0.5 + (x - atlas.origin.value.x) / atlas.width) * n - 0.5
    const v = (0.5 + (z - atlas.origin.value.y) / atlas.width) * n - 0.5
    const i = Math.floor(u),
      j = Math.floor(v),
      k = i + j * n
    if (i < 0 || i >= n - 1 || j < 0 || j >= n - 1) return 1
    const a = mix(data[k], data[k + 1], u - i)
    const b = mix(data[k + n], data[k + n + 1], u - i)
    return 1 - (0.72 * mix(a, b, v - j)) / 255
  }

  function drawSnow() {
    ice.mesh.count = haze.mesh.count = 0
    haze.mesh.material.color.setHex(0xd4e6ff).lerp(moonlight, darkness.value)
    const eye = camera?.position
    for (const s of snow) {
      if (!s.life) continue
      const t = elapsed - s.birth
      if (t < 0) continue
      if (t >= s.life) {
        s.life = 0
        continue
      }
      const f = t / s.life
      const span = s.dust ? (1 - Math.exp(-3.7 * t)) / 3.7 : t
      const x = s.x + span * s.vx + (s.dust ? 0.68 * (t - span) : 0)
      const z = s.z + span * s.vz
      const y = s.y + s.vy * span - (s.dust ? 0.68 * (t - span) : gravity * 0.5 * t * t)
      let h = terrain.height(x, z)
      if (pisteHeight && y < h + pisteThickness + 0.05) h += pisteHeight(x, z)
      const d2 = eye ? (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 : Infinity
      if (s.dust) {
        const radius = s.size * (0.32 + 1.13 * Math.sqrt(f))
        const shade = light(x, z) * (0.64 + 0.31 * clamp((y - h) * 1.32))
        const fade = clamp((d2 - radius * radius * 0.59) / 5.21)
        haze.draw(
          x,
          Math.max(h + 0.035, y),
          z,
          radius * 1.21,
          radius,
          s.alpha * (1 - f * f) * (1 - 0.45 * f) * fade,
          shade,
          camera?.quaternion ?? facing,
          s.phase + 0.54 * t,
        )
      } else if (y > h) {
        const r = s.size * (1 - 0.57 * f)
        const fade = clamp((d2 - 0.25) / 1.9)
        ice.draw(
          x,
          y,
          z,
          r,
          r * 1.34,
          (1 - f ** 4) * s.alpha * fade,
          0.87 * light(x, z),
          null,
          s.phase + t * 14,
        )
      } else s.life = 0
    }
    ice.finish()
    haze.finish()
  }

  function advancePiece(piece, dt, now) {
    const { node, v, spin, ski } = piece
    const p = node.position,
      q = node.quaternion
    v.multiplyScalar(Math.exp(-(ski ? 0.18 : 0.54) * dt))
    p.addScaledVector(v, dt)
    p.y -= gravity * dt * dt * 0.5
    v.y -= gravity * dt
    // The ski's pivot is on the base. Tumble about the centre of mass.
    if (ski) p.add(offset.set(0, 0.036 * node.scale.y, 0).applyQuaternion(q))
    dq.set(spin.x * dt * 0.5, spin.y * dt * 0.5, spin.z * dt * 0.5, 1).normalize()
    q.premultiply(dq).normalize()
    if (ski) p.sub(offset.set(0, 0.036 * node.scale.y, 0).applyQuaternion(q))
    if (p.y > H(p.x, p.z) + (ski ? 1.35 : 0.45)) return
    let penetration = 0
    if (ski) {
      for (const point of skiFootprint) {
        offset.copy(point).multiply(node.scale).applyQuaternion(q)
        const depth = H(p.x + offset.x, p.z + offset.z) - (p.y + offset.y)
        if (depth > penetration) {
          penetration = depth
          touch.copy(offset)
        }
      }
    } else {
      // The cuffs and pompom can be first to touch. Find the lowest vertex
      // against the local plane, then sample the ground under that vertex.
      const n = groundNormal(p.x, p.z)
      const local = offset.copy(n).applyQuaternion(dq.copy(q).invert()).multiply(node.scale)
      const vertices = node.geometry.attributes.position
      let lowest = Infinity,
        index = 0
      for (let i = 0; i < vertices.count; i++) {
        const h = touch.fromBufferAttribute(vertices, i).dot(local)
        if (h < lowest) {
          lowest = h
          index = i
        }
      }
      touch.fromBufferAttribute(vertices, index).multiply(node.scale).applyQuaternion(q)
      penetration = H(p.x + touch.x, p.z + touch.z) - (p.y + touch.y)
    }
    if (penetration <= 0) return
    p.y += penetration
    const x = p.x + touch.x,
      z = p.z + touch.z
    const n = groundNormal(x, z)
    if (ski) touch.sub(offset.set(0, 0.036 * node.scale.y, 0).applyQuaternion(q))
    lever.crossVectors(touch, n)
    const incoming = -(v.dot(n) + spin.dot(lever))
    if (incoming <= 0) return
    // A tip strike pitches the whole ski. A much smaller impulse on a
    // sidewall can roll it. The two axes have different moments of inertia.
    torque.copy(lever).multiplyScalar(ski ? 4.55 : 32)
    if (ski) {
      axis.set(0, 0, 1).applyQuaternion(q)
      torque.addScaledVector(axis, 66 * lever.dot(axis))
    }
    const bounce = incoming < 1.2 ? 0 : (ski ? 0.26 : 0.17) * (1 - 0.68 * loose - 0.21 * wet)
    const impulse = ((1 + bounce) * incoming) / (1 + lever.dot(torque))
    v.addScaledVector(n, impulse)
    spin.addScaledVector(torque, impulse).clampLength(0, 13)
    tangent.copy(v).addScaledVector(n, -v.dot(n))
    const speed = tangent.length()
    // A ski skimming along its base runs on. The sidewall and brake dig
    // into the snow as it lands broadside and loses speed.
    piece.contact += dt
    const across = ski ? 1 - Math.abs(tangent.dot(axis)) / Math.max(0.001, speed) : 1
    const brake = clamp(piece.contact * 3)
    const grade = Math.hypot(n.x, n.z) / n.y
    const drag = (ski ? 0.29 + 0.35 * across + 0.5 * brake : 0.99) + loose * 0.51 + 0.12 * wet + brake * grade
    v.addScaledVector(tangent, -clamp((drag * impulse) / Math.max(0.001, speed)))
    // Soft cuffs flatten against the snow and resist rolling as they settle.
    const damping = 6 + 6 * loose + (ski ? 0 : 4 * brake)
    spin.multiplyScalar(Math.exp(-dt * damping - Math.min(0.52, impulse * 0.16)))
    if (incoming > 2.2 && now > piece.nextSpray) {
      spray(x, z, Math.atan2(v.x, v.z), clamp(incoming * 0.04, 0.22, 0.45), 0.32, 2, ski ? 14 : 7, 0.15, now)
      piece.nextSpray = now + 0.18
    }
    // Static friction holds a quiet supported prop. Skip it entirely on
    // later steps so alternating tip and heel contacts cannot restart it.
    if (v.lengthSq() < 0.04 && spin.lengthSq() < 0.63 && (!ski || Math.abs(axis.dot(n)) < 0.25)) {
      piece.quiet += dt
      if (piece.quiet >= 0.075) piece.asleep = true
    } else piece.quiet = 0
  }

  // One soft stamp per glove or hat, five down each ski. Project the
  // tip and heel separately so only the end touching snow casts a shadow.
  function shadows() {
    shade.mesh.count = 0
    for (const { node, ski } of pieces) {
      if (!node.visible) continue
      const width = ski ? 0.49 : node === hat ? 0.59 : 0.45
      const span = ski ? 2 : 0
      for (let i = -span; i <= span; i++) {
        offset
          .set(0, ski ? 0.035 : 0, i * 0.325)
          .multiply(node.scale)
          .applyQuaternion(node.quaternion)
          .add(node.position)
        const { x, y, z } = offset
        const h = H(x, z)
        const clearance = y - h - (ski ? 0.055 : node === hat ? 0.145 : 0.1)
        const alpha = clamp(1 - clearance / 0.28) * (1 - 0.55 * darkness.value)
        if (!alpha) continue
        dq.setFromUnitVectors(planeNormal, groundNormal(x, z))
        shade.draw(x, h + 0.017, z, width, width, 0.55 * alpha, 1, dq, 0)
      }
    }
    shade.finish()
  }

  function clear() {
    root.visible = false
    mist = chips = steps = elapsed = trail = ice.mesh.count = haze.mesh.count = 0
    shade.mesh.count = 0
    pending = landed = false
    for (const s of snow) s.life = 0
    for (const { node } of pieces) node.visible = false
  }

  function impact(x, z, caught) {
    pending = false
    const power = 0.65 + 0.41 * clamp((startSpeed - 3) / 18)
    spray(
      x,
      z,
      startYaw,
      caught ? power * 0.72 : power,
      clamp(startSpeed * 0.14, 0.65, 3.2),
      (caught ? 14 : 32) * power,
      (caught ? 163 : 265) * power,
      1.08,
    )
  }

  function burst([x, z], yaw, speed, kind, surface = groomedSnow, air = 0, other) {
    clear()
    root.visible = true
    startYaw = yaw
    startSpeed = speed
    lastX = x
    lastZ = z
    snowType(surface)
    facing.setFromAxisAngle(up, yaw + Math.PI)
    const power = 0.72 + 0.43 * clamp((speed - 3) / 18)
    const guest = kind === 'ski' || kind === 'walk' || kind === 'board'
    const s = Math.sin(yaw),
      c = Math.cos(yaw)
    const n = groundNormal(x, z)
    // A loaded edge sends its ski higher. The other runs flatter and
    // travels farther ahead. Sample the impulse once, independently of
    // the spray and the number of frames in the preceding slide.
    const high = kind === 'ski' && release() < 0.5 ? -1 : 1
    for (const piece of pieces) {
      if (!guest) break
      const { node, side, v, spin, ski } = piece
      const cap = node === hat
      if (ski && kind !== 'ski') continue
      node.visible = true
      const drift = side * (ski ? 0.17 : 0.34)
      const lead = other ? 0 : ski ? 0.49 : 0.17
      const X = (other?.x ?? x) + c * drift + s * lead,
        Z = (other?.z ?? z) - s * drift + c * lead
      node.position.set(X, H(X, Z) + (ski ? 0.18 : cap ? 1.56 : 1.035), Z)
      const blade = ski && other?.skiLegs?.[side < 0 ? 0 : 1].shoe.children[0]
      if (blade) {
        // Freeze the last visible boot transform and share its print. The
        // left blade is already mirrored inside the loose ski's pivot.
        blade.updateWorldMatrix(true, false)
        blade.matrixWorld.decompose(node.position, node.quaternion, node.scale)
        node.scale.x = Math.abs(node.scale.x)
        node.quaternion.normalize()
        node.children[0].geometry = blade.geometry
        node.children[0].material = blade.material
      } else if (ski) {
        node.scale.setScalar(1)
        node.quaternion.setFromUnitVectors(up, n)
        node.rotateY((other?.yaw ?? yaw) + side * 0.1)
      } else node.rotation.set(launch() * 3, yaw + launch() * 3, launch() * 3, 'YXZ')
      const lofted = high === side
      const lateral =
        power * (cap ? launch() * 2 - 1 : side * (ski ? 2.28 + release() * 1.79 : 2.54 + launch() * 1.36))
      const forward =
        power * (ski ? (lofted ? 0.13 : 1.77) + 1.87 * release() : cap ? 2.82 : 0.24 + launch() * 1.61)
      v.set(c * lateral + s * forward, 0, -s * lateral + c * forward)
      if (other) {
        v.x += clamp(other.vx * 0.14, -1.6, 1.6)
        v.z += clamp(other.vz * 0.14, -1.6, 1.6)
      }
      const lift = ski ? (lofted ? 5.36 : 4.07) + 0.53 * release() : cap ? 3.65 : 3.8 + side * 0.58
      v.y = power * lift - (v.x * n.x + v.z * n.z) / n.y
      if (ski) {
        const pitch = (lofted ? 6.15 : 2.46) + release() * 3.22
        spin.set(side * high * pitch, side * (1.34 + release() * 5.31), (release() - 0.5) * 12)
      } else spin.set(5 + launch() * 7, launch() * 9, launch() * 14)
      spin.applyAxisAngle(up, ski ? (other?.yaw ?? yaw) : yaw)
      piece.nextSpray = 0.25
      piece.contact = piece.quiet = 0
      piece.asleep = false
    }
    pending = air > 0.02
    if (!pending) impact(x, z, kind === 'edge')
    drawSnow()
  }

  function slide(fall, [x, z], dt) {
    const { age, rise, tilt, vx, vz, side, force, boardYaw = startYaw } = fall
    const distance = Math.hypot(x - lastX, z - lastZ)
    const startX = lastX,
      startZ = lastZ
    lastX = x
    lastZ = z
    if (fall.air > 0.02) return
    const touchdown = pending
    if (touchdown) impact(x, z, fall.kind === 'edge')
    if (age >= rise) return
    const speed = Math.hypot(vx, vz)
    const yaw = speed > 0.35 ? Math.atan2(vx, vz) : startYaw
    const nearX = side * Math.cos(boardYaw)
    const nearZ = -side * Math.sin(boardYaw)
    // Shoulder contact follows the rider as the body comes down. The
    // board is still fastened, on the opposite side of the moving centre.
    if (!landed && tilt >= 0.85) {
      landed = true
      spray(
        x - 0.46 * nearX,
        z - 0.46 * nearZ,
        yaw,
        0.46 + 0.23 * force,
        speed * 0.17,
        12,
        40 + 33 * force,
        0.62,
      )
    }
    if (touchdown || !distance || speed < 0.35 || distance > speed * dt * 2 + 0.5) return
    // Meter emissions by distance travelled. Interpolate the source and
    // age at release for frames that cover several contacts. Spread the
    // spray along the running edge so it can spill past either binding.
    const contacts = (distance * (0.8 + 0.4 * loose)) / (small ? 0.27 : 0.17)
    const kick = 0.28 + 0.36 * clamp(speed / 8)
    const reach = Math.sin(tilt * 1.35)
    for (let i = 1; i <= trail + contacts; i++) {
      const f = (i - trail) / contacts
      const shoulder = landed && rng() < 0.4
      const across = reach * (shoulder ? -0.42 : 0.61)
      const along = (rng() - 0.5) * (shoulder ? 0.44 : 1.26)
      const X = mix(startX, x, f) + nearX * across - nearZ * along
      const Z = mix(startZ, z, f) + nearZ * across + nearX * along
      spray(X, Z, yaw, kick, speed * 0.26, 2, 11, 0.29, elapsed - dt * (1 - f))
    }
    trail = (trail + contacts) % 1
  }

  function update(dt, fall, p, surface) {
    if (!root.visible) return
    if (elapsed + dt >= lifetime) return clear()
    if (surface) snowType(surface)
    elapsed += dt
    // Whole fixed steps protect fast tips and keep the bounce independent
    // of the render cadence, including frame rates above 120 Hz.
    const end = Math.floor(elapsed * 120 + 1e-8)
    while (steps < end) {
      steps++
      for (const piece of pieces)
        if (piece.node.visible && !piece.asleep) advancePiece(piece, 1 / 120, steps / 120)
    }
    if (fall && p) slide(fall, p, dt)
    shadows()
    drawSnow()
  }
  clear()
  return { burst, update, clear }
}
