import * as T from 'three/webgpu'
import { texture, uv, vec3 } from 'three/tsl'
import { glassView } from './alpine-surface.js'
import { darkness } from './daylight.js'
import { peekModel } from './resort-models.js'
import { releaseAfterUpload } from './texture-memory.js'
import { placement } from './town-kits.js'
import { onFace } from './town-massing.js'

const kit = 'vetrine.vlm'
const swatches = {
  canary: ['#f7b91d', '#231e18', '#6e471a'],
  amber: ['#ecb436', '#261d17', '#b16b23'],
  coal: ['#26251f', '#f2ead6', '#a29a8f'],
  navy: ['#1b3546', '#f6f1e2', '#d9ae70'],
  evergreen: ['#193c35', '#fff2d2', '#e6b461'],
  bordeaux: ['#581f21', '#fbe7bb', '#c68b60'],
  chocolate: ['#352321', '#ffe1a7', '#bd8e47'],
  rust: ['#8c3825', '#fff2de', '#eba24b'],
  wine: ['#402337', '#fbefe0', '#dda263'],
  ivory: ['#eddbb8', '#3c2622', '#946234'],
  midnight: ['#222534', '#f4d098', '#996634'],
  plank: ['#70452d', '#fffadc', '#cc9a62'],
}

// The local lettering is an interpretation. No logo or image is copied
// from a listing. Set each line to the width of the measured sign surround.
function letter(c, o) {
  const [bg, fg, trim] = swatches[o.ink]
  const bright = o.ink === 'canary' || o.ink === 'amber'
  const serif = ['Accueil', 'Osteria'].includes(o.display)
  c.fillStyle = bg
  c.fillRect(0, 0, 384, 60)
  if (o.ink === 'plank') {
    for (let j = 0; j < 58; j++) {
      c.fillStyle = j % 3 === 0 ? '#331a1460' : '#ac765926'
      c.fillRect(Math.cos(j * 14) * 196, j, 243 + Math.sin(j * 5) * 72, 0.86)
    }
    c.fillStyle = '#3019149e'
    c.fillRect(0, 29, 384, 1.6)
  }
  c.strokeStyle = trim
  c.lineWidth = 1.65
  if (!bright && o.ink !== 'plank') c.strokeRect(6, 5.8, 372, 48.4)
  const text = serif && o.display === 'Osteria' ? o.name : o.name.toUpperCase()
  const face = serif ? 'Georgia, serif' : '"Barlow Condensed",sans-serif'
  const font = (px) => (serif && o.display === 'Osteria' ? 'italic ' : '') + '700 ' + px + 'px ' + face
  c.font = font(34)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const width = c.measureText(text).width
  const gap = text.split(' ').reduce((best, v, i, list) => {
    const k = list.slice(0, i).join(' ').length
    return k && Math.abs(text.length / 2 - k) < Math.abs(text.length / 2 - best) ? k : best
  }, 0)
  const two = width > 480 && gap > 0
  const lines = two ? [text.slice(0, gap), text.slice(gap + 1)] : [text]
  c.font = font(two ? 23 : bright ? 41 : width > 376 ? 30 : width < 195 ? 38 : 34)
  c.shadowColor = bright ? '#f8df8c' : '#100b0aa3'
  c.shadowOffsetY = 1.2
  c.shadowBlur = 1.4
  c.fillStyle = fg
  lines.forEach((s, k) => c.fillText(s, 192, two ? 19 + k * 22 : 31, 350))
  if (!two && width < 250 && !bright) {
    const span = Math.min(44, (334 - width) / 2 - 24)
    if (span > 6) {
      c.fillStyle = trim
      for (const x of [24, 360 - span]) c.fillRect(x, 29.5, span, 1.7)
    }
  }
}

function lettering(shops, compact) {
  const columns = Math.min(4, shops.length)
  const rows = Math.ceil(shops.length / columns)
  const canvas = document.createElement('canvas')
  const scale = compact ? 2 / 3 : 1
  function draw() {
    canvas.width = columns * 384 * scale
    canvas.height = rows * 60 * scale
    const c = canvas.getContext('2d')
    for (const [j, o] of shops.entries()) {
      c.save()
      c.scale(scale, scale)
      c.translate(384 * (j % columns), 60 * Math.floor(j / columns))
      c.beginPath()
      c.rect(0, 0, 384, 60)
      c.clip()
      letter(c, o)
      c.restore()
    }
  }
  draw()
  const atlas = new T.CanvasTexture(canvas)
  atlas.colorSpace = T.SRGBColorSpace
  atlas.anisotropy = 4
  releaseAfterUpload(atlas, (t) => {
    draw()
    t.needsUpdate = true
  })
  const mat = new T.MeshBasicNodeMaterial()
  const { sky, fresnel } = glassView()
  const glass = uv().x.lessThan(0)
  const ink = texture(atlas, uv()).rgb
  mat.colorNode = glass.select(
    sky.mul(0.68).add(vec3(0.015, 0.029, 0.05)),
    ink.mul(darkness.mul(0.24).add(0.88)),
  )
  mat.opacityNode = glass.select(fresnel.mul(0.52).add(0.176), 1)
  mat.transparent = true
  mat.depthWrite = false
  const pos = [],
    uvs = [],
    idx = []
  // One mesh contains the nameboards and a shallow reflection over the
  // merchandise. Its index selects the same subset as the instanced frames.
  for (const [k, o] of shops.entries()) {
    function rectangle(x, y, d, w, h, sign) {
      const start = pos.length / 3
      for (const [i, j] of [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ]) {
        const [px, pz] = onFace(o, (x + (i - 0.5) * w) * o.scale, d * o.depth)
        pos.push(px, o.y + (y + (j - 0.5) * h) * o.vertical, pz)
        if (sign)
          uvs.push(
            ((k % columns) + 0.006 + 0.988 * i) / columns,
            1 - (Math.floor(k / columns) + 0.03 + 0.94 * (1 - j)) / rows,
          )
        else uvs.push(-0.5, 0)
      }
      idx.push(start, start + 1, start + 2, start, start + 2, start + 3)
    }
    rectangle(0, 2.513, 0.487, 3.181, 0.452, true)
    rectangle(-0.57, 1.274, 0.399, 1.974, 1.667, false)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  const indices = geometry.index
  indices.setUsage(T.DynamicDrawUsage)
  const mesh = new T.Mesh(geometry, mat)
  mesh.matrixAutoUpdate = false
  mesh.name = 'Insegne'
  return {
    mesh,
    flush(active) {
      const size = active.length * 12
      mesh.visible = size > 0
      let n = 0
      for (const i of active) for (let k = 12 * i; k < 12 * i + 12; k++) indices.array[n++] = idx[k]
      indices.clearUpdateRanges()
      if (size) {
        indices.addUpdateRange(0, size)
        indices.needsUpdate = true
      }
      geometry.setDrawRange(0, size)
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      mat.dispose()
      atlas.dispose()
    },
  }
}

function display(row, ground) {
  const [, x, z, angle, width, name, display, ink, hood, arcade, vertical, frame] = row
  const offset = arcade ? 0.196 : 0.013
  const a = Math.sin(angle),
    b = Math.cos(angle)
  const y = ground(x + a * 0.23, z + b * 0.23)
  const start = {
    x: x + a * offset,
    z: z + b * offset,
    y,
    angle,
    scale: width / 3.4,
    vertical,
    depth: arcade ? 0.83 : 1,
    name,
    ink,
    display,
  }
  const part = (key) => placement(key, start.x, y, start.z, angle, start.scale, vertical, start.depth)
  return { ...start, frame: part(frame), insert: part(display), awning: hood ? part(hood) : null, a, b }
}

export function streetWindows(scene, towns, ground, compact) {
  const districts = []
  for (const d of towns?.districts ?? []) {
    const rows = d.shops
    if (!rows?.length) continue
    let x = 0,
      z = 0
    for (const r of rows) {
      x += r[1] / rows.length
      z += r[2] / rows.length
    }
    const radius = Math.max(...rows.map((r) => Math.hypot(r[1] - x, r[2] - z)))
    districts.push({ x, z, radius, rows, items: null, signs: null })
  }
  const range = compact ? 69 : 113
  const detail = compact ? 28 : 49
  return function focus(x, z, layer) {
    for (const site of districts) {
      const near = Math.hypot(x - site.x, z - site.z) - site.radius
      if (near > range + 108) {
        site.signs?.dispose()
        site.signs = site.items = null
        continue
      }
      if (near > range) {
        if (site.signs) site.signs.mesh.visible = false
        continue
      }
      site.items ??= site.rows.map((r) => display(r, ground))
      const active = []
      for (const [k, o] of site.items.entries()) {
        const u = x - o.x,
          v = z - o.z,
          d2 = u * u + v * v
        if (d2 > range * range || u * o.a + v * o.b < -12) continue
        layer.show(o.frame, kit, undefined, false)
        if (o.awning && (o.awning.name !== 'Cornice' || d2 < detail * detail)) layer.show(o.awning, kit)
        if (d2 < detail * detail) layer.show(o.insert, kit, undefined, false)
        active.push(k)
      }
      if (!site.signs && active.length && peekModel('towns/' + kit)) {
        site.signs = lettering(site.items, compact)
        scene.add(site.signs.mesh)
      }
      site.signs?.flush(active)
    }
  }
}
