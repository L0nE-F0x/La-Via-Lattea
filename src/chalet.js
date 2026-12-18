import * as T from 'three/webgpu'
import { positionLocal } from 'three/tsl'
import { Batch, mesh, random } from './geometry.js'
import { Craft, powder } from './craft.js'
import { grainTile, relief } from './surface-detail.js'

// Reusable carved timber nameboard, a balcony planter, table settings
// and a rail on the downhill edge of the deck.
export function dressChalet(hut) {
  const shell = hut.userData.shell ?? hut
  const canvas = document.createElement('canvas')
  canvas.width = 1536
  canvas.height = 220
  const ink = canvas.getContext('2d')
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  const sign = mesh(
    new T.PlaneGeometry(5.56, 0.804),
    relief(
      new T.MeshStandardNodeMaterial({ map: texture, roughness: 0.61 }),
      positionLocal.xy.div(1.2),
      grainTile.timber,
      0.69,
    ),
    shell,
    0,
    3.575,
    -2.305,
  )
  sign.castShadow = false
  const b = new Batch(),
    posts = new Craft(824),
    caps = new Batch(),
    rng = random(145)
  const larch = 0x794021,
    dark = 0x4d2719,
    cream = 0xfff2df,
    wine = 0xab2b23,
    brass = 0xe9a641,
    pine = 0x155338
  posts.box(dark, 0, 3.58, -2.4, 5.79, 0.91, 0.18)
  caps.box(0xf2f7ff, 0, 4.08, -2.39, 5.99, 0.12, 0.32)
  for (const s of [-1, 1]) {
    posts.box(larch, 4.35 * s, 3.34, -2.39, 2.54, 0.28, 0.32)
    for (let i = -7; i <= 7; i++) {
      const x = s * 4.35 + i * 0.167
      b.ball(i % 3 ? pine : 0x397041, x, 3.54, -2.31, 0.202, 0.13 + rng() * 0.08, 0.183)
      caps.ball(0xf4f8ff, x, 3.664 + rng() * 0.044, -2.313, 0.206, 0.072, 0.185)
      b.ball(i % 4 ? wine : brass, x, 3.505, -2.14, 0.054, 0.055, 0.044)
    }
  }
  // The planter and board prefix each batch. A building with its own
  // frontage still needs the rail, rail snow and table settings.
  const trim = [posts, caps, b].map((part) => part.i.length)
  for (let i = 0; i <= 7; i++) {
    posts.box(larch, 6.8, 0.51, -3.53 + i * 1.04, 0.184, 1.06, 0.185)
    posts.box(dark, 6.8, 0.15, -3.53 + i * 1.04, 0.196, 0.305, 0.196)
  }
  posts.box(larch, 6.8, 1, 0, 0.24, 0.145, 7.94)
  caps.box(0xf6f8ff, 6.8, 1.107, 0, 0.251, 0.095, 7.94)
  const rail = posts.bake(hut)
  const snow = mesh(caps.geom(), powder, hut)
  function setTable(x) {
    // Woven bread basket, striped napkin, bread rolls and crust scoring.
    for (let i = 0; i < 6; i++)
      b.line(
        i % 2 ? 0x99592d : 0xc58b4d,
        x - 0.781,
        0.819 + i * 0.018,
        -0.152,
        x - 0.781,
        0.841 + i * 0.018,
        -0.152,
        0.139 + i * 0.008,
        0.149 + i * 0.008,
        20,
      )
    b.box(cream, x - 0.782, 0.92, -0.153, 0.342, 0.029, 0.228, 0.14, 0.22)
    for (const k of [-1, 1]) {
      b.box(wine, x - 0.782 + k * 0.143, 0.937, -0.153 - k * 0.033, 0.009, 0.008, 0.226, 0.14, 0.22)
      b.ball(0xd78628, x - 0.781 + k * 0.068, 0.954, -0.15, 0.065, 0.061, 0.136, 0.04, 0.17 * k, 0.05 * k)
      for (let i = -1; i <= 1; i++)
        b.ball(
          0xffcc71,
          x - 0.781 + k * 0.068,
          1.011 - Math.abs(i) * 0.005,
          -0.15 + 0.046 * i,
          0.046,
          0.008,
          0.009,
          0,
          -0.346,
        )
    }
    for (const k of [-1, 1]) {
      const u = x + 0.88 + k * 0.068
      b.line(k < 0 ? cream : 0x663928, u, 0.82, -0.285, u, 0.963, -0.285, 0.048, 0.037, 12)
      b.ball(0xb5b4ab, u, 0.963, -0.285, 0.038, 0.024, 0.038)
    }
  }
  setTable(0)
  const table = b.bake(hut)
  return (name, seed, fixed = false) => {
    for (const [i, part] of [rail, snow, table].entries())
      part.geometry.setDrawRange(fixed ? trim[i] : 0, Infinity)
    if (fixed) return
    const palette = [0x6d301e, 0x1e574c, 0x1c3f68, 0x922e32, 0xb35921, 0x59365b]
    const color = palette[seed % palette.length]
    shell.userData.paintShutters(color)
    ink.fillStyle = '#' + color.toString(16).padStart(6, '0')
    ink.fillRect(0, 0, 1536, 220)
    ink.fillStyle = '#ffebbe'
    ink.strokeStyle = '#eeb464'
    ink.lineWidth = 4
    ink.strokeRect(12, 12, 1512, 196)
    ink.font = '700 133px "Barlow Condensed", sans-serif'
    ink.textAlign = 'center'
    ink.fillText(name.toUpperCase(), 768, 156, 1280)
    for (const x of [78, 1458]) {
      ink.save()
      ink.translate(x, 110)
      ink.rotate(Math.PI * 0.25)
      ink.fillRect(-17, -17, 34, 34)
      ink.restore()
    }
    texture.needsUpdate = true
  }
}
