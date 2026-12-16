// A deformation rig follows the finished IK pose. The same fit works on the
// player's clothing, guest suits and the lower resolution instanced guests.
import { Bone, Group, Matrix4, Quaternion, Skeleton } from 'three/webgpu'
import { V, clamp, mix } from './geometry.js'
import { centres } from './garment-centres.js'

// Bind landmarks match the IK lengths and sockets in people.js. The first
// two frames are the physical torso and pelvis. The rest only move cloth.
const rest = []
function pivot(name, x, y) {
  rest.push({ name, inverse: new Matrix4().makeTranslation(-x, -y, 0) })
  return rest.length - 1
}
const body = pivot('Torso', 0, 0.94)
const pelvis = pivot('Pelvis', 0, 0.919)
const spine = pivot('Spine', 0, 0.94)
const seat = pivot('Seat', 0, 0.94)
function side(s) {
  function joint(name, x, y) {
    return pivot(name + (s < 0 ? '.R' : '.L'), s * x, y)
  }
  return {
    hip: joint('Hip', 0.099, 0.94),
    thigh: joint('Thigh', 0.099, 0.94),
    knee: joint('Knee', 0.099, 0.506),
    shin: joint('Shin', 0.099, 0.506),
    shoulder: joint('Shoulder', 0.183, 1.349),
    upper: joint('UpperArm', 0.183, 1.349),
    elbow: joint('Elbow', 0.504, 1.349),
    fore: joint('Forearm', 0.504, 1.349),
    cuff: joint('Cuff', 0.504, 1.349),
  }
}
const right = side(-1),
  left = side(1)

function ease(x, from, to) {
  const t = clamp((x - from) / (to - from))
  return t * t * (3 - 2 * t)
}

// Split the influence at a flexion crease over three frames. The middle
// ring swings through half the joint angle so elbows remain round even
// when a pole or the chair bar brings the hand close to the chest.
function hinge(indices, weights, a, b, c, t) {
  const h = t * (1 - t)
  const middle = h * (2 + 2 * h)
  indices.push(a, b, c, 0)
  weights.push(1 - t - middle / 2, middle, t - middle / 2, 0)
}

// The centreline corrections shear the source surface by as much as 15°.
// Transform its normals by the inverse transpose of the same local shear,
// keeping Blender's smooth normals across UV splits and hard zipper seams.
function slope(x, from, to) {
  const t = clamp((x - from) / (to - from))
  return (6 * t * (1 - t)) / (to - from)
}

export function fitSuit({ position, normal }, style, indices, weights) {
  const [ay, az, ey, ez, cy, cz, kx, kz, bx, bz, elbowBand, kneeBand] = centres[style] ?? centres.shell
  const elbowRadius = elbowBand * 0.001
  const kneeRadius = kneeBand * 0.001
  const cuffStart = 0.504 + elbowRadius
  const n = V()
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      y = position.getY(i),
      z = position.getZ(i)
    const u = Math.abs(x),
      s = x < 0 ? -1 : 1
    const side = s < 0 ? right : left
    if (y >= 1.11) {
      // Move only the tube centres onto the T-pose axes. A sleeve can hang
      // 37 mm below the elbow and a trouser cuff 47 mm behind its boot.
      const sleeve = ease(u, 0.16, 0.315),
        above = ease(y, 1.11, 1.21)
      const lift = sleeve * above
      const upper = ease(u, 0.315, 0.504),
        fore = ease(u, 0.504, 0.753)
      const dy = 1.349 - 0.001 * mix(mix(ay, ey, upper), cy, fore)
      const dz = -0.001 * mix(mix(az, ez, upper), cz, fore)
      position.setXYZ(i, x, y + lift * dy, z + lift * dz)
      if (normal && lift) {
        n.fromBufferAttribute(normal, i)
        const along = slope(u, 0.16, 0.315) * above
        const rise = sleeve * slope(y, 1.11, 1.21)
        const bend = slope(u, 0.315, 0.504) * 0.001 * lift
        const wrist = slope(u, 0.504, 0.753) * 0.001 * lift
        n.y = (n.y - n.z * rise * dz) / (1 + rise * dy)
        n.x -=
          s *
          (n.y * (along * dy + bend * (ay - ey) + wrist * (ey - cy)) +
            n.z * (along * dz + bend * (az - ez) + wrist * (ez - cz)))
        n.normalize()
        normal.setXYZ(i, n.x, n.y, n.z)
      }
      if (u < 0.36) {
        const t = ease(u, 0.105, 0.34) * mix(ease(y, 1.11, 1.245), 1, ease(u, 0.18, 0.33))
        hinge(indices, weights, body, side.shoulder, side.upper, t)
      } else if (u < cuffStart) {
        hinge(indices, weights, side.upper, side.elbow, side.fore, ease(u, 0.504 - elbowRadius, cuffStart))
      } else {
        const twist = ease(u, cuffStart, 0.775)
        indices.push(side.fore, side.cuff, 0, 0)
        weights.push(1 - twist, twist, 0, 0)
      }
    } else if (y >= 0.92) {
      hinge(indices, weights, pelvis, spine, body, ease(y, 0.92, 1.11))
    } else {
      const legFit = ease(y, 0.805, 0.506),
        boot = ease(y, 0.506, 0.255)
      const dx = s * (0.099 - 0.001 * mix(kx, bx, boot))
      const dz = -0.001 * mix(kz, bz, boot)
      position.setXYZ(i, x + legFit * dx, y, z + legFit * dz)
      if (normal && legFit) {
        n.fromBufferAttribute(normal, i)
        const along = slope(y, 0.805, 0.506)
        const shin = slope(y, 0.506, 0.255) * 0.001 * legFit
        n.y -= n.x * (along * dx + s * shin * (kx - bx)) + n.z * (along * dz + shin * (kz - bz))
        n.normalize()
        normal.setXYZ(i, n.x, n.y, n.z)
      }
      if (y > 0.67) {
        // At the inseam both legs return to the pelvis. The inside of
        // the trousers must never jump to the opposite leg across X=0.
        const t = ease(y, 0.92, 0.76)
        const seam = ease(y, 0.67, 0.765) * clamp(1 - u / 0.13)
        const mid = t * (1 - t) * 1.1
        indices.push(pelvis, side.hip, side.thigh, seat)
        weights.push(
          1 - t - mid * 0.5,
          mid * (1 - seam),
          (t - mid * 0.5) * (1 - seam),
          (t + mid * 0.5) * seam,
        )
      } else
        hinge(
          indices,
          weights,
          side.thigh,
          side.knee,
          side.shin,
          ease(y, 0.506 + kneeRadius, 0.506 - kneeRadius),
        )
    }
  }
}

const origin = V(),
  a = V(),
  b = V(),
  c = V(),
  d = V()
const turn = new Quaternion()

const startRotation = new Matrix4(),
  endRotation = new Matrix4()

function half(bone, q, other, point, fill = 0) {
  bone.position.copy(point)
  bone.quaternion.slerpQuaternions(q, other, 0.5)
  bone.updateMatrix()
  if (!fill) return
  // At halfway the other two bones together contribute 3/8 of a ring.
  // Put the part lost to bending back into the middle 5/8. The component
  // along the bend axis cancels, preserving sleeve width in that direction.
  const m = bone.matrix.elements
  const a = startRotation.makeRotationFromQuaternion(q).elements
  const b = endRotation.makeRotationFromQuaternion(other).elements
  for (let i = 0; i < 11; i++) m[i] += fill * (m[i] - (a[i] + b[i]) * 0.5)
}

// Parallel transport the fabric from trunk to upper limb and once more
// around the bend. Solving each segment from world down separately spun
// the forearm as a skier lifted a hand or a guest brought food to the face.
function chain(first, second, upper, lower, joint, end, parent, s, hand, cuff) {
  if (hand) a.set(s, 0, 0)
  else a.set(0, -1, 0)
  a.applyQuaternion(parent)
  b.set(0, -1, 0).applyQuaternion(first.quaternion)
  c.set(0, -1, 0).applyQuaternion(second.quaternion)
  upper.position.copy(first.position)
  lower.position.copy(second.position)
  upper.quaternion.setFromUnitVectors(a, b).multiply(parent)
  lower.quaternion.setFromUnitVectors(b, c).multiply(upper.quaternion)
  if (hand) {
    upper.scale.x = first.scale.y / 0.321
    lower.scale.x = second.scale.y / 0.283
    // Signed projection of glove roll around the forearm. Its influence
    // fades when the wrist bends out of plane, without angle wrap at pi.
    const roll = c.dot(
      a
        .set(0, 0, 1)
        .applyQuaternion(lower.quaternion)
        .cross(d.set(0, 0, 1).applyQuaternion(hand.quaternion)),
    )
    cuff.position.copy(lower.position)
    cuff.scale.copy(lower.scale)
    cuff.quaternion.copy(lower.quaternion).premultiply(turn.setFromAxisAngle(c, roll * 0.7))
    lower.quaternion.premultiply(turn.setFromAxisAngle(c, roll * 0.24))
    upper.quaternion.premultiply(turn.setFromAxisAngle(b, roll * 0.09))
  } else {
    upper.scale.y = first.scale.y / 0.434
    lower.scale.y = second.scale.y / 0.422
  }
  upper.updateMatrix()
  lower.updateMatrix()
  if (hand) cuff.updateMatrix()
  half(joint, parent, upper.quaternion, upper.position, hand ? 0.18 : 0)
  half(end, upper.quaternion, lower.quaternion, lower.position, 0.5)
}

// Follow the local transforms after all animation overrides, including
// falls and picnics that change the IK pose after person.pose() returns.
// A cached guest can supply several baked garments from the same frame.
class SuitFrame extends Group {
  constructor({ torso, hips, limbs }) {
    super()
    this.visible = false
    this.torso = torso
    this.hips = hips
    this.limbs = limbs
    this.bones = rest.map(({ name }, i) => {
      if (i === body) return torso
      if (i === pelvis) return hips
      const bone = new Bone()
      bone.name = name
      bone.matrixAutoUpdate = false
      this.add(bone)
      return bone
    })
    this.sources = [torso, hips, ...limbs.flatMap((l) => [l.thigh, l.calf, l.upper, l.fore, l.hand])]
    this.previous = this.sources.map(() => new Matrix4())
    torso.parent.add(this)
    this.updateMatrixWorld(true)
  }

  updateMatrix() {
    const { torso, hips, limbs, bones, sources, previous } = this
    let dirty = false
    for (let i = 0; i < sources.length; i++) {
      const m = sources[i].matrix
      if (!m.equals(previous[i])) {
        previous[i].copy(m)
        dirty = true
      }
    }
    if (!dirty) return
    this.matrixWorldNeedsUpdate = true
    origin.copy(hips.position)
    origin.y += 0.021
    half(bones[spine], hips.quaternion, torso.quaternion, origin.lerp(torso.position, 0.5), 0.38)
    for (const { s, thigh, calf, upper, fore, hand } of limbs) {
      const j = s < 0 ? right : left
      chain(thigh, calf, bones[j.thigh], bones[j.shin], bones[j.hip], bones[j.knee], hips.quaternion, s)
      chain(
        upper,
        fore,
        bones[j.upper],
        bones[j.fore],
        bones[j.shoulder],
        bones[j.elbow],
        torso.quaternion,
        s,
        hand,
        bones[j.cuff],
      )
    }
    half(bones[seat], bones[right.thigh].quaternion, bones[left.thigh].quaternion, origin)
  }
}

const frames = new WeakMap()
export function suitSkeleton(rig) {
  let frame = frames.get(rig.torso)
  if (!frame) {
    frame = new SuitFrame(rig)
    frames.set(rig.torso, frame)
  }
  return new Skeleton(
    frame.bones,
    rest.map((p) => p.inverse),
  )
}
