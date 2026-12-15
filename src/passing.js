// Facing along +Z puts -X at the listener's right ear.
function side(body, p, yaw) {
  const x = body.x - p[0],
    z = body.z - p[1]
  return (0.86 * (z * Math.sin(yaw) - x * Math.cos(yaw))) / Math.max(0.85, Math.hypot(x, z))
}

function riding(body) {
  return !body.down && (body.kind === 'ski' || body.kind === 'board')
}

export function createPassing(ctx, output, noise) {
  let lastX, lastZ, voice
  let next = 0
  const weight = Math.sqrt(noise.sampleRate / 48000)
  const recent = new WeakMap()

  function start({ body, lead, level, pace }, p, yaw) {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner?.()
    const now = ctx.currentTime
    const rise = Math.max(0.035, lead)
    const tail = 0.15 - 0.065 * pace
    const end = now + rise + 6 * tail
    source.buffer = noise
    // Skis have a brighter edge. The band falls away behind the rider.
    filter.type = 'bandpass'
    filter.Q.value = 0.76
    filter.frequency.value = (body.kind === 'ski' ? 1030 : 790) + 390 * pace
    filter.frequency.setTargetAtTime(430, now + rise * 0.78, tail)
    gain.gain.value = 0
    gain.gain.setTargetAtTime(level * weight, now, rise * 0.46)
    gain.gain.setTargetAtTime(0, now + rise, tail)
    source
      .connect(filter)
      .connect(gain)
      .connect(pan ?? output)
    if (pan) {
      pan.pan.value = side(body, p, yaw)
      pan.connect(output)
    }
    source.onended = () => (pan ?? gain).disconnect()
    source.start(now, Math.random() * (noise.duration - (end - now)))
    source.stop(end)
    voice = { body, source, gain, pan, end, time: body.time }
    next = end + 0.12
    recent.set(body, now + 3)
  }

  function reset() {
    lastX = lastZ = undefined
    if (!voice) return
    const now = ctx.currentTime
    if (now < voice.end) {
      voice.gain.gain.cancelScheduledValues(now)
      voice.gain.gain.setTargetAtTime(0, now, 0.006)
      voice.source.stop(Math.min(voice.end, now + 0.036))
    }
    voice = null
  }

  function update(bodies, p, yaw, dt) {
    const dx = p[0] - lastX,
      dz = p[1] - lastZ
    lastX = p[0]
    lastZ = p[1]
    if (!Number.isFinite(dx + dz) || dt <= 0) return
    // Physics advances in 1/120 s ticks. One extra tick covers render jitter.
    if (dt > 0.13 || Math.hypot(dx, dz) > 50 * (dt + 1 / 120)) return reset()
    const now = ctx.currentTime
    if (voice && now >= voice.end) voice = null
    if (voice) {
      const { body, pan, time } = voice
      if (!bodies.includes(body) || !riding(body) || (!body.dt && body.time !== time)) return reset()
      voice.time = body.time
      pan?.pan.setTargetAtTime(side(body, p, yaw), now, 0.019)
    }
    if (now < next) return

    // Pick one close pass. Use the same two physics samples for both
    // velocities, including when the player overtakes a slower skier.
    let best
    for (const body of bodies) {
      if (!body.dt || !riding(body) || now < recent.get(body)) continue
      const x = body.x - p[0],
        z = body.z - p[1]
      if (x * x + z * z > 25 || body.vx ** 2 + body.vz ** 2 < 2.8 ** 2) continue
      const vx = (body.x - body.prevX - dx) / body.dt,
        vz = (body.z - body.prevZ - dz) / body.dt
      const speed = Math.hypot(vx, vz)
      if (speed < 3.5) continue
      // Project onto the direction of travel for the time of closest
      // approach, then onto its perpendicular for the passing distance.
      const lead = -(x * vx + z * vz) / (speed * speed)
      if (lead <= -body.dt || lead > 0.18) continue
      const gap = Math.abs(x * vz - z * vx) / speed
      if (gap < 0.75 || gap > 4.5) continue
      const pace = Math.min(1, (speed - 3) / 12)
      const level = (0.047 + 0.091 * pace) * (1 - (gap - 0.75) / 4)
      if (!best || level > best.level) best = { body, lead, level, pace }
    }
    if (best) start(best, p, yaw)
  }

  return { update, reset }
}
