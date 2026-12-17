import * as T from 'three/webgpu'
import { random } from './geometry.js'
import { loadModel } from './resort-models.js'
import { isTextureReleased, releaseAfterUpload, restoreTexture } from './texture-memory.js'

// One print per guest, independent of which pooled actor draws them.
// The same palette follows their kit through the queue, chair and piste.
const prints = [
  [0x066977, 0x5ae3cb, 0xff8a45, 0x0b223b],
  [0xffb218, 0x222437, 0xff5b18, 0x141a25],
  [0xbc1734, 0xff5a3e, 0xffdaac, 0x331330],
  [0x134ebc, 0x38c7fc, 0xdaff6a, 0x121c41],
  [0x65359c, 0xfa709c, 0xffbc4e, 0x291b50],
  [0x105044, 0x72baa4, 0xff6e2e, 0x132d36],
  [0xf25112, 0x283449, 0xffc423, 0x131a28],
].map(([base, accent, highlight, ink], slot) => ({ base, accent, highlight, ink, slot }))

export function kitPrint(outfit, variant = 0) {
  return outfit ? prints[(outfit - 1 + variant * 3) % prints.length] : null
}

const css = (c) => '#' + c.toString(16).padStart(6, '0')
const paper = 0xfff1d9
export function drawPrint(ctx, { base, accent, highlight, ink, slot }) {
  const rng = random(417 + slot * 31)
  const rect = (c, x, y, w, h) => {
    ctx.fillStyle = css(c)
    ctx.fillRect(x, y, w, h)
  }
  const shape = (c, points) => {
    ctx.fillStyle = css(c)
    ctx.beginPath()
    for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1])
    ctx.fill()
  }
  const disc = (c, x, y, r) => {
    ctx.fillStyle = css(c)
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
  const stripe = (c, y, width, angle) => {
    shape(c, [0, y, 128, y + angle, 128, y + angle + width, 0, y + width])
  }
  const ridge = (c, y, height) => {
    const points = [0, 1024]
    for (let x = 0; x <= 128; x += 2) {
      points.push(
        x,
        y + height * (Math.sin(x * 0.067 + slot) * 0.44 + Math.sin(x * 0.13) * 0.18 + 0.23 * rng()),
      )
    }
    shape(c, [...points, 128, 1024])
  }
  rect(base, 0, 0, 128, 1024)
  if (slot === 1 || slot === 6) {
    // Slalom graphics, mirrored across the two skis.
    const rake = slot === 1 ? -95 : 78
    const top = slot === 1 ? 225 : 126
    stripe(ink, top - 94, 129, rake)
    stripe(paper, top - 41, 41, rake)
    stripe(highlight, top + 18, 12, rake)
    stripe(accent, top + 44, 6, rake)
    stripe(ink, top + 76, 545, rake)
    stripe(paper, top + 630, 8, rake)
    stripe(highlight, top + 653, 50, rake)
    stripe(ink, top + 756, 300, rake)
    for (let y = 0; y < 16; y++) stripe(accent, top + 155 + y * 20, 6, rake)
    rect(base, 74, 230, 4, 487)
    rect(highlight, 83, 230, 12, 487)
  } else if (slot === 0 || slot === 3) {
    // Contour lines over a faceted glacier.
    for (let i = 0; i < 60; i++) {
      ctx.beginPath()
      for (let x = 0; x <= 128; x += 4) {
        const y = i * 18 + 22 * Math.sin(i * 0.213 + x * 0.039) + 16 * Math.cos(i * 0.18 - x * 0.05)
        ctx.lineTo(x, y)
      }
      ctx.lineWidth = i % 4 === 0 ? 3 : 1.2
      ctx.strokeStyle = css(i % 4 === 0 ? accent : ink)
      ctx.stroke()
    }
    const y = slot === 0 ? 118 : 183
    if (slot === 0) disc(highlight, 77, y - 22, 34)
    else {
      // A constellation and a crescent over the night run.
      for (let j = 0; j < 39; j++) disc(paper, rng() * 122, rng() * 142, 0.6 + 1.45 * rng())
      disc(highlight, 77, y - 49, 36)
      disc(base, 61, y - 59, 33)
    }
    shape(ink, [0, y + 71, 40, y - 18, 70, y + 24, 88, y + 3, 128, y + 49, 128, y + 153, 0, y + 88])
    shape(paper, [0, y + 71, 40, y - 18, 30, y + 26, 41, y + 15, 22, y + 52])
    shape(accent, [40, y - 18, 70, y + 24, 88, y + 3, 128, y + 49, 83, y + 33, 62, y + 60])
    stripe(ink, 609, 263, -93)
    stripe(accent, 837, 35, -93)
    stripe(highlight, 883, 8, -93)
    stripe(paper, 902, 5, -93)
  } else if (slot === 2) {
    // A single sawtooth ridge running the length of the pair.
    shape(ink, [0, 0, 44, 0, 118, 211, 45, 395, 116, 707, 44, 984, 0, 1024])
    shape(accent, [0, 105, 94, 267, 31, 251, 99, 658, 0, 426])
    shape(paper, [0, 652, 67, 566, 37, 735, 113, 601, 0, 947])
    shape(highlight, [124, 647, 39, 929, 112, 811])
    for (let j = 0; j < 5; j++) stripe(paper, 236 + j * 16, 5, -147)
    stripe(ink, 977, 104, -68)
  } else {
    // Layered mountain silhouettes at dusk and a tree line at the tail.
    const sky = ctx.createLinearGradient(0, 40, 0, 310)
    sky.addColorStop(0, css(ink))
    sky.addColorStop(0.56, css(base))
    sky.addColorStop(1, css(accent))
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 128, 320)
    for (let i = 0; i < 37; i++) disc(paper, rng() * 124, rng() * 158, 0.45 + 1.18 * rng())
    if (slot === 4) {
      disc(highlight, 60, 162, 42)
      for (let j = 0; j < 4; j++) rect(base, 18, 169 + j * 8, 85, j + 1)
    } else {
      for (let j = 0; j < 5; j++) stripe(paper, 54 + j * 17, 5, 57)
      disc(highlight, 89, 159, 23)
    }
    ridge(paper, 194, 37)
    ridge(accent, 209, 48)
    ridge(base, 249, 56)
    ridge(ink, 312, 59)
    ridge(base, 650, 84)
    ridge(accent, 740, 56)
    for (let i = 0; i < 27; i++) {
      const x = rng() * 128,
        y = 820 + rng() * 110
      const h = 35 + rng() * (slot === 5 ? 173 : 102)
      for (let j = 0; j < 5; j++) {
        const w = (0.07 + j * 0.021) * h
        const at = y - h + j * h * 0.17
        shape(ink, [x, at, x + w, at + 0.35 * h, x, at + 0.3 * h, x - w, at + 0.35 * h])
      }
    }
    ridge(ink, 821, 20)
    if (slot === 5) {
      ridge(accent, 895, 42)
      ridge(base, 925, 30)
      disc(highlight, 63, 946, 23)
    } else stripe(highlight, 943, 11, -23)
  }
  // Narrow pin lines and a peak insignia remain visible between bindings.
  for (const x of [8, 117]) rect(ink, x, 0, 3, 1024)
  for (let i = 0; i < 3; i++) {
    const y = 492 + i * 25
    shape(i === 1 ? highlight : paper, [33, y + 22, 64, y, 95, y + 22, 95, y + 32, 64, y + 11, 33, y + 32])
  }
  for (let j = 0; j < 1200; j++) {
    ctx.globalAlpha = 0.035 + rng() * 0.085
    rect(j % 2 ? ink : paper, rng() * 128, rng() * 1024, 0.5 + rng(), rng() * 16)
  }
  ctx.globalAlpha = 1
}

let printed
let printedMap
function paintPrintAtlas(canvas) {
  canvas.width = canvas.height = 1024
  const ctx = canvas.getContext('2d')
  for (const style of prints) {
    ctx.save()
    ctx.translate(style.slot * 128, 0)
    ctx.beginPath()
    ctx.rect(0, 0, 128, 1024)
    ctx.clip()
    drawPrint(ctx, style)
    ctx.restore()
  }
}

export function restoreEquipmentTexture() {
  if (printedMap && isTextureReleased(printedMap)) return restoreTexture(printedMap)
  return Promise.resolve()
}

function printMaterial(source) {
  if (printed) return printed
  const canvas = document.createElement('canvas')
  paintPrintAtlas(canvas)
  const map = new T.CanvasTexture(canvas)
  map.flipY = false
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  releaseAfterUpload(map, (tex) => {
    paintPrintAtlas(canvas)
    tex.needsUpdate = true
  })
  printedMap = map
  printed = source.clone()
  printed.map = map
  printed.vertexColors = true
  return printed
}

// The original model is UV-unwrapped into small islands. Project the
// full-length print once in deck space. Every pair shares the same indices,
// positions, normals and atlas. No extra mesh is drawn above the blade.
const layouts = new WeakMap()
export function printedGeometry(source, style, skis) {
  const { position, normal } = source.attributes
  if (!layouts.has(source)) {
    const colors = []
    for (let i = 0; i < position.count; i++) {
      const light = 0.23 + 0.77 * Math.abs(normal.getY(i))
      colors.push(light, light, light)
    }
    layouts.set(source, { cached: new Map(), edges: new T.Float32BufferAttribute(colors, 3) })
  }
  const { cached, edges } = layouts.get(source)
  if (!cached.has(style)) {
    const geometry = new T.BufferGeometry()
    const uv = []
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i) / (skis ? 0.13 : 0.31)
      const z = position.getZ(i) / (skis ? 1.6 : 1.692)
      uv.push((style.slot + 0.5 + x * 0.93) / 8, 0.5 - z * 0.992)
    }
    geometry.setIndex(source.index)
    geometry.setAttribute('position', position)
    geometry.setAttribute('normal', normal)
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geometry.setAttribute('color', edges)
    geometry.userData.shared = true
    cached.set(style, geometry)
  }
  return cached.get(style)
}

// Keep the gameplay pivot and bindings in place. Only swap the surface.
export function attachEquipment(parent, kind, style) {
  if (typeof document === 'undefined') return
  loadModel(kind === 'board' ? 'snowboard' : kind).then((scene) => {
    const part = scene?.children[0]
    if (!part) return
    if (!parent.geometry.userData.shared) parent.geometry.dispose()
    parent.geometry = style ? printedGeometry(part.geometry, style, kind === 'ski') : part.geometry
    parent.material = style ? printMaterial(part.material) : part.material
  })
}
