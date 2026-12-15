// The boot settles into loose snow for longer. Packed crystals break
// closer to the heel strike and carry more high frequencies.
const surfaces = {
  groomed: { length: 0.166, weight: 192, texture: 1180, cutoff: 2780 },
  tracked: { length: 0.187, weight: 167, texture: 870, cutoff: 2280 },
  powder: { length: 0.218, weight: 143, texture: 540, cutoff: 1450 },
  wood: { length: 0.15, weight: 173, texture: 685, cutoff: 1880 },
}

function pulse(t, attack, decay) {
  if (t < 0) return 0
  return t < attack ? t / attack : Math.exp((attack - t) / decay)
}

export function createFootsteps(ctx, output, noise) {
  // Round off occasional coincident peaks from the two noise bands.
  const limit = ctx.createWaveShaper()
  limit.curve = Float32Array.from({ length: 513 }, (_, i) => 0.16 * Math.tanh((i / 256 - 1) / 0.16))
  limit.connect(output)
  let offset = Math.random()
  let last = -Infinity

  return function step(material, speed, action = 'step') {
    const now = ctx.currentTime
    // A jump can return to the ground just as the gait changes feet.
    if (now - last < 0.085) return
    last = now

    const wood = material === 'wood'
    const land = action === 'land'
    const push = action === 'push'
    const pace = Math.min(1, speed / 5)
    const surface = surfaces[material]
    const duration = push
      ? 0.34 / (1.24 + 0.1 * speed) // the contact phase of skateStep
      : surface.length * (land ? 1.16 : 1.12 - pace * 0.23) * (0.94 + Math.random() * 0.12)
    const strength = land ? 1.19 : push ? 0.95 : 0.69 + pace * 0.57
    const level = strength * Math.sqrt(noise.sampleRate / 48000) * (0.94 + Math.random() * 0.12)
    const source = ctx.createBufferSource()
    source.buffer = noise
    const rolloff = ctx.createBiquadFilter()
    rolloff.type = 'lowpass'
    rolloff.frequency.value = surface.cutoff
    rolloff.Q.value = -3
    rolloff.connect(limit)

    function layer(hz, q, gain, envelope) {
      const band = ctx.createBiquadFilter()
      band.type = 'bandpass'
      band.frequency.value = hz * (0.92 + Math.random() * 0.16)
      band.Q.value = q
      const amp = ctx.createGain()
      const curve = Float32Array.from({ length: 65 }, (_, i) => {
        const t = i / 64
        return level * gain * envelope(t) * Math.min(1, (1 - t) * 6)
      })
      amp.gain.setValueCurveAtTime(curve, now, duration)
      source.connect(band).connect(amp).connect(rolloff)
    }

    // Weight rolls from heel to toe. Both boots arrive close together
    // on landing. A skating push has a lighter plant and a longer scuff.
    const toe = land ? 0.1 : push ? 0.46 : 0.31 + Math.random() * 0.1
    layer(surface.weight, wood ? 4.5 : 1.2, wood ? 1.5 : 0.54, (t) => {
      const first = pulse(t, wood ? 0.03 : 0.06, wood ? 0.135 : 0.24)
      const second = pulse(t - toe, 0.05, wood ? 0.12 : 0.2)
      return first * (push ? 0.57 : 1) + second * (land ? 0.82 : 0.52)
    })
    if (wood) {
      // A pair of short taps above the hollow plank resonance.
      layer(surface.texture, 2.35, 0.47, (t) => pulse(t, 0.021, 0.061) + 0.53 * pulse(t - toe, 0.029, 0.055))
    } else {
      layer(surface.texture, 0.9, 0.14, (t) => {
        const crush = pulse(t, 0.084, 0.24)
        const scrape = pulse(t - toe, 0.11, 0.18)
        const grains = 0.46 + Math.random() * 1.08
        return grains * (push ? 0.65 * crush + 1.18 * scrape : crush + 0.72 * scrape)
      })
    }
    // Keep successive contacts in different parts of the same buffer.
    offset = (offset + 0.36 + Math.random() * 0.28) % 1
    source.onended = () => rolloff.disconnect()
    source.start(now, offset * (noise.duration - duration), duration)
  }
}
