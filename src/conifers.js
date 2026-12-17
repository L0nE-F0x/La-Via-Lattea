import * as T from 'three/webgpu'
import { normalViewGeometry } from 'three/tsl'
import { Batch, V, random } from './geometry.js'

import { canvas, paintTree } from './tree-art.js'
import { releaseAfterUpload } from './texture-memory.js'
export { cutout } from './tree-art.js'

function brush(c) {
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 2
  return tex
}

function paintBark(c) {
  c.width = 256
  c.height = 1024
  const ctx = c.getContext('2d'),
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
}

export function trunk(instanced) {
  const c = canvas(256, 1024)
  paintBark(c)
  const bark = brush(c)
  bark.wrapT = T.RepeatWrapping
  bark.repeat.y = 2
  releaseAfterUpload(bark, (tex) => {
    paintBark(tex.image)
    tex.needsUpdate = true
  })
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

function foliage(levels) {
  const { width, height } = levels[0]
  const tex = new T.DataTexture(levels[0].data, width, height)
  tex.mipmaps = levels
  tex.colorSpace = T.SRGBColorSpace
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.anisotropy = 2
  tex.needsUpdate = true
  return tex
}

function boughs(rng, larch, loaded) {
  const n = larch ? 104 : loaded ? 163 : 138
  const limbs = []
  for (let i = 0; i < n; i++) {
    const t = i / n,
      angle = i * 2.4 + rng() * 0.84
    // A larch crown is open and uneven, with long limbs that dip and then
    // sweep up at the ends.
    const radius =
      (larch ? 1.22 + rng() * 1.98 : 1.74 + rng() * 1.6) *
      (1 - t * (larch ? 0.91 : 0.963)) ** (larch ? 0.8 : 0.694)
    const drop = (larch ? rng() * 0.19 : rng() * 0.34 + (loaded ? 0.155 : 0.068)) * radius
    const y = 1.54 + t * 10.45 + rng() * 0.39 + (loaded ? 0.16 : 0)
    const lift = (larch ? 0.2 + 0.5 * rng() : 0.16 * rng()) + t * 0.112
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
          const k = tint * ((larch ? 0.47 : 0.24) + (larch ? 0.58 : 0.75) * f + 0.097 * sign)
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

function distantTree() {
  const pos = [],
    uv = [],
    faces = [],
    normals = []
  for (let a = 0; a < 2; a++) {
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
  return g
}

// Painting the larch crowns and preserving needle coverage at every mip
// takes longer than the rest of the forest. Run it during the terrain fetch.
// A failed worker or unavailable OffscreenCanvas uses the same painter inline.
export function prepareLarches() {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return {}
  return new Promise((resolve) => {
    let worker
    const timeout = setTimeout(() => done({}), 1800)
    function done(result) {
      clearTimeout(timeout)
      worker?.terminate()
      resolve(result)
    }
    try {
      worker = new Worker(new URL('./larch-worker.js', import.meta.url), { type: 'module' })
      worker.onmessage = (e) => done(e.data)
      worker.onerror = worker.onmessageerror = (event) => {
        event.preventDefault()
        done({})
      }
      worker.postMessage({ golden: shape('golden').limbs, bare: shape('bare').limbs })
    } catch {
      done({})
    }
  })
}

function shape(species) {
  const golden = species === 'golden',
    larch = golden || species === 'bare',
    loaded = species === 'snowy'
  const rng = random(golden ? 36 : larch ? 1187 : loaded ? 3709 : 35)
  return { rng, larch, limbs: boughs(rng, larch, loaded) }
}

const restoreCache = new Map()
function repaintSpecies(species) {
  let cached = restoreCache.get(species)
  if (!cached) {
    cached = paintTree(species, shape(species).limbs)
    restoreCache.set(species, cached)
    queueMicrotask(() => restoreCache.delete(species))
  }
  return cached
}

function coniferMaterial(species, larch, painted, slot, alphaTest, vertexColors = false) {
  const map = larch ? foliage(painted) : brush(painted)
  releaseAfterUpload(map, (tex) => {
    const rebuilt = repaintSpecies(species)[slot]
    if (larch) {
      tex.image = rebuilt[0]
      tex.mipmaps = rebuilt
    } else {
      tex.image = rebuilt
    }
    tex.needsUpdate = true
  })
  const mat = new T.MeshLambertNodeMaterial({ map, vertexColors, alphaTest, side: T.DoubleSide })
  mat.normalNode = normalViewGeometry
  return mat
}

export function conifer(instanced, species, small, crust, art) {
  const { rng, limbs, larch } = shape(species)
  const { leaves, branch } = nearTree(rng, limbs, larch)
  const maps = art ?? paintTree(species, limbs)
  // The fullest view in the resort holds 11,500 golden and 9,700 bare
  // larches, or half that within the shorter range on a phone. Partition far
  // cards into 4 quadrants so ~70% behind the camera frustum-cull cleanly.
  const stand = larch ? (small ? 8000 : 16000) : small ? 16000 : 35000
  const close = instanced(leaves, coniferMaterial(species, larch, maps.near, 'near', 0.29, true), 215, true)
  const farGeo = distantTree()
  const farMat = coniferMaterial(species, larch, maps.far, 'far', 0.19)
  // The close boughs darken inside the crown via vertex colours. Larch
  // cards bake that shade into the texture. Evergreen cards need it here.
  if (!larch) farMat.color.setScalar(0.5)
  const quadCap = Math.ceil(stand * 0.65)
  const farQuads = Array.from({ length: 4 }, (_, q) => {
    const mesh = instanced(farGeo, farMat, quadCap)
    mesh.name = species + '-far-' + q
    mesh.frustumCulled = true
    mesh.boundingBox = new T.Box3()
    mesh.boundingSphere = new T.Sphere()
    return mesh
  })
  const farSummary = new T.Object3D()
  farSummary.name = species + '-far'
  farSummary.visible = false
  Object.defineProperties(farSummary, {
    count: { get: () => farQuads[0].count + farQuads[1].count + farQuads[2].count + farQuads[3].count },
    instanceMatrix: { get: () => ({ count: stand }) },
  })
  farQuads[0].add(farSummary)
  const branches = instanced(branch, crust, 110)
  close.name = species + '-close'
  branches.name = species + '-branches'
  return { close, far: farQuads[0], farQuads, branches }
}
