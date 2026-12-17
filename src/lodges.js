import { facade, facades } from './facades.js'
import * as T from 'three/webgpu'
import { Batch, mesh, random } from './geometry.js'
import { sheet } from './craft.js'
import { lodgeMaterial, rows } from './village-material.js'

const wood = 0x623b2a,
  timber = 0x895231,
  white = 0xf6faff,
  iron = 0x3c3c3e
const stone = 0x9e9384,
  dark = 0x412b23,
  honey = 0xac784b
const plaster = [0xf8f0df, 0xecc7a4, 0xfffcf2, 0xfff6ee, 0xe8b17d, 0xd9ccc2, 0xfff4dc]
const stain = [0x865638, 0x683f2c, 0x75523e, 0x754731, 0x643f2c]
const basementTint = {
  cabin: 0xa3a09b,
  chalet: 0xb1aba1,
  lodge: 0xb4aea5,
  hotel: 0xafa9a0,
}

// Match which walls carry windows on each near GLB so far and loading
// fallbacks do not extinguish lit windows on solid stone or timber sides.
export function buildingWindowFace(key, faceAngle, modelYaw) {
  if (!key || key === 'hotel') return true
  const delta = Math.abs(Math.atan2(Math.sin(faceAngle - modelYaw), Math.cos(faceAngle - modelYaw)))
  if (key === 'cabin') return delta < 2.5
  return delta < 0.5
}

export class Buildings extends Batch {
  uv = []
  cuts = []
  // Measure each box face in the axes it was made in. Running the long
  // grain along the edge also works on a tilted roof or a rotated house.
  box(c, x, y, z, w, h, d, ...angles) {
    const start = this.p.length / 3
    while (this.cuts.length < start * 4) this.cuts.push(0, 0, 0, 0)
    super.box(c, x, y, z, w, h, d, ...angles)
    for (const [a, b] of [
      [d, h],
      [w, d],
      [w, h],
    ]) {
      for (let side = 0; side < 2; side++) {
        for (let i = 0; i < 4; i++) {
          const u = i % 2 ? a : 0,
            v = i < 2 ? b : 0
          if (a >= b) this.cuts.push(u, v, a, b)
          else this.cuts.push(v, u, b, a)
        }
      }
    }
    return this
  }
  // Negative V keeps a solid part out of the repeating facade texture.
  // Two more values distinguish actual panes and recessed lamps.
  tag(start, v, value) {
    this.fillUV()
    for (let k = start * 2; k < this.uv.length; k += 2) {
      this.uv[k] = value
      this.uv[k + 1] = v
    }
  }
  // Solid joinery and roofs share a draw with the painted wall strips.
  fillUV() {
    const n = (this.p.length / 3) * 2
    while (this.uv.length < n) this.uv.push(0, -1)
  }
  geom() {
    this.fillUV()
    const g = super.geom()
    g.setAttribute('facade', new T.Float32BufferAttribute(this.uv, 2))
    const cuts = new Float32Array(g.attributes.position.count * 4)
    cuts.set(this.cuts)
    g.setAttribute('cut', new T.BufferAttribute(cuts, 4))
    return g
  }
}

export function frame(b, X, Y, Z, angle) {
  const a = Math.cos(angle),
    s = Math.sin(angle)
  function box(c, u, h, v, w, t, d, roll = 0, pitch = 0) {
    b.box(c, X + a * u + s * v, Y + h, Z - s * u + a * v, w, t, d, pitch, angle, roll)
  }
  // The same wall panel from either distance. The variation offset is
  // anchored to this building, including as tiles are streamed in and out.
  function panel(color, v, w, base, height, row, count, offset) {
    b.fillUV()
    const tint = new T.Color(color),
      k = b.p.length / 3
    const corner = (u, h, x, y) => {
      b.p.push(X + a * u + s * v, Y + h, Z - s * u + a * v)
      b.n.push(s, 0, a)
      b.c.push(tint.r, tint.g, tint.b)
      if (row === undefined) b.uv.push(0, -1)
      else b.uv.push((x + offset) / 8, 1 - (row + y) / 8)
    }
    corner(-w / 2, base, 0, 0.987)
    corner(w / 2, base, count, 0.987)
    if (row === undefined) {
      corner(0, base + height)
      b.i.push(k, k + 1, k + 2)
      return
    }
    corner(w / 2, base + height, count, 0.013)
    corner(-w / 2, base + height, 0, 0.013)
    b.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  // Unwindowed wall quad with facade UV (0, -1) so solid timber and plaster
  // sides stay strictly unlit at night.
  function quad(color, v, w, base, height) {
    b.fillUV()
    const tint = new T.Color(color),
      k = b.p.length / 3
    const corner = (u, h) => {
      b.p.push(X + a * u + s * v, Y + h, Z - s * u + a * v)
      b.n.push(s, 0, a)
      b.c.push(tint.r, tint.g, tint.b)
      b.uv.push(0, -1)
    }
    corner(-w / 2, base)
    corner(w / 2, base)
    corner(w / 2, base + height)
    corner(-w / 2, base + height)
    b.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  return { box, panel, quad }
}

function balcony(box, shade, y, v, w, n, lofty) {
  const length = w - 0.42
  box(dark, 0, y - 0.094, v + 0.44, length, 0.221, 1.176)
  box(white, 0, y + 0.035, v + 0.482, length, 0.076, 1.116)
  box(shade, 0, y + 0.962, v + 1.01, length, 0.142, 0.113)
  box(white, 0, y + 1.059, v + 1.01, length + 0.05, 0.082, 0.159)
  for (const u of [-length / 2, length / 2]) {
    box(shade, u, y + 0.965, v + 0.492, 0.107, 0.14, 1.068)
    box(white, u, y + 1.052, v + 0.492, 0.14, 0.055, 1.078)
    box(shade, u, y + 0.484, v + 0.449, 0.11, 0.921, 0.116)
  }
  const posts = lofty ? n * 5 : n * 8
  for (let k = 0; k <= posts; k++) {
    const u = length * (k / posts - 0.5)
    box(k % 2 ? shade : wood, u, y + 0.46, v + 1, k % 2 ? 0.112 : 0.159, 1.05, 0.116)
  }
  if (!lofty) {
    box(timber, 0, y + 0.27, v + 1.037, length, 0.092, 0.112)
    for (let k = 0; k <= n; k++) {
      const u = length * (k / n - 0.5)
      box(wood, u, y - 0.259, v + 0.487, 0.191, 0.185, 1.314)
      box(shade, u, y - 0.49, v + 0.303, 0.17, 0.203, 0.961, 0, -0.755)
    }
  }
}

function walls(face, w, d, f, seed, k, tint, shade, lofty, detail, guide, faceAngle) {
  const { panel, box, quad } = face,
    v = d / 2
  const n = Math.max(1, Math.round(w / (lofty ? 3.34 : 3.729))),
    step = w / n
  const key = guide?.key
  const windowed = !key || buildingWindowFace(key, faceAngle, guide.yaw)
  const balconySide = k % 2 === 1 || (!lofty && seed % 3 !== 0)
  if (guide?.basement !== false)
    panel(basementTint[key] ?? 0xc3b49f, v, w, -6.24, 6.24, rows.basement, n, seed % 8)
  for (let i = 0; i < f; i++) {
    const y = i * 3.12
    const offset = (seed + k + i * 3) % 8
    if (!windowed) {
      if (i === 0 || key === 'cabin') {
        panel(basementTint[key] ?? 0xb5aea4, v, w, y, 3.12, rows.basement, n, offset)
      } else {
        quad(key === 'chalet' ? wood : 0xdcd1c1, v, w, y, 3.12)
      }
      continue
    }
    const terrace = i > 0 && balconySide
    const clad = i === f - 1 && f > 1
    let type = seed % 3 ? rows.shutters : rows.plaster
    if (terrace) type = rows.balcony
    if (lofty && seed % 4) type = rows.hotel
    if (clad) type = seed % 2 ? rows.wood : rows.attic
    if (i === 0) type = rows.stone
    let wallTint = i === 0 || clad ? 0xffffff : tint
    if (key === 'hotel') {
      type = i === 0 ? rows.stone : rows.hotel
      wallTint = i === 0 ? 0xdad5cc : 0xdcc098
    } else if (key === 'lodge') {
      type = i === 0 ? rows.stone : i < f - 1 ? rows.balcony : rows.shutters
      wallTint = i === 0 ? 0xe0dbd2 : 0xe8ded0
    } else if (key === 'chalet') {
      type = i === 0 ? rows.stone : rows.wood
      wallTint = 0xffffff
    } else if (key === 'cabin') {
      type = i === 0 ? rows.stone : rows.shutters
      wallTint = i === 0 ? 0xc2beb8 : 0xb8b3ab
    }
    panel(wallTint, v, w, y, 3.12, type, n, offset)
    if (!detail) continue
    if (terrace) balcony(box, shade, y + 0.067, v, w, n, lofty)
    else if (i) box(shade, 0, y, v + 0.03, w + 0.108, 0.156, 0.148)
    for (let j = 0; j < n; j++) {
      const u = (j + 0.5) * step - w / 2
      if (!i && k % 2 === 1 && j === Math.floor(n / 2)) {
        // Recessed doorway and a cantilevered snow hood.
        box(dark, u, 1.223, v + 0.041, step * 0.771, 2.622, 0.11)
        box(shade, u, 1.172, v + 0.11, step * 0.663, 2.345, 0.112)
        for (const side of [-1, 1]) {
          box(0x354251, u + side * step * 0.16, 1.492, v + 0.178, step * 0.28, 1.465, 0.038)
          box(dark, u + side * step * 0.332, 1.19, v + 0.155, 0.126, 2.471, 0.13)
          box(0xd6b275, u + side * 0.108, 1.063, v + 0.212, 0.041, 0.415, 0.056)
        }
        box(shade, u, 2.632, v + 0.441, step * 0.93, 0.18, 1.22, 0, 0.189)
        box(white, u, 2.794, v + 0.464, step * 0.955, 0.177, 1.28, 0, 0.189)
        continue
      }
      const wide = i === 0 || type === rows.hotel
      const reach = step * (wide ? 0.363 : 0.257)
      if (!terrace || clad) {
        box(stone, u, y + 0.811, v + 0.088, reach * 2 + 0.092, 0.121, 0.241)
        box(white, u, y + 0.889, v + 0.107, reach * 2 + 0.084, 0.062, 0.236)
      }
      if (!lofty) {
        box(shade, u, y + 2.648, v + 0.061, 2 * reach + 0.097, 0.093, 0.162)
        for (const dir of [-1, 1]) box(shade, u + dir * reach, y + 1.755, v + 0.042, 0.086, 1.828, 0.132)
      }
    }
  }
  if (!detail || !windowed) return
  for (let j = 1; j < n; j++) {
    const u = j * step - w / 2
    if (j % 3 === 0 || !lofty) box(shade, u, f * 3.12 - 1.518, v + 0.066, 0.155, 3.12, 0.191)
  }
}

function dormer(box, side, reach, z, slope, top) {
  const height = Math.min(1.44, (reach - 0.33) * slope)
  if (height < 1.05) return
  const depth = height / slope
  const x = side * (reach - depth / 2),
    y = top - slope * reach + 0.38
  box(wood, x, y + height / 2, z, depth, height, 2.16)
  box(dark, x, y + height, z, depth + 0.354, 0.149, 2.497)
  box(white, x, y + height + 0.183, z, depth + 0.397, 0.258, 2.549)
  box(0x324258, side * (reach + 0.01), y + height * 0.548, z, 0.072, height * 0.615, 1.645)
  box(timber, side * (reach + 0.066), y + height * 0.548, z, 0.06, height * 0.691, 0.099)
  box(white, side * (reach + 0.073), y + height * 0.203, z, 0.158, 0.084, 1.816)
}

// Nearby roofs have a continuous windblown snow cover over the ridge. The
// edges round downward past the roof boards instead of ending on a plane.
function roofPack(b, yaw, eave, d, top, slope, seed) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    rng = random(seed * 3)
  const n = Math.min(22, 2 * Math.ceil(eave) + 4),
    m = Math.min(42, Math.ceil(d) + 6)
  function across(i, count, half) {
    const edge = Math.min(i, count - i)
    if (edge === 0) return Math.sign(i - count / 2) * (half + 0.127)
    if (edge === 1) return Math.sign(i - count / 2) * (half + 0.159)
    return ((i * 2 - count) / (count - 4)) * (half - 0.025)
  }
  sheet(
    b,
    n,
    m,
    (i, j) => {
      const x = across(i, n, eave),
        z = -across(j, m, d / 2 + 1.113)
      const lip = Math.min(i, j, n - i, m - j, 3)
      const wave = Math.sin(x * 1.33 - z * 0.461 + seed) * 0.052 + rng() * 0.071
      const y = top - Math.abs(x) * slope + [0.054, 0.247, 0.421, 0.476][lip] + wave
      return [c * x + s * z, y, -s * x + c * z]
    },
    white,
  )
}

function shell(b, X, Y, Z, width, depth, r, f, seed, detail, guide = null) {
  // Run the ridge parallel to the longer wall. Cap the rise on wide hotels.
  const w = Math.min(width, depth),
    d = Math.max(width, depth)
  const yaw = width > depth ? r + Math.PI / 2 : r
  const lofty = f > 4 || d > 27
  const shade = stain[seed % stain.length],
    tint = plaster[seed % plaster.length]
  const h = f * 3.12,
    rise = Math.min(lofty ? 3.15 : 4.59, w * (lofty ? 0.112 : 0.198 + (seed % 4) * 0.021))
  const slope = (2 * rise) / w,
    angle = Math.atan(slope)
  const eave = w / 2 + 1.036,
    top = h + rise
  const { box } = frame(b, X, Y, Z, yaw)
  for (let k = 0; k < 4; k++) {
    const faceAngle = yaw + (k * Math.PI) / 2
    const face = frame(b, X, Y, Z, faceAngle)
    walls(face, k % 2 ? d : w, k % 2 ? w : d, f, seed, k, tint, shade, lofty, detail, guide, faceAngle)
    if (k % 2) continue
    // The gable is a flush triangle. No void between the sash wall and roof.
    face.panel(wood, d / 2, w, h, rise)
    if (detail) {
      face.box(wood, 0, h - 0.109, d / 2 + 0.087, w + 0.184, 0.225, 0.247)
      face.box(timber, 0, h + 0.443 * rise, d / 2 + 0.056, 0.221, 0.885 * rise, 0.173)
      const layers = Math.ceil(rise / 0.223)
      for (let q = 0; q < layers; q++) {
        const v = (q + 0.5) / layers
        face.box(
          q % 2 ? shade : timber,
          0,
          h + v * rise,
          d / 2 + 0.022,
          w * (1 - v),
          (rise / layers) * 0.931,
          0.056,
        )
      }
      for (const j of [-1, 1]) {
        face.box(shade, j * w * 0.232, h + rise * 0.337, d / 2 + 0.089, w * 0.479, 0.173, 0.167, -j * angle)
        face.box(honey, j * w * 0.264, h + rise * 0.203, d / 2 + 0.085, 0.137, rise * 0.485, 0.17)
      }
    }
  }
  for (const j of [-1, 1]) {
    const a = -j * angle
    const plane = eave * Math.hypot(1, slope)
    const y = top - (slope * eave) / 2
    box(wood, (j * eave) / 2, y, 0, plane + 0.139, 0.354, d + 2.274, a)
    if (!detail) box(white, (j * eave) / 2, y + 0.317, 0, plane + 0.16, 0.345, d + 2.345, a)
    if (detail) {
      if (seed % 3 !== 1 || lofty) {
        const count = Math.ceil(d / 14)
        for (let p = 0; p < count; p++) {
          const z = d * ((p + 0.5) / count - 0.5)
          if (Math.abs(z + j * 0.287 * d) > 1.636) dormer(box, j, w * 0.364, z, slope, top)
        }
      }
      box(iron, j * eave, y - (eave * slope) / 2, 0, 0.182, 0.269, d + 2.29)
      for (const end of [-1, 1]) {
        box(timber, (j * eave) / 2, y + 0.014, end * (d / 2 + 1.141), plane + 0.143, 0.262, 0.091, a)
        box(shade, j * (w / 2 - 0.026), h / 2, (end * d) / 2, 0.206, h, 0.22)
        box(iron, j * (w / 2 + 0.161), h * 0.495, end * (d / 2 - 0.123), 0.118, h, 0.114)
        box(iron, j * (w / 2 + 0.57), h - 0.191, end * (d / 2 - 0.123), 0.935, 0.114, 0.113, -j * 0.242)
      }
      if (!lofty) {
        const rafters = Math.ceil(d / 1.153)
        for (let k = 0; k <= rafters; k++)
          box(shade, j * (eave - 0.5), h - 0.2, (d + 1.72) * (k / rafters - 0.5), 1.203, 0.238, 0.164, a)
      }
    }
  }
  if (detail) roofPack(b, yaw, eave, d, top, slope, seed)
  const stacks = lofty ? 2 : 1
  for (let k = 0; k < stacks; k++) {
    const x = (k ? -0.211 : 0.188) * w,
      z = (k ? 0.285 : -0.288) * d,
      y = top - Math.abs(x) * slope
    box(stone, x, y + 0.587, z, 0.747, 2.275, 0.791)
    box(wood, x, y + 1.735, z, 0.974, 0.147, 0.959)
    box(white, x, y + 1.86, z, 1, 0.153, 0.986)
    if (detail) {
      box(iron, x, y + 1.492, z, 0.772, 0.261, 0.804)
      box(0xbba991, x, y + 1.32, z, 0.898, 0.085, 0.887)
    }
  }
}

function lodge(w, d, f, seed, guide = null) {
  const b = new Buildings()
  shell(b, 0, 0, 0, w, d, 0, f, seed, true, guide)
  return b.geom()
}

// Keep the GLB masonry foundation tucked cleanly inside the closed base
// perimeter (all four GLBs span >= 0.4948 at y = 0) with a 15 mm overlap inside
// the bottom cap, preventing both the 8 cm coplanar z-fight and daylight gaps.
function addBasementCourse(b, x, h, z, w, d, r, i, base, height, tint, scale = 1) {
  const bw = w * scale,
    bd = d * scale
  for (let k = 0; k < 4; k++) {
    const face = frame(b, x, h, z, r + (k * Math.PI) / 2)
    const span = k % 2 ? bd : bw
    face.panel(tint, (k % 2 ? bw : bd) / 2, span, base, height, rows.basement, Math.ceil(span / 4), i % 8)
  }
}

// Most balconies are still in view when the player crosses a streaming
// boundary. Merge permanent non-GLB detailed buildings per 150 m spatial cell
// (collapsing ~28 draws -> ~4-6) while keeping temporary GLB fallbacks
// individually removable as soon as their instanced model finishes loading.
export function village(parent, options = {}) {
  const nearby = new Map()
  const active = new Set()
  const cells = new Map()
  const cellSize = 150
  let pendingCells = new Map()
  const detailed = facades(
    parent,
    (id) => {
      if (!nearby.has(id)) return
      remove(nearby.get(id))
      nearby.delete(id)
    },
    options.loaders,
  )
  let far, b
  function remove(m) {
    m.removeFromParent()
    m.geometry.dispose()
  }
  return {
    begin() {
      detailed.begin()
      active.clear()
      pendingCells = new Map()
      b = new Buildings()
    },
    add(x, z, h, w, d, r, f, i, detail, door) {
      // Anchor the hood and first balcony to the entrance on the street
      // side. The downhill wall can need another course of masonry.
      if (door) h = door.h
      const yaw = door?.yaw ?? r + (w < d ? Math.PI / 2 : 0) + (i % 2 ? Math.PI : 0)
      const flip = Math.abs(Math.sin(yaw - r)) > 0.5
      const width = flip ? d : w,
        depth = flip ? w : d
      // Only a centred entrance can overlay a modelled doorway. Preserve
      // the exact original walls wherever a shop is in an off-centre bay.
      const offset = door
        ? Math.abs((door.wall[0] - x) * Math.cos(yaw) - (door.wall[1] - z) * Math.sin(yaw))
        : 0
      const key = offset < 0.3 && facade(width, depth, f, i)
      const tint = basementTint[key] ?? 0xc3b49f
      if (!detail) {
        if (door) addBasementCourse(b, x, h, z, w, d, r, i, -9.36, 3.12, tint)
        return shell(b, x, h, z, w, d, r, f, i, false, key ? { key, yaw, basement: true } : null)
      }
      if (key) {
        // Inset slightly behind the GLB outer wall (0.986 -> 0.493 norm) and
        // tuck 1.5 cm into the closed GLB base without poking above it.
        addBasementCourse(b, x, h, z, w, d, r, i, -6.24, 6.255, tint, 0.986)
        if (door || f >= 3) addBasementCourse(b, x, h, z, w, d, r, i, -9.8, 3.56, tint, 0.986)
        if (detailed.add(key, i, x, h, z, yaw, width, depth, f)) return
        active.add(i)
        if (!nearby.has(i)) {
          const house = mesh(lodge(w, d, f, i, { key, yaw: yaw - r, basement: false }), lodgeMaterial, parent, x, h, z)
          house.rotation.y = r
          house.updateMatrix()
          house.updateMatrixWorld(true)
          house.matrixAutoUpdate = false
          nearby.set(i, house)
        }
        return
      }
      if (door) addBasementCourse(b, x, h, z, w, d, r, i, -9.36, 3.12, tint)
      const ck = Math.floor(x / cellSize) + Math.floor(z / cellSize) * 65536
      let list = pendingCells.get(ck)
      if (!list) {
        list = []
        pendingCells.set(ck, list)
      }
      list.push([x, h, z, w, d, r, f, i])
    },
    finish() {
      detailed.finish()
      for (const [id, house] of nearby) {
        if (active.has(id)) continue
        remove(house)
        nearby.delete(id)
      }
      for (const [ck, entry] of cells) {
        if (!pendingCells.has(ck)) {
          remove(entry.mesh)
          cells.delete(ck)
        }
      }
      for (const [ck, list] of pendingCells) {
        const sig = list.map((item) => item[7]).join(',')
        const existing = cells.get(ck)
        if (existing && existing.sig === sig) continue
        if (existing) remove(existing.mesh)
        const cellBatch = new Buildings()
        for (const [x, h, z, w, d, r, f, i] of list) shell(cellBatch, x, h, z, w, d, r, f, i, true, null)
        const m = mesh(cellBatch.geom(), lodgeMaterial, parent)
        m.geometry.computeBoundingSphere()
        m.updateMatrix()
        m.updateMatrixWorld(true)
        m.matrixAutoUpdate = false
        cells.set(ck, { sig, mesh: m })
      }
      pendingCells = new Map()
      if (far) remove(far)
      far = b.i.length ? mesh(b.geom(), lodgeMaterial, parent) : null
      if (far) {
        far.castShadow = false
        far.updateMatrix()
        far.updateMatrixWorld(true)
        far.matrixAutoUpdate = false
      }
      b = null
    },
  }
}

// The terrace module replaces the front of this fixed shell. Its wall and
// eave positions are independent of the streamed neighbourhood models.
export function baitaShell() {
  const w = 12,
    d = 8,
    f = 2,
    wood = 0x583424,
    timber = 0x844523,
    white = 0xfafaff,
    glass = 0x244463
  const b = new Batch(),
    rng = random(8),
    h = f * 3.12,
    facade = 0xc78255
  b.box(facade, 0, h * 0.5 - 2, 0, w, h + 4, d).box(0x81776b, 0, -0.53, 0, w + 0.13, 3.4, d + 0.15)

  for (const s of [-1, 1]) {
    const x = s * w * 0.262
    b.box(wood, x, h + 0.057 * w, 0, w * 0.56 + 0.6, 0.41, d + 1.6, 0, 0, -s * 0.28)
    b.box(white, x, h + 0.057 * w + 0.31, 0, w * 0.56 + 0.62, 0.34, d + 1.64, 0, 0, -s * 0.28)
    b.box(timber, 0, h - 0.3, d * 0.5 * s, w, 0.68, 0.16)
  }
  for (let j = 0; j < 6; j++) b.box(wood, 0, h + j * w * 0.022, 0, w * (1 - j / 7), w * 0.023, d)
  b.box(0x85685a, w * 0.28, h + 0.52, -d * 0.29, 0.84, 2.7, 0.82).box(
    white,
    w * 0.28,
    h + 1.91,
    -d * 0.29,
    1.06,
    0.23,
    1.06,
  )
  for (let k = 0; k < 4; k++) {
    const s = k % 2 ? 1 : -1,
      a = k >= 2 ? 1 : 0,
      W = a ? d : w,
      D = a ? w : d
    function panel(c, x, y, z, u, v, t) {
      b.box(c, a ? z * s : x, y, a ? x : z * s, a ? t : u, v, a ? u : t)
    }
    const count = Math.max(1, Math.floor(W / 3.4))
    for (let i = 0; i < f; i++) {
      const y = 1.64 + i * 3.1
      for (let j = 0; j < count; j++) {
        const x = ((j + 0.5) / count - 0.5) * W
        panel(wood, x, y, D * 0.5 + 0.025, 1.85, 1.88, 0.16)
        panel(rng() < 0.19 ? 0xffb858 : glass, x, y, D * 0.5 + 0.135, 1.58, 1.56, 0.09)
        panel(timber, x, y, D * 0.5 + 0.2, 0.09, 1.57, 0.1)
        panel(white, x, y - 0.88, D * 0.5 + 0.22, 2, 0.13, 0.34)
        for (let m of [-1, 1]) panel(timber, x + 1.15 * m, y, D * 0.5 + 0.11, 0.4, 1.83, 0.14)
      }
      if (i && k < 2) {
        panel(wood, 0, y - 1.44, D * 0.5 + 0.5, W + 0.2, 0.21, 1.21)
        panel(white, 0, y - 0.43, D * 0.5 + 1.15, W, 0.11, 0.17)
        panel(timber, 0, y - 0.54, D * 0.5 + 1.15, W, 0.16, 0.14)
        for (let j = 0; j < W * 2; j++)
          panel(timber, j / 2 - W / 2, y - 0.92, D * 0.5 + 1.15, 0.154, 0.93, 0.133)
      }
    }
  }
  return b.geom()
}
