// A half-metre light map shared by the snow, paving and asphalt. Draw on
// crossings of a 64 m grid, snapped to a texel so the pools never swim.
import * as T from 'three/webgpu'
import { positionWorld, texture, uniform, vec3 } from 'three/tsl'
import { darkness } from './daylight.js'
import { point } from './routes.js'
import { squareLamps, cinema } from './sestriere-centre.js'

const origin = uniform(new T.Vector2())
const lightMap = new T.CanvasTexture()
lightMap.flipY = false
lightMap.generateMipmaps = false
lightMap.minFilter = T.LinearFilter

export function streetLight(material) {
  const local = positionWorld.xz.sub(origin)
  const edge = local.x.abs().max(local.y.abs()).smoothstep(96, 126).oneMinus()
  const ink = texture(lightMap, local.div(256).add(0.5)).rgb.mul(edge)
  material.colorNode = material.colorNode.mul(ink.r.mul(-0.57).add(1))
  const warmth = ink.g.mul(0.23).add(ink.b.mul(0.23)).mul(darkness)
  const glow = vec3(1, 0.445, 0.138).mul(warmth)
  material.emissiveNode = material.emissiveNode ? material.emissiveNode.add(glow) : glow
}

// Projected pool centre, radius and flux. When close to the player the
// strongest lamps also light walls, pedestrians and the fronts of cars.
export function sources(doors, bays, height) {
  const lights = [],
    near = []
  function lamp([x, z], y, r, power) {
    lights.push([x, z, r, power])
    if (y != null) near.push(new T.Vector3(x, y, z))
  }
  for (const { wall, yaw, h } of doors) lamp(point(wall, yaw, 1.36), h + 2.28, 5.7, 1)
  for (const [x, z] of bays) lamp([x, z], null, 5.25, 0.84)
  for (const p of squareLamps) lamp(p, height(...p) + 3.75, 8.9, 1.1)
  lamp(point(cinema.p, cinema.yaw, 2.14), height(...cinema.p) + 2.88, 7.8, 1.18)
  function addCafes(places) {
    for (const { service } of places) lamp(service, height(...service) + 2.45, 6.6, 1)
  }
  return { near, lights, addCafes }
}

export function streetMap({ buildings }, quarter, lights) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const c = canvas.getContext('2d', { alpha: false })
  lightMap.image = canvas
  let X, Z
  return ([x, z]) => {
    if (Math.abs(x - X) < 48 && Math.abs(z - Z) < 48) return
    const a = Math.round(x / 64) * 64,
      b = Math.round(z / 64) * 64
    X = a
    Z = b
    origin.value.set(X, Z)
    lightMap.needsUpdate = true
    c.resetTransform()
    c.globalCompositeOperation = 'source-over'
    c.fillStyle = '#000'
    c.fillRect(0, 0, 512, 512)
    c.setTransform(2, 0, 0, 2, 256 - X * 2, 256 - Z * 2)
    const out = (u, v, r) => Math.abs(u - X) > 128 + r || Math.abs(v - Z) > 128 + r
    c.beginPath()
    for (const [u, v, w, d, yaw] of buildings) {
      if (out(u, v, w + d)) continue
      c.save()
      c.translate(u, v)
      c.rotate(-yaw)
      c.rect(-w / 2, -d / 2, w, d)
      c.restore()
    }
    for (const { p } of quarter) {
      if (out(...p[0], 165)) continue
      c.moveTo(...p[0])
      for (let i = 1; i < p.length; i++) c.lineTo(...p[i])
      c.closePath()
    }
    c.lineJoin = 'round'
    for (const [w, tone] of [
      [5.6, '#140000'],
      [3.5, '#3a0000'],
      [1.94, '#8c0000'],
      [0.86, '#e20000'],
    ]) {
      c.strokeStyle = tone
      c.lineWidth = w
      c.stroke()
    }
    c.globalCompositeOperation = 'lighter'
    for (const [u, v, r, power] of lights) {
      if (out(u, v, r)) continue
      const g = c.createRadialGradient(u, v, 0, u, v, r)
      for (const [t, green, blue] of [
        [0, 228, 142],
        [0.21, 175, 45],
        [0.51, 68, 0],
        [0.82, 9, 0],
        [1, 0, 0],
      ])
        g.addColorStop(t, `rgb(0 ${green * power} ${blue * power})`)
      c.fillStyle = g
      c.fillRect(u - r, v - r, r * 2, r * 2)
    }
  }
}
