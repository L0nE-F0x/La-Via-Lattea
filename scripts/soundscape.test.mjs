import assert from 'node:assert/strict'
import test from 'node:test'
import { createLoops } from '../src/audio-loops.js'
import { boardMix, prepareLoop, resortMix } from '../src/soundscape.js'
import { deepSnow, groomedSnow, createSnowSurface } from '../src/snow-surface.js'

const scene = {
  mode: 'ride',
  altitude: 2080,
  speed: 13,
  edge: 0,
  slip: 0,
  air: 0,
  cafe: 0,
  surface: groomedSnow,
  board: true,
}

test('clean turns, skids and sliding on a jacket each have a distinct snow sound', () => {
  const straight = boardMix(13, 0, 0, groomedSnow)
  const cutting = boardMix(13, 0.81, 0.13, groomedSnow)
  const broadside = boardMix(13, 0.81, 1.31, groomedSnow)
  const sliding = boardMix(13, 0, 1.31, groomedSnow, true)
  assert.deepEqual(cutting, boardMix(13, -0.81, -0.13, groomedSnow))
  assert.deepEqual(broadside, boardMix(13, 0.81, 1.31 - Math.PI, groomedSnow))
  assert(straight.snow < cutting.snow && cutting.snow < broadside.snow)
  assert(straight.grain < cutting.grain && cutting.grain < broadside.grain)
  assert(sliding.snow > straight.snow && sliding.frequency < straight.frequency)
  assert.equal(boardMix(0, 1, 1.31, groomedSnow).snow, 0)
  assert.equal(boardMix(0, 1, 1.31, deepSnow, true).grain, 0)
})

test('the same carve softens on tracked snow and again in powder', () => {
  const piste = createSnowSurface([
    {
      p: [
        [0, 0],
        [0, 100],
      ],
      width: 20,
    },
  ])
  const tracked = piste.sample([0, 30], 15)
  assert.equal(tracked.kind, 'tracked')
  const [firm, wet, soft] = [groomedSnow, tracked, deepSnow].map((snow) => boardMix(14, 0.83, 0.1, snow))
  for (const key of ['cutoff', 'rate', 'frequency']) {
    assert(firm[key] > wet[key] && wet[key] > soft[key])
  }
})

test('wind rises over the ridge, through a jump and outside an open chair', () => {
  const resort = (changes) => resortMix({ ...scene, ...changes })
  const flat = resort({})
  assert(resort({ air: 1 }).rush > flat.rush)
  assert(resort({ altitude: 2480 }).wind > flat.wind)
  assert(resort({ storm: true }).wind > flat.wind)
  const station = resort({ mode: 'lift' })
  const chair = resort({ mode: 'lift', span: 1 })
  const cabin = resort({ mode: 'lift', span: 1, cabin: true })
  assert(chair.wind > station.wind && chair.cable < station.cable)
  assert(chair.wind > cabin.wind && cabin.rush === 0)
  assert.equal(resort({ mode: 'unload', clearing: 1 }).cable, 0)
  assert.equal(flat.road, 0)
  assert(resort({ mode: 'drive', speed: 0 }).road < resort({ mode: 'drive', speed: 30 }).road)
  assert(resort({ mode: 'inside', cafe: 1 }).cafe > resort({ mode: 'walk', cafe: 1 }).cafe)
})

test('outside the snowcat the engine stops at the depot and the wind stays audible', () => {
  const watch = (speed, engine) => resortMix({ mode: 'groomer', speed, engine, altitude: 2000 })
  const parked = watch(0, false)
  assert.equal(parked.cafe, 0)
  assert.equal(parked.road, 0)
  assert(watch(0, true).road > 0)
  assert(watch(4, true).road > watch(0, true).road)
  assert(watch(4, true).wind > parked.wind)
  assert.equal(watch(4, true).enclosed, false)
})

test('loop wrap continues the head of both channels and tames swells in the original snow recording', () => {
  for (const sampleRate of [44100, 48000]) {
    const length = sampleRate * 2
    const left = Float32Array.from(
      { length },
      (_, i) => (i < sampleRate ? 0.028 : 0.46) * Math.cos((i * 2 * Math.PI * 175) / sampleRate),
    )
    const right = left.map((x) => -x / 2)
    const offset = prepareLoop('snow', {
      numberOfChannels: 2,
      getChannelData: (i) => [left, right][i],
      length,
      sampleRate,
    })
    const k = Math.round(offset * sampleRate)
    assert(k > 1)
    for (const samples of [left, right]) {
      assert.equal(samples.at(-1), samples[k - 1])
      const ratio = samples[sampleRate / 2] / samples[1.5 * sampleRate]
      assert(Math.abs(ratio - 1) < 0.01)
    }
    assert(left.every((x, i) => Math.abs(x + 2 * right[i]) < 1e-6 && Math.abs(x) <= 0.2))
  }
})

function bank(load = async (key) => ({ buffer: { key, duration: 6 }, offset: 0.12 })) {
  const sources = []
  const param = () => ({
    setTargetAtTime(value, time, delay) {
      assert(Number.isFinite(value) && delay > 0)
      this.value = value
      this.delay = delay
    },
  })
  const node = (props) => ({
    ...props,
    connect(target) {
      this.output = target
      return target
    },
  })
  const ctx = {
    currentTime: 0,
    sampleRate: 48000,
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: {} }),
    createBufferSource: () =>
      node({
        playbackRate: param(),
        start(now, offset) {
          assert(offset >= this.loopStart && offset < this.buffer.duration && this.loop)
          sources.push(this)
        },
        stop(at) {
          this.end = at
        },
      }),
  }
  const loops = createLoops(ctx, {}, { key: 'noise', duration: 2 }, load)
  async function frame(time, changes = {}) {
    ctx.currentTime = time
    loops.update({ ...scene, ...changes })
    await Promise.resolve()
  }
  return { ...loops, sources, frame }
}

test('contact fades at takeoff, a short jump reuses the loop and a held stop releases it', async () => {
  const { sources, frame, pause } = bank()
  await frame(0)
  const source = sources.find((s) => s.buffer.key === 'snow')
  const level = source.output.output.gain
  assert(level.value > 0 && source.loopStart === 0.12)
  const count = sources.length
  await frame(0.3, { air: 0.2 })
  assert(level.value === 0 && level.delay < 0.03)
  await frame(0.8)
  assert(level.value > 0 && sources.length === count)
  await frame(1, { speed: 0 })
  await frame(2, { speed: 0 })
  assert(source.end <= 2.11)
  pause()
  assert(sources.every((s) => s.end <= 2.11))
})

test('a sample that finishes loading after a pause cannot start in a different scene', async () => {
  const { promise, resolve } = Promise.withResolvers()
  const { frame, pause, sources } = bank(() => promise)
  await frame(0, { speed: 0 })
  pause()
  resolve({ buffer: { key: 'air', duration: 12 }, offset: 0.12 })
  await promise
  assert.equal(sources.length, 0)
  await frame(1, { speed: 0 })
  assert.equal(sources.length, 1)
})

test('the station loop cannot play a false tower crossing at the recorded wheel knocks', () => {
  const rate = 48000
  const channel = new Float32Array(7 * rate).fill(0.012)
  for (const second of [3.04, 3.23]) channel[Math.round(rate * second)] = 0.42
  prepareLoop('cable', {
    numberOfChannels: 1,
    sampleRate: rate,
    length: channel.length,
    getChannelData: () => channel,
  })
  assert(channel.every((x) => x > 0.011 && x < 0.018))
})
