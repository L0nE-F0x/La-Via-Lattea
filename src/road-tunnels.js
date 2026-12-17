import { equipment, grainTile, scan } from './surface-detail.js'
import * as T from 'three/webgpu'
import { attribute, texture, uv, vec3 } from 'three/tsl'
import { Batch, mesh } from './geometry.js'
import { at, bearing, point } from './routes.js'
import { tunnels } from './road.js'
import { releaseAfterUpload } from './texture-memory.js'

// Sweep a concrete vault with raised pavements along each bore. Keeping the
// fixtures and expansion joints in surface coordinates costs no point lights.
export function roadTunnels(scene, road, noise) {
  const pos = [],
    heights = [],
    coords = [],
    indices = []
  const portals = new Batch()
  const facade = new T.Shape()
  facade.absellipse(0, 3.7, 5.62, 3.65, 0, Math.PI)
  facade.lineTo(-8.66, 3.7)
  facade.lineTo(-8.66, 9.5)
  facade.lineTo(8.66, 9.5)
  facade.lineTo(8.66, 3.7)
  const rim = new T.Shape()
  rim.absellipse(0, 3.7, 5.6, 3.63, 0, Math.PI)
  rim.absellipse(0, 3.7, 6.24, 4.21, Math.PI, 0, true)
  const spandrel = new T.ExtrudeGeometry(facade, { depth: 2.5, bevelEnabled: false })
  const surround = new T.ExtrudeGeometry(rim, { depth: 0.7, bevelEnabled: false })
  const arch = [
    [-4.4, -0.35],
    [-4.4, 0.19],
    [-5.62, 0.19],
    [-5.62, 3.7],
  ]
  for (let i = 1; i < 16; i++) {
    const a = (i * Math.PI) / 16
    arch.push([-5.62 * Math.cos(a), 3.7 + 3.65 * Math.sin(a)])
  }
  arch.push([5.62, 3.7], [5.62, 0.19], [4.4, 0.19], [4.4, -0.35])
  for (const [from, to] of tunnels) {
    for (let s = from; s <= to; s += 4) {
      const p = at(road, s)
      const angle = bearing(at(road, s - 7), at(road, s + 7))
      for (let j = 0; j < arch.length; j++) {
        const [u, v] = arch[j]
        const [x, z] = point(p, angle + Math.PI / 2, u)
        const k = pos.length / 3,
          n = arch.length
        pos.push(x, road.asphalt(x, z) + v, z)
        coords.push(u, s)
        heights.push(v)
        if (s > from && j) indices.push(k - n - 1, k - 1, k - n, k - n, k - 1, k)
      }
    }
    for (const s of [from, to]) {
      const p = at(road, s),
        h = road.asphalt(...p)
      const r = bearing(at(road, s - 7), at(road, s + 7))
      const inward = s === from ? 1 : -1
      function block(c, u, v, d, w, b, l) {
        const [x, z] = point(point(p, r, d * inward), r + Math.PI / 2, u)
        portals.box(c, x, h + v, z, w, b, l, 0, r)
      }
      // A recessed soffit with a projecting stone surround, deep enough
      // to meet the cut on either side of the mountain.
      for (const sign of [-1, 1]) {
        block(0x686c70, sign * 7.16, 3.85, 1.55, 3, 11.5, 2.96)
        block(0x545961, sign * 8.12, 3.85, 8.2, 1.2, 11.5, 10.6)
        block(0xb8b6b0, sign * 5.92, 1.75, 0.05, 0.64, 3.9, 0.9)
        for (let j = 0; j < 6; j++)
          block(j % 2 ? 0xe5b534 : 0x142332, sign * 5.97, 0.38 + j * 0.39, -0.45, 0.5, 0.4, 0.11)
      }
      const face = r + (inward > 0 ? Math.PI : 0)
      const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), face)
      for (const [piece, colour, depth] of [
        [spandrel, 0x676c70, 2.43],
        [surround, 0xcac9c1, 0.19],
      ]) {
        const [x, z] = point(p, r, depth * inward)
        portals.add(piece, colour, x, h, z, 1, 1, 1, q)
      }
      for (const side of [-1, 1]) {
        for (let j = 0; j < 5; j++) block(0x50565c, side * 7.45, 1.27 + 1.6 * j, -0.088, 2.27, 0.046, 0.035)
        block(0x51565c, side * 7.74, 4.7, -0.078, 0.052, 9.46, 0.032)
      }
      block(0xf3f7ff, 0, 9.87, 6.94, 17.8, 0.25, 14.87)
      block(0x424953, 0, 9.55, 6.9, 17.65, 0.44, 14.6)
      block(0x666868, 0, 8.54, 6.78, 15.7, 1.73, 12.9)
      block(0x27343a, 0, 8.61, -0.25, 6.26, 0.96, 0.23)
      const sign = boreSign(Math.round(to - from))
      const [x, z] = point(p, r, -0.38 * inward)
      sign.position.set(x, h + 8.61, z)
      sign.rotation.y = face
      scene.add(sign)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(coords, 2))
  geometry.setAttribute('vaultHeight', new T.Float32BufferAttribute(heights, 1))
  geometry.computeVertexNormals()
  const lining = new T.MeshBasicNodeMaterial({ side: T.DoubleSide })
  const u = uv().x.abs(),
    s = uv().y
  const y = attribute('vaultHeight', 'float')
  const panel = texture(noise, uv().mul(0.23)).g.mul(0.48).add(0.76)
  const seam = s.div(4).fract().sub(0.5).abs().smoothstep(0.48, 0.498)
  const along = s.div(14).fract().sub(0.5).abs()
  const light = along
    .mul(Math.PI * 2)
    .cos()
    .mul(0.045)
    .add(0.145)
  const aggregate = scan(uv().add(y.mul(0.68)).div(2.4), grainTile.rock, 0.58)
  const concrete = vec3(0.78, 0.79, 0.78)
    .mul(panel)
    .mul(aggregate.z.add(1))
    .mul(light)
    .mul(seam.mul(-0.37).add(1))
  const band = y.sub(1.24).abs().lessThan(0.16)
  const wall = band.select(vec3(0.02, 0.125, 0.16), concrete)
  const vault = wall.mul(y.smoothstep(3, 5).mul(-0.8).add(1))
  const rail = u.sub(3.25).abs()
  const bulb = rail.lessThan(0.14).and(along.lessThan(0.087))
  const paint = y.sub(0.55).abs().lessThan(0.045).and(along.lessThan(0.024))
  const kerb = y.lessThan(0.24).and(u.lessThan(4.57))
  const edge = paint.select(vec3(1.46, 0.6, 0.055), kerb.select(vec3(0.31, 0.29, 0.24), vault))
  const strip = rail.lessThan(0.26).select(vec3(0.008, 0.011, 0.014), edge)
  const glow = rail.mul(-2.2).sub(along.mul(8)).exp()
  lining.colorNode = bulb.select(vec3(3.1, 2.75, 1.98), strip.add(vec3(0.74, 0.55, 0.33).mul(glow)))
  const vaultMesh = mesh(geometry, lining, scene)
  vaultMesh.name = 'Road vaults'
  vaultMesh.castShadow = vaultMesh.receiveShadow = false
  mesh(portals.geom(), equipment('rock', 0.82, 0, 0.75), scene)
}

function boreSign(length) {
  const canvas = document.createElement('canvas')
  const paint = () => {
    canvas.width = 1024
    canvas.height = 144
    const c = canvas.getContext('2d')
    c.fillStyle = '#15426a'
    c.fillRect(0, 0, 1024, 144)
    c.strokeStyle = c.fillStyle = '#f6f9f9'
    c.lineWidth = 5
    c.strokeRect(6, 6, 1012, 132)
    c.beginPath()
    c.arc(88, 75, 41, Math.PI, 0)
    c.lineTo(129, 109)
    c.lineTo(47, 109)
    c.fill()
    c.fillStyle = '#15426a'
    c.beginPath()
    c.arc(88, 75, 24, Math.PI, 0)
    c.lineTo(112, 112)
    c.lineTo(64, 112)
    c.fill()
    c.fillStyle = '#f6f9f9'
    c.font = 'bold 83px sans-serif'
    c.fillText('GALLERIA', 177, 103)
    c.textAlign = 'right'
    c.fillText(length + ' m', 960, 103)
  }
  paint()
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  releaseAfterUpload(map, (tex) => {
    paint()
    tex.needsUpdate = true
  })
  return new T.Mesh(new T.PlaneGeometry(6, 0.84), new T.MeshLambertMaterial({ map }))
}
