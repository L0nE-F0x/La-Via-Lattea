import * as T from 'three/webgpu'
import { attribute, mix, texture, vec3 } from 'three/tsl'
import { Batch, V, mesh } from './geometry.js'
import { at, bearing, distance, point, widthAt, forkAngles, nextFork } from './routes.js'
import { slideBox } from './contacts.js'
import { releaseAfterUpload, restoreTexture } from './texture-memory.js'

const width = 4.6,
  height = 0.86,
  halfPi = Math.PI / 2

function shoulder(run, split, snow, lines, ground, blocked) {
  let best,
    cost = Infinity
  for (const advance of [20, 32, 12, 41]) {
    const s = split - advance
    if (s < 7) continue
    const mid = at(run, s),
      angle = bearing(at(run, s - 7), at(run, s + 7))
    for (const side of [1, -1]) {
      const offset = widthAt(run, s) / 2 + width / 2 + 0.5
      const p = point(mid, angle + halfPi, offset * side)
      const rise = ground(...p) - ground(...mid)
      const score = Math.abs(advance - 21) * 0.13 + Math.abs(rise - 0.7) + offset * 0.07
      if (score >= cost || rise < -2.8 || rise > 5 || blocked(p)) continue
      // Face the approaching rider, including on a wide or banked piste.
      const yaw = bearing(p, point(mid, angle, -26))
      const tips = [-1, 1].map((k) => point(p, yaw + halfPi, (k * width) / 2))
      const posts = [-1, 1].map((k) => point(p, yaw + halfPi, k * 1.54))
      if ([p, ...tips, ...posts].some((q) => snow.contains(...q) || lines.liftClear(...q))) continue
      if (Math.abs(ground(...posts[0]) - ground(...posts[1])) > 1.12) continue
      best = { p, yaw, posts, s }
      cost = score
    }
  }
  return best
}

// Only sign actual downhill choices, never a crossing of two ribbons that
// the route graph doesn't allow a rider to join. A board outside one lane
// must be outside the neighbouring piste, lifts and building walls as well.
export function planSigns(atlas, snow, lines, ground) {
  const signs = [],
    obstacles = lines.footprints.concat(lines.lanes, lines.buildings)
  const blocked = (p) =>
    signs.some((b) => distance(b.p, p) < 54) ||
    atlas.huts.some((h) => distance(h.p, p) < 20) ||
    atlas.areas.some((a) => distance(a.p, p) < 20) ||
    obstacles.some(
      (b) =>
        Math.abs(p[0] - b[0]) < b[2] + b[3] + 3 &&
        Math.abs(p[1] - b[1]) < b[2] + b[3] + 3 &&
        slideBox([...p], b, 2.9),
    )
  for (const run of atlas.runs) {
    if (run.diff === 4 || run.name === 'Link') continue
    for (const [d, j, e] of run.links) {
      const other = atlas.runs[j]
      if (d < 26 || run.len - d < 21 || other.len - e < 21 || other.diff === 4) continue
      const branch = nextFork(atlas.runs, run, d - 10, 11)
      if (branch?.line !== other || branch.exit !== d) continue
      const { main, exit } = forkAngles(run, d, other, e)
      if (Math.max(Math.abs(main), Math.abs(exit)) > 1.97 || Math.abs(main - exit) < 0.36) continue
      const site = shoulder(run, d, snow, lines, ground, blocked)
      if (!site) continue
      const panels = [
        { run, angle: main },
        { run: other, angle: exit },
      ].sort((a, b) => b.angle - a.angle)
      // The lower panel reaches chest height between the padded posts.
      const box = [...site.p, width + 0.05, 0.42, site.yaw]
      signs.push({ ...site, run, split: d, panels, box })
    }
  }
  return signs
}

const tileWidth = 256,
  tileHeight = 52,
  columns = 8
const colors = [0x00824d, 0x075abf, 0xcd1e18, 0x101b2b]
function paint(ctx, { run, angle }, index) {
  ctx.setTransform(1, 0, 0, 1, (index % columns) * tileWidth, Math.floor(index / columns) * tileHeight)
  ctx.clearRect(0, 0, tileWidth, tileHeight)
  ctx.strokeStyle = ctx.fillStyle = '#fff'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.roundRect(5, 5, 246, 42, 5)
  ctx.stroke()
  const left = angle > 0.24
  ctx.font = '700 36px "Barlow Condensed",sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const label = /^\d/.test(run.name) ? (run.area === 8 ? 'PISTE ' : 'PISTA ') + run.name : run.name
  ctx.fillText(label.toUpperCase(), left ? 146 : 110, 25, 183)
  ctx.translate(left ? 28 : 228, 26)
  // Preserve the tangent, with a clear up arrow for near-straight exits.
  ctx.rotate(Math.abs(angle) < 0.24 ? 0 : -Math.sign(angle) * Math.min(halfPi, Math.abs(angle) + 0.18))
  ctx.beginPath()
  ctx.moveTo(-3, 15)
  ctx.lineTo(-3, -4)
  ctx.lineTo(-10, 3)
  ctx.lineTo(-14, -1)
  ctx.lineTo(0, -15)
  ctx.lineTo(14, -1)
  ctx.lineTo(10, 3)
  ctx.lineTo(3, -4)
  ctx.lineTo(3, 15)
  ctx.fill()
}
function signAtlas(signs) {
  const panels = signs.flatMap((b) => b.panels)
  const rows = Math.ceil(panels.length / columns)
  const atlasW = columns * tileWidth
  const atlasH = Math.max(1, rows) * tileHeight
  // The sign colour lives on the quad. Only the white lettering needs a
  // mipmapped texture, so a single coverage channel serves all four grades.
  function renderCoverage() {
    const canvas = document.createElement('canvas')
    canvas.width = atlasW
    canvas.height = atlasH
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    panels.forEach((p, i) => paint(ctx, p, i))
    const { data } = ctx.getImageData(0, 0, atlasW, atlasH)
    const coverage = new Uint8Array(atlasW * atlasH)
    for (let i = 0; i < coverage.length; i++) coverage[i] = data[4 * i + 3]
    canvas.width = canvas.height = 0
    return coverage
  }
  const map = new T.DataTexture(renderCoverage(), atlasW, atlasH, T.RedFormat)
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.anisotropy = 4
  map.needsUpdate = true
  releaseAfterUpload(map, (tex) => {
    tex.image.data = renderCoverage()
    tex.needsUpdate = true
  })
  if (!document.fonts.check('700 36px "Barlow Condensed"'))
    document.fonts.ready.then(() => restoreTexture(map))
  const material = new T.MeshLambertNodeMaterial()
  material.colorNode = mix(attribute('color', 'vec3'), vec3(1), texture(map).r)
  const plate = new T.PlaneGeometry(width, height)
  function face(faces, uv, index, x, y, z, q) {
    faces.add(plate, colors[panels[index].run.diff], x, y, z, 1, 1, 1, q)
    const src = plate.attributes.uv
    for (let i = 0; i < src.count; i++)
      uv.push(
        ((index % columns) + (2 + src.getX(i) * (tileWidth - 4)) / tileWidth) / columns,
        (Math.floor(index / columns) + (2 + (1 - src.getY(i)) * (tileHeight - 4)) / tileHeight) / rows,
      )
  }
  return { material, face }
}

export function pisteSigns(atlas, snow, lines, ground) {
  const signs = planSigns(atlas, snow, lines, ground)
  const { face, material } = signAtlas(signs)
  const cells = new Map()
  const cell = (x, z) => Math.floor(x / 12) + 4096 * Math.floor(z / 12)
  for (const { p } of signs) {
    const key = cell(...p)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.set(key + i + 4096 * j, p)
  }
  function clear(x, z) {
    const p = cells.get(cell(x, z))
    return !!p && (p[0] - x) ** 2 + (p[1] - z) ** 2 < 25
  }
  function add(owner, b, center) {
    const faces = new Batch(),
      uv = []
    for (const [i, { p, yaw, posts }] of signs.entries()) {
      const d = distance(p, center)
      if (d > 380) continue
      const base = Math.max(...posts.map((q) => ground(...q)))
      const top = base + 2.94
      const q = new T.Quaternion().setFromAxisAngle(V(0, 1, 0), yaw)
      for (const [x, z] of posts) {
        const y = ground(x, z)
        b.line(0x657684, x, y, z, x, top, z, 0.074)
        b.line(0xf0390c, x, y - 0.17, z, x, y + 1.29, z, 0.19)
        b.line(0x1c2936, x, y + 1.29, z, x, y + 1.33, z, 0.182)
        for (const band of [0.75, 1.04]) b.line(0xfafaff, x, y + band, z, x, y + band + 0.12, z, 0.195)
      }
      const [x, z] = point(p, yaw, 0.14)
      const [u, v] = point(p, yaw, 0.198)
      for (let k = 0; k < 2; k++) {
        const y = top - (height + 0.068) * k
        b.box(0x344657, x, y, z, width + 0.052, height + 0.05, 0.11, 0, yaw)
        face(faces, uv, 2 * i + k, u, y, v, q)
        if (!k) b.box(0xf9fdff, x, y + height * 0.5 + 0.054, z, width + 0.084, 0.076, 0.178, 0, yaw)
      }
    }
    if (!uv.length) return
    const g = faces.geom()
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    const m = mesh(g, material, owner)
    m.castShadow = false
    m.updateMatrix()
    m.updateMatrixWorld(true)
    m.matrixAutoUpdate = false
  }
  return { clear, add, boxes: signs.map((s) => s.box) }
}
