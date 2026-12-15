import * as T from 'three/webgpu'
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
  const lastLight = V()
  const extent = small ? 76 : 119
  return (x, z) => {
    const light = shade.direction.value
    // Reuse the far shadow atlas while the sky moves. Only the close
    // shadow map follows the sun exactly between these updates.
    if (Math.hypot(x - px, z - pz) < 25 && lastLight.dot(light) > 0.998) return
    px = x
    pz = z
    lastLight.copy(light)
    contacts.length = 0
    shade.reset(x, z)
    trees.forEach(({ close, far, branches }) => {
      close.count = far.count = branches.count = 0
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
    for (let a = Math.floor(x / 7) - extent; a < x / 7 + extent; a++)
      for (let b = Math.floor(z / 7) - extent; b < z / 7 + extent; b++) {
        const rng = random(Math.imul(a, 7049383) ^ Math.imul(b, 85115771))
        const X = (a + rng()) * 7,
          Z = (b + rng()) * 7,
          d2 = (X - x) ** 2 + (Z - z) ** 2
        const mask = land(X, Z)
        if (mask > 1 || d2 > (7 * extent) ** 2) continue
        const edge =
          (mask === 0 || d2 < 170 ** 2) &&
          (land(X + 8, Z) === 3 || land(X - 8, Z) === 3 || land(X, Z - 8) === 3 || land(X, Z + 8) === 3)
        const pick = rng()
        const limit = mask === 1 ? 0.86 : edge ? 0.37 : 0.061
        if ((pick > limit && d2 > 170 ** 2) || terrain.liftClear?.(X, Z)) continue
        const h = height(X, Z)
        if (pick <= limit && h <= 2240 + rng() * 118) {
          plant(X, Z, h, d2, rng, 1)
          if (d2 < 57 ** 2) placeBank(banks, X, Z, h, 0.56 + rng() * 0.53, rng() * 6.28, 0.8 + rng() * 0.4)
        } else if (d2 < (small ? 108 : 170) ** 2 && rng() < (edge ? 0.41 : h > 2200 ? 0.163 : 0.054)) {
          const size = 0.34 + rng() ** 2 * (h > 2240 ? 1.86 : 1.28)
          const placed = placeBank(rocks, X, Z, h, size, rng() * 6.28, 0.45 + rng() * 0.79)
          if (placed && d2 < 45 ** 2) contacts.push([X, Z, 0.26 + 0.86 * size])
        }
      }
    function plant(X, Z, h, d2, rng, size) {
      // Denser powder accumulates in sheltered stands near the tree line.
      const species = rng()
      const type =
          trees[species > 0.76 ? 2 : species < clamp(0.39 + (h - 2000) * 0.00045, 0.19, 0.56) ? 1 : 0],
        m = d2 < (small ? 35 : 61) ** 2 ? type.close : type.far
      if (m.count >= m.instanceMatrix.count) return
      const k = size * (0.48 + rng() * 0.99) * clamp((2420 - h) / 210, 0.45, 1)
      if (d2 < 45 ** 2) contacts.push([X, Z, 0.33 + 0.21 * k])
      const breadth = 0.79 + rng() * 0.57
      obj.position.set(X, h - 0.49 * k, Z)
      obj.scale.set(k * breadth, k, k * breadth)
      obj.rotation.set((rng() - 0.5) * 0.11, rng() * 6.28, (rng() - 0.5) * 0.11)
      obj.updateMatrix()
      m.setColorAt(m.count, tint.setScalar(0.47 + rng() * 0.75))
      m.setMatrixAt(m.count++, obj.matrix)
      if (m === type.close && trunks.count < trunks.instanceMatrix.count)
        trunks.setMatrixAt(trunks.count++, obj.matrix)
      if (d2 < (small ? 25 : 33) ** 2 && type.branches.count < type.branches.instanceMatrix.count) {
        type.branches.setMatrixAt(type.branches.count++, obj.matrix)
      }
      shade.tree(X, Z, k)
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
          if (land(u, v) !== 0 || terrain.liftClear?.(u, v)) continue
          const d2 = (u - x) ** 2 + (v - z) ** 2
          if (d2 > 1430 ** 2) continue
          plant(u, v, height(u, v), d2, random(Math.imul(u * 100, 131071) ^ Math.imul(v * 100, 524287)), 1.04)
        }
      }
      shade.house(X, Z, w, d, rot, n)
    }
    shade.texture.needsUpdate = true
    for (const { close, far, branches } of trees) {
      branches.instanceMatrix.needsUpdate = true
      close.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true
      if (close.instanceColor) close.instanceColor.needsUpdate = true
      if (far.instanceColor) far.instanceColor.needsUpdate = true
    }
    trunks.instanceMatrix.needsUpdate =
      rocks.instanceMatrix.needsUpdate =
      banks.instanceMatrix.needsUpdate =
        true
  }
}
