import { snowContact, snowRush } from './snow-contact.js'

// Use the pressure and snow under the running edge, including on a
// traverse in switch. A broadside skid moves more snow than a clean arc.
const unit = (x) => Math.min(1, Math.max(0, x))

export function boardMix(speed, edge, slip, surface, sliding, skis = false) {
  const travel = unit(speed / 22)
  const fast = sliding ? 0 : snowRush(speed)
  const motion = unit(speed / 3) * (0.36 + 0.64 * Math.sqrt(travel))
  const { loose, load: pressure } = snowContact(edge, slip, surface)
  const load = sliding ? 0.85 : pressure
  const steel = skis && !sliding ? (1 - loose) * load : 0
  const soft = sliding ? 1 : unit(loose + 0.16 * surface.wetness)
  return {
    snow: motion * (0.32 + 0.47 * load + 0.14 * loose + 0.14 * fast * (1 - load)),
    rate: 0.77 + 0.16 * steel + 0.42 * travel + 0.09 * load - 0.19 * soft + 0.23 * fast,
    cutoff: 1250 + 1120 * steel + (1 - soft) * (2050 + 1600 * load + 1100 * fast),
    grain: motion * (0.045 + 0.19 * load + 0.045 * loose + 0.044 * fast),
    frequency: 320 + 490 * steel + (1 - soft) * (440 + 570 * load) + 270 * travel + 280 * fast,
  }
}

export function resortMix({
  mode,
  speed,
  air,
  altitude,
  storm,
  cafe = 0,
  engine = false,
  station,
  cabin = false,
  span = 0,
  clearing = 0,
}) {
  const indoors = mode === 'inside'
  const car = mode === 'drive'
  const enclosed = indoors || car || cabin
  const high = unit((altitude - 2100) / 330)
  const rush = unit(speed / 24)
  const fast = mode === 'ride' ? snowRush(speed) : 0
  const exposed = storm ? 1 : high
  const flying = mode === 'ride' ? unit(air * 2) : 0
  const cable =
    mode === 'lift'
      ? 0.93 - 0.57 * span
      : mode === 'unload'
        ? 0.9 * (1 - clearing)
        : mode === 'queue'
          ? 0.82
          : station
            ? 0.48
            : 0
  return {
    wind: enclosed ? 0.21 : 0.84 + 0.44 * exposed + 0.55 * span + 0.64 * rush + 0.42 * fast,
    rush: enclosed ? 0 : 0.035 * exposed + 0.18 * rush + 0.055 * flying + 0.13 * fast,
    cable,
    road: car
      ? 0.31 + 0.43 * unit(speed / 30)
      : mode === 'groomer' && engine
        ? 0.23 + 0.12 * unit(speed / 5)
        : 0,
    cafe: mode === 'meal' ? 1 : cafe * (indoors ? 1.15 : 0.68),
    enclosed,
  }
}

// The six-second recording contains its own sequence of turns with
// roughly 30 dB of variation. Level adjacent 50 ms windows together so
// that the rider supplies the dynamics. Keep left and right in sync.
function levelSnow(channels, stride) {
  const n = channels[0].length
  const levels = new Float32Array(Math.ceil(n / stride))
  for (const samples of channels)
    for (let i = 0; i < n; i++) levels[Math.floor(i / stride)] += samples[i] ** 2
  for (let i = 0; i < levels.length; i++) levels[i] = Math.sqrt(levels[i] / (stride * channels.length))
  const scale = levels.map(
    (rms, i) => 0.053 / Math.max(0.012, rms, 0.72 * (levels[i - 1] || 0), 0.72 * (levels[i + 1] || 0)),
  )
  for (const samples of channels) {
    let from = scale[0]
    for (let i = 0; i <= scale.length; i++) {
      const to = scale[i] ?? from
      const first = i * stride - Math.floor(stride / 2)
      const end = Math.min(n, first + stride)
      for (let j = Math.max(0, first); j < end; j++) samples[j] *= from + (to - from) * ((j - first) / stride)
      from = to
    }
  }
}

// Blend the head into the final 120 ms once on decode. On wrap the
// next sample is the continuation of that blend, even at variable speed.
export function prepareLoop(key, buffer) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
  if (key === 'snow') levelSnow(channels, Math.round(buffer.sampleRate / 20))
  const overlap = Math.round(0.12 * buffer.sampleRate)
  if (key === 'cable') {
    // Two clacks at 3.04 and 3.23 seconds would repeat between towers.
    // Patch in the steady whir from one second earlier, with soft ends.
    const first = Math.round(2.88 * buffer.sampleRate)
    const last = Math.round(3.46 * buffer.sampleRate)
    for (let i = first; i < last; i++) {
      const t = Math.min(1, (i - first) / overlap, (last - i) / overlap) * (Math.PI / 2)
      for (const s of channels) s[i] = s[i] * Math.cos(t) + s[i - buffer.sampleRate] * Math.sin(t)
    }
  }
  for (let i = 0; i < overlap; i++) {
    const t = (Math.PI / 2) * (i / (overlap - 1))
    const j = buffer.length - overlap + i
    for (const samples of channels) samples[j] = samples[j] * Math.cos(t) + samples[i] * Math.sin(t)
  }
  return overlap / buffer.sampleRate
}
