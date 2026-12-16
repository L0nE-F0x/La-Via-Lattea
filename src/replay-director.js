import { V, clamp, mix } from './geometry.js'
import { smooth } from './lift-system.js'
import { makeShot, shotAt, step, trackRider } from './replay-cameras.js'

const shortest = 1.5
const usual = 3.4
// A move that had to give up more than this hides behind something.
const acceptable = 0.4

// Ease into slow motion off the lip, hold it through the landing and let go
// as the board takes the weight.
export function slowMotion(moments, slowest = 0.35) {
  const ramps = moments
    .filter((m) => m.type === 'jump' && m.airtime >= 0.55)
    .map((m) => ({ from: m.at, to: m.until + 0.1 }))
  return (t) => {
    let rate = 1
    for (const { from, to } of ramps) {
      const hold = smooth(from - 0.35, from + 0.06, t) * (1 - smooth(to, to + 0.45, t))
      rate = Math.min(rate, mix(1, slowest, hold))
    }
    return rate
  }
}

// The parts of a ride that must play out in a single shot.
function heroes(clip) {
  const windows = clip.moments
    .filter((m) => (m.type === 'jump' && m.airtime >= 0.45) || m.type === 'crash')
    .map((m) =>
      m.type === 'jump'
        ? { from: m.at - 0.9, to: m.until + 0.5, jumps: [m], crash: null }
        : { from: m.at - 0.7, to: Math.max(m.until, m.at + 1.8), jumps: [], crash: m },
    )
    .sort((a, b) => a.from - b.from)
  const merged = []
  for (const w of windows) {
    w.from = clamp(w.from, 0, clip.duration)
    w.to = clamp(w.to, 0, clip.duration)
    const last = merged.at(-1)
    // Kickers follow each other closely. Cut on the snow between two jumps
    // if both shots stay long enough, so that each one gets its own camera.
    if (last && w.from < last.to && w.jumps.length && last.jumps.length && !last.crash) {
      const [down, up] = [last.jumps.at(-1).until, w.jumps[0].at]
      const cut = mix(down, up, 0.5)
      if (up - down >= 0.6 && cut - last.from >= shortest && w.to - cut >= shortest) last.to = w.from = cut
    }
    if (last && w.from < last.to) {
      last.to = Math.max(last.to, w.to)
      last.jumps.push(...w.jumps)
      last.crash ??= w.crash
    } else merged.push(w)
  }
  return merged
}

export function director(clip, { height, calm = false }) {
  const track = trackRider(clip)
  const action = heroes(clip)
  const pace = calm ? () => 1 : slowMotion(clip.moments)
  const plans = new Map()

  // Stay on one side of the rider for the whole edit, so left to right stays
  // left to right across every cut. Take the side with the better view.
  let chosen
  const side = () =>
    (chosen ??=
      makeShot(track, 'side', 0, clip.duration, 1, height).cost <=
      makeShot(track, 'side', 0, clip.duration, -1, height).cost
        ? 1
        : -1)

  // One camera for the whole clip makes no cuts, so it may take either side.
  function single(camera) {
    const shots = [side(), -side()].map((way) => makeShot(track, camera, 0, clip.duration, way, height))
    return shots[1].cost < shots[0].cost - 0.1 ? shots[1] : shots[0]
  }

  // Cutting between two similar views of the rider reads as a stumble. Ask
  // for 30 degrees between them, or a clear change of size.
  const bearingTo = ({ eye }, t) => {
    const k = clamp(Math.round(t / step), 0, track.n - 1)
    return eye.clone().sub(V(track.ax[k], track.ay[k], track.az[k]))
  }
  function stumbles(before, after, t) {
    const a = bearingTo(shotAt(before, t), t),
      b = bearingTo(shotAt(after, t), t)
    const size = a.length() / b.length()
    return a.angleTo(b) < 0.56 && size < 1.7 && size > 1 / 1.7
  }

  // Try the cameras in order. Keep the first with a clear view and a clean
  // cut, or else the one that gave up least.
  function pick(names, from, to, before, options) {
    let best
    for (const name of names) {
      const shot = makeShot(track, name, from, to, side(), height, { pace, ...options })
      const cost = shot.cost + (before && stumbles(before, shot, from) ? 0.8 : 0)
      if (cost <= acceptable) return shot
      if (!best || cost < best.cost) best = { shot, cost }
    }
    return best.shot
  }

  // Divide a stretch between the heroes into even shots, never a flash.
  function divide(from, to) {
    const n = Math.max(1, Math.round((to - from) / usual))
    return Array.from({ length: n }, (_, i) => [
      from + ((to - from) * i) / n,
      from + ((to - from) * (i + 1)) / n,
    ])
  }

  // Absorb gaps that are too short to cut to.
  function spans() {
    const list = []
    let t = 0
    for (const [i, hero] of action.entries()) {
      const from = hero.from - t < shortest ? t : hero.from
      if (from > t) for (const [a, b] of divide(t, from)) list.push({ from: a, to: b })
      const next = action[i + 1]?.from ?? clip.duration
      const to = next - hero.to < shortest ? next : hero.to
      list.push({ from, to, hero })
      t = to
    }
    if (t < clip.duration) for (const [a, b] of divide(t, clip.duration)) list.push({ from: a, to: b })
    return list
  }

  function edit() {
    const cycle = ['chase', 'side', 'drone', 'front', 'planted']
    const list = spans()
    const shots = []
    let turn = 0,
      flights = 0
    for (const [i, { from, to, hero }] of list.entries()) {
      const before = shots.at(-1)?.camera
      const other = (name) => name !== before
      if (hero) {
        const big = hero.jumps.length === 1 && hero.jumps[0].airtime >= 0.7 && !calm
        const names = hero.crash
          ? ['side', 'planted', 'chase']
          : big && flights++ % 2 === 0
            ? ['orbit', 'planted', 'side', 'chase']
            : ['planted', 'side', 'orbit', 'chase']
        const mark = hero.crash ?? hero.jumps[0]
        const anchor = hero.crash ? mark.at : mix(mark.at, mark.until, 0.6)
        shots.push(
          pick(
            names.filter((name) => other(name) && !(calm && name === 'orbit')),
            from,
            to,
            shots.at(-1),
            { anchor, arc: 2 },
          ),
        )
        continue
      }
      const names = [...cycle.slice(turn % cycle.length), ...cycle.slice(0, turn % cycle.length)]
      // Run in behind the rider towards a jump. Come back to their face,
      // unless an orbit has just finished there.
      if (list[i + 1]?.hero) names.unshift('chase')
      else if (list[i - 1]?.hero) names.unshift(before === 'orbit' ? 'drone' : 'front')
      shots.push(pick(names.filter(other), from, to, shots.at(-1)))
      turn = cycle.indexOf(shots.at(-1).camera) + 1
    }
    return shots
  }

  function tripods() {
    return spans().map(({ from, to, hero }) => {
      const mark = hero?.crash ?? hero?.jumps[0]
      const anchor = mark ? mix(mark.at, mark.until, 0.6) : (from + to) / 2
      return makeShot(track, 'planted', from, to, side(), height, { anchor })
    })
  }

  function plan(camera) {
    if (!plans.has(camera))
      plans.set(camera, camera === 'auto' ? edit() : camera === 'planted' ? tripods() : [single(camera)])
    return plans.get(camera)
  }

  return {
    track,
    plan,
    pace: (camera, t) => (camera === 'auto' ? pace(t) : 1),
    // The shot on screen at a clip time. A cut belongs to the new shot.
    view(camera, t, out) {
      const shots = plan(camera)
      let i = shots.length - 1
      while (i > 0 && shots[i].from > t) i--
      const result = shotAt(shots[i], t, out)
      result.shot = i
      result.camera = shots[i].camera
      return result
    },
  }
}
