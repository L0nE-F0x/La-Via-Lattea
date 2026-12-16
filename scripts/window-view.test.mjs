import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three/webgpu'
import { windowRenderer, windowViews } from '../src/window-view.js'

const close = (a, b) => assert(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)

function windowScene(system) {
  const scene = new T.Scene()
  const room = {
    door: { wall: [11, 12], yaw: -Math.PI },
    height: 980,
    windows: windowViews(new T.Texture()),
    scene: new T.Scene(),
    camera: new T.PerspectiveCamera(66, 1.3, 0.045, 42),
  }
  const camera = room.camera
  camera.position.set(0, 1.59, -1.2)
  const draws = []
  const renderer = {
    coordinateSystem: system,
    target: 'original',
    getRenderTarget() {
      return this.target
    },
    setRenderTarget(t) {
      this.target = t
    },
    render(source, cam) {
      assert(
        room.windows.banks.every((bank) => !bank.glass.visible),
        'no recursive reflections',
      )
      cam.updateMatrixWorld()
      draws.push({ camera: cam.clone(), exterior: source === scene, target: this.target })
    },
  }
  const render = windowRenderer()
  return {
    room,
    camera,
    renderer,
    draws,
    draw: (quality = 'High') => render(renderer, scene, room, quality),
  }
}

for (const system of [T.WebGLCoordinateSystem, T.WebGPUCoordinateSystem]) {
  const backend = system === T.WebGPUCoordinateSystem ? 'WebGPU' : 'WebGL 2'
  test(
    backend + ' matches every corner of a moving eye to the surveyed front door and its reflection',
    () => {
      const { room, camera, renderer, draws, draw } = windowScene(system)
      const bank = room.windows.banks[1]
      for (const x of [-0.34, 0, 0.48]) {
        camera.position.x = x
        draws.length = 0
        draw()
        assert.equal(draws.length, 2)
        assert.equal(draws[0].target, bank.street)
        assert.equal(draws[1].target, bank.mirror)
        assert.equal(renderer.target, 'original')
        assert(room.windows.banks.every((b) => b.glass.visible))
        for (const i of [-1, 1]) {
          for (const j of [-1, 1]) {
            const corner = new T.Vector3(i * 0.665, 1.52 + j * 0.595, -3.599)
            const reflection = corner.clone().project(draws[1].camera)
            close(reflection.x, -i)
            close(reflection.y, j)
            const street = corner.set(11 + corner.x, 980 + corner.y, 11.2).project(draws[0].camera)
            close(street.x, i)
            close(street.y, j)
            close(street.z, system === T.WebGPUCoordinateSystem ? 0 : -1)
          }
        }
      }
    },
  )
}

test('walking sideways moves nearby guests across the screen more than a distant ridge', () => {
  const { camera, draws, draw } = windowScene(T.WebGPUCoordinateSystem)
  const shots = []
  for (const x of [-0.2, 0.2]) {
    camera.position.x = x
    draw()
    const street = draws.at(-2).camera
    shots.push(
      [1.4, 650].map((d) => {
        const atGlass = new T.Vector3(11, 981.52, 11.2 - d).project(street)
        return new T.Vector3(atGlass.x * 0.665, 1.52, -3.599).project(camera).x
      }),
    )
  }
  assert(shots[0][0] - shots[1][0] > 50 * (shots[0][1] - shots[1][1]))
})

test('each pair of side windows shares one continuous view and refreshes on a stationary frame', () => {
  const { room, camera, draws, draw } = windowScene(T.WebGLCoordinateSystem)
  camera.position.z = 0
  for (const side of [-1, 1]) {
    const bank = room.windows.banks[side + 1]
    camera.rotation.y = (-side * Math.PI) / 2
    draws.length = 0
    draw('Balanced')
    draw('Balanced')
    assert.deepEqual(
      draws.map((d) => d.exterior),
      [true, false, true, false],
    )
    assert.equal(draws[2].target, bank.street)
    assert.equal(draws[3].target, bank.mirror)
    assert(bank.street.width > bank.mirror.width)
    assert.equal(bank.street.samples, 0)
    const plane = (m, x, y, z, w, h) => new T.Mesh(new T.PlaneGeometry(w, h), m)
    for (const z of [-1.94, 1.94]) {
      let pane
      room.windows.install((...args) => (pane = plane(...args)), side, z)
      const { uv, uv1 } = pane.geometry.attributes
      for (let i = 0; i < uv.count; i++) {
        const across = side * z + 3.1 * (uv1.getX(i) - 0.5)
        close(uv.getX(i), 0.5 + across / 6.98)
        close(uv.getY(i), 1 - uv1.getY(i))
        assert.equal(pane.material, bank.glass)
      }
    }
  }
})

test('no render work facing a blank wall, and a failed pass restores glass and the prior target', () => {
  const { room, camera, renderer, draws, draw } = windowScene(T.WebGPUCoordinateSystem)
  camera.rotation.y = Math.PI
  draw()
  assert.equal(draws.length, 0)
  camera.rotation.y = 0
  renderer.render = () => {
    throw new Error('device lost')
  }
  assert.throws(draw, /device lost/)
  assert.equal(renderer.target, 'original')
  assert(room.windows.banks.every((bank) => bank.glass.visible))
})

test('the entrance crops the side cameras without moving a single projected texel', () => {
  const { camera, draws, draw } = windowScene(T.WebGPUCoordinateSystem)
  camera.position.set(0, 1.59, -2.93)
  camera.aspect = 16 / 9
  camera.rotation.y = Math.PI
  camera.updateProjectionMatrix()
  draw()
  assert.equal(draws.length, 4)
  for (const [i, side] of [-1, 1].entries()) {
    const street = draws[2 * i]
    assert(street.exterior)
    const { width, viewport } = street.target
    assert(viewport.z < width / 2)
    const x = 11 + side * (4.15 + 2.9)
    const point = new T.Vector3(x, 982, 11.2).project(street.camera)
    const expected = (0.5 + (side * 2.9) / 6.98) * width
    close(viewport.x + (viewport.z * (point.x + 1)) / 2, expected)
    assert.equal(street.target.samples, 4)
  }
})
