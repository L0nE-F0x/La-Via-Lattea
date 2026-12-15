import * as T from 'three/webgpu'
import { normalViewGeometry } from 'three/tsl'
import { Batch, V, random } from './geometry.js'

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

export function trunk(instanced) {
  const c = canvas(256, 1024),
    ctx = c.getContext('2d'),
    rng = random(1421)
  ctx.fillStyle = '#604236'
  ctx.fillRect(0, 0, c.width, c.height)
  // Plates of bark split along the grain. A ridge beside the fissure catches
  // the light. Repeat twice along the stem to hold detail at eye level.
  for (let i = 0; i < 3800; i++) {
    const x = rng() * 256,
      y = rng() * 1100 - 76,
      w = 0.9 + rng() ** 2 * 6.2,
      h = 5 + rng() ** 2 * 53
    const k = x + 4 * Math.sin(y * 0.027)
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(k - w * 0.47, y + h * 0.28)
    ctx.lineTo(k - w * 0.4, y + h * 0.81)
    ctx.lineTo(x, y + h)
    ctx.lineTo(x + w * 0.6, y + h * 0.23)
    ctx.closePath()
    ctx.fillStyle = ['#9b7957ae', '#32201cb9', '#ad948886', '#4b281b99', '#1c1a1ccc'][i % 5]
    ctx.fill()
    ctx.lineWidth = 0.55
    ctx.strokeStyle = '#2f1f1caa'
    ctx.stroke()
  }
  const bark = brush(c)
  bark.wrapT = T.RepeatWrapping
  bark.repeat.y = 2
  const wood = new T.CylinderGeometry(0.019, 0.225, 12, 16, 12, true)
  const p = wood.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i) + 6,
      z = p.getZ(i)
    const a = Math.atan2(x, z)
    const flare = Math.exp(-y * 1.48)
    const r = 1 + 0.055 * Math.cos(a * 6 + y * 0.27) + (0.67 + 0.33 * Math.sin(a * 5)) * flare
    p.setXYZ(i, x * r + 0.056 * Math.sin(y * 0.9), y, z * r + 0.035 * Math.sin(y * 1.1))
  }
  wood.computeVertexNormals()
  return instanced(wood, new T.MeshLambertMaterial({ map: bark }), 480, true)
}

// Four boughs per species share an atlas. Each fan of needles or bare tips
// grows out of a secondary branch, with powder settling on the upper side.
function sprig(seed, larch, load) {
  const rng = random(seed),
    c = canvas(512, 256),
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
  const stem = (f) => 99 + 25 * Math.sin(f * 2.48)
  const needles = larch
    ? ['#744124', '#9e5227', '#b86f33', '#d99652']
    : ['#0e2525', '#123129', '#1d4234', '#2d5742', '#547554']
  for (let i = 0; i < 24; i++) {
    const f = i / 24
    line(
      f * 488,
      stem(f),
      ((i + 1) / 24) * 488,
      stem((i + 1) / 24),
      2 + (1 - f) * (larch ? 6 : 10),
      '#583c2d',
    )
  }
  const count = larch ? 25 : 43
  for (let j = 0; j < count; j++) {
    const f = (j + rng() * 0.6) / count,
      x = f * 467,
      y = stem(f)
    const scale = (1.2 - f * 0.83) * (0.72 + rng() * 0.48)
    const a = (48 + 54 * rng()) * scale
    const b = (rng() * 110 - (larch ? 79 : 26)) * scale
    const X = x + a,
      Y = y + b
    line(x, y, X, Y, 3.5 * scale, larch ? '#623c27' : '#31322c')
    for (let k = 0; k < (larch ? 8 : 14); k++) {
      const t = rng(),
        u = x + t * a,
        v = y + t * b
      const dx = (rng() * 33 + 15) * scale
      const dy = (rng() * (larch ? 76 : 89) - (larch ? 58 : 21)) * scale
      const color = needles[Math.floor(rng() * needles.length)]
      line(u, v, u + dx, v + dy, larch ? 1.5 : 2.6, color)
      for (let n = 0; n < (larch ? 3 : 13); n++) {
        const s = rng(),
          q = u + dx * s,
          r = v + dy * s
        const m = (1 - 0.62 * s) * scale
        const endX = q + (rng() * 28 - 5) * m,
          endY = r + (rng() * 45 - (larch ? 34 : 15)) * m
        line(q, r, endX, endY, larch ? 1.15 : 1.94, needles[Math.floor(rng() * needles.length)])
      }
    }
    if (rng() > load) continue
    for (let i = 0; i < 5; i++) {
      const t = rng() * 0.9
      const tx = x + t * a,
        ty = y + t * b
      const w = (6 + rng() * 16) * scale * (larch ? 0.43 : 1.09)
      const tint = ctx.createLinearGradient(tx, ty - w * 1.2, tx, ty + w * 0.8)
      tint.addColorStop(0, '#fffdf1')
      tint.addColorStop(0.56, '#cfdae9')
      tint.addColorStop(1, '#768bb4')
      line(tx, ty - 2, tx + w * 0.83, ty - 3 + b * 0.074, w * 1.75, tint)
      for (let n = 0; n < 9; n++) {
        const p = tx + rng() * w * 1.55,
          q = ty + rng() * w
        line(p, q, p + 2, q + rng() * 6, 1 + rng() * 3.2, tint)
      }
    }
  }
  return c
}

function boughs(rng, larch, loaded) {
  const n = larch ? 91 : loaded ? 163 : 138
  const limbs = []
  for (let i = 0; i < n; i++) {
    const t = i / n,
      angle = i * 2.4 + rng() * 0.84
    const radius = (1.74 + rng() * 1.6) * (1 - t * 0.963) ** 0.694
    const drop = (larch ? -0.07 + rng() * 0.15 : rng() * 0.34 + (loaded ? 0.155 : 0.068)) * radius
    const y = 1.54 + t * 10.45 + rng() * 0.39 + (loaded ? 0.16 : 0)
    const lift = (larch ? 0.64 : 0.16) * rng() + t * 0.112
    const bow = (rng() - 0.5) * radius * 0.36
    limbs.push({
      t,
      radius,
      drop,
      y,
      lift,
      bow,
      u: Math.cos(angle),
      v: Math.sin(angle),
      index: Math.floor(rng() ** (loaded ? 0.49 : 1.17) * 4),
      tint: 0.66 + t * 0.18 + rng() * 0.38,
    })
  }
  return limbs
}

function nearTree(rng, limbs, larch) {
  const pos = [],
    colors = [],
    uv = [],
    faces = []
  const branch = new Batch()
  const cap = new T.SphereGeometry(1, 7, 5)
  const points = cap.attributes.position
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i),
      y = points.getY(i),
      z = points.getZ(i)
    const d = 1 + 0.17 * Math.sin(x * 6.4 + z * 2) + 0.076 * Math.sin(x + y * 5.6)
    points.setXYZ(i, x * d, y * d + 0.09 * Math.sin(z * 7), z * d)
  }
  cap.computeVertexNormals()
  for (const { u, v, y, radius: r, t, drop, lift, bow, index, tint } of limbs) {
    function height(f) {
      return y - drop * Math.sin(f * 1.895) + f ** 3 * lift
    }
    function point(f) {
      const d = bow * f * f
      return V(u * f * r - v * d, height(f) + (0.046 - 0.042 * Math.sin(f * 2.48)) * r, v * f * r + u * d)
    }
    // A curved spray hangs from the spine and a second plane fans out
    // sideways. The crown bends a little less under its load.
    for (const angle of [rng() * 0.94 - 0.47, 1.29 + rng() * 0.5]) {
      const start = pos.length / 3
      const roll = (rng() - 0.5) * 0.78
      for (let j = 0; j <= 3; j++) {
        const f = j / 3,
          h = height(f),
          l = f * r
        for (const sign of [-1, 1]) {
          const d = sign * r * (0.211 + f * 0.102)
          const side = d * Math.sin(angle + f * roll) + bow * f * f
          pos.push(u * l - v * side, h + d * Math.cos(angle + f * roll), v * l + u * side)
          uv.push(f, (3 - index + sign * 0.5 + 0.5) / 4)
          const k = tint * (0.24 + 0.75 * f + 0.097 * sign)
          colors.push(k, k, k)
        }
        const k = start + j * 2
        if (j) faces.push(k - 2, k - 1, k, k - 1, k + 1, k)
      }
    }
    // Give nearby boughs a woody core. Attach separate, slightly overlapping
    // snow pillows along each segment instead of stretching a strip to the tip.
    if (r < 0.46) continue
    for (let j = 0; j < 3; j++) {
      const a = point(j / 3),
        b = point((j + 1) / 3)
      const k = (larch ? 0.009 : 0.013) * r
      branch.line(0x5e3f2c, a.x, a.y, a.z, b.x, b.y, b.z, k * (1 - j * 0.3), k * (0.7 - j * 0.3), 4)
      if (larch || rng() > 0.21 + 0.17 * index) continue
      const t = 0.17 + 0.59 * rng(),
        midpoint = a.clone().lerp(b, t)
      const width = (0.035 + rng() * 0.043) * r
      const radius = width * (0.44 + rng() * 0.28)
      const tint = 0.23 + (0.59 * (t + j)) / 3
      const color = new T.Color(0.88 * tint, 0.94 * tint, tint)
      const q = new T.Quaternion().setFromUnitVectors(V(1, 0, 0), b.sub(a).normalize())
      branch.add(cap, color, midpoint.x, midpoint.y + radius * 0.42, midpoint.z, r * 0.11, radius, width, q)
      if (rng() > 0.42) continue
      branch.add(
        cap,
        color,
        midpoint.x - v * width * 0.73,
        midpoint.y,
        midpoint.z + u * width * 0.73,
        r * 0.078,
        radius * 0.94,
        width * 0.75,
        q,
      )
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.setIndex(faces)
  g.computeVertexNormals()
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  // Light as a rounded canopy to avoid alternating bright and dark planes.
  const normal = g.attributes.normal
  for (let i = 0; i < normal.count; i++) {
    const f = normal.getY(i) < 0 ? -1 : 1
    const n = V(
      normal.getX(i) * f * 0.32 + pos[i * 3] * 0.42,
      0.73,
      normal.getZ(i) * f * 0.32 + pos[i * 3 + 2] * 0.42,
    ).normalize()
    normal.setXYZ(i, n.x, n.y, n.z)
  }
  return { leaves: g, branch: branch.geom() }
}

function distantTree(limbs, sprigs) {
  // Project the same bough layout onto two perpendicular faces. Back
  // branches draw first and darker to suggest depth through the canopy.
  const c = canvas(768, 640),
    ctx = c.getContext('2d')
  const pos = [],
    uv = [],
    faces = [],
    normals = []
  for (let a = 0; a < 2; a++) {
    const x = a * 384 + 192
    const depth = (limb) => (a ? limb.u : limb.v)
    ctx.fillStyle = '#654534'
    ctx.beginPath()
    ctx.moveTo(x, 16)
    ctx.lineTo(x - 10, 640)
    ctx.lineTo(x + 10, 640)
    ctx.fill()
    for (const b of [...limbs].sort((a, b) => depth(a) - depth(b))) {
      const side = a ? b.v : b.u
      const r = b.radius * 51.2
      ctx.save()
      ctx.translate(x, 640 - 51.2 * b.y)
      ctx.scale(Math.sign(side), 1)
      const run = r * (0.32 + 0.68 * Math.abs(side))
      const sag = (b.drop - 0.63 * b.lift) * 51.2
      ctx.rotate(Math.atan2(sag, run))
      ctx.drawImage(
        sprigs[b.index + (depth(b) < -0.2 ? 4 : 0)],
        0,
        -r * 0.231,
        Math.hypot(run, sag),
        r * 0.551,
      )
      ctx.restore()
    }
    for (const t of [0, 1]) {
      for (let j = -1; j <= 1; j++) {
        const n = V(a ? 0 : j, 0.77, a ? j : 0).normalize()
        normals.push(n.x, n.y, n.z)
        pos.push(a ? 0 : j * 3.75, t * 12.5, a ? j * 3.75 : 0)
        uv.push((a + (j + 1) * 0.5) * 0.5, t)
      }
    }
    for (const k of [a * 6, a * 6 + 1]) faces.push(k, k + 1, k + 3, k + 1, k + 4, k + 3)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(faces)
  return { geometry: g, map: brush(c) }
}

export function conifer(instanced, species, small, crust) {
  const larch = species === 'larch',
    loaded = species === 'snowy'
  const rng = random(larch ? 36 : loaded ? 3709 : 35)
  const atlas = canvas(512, 1024),
    ctx = atlas.getContext('2d')
  const sprigs = [0.19, 0.48, 0.71, 0.92].map((load, i) => {
    const c = sprig(
      (larch ? 202 : loaded ? 1092 : 941) + i,
      larch,
      larch ? load * 0.53 : loaded ? 0.29 + 0.71 * load : load,
    )
    ctx.drawImage(c, 0, i * 256)
    return c
  })
  sprigs.push(
    ...sprigs.map((sprig) => {
      const c = canvas(512, 256),
        ctx = c.getContext('2d')
      ctx.drawImage(sprig, 0, 0)
      ctx.globalCompositeOperation = 'source-atop'
      ctx.fillStyle = '#0c1a32a1'
      ctx.fillRect(0, 0, 512, 256)
      return c
    }),
  )
  const limbs = boughs(rng, larch, loaded)
  const { leaves, branch } = nearTree(rng, limbs, larch)
  const distant = distantTree(limbs, sprigs)
  function material(map, alphaTest, vertexColors = false) {
    const mat = new T.MeshLambertNodeMaterial({ map, vertexColors, alphaTest, side: T.DoubleSide })
    mat.normalNode = normalViewGeometry
    return mat
  }
  const close = instanced(leaves, material(brush(atlas), 0.29, true), 215, true)
  const far = instanced(distant.geometry, material(distant.map, 0.19), small ? 16000 : 35000)
  const branches = instanced(branch, crust, 110)
  return { close, far, branches }
}
