import * as T from 'three/webgpu'
import { group, Batch, label, mesh, mix, solid } from './geometry.js'
import { approach, gateV, isChair, place, queueAt, release, smooth } from './lift-system.js'
import { unloadHeight } from './unload.js'

const ink = 0x18273a,
  steel = 0x8494a1,
  silver = 0xbfcbd1,
  white = 0xf5faff,
  orange = 0xff4d1a,
  red = 0xb21e1b
const redLamp = new T.MeshBasicMaterial({ color: 0xff2712 })
const greenLamp = new T.MeshBasicMaterial({ color: 0x41ffc4 })
const amberLamp = new T.MeshBasicMaterial({ color: 0xffb321 })
const signPlaneGeo = new T.PlaneGeometry(4.2, 0.62)
signPlaneGeo.userData.shared = true
const frontLampGeo = new T.BoxGeometry(0.173, 0.075, 0.035)
frontLampGeo.userData.shared = true
const topLampGeo = new T.BoxGeometry(0.21, 0.042, 0.36)
topLampGeo.userData.shared = true
let sharedArmGeo
function armGeometry() {
  if (sharedArmGeo) return sharedArmGeo
  const arm = new Batch()
  arm.box(white, -0.48, 0, 0, 0.96, 0.089, 0.066)
  for (let i = 0; i < 3; i++) arm.box(red, -0.22 - 0.29 * i, 0, 0, 0.17, 0.094, 0.071)
  arm.ball(ink, -0.048, 0, 0, 0.093, 0.095, 0.101)
  sharedArmGeo = arm.geom()
  sharedArmGeo.userData.shared = true
  return sharedArmGeo
}
const MAX_GATE_SIGNS = 24
const gateSignLRU = new Map()
function gateSignMaterial(text) {
  let mat = gateSignLRU.get(text)
  if (mat) {
    gateSignLRU.delete(text)
    gateSignLRU.set(text, mat)
    return mat
  }
  mat = label(text, '#13263b', '#fff9e2')
  gateSignLRU.set(text, mat)
  if (gateSignLRU.size > MAX_GATE_SIGNS) {
    const [oldKey, oldMat] = gateSignLRU.entries().next().value
    gateSignLRU.delete(oldKey)
    oldMat.map?.dispose()
    oldMat.dispose()
  }
  return mat
}

// The incoming lane has its own snow apron. Use the same cross sections
// for the surface under the skis and the visible bank down to the piste.
function exitRamp(b, st) {
  const datum = st.q.y
  const height = (u, v) => unloadHeight(st, u, v) - datum
  const columns = [-4.75, -4.39, -3.57, -2.55, -1.53, -0.71, -0.45]
  const vertices = [],
    indices = []
  const width = columns.length + 2
  // Bank the far edge into the snow beneath the incoming chair.
  for (let j = -1; j <= 24; j++) {
    const v = j < 0 ? 4.92 : 3.05 - j * 0.37
    for (let i = -1; i <= columns.length; i++) {
      const u = columns[i] ?? (i < 0 ? -4.98 : -0.24)
      const y = j < 0 || columns[i] === undefined ? st.ground(u, v) - datum - 0.18 : height(u, v)
      const n = vertices.length / 3
      vertices.push(u, y, v)
      if (j >= 0 && i >= 0) indices.push(n - width - 1, n - width, n, n - width - 1, n, n - 1)
    }
  }
  const ramp = new T.BufferGeometry()
  ramp.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  ramp.setIndex(indices)
  ramp.computeVertexNormals()
  b.add(ramp, 0xe3edf6)
  // The orange stripe marks the stand-up line. Leave the centre of
  // each lane bare and carry the two guide lines over the rounded lip.
  b.box(orange, -2.6, 0.008 + height(-2.6, 1.06), 1.06, 4.3, 0.014, 0.16)
  for (const u of [-4.61, -0.59]) {
    for (let j = 0; j < 12; j++) {
      const v = 1 - j * 0.5
      b.line(0x367cae, u, height(u, v), v, u, height(u, v - 0.5), v - 0.5, 0.034, 0.034, 6)
    }
  }
}

// One continuous surface from the fenced approach to the pickup line.
// A pair of strips share the edge along the inside of the queue. Only
// the narrow one extends downhill to reach a low reader on steep bases.
function boardingRamp(b, st, low, lip) {
  const split = st.rail - 2
  const rowsToFence = 20
  const step = (lip + 4.55) / rowsToFence
  const strip = (left, right, start, n) => {
    const positions = [],
      indices = []
    const rows = Math.round((lip - start) / step)
    for (let j = 0; j <= rows; j++) {
      const v = lip - j * step
      for (let i = 0; i <= n; i++) {
        const u = mix(left, right, i / n)
        const h = st.height(u, v) - st.q.y - 0.041
        const k = positions.length / 3
        positions.push(u, h, v)
        if (i && j) indices.push(k - n - 2, k - n - 1, k, k - n - 2, k, k - 1)
      }
    }
    const ramp = new T.BufferGeometry()
    ramp.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    ramp.setIndex(indices)
    ramp.computeVertexNormals()
    b.add(ramp, 0xe2ebf6)
    // Skirting on the outside and across the back closes every exposed
    // edge down to the survey surface, even on the high side of a turn.
    function skirt(a, c) {
      const floor = (i) => st.ground(positions[i], positions[i + 2]) - st.q.y - 0.28
      const k = b.p.length / 3
      for (const [i, bottom] of [
        [a, false],
        [c, false],
        [c, true],
        [a, true],
      ]) {
        b.p.push(positions[i], bottom ? floor(i) : positions[i + 1], positions[i + 2])
        b.n.push(Math.sign(positions[c + 2] - positions[a + 2]), 0, Math.sign(positions[a] - positions[c]))
        b.c.push(0.42, 0.49, 0.56)
      }
      b.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
    }
    const stride = (n + 1) * 3
    for (let j = 0; j < rows; j++) {
      const k = j * stride
      if (left === low || j >= rowsToFence) skirt(k, k + stride)
      if (left === split) skirt(k + 3 * n + stride, k + 3 * n)
    }
    for (let i = 0; i < n; i++) skirt(rows * stride + i * 3, rows * stride + i * 3 + 3)
  }
  strip(low, split, -4.55, 10)
  strip(split, st.rail + 2, st.rampStart - 0.24, 8)
  // A flush stripe ends at the actual boarding lanes, before the rail.
  const w = split - low
  b.box(orange, low + w / 2, -0.036, 1.81, w, 0.013, 0.21)
  if (isChair(st.l.type) || st.l.type === 'mixed_lift') skiMarks(b, st)
}

// A few shallow, broken grooves along the two outer skiers' paths. Fit
// each ribbon to the snow and soften its edges with vertex colour.
function skiMarks(b, st) {
  const l = st.l
  const type = l.citRoc || l.type === 'mixed_lift' ? 'six' : l.type
  const tint = new T.Color(0xe2ebf6)
  for (const lane of [-1, 1])
    for (const side of [-1, 1]) {
      for (let i = 0; i <= 34; i++) {
        const q = approach(st, { l, type }, lane, -7.35 + 0.14 * i)
        for (const j of [-1, 0, 1]) {
          const ski = place(q, side * 0.163 + 0.061 * j, 0.45)
          const [x, z] = st.local([ski.x, ski.z])
          const shade = j ? 1 : 0.83 + 0.07 * Math.sin(i * 0.51 + lane * side)
          const k = b.p.length / 3
          b.p.push(x, st.height(x, z) - st.q.y - 0.034, z)
          b.n.push(0, 1, 0)
          b.c.push(tint.r * shade, tint.g * shade, tint.b * (0.56 + 0.44 * shade))
          if (i && j > -1) b.i.push(k - 4, k - 1, k, k - 4, k, k - 3)
        }
      }
    }
}

// Everything uses the platform's local frame, including the reader the
// glove touches. Each portal can move on its own, even in a shared row.
export function gate(parent, st) {
  const { l, rail, center, yaw } = st
  const datum = st.q.y
  const y = (u, v) => st.height(u, v) - datum
  const root = group(parent, center[0], datum, center[1])
  root.rotation.y = yaw
  const b = new Batch()
  const arms = []
  function barrier(x, z, X, Z, n, net = false) {
    let prev
    for (let i = 0; i <= n; i++) {
      const u = mix(x, X, i / n),
        v = mix(z, Z, i / n),
        h = v > 3 ? st.ground(u, v) - datum + 0.06 : y(u, v)
      b.line(steel, u, h - 0.48, v, u, h + 1.11, v, 0.045)
        .line(orange, u, h - 0.24, v, u, h + 0.49, v, 0.087)
        .line(ink, u, h + 1.06, v, u, h + 1.15, v, 0.061)
      if (prev) {
        const [a, k, d] = prev
        for (const r of [0.48, 1]) b.line(r === 1 ? orange : steel, a, k + r, d, u, h + r, v, 0.028)
        if (net) {
          for (let j = 0; j < 9; j++) {
            const f = j / 9,
              g = (j + 1) / 9
            for (const s of [0, 1]) {
              const h0 = s ? 0.56 : 0.13
              b.line(
                orange,
                mix(a, u, f),
                mix(k, h, f) + h0,
                mix(d, v, f),
                mix(a, u, g),
                mix(k, h, g) + h0 + 0.409,
                mix(d, v, g),
                0.009,
                0.009,
                4,
              )
              b.line(
                orange,
                mix(a, u, g),
                mix(k, h, g) + h0,
                mix(d, v, g),
                mix(a, u, f),
                mix(k, h, f) + h0 + 0.409,
                mix(d, v, f),
                0.009,
                0.009,
                4,
              )
            }
          }
        }
      }
      prev = [u, h, v]
    }
  }
  const head = st.header - datum
  for (const side of [-1, 1]) {
    const x = rail + side * 2.02
    barrier(x, -16.3, x, gateV, 5)
    const h = y(x, gateV)
    b.box(ink, x, (head + h) / 2, gateV, 0.14, head - h + 0.52, 0.135)
    b.box(silver, x, h + 0.62, gateV, 0.22, 1.55, 0.2)
    for (let n = 0; n < 4; n++) b.box(red, x, h + 0.97 + n * 0.13, gateV, 0.23, 0.056, 0.21)
  }
  if (!l.surface) {
    const end = l.tram ? 3.62 : 5.27
    // Mark the low-clearance part of each track with boundary ropes.
    for (const box of st.blocks.slice(1, -2)) {
      const [u, v] = st.local(box),
        reach = v + box[3] * 0.5
      for (const side of l.tram ? [-1, 1] : [Math.sign(u)]) {
        const x = u + side * box[2] * 0.5
        barrier(x, 5.6, x, reach, Math.ceil((reach - 5.6) / 3.6))
      }
    }
    const openExit = isChair(l.type) || l.type === 'mixed_lift'
    if (openExit) exitRamp(b, st)
    barrier(openExit ? -0.36 : -end, -5.06, rail - 2.02, -5.06, openExit ? 3 : 5, true)
    barrier(-end, -5.06, -end, -1.34, 2)
    barrier(rail + 2.02, gateV, rail + 2.02, 2.85, 3)
    barrier(rail + 2.02, 2.85, end, 2.85, 2)
    // Packed snow rising to the pickup line. The loading apron terminates
    // at the edge of a cabin, leaving room for its undercarriage.
    const low = l.tram ? 1.65 : l.type === 'gondola' ? l.gauge + 1.36 : 0.53
    const high = rail + 2
    const width = high - low
    // Timber facing, galvanized edge angle and hazard chevrons at the
    // lip of the raised loading deck. Carry the skirting down to the DEM.
    const lip = 3.05
    for (let i = 0; i < 6; i++) {
      const w = width / 6,
        u = low + (i + 0.5) * w
      const depth = Math.max(0.68, datum - st.ground(u, lip) + 0.3)
      b.box(0x475367, u, -depth / 2 - 0.11, lip - 0.04, w + 0.005, depth, 0.113)
      for (let j = 0; j < depth - 0.2; j += 0.165)
        b.box(
          (i + Math.round(j * 6)) % 2 ? 0x825036 : 0x6b402c,
          u,
          -0.19 - j,
          lip + 0.042,
          w - 0.024,
          0.154,
          0.067,
        )
      b.box(steel, u - w * 0.5, -depth / 2 - 0.08, lip + 0.071, 0.06, depth, 0.052)
      b.box(ink, u, -0.181, lip + 0.09, w, 0.17, 0.049)
      for (let j = -1; j <= 1; j++)
        b.box(orange, u + j * w * 0.29, -0.181, lip + 0.123, 0.201, 0.158, 0.015, 0, 0, -0.29)
      b.box(silver, u, -0.082, lip + 0.056, w, 0.047, 0.147)
      b.box(white, u, -0.04, lip + 0.009, w, 0.047, 0.116)
    }
    boardingRamp(b, st, low, lip)
  }
  b.box(ink, rail, head, gateV, 4.37, 0.64, 0.235)
    .box(orange, rail, head - 0.33, gateV, 4.36, 0.052, 0.24)
    .box(white, rail, head + 0.352, gateV, 4.48, 0.086, 0.32)
  // The departing chair looks straight at the rear of the header.
  for (const side of [-1, 1]) {
    b.box(0x485c71, rail, head + side * 0.19, gateV + 0.13, 4.17, 0.043, 0.043)
    for (const inset of [0.76, 2.02])
      b.box(steel, rail + side * inset, head, gateV + 0.155, 0.094, 0.51, 0.049)
  }
  const signText = l.name.toUpperCase() + '   /   ' + (st.dir === 1 ? '↑' : '↓')
  const sign = mesh(signPlaneGeo, gateSignMaterial(signText), root, rail, head, gateV - 0.121)
  sign.rotation.y = Math.PI
  sign.castShadow = false
  const armGeo = armGeometry()
  for (const lane of [-1, 0, 1]) {
    const x = rail + lane * 1.23 + 0.512,
      h = y(x, gateV),
      z = gateV + ((lane && !l.tram) || isChair(l.type) || l.surface || l.type === 'mixed_lift' ? 0.82 : 0.35)
    b.box(ink, x, h + 0.54, z, 0.16, 1.33, 0.33)
      .box(silver, x, h + 0.47, z, 0.18, 1.02, 0.35)
      .box(orange, x, h + 1.105, z, 0.219, 0.417, 0.417)
      .box(ink, x, h + 1.15, z - 0.212, 0.203, 0.288, 0.024)
      .box(ink, x - 0.114, h + 1.15, z, 0.014, 0.198, 0.241)
      .ball(white, x - 0.124, h + 1.15, z, 0.006, 0.06, 0.06)
      .box(ink, x - 0.13, h + 1.15, z, 0.009, 0.081, 0.069)
      .box(ink, x, h + 1.34, z, 0.23, 0.047, 0.399)
      .box(steel, x, h + 0.74, z + 0.313, 0.181, 0.207, 0.253)
    const lamp = mesh(frontLampGeo, redLamp, root, x, h + 1.207, z - 0.239)
    const top = mesh(topLampGeo, redLamp, root, x, h + 1.386, z)
    lamp.castShadow = top.castShadow = false
    const armMesh = mesh(armGeo, solid, root, x, h + 0.74, z + 0.42)
    arms.push({ arm: armMesh, lamp, top, lane })
  }
  const body = b.bake(root)
  root.updateMatrixWorld(true)
  root.matrixAutoUpdate = false
  body.matrixAutoUpdate = false
  sign.matrixAutoUpdate = false
  for (const { lamp, top } of arms) {
    lamp.matrixAutoUpdate = false
    top.matrixAutoUpdate = false
  }
  return (clock, queue) => {
    const op = l.ops,
      now = clock.now
    const first = queueAt(st, now, clock.hour).first
    const r = op.departure(first - 1, st.dir, clock.hour)
    const elapsed = now - r.at + release
    for (const { lane, arm, lamp, top } of arms) {
      const player = !lane && queue?.st === st
      const scanned = player && queue.scanned
      const passed = lane && r.seats.some((g) => g.lane === lane)
      const t = lane ? elapsed : scanned ? now - queue.r.at + release : -1
      const open = passed || scanned ? smooth(0, 0.47, t) * (1 - smooth(1.63, 2.28, t)) : 0
      arm.rotation.y = open * 1.54
      lamp.material = top.material =
        open > 0.02 || (scanned && now - queue.tap > 0.31 && t < 1.65)
          ? greenLamp
          : clock.open
            ? amberLamp
            : redLamp
    }
  }
}
