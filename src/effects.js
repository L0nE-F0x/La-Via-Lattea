import { crowd } from './crowd.js'
import { groomedSnow, deepSnow } from './snow-surface.js'
import { emptyFrame } from './replay-frames.js'
import { powderSpray } from './powder.js'
import { wipeoutEffects } from './wipeout-effects.js'

export function effects(view, a, prefs, world) {
  const guests = crowd(view, a, prefs, world)
  const tracks = view.terrain.shade.tracks
  const spray = powderSpray(view.scene, view.camera, view.terrain, prefs, world.snow.pisteHeight)
  function update(
    p,
    yaw,
    mode,
    t,
    speed,
    edge,
    air,
    slip,
    onPiste,
    open,
    hour = 9,
    surface = onPiste ? groomedSnow : deepSnow,
    landing = null,
    fall = null,
    recordedGuests = null,
  ) {
    const skis = mode === 'ski'
    const riding = (skis || mode === 'ride') && !fall && surface.kind !== 'box'
    // Reposition the mark texture for the shot. Only live turns leave
    // grooves or advance the grooming clock.
    if (recordedGuests) tracks.move(p)
    else {
      tracks.move(p, hour)
      if (riding && !air && speed > 0.35) tracks.carve(p, yaw + slip, slip, edge, surface, skis)
      else tracks.carve(null)
      tracks.tumble(p, fall, surface)
    }
    const contact = landing ? world.snow.sample(landing.p, hour) : surface
    spray(p, t, yaw, edge, slip, speed, riding, air, contact, landing, skis)
    if (recordedGuests) return guests.playback(recordedGuests, t)
    return guests.update(p, yaw, skis ? 'ride' : mode, t, speed, open, hour)
  }
  // Seeking straight to a carve used to erase the wake. Recreate only
  // the last second of spray, without stamping new tracks or advancing
  // guests, and leave the final draw to the selected replay camera.
  const prior = emptyFrame()
  update.primeSpray = (clip, to) => {
    const start = Math.max(0, to - 1)
    clip.sample(start, prior)
    spray.rewind(prior.time, prior.p.x, prior.p.z)
    const count = Math.ceil((to - start) * 30)
    let previous = start
    for (let i = 1; i < count; i++) {
      const at = start + (i * (to - start)) / count
      clip.sample(at, prior)
      const run = prior.effects
      if (run?.surface) {
        const skis = run.mode === 'ski'
        const riding = (skis || run.mode === 'ride') && !prior.fall && run.surface.kind !== 'box'
        const landing = clip.cues.find((cue) => cue.type === 'landing' && cue.at > previous && cue.at <= at)
        spray(
          [prior.p.x, prior.p.z],
          prior.time,
          run.yaw,
          run.edge,
          run.slip,
          run.speed,
          riding,
          run.air,
          run.surface,
          landing?.data,
          skis,
          true,
        )
      }
      previous = at
    }
    return previous
  }
  update.footfall = tracks.footfall
  update.visitors = guests.visitors
  update.restoreGuests = guests.restore
  update.locals = guests.locals
  update.bodies = guests.bodies
  update.wipeout = wipeoutEffects(view.scene, view.terrain, view.camera, world.snow.pisteHeight)
  return update
}
