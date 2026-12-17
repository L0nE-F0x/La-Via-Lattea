import { musicTracks } from './music-tracks.js'

const crossfade = 4

function cue({ mode, cafe }) {
  // A board is also present in lift queues and on surface lifts. Keep the
  // previous cue through unloading and the one-foot glide to the run.
  if (mode === 'unload' || mode === 'skate') return
  if (mode === 'lift' || mode === 'ride') return mode
  if (mode === 'meal' || (mode === 'inside' && cafe) || (mode === 'walk' && cafe > 0.75)) return 'cafe'
  return 'village'
}

export function createMusic(ctx, output, tracks = musicTracks) {
  const positions = new Map()
  // Rotate these copies in place. A failed URL leaves its queue for this session.
  const lists = Object.fromEntries(Object.entries(tracks).map(([key, paths]) => [key, [...paths]]))
  let sceneKey = 'village'
  const selected = () => lists[sceneKey][0] ?? lists.village[0]
  let current, spare, candidate, since, timer, sleep
  let active = false
  let wanted = selected()
  let fadeEnd = 0
  let refusals = 0

  function stream() {
    const audio = new Audio()
    audio.preload = 'none'
    audio.loop = true
    audio.playsInline = true
    const gain = ctx.createGain()
    gain.gain.value = 0
    ctx.createMediaElementSource(audio).connect(gain).connect(output)
    const slot = { audio, level: gain.gain }
    // Media events keep the music moving even on menus without a game clock.
    audio.ontimeupdate = () => {
      if (!active || slot !== current || slot.path !== wanted || fadeEnd || audio.paused) return
      if (!Number.isFinite(audio.duration) || audio.duration - audio.currentTime > crossfade + 1.5) return
      const list = lists[sceneKey]
      if (list.length < 2) return
      list.push(list.shift())
      wanted = selected()
      sync()
    }
    audio.onerror = () => {
      if (audio.error) unavailable(slot)
    }
    return slot
  }

  function park(slot) {
    if (!slot) return
    if (slot.request || !slot.audio.paused) slot.audio.pause()
    slot.request = null
    slot.level.cancelScheduledValues(ctx.currentTime)
    slot.level.value = 0
  }

  function ramp(slot, to, duration) {
    const now = ctx.currentTime
    const from = slot.level.value
    slot.level.cancelScheduledValues(now)
    slot.level.setValueAtTime(from, now)
    slot.level.linearRampToValueAtTime(to, now + duration)
  }

  // The audio clock owns the ramps. A timer only parks the silent stream,
  // including when a dialog has stopped scene updates.
  function finishFade() {
    const remaining = fadeEnd - ctx.currentTime
    if (remaining > 0) {
      timer = setTimeout(finishFade, Math.max(100, remaining * 1000 + 20))
      return
    }
    fadeEnd = 0
    park(spare)
  }

  function unavailable(slot) {
    for (const list of Object.values(lists)) {
      const index = list.indexOf(slot.path)
      if (index >= 0) list.splice(index, 1)
    }
    park(slot)
    if (fadeEnd) {
      clearTimeout(timer)
      fadeEnd = 0
      if (slot === current) [current, spare] = [spare, current]
      ramp(current, 1, 0.12)
    }
    if (wanted === slot.path) wanted = selected()
    sync()
  }

  async function play(slot) {
    if (slot.request || !slot.audio.paused) return
    const request = (slot.request = {})
    try {
      await slot.audio.play()
    } catch (error) {
      if (slot.request !== request) return
      slot.request = null
      if (slot.audio.error || error?.name === 'NotSupportedError') unavailable(slot)
      else refusals++ // Retry on the next gesture, never from the frame loop.
      return
    }
    if (slot.request !== request) return
    slot.request = null
    if (slot === current) return

    // Hold the outgoing stream at full level until its replacement starts.
    // Complementary gains keep the peak within the existing music budget.
    spare = current
    current = slot
    if (!spare || spare.audio.paused) return ramp(current, 1, 0.12)
    ramp(spare, 0, crossfade)
    ramp(current, 1, crossfade)
    fadeEnd = ctx.currentTime + crossfade
    finishFade()
  }

  function sync() {
    if (!active || fadeEnd || !wanted) return
    if (current?.path === wanted) {
      if (spare?.request) park(spare)
      return play(current)
    }
    spare ??= stream()
    if (spare.path !== wanted) {
      const { audio, path } = spare
      park(spare)
      if (path) positions.set(path, bookmark(audio))
      spare.path = wanted
      audio.src = wanted
      // Setting the default playback position before play also works while
      // metadata is pending, without losing the browser's gesture.
      if (positions.get(wanted)) audio.currentTime = positions.get(wanted)
    } else if (spare.audio.paused && spare.audio.currentTime && !bookmark(spare.audio)) {
      spare.audio.currentTime = 0
    }
    play(spare)
  }

  // Don't return to the dying seconds of a track after a crossfade.
  function bookmark(audio) {
    return audio.duration - audio.currentTime < 2 * crossfade + 2 ? 0 : audio.currentTime
  }

  function update(scene) {
    const key = cue(scene) ?? sceneKey
    if (candidate !== key) {
      candidate = key
      since = ctx.currentTime
    }
    // Allow brief passes by a hut and a little more time between runs.
    const dwell = key === 'village' ? 6 : 2.5
    if (sceneKey === key || fadeEnd || ctx.currentTime - since < dwell) return
    sceneKey = key
    wanted = selected()
    sync()
  }

  function resume() {
    clearTimeout(sleep)
    active = true
    sync()
  }

  function mute() {
    // Block new requests now, then park both streams after the bus fades.
    active = false
    clearTimeout(sleep)
    sleep = setTimeout(suspend, 100)
  }

  function suspend() {
    active = false
    candidate = undefined
    clearTimeout(sleep)
    clearTimeout(timer)
    fadeEnd = 0
    park(current)
    park(spare)
    if (current) current.level.value = 1
  }

  return {
    update,
    resume,
    mute,
    suspend,
    hold() {
      candidate = undefined
    },
    get refusals() {
      return refusals
    },
  }
}
