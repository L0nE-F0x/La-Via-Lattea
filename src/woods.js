import * as T from 'three/webgpu'
import { grainTile, relief } from './surface-detail.js'
import { loadModel, modelURL } from './resort-models.js'
import { playerRadius } from './contacts.js'
import { forest, kinds, nearStructure, species } from './forest.js'
import { conifer, trunk } from './conifers.js'
import {
  bool,
  attribute,
  materialColor,
  interleavedGradientNoise,
  positionGeometry,
  positionView,
  positionWorld,
  screenCoordinate,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { Batch, V, random, clamp } from './geometry.js'
import { releaseAfterUpload } from './texture-memory.js'

// A low bank at a tree well, or an exposed slab with a cornice hanging
// over its edge. Warping the snow and stone together keeps the lip seated.
function snowbank(seed, slab) {
  const rng = random(seed),
    b = new Batch()
  const cap = new T.SphereGeometry(1, 10, 6)
  const rock = new T.DodecahedronGeometry(1, 0)
  for (const geo of [cap, rock]) {
    const p = geo.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        z = p.getZ(i),
        y = p.getY(i)
      const r = 1 + 0.11 * Math.sin(seed - x * 4 + z * 2) + 0.079 * Math.sin(z * 9.1 + x * 0.76)
      p.setXYZ(i, x * r - y * 0.09, y + 0.14 * x + 0.095 * Math.cos(z * 5.1), z * r)
    }
    geo.computeVertexNormals()
  }
  if (slab) {
    b.add(rock, 0x645751, 0, -0.02, 0, 0.93, 0.75, 0.73)
    b.add(cap, 0xf0f6ff, 0, 0.52, 0, 0.93, 0.42, 0.7)
    b.add(rock, 0x7c6c59, 0.61, -0.08, -0.41, 0.52, 0.39, 0.46)
    b.add(cap, 0xdee4f2, 0.61, 0.24, -0.41, 0.53, 0.19, 0.46)
  } else {
    b.add(cap, 0xe5ecfa, 0, -0.11, 0, 0.87, 0.37, 0.74)
  }
  // A handful of dry stems poking through the drift.
  for (let i = 0; i < 8; i++) {
    const x = -0.47 - rng() * 0.27,
      z = -0.38 - rng() * 0.25
    b.line(
      i % 2 ? 0xa8764b : 0x684229,
      x,
      -0.1,
      z,
      x - rng() * 0.26,
      0.16 + rng() * 0.31,
      z - rng() * 0.24,
      0.017,
      0.002,
      3,
    )
  }
  return b.geom()
}
// Restrict transfers to the occupied (or newly appended) slice of each instance buffer.
function upload(mesh, start = 0) {
  if (!mesh?.count || start >= mesh.count) return
  for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
    if (!attr) continue
    attr.clearUpdateRanges()
    attr.addUpdateRange(start * attr.itemSize, (mesh.count - start) * attr.itemSize)
    attr.needsUpdate = true
  }
}

// In view space x/depth and y/depth are constant along a ray. Fit those
// slopes once per pose, then stop clearing leaves at the farthest joint.
export function foliageWindow() {
  const bounds = new T.Box3()
  const point = V()
  function fit(camera, player, actor) {
    camera.updateMatrixWorld()
    if (!actor?.root.visible) {
      // A short opening in front of the eyes in first person. From the
      // chase camera keep the old clearance around the car's centre.
      point.set(player.x, player.y + 0.96, player.z).applyMatrix4(camera.matrixWorldInverse)
      const depth = -point.z
      if (depth < 1) {
        bounds.min.set(-0.28, -0.28, 0)
        bounds.max.set(0.28, 0.28, 1)
      } else {
        bounds.min.set((point.x - 0.5) / depth, (point.y - 0.95) / depth, 0)
        bounds.max.set((point.x + 0.5) / depth, (point.y + 0.95) / depth, depth)
      }
      return
    }
    bounds.makeEmpty()
    function include(node, y = 0, z = 0) {
      point.set(0, y, z).applyMatrix4(node.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
      const depth = Math.max(camera.near, -point.z)
      bounds.expandByPoint(point.set(point.x / depth, point.y / depth, depth))
    }
    actor.root.updateWorldMatrix(false, true)
    include(actor.helmet)
    include(actor.hips)
    for (const { upper, fore, hand, calf, shoe } of actor.limbs) {
      include(upper)
      include(fore)
      include(hand, -0.08)
      include(calf)
      include(shoe)
    }
    if (actor.board?.visible) {
      include(actor.board, 0.11, -0.846)
      include(actor.board, 0.11, 0.846)
    }
  }
  function clear() {
    bounds.min.set(0, 0, 0)
    bounds.max.set(0, 0, -1)
  }
  clear()
  return { bounds, fit, clear }
}

export function woodland(scene, terrain, houses = [], contacts = [], art = {}) {
  const { height, land, shade } = terrain
  const small = matchMedia('(pointer:coarse)').matches
  function instanced(geometry, material, count, castShadow = false) {
    const mesh = new T.InstancedMesh(geometry, material, count)
    mesh.frustumCulled = false
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    scene.add(mesh)
    mesh.updateMatrix()
    mesh.updateMatrixWorld(true)
    mesh.matrixAutoUpdate = false
    return mesh
  }
  const visit = forest(terrain, small)
  const trunks = trunk(instanced)
  const stoneMat = new T.MeshLambertNodeMaterial({ vertexColors: true })
  const st = positionWorld.xz.add(positionWorld.y.mul(vec2(0.43, 1.67)))
  const crust = texture(terrain.grain, st.div(6.8))
  stoneMat.colorNode = vec3(crust.g.sub(0.5).mul(0.43).add(crust.r.sub(0.5).mul(0.31)).add(0.93))
  const bankMat = stoneMat.clone()
  const cap = attribute('color', 'vec3').b.greaterThan(0.63)
  const q = st.div(cap.select(0.88, 1.68))
  relief(bankMat, q, cap.select(grainTile.snow, grainTile.rock), cap.select(0.72, 1.15))
  const banks = instanced(snowbank(9311, false), bankMat, 240, true)
  const rockLimit = 480
  const rocks = instanced(snowbank(675, true), bankMat, rockLimit, true)
  const outcrops = []
  let shrubs
  const detailLimit = small ? 20 : 48
  rocks.geometry.computeBoundingBox()
  const rockTop = rocks.geometry.boundingBox.max.y
  const up = V(0, 1, 0),
    normal = V()
  // Round the corners and keep a little clearance right at the lens. The
  // feather stays the same width in metres as branches approach the camera.
  const sight = foliageWindow()
  const low = uniform(sight.bounds.min),
    high = uniform(sight.bounds.max)
  const depth = positionView.z.negate()
  const below = low.xy.mul(depth).sub(positionView.xy)
  const above = positionView.xy.sub(high.xy.mul(depth))
  const offset = vec3(below.max(above), depth.sub(high.z)).max(0)
  const noise = interleavedGradientNoise(screenCoordinate.xy)
  const edge = noise.mul(0.24).add(0.35)
  // Fade the entire bough as it passes the lens, including the tips in
  // the corners of the frame. Interior window views bypass both masks.
  const beyondLens = depth.greaterThan(noise.mul(0.45).add(0.7))
  const visible = high.z.lessThan(0).or(beyondLens.and(offset.dot(offset).greaterThan(edge.mul(edge))))
  const branchMat = stoneMat.clone()
  branchMat.maskNode = visible
  const trees = kinds.map((kind) => {
    const entry = conifer(instanced, kind, small, branchMat, art[kind])
    entry.baseCounts = [0, 0, 0, 0]
    entry.baseBounds = Array.from({ length: 4 }, () => new T.Box3())
    entry.curBounds = Array.from({ length: 4 }, () => new T.Box3())
    return entry
  })
  // Colour every layer before its shader is built. A species can be missing
  // from the first view and appear further up the mountain.
  const white = new T.Color(1, 1, 1)
  trunks.setColorAt(0, white)
  for (const { close, farQuads } of trees) {
    close.setColorAt(0, white)
    for (const q of farQuads) {
      q.setColorAt(0, white)
      q.visible = false
    }
    close.material.maskNode = visible
    // The sun still sees the full canopy, including the needle alpha map.
    close.material.maskShadowNode = bool(true)
  }
  // Spatially bucket static houses once so full rebuilds never scan all 3,061 houses.
  const houseCell = 256
  const houseGrid = new Map()
  for (const house of houses) {
    const k = Math.floor(house[0] / houseCell) + Math.floor(house[1] / houseCell) * 65536
    let bucket = houseGrid.get(k)
    if (!bucket) {
      bucket = []
      houseGrid.set(k, bucket)
    }
    bucket.push(house)
  }
  const obj = new T.Object3D(),
    tint = new T.Color()
  let px = 1e6,
    pz = 1e6,
    fx = 1e6,
    fz = 1e6,
    nearDirty = false,
    lastForestClear = terrain.forestClear
  const nearTrees = []
  // Check the art pack at build time so a missing model costs no request.
  // Begin fetching after the first forest frame via a bounded priority queue
  // (max 4 concurrent) so models stream smoothly without a 13-GLB frame-1 blast.
  let firstFrame = true
  async function loadShrubs() {
    const pine = (await loadModel('mugo'))?.getObjectByProperty('isMesh', true)
    if (!pine) return
    const mat = new T.MeshStandardNodeMaterial().copy(pine.material)
    mat.maskNode = visible
    mat.maskShadowNode = bool(true)
    shrubs = instanced(pine.geometry, mat, small ? 16 : 32, true)
    shrubs.count = 0
    shrubs.name = 'Dwarf pine'
    nearDirty = true
  }
  async function loadRocks(index, key) {
    const model = await loadModel(key)
    const near = model?.getObjectByName('Outcrop')
    const far = model?.getObjectByName('OutcropDistant')
    if (!near?.isMesh || !far?.isMesh) return
    function layer(mesh, limit) {
      // Keep the model's own normal map, adding snow crystals on the
      // pale caps and smaller fractures to the exposed stone.
      let material = mesh.material
      if (mesh === near) {
        material = new T.MeshStandardNodeMaterial().copy(material)
        const ice = materialColor.b.greaterThan(0.48)
        relief(material, st.div(1.28), ice.select(grainTile.snow, grainTile.rock), ice.select(0.59, 0.81))
      }
      const group = instanced(mesh.geometry, material, limit, true)
      group.name = key + '-' + mesh.name
      group.count = 0
      return group
    }
    outcrops[index] = { near: layer(near, detailLimit), far: layer(far, rockLimit) }
    nearDirty = true
  }
  // Dress some of the close trees of one species in a sculpted model. The
  // same matrix places every version, so a model only has to stand 12 m
  // tall on y = 0 with its trunk on the axis.
  function sculpt(kind, model, variant = false) {
    const mesh = model?.getObjectByProperty('isMesh', true)
    if (!mesh || Array.isArray(mesh.material)) return false
    model.updateMatrixWorld()
    const geometry = mesh.geometry.applyMatrix4(mesh.matrixWorld)
    geometry.computeBoundingBox()
    const box = geometry.boundingBox
    const scale = 12 / (box.max.y - box.min.y)
    if (!Number.isFinite(scale)) return false
    geometry.translate(0, -box.min.y, 0).scale(scale, scale, scale)
    const material = new T.MeshStandardNodeMaterial().copy(mesh.material)
    material.maskNode = visible.or(positionGeometry.xz.length().lessThan(0.42))
    material.maskShadowNode = bool(true)
    // A near evergreen now costs less than its separate stem and snow
    // pillows. Leave enough slots for one asset to cover a whole grove
    // while the alternate model is still loading. Only used slots draw.
    const limit = kind === 'snowy' || kind === 'spruce' ? 320 : 128
    const detail = instanced(geometry, material, small ? limit / 2 : limit, true)
    if (material.map) material.map.anisotropy = 4
    detail.name = kind + (variant ? '-alternate' : '-model')
    detail.setColorAt(0, new T.Color())
    detail.count = 0
    trees[kinds.indexOf(kind)][variant ? 'alternate' : 'detail'] = detail
    nearDirty = true
    return true
  }
  function startModelQueue() {
    const artMap = { spruce: 'spruce', fir: 'snowy', 'larch-golden': 'golden', 'larch-bare': 'bare' }
    const available = new Set(
      Object.keys(import.meta.glob('/public/{spruce,fir,larch-golden,larch-bare}.glb')).map((p) =>
        p.split('/').pop(),
      ),
    )
    let loaderPromise
    const getLoader = () =>
      (loaderPromise ??= import('three/addons/loaders/GLTFLoader.js').then(({ GLTFLoader }) => new GLTFLoader()))
    const mapSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']
    function releaseTreeMaps(file, model) {
      const mat = model?.getObjectByProperty('isMesh', true)?.material
      if (!mat || Array.isArray(mat)) return
      let restoring = null
      const restore = () => {
        if (!restoring) {
          restoring = getLoader()
            .then((loader) => loader.loadAsync(modelURL(file)))
            .then(({ scene: fresh }) => {
              const freshMat = fresh?.getObjectByProperty('isMesh', true)?.material
              if (!freshMat) return
              for (const slot of mapSlots) {
                if (mat[slot] && freshMat[slot]?.image) {
                  mat[slot].image = freshMat[slot].image
                  mat[slot].needsUpdate = true
                }
              }
            })
            .finally(() => {
              restoring = null
            })
        }
        return restoring
      }
      for (const slot of mapSlots) {
        if (mat[slot]) releaseAfterUpload(mat[slot], restore)
      }
    }
    const treeTask = (file) => async () => {
      if (!available.has(file)) return
      const loader = await getLoader()
      const { scene: model } = await loader.loadAsync(modelURL(file))
      releaseTreeMaps(file, model)
      sculpt(artMap[file.replace('.glb', '')], model)
    }
    const altTask = (key, kind) => async () => {
      const model = await loadModel(key)
      sculpt(kind, model, true)
    }
    const queue = [
      treeTask('spruce.glb'),
      treeTask('fir.glb'),
      () => loadRocks(0, 'boulder-granite'),
      () => loadRocks(1, 'boulder-slab'),
      treeTask('larch-golden.glb'),
      treeTask('larch-bare.glb'),
      loadShrubs,
      altTask('peccio', 'spruce'),
      altTask('cembra', 'snowy'),
      altTask('larice', 'bare'),
      () => loadRocks(2, 'gneiss'),
      () => loadRocks(3, 'quartzite'),
      () => loadRocks(4, 'cairn'),
    ]
    let active = 0
    function pump() {
      while (active < 4 && queue.length) {
        const task = queue.shift()
        active++
        Promise.resolve()
          .then(task)
          .catch(() => {})
          .finally(() => {
            active--
            pump()
          })
      }
    }
    pump()
  }
  function expandCrown(box, X, h, Z, k, breadth) {
    const pad = 4 * k * breadth + 0.5
    if (X - pad < box.min.x) box.min.x = X - pad
    if (X + pad > box.max.x) box.max.x = X + pad
    if (h - 0.8 * k < box.min.y) box.min.y = h - 0.8 * k
    if (h + 12.6 * k > box.max.y) box.max.y = h + 12.6 * k
    if (Z - pad < box.min.z) box.min.z = Z - pad
    if (Z + pad > box.max.z) box.max.z = Z + pad
  }
  function pickFarSlot(type, X, Z) {
    const q = (X >= fx ? 1 : 0) | (Z >= fz ? 2 : 0)
    const primary = type.farQuads[q]
    if (primary.count < primary.instanceMatrix.count) return [type, q, primary]
    for (let i = 0; i < 4; i++) {
      if (type.farQuads[i].count < type.farQuads[i].instanceMatrix.count) return [type, i, type.farQuads[i]]
    }
    for (const other of trees) {
      if (other.farQuads[q].count < other.farQuads[q].instanceMatrix.count) return [other, q, other.farQuads[q]]
      for (let i = 0; i < 4; i++) {
        if (other.farQuads[i].count < other.farQuads[i].instanceMatrix.count) return [other, i, other.farQuads[i]]
      }
    }
    return null
  }
  const lastLight = V()
  const step = small ? 13 : 18
  // Near zone > farStep + closeRadius guarantees no tree in the frozen outer shell
  // can enter close/contacts/banks/shrubs before a full rebuild runs.
  const farStep = small ? 110 : 150
  const nearZone = small ? 170 : 230
  const nearZone2 = nearZone * nearZone
  function move(x, z) {
    const light = shade.direction.value
    const sunChanged = lastLight.dot(light) <= 0.998
    const clearChanged = lastForestClear !== terrain.forestClear
    const needFull = fx === 1e6 || Math.hypot(x - fx, z - fz) >= farStep || sunChanged || clearChanged
    const needNear = needFull || nearDirty || Math.hypot(x - px, z - pz) >= step
    if (!needNear) return
    px = x
    pz = z
    nearDirty = false
    if (firstFrame && typeof window !== 'undefined') {
      firstFrame = false
      requestAnimationFrame(startModelQueue)
    }
    function placeBank(mesh, X, Z, h, size, angle, thickness) {
      if (mesh.count >= mesh.instanceMatrix.count) return
      normal.set(height(X - 1, Z) - height(X + 1, Z), 2, height(X, Z - 1) - height(X, Z + 1)).normalize()
      obj.quaternion.setFromUnitVectors(up, normal)
      obj.rotateY(angle)
      obj.position.set(X, h, Z)
      obj.scale.set(size, size * thickness, size)
      obj.updateMatrix()
      mesh.setMatrixAt(mesh.count++, obj.matrix)
      return true
    }
    function plantFarOnly(X, Z, h, seed, k, kind) {
      const slot = pickFarSlot(trees[kind], X, Z)
      if (!slot) return
      const [owner, q, m] = slot
      let s = (Math.imul(seed | 0, 1664525) + 1013904223) | 0 // The species used this roll.
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const breadth = 0.79 + ((s >>> 0) / 4294967296) * 0.49
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const leanX = ((s >>> 0) / 4294967296 - 0.5) * 0.088 * k
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const yaw = ((s >>> 0) / 4294967296) * 6.28
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const leanZ = ((s >>> 0) / 4294967296 - 0.5) * 0.088 * k
      const c = Math.cos(yaw) * k * breadth,
        sn = Math.sin(yaw) * k * breadth
      obj.matrix.set(c, leanX, sn, X, 0, k, 0, h - 0.49 * k, -sn, leanZ, c, Z, 0, 0, 0, 1)
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const shadeK = 0.69 + ((s >>> 0) / 4294967296) * 0.45
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const rRed = (s >>> 0) / 4294967296
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const rBlue = (s >>> 0) / 4294967296
      m.setColorAt(m.count, tint.setRGB(shadeK * (0.91 + rRed * 0.15), shadeK, shadeK * (0.89 + rBlue * 0.19)))
      m.setMatrixAt(m.count++, obj.matrix)
      expandCrown(owner.baseBounds[q], X, h, Z, k, breadth)
    }
    const slabs = []
    if (needFull) {
      fx = x
      fz = z
      lastLight.copy(light)
      lastForestClear = terrain.forestClear
      shade.reset(x, z)
      nearTrees.length = 0
      for (const entry of trees) {
        for (let q = 0; q < 4; q++) {
          entry.farQuads[q].count = 0
          entry.baseBounds[q].makeEmpty()
        }
      }
      visit(
        x,
        z,
        (X, Z, h, d2, seed, k, kind) => {
          shade.tree(X, Z, k, kind === 3 ? 0.45 : kind === 2 ? 0.75 : 1)
          if (d2 < nearZone2) nearTrees.push(X, Z, h, seed, k, kind)
          else plantFarOnly(X, Z, h, seed, k, kind)
        },
        (...slab) => slabs.push(slab),
      )
      // Small gardens and stands around the town. Keep mapped buildings, road
      // verges, stations and piste clearings free of additional trees.
      const hCol = Math.floor(x / houseCell),
        hRow = Math.floor(z / houseCell)
      const hSpan = Math.ceil(1470 / houseCell)
      for (let ci = hCol - hSpan; ci <= hCol + hSpan; ci++) {
        for (let cj = hRow - hSpan; cj <= hRow + hSpan; cj++) {
          const bucket = houseGrid.get(ci + cj * 65536)
          if (!bucket) continue
          for (const [X, Z, w, d, rot, n] of bucket) {
            if (Math.abs(X - x) > 1470 || Math.abs(Z - z) > 1470 || terrain.liftClear?.(X, Z)) continue
            let hs = (Math.imul(X * 10, 434281) ^ Math.imul(Z * 10, 224957)) | 0
            hs = (Math.imul(hs, 1664525) + 1013904223) | 0
            // In the surveyed region the gardens and canopy grid already
            // supply trees, including their physical contacts.
            if ((terrain.woodland?.(X, Z) ?? -1) < 0 && (hs >>> 0) / 4294967296 > 0.18) {
              hs = (Math.imul(hs, 1664525) + 1013904223) | 0
              const a = ((hs >>> 0) / 4294967296) * Math.PI * 2,
                r = 5 + Math.max(w, d) * 0.57
              const centerX = X + Math.sin(a) * r,
                centerZ = Z + Math.cos(a) * r
              hs = (Math.imul(hs, 1664525) + 1013904223) | 0
              const nTrees = 6 + Math.round(((hs >>> 0) / 4294967296) * 7)
              for (let i = 0; i < nTrees; i++) {
                hs = (Math.imul(hs, 1664525) + 1013904223) | 0
                const u = centerX + ((hs >>> 0) / 4294967296 - 0.5) * 19
                hs = (Math.imul(hs, 1664525) + 1013904223) | 0
                const v = centerZ + ((hs >>> 0) / 4294967296 - 0.5) * 19
                if (land(u, v) !== 0 || nearStructure(land, u, v) || terrain.liftClear?.(u, v)) continue
                const d2 = (u - x) ** 2 + (v - z) ** 2
                if (d2 > 1430 ** 2) continue
                const seed = Math.imul(u * 100, 131071) ^ Math.imul(v * 100, 524287)
                const h = height(u, v)
                const k = 0.54 + ((((Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296) * 0.79
                const kind = species(u, v, h, seed)
                shade.tree(u, v, k, kind === 3 ? 0.45 : kind === 2 ? 0.75 : 1)
                if (d2 < nearZone2) nearTrees.push(u, v, h, seed, k, kind)
                else plantFarOnly(u, v, h, seed, k, kind)
              }
            }
            shade.house(X, Z, w, d, rot, n)
          }
        }
      }
      for (const entry of trees) {
        for (let q = 0; q < 4; q++) entry.baseCounts[q] = entry.farQuads[q].count
      }
      shade.texture.needsUpdate = true
    } else {
      visit.rocks(x, z, (...slab) => slabs.push(slab))
    }

    // Near-field update: reset near layers and rewind far quadrants to the frozen outer shell.
    contacts.length = 0
    for (const entry of trees) {
      entry.close.count = entry.branches.count = 0
      if (entry.detail) entry.detail.count = 0
      if (entry.alternate) entry.alternate.count = 0
      for (let q = 0; q < 4; q++) {
        entry.farQuads[q].count = entry.baseCounts[q]
        entry.curBounds[q].copy(entry.baseBounds[q])
      }
    }
    trunks.count = rocks.count = banks.count = 0
    if (shrubs) shrubs.count = 0
    let detailedRocks = 0
    outcrops.forEach(({ near, far }) => {
      near.count = far.count = 0
    })
    // On bare ridges more rocks can be visible than fit in the instance
    // buffer. Fill it from the rider outwards so close rocks stay solid.
    slabs.sort((a, b) => a[3] - b[3])
    slabs.length = Math.min(slabs.length, rockLimit)
    for (const [X, Z, h, d2, seed, size] of slabs) {
      let rs = (Math.imul(seed | 0, 1664525) + 1013904223) | 0
      const angle = ((rs >>> 0) / 4294967296) * 6.28
      rs = (Math.imul(rs, 1664525) + 1013904223) | 0
      const thickness = 0.45 + ((rs >>> 0) / 4294967296) * 0.79
      // Keep the same footprint and clearance through loading, replays
      // and LOD changes. Only the rendering mesh varies with distance.
      const profile = thickness < 0.82 ? 1 : 0
      const layer = profile && (seed >>> 7) % 3 === 0 ? 4 : profile + ((seed >>> 10) & 2)
      const layers = outcrops[layer] ?? outcrops[profile]
      const close = layers && detailedRocks < detailLimit && d2 < (small ? 34 : 56) ** 2
      if (close) detailedRocks++
      placeBank(close ? layers.near : (layers?.far ?? rocks), X, Z, h, size, angle, thickness)
      if (d2 >= 45 ** 2) continue
      // The two exposed lobes share the same rotation as the mesh. Vertical
      // clearance above the tilted snow plane is measured in world metres.
      const rise = (size * thickness) / normal.y
      const m = obj.matrix.elements
      contacts.push([X, Z, playerRadius + 0.93 * size, 'rock', rockTop * rise])
      contacts.push([
        X + 0.61 * m[0] - 0.41 * m[8],
        Z + 0.61 * m[2] - 0.41 * m[10],
        playerRadius + 0.52 * size,
        'rock',
        0.46 * rise,
      ])
    }
    const closeBase = small ? 30 : 49
    const branchRange2 = (small ? 15 : 22) ** 2
    const shrubRange2 = (small ? 23 : 36) ** 2
    for (let idx = 0; idx < nearTrees.length; idx += 6) {
      const X = nearTrees[idx],
        Z = nearTrees[idx + 1],
        h = nearTrees[idx + 2],
        seed = nearTrees[idx + 3],
        k = nearTrees[idx + 4],
        kind = nearTrees[idx + 5]
      const d2 = (X - x) ** 2 + (Z - z) ** 2
      const type = trees[kind]
      let s = (Math.imul(seed | 0, 1664525) + 1013904223) | 0 // The species used this roll.
      const closeDist = closeBase * clamp(k, 0.71, 1)
      const close = d2 < closeDist * closeDist
      // Choose a silhouette from the tree seed, independent of camera and load order.
      const alternate = type.alternate && (seed >>> 8) % 5 < 2
      const detail = alternate ? type.alternate : type.detail
      const detailed =
        close &&
        detail &&
        (kind < 2 || (k > 0.66 && (alternate || (seed >>> 0) % 3 === 0))) &&
        detail.count < detail.instanceMatrix.count
      let m,
        farOwner = null,
        farQuad = -1
      if (detailed) m = detail
      else if (close && type.close.count < type.close.instanceMatrix.count && trunks.count < trunks.instanceMatrix.count)
        m = type.close
      else {
        const slot = pickFarSlot(type, X, Z)
        if (!slot) continue
        ;[farOwner, farQuad, m] = slot
      }
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const breadth = 0.79 + ((s >>> 0) / 4294967296) * 0.49
      // Root flare reaches about 32 cm at the snow line on both the
      // sculpted and procedural trees. Keep this independent of LOD.
      if (d2 < 45 ** 2) contacts.push([X, Z, playerRadius + 0.32 * k * breadth, 'tree', 11.51 * k])
      // Rotate around Y and shear the crown slightly in the wind.
      // Compose directly for the tens of thousands of distant trees.
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const leanX = ((s >>> 0) / 4294967296 - 0.5) * 0.088 * k
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const yaw = ((s >>> 0) / 4294967296) * 6.28
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const leanZ = ((s >>> 0) / 4294967296 - 0.5) * 0.088 * k
      const c = Math.cos(yaw) * k * breadth,
        sn = Math.sin(yaw) * k * breadth
      obj.matrix.set(c, leanX, sn, X, 0, k, 0, h - 0.49 * k, -sn, leanZ, c, Z, 0, 0, 0, 1)
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const shadeK = 0.69 + ((s >>> 0) / 4294967296) * 0.45
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const rRed = (s >>> 0) / 4294967296
      s = (Math.imul(s, 1664525) + 1013904223) | 0
      const rBlue = (s >>> 0) / 4294967296
      m.setColorAt(m.count, tint.setRGB(shadeK * (0.91 + rRed * 0.15), shadeK, shadeK * (0.89 + rBlue * 0.19)))
      m.setMatrixAt(m.count++, obj.matrix)
      if (farOwner) expandCrown(farOwner.curBounds[farQuad], X, h, Z, k, breadth)
      if (m === type.close) {
        // Weathered grey on a bare larch, the painted bark on the others.
        trunks.setColorAt(trunks.count, kind === 3 ? tint.setRGB(0.78, 1.14, 1.4) : tint.setScalar(1))
        trunks.setMatrixAt(trunks.count++, obj.matrix)
      }
      if (!detailed && d2 < branchRange2 && type.branches.count < type.branches.instanceMatrix.count) {
        type.branches.setMatrixAt(type.branches.count++, obj.matrix)
      }
      // The open crowns let more light through beyond the live shadow map.
      // Low shoots at the trunk stay inside the tree well. Don't add any
      // collision proxies or consume new random draws in recorded runs.
      if (shrubs && d2 < shrubRange2 && (seed >>> 4) % 4 === 0)
        placeBank(shrubs, X, Z, h - 0.17, 0.7 + 0.32 * k, yaw, 0.94)
      if (d2 < 48 ** 2) {
        s = (Math.imul(s, 1664525) + 1013904223) | 0
        const rSize = (s >>> 0) / 4294967296
        s = (Math.imul(s, 1664525) + 1013904223) | 0
        const rAng = (s >>> 0) / 4294967296
        s = (Math.imul(s, 1664525) + 1013904223) | 0
        const rThick = (s >>> 0) / 4294967296
        placeBank(banks, X, Z, h, (0.56 + rSize * 0.53) * k, rAng * 6.28, 0.8 + rThick * 0.4)
      }
    }
    for (const entry of trees) {
      upload(entry.close)
      upload(entry.branches)
      upload(entry.detail)
      upload(entry.alternate)
      for (let q = 0; q < 4; q++) {
        const mesh = entry.farQuads[q]
        mesh.visible = mesh.count > 0
        if (mesh.count > 0) {
          mesh.boundingBox.copy(entry.curBounds[q])
          mesh.boundingBox.getBoundingSphere(mesh.boundingSphere)
          upload(mesh, needFull ? 0 : entry.baseCounts[q])
        }
      }
    }
    upload(trunks)
    upload(rocks)
    outcrops.forEach(({ near, far }) => {
      upload(near)
      upload(far)
    })
    upload(banks)
    upload(shrubs)
  }
  return { move, sight, sculpt }
}
