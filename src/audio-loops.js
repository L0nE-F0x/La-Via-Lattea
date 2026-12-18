import { boardMix, prepareLoop, resortMix } from './soundscape.js'

// Stop unused loops after their tails. Keep the short samples for the
// next visit, with just one source of each kind running at a time.
export function createLoops(ctx, output, noise, load) {
  const loops = new Map()
  function play(key, volume, rate = 1, hz = 8500, fade = 0.11) {
    let loop = loops.get(key)
    const now = ctx.currentTime
    if (!loop) {
      if (!volume) return
      const filter = ctx.createBiquadFilter()
      const gain = ctx.createGain()
      filter.type = key === 'grain' ? 'bandpass' : 'lowpass'
      filter.frequency.value = hz
      filter.Q.value = key === 'grain' ? 0.85 : -4
      gain.gain.value = 0
      if (key === 'grain') {
        const rolloff = ctx.createBiquadFilter()
        rolloff.frequency.value = 3450
        rolloff.Q.value = -4
        filter.connect(rolloff).connect(gain)
      } else filter.connect(gain)
      gain.connect(output)
      loop = { filter, gain, rate, hz, volume: 0 }
      loops.set(key, loop)
      function start(buffer, offset) {
        if (loops.get(key) !== loop) return
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        source.loopStart = offset
        source.playbackRate.value = loop.rate
        source.connect(filter)
        source.start(ctx.currentTime, offset + Math.random() * (buffer.duration - offset))
        loop.source = source
        gain.gain.setTargetAtTime(loop.volume, ctx.currentTime, fade)
      }
      if (key === 'grain' || key === 'rush') start(noise, 0)
      else
        load(key, prepareLoop).then((sample) => {
          if (sample) start(sample.buffer, sample.offset)
        })
    }
    if (loop.volume !== volume) {
      loop.volume = volume
      if (!volume) loop.quiet = now
      if (loop.source) loop.gain.gain.setTargetAtTime(volume, now, fade)
    }
    if (!volume) {
      if (now - loop.quiet > 0.8) stop(key, loop)
      return
    }
    if (loop.rate !== rate) {
      loop.source?.playbackRate.setTargetAtTime(rate, now, 0.052)
      loop.rate = rate
    }
    if (loop.hz !== hz) {
      loop.filter.frequency.setTargetAtTime(hz, now, 0.041)
      loop.hz = hz
    }
  }
  function stop(key, loop) {
    loops.delete(key)
    if (loop.source) {
      loop.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.013)
      loop.source.stop(ctx.currentTime + 0.1)
    }
  }
  const weight = Math.sqrt(ctx.sampleRate / 48000)
  function update(scene) {
    const { speed, edge, slip, air, surface, board, sliding } = scene
    const ride = board && !air && speed > 0 ? boardMix(speed, edge, slip, surface, sliding, scene.skis) : null
    play('snow', ride?.snow ?? 0, ride?.rate, ride?.cutoff, 0.022)
    play('grain', (ride?.grain ?? 0) * weight, 1, ride?.frequency, 0.015)

    const mix = resortMix(scene)
    play('air', mix.wind, 1, mix.enclosed ? 590 : 6500)
    play('rush', mix.rush * weight, 1, 235 + 14 * speed, 0.07)
    play('cable', mix.cable, 1, scene.cabin ? 950 : 3200)
    play('road', mix.road, 0.77 + speed * 0.008)
    play('cafe', mix.cafe, 1, scene.mode === 'inside' ? 7000 : 3200)
  }
  function pause() {
    for (const [key, loop] of loops) stop(key, loop)
  }
  return { update, pause }
}
