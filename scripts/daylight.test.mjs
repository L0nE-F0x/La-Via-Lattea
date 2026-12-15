import test from 'node:test'
import assert from 'node:assert/strict'
import { Object3D, Scene, Texture, Vector2, Vector3 } from 'three/webgpu'
import { uniform } from 'three/tsl'
import { daylight, darkness } from '../src/daylight.js'

function setup() {
  const scene = new Scene()
  const direction = uniform(new Vector3()),
    shadows = uniform(0),
    shade = uniform(0)
  const light = daylight(scene, new Texture(), direction, shadows, shade, uniform(new Vector2()))
  light.weather('Live', true)
  return { scene, light, direction: direction.value, shadows, shade }
}

test('the winter sky lights the east at dawn and the west at dusk, with brief alpenglow on both sides', () => {
  const { light, direction } = setup()
  light.setHour(7.3)
  assert(direction.x > 0.8 && light.alpenglow.value > 0.9)
  const warmth = light.sun.color.r / light.sun.color.b
  light.setHour(12.25)
  assert.equal(light.alpenglow.value, 0)
  assert.equal(darkness.value, 0)
  assert(direction.y > 0.5 && light.sun.color.r / light.sun.color.b < warmth)
  light.setHour(17.25)
  assert(direction.x < -0.8 && light.alpenglow.value > 0.9)
  light.setHour(21)
  assert.equal(light.alpenglow.value, 0)
  assert.equal(darkness.value, 1)
  assert(light.sun.color.b > light.sun.color.r && light.sun.intensity > 0)
})

test('photography presets stay lit and snow suppresses direct light, with no residual tint when cleared', () => {
  const { light, direction, shadows, shade } = setup()
  const snapshot = () => [
    direction.toArray(),
    light.sun.color.toArray(),
    light.sun.intensity,
    shade.value,
    light.alpenglow.value,
    darkness.value,
  ]
  light.setHour(8)
  const live = snapshot()
  light.weather('Snowfall', false)
  assert.equal(shadows.value, 0)
  assert.equal(light.alpenglow.value, 0)
  assert(light.sun.intensity < live[2] * 0.2 && shade.value <= 0.25)
  light.weather('Live', true)
  assert.equal(shadows.value, 1)
  assert.deepEqual(snapshot(), live)
  for (const weather of ['Clear', 'Golden hour']) {
    light.weather(weather, true)
    light.setHour(3)
    const early = snapshot()
    light.setHour(14)
    assert.deepEqual(snapshot(), early)
    assert.equal(darkness.value, 0)
    assert.equal(light.alpenglow.value > 0.8, weather === 'Golden hour')
  }
})

test('sky and shadow follow the rider throughout a full day with one shadow map and a stable light count', () => {
  const { scene, light, direction, shade } = setup()
  const sky = scene.children.find((o) => o.isMesh)
  const lights = scene.children.filter((o) => o.isLight)
  assert.equal(lights.length, 6)
  assert.equal(lights.filter((o) => o.castShadow).length, 1)
  const point = new Vector3(-1587.7, 2684.5, -1828.5)
  const counter = new Object3D(),
    hut = new Object3D()
  counter.position.copy(point)
  light.setResort({ counter, hut }, [])
  const texel = (light.sun.shadow.camera.right - light.sun.shadow.camera.left) / light.sun.shadow.mapSize.x
  for (let minute = 0; minute <= 1440; minute += 3) {
    light.setHour(minute / 60)
    light.focus(point)
    assert(sky.position.equals(point))
    assert(Math.abs(direction.length() - 1) < 1e-8 && direction.y > 0.12)
    for (const u of [shade, darkness, light.alpenglow]) assert(u.value >= 0 && u.value <= 1)
    assert(lights.every((o) => Number.isFinite(o.intensity) && o.intensity >= 0))
    const lit = lights.some((o) => o.isPointLight && o.intensity > 0)
    assert.equal(lit, darkness.value > 0)
    const axis = new Vector3(direction.z, 0, -direction.x).normalize()
    const x = light.sun.target.position.dot(axis) / texel
    assert(Math.abs(x - Math.round(x)) < 1e-8)
  }
  assert.deepEqual(
    scene.children.filter((o) => o.isLight),
    lights,
  )
})
