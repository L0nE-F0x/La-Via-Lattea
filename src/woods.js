import * as T from 'three/webgpu'
import { Batch, V, random, clamp } from './geometry.js'

function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
function brush(c) {
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 2
  return tex
}
// Draw irregular sprigs, needles and deposits of powder into a reusable branch map.
// This keeps fine branch detail even at a few metres without tessellating each needle.
function branch(seed, larch) {
  const rng = random(seed),
    c = canvas(384, 184),
    ctx = c.getContext('2d')
  ctx.lineCap = 'round'
  function line(x, y, u, v, width, color) {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(u, v)
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()
  }
  const stem = (f) => 51 + 48 * Math.sin(f * 2.45)
  line(1, 51, 203, 95, larch ? 6 : 12, '#67442a')
  line(196, 95, 368, 81, larch ? 3 : 5, '#75523b')
  for (let j = 0; j < 30; j++) {
    const f = j / 30,
      x = f * 350,
      y = stem(f),
      r = 1.05 - f * 0.78
    const X = x + (rng() * 50 + 43) * r,
      Y = y + (rng() * 71 + 8) * r
    line(x, y, X, Y, 3 * r + 1, larch ? '#805535' : '#173938')
    for (let k = 0; k < (larch ? 11 : 39); k++) {
      const t = rng(),
        u = x + t * (X - x),
        v = y + t * (Y - y)
      const w = (rng() * 33 + 16) * r
      const tone = larch ? (rng() > 0.55 ? '#9d6539' : '#cc9158') : rng() > 0.4 ? '#254440' : '#1a3433'
      line(u, v, u + rng() * 15 + w * 0.35, v + w * (rng() - 0.19), larch ? 1 : 3, tone)
      if (!larch && rng() > 0.53) line(u, v, u + rng() * 27, v - rng() * 10, 2.4, '#426057')
    }
  }
  // Cluster the snow on top, leaving the hanging foliage visible.
  for (let j = 0; j < 10; j++) {
    const f = (j + rng() * 0.8) * 0.1,
      x = f * 338,
      y = stem(f),
      r = (1.1 - f * 0.69) * (larch ? 0.35 : 1)
    if (rng() < (larch ? 0.62 : 0.27)) continue
    for (let k = 0; k < 9; k++) {
      const a = x + rng() * 36,
        b = y - rng() * 14 * r + Math.sin(a * 0.3) * 3
      const size = (14 + rng() * 23) * r
      line(a, b + size * 0.46, a + size * 0.52, b + size * 0.59, size, '#849ac3')
      line(a, b, a + size * 0.52, b + size * 0.13, size, '#c5d3e6')
      line(a, b - size * 0.34, a + size * 0.46, b - size * 0.26, size * 0.52, '#fffaf3')
    }
  }
  return c
}
function closePine(rng, larch) {
  const pos = [],
    uv = [],
    colors = [],
    faces = []
  for (let i = 0; i < 112; i++) {
    const t = i / 112,
      y = 1.45 + t * 10.6 + rng() * 0.35,
      a = i * 2.4 + rng() * 0.49
    const r = (1.55 + rng() * 1.81) * (1 - t * 0.93) ** 0.69
    const drop = (rng() * 0.49 + 0.026) * r
    const u = Math.cos(a),
      v = Math.sin(a)
    const tint = 0.68 + rng() * 0.49
    // Each hanging bough is two bent, crossed ribbons.
    for (const angle of [0.13, 1.44]) {
      const start = pos.length / 3
      for (let j = 0; j <= 3; j++) {
        const f = j / 3,
          l = f * r,
          h = y - drop * Math.sin(f * 1.73)
        for (const sign of [-1, 1]) {
          const d = sign * r * 0.24
          pos.push(u * l - v * d * Math.sin(angle), h + d * Math.cos(angle), v * l + u * d * Math.sin(angle))
          uv.push(f, sign * 0.5 + 0.5)
          const k = tint * (0.43 + 0.51 * f)
          colors.push(k, k, k)
        }
        const k = start + j * 2
        if (j) faces.push(k - 2, k - 1, k, k - 1, k + 1, k)
      }
    }
  }
  const g = new T.BufferGeometry()
  for (const [key, arr, n] of [
    ['position', pos, 3],
    ['uv', uv, 2],
    ['color', colors, 3],
  ])
    g.setAttribute(key, new T.Float32BufferAttribute(arr, n))
  g.setIndex(faces)
  g.computeVertexNormals()
  // Blend card normals upward for a consistent sunlit canopy.
  const normal = g.attributes.normal
  for (let i = 0; i < normal.count; i++) {
    const f = normal.getY(i) < 0 ? -1 : 1
    const n = V(normal.getX(i) * f * 0.6, 0.76, normal.getZ(i) * f * 0.6).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
  }
  return g
}
function distantPine(rng, sprig) {
  const c = canvas(300, 540),
    ctx = c.getContext('2d')
  ctx.fillStyle = '#654534'
  ctx.fillRect(146, 20, 8, 520)
  for (let i = 0; i < 129; i++) {
    const t = i / 129,
      k = (1 - t * 0.94) ** 0.72,
      r = (76 + rng() * 65) * k
    const side = i % 2 ? 1 : -1
    ctx.save()
    ctx.translate(150, 479 - 458 * t)
    ctx.scale(side, 1)
    ctx.rotate(0.08 + rng() * 0.55)
    ctx.drawImage(sprig, 0, -r * 0.17, r, r * 0.45)
    ctx.restore()
  }
  return c
}
function shadowBrush() {
  const c = canvas(64, 96),
    ctx = c.getContext('2d')
  const shade = ctx.createRadialGradient(32, 69, 0, 32, 69, 30)
  shade.addColorStop(0, '#000d')
  shade.addColorStop(1, '#0000')
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, 64, 96)
  ctx.fillStyle = '#000d'
  ctx.beginPath()
  ctx.moveTo(32, 0)
  for (const side of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      const t = side === -1 ? j : 7 - j
      ctx.lineTo(32 + side * (3 + t * 2), 8 + t * 7)
      ctx.lineTo(32 + side * (1 + t * 1.6), 5 + t * 7)
    }
  }
  ctx.fill()
  return c
}
export function woodland(scene, { height, land, shade }, houses = [], contacts = []) {
  const small = matchMedia('(pointer:coarse)').matches
  const card = new T.PlaneGeometry(7.38, 12)
  card.translate(0, 6, 0)
  const cross = new Batch()
    .add(card, 0xffffff)
    .add(card, 0xffffff, 0, 0, 0, 1, 1, 1, new T.Quaternion().setFromAxisAngle(V(0, 1, 0), 1.57))
    .geom()
  cross.setAttribute(
    'uv',
    new T.Float32BufferAttribute([...card.attributes.uv.array, ...card.attributes.uv.array], 2),
  )
  function instanced(geometry, material, count, castShadow = false) {
    const mesh = new T.InstancedMesh(geometry, material, count)
    mesh.frustumCulled = false
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  const bark = new T.CylinderGeometry(0.037, 0.225, 11.9, 8)
  bark.translate(0, 5.95, 0)
  const trunks = instanced(bark, new T.MeshLambertMaterial({ color: 0x5d3c2b }), 260, true)
  const trees = [false, true].map((larch, i) => {
    const sprig = branch(108 + i, larch),
      rng = random(35 + i)
    const close = instanced(
      closePine(rng, larch),
      new T.MeshLambertMaterial({ map: brush(sprig), vertexColors: true, alphaTest: 0.34, side: T.DoubleSide }),
      200,
      true,
    )
    const far = instanced(
      cross,
      new T.MeshLambertMaterial({ map: brush(distantPine(rng, sprig)), alphaTest: 0.155, side: T.DoubleSide }),
      small ? 10000 : 25000,
    )
    return { close, far }
  })
  const obj = new T.Object3D(),
    shadow = shadowBrush()
  let px = 1e6,
    pz = 1e6,
    angle = 0
  const extent = small ? 76 : 119
  return (x, z) => {
    const light = shade.direction.value
    if (Math.hypot(x - px, z - pz) < 25 && angle === light.x) return
    px = x
    pz = z
    angle = light.x
    contacts.length = 0
    const ctx = shade.canvas.getContext('2d')
    const radius = shade.canvas.width * 1.25
    const scale = 0.4
    shade.origin.value.set(x, z)
    ctx.resetTransform()
    ctx.clearRect(0, 0, 2 * radius, 2 * radius)
    const azimuth = Math.atan2(-light.x, light.z)
    const strength = Math.min(2, Math.hypot(light.x, light.z) / light.y)
    trees.forEach(({ close, far }) => {
      close.count = far.count = 0
    })
    trunks.count = 0
    for (let a = Math.floor(x / 7) - extent; a < x / 7 + extent; a++)
      for (let b = Math.floor(z / 7) - extent; b < z / 7 + extent; b++) {
        const rng = random(Math.imul(a, 7049383) ^ Math.imul(b, 85115771))
        const X = (a + rng()) * 7,
          Z = (b + rng()) * 7,
          d2 = (X - x) ** 2 + (Z - z) ** 2
        const mask = land(X, Z)
        if (mask > 1 || d2 > (7 * extent) ** 2) continue
        const edge =
          mask === 0 &&
          (land(X + 8, Z) === 3 || land(X - 8, Z) === 3 || land(X, Z - 8) === 3 || land(X, Z + 8) === 3)
        if (rng() > (mask === 1 ? 0.88 : edge ? 0.23 : 0.053)) continue
        const h = height(X, Z)
        if (h > 2240 + rng() * 118) continue
        plant(X, Z, h, d2, rng, 1)
      }
    function plant(X, Z, h, d2, rng, size) {
      const larch = rng() > 0.76
      const type = trees[+larch],
        m = d2 < (small ? 35 : 54) ** 2 ? type.close : type.far
      if (m.count >= m.instanceMatrix.count) return
      const k = size * (0.48 + rng() * 0.99) * clamp((2420 - h) / 210, 0.45, 1)
      if (d2 < 45 ** 2) contacts.push([X, Z, 0.33 + 0.21 * k])
      const breadth = 0.84 + rng() * 0.45
      obj.position.set(X, h - 0.56, Z)
      obj.scale.set(k * breadth, k, k * breadth)
      obj.rotation.set((rng() - 0.5) * 0.11, rng() * 6.28, (rng() - 0.5) * 0.11)
      obj.updateMatrix()
      m.setMatrixAt(m.count++, obj.matrix)
      if (m === type.close && trunks.count < trunks.instanceMatrix.count)
        trunks.setMatrixAt(trunks.count++, obj.matrix)
      if (d2 < radius * radius) {
        ctx.setTransform(scale, 0, 0, scale, (radius + X - x) * scale, (radius + Z - z) * scale)
        ctx.rotate(azimuth)
        ctx.drawImage(shadow, -6 * k, -15 * k * strength, 12 * k, 20 * k * strength)
      }
    }
    // Small gardens and stands around the town. Keep mapped buildings, road
    // verges, stations and piste clearings free of additional trees.
    for (const [X, Z, w, d, rot, n] of houses) {
      if (Math.abs(X - x) > 1470 || Math.abs(Z - z) > 1470) continue
      const rng = random(Math.imul(X * 10, 434281) ^ Math.imul(Z * 10, 224957))
      if (rng() > 0.18) {
        const a = rng() * Math.PI * 2,
          r = 5 + Math.max(w, d) * 0.57
        const centerX = X + Math.sin(a) * r,
          centerZ = Z + Math.cos(a) * r
        const nTrees = 6 + Math.round(rng() * 7)
        for (let i = 0; i < nTrees; i++) {
          const u = centerX + (rng() - 0.5) * 19,
            v = centerZ + (rng() - 0.5) * 19
          if (land(u, v) !== 0) continue
          const d2 = (u - x) ** 2 + (v - z) ** 2
          if (d2 > 1430 ** 2) continue
          plant(u, v, height(u, v), d2, rng, 1.04)
        }
      }
      if (Math.abs(X - x) > radius || Math.abs(Z - z) > radius) continue
      ctx.setTransform(scale, 0, 0, scale, (radius + X - x) * scale, (radius + Z - z) * scale)
      const reach = (3 * n) / Math.max(0.38, light.y)
      for (const f of [0, 0.35, 0.7, 1]) {
        ctx.save()
        ctx.translate(-light.x * f * reach, -light.z * f * reach)
        ctx.rotate(-rot)
        ctx.fillStyle = f ? '#0007' : '#000b'
        ctx.fillRect(-w * 0.53, -d * 0.53, w * 1.06, d * 1.06)
        ctx.restore()
      }
    }
    shade.texture.needsUpdate = true
    for (const { close, far } of trees) close.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true
    trunks.instanceMatrix.needsUpdate = true
  }
}
