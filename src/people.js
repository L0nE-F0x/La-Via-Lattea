import { Batch, group, V, clamp, mix } from './geometry.js'
import { portrait, expression } from './portraits.js'
import {
  steel,
  outfits,
  textile,
  shell,
  lens,
  bake,
  board,
  passCard,
  highbacks,
  frontBinding,
  jacket,
  drape,
  gloves,
  boots,
  limb,
} from './snowgear.js'

export { board }

const down = V(0, -1, 0),
  delta = V()
function connect(m, a, b) {
  m.position.copy(a)
  const axis = delta.subVectors(b, a)
  m.scale.y = axis.length()
  m.quaternion.setFromUnitVectors(down, axis.normalize())
}

// Two bone chain: keep the knee in the plane of the toes and the elbow
// outside the body. The endpoints (bindings, planted heel, hands) own contact.
function bend(start, end, pole, a, b) {
  const axis = end.clone().sub(start)
  const d = Math.max(0.01, axis.length())
  axis.multiplyScalar(1 / d)
  const u = (a * a - b * b + d * d) / (2 * d)
  pole.addScaledVector(axis, -axis.dot(pole)).normalize()
  return start
    .clone()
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

// Swing the carried board out in front before turning it underneath the
// leading boot. The long tail clears the shins while the rider crouches.
// Position and Euler angles are in the walker's frame, relative to the sole.
const placement = [
  [-0.377, 0.629, 0.039, -0.134, -0.172, Math.PI / 2],
  [-0.433, 0.607, 0.352, -0.152, -0.01, 1.362],
  [-0.432, 0.498, 0.667, -0.093, 0.144, 1.135],
  [-0.44, 0.363, 1.319, -0.027, -0.076, 0.867],
  [0.072, 0.132, 0.967, 0, -1.31, 0.406],
  [0.274, 0.017, 0.267, 0, -0.952, 0.054],
  [0.347, 0, -0.163, 0, -0.753, 0],
]
function putDown(m, f) {
  const n = placement.length,
    i = Math.floor(n * f)
  balanceBoard(m, 0)
  m.position.z -= 0.47
  if (i === n) return
  const a = placement[i]
  const b = placement[i + 1] || [m.position.x, 0, m.position.z, 0, m.rotation.y, 0]
  const k = (j) => mix(a[j], b[j], n * f - i)
  m.position.set(k(0), k(1), k(2))
  m.rotation.set(k(3), k(4), k(5), 'YXZ')
}

export function person(kind = 'board', index = 0, setting = '') {
  const riding = kind === 'board',
    walking = kind === 'walk',
    sit = kind === 'seat',
    ski = kind === 'ski',
    detail = index === 0
  const id = index % outfits.length
  const root = group(),
    frame = group(root),
    stance = group(frame),
    torso = group(stance),
    neck = group(torso, 0, 0.688, 0.03)
  // Shape variation lives under root so that small learners and lift
  // passengers can still be placed by the parent at a known seat height.
  if (!sit && index) {
    const height = [1, 0.964, 0.921, 1.027, 1.044, 0.955, 1, 0.979][id]
    frame.scale.set([1, 0.948, 0.89, 1.07, 1.01, 0.91, 1.08, 0.98][id], height, height)
  }
  if (riding) stance.rotation.y = Math.PI / 2
  const coat = outfits[id],
    pants = [0x293854, 0x194457, 0x173442, 0x3c344b, 0x194998, 0x472f45, 0x273e4a, 0x354764][id]
  const local = (walking || sit) && setting !== 'lift' && index !== 0
  const material = detail || local ? textile : undefined
  const piece = (b) => bake(b, stance, material)
  const hips = piece(new Batch().ball(pants, 0, 0, 0, 0.18, 0.125, 0.134))
  const parka = jacket(id, kind)
  const outerwear = bake(parka, torso, material),
    fitHem = parka.fitHem
  let express
  function head(hat, raised) {
    const node = group(neck)
    const { b, glass, zones } = portrait(id, hat, raised)
    const model = bake(b, node, detail || local ? (hat ? textile : shell) : undefined)
    // Keep the hat textured without applying the knit weave to skin.
    if (hat && model.material === textile) model.geometry.attributes.uv.array.fill(0.5, 0, 2 * zones.capStart)
    if (local && index) express = expression(model.geometry, zones)
    if (glass) bake(glass, node, lens)
    return node
  }
  const hat = !!index && ((sit && setting !== 'lift') || (walking && [2, 3, 5, 7].includes(id)))
  const helmet = head(hat, (walking && id !== 0) || (riding && id === 4))
  const bareHead = detail && sit ? head(true, true) : null
  const limbs = [-1, 1].map((s) => ({
    s,
    shoe: bake(boots(riding, ski, s, detail), stance, detail ? shell : undefined),
    hand: piece(gloves(s, detail || local, ski)),
    thigh: piece(limb(pants, true, false, detail, s)),
    calf: piece(limb(pants, false, false, detail, s)),
    upper: piece(limb(coat, true, true, detail || local, s)),
    fore: piece(limb(coat, false, true, detail || local, s)),
  }))
  const settle = detail ? drape(outerwear, torso, hips, limbs) : null
  let utensil, carry, pass
  if (sit && detail) {
    const f = new Batch()
    f.line(steel, 0, 0, -0.054, 0, 0, 0.168, 0.011, 0.006)
    f.box(0xd7e2ef, 0, 0, 0.182, 0.032, 0.009, 0.037)
    for (const i of [-1, 0, 1]) f.line(steel, i * 0.013, 0, 0.19, i * 0.013, 0.005, 0.237, 0.003)
    f.ball(0xdf983e, 0, 0.01, 0.215, 0.023, 0.019, 0.021)
    utensil = bake(f, stance, shell)
  }
  if (riding || (walking && detail)) {
    const deck = new Batch()
    board(deck)
    if (walking) {
      highbacks(deck)
      carry = bake(deck, stance, shell)
    } else bake(deck, frame, detail ? shell : undefined)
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
    footing = {},
    speaking = false,
    stand = 0,
    scan = 0,
    equip = 0,
  ) {
    express?.(clock, speaking)
    const rise = sit ? clamp(stand) : 0
    const crouch = rise ? Math.sin(Math.PI * rise) : 0
    const deck = sit && root.children.find((m) => m.userData.liftBoard && m.visible)
    const boarding = lift || rise > 0 || !!deck
    const tap = walking || rise ? clamp(scan) : 0
    const place = carry ? clamp(equip) : 0
    const descend = easePose(place, 0.005, 0.458) * (1 - easePose(place, 0.63, 1))
    const turnBack = rise * (index ? easePose(clock, -2.4, -1.1) : 1)
    const dt = clock - lastTime
    if (deck) {
      // The bench moves off a short platform before the tail can swing down.
      clearance = rise > 0 ? -1.25 : dt > 0 ? Math.min(1, clearance + dt / 0.65) : clearance
      balanceBoard(deck, easePose(clearance, 0, 1), clock)
    }
    if (tap && !pass) pass = bake(passCard(), limbs[1].hand, shell)
    if (pass) {
      pass.visible = tap > 0.01
      pass.scale.setScalar(clamp(tap * 4))
    }
    lastTime = clock
    hold = riding && dt > 0 && dt < 0.35 ? mix(hold, grab, 1 - Math.exp(-dt * 19)) : grab
    const edge = clamp(turn / 0.7, -1, 1),
      push = Math.abs(edge),
      speed = clamp(pace)
    const moving =
      (walking ? 1 - easePose(place, 0, 0.23) : rise && !deck ? easePose(rise, 0.67, 1) : 0) *
      clamp((pace - 0.11) / 0.26)
    const jog = walking ? clamp((pace - 0.4) / 0.6) * (1 - easePose(place, 0, 0.23)) : 0
    const sway = Math.sin(t - 0.41) * moving
    const idle = Math.cos(clock * 1.83 + index * 3.17)
    const breathe = idle * 0.005
    const load = clamp(compression + 0.58 * Math.abs(hold))
    const shift = Math.sin(clock * 0.73 + index) * 0.112
    const weight = 0.026 * Math.sin(clock * 0.97 + index)
    const look = 0.24 * Math.sin(clock * 0.86 + index)
    const stepWave = Math.cos(2 * t - 0.36)
    const bob = moving * mix(-0.013 * stepWave, -0.042 * Math.cos(2 * t - 1.34), jog)
    const pitch = (footing.pitch || 0) * (1 - place),
      roll = (footing.roll || 0) * (1 - place)
    let h = 0.94 + bob - jog * 0.038 - Math.abs(Math.sin(pitch)) * 0.166,
      x = 0.023 * sway,
      z = -0.018
    let lean = 0.06 + 0.14 * jog - 0.24 * pitch,
      yaw = 0.109 * Math.cos(t - 0.36) * moving,
      bank = turn * 0.12 - 0.036 * sway
    if (riding) {
      // Sideways on the board. The front (-X) boot points at the
      // saffron tip (+Z in the travel frame). Rotate about the loaded edge.
      const angle = edge * (0.218 + 0.284 * speed)
      frame.rotation.z = angle
      frame.position.y = 0.135 * Math.abs(Math.sin(angle))
      h =
        0.833 -
        speed * 0.081 -
        push * 0.108 -
        load * (0.099 + 0.022 * Math.abs(hold)) -
        Math.abs(slip) * 0.032
      x = -0.023 - 0.021 * speed + 0.043 * load + 0.047 * edge
      z = -0.125 - 0.068 * speed - 0.036 * push - 0.075 * load
      lean = 0.265 + 0.178 * speed + 0.087 * push + 0.335 * load + 0.08 * Math.abs(hold)
      yaw = -0.848 - 0.037 * edge + 0.166 * hold - 0.144 * slip
      bank = 0.009 - 0.262 * edge - 0.118 * hold
    } else if (sit) {
      // Keep both boots under the load line. The pelvis goes back first,
      // with the chest coming forward to balance until the seat takes weight.
      x = -0.022 * rise
      h = mix(0.617, 0.945, rise) + 0.014 * crouch + bob
      z = mix(-0.042, 0.425, rise) + 0.036 * crouch
      lean = boarding ? 0.071 + 0.05 * rise + 0.43 * crouch : 0.191 + 0.094 * grab
      yaw = shift + 0.245 * turnBack * (1 - tap)
      bank = weight
      if (bareHead) {
        bareHead.visible = !boarding
        helmet.visible = boarding
      }
      fitHem?.(outerwear, rise)
    } else if (ski) {
      h = 0.775 - push * 0.098 + 0.027 * idle
      x = -edge * 0.128
      z = -0.092
      lean = 0.361 + 0.125 * push
      yaw = -edge * 0.178
      bank = 0.24 * edge
    }
    if (place) {
      const riseUp = easePose(place, 0.69, 1)
      x = mix(x, -0.022, place) - 0.086 * descend
      z = mix(z, -0.045, place) - 0.072 * descend
      h = mix(h, 0.945, place) - 0.316 * descend
      lean = mix(lean, 0.121, place) + 0.942 * descend
      yaw = mix(yaw, 0.245 + shift, riseUp) + (place - 0.34) * 0.73 * descend
      bank = mix(bank, weight, riseUp) - 0.087 * descend
      putDown(carry, place)
    }
    yaw += 0.161 * tap
    bank -= 0.061 * tap
    hips.position.set(x, h - 0.021, z)
    hips.rotation.y = walking ? -yaw * 0.63 * (1 - place) : 0
    torso.position.set(x, h + breathe, z)
    torso.rotation.set(lean, yaw, bank, 'YXZ')
    const glance = Math.sin(clock * (0.54 + 0.029 * index) + index) * (0.2 - 0.125 * moving)
    neck.rotation.set(
      -lean * 0.83 + 0.022 * idle,
      riding ? -0.647 - 0.111 * edge - 0.162 * slip : sit ? look - yaw + 1.07 * turnBack : glance - yaw,
      -0.67 * bank + (riding ? 0.132 * edge : 0),
      'XYZ',
    )
    if (place) {
      neck.rotation.x += 0.58 * descend
      neck.rotation.y = mix(neck.rotation.y, look - yaw + 1.07, easePose(place, 0.69, 1))
    }
    neck.rotation.x += 0.37 * tap
    neck.rotation.y = mix(neck.rotation.y, 0.47, tap)

    if (speaking) {
      const phrase = clamp(3 - clock)
      neck.rotation.x += 0.04 * phrase * Math.sin(5.5 * clock)
      neck.rotation.y = 0.045 * Math.sin(clock * 2.4)
      neck.rotation.z += 0.054 * Math.sin(clock * 2.8)
    }
    for (const { s, shoe, hand, thigh, calf, upper, fore } of limbs) {
      const stride = Math.cos(t - 0.43) * s * moving
      const gesture =
        speaking && clock < 2.16 && s === (id % 2 ? -1 : 1)
          ? Math.sin(Math.PI * clamp((clock - 0.18) / 1.98)) ** 2
          : 0
      let foot = V(0.126 * s, 0, 0),
        toe = 0.053 * s,
        toePitch = 0
      if (riding) {
        toe = s < 0 ? frontBinding : 0.187
        foot.set(0.292 * s, 0.035, -0.034)
      } else if (sit) {
        foot.set(0.163 * s, 0, 0.47)
        toe = boarding ? 0 : toe
        if (moving) {
          const key = ((((t * 6) / Math.PI + (s > 0 ? 0 : 6)) % 12) + 12) % 12
          foot.z += moving * footKey(walkCycle, key, 0)
          foot.y += moving * footKey(walkCycle, key, 1)
          toePitch = moving * footKey(walkCycle, key, 2)
        }
        if (deck) {
          if (s > 0) {
            foot.y = 0.073
            toe = deck.rotation.y + Math.PI / 2 + frontBinding
          } else {
            foot.z -= 0.125
            foot.y = (1 - rise) * 0.039
            toePitch = (1 - rise) * 0.152
          }
        }
      } else if (walking) {
        const phase = ((((t * 6) / Math.PI + (s > 0 ? 0 : 6)) % 12) + 12) % 12
        const key = (i) => moving * mix(footKey(walkCycle, phase, i), footKey(jogCycle, phase, i), jog)
        foot.x -= s * 0.027 * moving
        foot.z = key(0) + (1 - moving) * (0.052 * s)
        foot.y = Math.max(0, key(1)) + foot.x * Math.tan(roll) - foot.z * Math.tan(pitch)
        toePitch = key(2) + pitch
        if (place) {
          const bind = easePose(place, 0.535, 0.979)
          foot.x = mix(foot.x, 0.163 * s, easePose(place, 0, 0.58))
          foot.z = mix(foot.z, s > 0 ? 0 : -0.125, easePose(place, 0, 0.68))
          foot.y = mix(foot.y, 0, easePose(place, 0, 0.37))
          toePitch *= 1 - easePose(place, 0, 0.37)
          toe = mix(toe, s > 0 ? Math.PI / 2 - 0.74 + frontBinding : 0, bind)
          if (s > 0) foot.y += 0.073 * bind + 0.222 * Math.sin(Math.PI * bind)
        }
      }
      shoe.position.copy(foot)
      shoe.rotation.set(toePitch, toe, roll, 'ZXY')
      if (deck && s > 0) {
        shoe.rotation.copy(deck.rotation)
        shoe.rotateY(Math.PI / 2 + frontBinding)
      }
      const ankle = V(0, 0.117, 0).applyQuaternion(shoe.quaternion).add(foot)
      const hip = V(s * 0.099, 0, 0)
        .applyQuaternion(hips.quaternion)
        .add(V(x, h, z))
      const knee = bend(hip, ankle, V(Math.sin(toe), 0, 1), 0.434, 0.422)
      if (sit) knee.lerp(V(0.16 * s, 0.597, 0.408), clamp(1 - 4 * rise))
      connect(thigh, hip, knee)
      connect(calf, knee, ankle)

      const anchor = V(s * 0.193, 0.413, 0)
        .applyQuaternion(torso.quaternion)
        .add(torso.position)
      const wrist = anchor.clone()
      const pole = V(s * 0.45, -0.18, -1)
      if (riding) {
        if (s > 0) {
          // Open the trailing elbow to clear the rear knee in a deep tuck.
          wrist.add(
            V(
              0.422 + 0.104 * load,
              -0.337 - 0.035 * edge + 0.184 * load,
              0.187 + 0.023 * idle + 0.018 * load,
            ),
          )
          pole.set(0.87, -0.16, 0.7 * load - 0.18)
        } else {
          const low = clamp(0.392 - edge * 0.36)
          wrist.add(V(-0.473 + 0.237 * low, -0.278 - 0.263 * low, -0.14 + 0.038 * idle - 0.139 * edge))
          pole.set(-0.18, -0.24, -1)
        }
        // Frontside and backside grabs close on opposite edges.
        wrist.lerp(V(s * 0.054, 0.182, s * 0.134), Math.max(0, s * hold))
      } else if (sit) {
        wrist.set(
          s * (0.18 + 0.116 * rise + 0.064 * crouch),
          0.794 + 0.083 * crouch,
          0.317 + 0.242 * rise + 0.246 * crouch,
        )
        if (index && s === (index % 2 ? 1 : -1)) wrist.add(V(-0.082 * s * grab, 0.367 * grab, -0.052 * grab))
        wrist.z -= stride * 0.227
        wrist.y += 0.063 * stride * stride
        if (boarding) {
          // Keep the palms near the knees as passengers turn to one another.
          wrist.x += (1 - rise) * (shift * 0.19 + 0.018 * s * idle)
          wrist.z += (1 - rise) * (0.029 * Math.sin(0.85 * clock + s * index))
        }
        if (utensil && s < 0) {
          const bite = clamp(grab)
          utensil.visible = !boarding && bite > 0.001
          if (utensil.visible) {
            wrist.set(-0.177 + 0.046 * bite, 0.902 + 0.199 * bite, 0.444 + 0.023 * bite)
            utensil.position.copy(wrist).add(V(0.078, 0.051 * bite, 0.076 - 0.041 * bite))
            const mouth = V(0, -0.082, 0.11)
              .applyQuaternion(neck.quaternion)
              .add(neck.position)
              .applyQuaternion(torso.quaternion)
              .add(torso.position)
            const destination = V(0.01, 0.889, 0.786).lerp(mouth, bite)
            utensil.quaternion.setFromUnitVectors(V(0, 0, 1), destination.sub(utensil.position).normalize())
          }
        }
      } else if (ski) {
        wrist.add(V(s * 0.189, -0.365, 0.295))
      } else {
        wrist.add(
          V(
            s * 0.091,
            -0.589 + 0.051 * stride * stride + 0.176 * jog,
            0.083 - stride * (0.242 + 0.061 * jog) + 0.117 * jog,
          ),
        )
        if (gesture > 0) {
          wrist.lerp(V(s * 0.43, 1.231, 0.222), gesture)
          pole.lerp(V(s * 0.3, -0.87, -0.21), gesture)
        }
        if (carry && s < 0) {
          wrist.set(-0.346, h - 0.11, 0.039 - 0.056 * stride)
          if (!place) {
            carry.position.set(-0.377, wrist.y - 0.201, wrist.z)
            carry.rotation.set(-0.134 + 0.052 * stride, -0.172, Math.PI / 2, 'YXZ')
          } else {
            wrist
              .set(0.201, -0.031, -0.594 * easePose(place, 0.155, 0.448))
              .applyQuaternion(carry.quaternion)
              .add(carry.position)
            wrist.lerp(V(-0.276, 0.47, 0.311), easePose(place, 0.42, 0.625))
            wrist.lerp(V(-0.296, 0.794, 0.089), easePose(place, 0.65, 1))
            delta.subVectors(wrist, anchor).clampLength(0.07, 0.614)
            wrist.copy(anchor).add(delta)
          }
        } else if (place) {
          wrist.lerp(V(0.296, 0.794, 0.089), place)
          wrist.add(V(0.181 * descend, 0.125 * descend, -0.21 * descend))
        }
      }
      if (tap && s > 0) {
        // Counter the guest's body scale so the pass always meets the reader.
        wrist.lerp(
          V(
            0.39 / frame.scale.x - 0.036,
            1.15 / frame.scale.y - 0.052,
            (sit ? 0.82 : 0.35) / frame.scale.z - 0.115,
          ),
          tap,
        )
        pole.lerp(V(0.47, -1, -0.18), tap)
      }
      const elbow = bend(anchor, wrist, pole, 0.321, 0.283)
      if (sit) elbow.lerp(V(0.264 * s, 0.727 + 0.077 * grab, 0.105 + 0.104 * grab), clamp(1 - 4 * rise))
      connect(upper, anchor, elbow)
      connect(fore, elbow, wrist)
      hand.position.copy(wrist)
      if (gesture) hand.rotation.set(-0.245 - 1.73 * gesture, 0.716 * gesture * s, s * 0.06, 'YXZ')
      else if (sit)
        hand.rotation.set(mix(-1.346 - 0.47 * grab, -0.231, rise), -0.654 * s * (1 - rise), 0.117 * s)
      else if (ski) hand.rotation.set(0.018, 0, s * 0.104)
      else if (riding) hand.rotation.set(-0.254 + 0.174 * edge, 0.285 * s, s * 0.414)
      else hand.rotation.set(carry && s < 0 ? -0.036 : -0.245 + stride * 0.33 - 0.519 * jog, 0, 0.054 * s)
      if (tap && s > 0)
        hand.rotation.set(
          mix(hand.rotation.x, -Math.PI / 2, tap),
          hand.rotation.y * (1 - tap),
          hand.rotation.z * (1 - tap),
        )
    }
    settle?.()
  }
  pose()
  lastTime = undefined
  return { root, pose }
}

// Anchor the front binding to the same point as the planted boot. While
// settling, the snowboard swings across the chair and its tail drops.
function balanceBoard(m, drop = 1, time = 0) {
  const swing = 0.018 * Math.sin(1.73 * time)
  m.rotation.set((-0.178 + swing) * drop, mix(-0.74, -1.04 + 2 * swing, drop), 0, 'YXZ')
  m.position.set(0.163, 0.073, 0.47).sub(V(0, 0.073, 0.298).applyQuaternion(m.quaternion))
}

export function liftBoard() {
  const b = new Batch()
  board(b)
  highbacks(b, true)
  const m = bake(b, null, shell)
  m.userData.liftBoard = true
  balanceBoard(m)
  return m
}
