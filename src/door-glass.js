import * as T from 'three/webgpu'
import { cameraPosition, normalWorld, positionWorld, texture, uv, vec2, vec3 } from 'three/tsl'
import { Batch } from './geometry.js'
import { darkness } from './daylight.js'

// A shallow view past the two door leaves. Spare room around each view
// lets the far wall move behind the joinery as the player walks past.
function rooms() {
  const canvas = document.createElement('canvas')
  canvas.width = 768
  canvas.height = 192
  const ctx = canvas.getContext('2d')
  function rect(color, x, y, w, h, r = 0) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
    ctx.fill()
  }
  for (let i = 0; i < 3; i++) {
    rect('#342220', 0, 0, 256, 192)
    for (let j = 0; j < 24; j++) rect(j % 3 ? '#81472b' : '#753e24', 0, j * 8, 256, 7.6)
    for (const x of [42, 127, 210]) rect('#352121', x, 0, 9, 160)
    for (const x of [80, 176]) {
      const glow = ctx.createRadialGradient(x, 64, 1, x, 64, 58)
      glow.addColorStop(0, '#fff2b4')
      glow.addColorStop(0.34, '#ffae49ad')
      glow.addColorStop(1, '#ff8f4000')
      rect(glow, x - 58, 6, 116, 116)
      rect('#2e272a', x - 1, 0, 2, 52)
      rect(['#19322e', '#5d1e18', '#362125'][i], x - 16, 47, 32, 12, [12, 12, 0, 0])
      rect('#fff6c4', x - 16, 59, 32, 4, 2)
    }
    if (i === 0) {
      const paints = ['#254648', '#d57424', '#9b3022', '#c9af80']
      for (const start of [35, 146])
        for (let k = 0; k < 7; k++) {
          const x = start + k * 12,
            y = 72 + (k % 3) * 6
          rect(paints[k % 4], x, y, 10, 103, 5)
          rect('#efddba', x, y + 12, 10, 3)
          rect('#241e1f', x, 110, 10, 11)
        }
    } else if (i === 1) {
      for (const y of [96, 121]) {
        rect('#492721', 7, y, 242, 6)
        rect('#c18041', 7, y, 242, 2)
        for (let j = 0; j < 12; j++) {
          const x = 12 + j * 20
          rect('#e9c18e', x + 10, y - 9, 5, 6, 3)
          rect('#ffeace', x, y - 10, 12, 10, [0, 0, 4, 4])
        }
      }
    } else {
      for (const x of [48, 138]) {
        rect('#37251e', x, 78, 66, 46)
        rect('#d7aa65', x + 3, 81, 60, 40)
        rect('#55799d', x + 6, 84, 54, 34)
        ctx.fillStyle = '#f7debc'
        ctx.beginPath()
        ctx.moveTo(x + 6, 118)
        ctx.lineTo(x + 24, 92)
        ctx.lineTo(x + 37, 108)
        ctx.lineTo(x + 47, 99)
        ctx.lineTo(x + 60, 118)
        ctx.fill()
      }
    }
    // Reflected firs in the band of dark glass below the sky.
    for (let k = 0; k < 46; k++) {
      const x = (k * 73) % 256
      ctx.beginPath()
      ctx.moveTo(x - 9, 120)
      ctx.lineTo(x, 71 - 14 * Math.cos(k * 7.8))
      ctx.lineTo(x + 9, 120)
      ctx.fillStyle = '#1d304634'
      ctx.fill()
    }
    rect('#281d20', 0, 135, 256, 57)
    rect('#d89b5f', 0, 135, 256, 5)
    ctx.save()
    ctx.transform(1, 0, -0.41, 1, 0, 0)
    for (const x of [92, 98, 198]) rect('#b7e1ff30', x, 0, x === 92 ? 3 : 14, 192)
    ctx.restore()
    ctx.translate(256, 0)
  }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function doorGlass() {
  const material = new T.MeshBasicNodeMaterial()
  const eye = cameraPosition.sub(positionWorld).normalize()
  const side = normalWorld.cross(vec3(0, 1, 0)).dot(eye)
  const wall = texture(rooms(), uv().add(vec2(side.mul(0.062), eye.y.mul(-0.145))))
  const reflected = eye.negate().reflect(normalWorld)
  const peaks = reflected.x.mul(23).sin().mul(0.057).add(reflected.z.mul(42).sin().mul(0.023))
  const sky = reflected.y.sub(peaks).smoothstep(0, 0.064)
  const sheen = eye.dot(normalWorld).clamp().oneMinus().pow(3)
  const reflection = sky.mul(0.29).add(0.062).add(sheen).mul(darkness.oneMinus())
  material.colorNode = wall.rgb.mul(darkness.mul(0.29).add(0.46)).add(vec3(0.29, 0.48, 0.78).mul(reflection))
  const panes = {}
  const pane = new T.PlaneGeometry(0.686, 1.316)
  const coords = pane.attributes.uv
  for (const [i, kind] of ['shop', 'cafe', 'lodge'].entries()) {
    const b = new Batch(),
      tex = []
    // Both panes look through to a single continuous room.
    for (const s of [-1, 1]) {
      b.add(pane, 0xffffff, s * 0.46, 1.36, 0.482)
      for (let j = 0; j < coords.count; j++)
        tex.push((i + 0.5 + s * 0.164 + (coords.getX(j) - 0.5) * 0.244) / 3, 0.18 + 0.64 * coords.getY(j))
    }
    const geometry = b.geom()
    geometry.setAttribute('uv', new T.Float32BufferAttribute(tex, 2))
    panes[kind] = new T.Mesh(geometry, material)
  }
  return panes
}
