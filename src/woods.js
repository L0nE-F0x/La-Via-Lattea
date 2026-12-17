import * as T from 'three/webgpu'
import { grainTile, relief } from './surface-detail.js'
import { loadModel } from './resort-models.js'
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
// Restrict transfers to the occupied prefix of each instance buffer.
function upload(mesh) {
  if (!mesh?.count) return
  for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) {
    if (!attr) continue
    attr.clearUpdateRanges()
    attr.addUpdateRange(0, mesh.count * attr.itemSize)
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
  const trees = kinds.map((kind) => conifer(instanced, kind, small, branchMat, art[kind]))
  // Colour every layer before its shader is built. A species can be missing
  // from the first view and appear further up the mountain.
  const white = new T.Color(1, 1, 1)
  trunks.setColorAt(0, white)
  for (const { close, far } of trees) {
    close.setColorAt(0, white)
    far.setColorAt(0, white)
    close.material.maskNode = visible
    // The sun still sees the full canopy, including the needle alpha map.
    close.material.maskShadowNode = bool(true)
  }
  const obj = new T.Object3D(),
    tint = new T.Color()
  let px = 1e6,
    pz = 1e6
  // Check the art pack at build time so a missing model costs no request.
  // Begin fetching after the first forest frame, keeping the procedural
  // tree on screen until its replacement is ready, or for good without one.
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
    px = Infinity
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
    px = Infinity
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
    // The densest sampled stands need up to 90 models of one species on
    // desktop or 42 on touch. Leave space between samples so traversal order
    // doesn't change the appearance of a nearby tree. Only used slots draw.
    const detail = instanced(geometry, material, small ? 64 : 128, true)
    if (material.map) material.map.anisotropy = 4
    detail.name = kind + (variant ? '-alternate' : '-model')
    detail.setColorAt(0, new T.Color())
    detail.count = 0
    trees[kinds.indexOf(kind)][variant ? 'alternate' : 'detail'] = detail
    px = Infinity
    return true
  }
  async function loadTrees() {
    const art = { spruce: 'spruce', fir: 'snowy', 'larch-golden': 'golden', 'larch-bare': 'bare' }
    const files = Object.keys(import.meta.glob('/public/{spruce,fir,larch-golden,larch-bare}.glb'))
    if (!files.length) return
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
    const loader = new GLTFLoader()
    for (const path of files) {
      const file = path.split('/').pop()
      loader
        .loadAsync('./' + file)
        .then(({ scene: model }) => sculpt(art[file.replace('.glb', '')], model))
        .catch(() => {})
    }
  }
  const lastLight = V()
  const step = small ? 13 : 18
  function move(x, z) {
    const light = shade.direction.value
    // Reuse the far shadow atlas while the sky moves. Only the close
    // shadow map follows the sun exactly between these updates.
    if (Math.hypot(x - px, z - pz) < step && lastLight.dot(light) > 0.998) return
    px = x
    pz = z
    lastLight.copy(light)
    contacts.length = 0
    shade.reset(x, z)
    if (firstFrame && typeof window !== 'undefined') {
      firstFrame = false
      requestAnimationFrame(() => {
        loadTrees().catch(() => {})
        loadRocks(0, 'boulder-granite')
        loadRocks(1, 'boulder-slab')
        loadRocks(2, 'gneiss')
        loadRocks(3, 'quartzite')
        loadRocks(4, 'cairn')
        loadShrubs()
        for (const [key, kind] of [
          ['peccio', 'spruce'],
          ['cembra', 'snowy'],
          ['larice', 'bare'],
        ])
          loadModel(key).then((model) => sculpt(kind, model, true))
      })
    }
    trees.forEach(({ close, far, branches, detail, alternate }) => {
      close.count = far.count = branches.count = 0
      if (detail) detail.count = 0
      if (alternate) alternate.count = 0
    })
    trunks.count = rocks.count = banks.count = 0
    if (shrubs) shrubs.count = 0
    let detailedRocks = 0
    outcrops.forEach(({ near, far }) => {
      near.count = far.count = 0
    })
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
    // On bare ridges more rocks can be visible than fit in the instance
    // buffer. Fill it from the rider outwards so close rocks stay solid.
    const slabs = []
    visit(x, z, plant, (...slab) => slabs.push(slab))
    slabs.sort((a, b) => a[3] - b[3])
    slabs.length = Math.min(slabs.length, rockLimit)
    for (const [X, Z, h, d2, seed, size] of slabs) {
      const rng = random(seed)
      const angle = rng() * 6.28,
        thickness = 0.45 + rng() * 0.79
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
    function plant(X, Z, h, d2, seed, k, kind) {
      const type = trees[kind]
      const rng = random(seed)
      rng() // The species used this roll.
      const close = d2 < ((small ? 30 : 49) * clamp(k, 0.71, 1)) ** 2
      // Choose a silhouette from the tree seed, independent of camera and load order.
      const alternate = type.alternate && (seed >>> 8) % 5 < 2
      const detail = alternate ? type.alternate : type.detail
      const detailed =
        close &&
        detail &&
        k > 0.66 &&
        (alternate || (seed >>> 0) % (kind > 1 ? 3 : 5) === 0) &&
        detail.count < detail.instanceMatrix.count
      let m = detailed
        ? detail
        : close &&
            type.close.count < type.close.instanceMatrix.count &&
            trunks.count < trunks.instanceMatrix.count
          ? type.close
          : type.far
      if (m.count >= m.instanceMatrix.count) {
        m = trees.find(({ far }) => far.count < far.instanceMatrix.count)?.far
        if (!m) return
      }
      const breadth = 0.79 + rng() * 0.49
      // Root flare reaches about 32 cm at the snow line on both the
      // sculpted and procedural trees. Keep this independent of LOD.
      if (d2 < 45 ** 2) contacts.push([X, Z, playerRadius + 0.32 * k * breadth, 'tree', 11.51 * k])
      // Rotate around Y and shear the crown slightly in the wind.
      // Compose directly for the tens of thousands of distant trees.
      const leanX = (rng() - 0.5) * 0.088 * k,
        yaw = rng() * 6.28,
        leanZ = (rng() - 0.5) * 0.088 * k
      const c = Math.cos(yaw) * k * breadth,
        s = Math.sin(yaw) * k * breadth
      obj.matrix.set(c, leanX, s, X, 0, k, 0, h - 0.49 * k, -s, leanZ, c, Z, 0, 0, 0, 1)
      const shadeK = 0.69 + rng() * 0.45
      m.setColorAt(
        m.count,
        tint.setRGB(shadeK * (0.91 + rng() * 0.15), shadeK, shadeK * (0.89 + rng() * 0.19)),
      )
      m.setMatrixAt(m.count++, obj.matrix)
      if (m === type.close) {
        // Weathered grey on a bare larch, the painted bark on the others.
        trunks.setColorAt(trunks.count, kind === 3 ? tint.setRGB(0.78, 1.14, 1.4) : tint.setScalar(1))
        trunks.setMatrixAt(trunks.count++, obj.matrix)
      }
      if (
        !detailed &&
        d2 < (small ? 15 : 22) ** 2 &&
        type.branches.count < type.branches.instanceMatrix.count
      ) {
        type.branches.setMatrixAt(type.branches.count++, obj.matrix)
      }
      // The open crowns let more light through beyond the live shadow map.
      // Low shoots at the trunk stay inside the tree well. Don't add any
      // collision proxies or consume new random draws in recorded runs.
      if (shrubs && d2 < (small ? 23 : 36) ** 2 && (seed >>> 4) % 4 === 0)
        placeBank(shrubs, X, Z, h - 0.17, 0.7 + 0.32 * k, yaw, 0.94)
      shade.tree(X, Z, k, kind === 3 ? 0.45 : kind === 2 ? 0.75 : 1)
      if (d2 < 48 ** 2) placeBank(banks, X, Z, h, (0.56 + rng() * 0.53) * k, rng() * 6.28, 0.8 + rng() * 0.4)
    }
    // Small gardens and stands around the town. Keep mapped buildings, road
    // verges, stations and piste clearings free of additional trees.
    for (const [X, Z, w, d, rot, n] of houses) {
      if (Math.abs(X - x) > 1470 || Math.abs(Z - z) > 1470 || terrain.liftClear?.(X, Z)) continue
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
          if (land(u, v) !== 0 || nearStructure(land, u, v) || terrain.liftClear?.(u, v)) continue
          const d2 = (u - x) ** 2 + (v - z) ** 2
          if (d2 > 1430 ** 2) continue
          const seed = Math.imul(u * 100, 131071) ^ Math.imul(v * 100, 524287)
          const h = height(u, v)
          plant(u, v, h, d2, seed, 0.54 + random(seed)() * 0.79, species(u, v, h, seed))
        }
      }
      shade.house(X, Z, w, d, rot, n)
    }
    shade.texture.needsUpdate = true
    for (const { close, far, branches, detail, alternate } of trees) {
      upload(close)
      upload(far)
      upload(branches)
      upload(detail)
      upload(alternate)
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
