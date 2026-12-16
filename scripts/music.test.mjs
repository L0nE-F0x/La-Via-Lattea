import assert from 'node:assert/strict'
import { statSync } from 'node:fs'
import test from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { createMusic } from '../src/music.js'
import { musicTracks } from '../src/music-tracks.js'
import { sound } from '../src/sound.js'

const tracks = Object.fromEntries(Object.entries(musicTracks).map(([key, paths]) => [key, paths[0]]))
const singles = Object.fromEntries(Object.entries(tracks).map(([key, path]) => [key, [path]]))

function studio(t, list = singles) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const elements = []
  const plays = []
  let nextPlay
  globalThis.Audio = class {
    paused = true
    currentTime = 0
    constructor() {
      elements.push(this)
    }
    set src(url) {
      this.path = url
      this.currentTime = 0
      this.error = null
    }
    play() {
      plays.push([this.path, this.currentTime])
      const result = nextPlay
      nextPlay = null
      this.paused = result instanceof Error
      return this.paused ? Promise.reject(result) : (result ?? Promise.resolve())
    }
    pause() {
      this.paused = true
    }
  }
  t.after(() => delete globalThis.Audio)
  const node = (props) => ({
    ...props,
    connect(output) {
      this.output = output
      return output
    },
  })
  const ctx = {
    currentTime: 0,
    createMediaElementSource: (audio) => (audio.source = node()),
    createGain: () =>
      node({
        gain: {
          cancelScheduledValues() {},
          setValueAtTime(value) {
            this.value = value
          },
          linearRampToValueAtTime(value, end) {
            this.ramp = [this.value, value, end]
            this.value = value
          },
          setTargetAtTime(value, now, delay) {
            this.value = value
            this.delay = delay
          },
        },
      }),
  }
  const bus = ctx.createGain()
  const music = createMusic(ctx, bus, list)
  function advance(seconds) {
    ctx.currentTime += seconds
    t.mock.timers.tick(seconds * 1000)
  }
  async function stay(mode, seconds, changes) {
    const scene = { mode, ...changes }
    music.update(scene)
    advance(seconds)
    music.update(scene)
  }
  return { music, ctx, bus, elements, plays, stay, advance, next: (result) => (nextPlay = result) }
}

test('each location has its own mastered recordings', () => {
  const paths = Object.values(musicTracks).flat()
  assert.equal(new Set(paths).size, paths.length)
  for (const list of Object.values(musicTracks)) {
    assert(list.length >= 2)
    for (const path of list) assert(statSync(new URL('../public/' + path, import.meta.url)).size > 100000)
  }
})

test('a theme-only build never reloads the opening', async (t) => {
  const { music, elements, plays, stay } = studio(t, {
    village: singles.village,
    ride: [],
    lift: [],
    cafe: [],
  })
  assert.equal(elements.length, 0)
  music.resume()
  assert.deepEqual(plays, [[tracks.village, 0]], 'play is synchronous with the first gesture')
  for (const mode of ['walk', 'lift', 'ride', 'inside', 'meal']) {
    await stay(mode, 90, { cafe: 1 })
    music.resume()
  }
  assert.equal(plays.length, 1)
  assert.equal(elements.length, 1)
  assert(elements[0].loop && elements[0].preload === 'none')
})

test('only sustained scenes switch, and both crossfade ramps wait for playback', async (t) => {
  const { music, elements, bus, stay, advance, next, plays, ctx } = studio(t)
  music.resume()
  await stay('queue', 10, { board: true })
  await stay('lift', 1)
  await stay('walk', 1, { cafe: 1 })
  await stay('lift', 1)
  music.hold()
  advance(30)
  await stay('lift', 1)
  assert.equal(elements.length, 1)

  const loading = Promise.withResolvers()
  next(loading.promise)
  await stay('lift', 2, { board: true })
  const [village, lift] = elements
  const out = village.source.output
  const incoming = lift.source.output
  assert.equal(out.output, bus)
  assert.equal(incoming.output, bus)
  assert.equal(out.gain.value, 1)
  assert.equal(incoming.gain.value, 0)
  await stay('lift', 8)
  music.resume()
  assert.equal(plays.length, 2)
  loading.resolve()
  await loading.promise
  const end = ctx.currentTime + 4
  assert.deepEqual(out.gain.ramp, [1, 0, end])
  assert.deepEqual(incoming.gain.ramp, [0, 1, end])
  t.mock.timers.tick(4100) // A suspended audio clock cannot finish a fade.
  assert(!village.paused && !lift.paused)
  await stay('unload', 5, { board: true })
  await stay('skate', 10, { board: true })
  assert(village.paused && !lift.paused)
  assert.deepEqual(plays, [
    [tracks.village, 0],
    [tracks.lift, 0],
  ])
})

test('two streams remember positions even after reuse for riding and café visits', async (t) => {
  const { music, elements, plays, stay, advance } = studio(t)
  music.resume()
  await stay('walk', 10)
  elements[0].currentTime = 21
  await stay('lift', 3)
  elements[1].currentTime = 17
  await stay('ride', 3, { air: 1, cafe: 1 })
  assert.equal(plays.length, 2, 'do not recycle either stream during a fade')
  await stay('ride', 2, { sliding: true, speed: 0 })
  advance(5)
  await stay('inside', 3, { cafe: 1 })
  await stay('meal', 8)
  await stay('walk', 10, { cafe: 0.9 })
  await stay('inside', 7, { cafe: 0 })
  advance(5)
  await stay('lift', 3)
  assert.equal(elements.length, 2)
  assert.deepEqual(plays, [
    [tracks.village, 0],
    [tracks.lift, 0],
    [tracks.ride, 0],
    [tracks.cafe, 0],
    [tracks.village, 21],
    [tracks.lift, 17],
  ])
})

test('a refusal waits for another gesture and missing media falls back without retry loops', async (t) => {
  const { music, elements, plays, stay, next, advance } = studio(t)
  music.resume()
  await stay('walk', 1)
  next(new DOMException('Gesture required', 'NotAllowedError'))
  await stay('lift', 3)
  await stay('lift', 20)
  assert.equal(music.refusals, 1)
  assert.equal(plays.length, 2)
  assert(!elements[0].paused)
  music.resume()
  await stay('lift', 1)
  assert.equal(plays.length, 3)
  elements[1].error = { code: 3 }
  elements[1].onerror()
  await stay('lift', 15)
  assert(!elements[0].paused && elements[1].paused)
  assert.equal(elements[0].source.output.gain.value, 1)
  next(new DOMException('Missing file', 'NotSupportedError'))
  await stay('ride', 3)
  advance(5)
  await stay('ride', 20)
  music.resume()
  assert.equal(plays.length, 4)
  assert(!elements[0].paused)
})

test('suspending cancels pending starts, parks both sides of a fade and resumes once', async (t) => {
  const { music, elements, plays, stay, next, advance } = studio(t)
  music.resume()
  await stay('walk', 1)
  const loading = Promise.withResolvers()
  next(loading.promise)
  await stay('lift', 3)
  music.suspend()
  loading.resolve()
  await loading.promise
  advance(10)
  assert(elements.every((e) => e.paused))
  music.resume()
  await stay('lift', 5)
  await stay('ride', 3)
  assert(elements.every((e) => !e.paused))
  music.suspend()
  assert(elements.every((e) => e.paused))
  const ride = elements.find((e) => e.path === tracks.ride)
  ride.currentTime = 19
  music.resume()
  music.resume()
  await stay('ride', 10)
  assert.equal(plays.length, 5)
  assert.deepEqual(plays.at(-1), [tracks.ride, 19])
  assert(!ride.paused && ride.source.output.gain.value === 1)
})

test('a late lift start cannot take over after the same stream has switched to riding', async (t) => {
  const { music, elements, plays, stay, next, advance } = studio(t)
  music.resume()
  await stay('walk', 1)
  const lift = Promise.withResolvers()
  const ride = Promise.withResolvers()
  next(lift.promise)
  await stay('lift', 3)
  next(ride.promise)
  await stay('ride', 3)
  lift.resolve()
  await lift.promise
  advance(5)
  assert(!elements[0].paused && elements[0].source.output.gain.value === 1)
  ride.resolve()
  await ride.promise
  advance(5)
  assert(elements[0].paused && !elements[1].paused)
  assert.deepEqual(
    plays.map(([path]) => path),
    [tracks.village, tracks.lift, tracks.ride],
  )
})

test('mute during a crossfade parks both streams and follows new scenes without fetching', async (t) => {
  const { music, elements, plays, stay, advance } = studio(t)
  music.resume()
  await stay('walk', 1)
  await stay('ride', 3)
  music.mute()
  advance(0.05)
  assert(elements.every((audio) => !audio.paused))
  advance(0.1)
  await stay('meal', 10)
  assert(elements.every((audio) => audio.paused))
  assert.equal(plays.length, 2)
  music.resume()
  assert.deepEqual(plays.at(-1), [tracks.cafe, 0])
  assert.equal(elements.filter((audio) => !audio.paused).length, 1)
})

test('sound preserves saved toggles, captions, ducking, menu music and visibility', async (t) => {
  const { ctx, elements, plays, advance } = studio(t)
  Object.assign(ctx, {
    state: 'running',
    sampleRate: 8000,
    createWaveShaper: () => node(),
    createBuffer: () => ({ sampleRate: 8000, getChannelData: () => new Float32Array(16) }),
    createBufferSource: () => node({ start() {}, stop() {} }),
    createBiquadFilter: () => node({ frequency: {}, Q: {} }),
    decodeAudioData: async () => ({}),
    suspend: async () => (ctx.state = 'suspended'),
    resume: async () => (ctx.state = 'running'),
  })
  function node(props) {
    return { ...props, connect: (output) => output }
  }
  globalThis.document = { hidden: false }
  globalThis.window = {
    AudioContext: function () {
      return ctx
    },
  }
  t.after(() => {
    delete globalThis.window
    delete globalThis.document
  })
  t.mock.method(globalThis, 'fetch', async (url) => ({
    ok: url === './audio/welcome0.mp3',
    arrayBuffer: async () => new ArrayBuffer(0),
  }))
  const prefs = { audio: false, music: 'On', voices: 'On' }
  sound.configure(prefs)
  sound.unlock()
  assert.match(sound.speak('welcome', false), /Benvenuti/)
  assert.equal(fetch.mock.callCount(), 0)
  sound.configure({ ...prefs, audio: true, music: 'Off' })
  sound.unlock()
  sound.resume()
  assert.equal(elements.length, 0)
  const on = { ...prefs, audio: true }
  sound.configure(on)
  const theme = elements[0]
  const bus = theme.source.output.output
  assert.equal(bus.gain.value, 0.115)
  sound.update({ mode: 'inside', speed: 0, air: 0, altitude: 0, cafe: 0 })
  assert.equal(bus.gain.value, 0.067)
  sound.speak('welcome', false)
  await setImmediate()
  assert.equal(bus.gain.value, 0.029)
  sound.stopVoice()
  assert.equal(bus.gain.value, 0.067)
  sound.pause()
  assert.equal(bus.gain.value, 0.115)
  assert(!theme.paused)

  sound.configure({ ...on, music: 'Off' })
  assert.equal(bus.gain.value, 0)
  assert(bus.gain.delay < 0.02 && !theme.paused)
  advance(0.05)
  sound.configure(on)
  advance(0.2)
  assert(!theme.paused && plays.length === 1)
  for (const muted of [{ ...on, music: 'Off' }, prefs]) {
    sound.configure(muted)
    advance(0.2)
    sound.resume()
    assert(theme.paused && bus.gain.value === 0)
    theme.currentTime = 12
    sound.configure(on)
    await Promise.resolve()
    assert.deepEqual(plays.at(-1), [tracks.village, 12])
  }
  document.hidden = true
  sound.visibility()
  sound.resume()
  assert(theme.paused && ctx.state === 'suspended')
  document.hidden = false
  sound.visibility()
  assert(!theme.paused && ctx.state === 'running')
  assert.equal(elements.length, 1)
})

test('tracks rotate without scene updates, with no restart during a fade or after a mute', async (t) => {
  const { music, elements, plays, advance } = studio(t, musicTracks)
  const [first, second] = musicTracks.village
  music.resume()
  await Promise.resolve()
  const outgoing = elements[0]
  outgoing.duration = 84
  outgoing.currentTime = 77
  outgoing.ontimeupdate()
  assert.equal(plays.length, 1)
  outgoing.currentTime = 79
  outgoing.ontimeupdate()
  outgoing.ontimeupdate()
  await Promise.resolve()
  assert.deepEqual(plays, [
    [first, 0],
    [second, 0],
  ])
  const incoming = elements[1]
  incoming.duration = 97
  incoming.currentTime = 92
  incoming.ontimeupdate()
  assert.equal(plays.length, 2)
  advance(5)
  music.mute()
  incoming.ontimeupdate()
  assert.equal(plays.length, 2)
  music.resume()
  incoming.ontimeupdate()
  await Promise.resolve()
  assert.deepEqual(plays.at(-1), [first, 0], 'a completed track starts at the top next time')
  assert.equal(elements.length, 2)
})

test('a long ride plays three records in order, with no village cue between them', async (t) => {
  const { music, elements, plays, stay, advance } = studio(t, musicTracks)
  music.resume()
  await stay('walk', 1)
  await stay('ride', 3)
  for (let i = 0; i < 3; ++i) {
    advance(5)
    const active = elements.find((el) => !el.paused)
    assert.equal(active.path, musicTracks.ride[i])
    active.duration = 96
    active.currentTime = 91
    active.ontimeupdate()
    await stay('ride', 1)
  }
  assert.equal(elements.length, 2)
  assert.deepEqual(
    plays,
    [tracks.village, ...musicTracks.ride, tracks.ride].map((path) => [path, 0]),
  )
})

test('a bad file skips to the next record, then falls back to the village for an empty playlist', async (t) => {
  const { music, elements, plays, stay, advance, next } = studio(t, musicTracks)
  music.resume()
  await stay('walk', 1)
  next(new DOMException('Decode failed', 'NotSupportedError'))
  await stay('lift', 4)
  await Promise.resolve()
  advance(5)
  const lift = elements.find((el) => !el.paused)
  assert.equal(lift.path, musicTracks.lift[1])
  lift.error = { code: 3 }
  lift.onerror()
  await stay('lift', 30)
  assert.deepEqual(
    plays.map(([url]) => url),
    [tracks.village, ...musicTracks.lift, tracks.village],
  )
  assert.equal(elements.filter((el) => !el.paused).length, 1)
})
