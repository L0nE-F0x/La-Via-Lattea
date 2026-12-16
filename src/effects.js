import { crowd } from './crowd.js'
import { groomedSnow, deepSnow } from './snow-surface.js'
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
    const riding = mode === 'ride' && !fall && surface.kind !== 'box'
    // Reposition the mark texture for the shot. Only live turns leave
    // grooves or advance the grooming clock.
    if (recordedGuests) tracks.move(p)
    else {
      tracks.move(p, hour)
      if (riding && !air && speed > 0.35) tracks.carve(p, yaw + slip, slip, edge, surface)
      else tracks.carve(null)
      tracks.tumble(p, fall, surface)
    }
    const contact = landing ? world.snow.sample(landing.p, hour) : surface
    spray(p, t, yaw, edge, slip, speed, riding, air, contact, landing)
    if (recordedGuests) return guests.playback(recordedGuests, t)
    return guests.update(p, yaw, mode, t, speed, open, hour)
  }
  update.footfall = tracks.footfall
  update.visitors = guests.visitors
  update.restoreGuests = guests.restore
  update.locals = guests.locals
  update.bodies = guests.bodies
  update.wipeout = wipeoutEffects(view.scene, view.terrain, view.camera, world.snow.pisteHeight)
  return update
}
