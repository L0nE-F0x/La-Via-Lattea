import * as T from 'three/webgpu'
import { Batch, clamp, disposeGroup, group, mesh } from './geometry.js'
import { villageDrives } from './village-drives.js'

const enamel = '#113866'
const ivory = '#fff7dc'
// One face atlas and one batch of timber and steel per village. Even the
// little illuminated kiosk uses the lines that the player can drive.
function faces(name, area) {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = c.height = 1024
  const g = c.getContext('2d')
  const text = (s, x, y, width, px, ink = ivory) => {
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = `bold ${px}px "Barlow Condensed", sans-serif`
    g.fillStyle = ink
    g.fillText(s, x, y, width)
  }
  const panel = (x, y, w, h, base, edge) => {
    g.fillStyle = base
    g.fillRect(x, y, w, h)
    g.strokeStyle = edge
    g.lineWidth = 10
    g.beginPath()
    g.roundRect(x + 12, y + 12, w - 24, h - 24, 14)
    g.stroke()
  }
  const france = area === 8
  panel(0, 0, 1024, 288, ivory, france ? '#c32c29' : enamel)
  text(name.toUpperCase(), 512, 120, 932, 145, '#102743')
  text(france ? 'H A U T E S - A L P E S' : 'P I E M O N T E', 512, 225, 590, 46, enamel)
  for (const x of [54, 804])
    for (const [j, color] of [france ? '#1845ac' : '#11855c', '#fff', '#cb302c'].entries()) {
      g.fillStyle = color
      g.fillRect(x + j * 56, 202, 56, 40)
    }
  panel(0, 288, 384, 384, '#1759ab', '#fff')
  text('P', 192, 472, 290, 370, 'white')
  panel(0, 672, 384, 144, ivory, enamel)
  text(france ? '3 PLACES' : '3 POSTI', 192, 742, 320, 78, enamel)
  const { lanes, lot } = villageDrives[area]
  panel(384, 288, 640, 560, enamel, ivory)
  text(name, 704, 354, 520, 75)
  const points = lanes.flatMap((l) => l.p)
  const xs = points.map((p) => p[0]),
    zs = points.map((p) => p[1])
  const left = Math.min(...xs),
    top = Math.min(...zs),
    w = Math.max(...xs) - left,
    h = Math.max(...zs) - top
  const scale = Math.min(490 / w, 298 / h)
  const project = ([x, z]) => [704 + (x - left - w / 2) * scale, 578 + (z - top - h / 2) * scale]
  g.lineCap = g.lineJoin = 'round'
  g.strokeStyle = '#ffc45b'
  g.lineWidth = 12
  for (const lane of lanes) {
    g.beginPath()
    for (const p of lane.p) g.lineTo(...project(p))
    g.stroke()
  }
  const [u, v] = project(lot)
  g.fillStyle = '#aff6ef'
  g.beginPath()
  g.arc(u, v, 30, 0, 2 * Math.PI)
  g.fill()
  text('P', u, v, 40, 46, enamel)
  text(france ? 'VOUS ÊTES ICI   •   NORD ↑' : 'SEI QUI   •   NORD ↑', 704, 785, 530, 39)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}

export function createVillageWayfinding(parent, { name, area, sites }) {
  const root = group(parent),
    timber = new Batch(),
    paint = new Batch(),
    boxes = []
  const atlas = faces(name, area)
  const wood = 0x76452c,
    trim = 0xb7824f,
    iron = 0x283e50,
    snow = 0xfafcff
  const planes = []
  for (const {
    kind,
    p: [x, z],
    y,
    yaw,
  } of sites) {
    const entry = kind === 'entry',
      kiosk = kind === 'map'
    const width = kiosk ? 2.1 : entry ? 2.56 : 0.84
    const across = (u, v) => [
      x + u * Math.cos(yaw) + v * Math.sin(yaw),
      z - u * Math.sin(yaw) + v * Math.cos(yaw),
    ]
    const box = (color, u, h, v, w, d, t, batch = timber) => {
      const [a, b] = across(u, v)
      batch.box(color, a, y + h, b, w, d, t, 0, yaw, 0)
    }
    function face(h, w, d, [a, b, r, s]) {
      box(iron, 0, h, 0, w + 0.038, d + 0.038, 0.085)
      box(snow, 0, h + d / 2 + 0.037, 0, w + 0.045, 0.065, 0.14)
      const g = new T.PlaneGeometry(w, d)
      const uv = g.attributes.uv
      for (let j = 0; j < 4; j++)
        uv.setXY(j, (a + 1 + (r - 2) * uv.getX(j)) / 1024, 1 - (b + 1 + (s - 2) * (1 - uv.getY(j))) / 1024)
      const [u, v] = across(0, 0.045)
      g.rotateY(yaw).translate(u, y + h, v)
      planes.push(g)
    }
    for (const u of kiosk || entry ? [-width * 0.36, width * 0.36] : [0]) {
      const size = kiosk ? 0.16 : 0.088
      box(kiosk ? wood : iron, u, 1, -0.126, size, 2.96, size)
      box(kiosk ? trim : 0xaab7b9, u, 0.15, -0.126, size + 0.045, 0.38, size + 0.045)
      box(iron, u, 0.36, -0.126, size + 0.052, 0.06, size + 0.052)
    }
    if (entry) face(1.99, width, 0.72, [0, 0, 1024, 288])
    else if (!kiosk) {
      face(2.13, width, 0.84, [0, 288, 384, 384])
      face(1.45, width, 0.315, [0, 672, 384, 144])
    } else {
      face(1.58, width, 1.84, [384, 288, 640, 560])
      for (const side of [-1, 1]) box(wood, side * 1.12, 1.59, 0, 0.11, 2.13, 0.18)
      for (const h of [0.6, 2.58]) box(trim, 0, h, 0, 2.4, 0.11, 0.21)
      box(wood, 0, 2.73, 0, 2.63, 0.18, 0.68)
      box(snow, 0, 2.88, 0, 2.7, 0.15, 0.73)
      box(0xffdc9b, 0, 2.62, 0.18, 2.07, 0.045, 0.12, paint)
      box(wood, 0, 0.56, 0.22, 2.45, 0.09, 0.28)
    }
    boxes.push([x, z, width + (kiosk ? 0.6 : 0.08), kiosk ? 0.76 : 0.42, yaw])
  }
  timber.bake(root)
  const material = new T.MeshBasicMaterial({ map: atlas, color: 0xffffff })
  if (planes.length) {
    const pos = [],
      norm = [],
      uv = [],
      idx = []
    for (const plane of planes) {
      const base = pos.length / 3
      const pAttr = plane.attributes.position,
        nAttr = plane.attributes.normal,
        uAttr = plane.attributes.uv
      for (let i = 0; i < pAttr.count; i++) {
        pos.push(pAttr.getX(i), pAttr.getY(i), pAttr.getZ(i))
        norm.push(nAttr.getX(i), nAttr.getY(i), nAttr.getZ(i))
        uv.push(uAttr.getX(i), uAttr.getY(i))
      }
      const pIdx = plane.index
      for (let i = 0; i < pIdx.count; i++) idx.push(base + pIdx.getX(i))
      plane.dispose()
    }
    const merged = new T.BufferGeometry()
    merged.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    merged.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
    merged.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    merged.setIndex(idx)
    mesh(merged, material, root).castShadow = false
  }
  const lamp = paint.p.length ? new T.MeshBasicMaterial({ vertexColors: true }) : null
  if (lamp) mesh(paint.geom(), lamp, root)
  root.updateMatrixWorld(true)
  root.traverse((o) => {
    o.matrixAutoUpdate = false
  })
  return {
    group: root,
    boxes,
    update(hour) {
      const daylight = clamp(Math.min(hour - 7, 18 - hour))
      material.color.setScalar(0.76 + daylight * 0.24)
      lamp?.color.setScalar(1.8 - daylight)
    },
    dispose() {
      disposeGroup(root)
      root.removeFromParent()
      lamp?.dispose()
      material.dispose()
      atlas?.dispose()
    },
  }
}
