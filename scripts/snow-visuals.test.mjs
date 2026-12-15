import assert from 'node:assert/strict'
import test from 'node:test'
import { Scene, PerspectiveCamera } from 'three/webgpu'
import { powderSpray } from '../src/powder.js'
import { snowTracks } from '../src/tracks.js'
import { groomedSnow, deepSnow } from '../src/snow-surface.js'

function line(small, surface, edge, slip) {
  const tracks = snowTracks(small)
  tracks.move([0, 0], 8)
  for (let i = -5; i <= 5; i++) tracks.carve([0, i * 0.25], 0, slip, edge, surface)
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

function plume(surface, shade) {
  const scene = new Scene()
  const camera = new PerspectiveCamera()
  const draw = powderSpray(scene, camera, { height: () => 0, shade }, { quality: 'High', weather: 'Clear' })
  function tick(i, riding = true) {
    const z = (i * 15) / 60
    camera.position.set(0, 1.82, z - 4)
    draw([0, z], i / 60, 0, 0.84, 0.15, 15, riding, 0, surface)
  }
  for (let i = 0; i < 40; i++) tick(i)
  const [clouds, chips] = scene.children
  return { clouds, chips, tick }
}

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
