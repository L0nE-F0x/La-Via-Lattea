import * as T from 'three/webgpu'
import { loadModel } from './resort-models.js'
import { V, clamp, group, mix } from './geometry.js'
import { smooth } from './lift-system.js'
import { fallLine } from './motion.js'
import { liftBoard, person } from './people.js'
import { preparePlayer, removePlayer } from './player.js'
import { normalizeKit, riders } from './rider-kit.js'
import {
  cloth,
  extras,
  food as serve,
  grip,
  held,
  helmet,
  pack,
  packSize,
  pad,
  palmAt,
  thermos,
  tipAfter,
  wisps,
} from './picnic-kit.js'

// Everything is laid out in metres in the rider's frame: +Z is where they
// face, +X is their left. The seat is the origin, on the snow.
export const layout = {
  radius: 1.3,
  seat: [0, -0.03],
  cloth: [-0.62, 0.27, 0.2],
  board: [-0.16, -0.86],
  helmet: [-0.6, -0.24],
  boots: { right: [-0.17, 0.5], left: [0.2, 0.66] },
}
// Positions on the cloth, in its own frame. Tall things stand upright.
const spots = {
  sandwich: [0.19, 0.12, -0.75],
  chocolate: [0.17, -0.005, -0.5],
  apple: [0.19, -0.12, -0.75],
  water: [0.05, -0.15, -1.05],
  thermos: [-0.13, -0.14, 0.5],
}
const solids = new Set(['sandwich', 'chocolate', 'apple', 'water'])
const swap = 1.25
const maxGrade = 0.47
const maxBump = 0.09

// A stop on the fall line, level enough for the seat, the cloth and both
// boots. Rest facing downhill, or keep the rider's heading on the flat.
export function picnicSite(ground, p, yaw = 0) {
  const { dx, dz, grade } = fallLine(ground, p, 0.8)
  const centre = ground(...p)
  let bump = 0
  for (const r of [0.45, 0.9, 1.25])
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      const x = r * Math.sin(a),
        z = r * Math.cos(a)
      bump = Math.max(bump, Math.abs(ground(p[0] + x, p[1] + z) - centre + x * dx + z * dz))
    }
  const reason = grade > maxGrade ? 'steep' : bump > maxBump ? 'uneven' : null
  const turn = smooth(0.03, 0.09, grade)
  const down = Math.atan2(dx, dz) - yaw
  return {
    ok: !reason,
    reason,
    yaw: yaw + turn * Math.atan2(Math.sin(down), Math.cos(down)),
    grade,
    bump,
  }
}

// Raise, hold at the lips, lower, then chew. Everything follows the age of
// the last bite, so a paused or repeated frame looks the same.
export const contactAge = 0.78
export function mouthAction(food, age) {
  if (!(age >= 0 && age < Infinity)) return { raise: 0, contact: 0, tip: 0, chew: 0, done: false }
  const drink = !held[food]?.bites
  const leave = drink ? 2 : 1.02
  const raise = smooth(0, 0.7, age) * (1 - smooth(leave, leave + 0.8, age))
  return {
    raise,
    contact: smooth(0.55, contactAge, age) * (1 - smooth(leave - 0.05, leave + 0.16, age)),
    tip: drink ? smooth(0.66, 1.15, age) * (1 - smooth(leave - 0.35, leave, age)) : 0,
    chew: drink ? 0 : smooth(1.05, 1.3, age) * (1 - smooth(4.1, 5, age)),
    done: age >= contactAge,
  }
}

// Depth of the closed lips in front of the neck, by rider.
const lips = [0.1055, 0.101, 0.1035, 0.1]
const down = V(0, -1, 0)
const up = V(0, 1, 0)
const right = V(1, 0, 0)
const turn = new T.Quaternion()
const basis = new T.Matrix4()
const spin = (axis, angle) => new T.Quaternion().setFromAxisAngle(axis, angle)

// Two bones with fixed lengths. Returns the joint between them.
function reach(upper, lower, start, end, pole, a, b) {
  const axis = end.clone().sub(start)
  const span = Math.min(axis.length(), a + b - 0.002)
  axis.normalize()
  const along = (a * a - b * b + span * span) / (2 * span)
  const bend = pole.clone().addScaledVector(axis, -axis.dot(pole)).normalize()
  const joint = start
    .clone()
    .addScaledVector(axis, along)
    .addScaledVector(bend, Math.sqrt(Math.max(0.0001, a * a - along * along)))
  const near = joint.clone().sub(start).normalize(),
    far = end.clone().sub(joint).normalize()
  upper.position.copy(start)
  upper.scale.y = a
  upper.quaternion.setFromUnitVectors(down, near)
  // Carry the sleeve round the joint so a forearm can point straight up.
  lower.position.copy(joint)
  lower.scale.y = b
  lower.quaternion.setFromUnitVectors(near, far).multiply(upper.quaternion)
  return joint
}

// Orient a glove from its finger direction and the way the palm faces.
function glove(s, fingers, palm) {
  const y = fingers.clone().normalize().negate()
  const x = palm.clone().multiplyScalar(-s)
  x.addScaledVector(y, -x.dot(y)).normalize()
  return new T.Quaternion().setFromRotationMatrix(basis.makeBasis(x, y, x.clone().cross(y)))
}

function pose(position, quaternion) {
  return { position, quaternion }
}
// Arc up between two holds, out to the right past the thigh and forward,
// clear of the chest.
function blend(a, b, t, arc = 0, out = 0, ahead = 0) {
  const position = a.position.clone().lerp(b.position, t)
  const bow = Math.sin(Math.PI * t)
  position.y += arc * bow
  position.x -= out * bow
  position.z += ahead * bow
  return pose(position, a.quaternion.clone().slerp(b.quaternion, t))
}

// An upright hold, its top tipped back towards the face and the fingers
// turned in across the body.
const hold = (x, y, z, tip, inward, side = 0) =>
  pose(
    V(x, y, z),
    spin(right, -tip)
      .multiply(spin(V(0, 0, 1), side))
      .multiply(spin(up, inward)),
  )

// The glove that holds an item. Its palm frame shares the item's X axis.
const wristFor = (s, kind, item) => {
  const quaternion = item.quaternion.clone().multiply(turn.setFromAxisAngle(right, -Math.PI / 2))
  const position = palmAt(s, held[kind]).applyQuaternion(quaternion).negate().add(item.position)
  return pose(position, quaternion)
}

/**
 * @param view createView() result. Only view.scene is used.
 * @param options.kit the rider's saved kit, or a function returning it.
 */
export function createSnowPicnic(view, { kit = normalizeKit(), actor: build } = {}) {
  const root = group(view.scene)
  root.name = 'SnowPicnic'
  root.visible = false
  // Furniture keeps world axes. Only the actor turns with the rider's yaw.
  const set = group(root)
  const table = group(set)
  const saved = () => normalizeKit(typeof kit === 'function' ? kit() : kit)
  let wearing, dressed, actor, deck, seat, mat, lid, flask, steam, sitter
  let gloves, items
  let state = null

  function dress() {
    const next = saved()
    const key = JSON.stringify(next)
    if (key === wearing) return
    release()
    wearing = key
    dressed = next
    // A private copy of the kit has its own skinned suit. Changing riders
    // elsewhere can free the live actors without touching this one.
    actor = build?.(next) ?? person('seat', 0, '', 0, next)
    actor.root.rotation.order = 'YXZ'
    root.add(actor.root)
    gloves = new Map()
    for (const { s, hand } of actor.limbs) {
      const open = { geometry: hand.geometry, material: hand.material }
      gloves.set(s, { open })
    }
    deck = liftBoard(next)
    deck.userData.liftBoard = false
    deck.name = 'PicnicBoard'
    set.add(deck)
    seat = group(set)
    const cushion = pack(next.dye)
    seat.add(cushion)
    if (typeof window !== 'undefined') {
      loadModel('camp-sack').then((model) => {
        const bag = model?.getObjectByProperty('isMesh', true)
        if (!bag) return
        cushion.geometry = bag.geometry
        cushion.material = bag.material
      })
    }
    const foam = pad()
    foam.position.set(0, packSize.height + 0.006, 0)
    seat.add(foam)
    mat = table
    mat.name = 'PicnicCloth'
    seat.name = 'PicnicSeat'
    mat.add(cloth(), extras())
    flask = thermos()
    flask.name = 'PicnicFlask'
    lid = helmet(next.rider)
    mat.add(flask)
    // Two of the riders already eat with their helmet on.
    lid.visible = riders[next.rider].lodge !== riders[next.rider].helmet
    set.add(lid)
    items = new Map()
    for (const name of [...solids, 'tea']) {
      const item = serve(name)
      item.userData.bites = 0
      item.name = 'Picnic-' + name
      root.add(item)
      items.set(name, item)
    }
    steam = wisps()
    root.add(steam)
    sitter = null
  }

  function release() {
    if (!actor) return
    removePlayer(actor.root)
    removePlayer(deck)
    steam.geometry.dispose()
    steam.material.dispose()
    steam.removeFromParent()
    for (const item of items.values()) item.removeFromParent()
    for (const node of [table, set])
      for (const child of [...node.children]) if (child !== table) child.removeFromParent()
    actor = deck = seat = mat = lid = flask = steam = items = gloves = null
    wearing = undefined
  }

  // Put the furniture on the snow once per stop.
  function settle(ground, p, yaw) {
    const key = p[0] + ':' + p[1] + ':' + yaw
    if (sitter?.key === key && sitter.ground === ground) return sitter
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const base = ground(...p)
    // Snow height beside the seat, in the rider's frame.
    const snow = (x, z) => ground(p[0] + x * cos + z * sin, p[1] - x * sin + z * cos) - base
    const plane = (x, z, u, v) => ({
      gx: (snow(x + u, z) - snow(x - u, z)) / (2 * u),
      gz: (snow(x, z + v) - snow(x, z - v)) / (2 * v),
    })
    const lie = ({ gx, gz }) => new T.Quaternion().setFromUnitVectors(up, V(-gx, 1, -gz).normalize())

    // The pack takes half the pitch. Press it in until no corner floats.
    const [sx, sz] = layout.seat
    const { width, depth, height } = packSize
    const under = plane(sx, sz, width / 2, depth / 2)
    seat.quaternion.copy(lie({ gx: under.gx * 0.6, gz: under.gz * 0.5 }))
    const corner = (x, z) =>
      V(x, 0, z)
        .applyQuaternion(seat.quaternion)
        .add(V(sx, 0, sz))
    let low = Infinity
    for (const x of [-1, 0, 1])
      for (const z of [-1, 0, 1]) {
        const c = corner((x * (width - 0.1)) / 2, (z * (depth - 0.08)) / 2)
        low = Math.min(low, snow(c.x, c.z) - c.y)
      }
    seat.position.set(sx, low - 0.004, sz)
    const top = V(0, height + 0.006 - 0.017 + 0.008, 0)
      .applyQuaternion(seat.quaternion)
      .add(seat.position)
    // On a pitched pack the weight rests on its higher edge.
    top.y += 0.065 * Math.abs(under.gz)

    const [cx, cz, cr] = layout.cloth
    const slope = plane(cx, cz, 0.3, 0.24)
    mat.quaternion.copy(lie(slope)).multiply(spin(up, cr))
    mat.position.set(cx, 0, cz)
    let rise = -Infinity
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++) {
        const c = V(i * 0.15, 0, j * 0.11)
          .applyQuaternion(mat.quaternion)
          .add(mat.position)
        rise = Math.max(rise, snow(c.x, c.z) - c.y)
      }
    mat.position.y = rise + 0.004
    // Stand the flask upright and work it into the snow under the cloth.
    const tilt = Math.hypot(slope.gx, slope.gz)
    flask.position.set(spots.thermos[0], 0.006 - 0.036 * tilt, spots.thermos[1])
    flask.quaternion
      .copy(mat.quaternion)
      .invert()
      .multiply(spin(up, spots.thermos[2] + cr))

    // Plant the tail 27 cm deep, top sheet turned towards the cloth.
    const [bx, bz] = layout.board
    const facing = -0.62
    deck.quaternion.setFromRotationMatrix(
      basis.makeBasis(
        V(-Math.cos(facing), 0, Math.sin(facing)),
        V(Math.sin(facing), 0, Math.cos(facing)),
        V(0, 1, 0),
      ),
    )
    deck.quaternion.premultiply(spin(V(0, 0, 1), -0.07)).premultiply(spin(right, -0.09))
    deck.position.set(bx, snow(bx, bz) + 0.575, bz)

    const [hx, hz] = layout.helmet
    const bowl = plane(hx, hz, 0.12, 0.12)
    lid.quaternion.copy(lie(bowl)).multiply(spin(up, -0.5)).multiply(spin(right, 0.09))
    lid.position.set(hx, snow(hx, hz) - 0.026, hz)
    sitter = { key, ground, snow, base, plane, top, yaw, p: [...p], tilt, view: null }
    return sitter
  }

  // A resting place on the cloth, in the rider's frame.
  function spot(kind) {
    const [x, z, r] = spots[kind]
    const { t, base } = held[kind]
    const local = pose(V(x, 0, z), new T.Quaternion())
    const upright = kind === 'water' || kind === 'apple'
    if (upright) {
      local.position.y = 0.006 - base - held[kind].w * sitter.tilt * (kind === 'water' ? 1 : 0.2)
      const position = local.position.applyQuaternion(mat.quaternion).add(mat.position)
      return pose(position, spin(up, layout.cloth[2] + r))
    }
    // Lying flat, to be picked up from above.
    local.position.y = 0.006 + t + (kind === 'sandwich' ? 0.001 : 0.004)
    local.quaternion.copy(spin(up, r)).multiply(spin(V(0, 0, 1), -Math.PI / 2))
    return pose(
      local.position.applyQuaternion(mat.quaternion).add(mat.position),
      mat.quaternion.clone().multiply(local.quaternion),
    )
  }

  function track({ food, actionAge, eaten, time, age }) {
    const solid = solids.has(food) ? food : null
    if (!state)
      state = { food: solid, from: null, at: -Infinity, time, counts: {}, age: Infinity, started: false }
    const act = actionAge >= 0 ? actionAge : Infinity
    if (time < state.time - 1e-6) {
      // Seeking or restarting the clock settles on the current food.
      state.from = null
      state.at = -Infinity
      state.food = solid
    }
    if (solid !== state.food) {
      state.from = state.food
      state.food = solid
      state.at = time
    }
    const since = time - state.at
    // A bite requested along with new food waits for it to arrive.
    const delay = solid && since - act < swap ? swap - (since - act) : 0
    const bite = Number.isFinite(act) ? act - Math.max(0, delay) : -1
    const kind = held[food] ? food : null
    if (kind && bite >= contactAge && (state.age < contactAge || !state.started)) {
      state.counts[kind] = (state.counts[kind] ?? 0) + 1
      state.started = true
    }
    if (bite < contactAge) state.started = false
    state.age = bite
    state.time = time
    const count =
      eaten === undefined
        ? (state.counts[food] ?? 0)
        : eaten - (bite < contactAge && bite > -swap && act < Infinity ? 1 : 0)
    return { solid, since, bite, kind, count: Math.max(0, count), age }
  }

  function portion(name, count) {
    const item = items.get(name)
    const bites = Math.min(count, held[name].bites)
    if (item.userData.bites !== bites) {
      item.geometry = serve(name, bites).geometry
      item.userData.bites = bites
    }
    return bites
  }

  function wear(s, kind, hand) {
    const worn = gloves.get(s)
    worn[kind] ??= kind === 'open' ? worn.open : grip(s, kind)
    if (hand.geometry !== worn[kind].geometry) {
      hand.geometry = worn[kind].geometry
      hand.material = worn[kind].material
    }
  }

  function expression(node, clock, chew, sip) {
    node.traverse((face) => {
      const shapes = face.morphTargetDictionary
      if (!shapes || !face.morphTargetInfluences) return
      const { Speak, Blink } = shapes
      if (Speak !== undefined)
        face.morphTargetInfluences[Speak] = clamp(chew * (0.2 + 0.2 * Math.sin(clock * 8.6)) + 0.34 * sip)
      if (Blink !== undefined)
        face.morphTargetInfluences[Blink] = clamp(1.24 - Math.abs(((clock + 1.3) % 4.1) - 3.2) / 0.1)
    })
  }

  function sit({ time, age, count, solid, since, bite, kind, look }) {
    const { snow, top } = sitter
    const { torso, hips, helmet: cap, limbs } = actor
    // The resting seat pose supplies the bare head, wool hat and fitted hem.
    actor.pose(0, 0, 0, 0, 0, 0, time, false)
    const eat = mouthAction(kind, bite)
    const solidEat = kind && kind !== 'tea' ? eat : mouthAction(null)
    const teaSip = kind === 'tea' ? eat : mouthAction(null)
    const lower = 1 - smooth(0, 1.05, age)
    const breathe = Math.sin(time * 1.45)
    const idle = Math.sin(time * 0.43)
    const taking = solid || state.from ? 1 - smooth(0.7, 1.15, since) : 0
    const fetch = taking * smooth(0, 0.3, since)

    const hip = V(0.006 * idle - 0.03 * fetch, top.y + 0.09 + 0.17 * lower, top.z + 0.005 + 0.05 * lower)
    const tipped = teaSip.tip + (kind === 'water' ? solidEat.tip : 0)
    const lean =
      0.17 +
      0.008 * breathe +
      0.07 * solidEat.raise * (1 - tipped) -
      0.11 * tipped +
      0.42 * lower +
      0.38 * fetch
    torso.position.copy(hip).y += 0.0035 * breathe
    torso.rotation.set(lean, 0.05 * idle - 0.3 * fetch, 0.012 * idle + 0.35 * fetch, 'YXZ')
    hips.position.copy(hip).y -= 0.021
    hips.rotation.set(-0.12, 0.02 * idle, 0)

    const neck = cap.parent
    // Look across the valley, at the cloth while choosing, at each bite.
    const gaze = 0.3 * Math.sin(time * 0.31) + 0.12 * Math.sin(time * 0.83 + 1)
    const busy = Math.max(eat.raise, fetch)
    const nod = 0.1 * solidEat.contact * (1 - tipped) + 0.035 * eat.chew * Math.sin(time * 4.3)
    const scan = (gaze + clamp(look, -0.4, 0.4) * 0.2) * (1 - busy) - 0.62 * fetch
    neck.rotation.set(
      -lean * 0.86 + 0.02 * breathe + nod + 0.35 * fetch - 0.34 * tipped * (kind === 'water' ? 1.25 : 0.62),
      scan,
      0.03 * idle * (1 - busy),
      'XYZ',
    )
    actor.root.updateMatrix()
    const mouth = V(0, -0.075, lips[dressed.rider])
      .applyQuaternion(neck.quaternion)
      .add(neck.position)
      .applyQuaternion(torso.quaternion)
      .add(torso.position)
    const face = neck.quaternion.clone().premultiply(torso.quaternion)

    // Plant each sole on its own patch of snow, the left leg stretched out
    // with the weight on its heel.
    const knees = {}
    for (const { s, shoe, thigh, calf } of limbs) {
      const [x, z] = s < 0 ? layout.boots.right : layout.boots.left
      const grade = sitter.plane(x, z + 0.05, 0.1, 0.16)
      const toe = s * (s < 0 ? 0.2 : 0.29)
      const heel = s < 0 ? 0 : 0.3 + 0.03 * Math.sin(time * 1.1) * smooth(0.6, 1, Math.sin(time * 0.17))
      shoe.quaternion.copy(
        new T.Quaternion()
          .setFromUnitVectors(up, V(-grade.gx, 1, -grade.gz).normalize())
          .multiply(spin(up, toe))
          .multiply(spin(right, -heel)),
      )
      shoe.position.set(x, 0, z)
      // Sink the treads a centimetre. The lowest point owns the contact.
      let support = -Infinity
      for (const [u, v] of [
        [-0.06, -0.105],
        [0.06, -0.105],
        [-0.06, 0.2],
        [0.06, 0.2],
      ]) {
        const c = V(u, 0, v).applyQuaternion(shoe.quaternion).add(shoe.position)
        support = Math.max(support, snow(c.x, c.z) - c.y)
      }
      shoe.position.y = support - (s < 0 ? 0.01 : 0.022)
      const ankle = V(0, 0.117, 0).applyQuaternion(shoe.quaternion).add(shoe.position)
      const socket = V(s * 0.099, 0, 0)
        .applyQuaternion(hips.quaternion)
        .add(torso.position)
      knees[s] = reach(thigh, calf, socket, ankle, V(s * 0.3, 1, 0.35), 0.434, 0.422)
    }

    // Right hand for anything on the cloth, left hand for the hot tea.
    const placed = new Map()
    actor.strain = 0
    for (const { s, hand, upper, fore } of limbs) {
      const anchor = V(s * 0.183, 0.409, 0)
        .applyQuaternion(torso.quaternion)
        .add(torso.position)
      const thigh = knees[s]
        .clone()
        .sub(V(s * 0.099, 0, 0).add(hip))
        .normalize()
      let item, name, wrist
      if (s > 0) {
        name = 'tea'
        const lap = V(s * 0.099, 0, 0)
          .add(hip)
          .addScaledVector(thigh, 0.27)
        const rest = hold(lap.x - 0.02, lap.y + 0.152 + 0.002 * breathe, lap.z - 0.005, 0.04, -0.55)
        const { top: rim, t } = held.tea
        const tip = 0.3 + 0.62 * teaSip.tip
        const drink = hold(0, 0, 0, tip, -0.78, 0.04)
        // The near edge of the rim meets the lower lip.
        const lip = V(0, rim * Math.cos(tip) - t * Math.sin(tip), -rim * Math.sin(tip) - t * Math.cos(tip))
        const clear = V(0, -0.006, 0.004 + 0.05 * (1 - teaSip.contact)).applyQuaternion(face)
        drink.position.copy(mouth).add(clear).sub(lip)
        item = blend(rest, drink, teaSip.raise, 0.02, 0, 0.15)
        wrist = wristFor(s, name, item)
      } else {
        const ease = (a, b) => smooth(a, b, since)
        const prior = state.from
        const thighRest = V(s * 0.099, 0, 0)
          .add(hip)
          .addScaledVector(thigh, 0.3)
          .add(V(-0.012, 0.137, 0))
        const free = pose(
          thighRest
            .clone()
            .addScaledVector(thigh, -0.07)
            .add(V(0, 0.002 * breathe, 0)),
          glove(s, V(0.2, thigh.y - 0.14, thigh.z), V(0.1, -1, 0.25)),
        )
        const carry = (food) => {
          const { base } = held[food]
          return hold(
            -0.16,
            hip.y + 0.2 + Math.max(-base, 0.066) + 0.002 * breathe,
            hip.z + 0.27,
            food === 'water' ? 0.02 : 0.34,
            0.5,
            -0.1,
          )
        }
        if (prior && since < 0.5) {
          name = prior
          item = blend(carry(prior), spot(prior), ease(0, 0.44), 0.13, 0.1, 0.06)
          wrist = wristFor(s, name, item)
        } else if (solid) {
          name = solid
          const start = prior ? 0.5 : 0
          const arrive = prior ? 0.72 : 0.52
          const from = prior ? wristFor(s, prior, spot(prior)) : free
          const taken = ease(arrive, swap)
          if (since < arrive) {
            wrist = blend(
              from,
              wristFor(s, solid, spot(solid)),
              ease(start, arrive),
              prior ? 0.07 : 0.14,
              prior ? 0 : 0.13,
            )
            item = spot(solid)
          } else {
            const rest = carry(solid)
            const { bites } = items.get(solid).userData
            const tip = tipAfter(solid, bites)
            const drinking = solid === 'water'
            const angle = drinking ? 0.75 + 1 * solidEat.tip : solid === 'chocolate' ? 0.95 : 1.02
            const bitePose = hold(0, 0, 0, angle, 0.06, 0)
            // Bring the bitten end to the lips, a little short until contact.
            const end = V(0, tip, 0).applyQuaternion(bitePose.quaternion)
            const press = drinking ? -0.004 : -0.006
            const clear = V(0, 0, mix(0.055, press, solidEat.contact)).applyQuaternion(face)
            bitePose.position.copy(mouth).add(clear).sub(end)
            item = blend(
              blend(spot(solid), rest, taken, 0.15, 0.1, 0.08),
              bitePose,
              solidEat.raise,
              0.07,
              0.03,
              0.04,
            )
            wrist = wristFor(s, name, item)
          }
        } else {
          const from = prior ? wristFor(s, prior, spot(prior)) : free
          wrist = prior ? blend(from, free, ease(0.5, 1.25), 0.17, 0.12, 0.07) : free
        }
      }
      if (item) placed.set(name, item)
      // Keep both bones at full length. Nothing in the layout needs more.
      const arm = wrist.position.clone().sub(anchor)
      const short = arm.length() - 0.597
      if (short > 0) {
        const give = arm.setLength(short)
        wrist.position.sub(give)
        item?.position.sub(give)
        actor.strain = Math.max(actor.strain, short)
      }
      // A padded sleeve never folds past about 35 degrees at the elbow.
      const fold = 0.197 - arm.length()
      if (short <= 0 && fold > 0) {
        const give = arm.setLength(fold)
        wrist.position.add(give)
        item?.position.add(give)
      }
      const raised = s > 0 ? teaSip.raise : solidEat.raise
      const pole = V(s * mix(0.62, 0.42, raised), mix(-0.5, -1, raised), mix(-0.75, -0.25, raised))
      reach(upper, fore, anchor, wrist.position, pole, 0.321, 0.283)
      hand.position.copy(wrist.position)
      hand.quaternion.copy(wrist.quaternion)
      wear(s, item && name ? name : 'open', hand)
    }

    for (const [name, item] of items) {
      const at = placed.get(name) ?? spot(name)
      item.position.copy(at.position)
      item.quaternion.copy(at.quaternion)
    }
    const tea = items.get('tea')
    steam.position.copy(V(0, 0.03, 0).applyQuaternion(tea.quaternion).add(tea.position))
    steam.visible = teaSip.contact < 0.5
    steam.userData.clock.value = time
    expression(neck, time, eat.chew, eat.contact)
  }

  // Frame the rider in three-quarter view over the cloth, with the open
  // slope beyond. Prefer an angle whose skyline leaves room for the sky.
  function bestView({ base, yaw, p, ground }) {
    if (sitter.view !== null) return sitter.view
    let best = -Infinity
    for (const a of [-0.72, -0.9, -1.08, -1.26, -1.44]) {
      const x = -Math.sin(yaw + a),
        z = -Math.cos(yaw + a)
      let skyline = -0.2
      for (const d of [6, 14, 30, 70, 160, 380, 900, 2200]) {
        const h = ground(p[0] + x * d, p[1] + z * d)
        if (Number.isFinite(h)) skyline = Math.max(skyline, (h - base - 1.1) / d)
      }
      const score = -2.6 * Math.max(0, skyline - 0.13) - 0.3 * Math.abs(a + 0.95)
      if (score > best) {
        best = score
        sitter.view = a
      }
    }
    return sitter.view
  }

  function frame({ look, lookUp, aspect }) {
    const { ground, p, yaw, base } = sitter
    const angle = yaw + bestView(sitter) + look
    const fov = 38
    // Keep the board, rider and cloth inside a narrow phone screen.
    const span = Math.tan((fov * Math.PI) / 360)
    const range =
      clamp(Math.max(1.06 / span, 1.02 / (span * Math.max(0.35, aspect))), 2.75, 6.6) +
      2 * Math.max(0, sitter.tilt - 0.2)
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const focus = V(p[0], base, p[1])
    const narrow = smooth(1.2, 0.6, aspect)
    const ahead = mix(0.1, -0.1, narrow)
    const aim = V(
      p[0] + sin * ahead - cos * 0.12,
      base + 0.55 + 0.2 * sitter.tilt,
      p[1] + cos * ahead + sin * 0.12,
    )
    const pitch = clamp(0.14 - lookUp, -0.16, 1.1)
    const flat = range * Math.cos(pitch)
    const eye = V(
      aim.x + Math.sin(angle) * flat,
      aim.y + range * Math.sin(pitch),
      aim.z + Math.cos(angle) * flat,
    )
    const floor = ground(eye.x, eye.z) + 0.32
    if (eye.y < floor) eye.y = floor
    return { focus, aim, eye, fov, angle, range }
  }

  return {
    root,
    get actor() {
      return actor
    },
    get visible() {
      return root.visible
    },
    // Load the rider's models and build the scene ahead of the first frame.
    async prepare() {
      await preparePlayer(saved())
      dress()
    },
    show({
      p,
      yaw,
      ground = view.terrain.height,
      time,
      age = Infinity,
      food = null,
      actionAge = Infinity,
      eaten,
      look = 0,
      lookUp = 0,
      aspect = view.camera?.aspect ?? 1.78,
    }) {
      dress()
      const place = settle(ground, p, yaw)
      root.position.set(p[0], place.base, p[1])
      root.rotation.y = yaw
      const now = track({ food, actionAge, eaten, time, age })
      if (now.kind) portion(now.kind, now.count)
      sit({ ...now, time, look })
      root.visible = true
      return frame({ look, lookUp, aspect })
    },
    // Hide the rider and the lunch. The next stop starts with a full meal.
    hide() {
      root.visible = false
      state = null
      if (items) for (const name of items.keys()) portion(name, 0)
      if (sitter) sitter.view = null
      sitter = null
    },
    dispose() {
      release()
      root.removeFromParent()
    },
  }
}
