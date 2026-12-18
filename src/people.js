import * as T from 'three/webgpu'
import { fitMittens, fitPack } from './alpine-gear.js'
import { Batch, group, V, clamp, mix } from './geometry.js'
import { dress, hasCachedSuit } from './wardrobe.js'
import { riders } from './rider-kit.js'
import { towGlove, towPassenger } from './lift-tow.js'
import { chairPose, dangle, railPull, restGlove } from './chair-pose.js'
import { attachEquipment, kitPrint } from './equipment.js'
import { portrait, expression, wearsHat, fittedHead } from './portraits.js'
import {
  steel,
  outfits,
  trousers,
  textile,
  shell,
  lens,
  bake,
  board,
  passCard,
  highbacks,
  bindingSide,
  ratchet,
  faceMaterial,
  jacket,
  drape,
  gloves,
  poleLength,
  boots,
  limb,
} from './snowgear.js'

export { board }

const [front, rear] = bindingSide
const leadX = -0.163
const palm = V(0.218, 0.068, 0)
const boardNormal = V(0, 0, 1)
const stanceAxis = V(1, 0, 0)

// A passenger pool owns the poses, but rigid panels can share the same
// buffers across seats, outfits and journeys. Never cache a deforming mesh.
const parts = new Map()
function rigid(key, build, parent, material) {
  if (!parts.has(key)) parts.set(key, bake(build(), null, material))
  const mesh = parts.get(key).clone()
  parent.add(mesh)
  return mesh
}

const down = V(0, -1, 0),
  delta = V(),
  _bendAxis = V(),
  _via = V(),
  _ofFoot = V(),
  _ofPt = V(),
  _ofVec = V(),
  _neckAxis = V(),
  _invTorsoQ = new T.Quaternion(),
  _foot = V(),
  _ankle = V(),
  _hip = V(),
  _hipOrigin = V(),
  _toes = V(),
  _toesTarget = V(),
  _knee = V(),
  _anchor = V(),
  _wrist = V(),
  _pole = V(),
  _target = V(),
  _tmpA = V(),
  _tmpB = V(),
  _elbow = V(),
  _utensilMouth = V(),
  _utensilDest = V(),
  _utensilUp = V(0, 0, 1),
  _upAxis = V(0, 1, 0),
  _balFront = V()
const EMPTY_FOOTING = Object.freeze({})
const GUEST_H = new Float32Array([1, 0.964, 0.921, 1.027, 1.044, 0.955, 1, 0.979])
const GUEST_W = new Float32Array([1, 0.948, 0.89, 1.07, 1.01, 0.91, 1.08, 0.98])

function connect(m, a, b) {
  m.position.copy(a)
  const axis = delta.subVectors(b, a)
  m.scale.y = axis.length()
  m.quaternion.setFromUnitVectors(down, axis.normalize())
}

// Two bone chain: keep the knee in the plane of the toes and the elbow
// outside the body. The endpoints (bindings, planted heel, hands) own contact.
function bend(start, end, pole, a, b, out) {
  const axis = _bendAxis.subVectors(end, start)
  const d = Math.max(0.01, axis.length())
  axis.multiplyScalar(1 / d)
  const u = (a * a - b * b + d * d) / (2 * d)
  pole.addScaledVector(axis, -axis.dot(pole)).normalize()
  return out
    .copy(start)
    .addScaledVector(axis, u)
    .addScaledVector(pole, Math.sqrt(Math.max(0.0004, a * a - u * u)))
}

// One gait cycle in twelve keys, from heel strike through toe-off to the
// next strike. A single distance-driven phase lets walk flow into jog.
// Key fields are fore/aft position, sole clearance and boot pitch.
const walkCycle = [
  [0.33, 0.019, -0.14],
  [0.22, 0, 0],
  [0.11, 0, 0],
  [0, 0, 0],
  [-0.11, 0, 0],
  [-0.22, 0.004, 0.018],
  [-0.33, 0.041, 0.2],
  [-0.36, 0.113, 0.46],
  [-0.29, 0.15, 0.53],
  [-0.109, 0.11, 0.31],
  [0.127, 0.068, 0.03],
  [0.3, 0.049, -0.16],
]
const jogCycle = [
  [0.394, 0.011, -0.085],
  [0.191, 0, 0],
  [-0.012, 0, 0],
  [-0.215, 0.017, 0.08],
  [-0.418, 0.071, 0.314],
  [-0.505, 0.189, 0.68],
  [-0.482, 0.309, 0.94],
  [-0.329, 0.344, 0.985],
  [-0.109, 0.27, 0.74],
  [0.137, 0.193, 0.418],
  [0.347, 0.137, 0.08],
  [0.47, 0.074, -0.134],
]
function footKey(cycle, phase, channel) {
  const i = Math.floor(phase),
    f = phase - i
  const a = cycle[(i + 11) % 12][channel],
    b = cycle[i][channel],
    c = cycle[(i + 1) % 12][channel],
    d = cycle[(i + 2) % 12][channel]
  return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))
}

const easePose = (f, a, b) => {
  const u = clamp((f - a) / (b - a))
  return u * u * (3 - 2 * u)
}

// An Indy reaches between the knees. For a Melon the hand swings
// outside the thigh first, then closes on the heel edge. Guide the
// elbow separately so it stays clear as the forearm turns down.
function grabEdge(s, grip, anchor, wrist, pole, edge) {
  const approach = easePose(grip, 0, 0.59)
  const close = easePose(grip, 0.32, 1)
  if (s > 0) _via.set(0.085, 0.914, 0.39)
  else _via.set(-0.466, 0.813, -0.41)
  wrist.lerp(_via, approach).lerp(edge, close)
  wrist.sub(anchor).clampLength(0, 0.597).add(anchor)
  if (s > 0) pole.lerp(_via.set(0.44, 0.6, 0.09), approach)
  else pole.lerp(_via.set(-0.41, 0.85, -0.29), easePose(grip, 0, 0.36))
  pole.lerp(_via.set(-0.65, 0, s), s > 0 ? easePose(grip, 0.23, 0.93) : close)
}

// Describe the one-foot stance in the same sideways frame as the rider.
// On the last part of a chair unloading, turn those points into seat space.
const _oneFootState = {
  deck: null,
  vector(x, y, z) {
    return _oneFootState.deck ? _ofVec.set(z, y, -x) : _ofVec.set(x, y, z)
  },
  point(x, y, z) {
    if (_oneFootState.deck) return _ofPt.set(z, y, -x).add(_oneFootState.deck.position)
    return _ofPt.set(x, y, z)
  },
  angle: 0,
  foot: _ofFoot,
  drive: 0,
  kick: 0,
  stand: 0,
  out: 0,
  spread: 0,
  toe: 0,
  pitch: 0,
}
function oneFoot({ stroke = 0, push = 0, stand = 0 }, deck, free) {
  // The chair rig already blends from its own standing pose during pickup.
  if (deck) stand = 0
  _oneFootState.deck = deck
  // Sweep out past the lead boot first. From .22 to .56 the sole stays
  // level on the snow for the power stroke. Roll off the toe to recover.
  const kick = clamp(push) * (easePose(stroke, 0, 0.22) - easePose(stroke, 0.56, 0.97))
  const drive = easePose(stroke, 0.19, 0.59)
  const planted = deck ? 1 - free : stand
  const out = mix(kick, 1, planted)
  const lift = Math.sin(Math.PI * out)
  const stride = mix(0.344 - 0.69 * drive, 0.388, planted)
  const fx = mix(0.038, -stride, easePose(out, 0.34, 1))
  const fy = 0.036 * (1 - out) + 0.157 * lift
  const fz = mix(-0.038, 0.288 + 0.055 * kick * (1 - planted), easePose(out, 0, 0.76))
  if (deck) _ofFoot.set(fz, fy, -fx).add(deck.position)
  else _ofFoot.set(fx, fy, fz)
  const angle = deck ? Math.PI / 2 : 0
  _oneFootState.angle = angle
  _oneFootState.drive = drive
  _oneFootState.kick = kick
  _oneFootState.stand = stand
  _oneFootState.out = out
  _oneFootState.spread = out * (1 - easePose(out, 0.72, 1) * easePose(stride, 0.035, -0.3))
  _oneFootState.toe = angle + mix(-0.19, -Math.PI / 2, out)
  _oneFootState.pitch = lift * mix(-0.105, 0.302, drive)
  return _oneFootState
}

export function guestScale(frame, id, scale = 1) {
  const height = GUEST_H[id]
  frame.scale.set(GUEST_W[id] * scale, height * scale, height * scale)
}

// Pools rigid near-actor sub-parts (collars, childless boots, childless hands)
// into shared InstancedMeshes across crowd.js and lift-people.js. Mirrored
// parts (det < 0, e.g. left hardboot/mitten) route to a scale.x=-1 bucket so
// hardware front-face winding stays exact.
const _flipMatrix = new T.Matrix4()
export function createNearPartPool(scene, capacity = 64) {
  if (!scene?.add) {
    return { begin() {}, submit() {}, finish() {} }
  }
  const byGeom = new WeakMap()
  const all = []
  function bucket(geometry, material, negDet) {
    let byMat = byGeom.get(geometry)
    if (!byMat) {
      byMat = new WeakMap()
      byGeom.set(geometry, byMat)
    }
    let pair = byMat.get(material)
    if (!pair) {
      pair = [null, null]
      byMat.set(material, pair)
    }
    const idx = negDet ? 1 : 0
    if (!pair[idx]) {
      const mesh = new T.InstancedMesh(geometry, material, capacity)
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.frustumCulled = false
      mesh.count = 0
      mesh.visible = false
      if (negDet) mesh.scale.x = -1
      scene.add(mesh)
      pair[idx] = mesh
      all.push(mesh)
    }
    return pair[idx]
  }
  function pushMesh(m) {
    if (!m?.isMesh || !m.geometry || !m.material) return
    const wm = m.matrixWorld
    const det = wm.determinant()
    const neg = det < 0
    const inst = bucket(m.geometry, m.material, neg)
    if (inst.count >= inst.instanceMatrix.count) {
      m.visible = true
      return
    }
    if (neg) {
      _flipMatrix.copy(wm)
      const e = _flipMatrix.elements
      e[0] = -e[0]
      e[4] = -e[4]
      e[8] = -e[8]
      e[12] = -e[12]
      inst.setMatrixAt(inst.count++, _flipMatrix)
    } else {
      inst.setMatrixAt(inst.count++, wm)
    }
    m.visible = false
  }
  return {
    begin() {
      for (let i = 0; i < all.length; i++) all[i].count = 0
    },
    submit(actor) {
      actor.root.updateMatrixWorld()
      const collar = actor.torso.userData.collar
      if (collar) pushMesh(collar)
      const limbs = actor.limbs
      for (let i = 0; i < limbs.length; i++) {
        const { shoe, hand } = limbs[i]
        let shoeChild = false
        for (let c = 0; c < shoe.children.length; c++) {
          if (shoe.children[c].visible) {
            shoeChild = true
            break
          }
        }
        if (!shoeChild) pushMesh(shoe)
        else shoe.visible = true
        let handChild = false
        for (let c = 0; c < hand.children.length; c++) {
          if (hand.children[c].visible) {
            handChild = true
            break
          }
        }
        if (!handChild) pushMesh(hand)
        else hand.visible = true
      }
    },
    finish() {
      for (let i = 0; i < all.length; i++) {
        const mesh = all[i]
        mesh.visible = mesh.count > 0
        if (mesh.visible) {
          mesh.instanceMatrix.clearUpdateRanges()
          mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
          mesh.instanceMatrix.needsUpdate = true
        }
      }
    },
  }
}

export function person(kind = 'board', index = 0, setting = '', variant = 0, kit) {
  const riding = kind === 'board',
    walking = kind === 'walk',
    sit = kind === 'seat',
    ski = kind === 'ski',
    detail = index === 0
  const id = kit?.dye ?? index % outfits.length
  const rider = kit && riders[kit.rider]
  const print = kitPrint(kit?.deck ?? id, variant)
  const load = typeof document !== 'undefined' && setting !== 'sample'
  const root = group(),
    frame = group(root),
    stance = group(frame),
    torso = group(stance),
    neck = group(torso, 0, 0.688, 0.03)
  // Shape variation lives under root so that small learners and lift
  // passengers can still be placed by the parent at a known seat height.
  if (!sit && index) {
    guestScale(frame, id)
  }
  if (riding) stance.rotation.y = Math.PI / 2
  const coat = outfits[id],
    pants = trousers[id]
  const packed = setting === 'carry-ski' || setting === 'carry-board'
  const local = (walking || sit) && setting !== 'lift' && !packed && index !== 0
  const material = detail || local ? textile : undefined
  const suitReady = load && hasCachedSuit(id, variant, kit)
  const piece = (part, make) => rigid(part + ':' + id + ':' + !!material, make, stance, material)
  const hips = suitReady
    ? (() => {
        const node = group(stance)
        node.visible = false
        return node
      })()
    : piece('hips', () => new Batch().ball(pants, 0, 0, 0, 0.18, 0.125, 0.134))
  let outerwear, fitHem
  if (suitReady) {
    outerwear = group(torso)
    outerwear.visible = false
    fitHem = null
  } else {
    const parka = jacket(id, kind)
    outerwear = bake(parka, torso, material)
    fitHem = parka.fitHem
  }
  let express
  function head(hat, raised) {
    const node = group(neck)
    node.scale.set(0.94, 0.96, 0.96)
    const { b, glass, zones } = portrait(rider?.face ?? id, hat, raised)
    const model = bake(
      b,
      node,
      hat && (detail || local) ? textile : local ? faceMaterial : detail ? shell : undefined,
    )
    // Keep the hat textured without applying the knit weave to skin.
    if (hat && model.material === textile) model.geometry.attributes.uv.array.fill(0.5, 0, 2 * zones.capStart)
    if (local && index) express = expression(model.geometry, zones)
    if (glass) bake(glass, node, lens)
    return node
  }
  const hat = !!index && !packed && ((sit && setting !== 'lift') || wearsHat(kind, id))
  const helmet = head(
    hat,
    (walking && !packed && id !== 0) || ((riding || setting === 'carry-board') && id === 4),
  )
  if (load) {
    const counter =
      setting === 'counter' && id === 3
        ? 'dario'
        : setting === 'counter' && (id === 4 || id === 5)
          ? 'lucia'
          : undefined
    fittedHead(helmet, id, !local, variant, counter ?? rider?.helmet)
      .then((animate) => {
        if (animate) express = animate
      })
      .catch((error) => console.warn('Using fallback portrait', error))
  }
  const bareHead = detail && sit ? head(true, true) : null
  if (bareHead && load) fittedHead(bareHead, 0, false, 0, rider?.lodge)
  const carrying = walking && detail && !packed
  const limbNode = (part, make) => {
    if (!suitReady) return piece(part, make)
    const node = group(stance)
    node.visible = false
    return node
  }
  const limbs = [-1, 1].map((s) => ({
    s,
    shoe: rigid('boot:' + ski + ':' + detail, () => boots(ski, detail), stance, detail ? shell : undefined),
    hand: piece('glove:' + s + ':' + ski + ':' + carrying, () =>
      gloves(s, detail || local, ski, carrying && s < 0),
    ),
    thigh: limbNode('thigh' + s, () => limb(pants, true, false, detail, s)),
    calf: limbNode('calf' + s, () => limb(pants, false, false, detail, s)),
    upper: limbNode('upper' + s, () => limb(coat, true, true, detail || local, s)),
    fore: limbNode('fore' + s, () => limb(coat, false, true, detail || local, s)),
  }))
  for (const { s, shoe, hand } of limbs) {
    const buckles = ski || setting === 'carry-ski' || setting === 'lift'
    if (buckles) shoe.scale.x = s
    if (load) attachEquipment(shoe, buckles ? 'hardboot' : 'softboot')
    if (ski) {
      const blade = rigid(
        'skiBlade' + (print?.slot ?? -1),
        () =>
          new Batch()
            .box(print?.base ?? 0xdc3727, 0, 0.021, 0, 0.093, 0.04, 1.53)
            .box(print?.accent ?? 0x173442, 0, 0.054, 0.806, 0.094, 0.039, 0.14, -0.4),
        shoe,
      )
      blade.position.y = -0.039
      if (load) attachEquipment(blade, 'ski', print)
    }
    shoe.name = s < 0 ? 'LeadBoot' : 'RearBoot'
    hand.name = s < 0 ? 'CarryGlove' : 'PassGlove'
  }
  if (load && !sit && !ski && (detail || setting === 'counter' || riding)) {
    fitMittens(limbs, carrying)
    if ((detail && (riding || carrying)) || (riding && id === 4)) fitPack(torso)
  }
  if (load && ski && detail) fitPack(torso)
  if (load)
    dress(stance, torso, hips, limbs, outerwear, id, variant, kit).catch((error) =>
      console.warn('Using fallback clothing', error),
    )
  const settle = detail && !suitReady ? drape(outerwear, torso, hips, limbs) : null
  let utensil, carry, pass, straps
  if (sit && detail) {
    const f = new Batch()
    f.line(steel, 0, 0, -0.054, 0, 0, 0.168, 0.011, 0.006)
    f.box(0xd7e2ef, 0, 0, 0.182, 0.032, 0.009, 0.037)
    for (const i of [-1, 0, 1]) f.line(steel, i * 0.013, 0, 0.19, i * 0.013, 0.005, 0.237, 0.003)
    f.ball(0xdf983e, 0, 0.01, 0.215, 0.023, 0.019, 0.021)
    utensil = bake(f, stance, shell)
  }
  if (setting !== 'sample' && (riding || carrying)) {
    const snowboard = fittedBoard(walking ? stance : frame, riding ? 2 : 0, detail, kit?.deck ?? id, variant)
    if (walking) carry = snowboard
    else if (detail) straps = snowboard.getObjectByName('Bindings').morphTargetInfluences
  }

  let hold = 0,
    clearance = 1,
    lastTime
  function pose(
    turn = 0,
    t = 0,
    pace = 0,
    grab = 0,
    slip = 0,
    compression = 0,
    clock = t,
    lift = setting === 'lift',
    footing = EMPTY_FOOTING,
    speaking = false,
    stand = 0,
    scan = 0,
    glide = false,
    jump = 0,
    landing = 0,
    lead = 1,
    skating = null,
    carve = null,
  ) {
    express?.(clock, speaking)
    const rise = sit ? clamp(stand) : 0
    const timing = sit && skating?.chair
    const chair = timing && rise < 1 ? chairPose(timing, id, rise) : null
    const crouch = rise ? Math.sin(Math.PI * rise) : 0
    const deck = sit && root.children.find((m) => m.userData.liftBoard && m.visible)
    const tow = sit && towPassenger(skating, !!deck)
    const loose = detail && (riding || deck) ? clamp(skating?.loose ?? 0) : 0
    const buckle = detail && riding ? clamp(skating?.bend ?? 0) : 0
    const frontOnly = loose === 1 && buckle > 0
    const side = frontOnly ? -1 : 1
    // The toe and ankle ratchets release in succession, before the sole
    // lifts out of the heel cup. Fastening plays the same action in reverse.
    if (straps) {
      straps[0] = easePose(loose, 0, 0.145)
      straps[1] = easePose(loose, 0.19, 0.34)
      straps[2] = frontOnly ? easePose(buckle, 0.76, 0.89) : 0
      straps[3] = frontOnly ? easePose(buckle, 0.92, 1) : 0
    }
    // On a chair, wait for the bench to clear the calves before the
    // rider brings the loose boot back between the bindings.
    const free = deck
      ? (timing ? easePose(timing.exitAge, 0.22, 0.95) : easePose(rise, 0.56, 1)) *
        loose *
        (1 - (skating?.stand ?? 0))
      : easePose(loose, 0.35, 1)
    const boarding = lift || rise > 0 || !!deck
    const tap = walking || rise ? clamp(scan) : 0
    const lookBack = index ? easePose(clock, -2.4, -1.1) : 1 - glide
    const turnBack = rise * lookBack * (timing ? easePose(timing.t, 0.6, 0) : 1)
    const dt = clock - lastTime
    if (deck && chair) balanceBoard(deck, chair.hang, timing.t)
    else if (deck) {
      // The bench moves off a short platform before the tail can swing down.
      if (rise === 1) clearance = -1.25
      else if (!rise && dt > 0) clearance = Math.min(1, clearance + dt / 0.65)
      // Lift the tail before it reaches the snow at the arrival platform.
      const drop = easePose(clearance, 0, 1) * (1 - easePose(rise, 0, 0.56))
      balanceBoard(deck, drop * (1 - (skating?.level ?? 0)), clock)
    }
    const skatingPose = free ? oneFoot(skating, deck, free) : null
    if (tap && !pass) {
      pass = bake(passCard(), limbs[1].hand, shell)
      pass.name = 'DayPass'
    }
    if (pass) {
      pass.visible = tap > 0.01
      pass.scale.setScalar(clamp(tap * 4))
    }
    lastTime = clock
    // Skis share the force measured at the snow but flex independently.
    // Keep their stance facing downhill, outside the sideways deck rig.
    const parallel = ski && detail ? carve : null
    if (!riding || !detail) carve = null
    // A late grab still has to travel around the knee. Cap the rate
    // through the arm sweep even if the button is pressed at the apex.
    if (riding && dt > 0 && dt < 0.35) {
      const reach = grab - hold
      if (carve && grab * reach > 0) hold += clamp(reach, -6 * dt, 6 * dt)
      else hold = carve && Math.abs(reach) < 0.001 ? grab : mix(hold, grab, 1 - Math.exp(-dt * 19))
    } else hold = grab
    const cant = carve?.cant ?? 0
    const transfer = carve?.transfer ?? 0
    const brake = carve?.brake ?? 0
    const pressure = carve?.pressure ?? 0
    const sideLoad = Math.sign(cant) * pressure
    const balance = Math.max(pressure, brake, Math.abs(transfer))
    const wind = carve?.wind ?? 0
    const coil = Math.abs(wind)
    const tuckBoard = carve?.float ?? 0
    const spin = carve?.rotation ?? 0
    const absorb = carve?.absorb ?? 0
    const save = carve?.save ?? 0
    const grip = carve ? Math.abs(hold) : 0
    const flight = Math.max(coil, tuckBoard, Math.abs(spin), absorb, Math.abs(save), grip)
    const follow = Math.max(balance, flight)
    const angulation = carve ? carve.lean - cant : 0
    const edge = parallel ? -parallel.cant / 0.83 : carve ? 0 : clamp(turn / 0.7, -1, 1),
      push = Math.abs(edge),
      speed = clamp(pace)
    // The skier's phase follows distance travelled. The inside boot
    // leads and the shoulders counter the hips as the edges change.
    const glideSpeed = ski ? easePose(speed, 0.025, 0.93) : 0
    const phase = t + 1.81 * id + variant * 0.94
    const poleDrive = parallel ? (skating?.push ?? 0) : 0
    // The hands close in front of the chin in the downhill tuck. Open
    // the arms and unload the hips as the outside ski takes the weight.
    const downhill = parallel
      ? (parallel.tuck ?? 0) *
        (1 - 0.45 * parallel.pressure) *
        (1 - parallel.brake) *
        (1 - parallel.float) *
        (1 - easePose(compression, 0.47, 0.95))
      : 0
    const swing = ski && !parallel ? Math.sin(phase) * glideSpeed : 0
    const flex = parallel ? parallel.transfer : ski ? Math.sin(phase * 2 - 0.74) * glideSpeed : 0
    const tuck = walking ? easePose(jump, 0, 0.48) : 0
    const moving =
      (walking ? 1 : rise && !deck && !glide ? easePose(rise, 0.67, 1) : 0) * clamp((pace - 0.11) / 0.26)
    const jog = walking ? clamp((pace - 0.4) / 0.6) : 0
    // Each push is driven by distance. Load the front leg, drive the
    // loose boot backwards beside the board, then lift it to recover.
    const coast = timing && index ? easePose(timing.t, 0, -0.65) + easePose(timing.exitAge, 0, 0.65) : 1
    const slide = glide * rise * clamp(pace / 0.32) * (1 - tap) * coast
    const skate = deck ? slide : 0
    const stroke = (t / (2 * Math.PI)) % 1
    const reach = skate * (easePose(stroke, 0, 0.3) - easePose(stroke, 0.34, 0.85))
    const recovery = skate * Math.sin(Math.PI * clamp((stroke - 0.29) / 0.59))
    const sway = Math.sin(t - 0.41) * moving
    const idle = Math.cos(clock * 1.83 + index * 3.17)
    const breathe = idle * 0.005
    const load = clamp(compression + 0.58 * Math.abs(hold))
    const shift = Math.sin(clock * 0.73 + index) * 0.112
    const weight = 0.026 * Math.sin(clock * 0.97 + index)
    const look = 0.24 * Math.sin(clock * 0.86 + index)
    const stepWave = Math.cos(2 * t - 0.36)
    const bob = moving * mix(-0.013 * stepWave, -0.042 * Math.cos(2 * t - 1.34), jog)
    const pitch = footing.pitch || 0,
      roll = footing.roll || 0
    let h = 0.94 + bob - jog * 0.038 - Math.abs(Math.sin(pitch)) * 0.166,
      x = 0.023 * sway,
      z = -0.018
    let lean = 0.06 + 0.14 * jog - 0.24 * pitch,
      yaw = 0.109 * Math.cos(t - 0.36) * moving,
      bank = turn * 0.12 - 0.036 * sway
    if (riding) {
      // Sideways on the board. The front (-X) boot points at the
      // saffron tip (+Z in the travel frame). Rotate about the loaded edge.
      const angle = carve ? -cant : edge * (0.218 + 0.284 * speed) * (1 - Math.max(free, buckle))
      frame.rotation.z = angle
      frame.position.x = 0.135 * Math.sign(cant) * (1 - Math.cos(cant))
      frame.position.y = 0.135 * Math.abs(Math.sin(angle))
      h =
        0.859 -
        speed * 0.081 -
        push * 0.089 -
        load * (0.099 + 0.022 * Math.abs(hold)) -
        Math.abs(slip) * 0.032
      x = lead * (-0.024 - 0.028 * speed + 0.043 * load) + 0.061 * edge
      z = -0.119 - 0.059 * speed - 0.044 * edge - 0.069 * load
      lean = 0.265 + 0.178 * speed + 0.087 * push + 0.335 * load + 0.08 * Math.abs(hold)
      yaw = -0.787 * lead - 0.162 * edge + 0.166 * hold - 0.174 * slip
      bank = 0.009 - 0.146 * edge - 0.118 * hold
      if (carve) {
        // Drive the shins into the tongues on toes. Sit lower and
        // farther back on heels, closing the hips to keep the chest up.
        const toe = Math.max(0, cant)
        const heel = Math.max(0, -cant)
        h -= pressure * (0.052 + 0.016 * heel - 0.025 * toe - 0.017 * load) + 0.014 * brake
        // Open the knees as the toe edge bites to clear the snow.
        h += toe * (0.029 * speed + 0.025 * brake) + 0.064 * heel * brake
        x -= lead * (0.089 * transfer - 0.024 * brake)
        z += 0.107 * toe - heel * (0.099 - 0.032 * brake) + 0.41 * angulation
        lean += 0.09 * heel + 0.067 * toe + 0.08 * brake
        yaw -= 0.18 * slip * brake + 0.04 * lead * sideLoad
        bank += lead * (0.135 * toe - 0.041 * heel + 0.083 * transfer)
        if (flight) {
          // Load the tail and wind the shoulders against the intended turn.
          // Draw the deck up in flight, then reach down before taking the hit.
          x += lead * (0.068 * coil + 0.024 * tuckBoard + 0.035 * absorb)
          h -= 0.035 * coil + 0.094 * tuckBoard + 0.082 * absorb
          z -= 0.028 * tuckBoard + 0.042 * absorb
          lean += 0.14 * tuckBoard + 0.111 * absorb
          yaw += lead * (0.16 * coil + 0.26 * tuckBoard) - 0.43 * wind + 0.29 * spin - 0.29 * save
          bank += 0.095 * wind - 0.093 * spin + 0.17 * save
          if (grip) {
            // Fold at the hip and drop the grabbing shoulder so the glove
            // can close on either edge without stretching the sleeve.
            x = mix(x, 0.026 - 0.041 * hold, grip)
            h = mix(h, 0.525, grip)
            z = mix(z, -0.298, grip)
            lean = mix(lean, 1.035, grip)
            yaw = mix(yaw, -0.36 - 0.105 * lead, grip)
            bank = mix(bank, -0.291 * hold, grip)
          }
        }
      }
    } else if (sit) {
      // Keep both boots under the load line. The pelvis goes back first,
      // with the chest coming forward to balance until the seat takes weight.
      x = -0.022 * rise
      h = mix(0.617, 0.945, rise) + 0.014 * crouch + bob
      z = mix(-0.042, 0.425, rise) + 0.036 * crouch
      lean = boarding ? 0.071 + 0.05 * rise + 0.43 * crouch : 0.191 + 0.094 * grab
      yaw = shift + 0.245 * turnBack * (1 - tap)
      bank = weight
      if (chair) {
        x -= 0.03 * chair.lane * chair.seated
        h += 0.029 * chair.seated - 0.013 * chair.settle
        z += 0.032 * chair.seated
        lean += 0.21 * chair.nod + chair.counter
        yaw += 0.115 * chair.glance
        bank -= 0.022 * chair.glance
      }
      if (glide) {
        h -= 0.048 * slide + 0.036 * reach
        lean += 0.12 * slide
        x += deck ? -0.074 * skate : 0.028 * Math.sin(t) * slide
        yaw += deck ? 0.22 * rise * glide - 0.28 * reach : 0.066 * Math.cos(t) * slide
        z -= 0.063 * reach
      }
      if (bareHead) {
        bareHead.visible = !boarding
        helmet.visible = boarding
      }
      fitHem?.(outerwear, rise)
    } else if (ski) {
      h = 0.887 - 0.139 * glideSpeed - 0.081 * push + 0.03 * flex + 0.007 * idle
      x = -edge * 0.146 + 0.027 * swing
      z = -0.035 - 0.084 * glideSpeed - 0.031 * push + 0.014 * flex
      lean = 0.146 + 0.368 * glideSpeed + 0.127 * push - 0.065 * flex
      yaw = -edge * 0.218 + 0.127 * swing + 0.028 * shift
      bank = 0.216 * edge - 0.05 * swing
      if (parallel) {
        const sink = clamp(compression + 0.24 * push + 0.13 * poleDrive)
        h = 0.912 - 0.093 * glideSpeed - 0.244 * sink - 0.038 * push + 0.028 * flex - 0.109 * downhill
        x = -edge * (0.29 - 0.13 * parallel.brake)
        z = -0.041 - 0.093 * glideSpeed - 0.106 * sink + 0.063 * flex - 0.057 * downhill
        lean = 0.15 + 0.27 * glideSpeed + 0.59 * sink + 0.11 * poleDrive + 0.402 * downhill
        yaw = -0.36 * slip - 0.14 * edge + 0.17 * parallel.rotation - 0.51 * Math.max(0, -lead)
        bank = 0.27 * edge - 0.065 * grab
      }
    }
    if (walking) {
      h -= 0.09 * tuck + 0.148 * landing
      lean += 0.18 * tuck + 0.22 * landing
      bank += 0.05 * tuck
    }
    if (skatingPose) {
      const { drive, kick, stand, point, angle } = skatingPose
      const load = kick * drive
      const p = point(
        mix(-0.083 - 0.125 * kick + 0.085 * load, -0.253, stand),
        mix(0.891 - 0.04 * kick - 0.052 * load, 0.945, stand),
        mix(-0.084 + 0.149 * kick, 0.103, stand),
      )
      x = mix(x, p.x, free)
      h = mix(h, p.y, free)
      z = mix(z, p.z, free)
      lean = mix(lean, mix(0.187 + 0.153 * kick, 0.121, stand), free)
      yaw = mix(
        yaw,
        angle + mix(-0.961 - 0.149 * kick - 0.17 * load, shift + 0.22 - Math.PI / 2, stand),
        free,
      )
      bank = mix(bank, mix(weight - 0.076 * kick + 0.154 * load, weight, stand), free)
    }
    if (buckle) {
      // Sit back on the heels, rotate towards the boot and fold at
      // the hips. This puts the ratchets inside a bent arm's reach.
      x = mix(x, side * 0.063, buckle)
      h = mix(h, 0.565, buckle)
      z = mix(z, -0.213, buckle)
      lean = mix(lean, 1.083, buckle)
      yaw = mix(yaw, side * 0.296, buckle)
      bank = mix(bank, side * -0.077, buckle)
    }
    if (tow) {
      h += tow.pulse - 0.025 * Math.sin(Math.PI * tow.turn)
      lean += 0.144 * tow.watch - 0.096 * tow.load
      yaw += 0.26 * tow.watch + (deck ? 0.2 : 0.06) * tow.load
      bank -= 0.045 * tow.watch
    }
    yaw += 0.161 * tap
    bank -= 0.061 * tap
    hips.position.set(x, h - 0.021, z)
    // Counter-rotate about the weight-bearing leg, independent of
    // the shoulders. Boots remain constrained in the stance frame.
    hips.rotation.y = walking
      ? -yaw * 0.69
      : riding
        ? -0.23 * lead - 0.119 * edge - 0.1 * slip
        : deck
          ? 0.36 * rise
          : 0
    hips.rotation.z = riding ? -0.075 * edge : 0.047 * sway
    if (carve) {
      hips.rotation.y += 0.035 * lead * sideLoad - 0.027 * slip * brake
      hips.rotation.z += lead * (0.135 * transfer + 0.22 * Math.max(0, sideLoad))
      hips.rotation.y += 0.085 * (spin - wind) - 0.109 * save
      hips.rotation.z -= 0.084 * hold + 0.065 * lead * coil
    }
    if (skatingPose) {
      const { angle, stand, kick } = skatingPose
      hips.rotation.y = mix(
        hips.rotation.y,
        angle + mix(-0.359 - 0.59 * kick, 0.36 - Math.PI / 2, stand),
        free,
      )
      hips.rotation.z *= 1 - free
    }
    if (buckle) hips.rotation.y = mix(hips.rotation.y, side * 0.12, buckle)
    if (ski) {
      hips.rotation.y = -0.106 * edge - 0.038 * swing
      hips.rotation.z = 0.086 * edge
    }
    torso.position.set(x, h + breathe, z)
    torso.rotation.set(lean, yaw, bank, 'YXZ')
    // The deck can tip much farther than the rider, especially at a stop.
    if (carve) torso.rotateOnWorldAxis(stanceAxis, 0.7 * angulation)
    const glance = Math.sin(clock * (0.54 + 0.029 * index) + index) * (0.2 - 0.125 * moving)
    neck.rotation.set(
      -lean * 0.83 + 0.022 * idle,
      riding ? -0.71 * lead - 0.05 * edge - 0.132 * slip : sit ? look - yaw + 1.07 * turnBack : glance - yaw,
      -0.67 * bank + (riding ? 0.132 * edge : 0),
      'XYZ',
    )
    if (tow) {
      neck.rotation.x += 0.345 * tow.watch
      neck.rotation.y = mix(neck.rotation.y, 0.87 + 0.56 * tow.incoming - yaw, tow.watch)
    }
    if (ski) neck.rotation.y -= 0.21 * edge + 0.09 * swing
    if (parallel) {
      neck.rotation.x -= 0.146 * downhill
      neck.rotation.y -= 0.42 * slip + 0.91 * Math.max(0, -lead)
      neck.rotation.z -= 0.55 * bank
    }
    if (chair) {
      neck.rotation.x += chair.nod
      neck.rotation.y += 0.71 * chair.glance
    }
    if (carve) {
      // Look down the run over the leading shoulder as the board skids.
      // Remove most of the board roll about the stance axis in neck space.
      neck.rotation.y -= 0.26 * slip * brake
      if (flight) {
        // Keep sight of the takeoff, then spot the snow ahead of the board.
        neck.rotation.x += 0.187 * tuckBoard + 0.076 * absorb
        const spot = 0.32 * wind + 0.23 * spin - 0.164 * save
        // The grab itself turns the chest towards the nose. Keep looking
        // over the other shoulder when travelling tail first.
        neck.rotation.y = clamp(neck.rotation.y + spot + 0.24 * (1 - lead) * grip, -1.35, 1.35)
        if (grip) neck.rotateX(0.11 * grip)
      }
      const axis = _neckAxis.copy(stanceAxis).applyQuaternion(_invTorsoQ.copy(torso.quaternion).invert())
      neck.rotateOnWorldAxis(axis, -0.68 * cant)
    }
    if (skatingPose) {
      const ahead = -Math.PI / 2 + skatingPose.angle - yaw
      neck.rotation.y = mix(neck.rotation.y, ahead + look * skatingPose.stand, free)
    }
    if (buckle) {
      neck.rotation.x = mix(neck.rotation.x, 0.228, buckle)
      neck.rotation.y = mix(neck.rotation.y, side * 0.117, buckle)
    }
    neck.rotation.x += 0.37 * tap
    neck.rotation.y = mix(neck.rotation.y, 0.47, tap)

    if (speaking) {
      const phrase = clamp(3 - clock)
      neck.rotation.x += 0.04 * phrase * Math.sin(5.5 * clock)
      neck.rotation.y = 0.045 * Math.sin(clock * 2.4)
      neck.rotation.z += 0.054 * Math.sin(clock * 2.8)
    }
    // Skis are fitted after the actor is created and stay with its pool.
    if (timing && index && !limbs[0].blade) {
      limbs[0].blade = root.getObjectByName('LeadSki')
      limbs[1].blade = root.getObjectByName('RearSki')
    }
    for (const { s, shoe, hand, thigh, calf, upper, fore, blade } of limbs) {
      const stride = Math.cos(t - 0.43) * s * moving
      const gesture =
        speaking && clock < 2.16 && s === (id % 2 ? -1 : 1)
          ? Math.sin(Math.PI * clamp((clock - 0.18) / 1.98)) ** 2
          : 0
      const foot = _foot.set(0.126 * s, 0, 0)
      let toe = 0.053 * s,
        toePitch = 0
      if (riding) {
        const binding = bindingSide[s < 0 ? 0 : 1]
        toe = binding.yaw
        foot.set(-binding.z, binding.y, binding.x)
      } else if (sit) {
        foot.set(-leadX * s, 0, 0.47)
        toe = boarding ? 0 : toe
        if (moving) {
          const key = ((((t * 6) / Math.PI + (s > 0 ? 0 : 6)) % 12) + 12) % 12
          foot.z += moving * footKey(walkCycle, key, 0)
          foot.y += moving * footKey(walkCycle, key, 1)
          toePitch = moving * footKey(walkCycle, key, 2)
        }
        if (deck) {
          if (s < 0) {
            foot.y = front.y
            toe = deck.rotation.y + Math.PI / 2 + front.yaw
          } else {
            foot.x += 0.038 * skate + 0.024 * recovery
            foot.z += 0.09 - 0.54 * reach
            foot.y = (1 - rise) * 0.039 + 0.136 * recovery
            toePitch = (1 - rise) * 0.152 + 0.32 * recovery
          }
        }
        if (chair && (!deck || s > 0)) toePitch = dangle(foot, s, deck, chair)
      } else if (ski) {
        toe = s * (0.023 - 0.018 * glideSpeed)
        foot.x = s * (0.141 + 0.022 * push)
        foot.y = 0.012 * push
        foot.z = s * (0.018 - 0.121 * edge + 0.021 * swing)
        if (parallel) {
          const reach = Math.max(0, s * grab)
          const tip = parallel.float
          foot.x = s * (0.157 + 0.035 * push + 0.062 * parallel.brake - 0.037 * tip)
          foot.z = s * (-0.113 * edge + 0.06 * tip) - 0.135 * reach
          foot.y = 0.04 + 0.032 * push + 0.084 * tip + 0.18 * reach
          toePitch = -0.18 * reach + 0.053 * tip * s
          toe = s * (0.018 - 0.017 * glideSpeed + 0.054 * tip)
        }
      } else if (walking) {
        const phase = ((((t * 6) / Math.PI + (s > 0 ? 0 : 6)) % 12) + 12) % 12
        const key = (i) => moving * mix(footKey(walkCycle, phase, i), footKey(jogCycle, phase, i), jog)
        foot.x -= s * 0.027 * moving
        foot.z = key(0) + (1 - moving) * (0.052 * s)
        foot.y = Math.max(0, key(1)) + foot.x * Math.tan(roll) - foot.z * Math.tan(pitch)
        toePitch = key(2) + pitch
        if (tuck) {
          foot.z = mix(foot.z, s * 0.15 - 0.026, tuck)
          foot.y = mix(foot.y, 0.127 - s * 0.056, tuck)
          toePitch = mix(toePitch, 0.226 - s * 0.14, tuck)
        }
      }
      if (skatingPose && s > 0) {
        if (deck) {
          foot.copy(skatingPose.foot)
          foot.y += (1 - rise) * 0.039 * (1 - free)
          toe = skatingPose.toe
          toePitch = skatingPose.pitch + (1 - rise) * 0.152 * (1 - free)
        } else {
          foot.lerp(skatingPose.foot, free)
          const clear = Math.sin(free * Math.PI)
          foot.y += 0.149 * clear
          foot.z += 0.071 * clear
          toe = mix(toe, skatingPose.toe, free)
          toePitch = mix(toePitch, skatingPose.pitch, free)
        }
      }
      shoe.position.copy(foot)
      shoe.rotation.set(
        toePitch,
        toe,
        ski ? (parallel ? 0.58 : 0.198) * edge : roll,
        skatingPose && s > 0 ? 'YXZ' : 'ZXY',
      )
      if (deck && s < 0) {
        shoe.rotation.copy(deck.rotation)
        shoe.rotateY(Math.PI / 2 + front.yaw)
      }
      if (blade) {
        // The boot sole is 41 mm above and 19 mm ahead of the ski pivot.
        // Pooled actors must also return to the neutral pose on the apron.
        blade.quaternion.copy(shoe.quaternion)
        blade.position.set(0, -0.041, -0.019).applyQuaternion(shoe.quaternion).add(foot)
      }
      const ankle = _ankle.set(0, 0.117, 0).applyQuaternion(shoe.quaternion).add(foot)
      const hip = _hip
        .set(s * 0.099, 0, 0)
        .applyQuaternion(hips.quaternion)
        .add(_hipOrigin.set(x, h, z))
      const toes = _toes.set(Math.sin(toe), 0, 1)
      if (parallel) toes.x -= 0.49 * edge
      if (chair) toes.x = mix(toes.x, s * 0.14, chair.seated)
      if (carve) toes.x += s * (0.22 * Math.max(0, sideLoad) + mix(0.19 * tuckBoard, 0.51, grip))
      if (skatingPose) {
        // Open the knees during the step so they clear as the rear boot
        // comes forward alongside the fixed foot.
        const outward = s * skatingPose.spread * (s < 0 ? 0.55 : 0.69)
        toes.lerp(_toesTarget.set(Math.sin(toe + outward), 0, Math.cos(toe + outward)), free)
      }
      const knee = bend(hip, ankle, toes, 0.434, 0.422, _knee)
      if (sit && !chair) knee.lerp(_tmpA.set(0.16 * s, 0.597, 0.408), clamp(1 - 4 * rise))
      connect(thigh, hip, knee)
      connect(calf, knee, ankle)
      if (skatingPose) {
        // Let the trouser seams turn with the pelvis as the boot swings
        // out, then unwind through the back of the stride.
        const { angle, out, kick, drive } = skatingPose
        const twist = free * (hips.rotation.y - angle) * (0.72 + 0.28 * out - 0.56 * kick * drive)
        thigh.rotateY(twist)
        calf.rotateY(twist)
      }

      const anchor = _anchor
        .set(s * 0.183, 0.409 + s * (riding ? 0.022 * edge : 0.009 * sway), 0)
        .applyQuaternion(torso.quaternion)
        .add(torso.position)
      const wrist = _wrist.copy(anchor)
      const pole = _pole.set(s * 0.45, -0.18, -1)
      let rest = 0
      const plant = ski ? clamp(s * (0.68 * swing - 0.85 * edge)) : 0
      if (riding) {
        if (s > 0) {
          // Open the trailing elbow to clear the rear knee in a deep tuck.
          wrist.x += 0.448 + 0.075 * load
          wrist.y += -0.29 - 0.119 * edge + 0.142 * load
          wrist.z += 0.187 + 0.023 * idle + 0.018 * load
          // Keep the elbow guide clear of the shoulder-to-wrist axis
          // throughout the tuck, including the start of an edge change.
          pole.set(0.87, -0.16, (carve ? 0.22 : 0.7) * load - 0.18)
        } else {
          const low = clamp(0.327 - edge * 0.49)
          wrist.x += -0.502 + 0.26 * low
          wrist.y += -0.237 - 0.3 * low
          wrist.z += -0.14 + 0.038 * idle - 0.139 * edge
          pole.set(-0.18, -0.24, -1)
        }
        if (carve) {
          // The forward hand leads a heel turn, the trailing hand drops
          // towards the snow on toes. Swap their roles when riding switch.
          const trail = s * lead
          const inside = trail * sideLoad
          const trailing = (1 + trail) / 2
          const reach = 0.42 + 0.021 * trail - 0.05 * inside + 0.036 * pressure - 0.035 * transfer * trail
          // In a tuck the trailing glove arcs up and over the bent knee.
          const arc = 0.18 + 0.21 * (1 - lead) * (1 - balance)
          const lift = load * (0.08 + arc * trailing) + 0.065 * brake * trailing
          const target = _target
            .set(
              s * reach,
              -0.335 + 0.02 * trail - 0.065 * inside + 0.046 * pressure + lift,
              0.035 + 0.171 * trail + 0.086 * sideLoad + 0.048 * brake + 0.021 * idle,
            )
            .add(anchor)
          wrist.lerp(target, balance).sub(anchor).clampLength(0, 0.59).add(anchor)
          pole.lerp(_tmpA.set(s * (0.72 - 0.17 * trail), -0.24, -0.64 + 0.13 * trail), balance)
          if (flight) {
            // Sweep out for takeoff and recovery, pulling in the arms to
            // rotate. The free arm rises to counterbalance a grab.
            const spread =
              0.48 - 0.14 * tuckBoard - 0.079 * Math.abs(spin) + 0.055 * Math.abs(save) + 0.138 * grip
            const sweep = 0.228 * wind - 0.135 * spin + 0.14 * save
            const stagger = 0.095 * wind - 0.045 * spin + 0.11 * save
            const raise =
              0.08 * coil +
              0.145 * tuckBoard +
              0.134 * absorb +
              0.28 * grip +
              0.13 * trailing * Math.abs(save)
            target.set(s * spread, -0.22 + s * stagger + raise, 0.081 + s * sweep + 0.09 * tuckBoard)
            wrist.lerp(target.clampLength(0, 0.59).add(anchor), flight)
            pole.lerp(target.set(s * 0.74, -0.044, -0.76), flight)
          }
        }
        // Frontside and backside grabs close on opposite edges.
        if (s * hold > 0) {
          const edgeTarget = _tmpA.set(s * 0.054, 0.182, s * 0.134)
          if (grip) grabEdge(s, grip, anchor, wrist, pole, edgeTarget)
          else wrist.lerp(edgeTarget, s * hold)
        }
      } else if (sit) {
        wrist.set(
          s * (0.18 + 0.116 * rise + 0.064 * crouch),
          0.794 + 0.083 * crouch,
          0.317 + 0.242 * rise + 0.246 * crouch,
        )
        if (index && s === (index % 2 ? 1 : -1)) {
          wrist.x += -0.082 * s * grab
          wrist.y += 0.367 * grab
          wrist.z += -0.052 * grab
        }
        wrist.x += s * slide * 0.073
        wrist.z += slide * 0.084 + s * (0.204 * reach - 0.079 * skate)
        wrist.z -= stride * 0.227
        wrist.y += 0.063 * stride * stride
        if (boarding) {
          // Keep the palms near the knees as passengers turn to one another.
          wrist.x += (1 - rise) * (shift * 0.19 + 0.018 * s * idle)
          wrist.z += (1 - rise) * (0.029 * Math.sin(0.85 * clock + s * index))
        }
        if (chair) rest = restGlove(wrist, pole, s, chair)
        if (utensil && s < 0) {
          const bite = clamp(grab)
          utensil.visible = !boarding && bite > 0.001
          if (utensil.visible) {
            wrist.set(-0.177 + 0.046 * bite, 0.902 + 0.199 * bite, 0.444 + 0.023 * bite)
            utensil.position.set(wrist.x + 0.078, wrist.y + 0.051 * bite, wrist.z + 0.076 - 0.041 * bite)
            const mouth = _utensilMouth
              .set(0, -0.082, 0.11)
              .applyQuaternion(neck.quaternion)
              .add(neck.position)
              .applyQuaternion(torso.quaternion)
              .add(torso.position)
            const destination = _utensilDest.set(0.01, 0.889, 0.786).lerp(mouth, bite)
            utensil.quaternion.setFromUnitVectors(_utensilUp, destination.sub(utensil.position).normalize())
          }
        }
      } else if (ski) {
        // Reach into a turn with one hand while the other trails.
        const drive = plant + 0.13 * swing * s
        wrist.x += s * (0.118 + 0.076 * push + 0.053 * drive)
        wrist.y += -0.331 + 0.107 * glideSpeed - 0.049 * drive
        wrist.z += 0.189 + 0.19 * drive - 0.096 * glideSpeed
        if (parallel) {
          const gather = Math.max(0, s * grab)
          wrist.x += s * (0.082 * parallel.float - 0.145 * compression)
          wrist.z += 0.122 * compression - 0.37 * poleDrive
          wrist.y += 0.15 * compression - 0.17 * poleDrive
          wrist.lerp(_tmpA.set(-s * 0.063, -0.024, 0.493).add(anchor), downhill)
          // Reach just ahead of the binding. On short hops the hand
          // approaches the ski only as far as the actual arm can extend.
          const target = _tmpA
            .set(s * 0.071, -0.014, 0.227)
            .applyQuaternion(shoe.quaternion)
            .add(shoe.position)
          wrist.lerp(target, gather).sub(anchor).clampLength(0, 0.594).add(anchor)
        }
        pole.set(0.61 * s, -0.39 - 0.64 * downhill, -1)
      } else {
        wrist.x += s * 0.091
        wrist.y += -0.589 + 0.051 * stride * stride + 0.176 * jog
        wrist.z += 0.083 - stride * (0.242 + 0.061 * jog) + 0.117 * jog
        if (tuck && s > 0) {
          wrist.x += 0.121 * tuck
          wrist.y += 0.245 * tuck
          wrist.z += 0.21 * tuck
        }
        if (gesture > 0) {
          wrist.lerp(_tmpA.set(s * 0.43, 1.231, 0.222), gesture)
          pole.lerp(_tmpA.set(s * 0.3, -0.87, -0.21), gesture)
        }
        if (carry && s < 0) {
          carry.position.set(-0.377, h - 0.311, 0.039 - 0.056 * stride)
          carry.rotation.set(-0.134 + 0.052 * stride, -0.172, Math.PI / 2, 'YXZ')
          if (skating?.cabin) {
            // Tip the nose up, then bring the board across the chest
            // for the narrow gondola. Stay alongside in the wider tram
            // where the next passenger is directly ahead.
            const lift = easePose(skating.cabin.t, -7.85, -6.21)
            const angle = skating.cabin.type === 'gondola' ? 1.29 : 0.31
            const turn = angle * easePose(skating.cabin.t, -6.64, -4.83)
            const reach = 0.377 - 0.018 * lift
            carry.rotation.x = mix(carry.rotation.x, -Math.PI / 2, lift)
            carry.rotation.y = turn - 0.172 * (1 - lift)
            carry.position.set(
              -reach * Math.cos(turn),
              mix(carry.position.y, 0.911 + 0.005 * stride, lift),
              reach * Math.sin(turn) + carry.position.z * (1 - lift),
            )
          }
          wrist.copy(palm).applyQuaternion(carry.quaternion).add(carry.position)
        }
      }
      if (skatingPose) {
        // Counter-swing the arms with the loose leg. Match the standing
        // queue wrist positions as the free foot is set beside the board.
        const { kick, drive, stand } = skatingPose
        const swing = kick * (1 - 2 * drive)
        const target = skatingPose
          .vector(
            s * (0.15 + 0.249 * swing),
            -0.457 + 0.121 * swing * swing,
            s * (0.257 - 0.048 * swing) + 0.021 * idle,
          )
          .add(anchor)
        target.lerp(skatingPose.point(-0.387, 0.794, 0.125 + s * 0.296), stand)
        wrist.lerp(target, free)
        pole.lerp(skatingPose.vector(0.81, -0.23, s * 0.54), free)
      }
      if (buckle) {
        if (s === side) {
          const binding = frontOnly ? front : rear
          const offset = frontOnly ? 2 : 0
          const ankle = frontOnly ? easePose(buckle, 0.86, 0.94) : easePose(loose, 0.118, 0.219)
          const latch = ratchet(true, straps?.[offset] ?? 0).lerp(
            ratchet(false, straps?.[offset + 1] ?? 0),
            ankle,
          )
          latch.x = s * (latch.x + 0.043)
          latch.y += 0.19
          latch.z -= 0.015
          latch.applyAxisAngle(_upAxis, binding.yaw)
          latch.x += -binding.z
          latch.y += binding.y
          latch.z += binding.x
          wrist.lerp(latch, frontOnly ? easePose(buckle, 0, 0.78) : buckle)
          pole.lerp(_tmpA.set(s, -0.1, 0.1), buckle)
        } else {
          wrist.lerp(_tmpA.set(knee.x + s * 0.062, knee.y + 0.187, knee.z + 0.026), buckle)
          pole.lerp(_tmpA.set(s, -0.04, -0.38), buckle)
        }
        wrist.sub(anchor).clampLength(0, 0.592).add(anchor)
      }
      if (tap && s > 0) {
        // Counter the guest's body scale so the pass always meets the reader.
        wrist.lerp(
          _tmpA.set(
            0.39 / frame.scale.x - 0.036,
            1.15 / frame.scale.y - 0.052,
            (sit ? 0.82 : 0.35) / frame.scale.z - 0.115,
          ),
          tap,
        )
        pole.lerp(_tmpA.set(0.47, -1, -0.18), tap)
      }
      const grasp =
        chair && s > 0 ? railPull(anchor, wrist, pole, chair) : tow && towGlove(s, tow, anchor, wrist, pole)
      const elbow = bend(anchor, wrist, pole, 0.321, 0.283, _elbow)
      if (sit && !chair)
        elbow.lerp(_tmpA.set(0.264 * s, 0.727 + 0.077 * grab, 0.105 + 0.104 * grab), clamp(1 - 4 * rise))
      connect(upper, anchor, elbow)
      connect(fore, elbow, wrist)
      // In seat space the limb endpoints have turned through a quarter
      // turn. Carry the same twist into the skinned sleeves and trouser legs.
      if (deck && free) {
        const qTurn = (free * Math.PI) / 2
        thigh.rotateY(qTurn)
        calf.rotateY(qTurn)
        upper.rotateY(qTurn)
        fore.rotateY(qTurn)
      }
      hand.position.copy(wrist)
      if (gesture) hand.rotation.set(-0.245 - 1.73 * gesture, 0.716 * gesture * s, s * 0.06, 'YXZ')
      else if (rest)
        hand.rotation.set(
          -1.346 - 0.15 * rest,
          s * mix(-0.654, -1.24, rest),
          s * mix(0.117, -0.065, rest),
          'XYZ',
        )
      else if (sit)
        hand.rotation.set(mix(-1.346 - 0.47 * grab, -0.231, rise), -0.654 * s * (1 - rise), 0.117 * s, 'XYZ')
      else if (ski) {
        // Solve for the trailing tip in the same inclined frame as the
        // skis. The planted tip touches the snow and clears it on release.
        const lift = (1 - easePose(plant, 0.04, 0.64)) * glideSpeed * (0.11 + 0.046 * flex)
        const poleLift = parallel ? 0.13 * compression + 0.13 * parallel.float + 0.438 * downhill : 0
        const dy = clamp(wrist.y + 0.036 - lift - poleLift, 0.06, poleLength - 0.021)
        const dx = s * (0.096 + 0.081 * plant + 0.133 * downhill)
        const dz = -Math.sqrt(Math.max(0, poleLength * poleLength - dx * dx - dy * dy))
        hand.quaternion.setFromUnitVectors(down, _tmpB.set(dx, -dy, dz).multiplyScalar(1 / poleLength))
      } else if (riding) {
        const grasp = grip && Math.max(0, s * hold)
        if (grasp)
          hand.rotation.set(
            mix(-0.254, 0.145, grasp),
            0.285 * s * (1 - grasp),
            s * mix(0.414, 0.12, grasp),
            'XYZ',
          )
        else hand.rotation.set(-0.254 + 0.174 * edge, 0.285 * s, s * 0.414, 'XYZ')
        if (follow) hand.quaternion.slerp(fore.quaternion, 0.76 * follow * (2 - follow) * (1 - grasp))
      } else hand.rotation.set(carry && s < 0 ? -0.036 : -0.245 + stride * 0.33 - 0.519 * jog, 0, 0.054 * s)
      if (skatingPose || buckle) {
        const neutral = (skatingPose?.angle ?? 0) + mix(-0.771, -Math.PI / 2, skatingPose?.stand ?? 0)
        hand.rotation.set(
          mix(mix(hand.rotation.x, -0.231, free), -0.095, buckle),
          mix(mix(hand.rotation.y, neutral, free), s > 0 ? rear.yaw : front.yaw, buckle),
          mix(mix(hand.rotation.z, s * 0.117, free), -0.095 * s, buckle),
          'YXZ',
        )
      }
      if (grasp) hand.quaternion.slerp(grasp.rotation, grasp.amount)
      if (carry && s < 0) {
        hand.quaternion.copy(carry.quaternion)
        hand.rotateOnAxis(boardNormal, -Math.PI / 2)
      }
      if (tap && s > 0)
        hand.rotation.set(
          mix(hand.rotation.x, -Math.PI / 2, tap),
          hand.rotation.y * (1 - tap),
          hand.rotation.z * (1 - tap),
        )
    }
    if (outerwear.visible) settle?.()
  }
  pose()
  lastTime = undefined
  return { root, pose, frame, torso, hips, limbs, helmet }
}

// Anchor the front binding to the same point as the planted boot. While
// settling, the snowboard swings across the chair and its tail drops.
function balanceBoard(m, drop = 1, time = 0) {
  const swing = 0.018 * Math.sin(1.73 * time)
  m.rotation.set((-0.178 + swing) * drop, (-0.82 + 2 * swing) * drop, 0, 'YXZ')
  m.position.set(leadX, front.y, 0.47).sub(_balFront.copy(front).applyQuaternion(m.quaternion))
}

function fittedBoard(parent, locked, detail, id = 0, variant = 0) {
  const b = new Batch()
  const print = kitPrint(id, variant)
  board(b, print)
  const m = bake(b, parent, detail ? shell : undefined)
  m.name = 'Snowboard'
  const bindings = new Batch()
  highbacks(bindings, locked, detail)
  const hardware = bake(bindings, m, detail ? shell : undefined)
  hardware.name = 'Bindings'
  if (locked === 2 && detail) {
    // Only the player's riding board needs moving straps. The four
    // independent arches share one draw with both footbeds and highbacks.
    const targets = [1, 0].flatMap((foot) =>
      ['toe', 'ankle'].map((strap) => {
        const open = new Batch()
        highbacks(open, locked, detail, strap, foot)
        return open.geom().attributes
      }),
    )
    for (const attr of ['position', 'normal'])
      hardware.geometry.morphAttributes[attr] = targets.map((target) => target[attr])
    hardware.updateMorphTargets()
  }
  attachEquipment(m, id % 2 ? 'freestyle' : 'board', print)
  return m
}

export function liftBoard(kit) {
  const m = fittedBoard(null, 1, true, kit?.deck)
  m.userData.liftBoard = true
  balanceBoard(m)
  return m
}
