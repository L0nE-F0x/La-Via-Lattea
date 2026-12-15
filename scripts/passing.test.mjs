import test from 'node:test'
import assert from 'node:assert/strict'
import { publishBody } from '../src/guest-contacts.js'
import { createPassing } from '../src/passing.js'

function setup() {
  const sources = []
  const noise = { duration: 2, sampleRate: 48000 }
  const output = {}
  const node = (props) => ({
    ...props,
    connect(target) {
      return (this.output = target)
    },
    disconnect() {
      this.output = null
    },
  })
  const param = () => ({
    targets: [],
    setTargetAtTime(value, time, duration) {
      this.targets.push({ value, time, duration })
    },
    cancelScheduledValues(time) {
      this.targets = this.targets.filter((event) => event.time < time)
    },
  })
  const ctx = {
    currentTime: 0,
    createGain: () => node({ gain: param() }),
    createStereoPanner: () => node({ pan: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: {} }),
    createBufferSource() {
      const source = node({
        start(time, offset) {
          this.startTime = time
          this.offset = offset
          sources.push(this)
        },
        stop(time) {
          this.end = time
        },
      })
      return source
    },
  }
  const { update, reset } = createPassing(ctx, output, noise)
  function frame(samples, p = [0, 0], yaw = 0, dt = 0.05) {
    const prev = ctx.currentTime
    ctx.currentTime += dt
    const bodies = samples.map(([guest, x, z]) =>
      publishBody(guest, { x, z, speed: 10, yaw: 0 }, ctx.currentTime, prev),
    )
    update(bodies, p, yaw, dt)
  }
  return { frame, reset, ctx, sources, output, noise }
}

function path(source) {
  const filter = source.output
  const gain = filter.output
  const pan = gain.output
  return { filter, gain, pan }
}

test('one passing skier follows the camera through both ears and releases the shared noise', () => {
  const { frame, sources, noise, output } = setup()
  const skier = { kind: 'ski' }
  frame([[skier, -1.5, -2]])
  frame([[skier, -1.5, -1.5]])
  const [source] = sources
  assert.equal(source.buffer, noise)
  assert(source.offset >= 0 && source.offset + source.end - source.startTime <= noise.duration)
  const { filter, gain, pan } = path(source)
  assert.equal(filter.type, 'bandpass')
  assert(filter.frequency.targets[0].value < filter.frequency.value)
  assert.equal(pan.output, output)
  assert(pan.pan.value > 0.5)
  frame([[skier, -1.5, -1]], [0, 0], Math.PI)
  assert(pan.pan.targets[0].value < -0.5)
  assert(pan.pan.targets[0].duration > 0)
  const [attack, fade] = gain.gain.targets
  assert(attack.value > 0 && attack.value <= 0.14)
  assert.equal(fade.value, 0)
  assert(Math.abs(fade.time - 0.25) < 1e-6)
  for (let i = 0; i < 30; i++) frame([[skier, -1.5, -0.5 + i * 0.5]])
  assert.equal(sources.length, 1)
  source.onended()
  assert.equal(pan.output, null)
})

function pass(guestSpeed, playerSpeed, gap, guest = { kind: 'board' }) {
  const { sources, frame } = setup()
  for (let i = -20; i <= 20; i++) {
    const t = i * 0.05
    frame([[guest, gap, guestSpeed * t]], [0, playerSpeed * t])
  }
  return sources.length ? path(sources[0]).gain.gain.targets[0].value : 0
}

test('boarder passes scale with distance and relative speed, including overtakes', () => {
  const near = pass(15, 0, 1)
  assert(near <= 0.14 && near > pass(15, 0, 3.5))
  assert(near > pass(15, 10, 1))
  assert(pass(8, 18, 1) > 0)
  assert.equal(pass(8, 8, 1), 0)
  assert.equal(pass(0, 12, 1), 0)
  assert.equal(pass(12, 0, 6), 0)
  assert.equal(pass(12, 0, 0), 0)
  assert.equal(pass(12, 0, 1, { kind: 'walk' }), 0)
  assert.equal(pass(12, 0, 1, { kind: 'ski', fall: {} }), 0)
})

test('arrival, discontinuous motion, separation and a mode reset cannot start a pass', () => {
  for (const reason of ['guest', 'player', 'reset', 'leaving']) {
    const { sources, frame, reset } = setup()
    const skier = { kind: 'ski' }
    frame([])
    const z = reason === 'guest' ? -14 : reason === 'leaving' ? 0.5 : -1.5
    frame([[skier, -1, z]], [0, reason === 'player' ? -14 : 0])
    if (reason === 'reset') reset()
    frame([[skier, -1, reason === 'leaving' ? 1 : -1]])
    assert.equal(sources.length, 0, reason)
  }
})

test('a rider weaving past the same listener cannot restart the cue on every turn', () => {
  const { sources, frame } = setup()
  const skier = { kind: 'ski' }
  // Four crossings 1.2 s apart. Leave space before accenting this rider again.
  for (let i = 0; i <= 90; i++) frame([[skier, 3 * Math.sin(((i - 10) * Math.PI) / 24), 1.3]])
  assert.equal(sources.length, 2)
  assert(sources[1].startTime - sources[0].startTime > 3)
  const { pan } = path(sources[0])
  assert(pan.pan.value > 0)
  assert(pan.pan.targets.some(({ value }) => value < 0))
})

test('a crowd produces one close voice and a fall or reset fades it promptly', () => {
  for (const fall of [true, false]) {
    const { sources, frame, reset, ctx } = setup()
    const skier = { kind: 'ski' }
    const group = Array.from({ length: 40 }, () => ({ kind: 'board' }))
    const lineup = (z) => [...group.map((g) => [g, 3, z]), [skier, -1, z]]
    frame(lineup(-2))
    frame(lineup(-1.5))
    assert.equal(sources.length, 1)
    const [source] = sources
    const { gain, pan } = path(source)
    assert(pan.pan.value > 0)
    if (fall) {
      skier.fall = {}
      frame(lineup(-1))
    } else reset()
    assert(source.end > ctx.currentTime && source.end < ctx.currentTime + 0.05)
    assert.equal(gain.gain.targets.at(-1).value, 0)
    frame(lineup(-0.5))
    assert.equal(sources.length, 1)
  }
})
