import test from 'node:test'
import assert from 'node:assert/strict'
import { createFootsteps } from '../src/footsteps.js'

function setup() {
  const output = {}
  const noise = { duration: 2, sampleRate: 48000 }
  const sources = []
  const node = (props) => ({
    ...props,
    targets: [],
    connect(target) {
      this.targets.push(target)
      return target
    },
    disconnect() {
      this.targets.length = 0
    },
  })
  const ctx = {
    currentTime: 0,
    createBiquadFilter: () => node({ frequency: {}, Q: {} }),
    createWaveShaper: () => node(),
    createGain: () =>
      node({
        gain: {
          setValueCurveAtTime(curve, at, duration) {
            Object.assign(this, { curve, at, duration })
          },
        },
      }),
    createBufferSource: () =>
      node({
        start(at, offset, duration) {
          Object.assign(this, { at, offset, duration })
          sources.push(this)
        },
      }),
  }
  const step = createFootsteps(ctx, output, noise)
  function contact(material, speed = 2.64, action) {
    ctx.currentTime += 0.32
    step(material, speed, action)
    const source = sources.at(-1)
    const [weight, texture] = source.targets
    const lowpass = weight.targets[0].targets[0]
    const peak = Math.max(...weight.targets[0].gain.curve)
    return { source, weight, texture, lowpass, peak }
  }
  return { ctx, contact, step, output, noise, sources }
}

test('100 steps vary the noise offset, fade to silence and release the output', () => {
  const { contact, ctx, output, noise, sources } = setup()
  let previous = -1
  for (let i = 0; i < 100; i++) {
    const { source, lowpass } = contact('groomed')
    assert.equal(source.at, ctx.currentTime)
    assert.equal(source.buffer, noise)
    assert(source.offset >= 0 && source.offset + source.duration <= noise.duration)
    assert(Math.abs(source.offset - previous) > source.duration)
    previous = source.offset
    for (const band of source.targets) {
      const [amp] = band.targets
      const { curve, at, duration } = amp.gain
      assert.equal(at, source.at)
      assert.equal(duration, source.duration)
      assert.equal(curve[0], 0)
      assert.equal(curve.at(-1), 0)
      assert(Math.max(...curve) > 0)
      assert.equal(amp.targets[0], lowpass)
    }
    const [limit] = lowpass.targets
    assert.equal(limit.targets[0], output)
    assert(limit.curve.every((v) => Math.abs(v) <= 0.16))
    source.onended()
    assert.equal(lowpass.targets.length, 0)
  }
  assert.equal(sources.length, 100)
})

test('loose snow muffles and lengthens a step while wood has a short hollow attack', () => {
  const { contact } = setup()
  const groomed = contact('groomed')
  const tracked = contact('tracked')
  const powder = contact('powder')
  const wood = contact('wood')
  assert(groomed.texture.frequency.value > tracked.texture.frequency.value)
  assert(tracked.texture.frequency.value > powder.texture.frequency.value)
  assert(groomed.lowpass.frequency.value > powder.lowpass.frequency.value)
  assert(powder.source.duration > groomed.source.duration)
  assert(wood.weight.Q.value > groomed.weight.Q.value)
  assert(wood.source.duration < tracked.source.duration)
})

test('speed shortens a stride, a push scuffs longer and a landing absorbs a coincident stride', () => {
  const { contact, step, sources } = setup()
  const walk = contact('groomed', 1)
  const run = contact('groomed', 4.95)
  const push = contact('groomed', 1, 'push')
  const fastPush = contact('groomed', 4, 'push')
  const land = contact('groomed', 0, 'land')
  step('groomed', 0)
  assert.equal(sources.length, 5)
  assert(run.source.duration < walk.source.duration)
  assert(push.source.duration > walk.source.duration)
  assert(fastPush.source.duration < push.source.duration)
  assert(run.peak > walk.peak)
  assert(land.peak > run.peak)
})
