import * as T from 'three/webgpu'
import { V, clamp } from './geometry.js'
import { person } from './people.js'
import { at, nearest, nearRoutes, bearing, point, distance } from './routes.js'
export function effects({ scene, terrain }, a, prefs) {
  const H = terrain.height
  const pool = Array.from({ length: 12 }, (_, i) => {
    const skier = person(i % 3 ? 'ski' : 'board', (i % 7) + 1)
    scene.add(skier.root)
    if (i === 4 || i === 5 || i === 7) skier.root.scale.setScalar(0.68)
    return skier
  })
  const town = Array.from({ length: 7 }, (_, i) => {
    const walker = person('walk', i + 1)
    if (i === 2 || i === 5) walker.root.scale.setScalar(0.69)
    scene.add(walker.root)
    return walker
  })
  // A small class practices linked turns behind the instructor. Each student
  // follows the same line a moment later, including the direction change.
  const lessons = a.runs.filter(
    (line) =>
      ['Baby sx', 'Le Lac', 'La Ciclabile bassa', '91 tris', '70 bassa'].includes(line.name) &&
      line.len > 160,
  )
  const school = [4, 2, 1, 5].map((outfit, i) => {
    const rider = person('board', outfit)
    if (i) rider.root.scale.setScalar(0.78 - i * 0.046)
    scene.add(rider.root)
    return rider
  })
  let lesson
  let center = [Infinity, Infinity],
    routes = []
  // A feather of fine spray behind the board. Decouple the diffuse billows
  // from bright chips of hard snow for a soft edge against dark trees.
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d'),
    fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  fade.addColorStop(0, 'rgba(255,255,255,.84)')
  fade.addColorStop(0.32, 'rgba(250,252,255,.36)')
  fade.addColorStop(1, 'rgba(226,241,255,0)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 128, 128)
  const pixels = ctx.getImageData(0, 0, 128, 128)
  for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] *= 0.35 + Math.random() * 0.92
  ctx.putImageData(pixels, 0, 0)
  const mist = new T.InstancedMesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(canvas),
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      side: T.DoubleSide,
    }),
    80,
  )
  mist.frustumCulled = false
  mist.count = 0
  scene.add(mist)
  const puff = new T.Object3D()
  const snow = new T.InstancedMesh(
    new T.IcosahedronGeometry(0.024, 0),
    new T.MeshBasicMaterial({ color: 0xfffeff, transparent: true, opacity: 0.78 }),
    1880,
  )
  scene.add(snow)
  snow.frustumCulled = false
  const matrix = new T.Matrix4()
  const trail = new T.InstancedMesh(
    new T.BoxGeometry(0.146, 0.014, 0.88),
    new T.MeshBasicMaterial({ color: 0x758fbc, transparent: true, opacity: 0.32 }),
    450,
  )
  scene.add(trail)
  trail.frustumCulled = false
  trail.count = 0
  let index = 0,
    last = [Infinity, Infinity]
  const obj = new T.Object3D()
  function update(p, yaw, mode, t, speed, edge, air) {
    const riding = mode === 'ride',
      walking = mode === 'walk'
    const x = p[0],
      z = p[1],
      h = H(x, z)
    if (distance(p, center) > 106) {
      routes = nearRoutes(a.runs, p, 190)
        .filter((r) => r.line.len > 120)
        .slice(0, 4)
      center = p
      lesson = nearRoutes(lessons, p, 165)[0]?.line
    }
    let teacherDistance = Infinity
    school.forEach(({ root, pose }, i) => {
      root.visible = !!lesson && (riding || walking || mode === 'lift')
      if (!root.visible) return
      const s = lesson.len - 149 + ((t * 3.9) % 136) - i * 3.46
      const q = at(lesson, s)
      const direction = bearing(q, at(lesson, s + 3))
      const phase = s * 0.243
      const f = Math.sin(phase)
      const pos = point(q, direction + Math.PI / 2, f * 2.35 + 0.33 * Math.sin(i * 4))
      const yaw = direction + Math.atan(Math.cos(phase) * 0.57)
      const h = H(...pos)
      root.position.set(pos[0], h + 0.091, pos[1])
      const pitch = Math.atan2(h - H(...point(pos, yaw, 2)), 2)
      const roll = Math.atan2(H(...point(pos, yaw + 1.57, 1)) - H(...point(pos, yaw - 1.57, 1)), 2)
      root.rotation.set(pitch, yaw, roll + f * 0.052, 'YXZ')
      root.visible = s >= 0 && distance(p, pos) < 122
      pose(f * 0.57, t + i, 0.82)
      if (!i && root.visible) teacherDistance = distance(p, pos)
    })
    pool.forEach(({ root, pose }, i) => {
      const route = routes[i % routes.length]
      root.visible = !!route && mode !== 'meal'
      if (!root.visible) return
      const { line } = route,
        s0 = nearest(line, p).s
      const s = ((t * (5 + i * 0.55) + i * 45 + 22999 - s0) % 218) + s0 - 53
      if (s < 0 || s > line.len) {
        root.visible = false
        return
      }
      const q = at(line, s),
        r = bearing(q, at(line, s + 5))
      const f = Math.sin(t * 0.73 + i * 2),
        [X, Z] = point(q, r + 1.57, f * line.width * 0.31)
      const Y = H(X, Z)
      root.position.set(X, Y + 0.11, Z)
      root.rotation.set(
        Math.atan2(Y - H(...point([X, Z], r, 3)), 3),
        r + Math.cos(t * 0.73 + i * 2) * 0.32,
        -f * 0.18,
        'YXZ',
      )
      pose(f * 0.55, t, 1)
    })
    town.forEach(({ root, pose }, i) => {
      root.visible = walking
      if (!walking) return
      const q = point(center, 2.36 * i, 5 + i * 2)
      const X = q[0] + Math.sin(t * 0.22 + i) * 3,
        Z = q[1] + Math.cos(t * 0.22 + i) * 3
      root.position.set(X, H(X, Z) + 0.086, Z)
      root.rotation.y = t * 0.22 + i + 1.57
      pose(0, t * 5 + i, 0.74)
    })
    snow.count = 0
    if (prefs.weather === 'Snowfall') {
      for (let i = 0; i < 1180; i++) {
        const X = ((i * 123.43 + t * 0.9) % 40) - 20,
          Z = ((i * 34.03) % 40) - 20,
          Y = 12 - ((i * 13.472 + t * 1.86) % 17)
        snow.setMatrixAt(snow.count++, matrix.makeTranslation(x + X, h + Y, z + Z))
      }
    }
    mist.count = 0
    if (riding && !air && speed > 1) {
      const amt = clamp(speed / 18) * (0.685 + 0.54 * Math.abs(edge))
      for (let i = 0; i < 525 * amt; i++) {
        const f = (t * 2.64 + i * 0.381966) % 1
        const side = (0.79 + Math.sin(i * 74.24) * 0.34) * (0.39 + f * amt * 2.69)
        const [u, v] = point(p, yaw, -0.38 - f * amt * (1.31 + Math.cos(i * 0.63) * 1.05))
        const [X, Z] = point([u, v], yaw + Math.PI / 2, side * (edge < -0.24 ? -1 : 1))
        const Y = H(X, Z) + 0.104 + Math.sin(f * 3.14) * ((i % 29) / 29) * amt * 0.89
        const size = (1 - f) * (0.141 + (i % 7) * 0.105)
        snow.setMatrixAt(snow.count++, matrix.makeScale(size, size, size).setPosition(X, Y, Z))
        if (i % 3 === 0 && mist.count < 80) {
          puff.position.set(X, Y - 0.07, Z)
          puff.rotation.y = yaw
          puff.scale.setScalar((0.426 + f * 1.26) * amt)
          puff.updateMatrix()
          mist.setMatrixAt(mist.count++, puff.matrix)
        }
      }
      mist.instanceMatrix.needsUpdate = true
      const d = distance(last, p)
      if (d > 0.29) {
        if (d < 4) {
          obj.position.set((x + last[0]) / 2, (h + H(...last)) / 2 + 0.12, (z + last[1]) / 2)
          obj.rotation.set(Math.atan2(H(...last) - h, d), bearing(last, p), 0, 'YXZ')
          obj.scale.z = d * 1.34
          obj.updateMatrix()
          trail.setMatrixAt(index, obj.matrix)
          index = (index + 1) % 450
          trail.count = Math.min(trail.count + 1, 450)
          trail.instanceMatrix.needsUpdate = true
        }
        last = p
      }
    }
    snow.instanceMatrix.needsUpdate = true
    return teacherDistance
  }
  return update
}
