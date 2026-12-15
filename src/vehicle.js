import * as T from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Batch, mesh, group, V } from './geometry.js'

const black = 0x162133,
  rubber = 0x151820,
  red = 0xb92f1c,
  silver = 0xadb5bf,
  glass = 0x22405a
function rounded(b, c, x, y, z, w, h, d, r = 0.05, tilt = 0) {
  b.add(
    new RoundedBoxGeometry(w, h, d, 2, r),
    c,
    x,
    y,
    z,
    1,
    1,
    1,
    new T.Quaternion().setFromAxisAngle(V(1, 0, 0), tilt),
  )
}
export function buildCar(scene) {
  const car = group(scene)
  const b = new Batch()
  rounded(b, black, 0, 0.457, 0, 1.96, 0.326, 4.39, 0.129)
  rounded(b, red, 0, 0.825, 0, 1.98, 0.689, 4.31, 0.18)
  rounded(b, red, 0, 1.064, 1.19, 1.862, 0.243, 1.72, 0.097, 0.076)
  rounded(b, black, 0, 1.248, -0.39, 1.827, 0.719, 2.99, 0.182)
  rounded(b, red, 0, 1.625, -0.445, 1.812, 0.171, 2.747, 0.085)
  rounded(b, 0xfffaf3, 0, 1.695, -0.448, 1.719, 0.069, 2.616, 0.033)
  rounded(b, black, 0, 1.581, -1.867, 1.869, 0.113, 0.438, 0.049)
  rounded(b, 0x152937, 0, 1.239, 1.193, 1.674, 0.845, 0.165, 0.077, -0.726)
  rounded(b, glass, 0, 1.277, -1.916, 1.655, 0.637, 0.158, 0.077, 0.312)
  rounded(b, black, 0, 0.746, 2.147, 1.539, 0.392, 0.122)
  rounded(b, silver, 0, 0.493, -2.201, 1.176, 0.151, 0.064)
  rounded(b, 0xf8eed9, 0, 0.711, -2.191, 0.58, 0.132, 0.036)
  b.box(black, 0, 0.747, -2.216, 0.383, 0.033, 0.01)
  b.box(0xfa440b, 0, 1.551, -2.073, 0.555, 0.043, 0.021)
  b.line(black, 0.368, 1.049, -2.088, -0.348, 1.12, -2.072, 0.016)
  for (let s of [-1, 1]) {
    rounded(b, red, 0.902 * s, 1.274, -0.374, 0.137, 0.67, 2.918)
    rounded(b, glass, 0.939 * s, 1.31, 0.317, 0.095, 0.49, 1.138)
    rounded(b, glass, 0.939 * s, 1.31, -0.977, 0.095, 0.49, 1.227)
    rounded(b, black, s * 0.957, 1.31, -0.323, 0.092, 0.551, 0.112)
    rounded(b, black, s * 0.698, 0.908, -2.14, 0.486, 0.254, 0.111)
    rounded(b, 0xff361c, s * 0.695, 0.913, -2.212, 0.424, 0.14, 0.069)
    b.box(0xffcb91, s * 0.746, 0.893, -2.251, 0.212, 0.039, 0.012)
    rounded(b, 0xfff4c9, s * 0.716, 0.907, 2.132, 0.369, 0.161, 0.098)
    rounded(b, black, s * 1.031, 1.171, 0.766, 0.236, 0.176, 0.2)
    for (let j of [-1, 1]) {
      b.box(silver, 0.994 * s, 0.944, j * 0.602 - 0.45, 0.047, 0.053, 0.231)
      b.box(black, 0.568 * s, 1.783, j * 0.759 - 0.351, 0.121, 0.177, 0.114)
      b.box(silver, 0, 1.882, j * 0.759 - 0.351, 1.561, 0.054, 0.085)
      const z = j * 1.371
      b.line(rubber, 0.753 * s, 0.406, z, 1.04 * s, 0.406, z, 0.391, 0.391, 28)
      b.line(silver, 1.03 * s, 0.406, z, 1.05 * s, 0.406, z, 0.235, 0.235, 24)
      b.line(black, 1.05 * s, 0.406, z, 1.065 * s, 0.406, z, 0.191, 0.191, 18)
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3
        b.line(silver, 1.073 * s, 0.406, z, 1.073 * s, 0.406 + Math.sin(a) * 0.2, z + Math.cos(a) * 0.2, 0.029)
      }
    }
  }
  rounded(b, 0x232a34, 0, 2.047, -0.346, 0.85, 0.342, 2.429, 0.159)
  rounded(b, 0xd5d8da, 0, 2.18, -0.362, 0.86, 0.253, 2.445, 0.126)
  const mat = new T.MeshPhongMaterial({ vertexColors: true, shininess: 32, specular: 0x434349 })
  mesh(b.geom(), mat, car)
  return car
}
