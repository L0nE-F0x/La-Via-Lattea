// The save key stays 'board' for existing trips. Each profile acts on the
// chosen sport's own all-mountain baseline, with 1 leaving the ride alone.
//
//   edge     grip on a groomed piste
//   loose    grip once the snow is soft
//   turn     how quickly steering reaches the edge
//   skid     how far the tail drifts in a turn, and the speed that costs
//   settle   how quickly a crooked landing comes back into line
//   brake    bite of a broadside stop
//   glide    sliding friction of the base
//   sink     how deep the gear rides in soft snow
//   chatter  vibration from rough snow
//   pop      spring from a jump away from the park kickers
const even = {
  edge: 1,
  loose: 1,
  turn: 1,
  skid: 1,
  settle: 1,
  brake: 1,
  glide: 1,
  sink: 1,
  chatter: 1,
  pop: 1,
}

const board = (name, summary, ride = {}) => Object.freeze({ name, summary, ride: { ...even, ...ride } })

export const boardProfiles = Object.freeze({
  beginner: board('Beginner', 'Gentle edges, easy slides and a calmer top speed.', {
    edge: 0.95,
    loose: 0.98,
    turn: 0.9,
    skid: 1.22,
    settle: 1.12,
    brake: 1.05,
    glide: 1.18,
    pop: 0.9,
  }),
  allmountain: board('All-mountain', 'Balanced turns and predictable grip on any snow.'),
  freestyle: board('Freestyle', 'Quick to turn and lively off the snow. Looser at speed.', {
    edge: 0.98,
    loose: 0.98,
    turn: 1.24,
    skid: 1.12,
    settle: 1.12,
    brake: 0.98,
    sink: 1.06,
    chatter: 1.14,
    pop: 1.12,
  }),
  freeride: board('Freeride', 'Steady over rough snow and at home off the piste.', {
    edge: 1.03,
    loose: 1.05,
    turn: 0.94,
    skid: 0.9,
    settle: 0.96,
    brake: 1.02,
    glide: 0.97,
    sink: 0.82,
    chatter: 0.76,
    pop: 0.98,
  }),
  carving: board('Carving', 'Bites hard on groomed snow. Bogs down in powder.', {
    edge: 1.1,
    loose: 0.94,
    turn: 1.07,
    skid: 0.66,
    settle: 0.94,
    brake: 1.05,
    glide: 0.96,
    sink: 1.2,
    chatter: 0.86,
    pop: 0.94,
  }),
  powder: board('Powder', 'Floats through deep snow. Slower to grip a firm piste.', {
    edge: 0.93,
    loose: 1.09,
    turn: 0.91,
    skid: 1.06,
    brake: 0.97,
    sink: 0.6,
    chatter: 1.08,
    pop: 0.97,
  }),
})

// Boots carry the ankles into the edge. Bindings pass on the load.
export const bootFlex = Object.freeze({
  soft: { turn: 0.95, skid: 1.06, settle: 1.06, chatter: 0.94 },
  medium: {},
  stiff: { turn: 1.05, skid: 0.94, settle: 0.95, chatter: 1.07 },
})
export const bindingFlex = Object.freeze({
  soft: { edge: 0.985, brake: 0.98, pop: 1.03, chatter: 0.95 },
  medium: {},
  stiff: { edge: 1.015, brake: 1.02, pop: 0.97, chatter: 1.05 },
})

const pick = (table, key, fallback) => (Object.hasOwn(table, key) ? table[key] : table[fallback])
const ready = new Map()
export const standard = Object.freeze({ ...even })

// Called on every physics tick, so each combination is built once. Anything
// missing or unknown rides as the all-mountain setup with medium flex.
export function boardResponse(setup) {
  if (!setup) return standard
  const key = `${setup.board}/${setup.boots}/${setup.bindings}`
  let ride = ready.get(key)
  if (!ride) {
    ride = { ...pick(boardProfiles, setup.board, 'allmountain').ride }
    for (const part of [pick(bootFlex, setup.boots, 'medium'), pick(bindingFlex, setup.bindings, 'medium')])
      for (const trait in part) ride[trait] *= part[trait]
    // A neutral combination returns the shared object, which lets the rider
    // skip the board step altogether.
    ride = Object.keys(even).every((trait) => ride[trait] === 1) ? standard : Object.freeze(ride)
    ready.set(key, ride)
  }
  return ride
}
