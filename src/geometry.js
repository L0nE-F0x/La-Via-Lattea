import * as T from 'three/webgpu'
export const V = (x, y, z) => new T.Vector3(x, y, z)
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(x, b))
export const mix = (a, b, t) => a + (b - a) * t
export function random(s) {
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
}
export function mesh(g, m, owner, x = 0, y = 0, z = 0) {
  const a = new T.Mesh(g, m)
  a.position.set(x, y, z)
  a.castShadow = a.receiveShadow = true
  owner?.add(a)
  return a
}
export function group(owner, x = 0, y = 0, z = 0) {
  const a = new T.Group()
  owner?.add(a)
  a.position.set(x, y, z)
  return a
}
export const solid = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
const cube = new T.BoxGeometry(),
  orb = new T.SphereGeometry(1, 14, 10),
  rod = new T.CylinderGeometry(1, 1, 1, 10)
const up = V(0, 1, 0),
  tmp = V(),
  normal = V(),
  matrix = new T.Matrix4(),
  nm = new T.Matrix3(),
  color = new T.Color()
const euler = (x = 0, y = 0, z = 0) => new T.Quaternion().setFromEuler(new T.Euler(x, y, z, 'YXZ'))
// Merge static shapes, retaining each vertex's normal and linear color.
export class Batch {
  p = []
  n = []
  c = []
  i = []
  add(g, c, x = 0, y = 0, z = 0, w = 1, h = 1, d = 1, q = euler()) {
    const a = g.attributes,
      offset = this.p.length / 3
    color.set(c)
    matrix.compose(V(x, y, z), q, V(w, h, d))
    nm.getNormalMatrix(matrix)
    for (let i = 0; i < a.position.count; i++) {
      tmp.fromBufferAttribute(a.position, i).applyMatrix4(matrix)
      normal.fromBufferAttribute(a.normal, i).applyNormalMatrix(nm)
      this.p.push(tmp.x, tmp.y, tmp.z)
      this.n.push(normal.x, normal.y, normal.z)
      this.c.push(
        color.r * (a.color?.getX(i) ?? 1),
        color.g * (a.color?.getY(i) ?? 1),
        color.b * (a.color?.getZ(i) ?? 1),
      )
    }
    if (g.index) for (const i of g.index.array) this.i.push(i + offset)
    else for (let i = 0; i < a.position.count; i++) this.i.push(i + offset)
    return this
  }
  box(c, x, y, z, w, h, d, rx, ry, rz) {
    return this.add(cube, c, x, y, z, w, h, d, euler(rx, ry, rz))
  }
  ball(c, x, y, z, w, h, d, rx, ry, rz) {
    return this.add(orb, c, x, y, z, w, h, d, euler(rx, ry, rz))
  }
  line(c, x, y, z, X, Y, Z, r, end = r, n = 10) {
    const delta = V(X - x, Y - y, Z - z),
      length = delta.length()
    if (!length) return this
    const g = end === r && n === 10 ? rod : new T.CylinderGeometry(end / r, 1, 1, n)
    return this.add(
      g,
      c,
      (x + X) / 2,
      (y + Y) / 2,
      (z + Z) / 2,
      r,
      length,
      r,
      new T.Quaternion().setFromUnitVectors(up, delta.normalize()),
    )
  }
  geom() {
    const g = new T.BufferGeometry()
    for (const [k, arr] of [
      ['position', this.p],
      ['color', this.c],
      ['normal', this.n],
    ])
      g.setAttribute(k, new T.Float32BufferAttribute(arr, 3))
    g.setIndex(this.i)
    return g
  }
  bake(owner, x, y, z) {
    return mesh(this.geom(), solid, owner, x, y, z)
  }
}
export function disposeGroup(obj) {
  obj.traverse((m) => {
    if (m.isMesh && !m.geometry.userData.shared) m.geometry.dispose()
    if (m.isInstancedMesh) m.dispose()
  })
  obj.clear()
}
export function label(text, bg = '#172e42', fg = 'white') {
  const c = document.createElement('canvas')
  c.width = 512
  c.height = 96
  const ctx = c.getContext('2d')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, 512, 96)
  ctx.fillStyle = fg
  ctx.font = '700 60px "Barlow Condensed",sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 256, 46, 470)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  return new T.MeshBasicMaterial({ map, side: T.DoubleSide })
}
