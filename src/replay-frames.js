import { V } from './geometry.js'

// A replay stores what was drawn, not the keys that were pressed. These are
// the inputs of view.draw() in order. scripts/replay-tape.test.mjs reads
// the real signature and fails if the two ever drift apart.
export const drawInputs = [
  ...['p', 'kind', 'aim', 'cam', 'rot', 't', 'pace', 'grab', 'tilt', 'spin', 'roll', 'lift', 'edge'],
  ...['slip', 'compression', 'clock', 'stand', 'scan', 'showBoard', 'glide', 'jump', 'landing'],
  ...['fall', 'skating', 'carve'],
]

// How a channel behaves between two recorded frames:
//   lin    blend             angle  blend the short way round, in radians
//   cycle  a 0 to 1 phase    step   hold the earlier frame
//   flag   boolean, held     name   interned string, held
const point = { x: 'lin', y: 'lin', z: 'lin' }
const groups = {
  // `cut` starts a new segment after a teleport. `first` is a frame seen
  // through the rider's own eyes, where the body was hidden.
  frame: {
    time: 'lin',
    cut: 'flag',
    first: 'flag',
    race: 'flag',
    route: 'name',
    area: 'name',
    fov: 'lin',
    kind: 'name',
    rot: 'angle',
    t: 'lin',
    pace: 'lin',
    grab: 'lin',
    tilt: 'angle',
    spin: 'angle',
    roll: 'angle',
    lift: 'flag',
    edge: 'lin',
    slip: 'angle',
    compression: 'lin',
    clock: 'lin',
    stand: 'lin',
    scan: 'lin',
    showBoard: 'flag',
    glide: 'lin',
    jump: 'lin',
    landing: 'lin',
  },
  p: point,
  aim: point,
  cam: point,
  fall: {
    id: 'step',
    kind: 'name',
    glance: 'step',
    flipError: 'step',
    flipSkid: 'step',
    age: 'lin',
    force: 'step',
    impact: 'step',
    lead: 'step',
    side: 'step',
    boardYaw: 'angle',
    turn: 'lin',
    vx: 'lin',
    vz: 'lin',
    speed: 'lin',
    air: 'lin',
    vy: 'lin',
    contact: 'lin',
    rise: 'lin',
    duration: 'step',
    tilt: 'lin',
  },
  skating: {
    skis: 'flag',
    loose: 'lin',
    bend: 'lin',
    stand: 'lin',
    level: 'lin',
    stroke: 'cycle',
    push: 'lin',
    towTime: 'lin',
    towExit: 'lin',
    towType: 'name',
    towGauge: 'step',
    towSpeed: 'step',
  },
  chair: { t: 'lin', exitAge: 'lin', lane: 'step' },
  cabin: { t: 'lin', type: 'name' },
  carve: {
    cant: 'lin',
    lean: 'lin',
    pressure: 'lin',
    brake: 'lin',
    tuck: 'lin',
    transfer: 'lin',
    wind: 'lin',
    float: 'lin',
    flip: 'angle',
    clearance: 'lin',
    pop: 'lin',
    rotation: 'lin',
    absorb: 'lin',
    save: 'lin',
  },
  // What the snow, the spray and the guests were given on the same frame.
  effects: {
    yaw: 'angle',
    mode: 'name',
    speed: 'lin',
    edge: 'lin',
    air: 'lin',
    slip: 'angle',
    groomed: 'flag',
    open: 'flag',
    hour: 'lin',
  },
  surface: {
    kind: 'name',
    groomed: 'lin',
    powder: 'lin',
    roughness: 'lin',
    grip: 'lin',
    drag: 'lin',
    depth: 'lin',
    wetness: 'lin',
  },
}
const parents = { chair: 'skating', cabin: 'skating', surface: 'effects' }
const always = new Set(['frame', 'p', 'aim', 'cam'])

// Lay every group out in one row of doubles. Positions reach 17 km from the
// origin, where single precision already steps by two millimetres.
export const channels = []
const layout = Object.entries(groups).map(([name, fields]) => {
  const present = always.has(name) ? -1 : channels.push(name + '?') - 1
  const items = Object.entries(fields).map(([key, mode]) => ({
    key,
    mode,
    at: channels.push(name === 'frame' ? key : name + '.' + key) - 1,
  }))
  return { name, present, items, parent: parents[name] }
})
export const stride = channels.length
export const recorded = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, Object.keys(v)]))
const columns = new Map(channels.map((name, i) => [name, i]))
export function column(name) {
  if (!columns.has(name)) throw Error('Unknown replay channel ' + name)
  return columns.get(name)
}

// Short strings such as 'board' and 'tree' become indices into a list
// that travels with the recording.
export function stringTable(list = []) {
  const ids = new Map(list.map((s, i) => [s, i]))
  return {
    list,
    id(s) {
      if (!ids.has(s)) ids.set(s, list.push(s) - 1)
      return ids.get(s)
    },
  }
}

const source = (frame, { name, parent }) =>
  name === 'frame' ? frame : parent ? frame[parent]?.[name] : frame[name]

export function writeFrame(data, row, frame, strings) {
  const base = row * stride
  for (const group of layout) {
    const from = source(frame, group)
    if (group.present >= 0) data[base + group.present] = from ? 1 : 0
    for (const { key, mode, at } of group.items) {
      const value = from?.[key]
      data[base + at] = value == null ? NaN : mode === 'name' ? strings.id(value) : Number(value)
    }
  }
}

const tau = 2 * Math.PI
export function blend(a, b, u, mode) {
  if (!u || a === b) return a
  if (mode === 'lin') {
    const value = a + (b - a) * u
    return value === value ? value : a
  }
  if (mode !== 'angle' && mode !== 'cycle') return a
  const period = mode === 'angle' ? tau : 1
  const delta = b - a - Math.round((b - a) / period) * period
  const value = a + delta * u
  if (value !== value) return a
  return mode === 'cycle' ? value - Math.floor(value) : value
}

export function emptyFrame() {
  const out = { p: V(), aim: V(), cam: V() }
  return out
}

// On a recorded frame (u = 0) every value comes back bit for bit. Between two
// frames a group blends only if it exists in both, so a fall, a strap or a
// lift seat never fades in from nothing.
export function readFrame(data, row, u, strings, out = emptyFrame()) {
  const base = row * stride
  const next = u ? base + stride : base
  const same =
    u && data[next + column('cut')] !== 1 && data[next + column('kind')] === data[base + column('kind')]
  for (const group of layout) {
    const owner = group.parent ? out[group.parent] : out
    if (!owner) continue
    let into = group.name === 'frame' ? out : owner[group.name]
    if (group.present >= 0) {
      if (!data[base + group.present]) {
        owner[group.name] = null
        continue
      }
      // The tumble marks compare falls by identity. Keep one object for the
      // whole fall and hand out another for the next.
      const fresh = group.name === 'fall' && into && into.id !== data[base + column('fall.id')]
      if (!into || fresh) into = owner[group.name] = {}
    }
    const mixes = same && (group.present < 0 || data[next + group.present])
    const other =
      group.name === 'fall' && mixes && data[base + column('fall.id')] !== data[next + column('fall.id')]
    for (const { key, mode, at } of group.items) {
      const a = data[base + at]
      const value = mixes && !other ? blend(a, data[next + at], u, mode) : a
      into[key] =
        value !== value ? undefined : mode === 'name' ? strings[value] : mode === 'flag' ? value === 1 : value
    }
  }
  // Time and the gait clock keep running through a change of actor.
  if (u && !same && data[next + column('cut')] !== 1)
    for (const key of ['time', 'clock'])
      out[key] = blend(data[base + column(key)], data[next + column(key)], u, 'lin')
  return out
}

export const drawArguments = (frame, cam = frame.cam, aim = frame.aim) =>
  drawInputs.map((name) => (name === 'cam' ? cam : name === 'aim' ? aim : frame[name]))
