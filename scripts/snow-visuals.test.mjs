import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, PerspectiveCamera } from 'three/webgpu'
import { powderSpray } from '../src/powder.js'
import { snowTracks } from '../src/tracks.js'
import { groomedSnow, deepSnow } from '../src/snow-surface.js'

function line(small, surface, edge, slip) {
  const tracks = snowTracks(small)
  tracks.move([0, 0], 8)
  for (let i = -5; i <= 5; i++) tracks.carve([0, i * 0.25], slip, slip, edge, surface)
  const { data, width: n } = tracks.texture.image
  const middle = (n * n + n) / 2
  return data.slice(middle - 20, middle + 20)
}

for (const small of [false, true]) {
  const device = small ? 'touch' : 'desktop'
  test(device + ' edge cuts are narrower than skids and eject snow outside the turn', () => {
    const left = line(small, groomedSnow, 1, 0.02)
    const right = line(small, groomedSnow, -1, -0.02)
    const loose = line(small, deepSnow, 1, 0.02)
    const skid = line(small, groomedSnow, 1, 0.65)
    const width = (row) => row.filter((v) => v < 128).length
    assert(width(skid) > width(left) * 2)
    assert(width(loose) > width(left))
    assert(Math.min(...loose) < Math.min(...left))
    for (const row of [left, right.reverse()]) {
      const peak = row.indexOf(Math.max(...row))
      assert(row[peak] > 140)
      assert(peak < row.indexOf(Math.min(...row)))
    }
  })

  test(device + ' braking sweeps the length of the edge and banks snow in front of the stop', () => {
    for (const side of [1, -1]) {
      const marks = snowTracks(small)
      const { data, width: n } = marks.texture.image
      const scale = n / marks.width
      const slip = side * 1.31
      marks.move([0, 0], 8)
      for (let i = -6; i <= 6; i++) marks.carve([0, i * 0.25], slip, slip, side, groomedSnow)
      const middle = (n * n + n) / 2
      const row = data.slice(middle - 25, middle + 25)
      const width = row.filter((x) => x < 128).length / scale
      assert(width > 1.15 && width < 1.55, `swept ${width} m`)
      // A broadside scrape ends along the deck, with a short lip beyond the steel.
      const nose = middle + Math.round(1.5 * scale) * n
      const ahead = Array.from({ length: 7 }, (_, i) => data[nose + i * n])
      assert(Math.max(...ahead) > 150)
      assert.equal(ahead.at(-1), 128)
    }
  })

  test(device + ' linked turns leave a continuous groove through the edge change', () => {
    const marks = snowTracks(small)
    const { data, width: n } = marks.texture.image
    const scale = n / marks.width
    marks.move([0, 0], 8)
    for (let i = -6; i <= 6; i++) {
      const slip = (i - 1) * 0.02
      marks.carve([0, i * 0.16], slip, slip, i / 6, groomedSnow)
    }
    // The board still points into the previous turn when it rolls flat.
    for (let j = -Math.floor(scale * 0.95); j <= Math.floor(scale * 0.95); j++) {
      const mid = (n * n + n) / 2 + j * n
      const groove = data.slice(mid - 8, mid + 8)
      const first = groove.findIndex((v) => v < 128)
      const last = groove.findLastIndex((v) => v < 128)
      assert(first >= 0 && groove.slice(first, last + 1).every((v) => v < 128))
      const center = (first + last - 15) / 2
      const expected = (0.09 * (j + 0.5)) / (6 * 0.16)
      assert(Math.abs(center - expected) < 1)
    }
  })

  test(device + ' moving the snow texture preserves the cut and the broken lip until grooming', () => {
    const marks = snowTracks(small)
    const p = [-12369, 3318]
    const { data, width: n } = marks.texture.image
    marks.move(p, 12)
    for (let i = -6; i <= 6; i++) marks.carve([p[0] + i * 0.05, p[1] + i * 0.28], 0.2, 0.28, 0.91, deepSnow)
    const before = data.slice()
    const shift = Math.round(n * 0.21)
    const scale = n / marks.width
    marks.move([p[0] + shift / scale, p[1]], 12.05)
    // Compare the overlap while the texture has a different physical origin.
    for (let j = n / 2 - 52; j < n / 2 + 52; j++) {
      const mid = j * n + n / 2
      assert.deepEqual(data.slice(mid - shift - 30, mid - shift + 30), before.slice(mid - 30, mid + 30))
    }
    marks.move(p, 22)
    assert(data.every((x) => x === 128))
  })
}

// Emit for one frame and follow the same crystals through free flight.
function burst(yaw, edge, slip) {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  camera.position.set(0, 2, -6)
  const spray = powderSpray(scene, camera, { height: () => 0 }, { quality: 'High', weather: 'Clear' })
  const u = Math.sin(yaw),
    v = Math.cos(yaw)
  spray([-0.25 * u, -0.25 * v], 0, yaw, edge, slip, 15, true, 0, groomedSnow)
  return function sample(t, air) {
    spray([0, 0], t, yaw, edge, slip, 15, true, air, groomedSnow)
    const chips = scene.children[1]
    assert(chips.count > 5)
    const matrix = chips.instanceMatrix.array
    const across = [],
      along = []
    for (let i = 0; i < chips.count; i++) {
      const x = matrix[i * 16 + 12],
        z = matrix[i * 16 + 14]
      across.push(v * x - u * z)
      along.push(u * x + v * z)
    }
    const mean = (a) => a.reduce((sum, x) => sum + x) / a.length
    return {
      offset: mean(across),
      forward: mean(along),
      spread: Math.max(...across) - Math.min(...across),
    }
  }
}

test('snow leaves the loaded edge and arcs out of each turn as the board changes sides', () => {
  for (const side of [1, -1]) {
    const sample = burst(0.73, side, -0.05 * side)
    assert(sample(1 / 60, 0).offset * side > 0.03)
    assert(sample(1 / 60 + 0.125, 1).offset * side < -0.25)
  }
})

test('both braking edges fan crystals forward across the deck on a diagonal traverse', () => {
  for (const side of [1, -1]) {
    const sample = burst(-1.26, side, side * 1.31)
    sample(1 / 60, 0)
    const fan = sample(1 / 60 + 0.125, 1)
    assert(fan.forward > 1.25)
    assert(Math.abs(fan.offset) < 0.56)
    assert(fan.spread > 1.15)
  }
})

function plume(surface, shade, speed = 15, slip = 0.15, quality = 'High') {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const draw = powderSpray(scene, camera, { height: () => 0, shade }, { quality, weather: 'Clear' })
  function tick(i, riding = true) {
    const z = (i * speed) / 60
    camera.position.set(0, 1.82, z - 4)
    draw([0, z], i / 60, 0, 0.84, slip, speed, riding, 0, surface)
  }
  for (let i = 0; i < 40; i++) tick(i)
  const [clouds, chips] = scene.children
  return { clouds, chips, tick }
}

test('powder stops keep mist low and throw large chips past both ends of the board', () => {
  for (const quality of ['High', 'Performance']) {
    const { clouds, chips } = plume(deepSnow, null, 8, 1.31, quality)
    assert(clouds.count > 0)
    for (let i = 0; i < clouds.count; i++) {
      assert(clouds.instanceMatrix.array[i * 16 + 13] < 0.65)
      assert(clouds.geometry.attributes.color.getW(i) < 0.2)
    }
    const matrix = chips.instanceMatrix.array
    let left = 0,
      right = 0
    for (let i = 0; i < chips.count * 16; i += 16) {
      const size = Math.hypot(matrix[i], matrix[i + 1], matrix[i + 2])
      if (matrix[i + 13] < 0.25 || size < 0.012) continue
      if (matrix[i + 12] < -0.85) left++
      if (matrix[i + 12] > 0.85) right++
    }
    assert(left > 0 && right > 0)
  }
})

test('powder fans have more airborne grains, clear the lens, then dissipate without a lingering trail', () => {
  const firm = plume(groomedSnow)
  const { clouds, chips, tick } = plume(deepSnow)
  assert(chips.count > firm.chips.count)
  assert(clouds.count > 0 && chips.count > 0)
  for (const mesh of [clouds, chips]) {
    const matrix = mesh.instanceMatrix.array
    for (let i = 0; i < mesh.count; i++) {
      const x = matrix[i * 16 + 12],
        y = matrix[i * 16 + 13],
        z = matrix[i * 16 + 14]
      assert(Math.hypot(x, y - 1.82, z - 5.75) > 0.4)
    }
  }
  for (let i = 40; i < 120; i++) tick(i, false)
  assert.equal(chips.count, 0)
  assert.equal(clouds.count, 0)
})

test('suspended powder takes on canopy shade without spawning extra flakes', () => {
  const shade = {
    width: 240,
    origin: { value: { x: 0, y: 0 } },
    texture: { image: { width: 4, data: new Uint8Array(16).fill(224) } },
  }
  const open = plume(deepSnow).clouds
  const forest = plume(deepSnow, shade).clouds
  assert.equal(open.count, forest.count)
  assert(open.count > 0)
  for (let i = 0; i < open.count; i++) {
    assert(forest.geometry.attributes.color.getX(i) < open.geometry.attributes.color.getX(i) * 0.65)
  }
})

test('fine spray and tumbling chips stay on top of the raised shoulder through a carve', () => {
  for (const quality of ['High', 'Performance']) {
    const scene = new Scene()
    const camera = new PerspectiveCamera()
    camera.position.set(0, 1.9, -5)
    const terrain = { height: (x, z) => 0.15 * x - 0.25 * z }
    const lip = 0.07
    const spray = powderSpray(scene, camera, terrain, { quality }, () => lip)
    for (let i = 0; i < 35; i++) spray([0, i * 0.2], i / 60, 0, 0.89, 0.16, 12, true, 0, groomedSnow)
    for (const mesh of scene.children) {
      const m = mesh.instanceMatrix.array
      assert(mesh.count > 4)
      for (let i = 0; i < mesh.count * 16; i += 16)
        assert(m[i + 13] - terrain.height(m[i + 12], m[i + 14]) > lip - 1e-6)
    }
  }
})
