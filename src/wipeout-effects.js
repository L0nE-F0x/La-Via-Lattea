import * as T from 'three/webgpu'
import { Batch, V, clamp, group, mix, random } from './geometry.js'
import { bake, gloves, outfits, textile, yokes } from './snowgear.js'
import { attachEquipment, kitPrint } from './equipment.js'
import { skiPair } from './travelling-gear.js'
import { crashSeconds as lifetime, crashSnapshot, shedsMitts } from './crash-playback.js'
import { cloudMap, particles } from './powder.js'
import { darkness } from './daylight.js'
import { groomedSnow, pisteThickness } from './snow-surface.js'

const gravity = 9.81
// Whole fixed steps protect fast tips and keep the bounce independent of
// the render cadence, including frame rates above 120 Hz.
const rate = 120
const tick = 1 / rate
const steps = Math.ceil(lifetime * rate) + 2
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

const mittSize = 1.26
function mitt(parent, side) {
  const b = gloves(side, true, false, false)
  const cuff = b.p.length / 3
  b.line(0xe9401a, 0, 0.046, 0, 0, 0.001, 0, 0.071, 0.066, 16)
  const trim = b.p.length / 3
  b.line(0xffc347, 0, 0.009, 0, 0, 0.018, 0, 0.068, 0.069, 16)
  const m = bake(b, parent, textile)
  m.geometry.translate(0, 0.063, -0.009)
  m.scale.setScalar(mittSize)
  // Dye the cuff and its trim to go with the jacket they came off.
  const { color } = m.geometry.attributes
  const dye = new T.Color()
  let worn = null
  m.userData.dye = (outfit) => {
    if (outfit === worn) return
    worn = outfit
    dye.set(outfit === null ? 0xe9401a : outfits[outfit])
    for (let i = cuff; i < trim; i++) color.setXYZ(i, dye.r, dye.g, dye.b)
    dye.set(outfit === null ? 0xffc347 : yokes[outfit])
    for (let i = trim; i < color.count; i++) color.setXYZ(i, dye.r, dye.g, dye.b)
    color.needsUpdate = true
  }
  return m
}

// Room for the launch of each flake. The live pool writes over its oldest.
// A recording keeps them all, so that an earlier moment can be drawn again.
const fields = 12
function pool(capacity, keep) {
  return { capacity, keep, count: 0, data: keep ? [] : new Float64Array(capacity * fields) }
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
  const seeds = random(38576)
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
  const taken = new Uint8Array(Math.max(mistCap, chipCap))
  const moonlight = new T.Color(0x526996)
  const facing = new T.Quaternion()
  const dq = new T.Quaternion()
  const euler = new T.Euler()
  const normal = V(),
    lever = V(),
    offset = V(),
    touch = V(),
    tangent = V(),
    axis = V(),
    torque = V()
  const gear = skiPair(root, 3).map((node, i) => ({ node, ski: true, side: 2 * i - 1 }))
  for (const side of [-1, 1]) {
    const node = mitt(root, side)
    node.name = side < 0 ? 'LeftGlove' : 'RightGlove'
    gear.push({ node, side })
  }
  const hat = cap(root)
  hat.name = 'Beanie'
  gear.push({ node: hat, side: 0 })
  const stride = gear.length * 7

  // One crash, from the impact to the last flake. The gear is stepped once
  // and each step is kept. Its tumble depends on the recorded impact alone,
  // and no random number is shared with the crash before or after.
  function take(keep) {
    return {
      crash: null,
      mist: pool(mistCap, keep),
      chips: pool(chipCap, keep),
      path: new Float64Array(stride * steps),
      pieces: gear.map(({ node, ski, side }) => ({
        ...{ node, ski, side, loose: false, p: V(), q: new T.Quaternion(), size: V(1, 1, 1) },
        ...{ v: V(), spin: V(), nextSpray: 0, contact: 0, quiet: 0, asleep: false },
      })),
    }
  }
  const live = take(false)

  const soften = ({ depth, roughness, wetness }) => ({
    loose: clamp(depth * 2.9 + roughness * 0.37),
    wet: wetness,
  })

  function groundNormal(x, z) {
    return normal.set(H(x - 0.15, z) - H(x + 0.15, z), 0.3, H(x, z - 0.15) - H(x, z + 0.15)).normalize()
  }

  function put(film, pool, flake) {
    const at = (pool.keep ? pool.count : pool.count % pool.capacity) * fields
    pool.count++
    for (let i = 0; i < fields - 1; i++) pool.data[at + i] = flake[i]
    pool.data[at + fields - 1] = film.elapsed
  }

  // The two pools let a long slide keep displacing snow even after the first
  // fan has filled the buffers. Each release stays in world space. A bias
  // towards one side turns the fan into the sheet of a glancing blow.
  function spray(film, { x, z, yaw, power, forward, clouds, grains, span = 0.15, ...rest }) {
    const { birth = film.elapsed, bias = 0, rng = film.rng, snow = film.snow } = rest
    const { loose, wet } = snow
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const n = groundNormal(x, z)
    const amount = (small ? 0.53 : 1) * (0.78 + 0.39 * loose)
    clouds = Math.round(clouds * amount * (1 - 0.43 * wet))
    grains = Math.round(grains * amount)
    for (let i = 0; i < clouds + grains; i++) {
      const dust = i < clouds
      const side = bias && rng() < Math.abs(bias) ? Math.sign(bias) : i % 2 ? 1 : -1
      const across = side * power * (0.91 + (dust ? 6.7 : 5.4) * rng())
      const along = forward + power * (rng() * 4.2 - (dust ? 1 : 2.3))
      const shift = side * span * (0.045 + 0.28 * rng())
      const drift = (rng() - 0.5) * span
      const X = x + cos * shift + sin * drift
      const Z = z - sin * shift + cos * drift
      const Y = H(X, Z) + 0.035 + 0.11 * power * rng()
      const vx = cos * across + sin * along
      const vz = -sin * across + cos * along
      const slope = -(vx * n.x + vz * n.z) / n.y
      const vy = slope + power * (0.97 + rng() ** 1.35 * (dust ? 2.7 : 4.76)) * (1 - 0.22 * wet)
      const start = birth + (i % 3 ? 0.09 * span * rng() ** 3 : 0)
      const life = (0.32 + 0.77 * power * rng()) * (1 - 0.31 * wet)
      const phase = 6.283 * rng()
      const size = dust
        ? (0.65 + 0.62 * rng()) * (0.55 + power * 0.45)
        : (0.005 + 0.022 * rng() ** 3) * (0.47 + power * 0.53) * (1 + 0.27 * wet)
      const alpha = dust
        ? (0.14 + 0.072 * rng()) * (1 - 0.24 * wet) * (1.72 - 0.65 * span)
        : 0.69 + 0.22 * rng()
      put(film, dust ? film.mist : film.chips, [X, Y, Z, vx, vy, vz, start, life, phase, size, alpha])
    }
  }

  // A square hit on a trunk shakes the snow off the branches. It lets go a
  // moment after the blow, then sifts down over the rider in a veil.
  function shake(film, x, z, power, birth) {
    const { rng, snow, yaw } = film
    const amount = (small ? 0.53 : 1) * power * (1 - 0.6 * snow.wet)
    const X = x + 0.7 * Math.sin(yaw),
      Z = z + 0.7 * Math.cos(yaw)
    const clouds = Math.round(15 * amount),
      grains = Math.round(120 * amount)
    for (let i = 0; i < clouds + grains; i++) {
      const dust = i < clouds
      const angle = 6.283 * rng()
      const reach = 0.3 + 1.55 * Math.sqrt(rng())
      const top = 1.9 + 2.5 * rng()
      const px = X + reach * Math.cos(angle),
        pz = Z + reach * Math.sin(angle)
      const start = birth + 0.14 + 0.07 * top + 0.75 * rng() ** 1.6
      const vy = dust ? -1.1 - 0.8 * rng() : -0.5 * rng()
      const life = dust ? 1 + 0.6 * rng() : Math.sqrt((2 * top) / gravity) + 0.1
      const size = dust ? 0.8 + 0.6 * rng() : 0.009 + 0.034 * rng() ** 2
      const alpha = dust ? 0.13 + 0.08 * rng() : 0.7 + 0.25 * rng()
      put(film, dust ? film.mist : film.chips, [
        ...[px, H(px, pz) + top, pz, (rng() - 0.5) * 0.7, vy, (rng() - 0.5) * 0.7],
        ...[start, life, 6.283 * rng(), size, alpha],
      ])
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

  // Find the flakes in the air at one moment, newest first. Each still holds
  // a place in the pool after it has melted, until a later one claims it.
  function flakes({ data, count, capacity, keep }, age, draw) {
    taken.fill(0)
    let free = capacity
    for (let n = count - 1; n >= 0 && free; n--) {
      const slot = n % capacity
      if (taken[slot]) continue
      const at = (keep ? n : slot) * fields
      // Gear throws its snow on the very step that a frame is drawn. Round
      // in its favour, as live and on the tape the clock differs by a hair.
      const t = age - data[at + 6] + 1e-6
      if (t < 0 && data[at + 11] > age + 1e-6) continue
      taken[slot] = 1
      free--
      if (t >= 0 && t < data[at + 7]) draw(data, at, t)
    }
  }

  function drawSnow(film, age) {
    ice.mesh.count = haze.mesh.count = 0
    haze.mesh.material.color.setHex(0xd4e6ff).lerp(moonlight, darkness.value)
    const eye = camera?.position
    const flake = (dust) => (data, at, t) => {
      const life = data[at + 7],
        phase = data[at + 8],
        size = data[at + 9],
        alpha = data[at + 10]
      const f = t / life
      const span = dust ? (1 - Math.exp(-3.7 * t)) / 3.7 : t
      const x = data[at] + span * data[at + 3] + (dust ? 0.68 * (t - span) : 0)
      const z = data[at + 2] + span * data[at + 5]
      const y = data[at + 1] + data[at + 4] * span - (dust ? 0.68 * (t - span) : gravity * 0.5 * t * t)
      let h = terrain.height(x, z)
      if (pisteHeight && y < h + pisteThickness + 0.05) h += pisteHeight(x, z)
      const d2 = eye ? (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2 : Infinity
      if (dust) {
        const radius = size * (0.32 + 1.13 * Math.sqrt(f))
        const shade = light(x, z) * (0.64 + 0.31 * clamp((y - h) * 1.32))
        const fade = clamp((d2 - radius * radius * 0.59) / 5.21)
        const a = alpha * (1 - f * f) * (1 - 0.45 * f) * fade
        const at = [x, Math.max(h + 0.035, y), z, radius * 1.21, radius]
        haze.draw(...at, a, shade, camera?.quaternion ?? facing, phase + 0.54 * t)
      } else if (y > h) {
        const r = size * (1 - 0.57 * f)
        const fade = clamp((d2 - 0.25) / 1.9)
        ice.draw(x, y, z, r, r * 1.34, (1 - f ** 4) * alpha * fade, 0.87 * light(x, z), null, phase + t * 14)
      }
    }
    flakes(film.chips, age, flake(false))
    flakes(film.mist, age, flake(true))
    ice.finish()
    haze.finish()
  }

  function advancePiece(film, piece, dt, now) {
    const { node, p, q, size, v, spin, ski } = piece
    const { loose, wet } = film.ground
    v.multiplyScalar(Math.exp(-(ski ? 0.18 : 0.54) * dt))
    p.addScaledVector(v, dt)
    p.y -= gravity * dt * dt * 0.5
    v.y -= gravity * dt
    // The ski's pivot is on the base. Tumble about the centre of mass.
    if (ski) p.add(offset.set(0, 0.036 * size.y, 0).applyQuaternion(q))
    dq.set(spin.x * dt * 0.5, spin.y * dt * 0.5, spin.z * dt * 0.5, 1).normalize()
    q.premultiply(dq).normalize()
    if (ski) p.sub(offset.set(0, 0.036 * size.y, 0).applyQuaternion(q))
    if (p.y > H(p.x, p.z) + (ski ? 1.35 : 0.45)) return
    let penetration = 0
    if (ski) {
      for (const point of skiFootprint) {
        offset.copy(point).multiply(size).applyQuaternion(q)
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
      const local = offset.copy(n).applyQuaternion(dq.copy(q).invert()).multiply(size)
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
      touch.fromBufferAttribute(vertices, index).multiply(size).applyQuaternion(q)
      penetration = H(p.x + touch.x, p.z + touch.z) - (p.y + touch.y)
    }
    if (penetration <= 0) return
    p.y += penetration
    const x = p.x + touch.x,
      z = p.z + touch.z
    const n = groundNormal(x, z)
    if (ski) touch.sub(offset.set(0, 0.036 * size.y, 0).applyQuaternion(q))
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
      const power = clamp(incoming * 0.04, 0.22, 0.45)
      spray(film, {
        ...{ x, z, yaw: Math.atan2(v.x, v.z), power, forward: 0.32, clouds: 2, grains: ski ? 14 : 7 },
        ...{ birth: now, rng: film.grit, snow: film.ground },
      })
      piece.nextSpray = now + 0.18
    }
    // Static friction holds a quiet supported prop. Skip it entirely on
    // later steps so alternating tip and heel contacts cannot restart it.
    if (v.lengthSq() < 0.04 && spin.lengthSq() < 0.63 && (!ski || Math.abs(axis.dot(n)) < 0.25)) {
      piece.quiet += dt
      if (piece.quiet >= 0.075) piece.asleep = true
    } else piece.quiet = 0
  }

  function keepStep({ path, pieces, step }) {
    for (let i = 0; i < pieces.length; i++) {
      const at = step * stride + i * 7
      pieces[i].p.toArray(path, at)
      pieces[i].q.toArray(path, at + 3)
    }
  }

  // One soft stamp per glove or hat, five down each ski. Project the
  // tip and heel separately so only the end touching snow casts a shadow.
  function shadows() {
    shade.mesh.count = 0
    for (const { node, ski } of gear) {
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

  // The guest's own print. Live it comes straight off their boots. A tape
  // from another visit names the outfit and waits for the same artwork.
  const prints = new Map()
  const { geometry: edge, material: base } = gear[0].node.children[0]
  function printed(outfit, variant) {
    const sample = new T.Mesh(edge, base)
    attachEquipment(sample, 'ski', kitPrint(outfit, variant))
    return sample
  }
  const plain = printed(3, 0)
  function printOf(guest) {
    if (!guest) return plain
    const { print, outfit, variant } = guest
    if (!prints.has(print)) {
      if (!outfit) return plain
      prints.set(print, printed(outfit, variant))
    }
    return prints.get(print)
  }
  function remember(guest, blade) {
    if (!guest || !blade) return
    guest.print = guest.outfit ? guest.outfit + ':' + guest.variant : '#' + blade.geometry.id
    prints.set(guest.print, { geometry: blade.geometry, material: blade.material })
  }

  function dress({ guest }) {
    const { geometry, material } = printOf(guest)
    for (const { node, ski } of gear) {
      if (ski) Object.assign(node.children[0], { geometry, material })
      else node.userData.dye?.(guest?.outfit || null)
    }
  }

  function blank() {
    root.visible = false
    ice.mesh.count = haze.mesh.count = shade.mesh.count = 0
    for (const { node } of gear) node.visible = false
  }

  function begin(film, crash) {
    const { x, z, yaw, speed, kind, air, glance, guest, seed } = crash
    film.crash = crash
    film.elapsed = film.step = film.trail = film.mist.count = film.chips.count = 0
    film.landed = false
    film.fallAge = null
    film.lastX = x
    film.lastZ = z
    film.yaw = yaw
    film.snow = film.ground = soften(crash.surface)
    // A stream each, so that the spray of a slide cannot turn a ski.
    film.rng = random(seed)
    film.grit = random(seed ^ 0x2c1b3c6d)
    const launch = random(seed ^ 0x297a2d39)
    const release = random(seed ^ 0x1b56c4e9)
    const power = 0.72 + 0.43 * clamp((speed - 3) / 18)
    const struck = kind === 'ski' || kind === 'walk' || kind === 'board'
    const matched = !!guest?.outfit
    const s = Math.sin(yaw),
      c = Math.cos(yaw)
    const n = groundNormal(x, z)
    const aside = guest ? Math.sign((guest.x - x) * c - (guest.z - z) * s) : 0
    film.bias = -0.85 * aside * glance
    // A loaded edge sends its ski higher. The other runs flatter and
    // travels farther ahead. Sample the impulse once, independently of
    // the spray and the number of frames in the preceding slide.
    const high = kind === 'ski' && release() < 0.5 ? -1 : 1
    for (const piece of film.pieces) {
      const { node, side, p, q, v, size, spin, ski } = piece
      const cap = node === hat
      piece.loose = struck && (ski ? kind === 'ski' : !matched || (!cap && shedsMitts(kind, glance)))
      if (!piece.loose) continue
      const drift = side * (ski ? 0.17 : 0.34)
      const lead = guest ? 0 : ski ? 0.49 : 0.17
      const X = (guest?.x ?? x) + c * drift + s * lead,
        Z = (guest?.z ?? z) - s * drift + c * lead
      const scale = guest?.scale ?? 1
      p.set(X, H(X, Z) + scale * (ski ? 0.18 : cap ? 1.56 : 1.035), Z)
      size.setScalar(ski ? 1 : cap ? 1 : mittSize * scale)
      const boot = ski && guest?.skis?.[side < 0 ? 0 : 1]
      if (boot) {
        // Start from the last visible boot transform. The left blade is
        // already mirrored inside the loose ski's pivot.
        p.fromArray(boot)
        q.fromArray(boot, 3)
        size.fromArray(boot, 7)
      } else if (ski) {
        q.setFromUnitVectors(up, n)
        q.multiply(dq.setFromAxisAngle(up, (guest?.yaw ?? yaw) + side * 0.1))
      } else {
        const tilt = launch() * 3
        q.setFromEuler(euler.set(tilt, yaw + launch() * 3, launch() * 3, 'YXZ'))
      }
      // A scrape flicks the skis off low and lets them run on down the
      // piste, turning flat. A square hit sends them cartwheeling.
      const flat = ski ? glance : 0
      const lofted = high === side
      const lateral =
        power * (cap ? launch() * 2 - 1 : side * (ski ? 2.28 + release() * 1.79 : 2.54 + launch() * 1.36))
      const forward =
        power * (ski ? (lofted ? 0.13 : 1.77) + 1.87 * release() : cap ? 2.82 : 0.24 + launch() * 1.61)
      const X1 = lateral * mix(1, 0.42, flat),
        Z1 = forward + 2.6 * flat
      v.set(c * X1 + s * Z1, 0, -s * X1 + c * Z1)
      if (guest) {
        const carried = mix(0.14, 0.34, flat)
        v.x += clamp(guest.vx * carried, -1.6 - 2 * flat, 1.6 + 2 * flat)
        v.z += clamp(guest.vz * carried, -1.6 - 2 * flat, 1.6 + 2 * flat)
      }
      const lift = ski ? (lofted ? 5.36 : 4.07) + 0.53 * release() : cap ? 3.65 : 3.8 + side * 0.58
      v.y = power * lift * mix(1, 0.5, flat) - (v.x * n.x + v.z * n.z) / n.y
      if (ski) {
        const pitch = (lofted ? 6.15 : 2.46) + release() * 3.22
        const twirl = side * (1.34 + release() * 5.31) * (1 + 0.7 * flat)
        const roll = (release() - 0.5) * 12
        spin.set(side * high * pitch * mix(1, 0.28, flat), twirl, roll * mix(1, 0.3, flat))
      } else spin.set(5 + launch() * 7, launch() * 9, launch() * 14)
      spin.applyAxisAngle(up, ski ? (guest?.yaw ?? yaw) : yaw)
      piece.nextSpray = 0.25
      piece.contact = piece.quiet = 0
      piece.asleep = false
    }
    keepStep(film)
    film.pending = air > 0.02
    if (!film.pending) impact(film, x, z)
  }

  function impact(film, x, z, birth = film.elapsed) {
    film.pending = false
    const { kind, speed, glance } = film.crash
    const caught = kind === 'edge'
    const rigid = kind === 'tree' || kind === 'rock' || kind === 'obstacle'
    const square = 1 - glance
    const power = 0.65 + 0.41 * clamp((speed - 3) / 18)
    const carry = clamp(speed * 0.14, 0.65, 3.2)
    spray(film, {
      ...{ x, z, yaw: film.yaw, birth, span: 1.08, bias: film.bias },
      power: power * (caught ? 0.72 : mix(0.74, 1, square)),
      // A trunk stops the snow as well. Past a guest it carries on.
      forward: rigid ? carry * mix(1, 0.4, square) : carry + 1.9 * glance,
      clouds: (caught ? 14 : mix(17, 32, square)) * power,
      grains: (caught ? 163 : mix(185, 265, square)) * power,
    })
    if (kind === 'tree' && square > 0.25) shake(film, x, z, power * square, birth)
  }

  function slide(film, fall, [x, z], dt) {
    const { age, rise, tilt, vx, vz, side, force, boardYaw = film.yaw } = fall
    const { lastX: startX, lastZ: startZ } = film
    const distance = Math.hypot(x - startX, z - startZ)
    film.lastX = x
    film.lastZ = z
    if (fall.air > 0.02) return
    const touchdown = film.pending
    // A clip can begin after the touchdown. Date its snow from the contact.
    if (touchdown) impact(film, x, z, film.elapsed - (dt > 0.25 ? Math.min(dt, fall.contact ?? 0) : 0))
    if (age >= rise) return
    const speed = Math.hypot(vx, vz)
    const yaw = speed > 0.35 ? Math.atan2(vx, vz) : film.yaw
    const nearX = side * Math.cos(boardYaw)
    const nearZ = -side * Math.sin(boardYaw)
    // Shoulder contact follows the rider as the body comes down. The
    // board is still fastened, on the opposite side of the moving centre.
    if (!film.landed && tilt >= 0.85) {
      film.landed = true
      spray(film, {
        ...{ x: x - 0.46 * nearX, z: z - 0.46 * nearZ, yaw, power: 0.46 + 0.23 * force },
        ...{ forward: speed * 0.17, clouds: 12, grains: 40 + 33 * force, span: 0.62 },
      })
    }
    if (touchdown || !distance || speed < 0.35 || distance > speed * dt * 2 + 0.5) return
    // Meter emissions by distance travelled. Interpolate the source and
    // age at release for frames that cover several contacts. Spread the
    // spray along the running edge so it can spill past either binding.
    const contacts = (distance * (0.8 + 0.4 * film.snow.loose)) / (small ? 0.27 : 0.17)
    const kick = 0.28 + 0.36 * clamp(speed / 8)
    const reach = Math.sin(tilt * 1.35)
    const { rng, trail } = film
    for (let i = 1; i <= trail + contacts; i++) {
      const f = (i - trail) / contacts
      const shoulder = film.landed && rng() < 0.4
      const across = reach * (shoulder ? -0.42 : 0.61)
      const along = (rng() - 0.5) * (shoulder ? 0.44 : 1.26)
      spray(film, {
        x: mix(startX, x, f) + nearX * across - nearZ * along,
        z: mix(startZ, z, f) + nearZ * across + nearX * along,
        ...{ yaw, power: kick, forward: speed * 0.26, clouds: 2, grains: 11, span: 0.29 },
        birth: film.elapsed - dt * (1 - f),
      })
    }
    film.trail = (trail + contacts) % 1
  }

  // Add one drawn frame to a crash. The gear runs a step ahead, so that slow
  // motion and fast displays can blend between two steps.
  function run(film, age, fall, p, surface) {
    const dt = age - film.elapsed
    film.elapsed = age
    if (surface) film.snow = soften(surface)
    const end = Math.min(steps - 1, Math.floor(age * rate + 1e-5) + 1)
    while (film.step < end) {
      film.step++
      for (const piece of film.pieces)
        if (piece.loose && !piece.asleep) advancePiece(film, piece, tick, film.step * tick)
      keepStep(film)
    }
    if (fall && p) slide(film, fall, p, dt)
  }

  function draw(film, age) {
    if (age >= lifetime) return blank()
    root.visible = true
    dress(film.crash)
    const now = Math.min(age * rate, steps - 2)
    const step = Math.floor(now + 1e-5)
    const blend = now - step
    for (const [i, { node, loose, size }] of film.pieces.entries()) {
      node.visible = loose
      if (!loose) continue
      const at = step * stride + i * 7
      node.position.fromArray(film.path, at)
      node.quaternion.fromArray(film.path, at + 3)
      node.scale.copy(size)
      if (blend < 1e-4 || step >= film.step) continue
      offset.fromArray(film.path, at + stride)
      dq.fromArray(film.path, at + stride + 3)
      // Gear at rest keeps the very same numbers.
      if (node.position.equals(offset) && node.quaternion.equals(dq)) continue
      node.position.lerp(offset, blend)
      node.quaternion.slerp(dq, blend)
    }
    facing.setFromAxisAngle(up, film.yaw + Math.PI)
    shadows()
    drawSnow(film, age)
  }

  function clear() {
    live.crash = null
    blank()
  }

  // Returns the plain snapshot of the crash, ready for the tape.
  function burst(p, yaw, speed, kind, surface = groomedSnow, air = 0, other, glance) {
    const seed = Math.floor(seeds() * 2 ** 32)
    const crash = crashSnapshot(p, yaw, speed, kind, surface, air, other, glance, seed)
    if (crash.guest?.skis) remember(crash.guest, other.skiLegs[0].shoe.children[0])
    begin(live, crash)
    draw(live, 0)
    return crash
  }

  // Follow the clock of the fall while there is one. It counts whole ticks of
  // the game from the impact, and so does the tape. The frame that crashed
  // was already under way when it happened.
  function elapsed(dt, fall) {
    const age = fall?.age
    if (age === undefined) return dt
    const last = live.fallAge
    live.fallAge = age
    if (last === null) return dt <= 0.12 ? Math.min(dt, age) : dt
    return Math.abs(age - last - dt) < tick + 1e-6 ? age - last : dt
  }

  function update(dt, fall, p, surface) {
    if (!live.crash) return
    const age = live.elapsed + elapsed(dt, fall)
    if (age >= lifetime) return clear()
    run(live, age, fall, p, surface)
    draw(live, age)
  }

  // Build a recorded crash beside the live one. Add its frames in order,
  // then show any moment up to the last of them.
  function film(crash) {
    const reel = take(true)
    begin(reel, crash)
    return {
      add: (age, fall, p, surface) => run(reel, age, fall, p, surface),
      show: (age) => draw(reel, age),
    }
  }

  blank()
  return { burst, update, clear, film, blank, resume: () => (live.crash ? draw(live, live.elapsed) : blank()) }
}
