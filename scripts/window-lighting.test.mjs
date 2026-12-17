import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import test from 'node:test'
import { inflateSync } from 'node:zlib'
import * as T from 'three/webgpu'
import { facade, facadeMaterial, facades, townDetail, windowSelection } from '../src/facades.js'
import { liftLines } from '../src/lift-lines.js'
import { entrances } from '../src/entrances.js'
import { fitDoor, villageSurface } from '../src/base-ground.js'
import { createSnowSurface } from '../src/snow-surface.js'
import { at, distance, point, prepare } from '../src/routes.js'
import { height } from './height.mjs'

test('the chalet beside Standard gains detail before the park gate and keeps it on the approach', () => {
  const atlas = JSON.parse(readFileSync('public/atlas.json', 'utf8'))
  const run = prepare(atlas.runs[55])
  const buildings = liftLines(atlas, height).buildings
  const i = buildings.findIndex(([x, z]) => x === 290.7 && z === 521.5)
  assert(i >= 0)
  const town = townDetail(buildings.length)
  let detailed = false
  for (let s = 0; s <= 280; s++) {
    const p = at(run, s)
    if (town.moved(...p)) detailed = town.detailed(i, distance(p, buildings[i]))
    if (s === 0) assert.equal(detailed, false)
    if (s >= 70) assert(detailed, 'missing detail at ' + s + ' m')
  }
})

test('town refresh retains nearby models across reversals and expires them after leaving', () => {
  const town = townDetail(2)
  assert(town.moved(0, 0))
  assert(!town.moved(35, 40))
  assert(town.moved(36, 48))
  assert(town.detailed(0, 260))
  assert(town.detailed(0, 285))
  assert(!town.detailed(1, 270))
  town.refresh()
  assert(town.moved(36, 48))
  assert(town.detailed(0, 270))
  assert(!town.detailed(0, 286))
  assert(!town.detailed(0, 270))
})

function decodeRgbPng(filePath) {
  const buf = readFileSync(filePath)
  assert.equal(buf.toString('hex', 0, 8), '89504e470d0a1a0a', filePath)
  let width = 0,
    heightPx = 0,
    bitDepth = 0,
    colorType = 0
  const idat = []
  for (let off = 8; off < buf.length;) {
    const len = buf.readUInt32BE(off)
    const type = buf.toString('ascii', off + 4, off + 8)
    const chunk = buf.subarray(off + 8, off + 8 + len)
    if (type === 'IHDR') {
      width = chunk.readUInt32BE(0)
      heightPx = chunk.readUInt32BE(4)
      bitDepth = chunk[8]
      colorType = chunk[9]
    } else if (type === 'IDAT') {
      idat.push(chunk)
    } else if (type === 'IEND') {
      break
    }
    off += 12 + len
  }
  assert.equal(bitDepth, 8, filePath)
  assert.equal(colorType, 2, filePath + ' must be 8-bit RGB PNG (no alpha channel)')
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * 3
  const pixels = new Uint8Array(width * heightPx * 3)
  const paeth = (a, b, c) => {
    const p = a + b - c
    const pa = Math.abs(p - a),
      pb = Math.abs(p - b),
      pc = Math.abs(p - c)
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c
  }
  for (let y = 0; y < heightPx; y++) {
    const filter = raw[y * (stride + 1)]
    const src = y * (stride + 1) + 1
    const dst = y * stride
    for (let x = 0; x < stride; x++) {
      const a = x >= 3 ? pixels[dst + x - 3] : 0
      const b = y > 0 ? pixels[dst - stride + x] : 0
      const c = x >= 3 && y > 0 ? pixels[dst - stride + x - 3] : 0
      const v = raw[src + x]
      let out = v
      if (filter === 1) out = (v + a) & 255
      else if (filter === 2) out = (v + b) & 255
      else if (filter === 3) out = (v + ((a + b) >> 1)) & 255
      else if (filter === 4) out = (v + paeth(a, b, c)) & 255
      pixels[dst + x] = out
    }
  }
  return { width, height: heightPx, pixels }
}

function readGlbMesh(name) {
  const raw = readFileSync('public/' + name + '.glb')
  const jsonLen = raw.readUInt32LE(12)
  const doc = JSON.parse(raw.toString('utf8', 20, 20 + jsonLen))
  const base = 28 + jsonLen
  const acc = (idx) => {
    const a = doc.accessors[idx]
    const bv = doc.bufferViews[a.bufferView]
    const start = base + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0)
    const comp = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]
    const Ctor = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType]
    return new Ctor(raw.buffer, raw.byteOffset + start, a.count * comp)
  }
  const prim = doc.meshes[0].primitives[0]
  return {
    doc,
    pos: acc(prim.attributes.POSITION),
    uv: acc(prim.attributes.TEXCOORD_0),
    idx: acc(prim.indices),
  }
}

test('selective window masks stay compact, cover all three RGB room channels and keep roofs, snow and blank walls strictly dark', () => {
  const styles = ['chalet', 'cabin', 'lodge', 'hotel']
  let totalBytes = 0
  for (const key of styles) {
    const maskPath = 'public/window-masks/' + key + '.png'
    const size = statSync(maskPath).size
    totalBytes += size
    assert(size > 1000 && size < 40000, key + ' mask size out of budget: ' + size)
    const { width, height: h, pixels } = decodeRgbPng(maskPath)
    assert.equal(width, 512)
    assert.equal(h, 512)

    const chCounts = [0, 0, 0]
    for (let i = 0; i < pixels.length; i += 3) {
      if (pixels[i] > 16) chCounts[0]++
      if (pixels[i + 1] > 16) chCounts[1]++
      if (pixels[i + 2] > 16) chCounts[2]++
    }
    for (let c = 0; c < 3; c++)
      assert(chCounts[c] > 200, `${key} channel ${c} missing panes (${chCounts[c]})`)

    const { doc, pos, uv, idx } = readGlbMesh(key)
    assert.equal(doc.images.length, 3, key + ' GLB must stay intact with its 3 original images')

    const sample = (u, v) => {
      const px = Math.min(width - 1, Math.max(0, Math.floor((((u % 1) + 1) % 1) * width)))
      const py = Math.min(h - 1, Math.max(0, Math.floor((((v % 1) + 1) % 1) * h)))
      const k = (py * width + px) * 3
      return Math.max(pixels[k], pixels[k + 1], pixels[k + 2])
    }

    let roofChecked = 0,
      blankChecked = 0,
      litChecked = 0
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t],
        b = idx[t + 1],
        c = idx[t + 2]
      const ax = pos[a * 3],
        ay = pos[a * 3 + 1],
        az = pos[a * 3 + 2]
      const bx = pos[b * 3],
        by = pos[b * 3 + 1],
        bz = pos[b * 3 + 2]
      const cx = pos[c * 3],
        cy = pos[c * 3 + 1],
        cz = pos[c * 3 + 2]
      const mx = (ax + bx + cx) / 3,
        my = (ay + by + cy) / 3,
        mz = (az + bz + cz) / 3
      const e1x = bx - ax,
        e1y = by - ay,
        e1z = bz - az
      const e2x = cx - ax,
        e2y = cy - ay,
        e2z = cz - az
      const nx = e1y * e2z - e1z * e2y,
        ny = e1z * e2x - e1x * e2z,
        nz = e1x * e2y - e1y * e2x
      const nlen = Math.hypot(nx, ny, nz) || 1
      const mu = (uv[a * 2] + uv[b * 2] + uv[c * 2]) / 3
      const mv = (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[c * 2 + 1]) / 3
      const glow = sample(mu, mv)
      if (glow > 0) litChecked++

      // Roof, snow and horizontal ledges must stay strictly dark.
      if (my > 0.81 || Math.abs(ny) / nlen > 0.65) {
        roofChecked++
        assert.equal(glow, 0, `${key} roof/snow/ledge tri ${t / 3} leaked glow=${glow}`)
      }
      // Blank solid exterior walls must stay strictly dark.
      const onBack = mz < -0.45 && Math.abs(nz) / nlen > 0.65
      const onSide = Math.abs(mx) > 0.45 && Math.abs(nx) / nlen > 0.65
      if ((key === 'chalet' || key === 'lodge') && (onBack || onSide)) {
        blankChecked++
        assert.equal(glow, 0, `${key} blank wall tri ${t / 3} leaked glow=${glow}`)
      }
      if (key === 'cabin' && onBack) {
        blankChecked++
        assert.equal(glow, 0, `cabin blank back wall tri ${t / 3} leaked glow=${glow}`)
      }
    }
    assert(roofChecked > 100 && litChecked > 20, key)
    if (key !== 'hotel') assert(blankChecked > 20, key)
  }
  assert(totalBytes < 80 * 1024, 'combined window masks exceed 80 KB: ' + totalBytes)
})

test('windowSelection is stable per building id, selective, and shared instanced rendering preserves one draw per style', async () => {
  const seen = new Set()
  for (let id = 0; id < 200; id++) {
    const a = windowSelection(id, 'cabin')
    const b = windowSelection(id, 'cabin')
    assert.deepEqual(a, b)
    assert.equal(a.length, 4)
    const active = a.slice(0, 3).filter((v) => v > 0)
    assert(active.length >= 1 && active.length <= 3)
    assert(a[3] >= 0 && a[3] <= 1)
    assert(!(a[0] === a[1] && a[1] === a[2]), 'building ' + id + ' should vary pane brightness')
    seen.add(
      a
        .slice(0, 3)
        .map((v) => (v > 0 ? 1 : 0))
        .join(''),
    )
  }
  assert(seen.size >= 6, 'expected varied occupancy patterns across buildings')

  const parent = new T.Group()
  const removed = []
  const fakeGeo = new T.BoxGeometry(1, 1, 1)
  const fakeMat = new T.MeshStandardMaterial({ color: 0xffffff })
  const fakeMesh = new T.Mesh(fakeGeo, fakeMat)
  fakeMesh.name = 'Cabin'
  const fakeScene = new T.Group()
  fakeScene.add(fakeMesh)
  const fakeMask = new T.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1, T.RGBAFormat)

  const sys = facades(parent, (id) => removed.push(id), {
    loadModel: async () => fakeScene,
    loadWindowMask: async () => fakeMask,
  })
  sys.begin()
  const ids = [213, 1722, 1723, 808, 899, 458]
  for (const id of ids) sys.add('cabin', id, id * 10, 2000, 0, 0, 12, 9, 2)
  sys.finish()
  await new Promise((r) => setImmediate(r))

  assert.equal(parent.children.length, 1, 'all cabins must share one InstancedMesh')
  const inst = parent.children[0]
  assert(inst.isInstancedMesh)
  assert.equal(inst.count, ids.length)
  assert(inst.material.isMeshStandardNodeMaterial)
  assert(inst.material.emissiveNode && inst.material.colorNode)
  assert.deepEqual(removed, ids)

  // Re-stream in reversed order and verify each building id keeps its exact stable selection.
  const attr1 = inst.geometry.getAttribute('windowLights')
  const firstRun = new Map(
    ids.map((id, idx) => [id, [attr1.getX(idx), attr1.getY(idx), attr1.getZ(idx), attr1.getW(idx)]]),
  )
  const reversed = [...ids].reverse()
  sys.begin()
  for (const id of reversed) sys.add('cabin', id, id * 10, 2000, 0, 0, 12, 9, 2)
  sys.finish()
  const attr2 = inst.geometry.getAttribute('windowLights')
  reversed.forEach((id, idx) => {
    const got = [attr2.getX(idx), attr2.getY(idx), attr2.getZ(idx), attr2.getW(idx)]
    assert.deepEqual(got, firstRun.get(id), 'selection drifted for building ' + id)
  })
})

test('facadeMaterial preserves PBR maps from the untouched GLB material', () => {
  const albedo = new T.Texture()
  const normal = new T.Texture()
  const rough = new T.Texture()
  const mask = new T.Texture()
  const base = new T.MeshStandardMaterial({
    map: albedo,
    normalMap: normal,
    roughnessMap: rough,
    roughness: 1,
    metalness: 0,
    side: T.DoubleSide,
  })
  base.normalScale.set(0.48, 0.48)
  const mat = facadeMaterial(base, mask, 'chalet')
  assert.equal(mat.map, albedo)
  assert.equal(mat.normalMap, normal)
  assert.equal(mat.roughnessMap, rough)
  assert.equal(mat.side, T.DoubleSide)
  assert.equal(mat.normalScale.x, 0.48)
  assert(mat.emissiveNode && mat.colorNode)
})

test('fallback lighting faces match each GLB and foundation seams stay recessed without floating or doubling', async (t) => {
  t.mock.method(T.TextureLoader.prototype, 'load', () => new T.Texture())
  const paint = new Proxy({}, { get: () => () => paint })
  globalThis.document = { createElement: () => ({ getContext: () => paint }) }
  globalThis.matchMedia = () => ({ matches: false })
  t.after(() => {
    delete globalThis.document
    delete globalThis.matchMedia
  })
  const { buildingWindowFace, village } = await import('../src/lodges.js')

  assert.equal(buildingWindowFace('hotel', 0, Math.PI), true)
  assert.equal(buildingWindowFace('cabin', 0, 0), true)
  assert.equal(buildingWindowFace('cabin', Math.PI / 2, 0), true)
  assert.equal(buildingWindowFace('cabin', Math.PI, 0), false)
  assert.equal(buildingWindowFace('chalet', 0, 0), true)
  assert.equal(buildingWindowFace('chalet', Math.PI / 2, 0), false)
  assert.equal(buildingWindowFace('lodge', Math.PI, 0), false)

  // Verify every single GLB building across the resort stays grounded within its foundation depth.
  const atlas = JSON.parse(readFileSync('public/atlas.json', 'utf8'))
  const lines = liftLines(atlas, height)
  const snow = createSnowSurface(atlas.runs)
  const surfaceAt = villageSurface(height, snow, 2)
  const doors = entrances(atlas, lines, height).map((d) => fitDoor(d, surfaceAt))
  const entries = new Map(doors.map((d) => [d.building, d]))

  let glbChecked = 0
  for (let i = 0; i < lines.buildings.length; i++) {
    const [x, z, w, d, r, f] = lines.buildings[i]
    const door = entries.get(i)
    const h = door ? door.h : height(x, z)
    const yaw = door?.yaw ?? r + (w < d ? Math.PI / 2 : 0) + (i % 2 ? Math.PI : 0)
    const flip = Math.abs(Math.sin(yaw - r)) > 0.5
    const width = flip ? d : w,
      depth = flip ? w : d
    const offset = door
      ? Math.abs((door.wall[0] - x) * Math.cos(yaw) - (door.wall[1] - z) * Math.sin(yaw))
      : 0
    const key = offset < 0.3 && facade(width, depth, f, i)
    if (!key) continue
    glbChecked++
    const limit = door || f >= 3 ? 9.8 : 6.24
    for (const s of [-1, 1]) {
      for (const u of [-1, 1]) {
        const q = point(point([x, z], r, (s * d) / 2), r + Math.PI / 2, (u * w) / 2)
        const drop = h - surfaceAt(...q)
        assert(
          drop < limit,
          `GLB building ${i} (${key}) drops ${drop.toFixed(2)} m past ${limit} m foundation`,
        )
      }
    }
  }
  assert.equal(glbChecked, 2161)

  // Verify the chalet beside Standard near basement seam stays <= h + 0.02
  // and loading fallback does not emit a duplicate basement below y = 0.
  const parent = new T.Group()
  const pending = new Promise(() => {})
  const town = village(parent, {
    loaders: { loadModel: () => pending, loadWindowMask: () => pending },
  })
  const index = lines.buildings.findIndex(([x, z]) => x === 290.7 && z === 521.5)
  const [X, Z, w, d, r, f] = lines.buildings[index]
  const h = height(X, Z)
  town.begin()
  town.add(X, Z, h, w, d, r, f, index, true, entries.get(index))
  town.finish()

  // One loading fallback mesh (`nearby`) + one basement batch (`far`).
  assert.equal(parent.children.length, 2)
  const fallbackMesh = parent.children.find((m) => m.position.x === X && m.position.z === Z)
  const basementBatch = parent.children.find((m) => m !== fallbackMesh)
  assert(fallbackMesh && basementBatch)
  fallbackMesh.geometry.computeBoundingBox()
  basementBatch.geometry.computeBoundingBox()
  // Loading fallback omits duplicate basement (starts at y = 0), while the shared basement batch
  // stops at +15 mm tucked inside the closed GLB base (no +80 mm coplanar z-fighting strip).
  assert(
    fallbackMesh.geometry.boundingBox.min.y >= -0.6,
    'loading fallback should not duplicate -6.24 m basement',
  )
  assert(
    basementBatch.geometry.boundingBox.max.y <= h + 0.02,
    'GLB basement must not overshoot +8 cm above y=0',
  )
  assert(basementBatch.geometry.boundingBox.max.y >= h + 0.01, 'GLB basement should tuck cleanly into base')
})
