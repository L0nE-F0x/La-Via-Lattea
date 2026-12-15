import * as T from 'three/webgpu'
import { V, clamp } from './geometry.js'
import { darkness } from './daylight.js'
import { person } from './people.js'
import { snowTrack } from './tracks.js'
import { avoid, slideTree, slideBox } from './contacts.js'
import { at, nearest, nearRoutes, bearing, point, distance, wrap } from './routes.js'
export function effects({ scene, terrain, trunks, camera }, a, prefs, world, deck) {
  const H = terrain.height
  function onPatio(p) {
    if (!world.hut.visible) return false
    const [u, v] = deck.local(p)
    return Math.abs(u) < 8 && v > -12.5 && v < 7.7
  }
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
  const people = ['Marta', 'Enzo', 'Luca', 'Chloé', 'Sofia', 'Tom', 'Noémie']
  const locals = []
  // Two halves of a boot tread pressed into the snow. Reuse a finite
  // strip of prints as the player explores, including in first person.
  const prints = new T.InstancedMesh(
    new T.BoxGeometry(0.127, 0.006, 0.128),
    new T.MeshBasicMaterial({ color: 0x334872, transparent: true, opacity: 0.31, depthWrite: false }),
    300,
  )
  scene.add(prints)
  prints.frustumCulled = false
  prints.count = 0
  let heel = 0
  function footfall(p, yaw, side) {
    const boot = point(p, yaw + 1.57, 0.115 * side)
    const r = yaw + side * 0.073
    const pitch = Math.atan2(H(...point(boot, r, -0.3)) - H(...point(boot, r, 0.3)), 0.6)
    const roll = Math.atan2(H(...point(boot, r + 1.57, 0.3)) - H(...point(boot, r + 1.57, -0.3)), 0.6)
    for (const d of [-0.073, 0.074]) {
      const [x, z] = point(boot, r, d)
      obj.position.set(
        x,
        H(x, z) + (routes.some(({ line }) => nearest(line, boot).d < line.width * 0.5) ? 0.086 : 0.022),
        z,
      )
      obj.rotation.set(pitch, r, roll, 'YXZ')
      obj.scale.set(d < 0 ? 0.82 : 1, 1, 1)
      obj.updateMatrix()
      prints.setMatrixAt(heel, obj.matrix)
      heel = (heel + 1) % 300
      prints.count = Math.min(prints.count + 1, 300)
    }
    prints.instanceMatrix.needsUpdate = true
  }
  const anchors = [
    ...a.areas,
    ...a.huts,
    ...a.lifts.flatMap((l) => [
      { p: l.p[0], landing: world.landing(l, false) },
      { p: l.p.at(-1), landing: world.landing(l) },
    ]),
  ]
  let square,
    lastTime = 0
  function pedestrians(p, t, show, riding, heading, speed) {
    const dt = Math.min(0.12, t - lastTime)
    lastTime = t
    if (!square || distance(square.p, p) > 46) {
      square = anchors.reduce((best, a) => (distance(p, a.p) < distance(p, best.p) ? a : best))
    }
    locals.length = 0
    if (world.counter.visible) locals.push(...world.counter.userData.guests)
    const lead = point(p, heading, Math.min(speed * 0.38, 5))
    const nearby = show && distance(square.p, p) < 55
    const { counter, vehicle, hut } = world
    const obstacles = [counter, vehicle, hut].map((m, i) => [
      m.position.x,
      m.position.z,
      [5, 2.5, 15][i],
      [4, 5, 10][i],
      m.rotation.y,
    ])
    obstacles.push(...world.lanes)
    town.forEach((guest, i) => {
      const { root, pose } = guest
      root.visible = nearby
      if (!nearby) return
      if (guest.anchor !== square) {
        guest.anchor = square
        // Fixed destinations around an actual base, stop or chalet. Guests
        // keep their own positions instead of orbiting the player.
        guest.origin = point(square.p, 0.56 + 2.39 * i, 6.4 + i * 1.94)
        if (square.landing && distance(guest.origin, square.landing) < 7.1)
          guest.origin = point(
            guest.origin,
            bearing(square.landing, guest.origin),
            7.1 - distance(guest.origin, square.landing),
          )
        guest.p = guest.origin.slice()
        guest.phase = 0
        guest.step = 0
        guest.id = i
        guest.name = people[i]
      }
      const chatting = distance(guest.p, p) < 2.9 && !riding
      const before = guest.p
      guest.phase += chatting ? 0 : dt
      const t0 = guest.phase * 0.34
      const path = point(guest.origin, 2.39 * i + 1.98, Math.sin(t0) * 3.85)
      const q = point(before, bearing(before, path), Math.min(dt * 1.38, distance(before, path)))
      // Keep the landing lane and the start of the nearby pistes clear.
      if (square.landing) {
        for (const { line } of routes) {
          const start = at(line, Math.min(20, line.len * 0.25))
          if (distance(start, square.p) < 40) slideTree(q, [...start, 5.6])
        }
        slideTree(q, [...square.landing, 3.5])
      }
      if (riding) {
        const away = distance(lead, q)
        if (away < 3.8) {
          const evade = point(q, bearing(lead, q), dt * 2.65 * clamp(3.8 - away))
          q[0] = evade[0]
          q[1] = evade[1]
        }
        slideTree(q, [...p, 1.09])
      }
      avoid(q, world.solids, trunks, obstacles)
      const moved = Math.min(distance(q, before), dt * 1.45)
      const r = chatting ? bearing(q, p) : moved > dt * 0.04 ? bearing(before, q) : root.rotation.y
      guest.p = q
      guest.contact = [q[0], q[1], 0.57]
      if (distance(p, q) > 43 || onPatio(q)) {
        root.visible = false
        return
      }
      root.position.set(q[0], H(...q) + 0.034, q[1])
      root.rotation.y += wrap(r - root.rotation.y) * (1 - Math.exp(-8 * dt))
      guest.step += moved * 4.76
      pose(0, guest.step, dt ? (moved / dt) * 0.25 : 0, 0, 0, 0, t + i)
      locals.push(guest)
    })
  }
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
  // The transparent snow effects are unlit. Give the displaced powder
  // and its track a common moonlit colour, with brighter airborne chips.
  const powder = mist.material.color
  const moonlit = new T.Color(0x506898)
  const glint = new T.Color(0x849ece)
  const tread = new T.Color(0x101934)
  const trail = snowTrack(scene, H, powder)
  const obj = new T.Object3D()
  function update(p, yaw, mode, t, speed, edge, air, slip, onPiste, open) {
    powder.setHex(0xffffff).lerp(moonlit, darkness.value)
    snow.material.color.setHex(0xfffeff).lerp(glint, darkness.value)
    prints.material.color.setHex(0x334872).lerp(tread, darkness.value)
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
      root.visible = open && !!lesson && (riding || walking || mode === 'lift')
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
      root.visible =
        s >= 0 &&
        distance(p, pos) < 122 &&
        !onPatio(pos) &&
        !world.lanes.some((b) => slideBox([...pos], b, 0.75))
      pose(f * 0.57, t + i, 0.82)
      if (!i && root.visible) teacherDistance = distance(p, pos)
    })
    pool.forEach(({ root, pose }, i) => {
      const route = routes[i % routes.length]
      root.visible = open && !!route && mode !== 'meal'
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
      if (onPatio([X, Z]) || world.lanes.some((b) => slideBox([X, Z], b, 0.75))) {
        root.visible = false
        return
      }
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
    pedestrians(p, t, walking || riding || mode === 'lift' || mode === 'queue', riding, yaw, speed)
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
      const amt = clamp(
        clamp(speed / 16) * (0.34 + 0.73 * Math.abs(edge)) + clamp(speed / 7) * Math.abs(slip) * 0.72,
        0,
        1.27,
      )
      for (let i = 0; i < 525 * amt; i++) {
        const f = (t * 2.64 + i * 0.381966) % 1
        const side = (0.79 + Math.sin(i * 74.24) * 0.34) * (0.39 + f * amt * 2.69)
        const [u, v] = point(p, yaw, -0.38 - f * amt * (1.31 + Math.cos(i * 0.63) * 1.05))
        const [X, Z] = point(
          [u, v],
          yaw + Math.PI / 2,
          side * (Math.abs(edge + slip) < 0.12 ? (i % 2 ? -0.5 : 0.5) : -Math.sign(edge + slip)),
        )
        const Y = H(X, Z) + 0.104 + Math.sin(f * 3.14) * ((i % 29) / 29) * amt * 0.89
        const size = (1 - f) * (0.141 + (i % 7) * 0.105)
        snow.setMatrixAt(snow.count++, matrix.makeScale(size, size, size).setPosition(X, Y, Z))
        if (i % 3 === 0 && mist.count < 80) {
          puff.position.set(X, Y - 0.07, Z)
          puff.quaternion.copy(camera.quaternion)
          puff.scale.setScalar((0.426 + f * 1.26) * amt)
          puff.updateMatrix()
          mist.setMatrixAt(mist.count++, puff.matrix)
        }
      }
      mist.instanceMatrix.needsUpdate = true
      trail(p, yaw, slip, onPiste)
    } else trail(null)
    snow.instanceMatrix.needsUpdate = true
    return teacherDistance
  }
  update.footfall = footfall
  update.locals = locals
  return update
}
