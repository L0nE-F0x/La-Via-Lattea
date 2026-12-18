import { at, bearing, point } from './routes.js'

// Kandahar Agnelli. Place gates by distance along the surveyed centreline,
// offset across the pitch in metres. The last 185 m are clear for braking.
// The two arches are the timing beams. The paired flags are the nine turns.
const course = [
  [114, 0, 8.3],
  [165, 4.7, 5.5],
  [215, -5.2, 5.3],
  [269, 5.4, 5.1],
  [325, -5.6, 5.1],
  [383, 5.8, 5.1],
  [438, -6.0, 5.0],
  [491, 5.7, 5.0],
  [542, -5.5, 5.1],
  [592, 5.1, 5.2],
  [644, 0, 9],
]
export const gatePenalty = 2

export function raceGates(line) {
  return course.map(([s, offset, half], index) => {
    const yaw = bearing(at(line, s - 7), at(line, s + 7))
    const [x, z] = point(at(line, s), yaw + Math.PI / 2, offset)
    return {
      index,
      s,
      x,
      z,
      yaw,
      half,
      offset,
      dx: Math.sin(yaw),
      dz: Math.cos(yaw),
      arch: index === 0 ? 'START' : index === course.length - 1 ? 'FINISH' : '',
    }
  })
}

// Sports have separate records. Save the splits of a *single* best run
// so each comparison is against a pace someone has actually ridden.
function record(sport, env) {
  const key = 'viaKandahar1:' + sport
  let splits
  try {
    const row = JSON.parse(env.localStorage.getItem(key))
    if (
      Array.isArray(row) &&
      row.length === course.length &&
      row[0] === 0 &&
      row.every((t, i) => Number.isFinite(t) && (!i || t > row[i - 1]))
    )
      splits = row
  } catch {}
  return {
    get best() {
      return splits
    },
    store(row) {
      splits = row.slice()
      try {
        env.localStorage.setItem(key, JSON.stringify(splits))
      } catch {}
    },
  }
}

export function gateRace(line, env = globalThis) {
  const gates = raceGates(line)
  const records = new Map()
  let state, previousX, previousZ, previousTime, startTime, baseline
  function start(sport, p, time) {
    if (!records.has(sport)) records.set(sport, record(sport, env))
    baseline = records.get(sport).best
    state = {
      sport,
      status: 'ready',
      next: 0,
      total: gates.length - 2,
      passed: 0,
      penalty: 0,
      splits: [],
      elapsed: 0,
      delta: null,
      best: baseline?.at(-1) ?? null,
      personalBest: false,
    }
    previousX = p[0]
    previousZ = p[1]
    previousTime = time
    startTime = null
  }
  function stop() {
    state = null
  }
  function step([x, z], time) {
    if (!state || state.status === 'finished' || state.status === 'outside') return
    const q = gates[state.next]
    const before = (previousX - q.x) * q.dx + (previousZ - q.z) * q.dz
    const after = (x - q.x) * q.dx + (z - q.z) * q.dz
    const forward = before < 0 && after >= 0
    // Interpolate the actual line crossing, including the lateral position.
    // At racing speed the rider can move 35 cm during a single physics tick.
    const u = forward ? -before / (after - before) : 1
    const side =
      (previousX + (x - previousX) * u - q.x) * q.dz - (previousZ + (z - previousZ) * u - q.z) * q.dx
    const crossing = previousTime + (time - previousTime) * u
    previousX = x
    previousZ = z
    previousTime = time
    if (startTime !== null) state.elapsed = time - startTime + state.penalty
    if ((q.arch && forward && Math.abs(side) > q.half) || Math.abs(side) > 52 || after < -142) {
      state.status = 'outside'
      return 'outside'
    }
    if (!forward) return
    if (q.index === 0) {
      startTime = crossing
      state.elapsed = time - startTime
      state.status = 'running'
    }
    const missed = Math.abs(side) > q.half
    if (missed) state.penalty += gatePenalty
    else if (!q.arch) state.passed++
    const split = crossing - startTime + state.penalty
    state.splits.push(split)
    state.delta = baseline && q.index ? split - baseline[q.index] : null
    state.next++
    state.elapsed = time - startTime + state.penalty
    if (state.next === gates.length) {
      state.status = 'finished'
      state.elapsed = split
      if (!baseline || split < baseline.at(-1)) {
        records.get(state.sport).store(state.splits)
        state.best = split
        state.personalBest = true
      }
      return 'finished'
    }
    return q.index === 0 ? 'start' : missed ? 'miss' : 'gate'
  }
  return {
    gates,
    start,
    stop,
    step,
    get state() {
      return state
    },
    snapshot: () => (state ? { ...state, splits: [...state.splits] } : null),
  }
}
