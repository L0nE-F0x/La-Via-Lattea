import * as T from 'three/webgpu'
import { Batch, clamp, disposeGroup, group, mesh, random } from './geometry.js'
import { powder, sheet } from './craft.js'
import { darkness } from './daylight.js'
import { halfTrack, rearAxle, frontAxle } from './base-ground.js'
import { releaseAfterUpload } from './texture-memory.js'

// One shared sheet for the ticket office, parking space and three kinds
// of doorway. Coordinates within each tile are in metres from its fixture.
const office = [352, 154, 48, -7.25, -3, 7.25, 9.85]
const parking = [864, 200, 60, -2.59, -3.24, 2.59, 7.24]
const approaches = [168, 504, 840].map((u) => [u, 654, 60, -2.75, -0.14, 2.75, 6.03])

function impressions(counter, skis) {
  const canvas = document.createElement('canvas')
  const skiX = skis.position.x
  const skiZ = skis.position.z
  const guestSpots = counter.userData.guests.map(({ root }) => [root.position.x, root.position.z])
  const paint = () => {
    canvas.width = canvas.height = 1024
    const ctx = canvas.getContext('2d')
    const rng = random(8382)
  function tile([u, v, scale, x, z, right, bottom]) {
    ctx.save()
    ctx.setTransform(scale, 0, 0, scale, u, v)
    ctx.beginPath()
    ctx.rect(x, z, right - x, bottom - z)
    ctx.clip()
  }
  function shade(x, z, w, d, alpha, ink = '#091734') {
    ctx.save()
    ctx.translate(x, z)
    ctx.scale(w, d)
    ctx.globalAlpha = alpha
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
    g.addColorStop(0, ink)
    g.addColorStop(1, ink + '00')
    ctx.fillStyle = g
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
  }
  // A scattering of scuffed ice, grit and little bright chips at the
  // edge of each compacted patch. Most chips gather near its centre.
  function scuff(x, z, w, d, count) {
    for (let i = 0; i < count; i++) {
      const u = (rng() - rng()) * w,
        v = (rng() - rng()) * d
      const r = 0.014 + rng() ** 3 * 0.057
      ctx.fillStyle = rng() < 0.45 ? '#fbfdff68' : rng() < 0.42 ? '#523d312e' : '#45587e3b'
      ctx.fillRect(x + u, z + v, r, r * (0.31 + rng()))
    }
  }
  function path(x, z, u, v, strength) {
    const dist = Math.hypot(u - x, v - z)
    ctx.save()
    ctx.translate(x, z)
    ctx.rotate(-Math.atan2(u - x, v - z))
    shade(0, dist * 0.41, 0.735, dist * 0.58, strength * 0.22, '#354865')
    let side = 1
    for (let t = 0; t < dist; t += 0.364 + rng() * 0.2) {
      ctx.save()
      side *= -1
      ctx.translate(side * 0.131 + (rng() - 0.5) * 0.145 + Math.sin(t * 1.8) * 0.094, t)
      ctx.rotate((rng() - 0.5) * 0.56 + side * 0.12)
      ctx.globalAlpha = strength * (0.29 + rng() * 0.71) * clamp((dist - t) / 1.45)
      // Split the heel from the tread and catch light on the raised rim.
      for (const [offset, ink] of [
        [-0.027, '#ffffff'],
        [0, '#334469'],
      ]) {
        ctx.fillStyle = ink
        ctx.beginPath()
        ctx.roundRect(-0.072 + offset, -0.157 + offset, 0.147, 0.189, 0.061)
        ctx.roundRect(-0.065 + offset, 0.058 + offset, 0.133, 0.104, 0.035)
        ctx.fill()
      }
      ctx.fillStyle = '#aec4da'
      for (let j = 0; j < 3; j++) ctx.fillRect(-0.05, -0.111 + j * 0.044, 0.105, 0.018)
      ctx.restore()
    }
    ctx.restore()
  }

  tile(office)
  for (const s of [-1, 1]) {
    shade(s * 1.94, 0, 0.9, 2.83, 0.72)
    shade(s * 1.85, 1.5, 0.89, 0.71, 0.53)
    shade(0, s * 1.41, 3.34, 0.69, 0.69)
  }
  const x = skiX,
    z = skiZ
  shade(x, z + 0.15, 1.94, 0.74, 0.69)
  for (const [gx, gz] of guestSpots) {
    shade(gx, gz, 0.88, 0.69, 0.47)
    for (const s of [-1, 1]) shade(gx, gz + s * 0.126, 0.277, 0.186, 0.74)
    scuff(gx, gz, 0.77, 0.75, 68)
  }
  shade(0, 2.09, 2.05, 1.42, 0.39, '#4b4141')
  shade(x, 1.85, 1.91, 1.06, 0.19, '#505b68')
  for (const end of [-5.9, -2.4, -0.68, 1.2, 3.2, 4.2, 6.6])
    path((rng() - 0.5) * 1.4, 1.92 + rng() * 0.3, end, 7.3 + rng() * 2.1, 0.32 + rng() * 0.12)
  path(x, 1.71, -0.32, 2.51, 0.39)
  path(x - 0.54, 1.73, -6.6, 7.4, 0.49)
  path(4.98, 3.18, 5.03, 8.95, 0.46)
  path(0.25, 2.27, 6.69, 4.3, 0.39)
  scuff(0, 2.46, 2.14, 1.66, 790)
  scuff(x, 1.73, 1.71, 1.06, 281)
  ctx.restore()

  tile(parking)
  shade(0, 0.75, 2.52, 4.9, 0.41, '#474852')
  for (const s of [-1, 1]) {
    const x = s * halfTrack
    for (const z of [rearAxle, frontAxle]) {
      shade(x, z, 0.55, 0.73, 0.67, '#211e22')
      scuff(x, z, 0.62, 0.82, 202)
    }
    // Reverse into the space. The ruts turn together beyond the bumper.
    for (let z = rearAxle - 0.19; z < 7.1; z += 0.093) {
      const bend = Math.max(0, z - 2.19)
      const offset = x + bend ** 2 * 0.042
      ctx.save()
      ctx.translate(offset, z)
      ctx.rotate(-Math.atan(bend * 0.084))
      ctx.globalAlpha = clamp((7.1 - z) / 2.82) * (0.46 + rng() * 0.42)
      ctx.fillStyle = '#514e50aa'
      ctx.fillRect(-0.145, -0.05, 0.29, 0.104)
      for (const k of [-1, 1]) {
        ctx.fillStyle = k === 1 ? '#eff5f99c' : '#35486979'
        ctx.fillRect(k * (0.176 + rng() * 0.025) - 0.025, -0.061, 0.05, 0.12)
        ctx.fillStyle = '#222c3ca9'
        ctx.beginPath()
        ctx.moveTo(0.008 * k, 0.008)
        ctx.lineTo(0.119 * k, -0.05)
        ctx.lineTo(0.119 * k, -0.003)
        ctx.lineTo(0.008 * k, 0.047)
        ctx.fill()
      }
      ctx.restore()
      scuff(offset, z, 0.44, 0.13, 11)
    }
    path(s * 1.34, -0.3, s * 1.64, 4.75, 0.33)
    scuff(s * 1.12, 2.3, 1.22, 2.86, 338)
  }
  ctx.restore()
  for (const t of approaches) {
    tile(t)
    shade(0, 0.45, 2.73, 0.58, 0.81)
    shade(0, 1.01, 1.37, 1.08, 0.4, '#524242')
    for (const end of [-2.42, -1.48, 0.04, 1.52, 2.46])
      path((rng() - 0.5) * 1.11, 0.74, end, 3.68 + rng() * 2.19, 0.36 + rng() * 0.11)
    scuff(0, 1.32, 1.65, 1.36, 491)
    ctx.restore()
  }
  }
  paint()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  releaseAfterUpload(map, (tex) => {
    paint()
    tex.needsUpdate = true
  })
  // Multiply into the lit snow. White flecks lift the rim slightly,
  // without leaving self-lit boot prints in shadow or after dark.
  return new T.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    color: new T.Color(1.23, 1.25, 1.32),
    blending: T.MultiplyBlending,
    premultipliedAlpha: true,
  })
}

// Build only when the square changes. Project in world metres so the
// shared imprints and the raised banks follow the same surface.
function patches(owner, ground, material, light) {
  const positions = [],
    colors = [],
    uv = [],
    indices = []
  const banks = new Batch()
  const rng = random(39204)
  function site(x, z, yaw, tile) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const [u, v, scale, left, top, right, bottom] = tile
    const nx = Math.ceil((right - left) / 0.45),
      nz = Math.ceil((bottom - top) / 0.45)
    function position(a, b, h) {
      const X = x + a * c + b * s,
        Z = z - a * s + b * c
      return [X, ground(X, Z) + h, Z]
    }
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const a = left + ((right - left) * i) / nx,
          b = top + ((bottom - top) * j) / nz
        const k = positions.length / 3
        positions.push(...position(a, b, 0.018))
        uv.push((u + a * scale) / 1024, 1 - (v + b * scale) / 1024)
        if (light) {
          // Twin lanterns and the softer wash of light through the door.
          const spill = Math.exp(-((Math.abs(a) - 1.24) ** 2 + (b - 0.68) ** 2) * 0.94)
          const pane = Math.exp(-(a * a * 0.49 + (b - 1.04) ** 2 * 0.41))
          const gain = (spill + 0.68 * pane) * clamp((2.72 - Math.abs(a)) * 1.95) * clamp(b * 2.5)
          colors.push(gain, gain * 0.45, gain * 0.15)
        }
        if (i && j) indices.push(k - nx - 2, k - 1, k - nx - 1, k - nx - 1, k - 1, k)
      }

    // Low, broken ridges of pushed snow. The skirts tuck below the
    // terrain and the crests vary along each wall or wheel track.
    return (a, b, width, depth, height, tint = 0xe1e8f5) => {
      const n = Math.max(4, Math.ceil(depth * 6)),
        m = Math.max(4, Math.ceil(width * 6))
      const phase = rng() * 13
      sheet(
        banks,
        n,
        m,
        (i, j) => {
          const dx = (2 * j) / m - 1,
            dz = (2 * i) / n - 1
          const core = Math.max(0, 1 - dx ** 2 - dz ** 2)
          const ripple = Math.sin(phase + dx * width * 6.6 + dz * depth * 4.3)
          const h = (height + 0.055) * Math.sqrt(core) * (0.86 + ripple * 0.13 + rng() * 0.23)
          return position(a + dx * width * 0.5, b + dz * depth * 0.5, h - 0.055)
        },
        tint,
      )
    }
  }
  function finish() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(indices)
    const marks = mesh(g, material, owner)
    marks.castShadow = marks.receiveShadow = false
    mesh(banks.geom(), powder, owner)
    if (light) {
      g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      const spill = mesh(g, light, owner)
      spill.castShadow = spill.receiveShadow = false
      spill.renderOrder = -1
      return spill
    }
  }
  return { site, finish }
}

export function villageSnow(scene, counter, skis, vehicle, ground) {
  const square = group(scene),
    street = group(scene)
  const light = new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: T.AdditiveBlending,
  })
  let material, spill
  function base() {
    disposeGroup(square)
    material ??= impressions(counter, skis)
    const batch = patches(square, ground, material)
    const { x, z } = counter.position
    const drift = batch.site(x, z, counter.rotation.y, office)
    const ridge = batch.site(vehicle.position.x, vehicle.position.z, vehicle.rotation.y, parking)
    drift(skis.position.x, skis.position.z + 0.22, 3.03, 0.87, 0.125)
    ridge(0, -2.58, 4.72, 1.16, 0.29)
    for (const s of [-1, 1]) {
      drift(2.07 * s, 0.21, 0.82, 3.55, 0.27)
      drift(1.88 * s, 1.55, 1.57, 0.84, 0.19)
      ridge(1.89 * s, -1.08, 0.94, 4.52, 0.168)
      ridge(0.974 * s, 1.77, 0.23, 4.89, 0.062, 0xcdd2dc)
      for (const z of [rearAxle, frontAxle]) ridge(0.901 * s, z, 0.39, 0.76, 0.11, 0xb7b6b7)
    }
    batch.finish()
  }
  function doors(entries) {
    spill?.removeFromParent()
    spill = null
    disposeGroup(street)
    if (!entries.length) return
    const batch = patches(street, ground, material, light)
    for (const { wall, yaw, kind } of entries) {
      const drift = batch.site(...wall, yaw, approaches[kind === 'shop' ? 0 : kind === 'cafe' ? 1 : 2])
      for (const s of [-1, 1]) drift(1.38 * s, 0.32, 1.19, 0.64, 0.124)
    }
    spill = batch.finish()
  }
  function update(distance, driving) {
    square.visible = distance < 72 && !driving
    if (spill) {
      light.opacity = darkness.value * 0.22
      spill.visible = light.opacity > 0
    }
  }
  return { base, doors, update }
}
