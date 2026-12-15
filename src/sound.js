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
  update(speed, edge, mode, airborne) {
    if (!this.enabled) return
    loop('theme', this.music ? (voice && !voice.paused ? 0.055 : 0.14) : 0)
    loop('air', 0.19 + Math.min(0.4, speed * 0.014))
    loop(
      'snow',
      mode === 'ride' && !airborne ? Math.min(0.8, speed * 0.026 + edge * 0.22) : 0,
      0.85 + speed * 0.014,
    )
    loop('cable', mode === 'lift' ? 0.53 : 0)
    loop('road', mode === 'drive' ? 0.55 : 0, 0.85 + speed * 0.006)
    loop('cafe', mode === 'meal' ? 0.36 : 0)
  },
  pause() {
    for (const [key, clip] of Object.entries(audio)) if (clip.loop && key !== 'theme') clip.pause()
  },
  silence() {
    Object.values(audio).forEach((a) => a.pause())
  },
  land() {
    if (this.enabled) {
      const clip = track('land')
      clip.currentTime = 0
      clip.play().catch(() => {})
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
