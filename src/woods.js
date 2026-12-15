import * as T from 'three/webgpu'
import { forest, nearStructure } from './forest.js'
import { conifer, trunk } from './conifers.js'
import { positionWorld, texture, vec2, vec3 } from 'three/tsl'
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
export function woodland(scene, terrain, houses = [], contacts = []) {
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
  const banks = instanced(snowbank(9311, false), stoneMat, 240, true)
  const rocks = instanced(snowbank(675, true), stoneMat, 480, true)
  const up = V(0, 1, 0),
    normal = V()
  const trees = ['spruce', 'snowy', 'larch'].map((species) => conifer(instanced, species, small, stoneMat))
  const obj = new T.Object3D(),
    tint = new T.Color()
  let px = 1e6,
    pz = 1e6
  // Check the art pack at build time so a missing model costs no request.
  // Begin fetching after the first forest frame, keeping the procedural
  // evergreen on screen until its replacement is ready.
  let firstFrame = true
  async function loadTrees() {
    const files = Object.keys(import.meta.glob('/public/{spruce,fir}.glb'))
    if (!files.length) return
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
    const loader = new GLTFLoader()
    for (const path of files) {
      const file = path.split('/').pop()
      const type = trees[file === 'spruce.glb' ? 0 : 1]
      loader
        .loadAsync('./' + file)
        .then(({ scene: model }) => {
          const mesh = model.getObjectByProperty('isMesh', true)
          if (!mesh || Array.isArray(mesh.material)) return
          model.updateMatrixWorld()
          const geometry = mesh.geometry.applyMatrix4(mesh.matrixWorld)
          geometry.computeBoundingBox()
          const box = geometry.boundingBox
          const scale = 12 / (box.max.y - box.min.y)
          if (!Number.isFinite(scale)) return
          geometry.translate(0, -box.min.y, 0).scale(scale, scale, scale)
          type.detail = instanced(geometry, mesh.material, small ? 12 : 24, true)
          if (mesh.material.map) mesh.material.map.anisotropy = 4
          type.detail.name = mesh.name
          type.detail.setColorAt(0, new T.Color())
          type.detail.count = 0
          px = Infinity
        })
        .catch(() => {})
    }
  }
  const lastLight = V()
  const step = small ? 13 : 18
  return (x, z) => {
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
      requestAnimationFrame(() => loadTrees().catch(() => {}))
    }
    trees.forEach(({ close, far, branches, detail }) => {
      close.count = far.count = branches.count = 0
      if (detail) detail.count = 0
    })
    trunks.count = rocks.count = banks.count = 0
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
    visit(x, z, plant, (X, Z, h, d2, seed, size) => {
      const rng = random(seed)
      if (placeBank(rocks, X, Z, h, size, rng() * 6.28, 0.45 + rng() * 0.79) && d2 < 45 ** 2)
        contacts.push([X, Z, 0.26 + 0.86 * size])
    })
    function plant(X, Z, h, d2, seed, k) {
      const rng = random(seed)
      const species = rng()
      const type =
        trees[species > 0.815 ? 2 : species < clamp(0.39 + (h - 2000) * 0.00038, 0.27, 0.51) ? 1 : 0]
      const close = d2 < ((small ? 30 : 49) * clamp(k, 0.71, 1)) ** 2
      const detail = type.detail
      const detailed =
        close && detail && k > 0.66 && (seed >>> 0) % 5 === 0 && detail.count < detail.instanceMatrix.count
      let m = detailed
        ? detail
        : close && type.close.count < type.close.instanceMatrix.count
          ? type.close
          : type.far
      if (m.count >= m.instanceMatrix.count) {
        m = trees.find(({ far }) => far.count < far.instanceMatrix.count)?.far
        if (!m) return
      }
      if (d2 < 45 ** 2) contacts.push([X, Z, 0.33 + 0.21 * k])
      const breadth = 0.79 + rng() * 0.49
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
      if (m === type.close && trunks.count < trunks.instanceMatrix.count)
        trunks.setMatrixAt(trunks.count++, obj.matrix)
      if (
        !detailed &&
        d2 < (small ? 15 : 22) ** 2 &&
        type.branches.count < type.branches.instanceMatrix.count
      ) {
        type.branches.setMatrixAt(type.branches.count++, obj.matrix)
      }
      shade.tree(X, Z, k)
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
          plant(u, v, height(u, v), d2, seed, 0.54 + random(seed)() * 0.79)
        }
      }
      shade.house(X, Z, w, d, rot, n)
    }
    shade.texture.needsUpdate = true
    for (const { close, far, branches, detail } of trees) {
      upload(close)
      upload(far)
      upload(branches)
      upload(detail)
    }
    upload(trunks)
    upload(rocks)
    upload(banks)
  }
}
