import { lines } from './lines.js'
const audio = {}
let ctx, voice
function track(key) {
  if (!audio[key]) {
    audio[key] = new Audio('./audio/' + key + '.mp3')
    audio[key].preload = 'auto'
  }
  return audio[key]
}
function loop(key, volume, rate = 1) {
  if (!volume && !audio[key]) return
  const clip = track(key)
  clip.loop = true
  clip.volume = volume
  clip.playbackRate = rate
  if (volume && clip.paused) clip.play().catch(() => {})
  if (!volume && !clip.paused) clip.pause()
}
export const sound = {
  enabled: true,
  music: true,
  click(freq = 610) {
    if (!this.enabled || !window.AudioContext) return
    ctx ??= new AudioContext()
    const tone = ctx.createOscillator(),
      amp = ctx.createGain(),
      t = ctx.currentTime
    tone.frequency.value = freq
    amp.gain.value = 0.045
    amp.gain.exponentialRampToValueAtTime(0.00001, t + 0.18)
    tone.connect(amp).connect(ctx.destination)
    tone.start()
    tone.stop(t + 0.2)
    if (this.music) loop('theme', 0.16)
  },
  step(deck) {
    if (!this.enabled || !ctx || ctx.state !== 'running') return
    // Short filtered snow crunch, synced to the gait rather than wall time.
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.18), ctx.sampleRate)
    const samples = buffer.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain()
    const t = ctx.currentTime
    source.buffer = buffer
    filter.type = deck ? 'lowpass' : 'bandpass'
    filter.frequency.value = deck ? 380 : 1060 + Math.random() * 520
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(deck ? 0.25 : 0.096, t + 0.018)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17)
    source.connect(filter).connect(gain).connect(ctx.destination)
    source.start()
  },
  rollers() {
    if (!this.enabled || !ctx || ctx.state !== 'running') return
    // Each pair of wheels sends a soft knock down the hanger.
    for (const delay of [0, 0.086, 0.172, 0.258]) {
      const tone = ctx.createOscillator()
      const gain = ctx.createGain()
      const t = ctx.currentTime + delay
      tone.type = 'triangle'
      tone.frequency.setValueAtTime(151, t)
      tone.frequency.exponentialRampToValueAtTime(64, t + 0.065)
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(delay === 0 ? 0.069 : 0.045, t + 0.005)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.106)
      tone.connect(gain).connect(ctx.destination)
      tone.start(t)
      tone.stop(t + 0.12)
    }
  },
  buckle(toe) {
    if (!sound.enabled || !ctx || ctx.state !== 'running') return
    // A short pair of ratchet teeth under the glove. The second click
    // is softer and the instep buckle has the lower pitch.
    for (const delay of [0, 0.036]) {
      const snap = ctx.createOscillator(),
        gain = ctx.createGain(),
        t = ctx.currentTime + delay
      snap.type = 'triangle'
      const hz = toe ? 1330 : 970
      snap.frequency.setValueAtTime(hz, t)
      snap.frequency.exponentialRampToValueAtTime(hz * 0.23, t + 0.032)
      gain.gain.setValueAtTime(delay ? 0.043 : 0.092, t)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.043)
      snap.connect(gain).connect(ctx.destination)
      snap.start(t)
      snap.stop(t + 0.05)
    }
  },
  update(speed, edge, mode, airborne, nearCafe) {
    if (!this.enabled) return
    loop('theme', this.music ? (voice && !voice.paused ? 0.055 : 0.14) : 0)
    loop('air', mode === 'inside' ? 0.018 : 0.19 + Math.min(0.4, speed * 0.014))
    loop(
      'snow',
      mode === 'ride' && !airborne ? Math.min(0.8, speed * 0.026 + edge * 0.28 * Math.min(speed / 4, 1)) : 0,
      0.85 + speed * 0.014,
    )
    loop('cable', mode === 'lift' ? 0.53 : mode === 'queue' ? 0.28 : 0)
    loop('road', mode === 'drive' ? 0.55 : 0, 0.85 + speed * 0.006)
    loop('cafe', mode === 'meal' ? 0.36 : nearCafe ? 0.18 : 0)
  },
  pause() {
    for (const [key, clip] of Object.entries(audio)) if (clip.loop && key !== 'theme') clip.pause()
  },
  silence() {
    Object.values(audio).forEach((a) => a.pause())
  },
  land(impact = 6) {
    if (this.enabled && impact > 0.55) {
      const clip = track('land')
      clip.volume = Math.min(1, 0.09 + impact * 0.14)
      clip.currentTime = 0
      clip.play().catch(() => {})
    }
  },
  crash(impact) {
    this.land(impact)
    if (!this.enabled || !ctx || ctx.state !== 'running') return
    // The contact thump and two short binding clacks share one onset.
    const force = Math.min(1, impact / 20)
    for (const [delay, hz, length, volume] of [
      [0, 124, 0.35, 0.34],
      [0.055, 1140, 0.064, 0.072],
      [0.14, 786, 0.09, 0.048],
    ]) {
      const t = ctx.currentTime + delay
      const tone = ctx.createOscillator()
      const gain = ctx.createGain()
      tone.type = delay ? 'triangle' : 'sine'
      tone.frequency.setValueAtTime(hz, t)
      tone.frequency.exponentialRampToValueAtTime(hz * 0.28, t + length)
      gain.gain.setValueAtTime(volume * (0.55 + force), t)
      gain.gain.exponentialRampToValueAtTime(0.00001, t + length)
      tone.connect(gain).connect(ctx.destination)
      tone.start(t)
      tone.stop(t + length)
    }
  },
  speak(key, fr, active) {
    if (active && this.enabled) {
      voice?.pause()
      voice = track(key + Number(fr))
      voice.currentTime = 0
      voice.play().catch(() => {})
    }
    return lines[key][Number(fr)]
  },
}
