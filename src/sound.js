import { lines } from './lines.js'
import { createLoops } from './audio-loops.js'
import { createFootsteps } from './footsteps.js'
import { createPassing } from './passing.js'
import { createMusic } from './music.js'

// Trim the two sets of recordings to about -23 LUFS per line.
const speechLevel = {
  food: [0.54, 0.51],
  hello: [0.63, 0.8],
  hut: [0.59, 0.61],
  lift: [0.67, 0.71],
  school: [0.62, 0.69],
  tickets: [0.59, 0.6],
  welcome: [0.65, 0.69],
}
let ctx, master, ambience, loops, footsteps, passing, soundtrack, music, voice
let enabled,
  songs,
  voices,
  board,
  playing = false
const samples = new Map()
function load(key, prepare) {
  if (!samples.has(key)) {
    const request = fetch('./audio/' + key + '.mp3')
      .then((r) => {
        if (!r.ok) throw Error(key)
        return r.arrayBuffer()
      })
      .then((bytes) => ctx.decodeAudioData(bytes))
      .then((buffer) => ({ buffer, offset: prepare?.(key, buffer) }))
      .catch(() => {
        // A missing sound must not interrupt play. Retry on the next visit.
        samples.delete(key)
        return null
      })
    samples.set(key, request)
  }
  return samples.get(key)
}

function init() {
  const Context = window.AudioContext || window.webkitAudioContext
  if (!Context) return
  try {
    // Allow iOS Safari playback even when the physical Ring/Silent switch is on.
    if (typeof navigator !== 'undefined' && navigator.audioSession) {
      navigator.audioSession.type = 'playback'
    }
  } catch {
    // Ignore browsers where audioSession is read-only or restricted.
  }
  try {
    ctx = new Context({ latencyHint: 'interactive' })
  } catch {
    // Allow play and captions if the device has no audio output available.
    return
  }
  ctx.addEventListener?.('statechange', () => {
    // iOS Safari transitions AudioContext to 'interrupted' after calls, Siri or
    // app switches; recover automatically when the page is foregrounded again.
    if (!ctx || !enabled || document.hidden) return
    if (ctx.state === 'interrupted' || ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
  })
  master = ctx.createGain()
  const ceiling = ctx.createWaveShaper()
  // Unity through normal levels. Round off overlapping peaks below -2 dB.
  ceiling.curve = Float32Array.from({ length: 2049 }, (_, i) => {
    const x = i / 1024 - 1
    return Math.abs(x) <= 0.55 ? x : Math.sign(x) * (0.55 + 0.24 * Math.tanh((Math.abs(x) - 0.55) / 0.24))
  })
  master.connect(ceiling).connect(ctx.destination)
  ambience = ctx.createGain()
  ambience.connect(master)
  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
  const data = noise.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  loops = createLoops(ctx, ambience, noise, load)
  footsteps = createFootsteps(ctx, master, noise)
  passing = createPassing(ctx, ambience, noise)
  music = ctx.createGain()
  music.gain.value = 0
  music.connect(master)
  soundtrack = createMusic(ctx, music)
}

function balance() {
  const speaking = !!voice?.source
  const level = playing ? 0.067 : 0.115
  const active = enabled && songs
  music.gain.setTargetAtTime(
    active ? (speaking ? 0.029 : level) : 0,
    ctx.currentTime,
    active ? (speaking ? 0.055 : 0.18) : 0.012,
  )
  ambience.gain.setTargetAtTime(speaking ? 0.61 : 1, ctx.currentTime, speaking ? 0.06 : 0.22)
}

function resume() {
  if (!ctx || !enabled || document.hidden) return
  // Mobile browsers can interrupt an already unlocked context. A failed
  // resume or play is retried on the next gesture, never every frame.
  if (ctx.state !== 'running') ctx.resume().catch(() => {})
  if (songs) soundtrack.resume()
}

function stopVoice() {
  if (!voice) return
  if (voice.source) {
    voice.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.005)
    voice.source.stop(ctx.currentTime + 0.04)
  }
  voice = null
  balance()
}

function tone(hz, end, volume, length, delay = 0, type = 'sine') {
  if (!enabled || !ctx) return
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  const t = ctx.currentTime + delay
  osc.type = type
  osc.frequency.setValueAtTime(hz, t)
  osc.frequency.exponentialRampToValueAtTime(end, t + length * 0.72)
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.004, length * 0.05))
  gain.gain.exponentialRampToValueAtTime(0.00001, t + length)
  osc.connect(gain).connect(master)
  osc.start(t)
  osc.stop(t + length)
}

export const sound = {
  configure(prefs) {
    enabled = prefs.audio
    songs = prefs.music === 'On'
    voices = prefs.voices === 'On'
    if (!ctx) return
    if (!enabled || !voices) stopVoice()
    if (!enabled || !songs) soundtrack.mute()
    if (!enabled) this.pause()
    master.gain.setTargetAtTime(enabled ? 1 : 0, ctx.currentTime, 0.006)
    balance()
    resume()
  },
  unlock() {
    if (!enabled || ctx) return
    init()
    if (!ctx) return
    balance()
    resume()
  },
  resume,
  stopVoice,
  visibility() {
    if (!ctx) return
    if (!document.hidden) return resume()
    soundtrack.suspend()
    passing.reset()
    ctx.suspend().catch(() => {})
  },
  gate(result) {
    if (result === 'miss' || result === 'outside') {
      tone(275, 146, 0.046, 0.21, 0, 'triangle')
    } else if (result === 'finished') {
      for (const [i, hz] of [660, 830, 988, 1320].entries()) tone(hz, hz, 0.041, 0.48, i * 0.09)
    } else {
      tone(1174, 1174, 0.041, 0.154)
      tone(1760, 1760, 0.022, 0.281, 0.06)
    }
  },
  link(count) {
    if (count > 5 && count % 5) return
    const pitch = [523, 659, 784, 1046][Math.min(count, 5) - 2]
    tone(pitch, pitch, 0.025, 0.24)
    if (count % 5 === 0) tone(pitch * 1.5, pitch * 1.5, 0.016, 0.28, 0.054)
  },
  click(freq = 610) {
    tone(freq, freq, 0.043, 0.15)
  },
  step(material, speed, action) {
    if (enabled && ctx?.state === 'running') footsteps(material, speed, action)
  },
  rollers() {
    if (ctx?.state !== 'running') return
    // Each pair of wheels sends a soft knock down the hanger.
    for (const delay of [0, 0.086, 0.172, 0.258])
      tone(151, 64, delay ? 0.064 : 0.093, 0.13, delay, 'triangle')
  },
  buckle(toe) {
    if (ctx?.state !== 'running') return
    // A pair of ratchet teeth with a lower pitch on the instep buckle.
    const hz = toe ? 1330 : 970
    for (const delay of [0, 0.036]) tone(hz, hz * 0.23, delay ? 0.055 : 0.1, 0.049, delay, 'triangle')
  },
  update(scene) {
    if (!enabled || !ctx) return
    if (!playing) {
      playing = true
      balance()
    }
    soundtrack.update(scene)
    if (scene.board && !board) load('land')
    board = scene.board
    loops.update(scene)
    if (scene.bodies && ctx.state === 'running') passing.update(scene.bodies, scene.p, scene.yaw, scene.dt)
    else passing.reset()
  },
  pause() {
    if (!ctx) return
    playing = false
    soundtrack.hold()
    loops.pause()
    passing.reset()
    balance()
  },
  land(impact, soft, crash = false) {
    if (!enabled || ctx?.state !== 'running' || impact <= 0.55) return
    const force = Math.min(1, impact / 7)
    if (!crash) tone(157 - 32 * soft, 65, (0.035 + 0.13 * force) * (1 - 0.36 * soft), 0.25)
    const t = ctx.currentTime
    load('land').then((sample) => {
      if (!sample || !enabled || !playing || ctx.currentTime - t > 0.08) return
      const source = ctx.createBufferSource()
      const gain = ctx.createGain()
      source.buffer = sample.buffer
      source.playbackRate.value = 1.07 - 0.24 * soft + 0.12 * (Math.random() - 0.5)
      gain.gain.setValueAtTime(0, ctx.currentTime)
      gain.gain.linearRampToValueAtTime(0.48 + 1.12 * force, ctx.currentTime + 0.003)
      source.connect(gain).connect(master)
      source.start()
    })
  },
  crash(impact, soft) {
    if (ctx?.state !== 'running') return
    this.land(impact, soft, true)
    const weight = 0.55 + Math.min(1, impact / 20)
    tone(124, 43, 0.208 * weight, 0.35)
    tone(1140, 319, 0.072 * weight, 0.064, 0.055, 'triangle')
    tone(786, 220, 0.048 * weight, 0.09, 0.14, 'triangle')
  },
  speak(key, fr) {
    const i = Number(fr)
    if (enabled && voices && ctx) {
      stopVoice()
      const line = (voice = {})
      load(key + i).then((sample) => {
        // The player may have moved on while the line was downloading.
        if (voice !== line) return
        if (!sample) return stopVoice()
        const source = (line.source = ctx.createBufferSource())
        const gain = (line.gain = ctx.createGain())
        source.buffer = sample.buffer
        gain.gain.value = speechLevel[key][i]
        source.connect(gain).connect(master)
        source.onended = () => {
          if (voice !== line) return
          voice = null
          balance()
        }
        source.start()
        balance()
      })
    }
    return lines[key][i]
  },
}
