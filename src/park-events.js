// What the snowpark tells the rest of the game. Recording, statistics and
// the interface listen for these on the window and never touch the park.
//
//   vialattea:jump     the board leaves the lip of a kicker
//   vialattea:landing  first contact with the snow after it
//   vialattea:trick    the landing has settled and the points are paid
//
// Each detail holds everything from the one before it, except `at` and `p`:
//
//   id, at, park       one number per jump, state().time, 'Snowpark Sestriere'
//   name, size, speed  'Red kicker', 'S' | 'M' | 'L', m/s at the lip
//   p                  [x, z] of the takeoff, only on the jump
//   time, peak         seconds in the air, most metres above the snow
//   distance, zone     metres, 'deck' | 'landing' | 'runout'
//   caught             the edge caught and the rider fell, only on the landing
//   degrees, points    from here on only on the trick
//   grab, flip         1 Indy or -1 Melon, 1 front or -1 back, 0 for none
//   save, switch       a rough landing, riding backwards
//
// A fall in the air sends no landing, and a caught landing no trick. Jumps
// away from the kickers send nothing. state().landing.jump holds the same
// numbers while the landing lasts, so count a trick from one of the two.
export const parkEvents = { jump: 'vialattea:jump', landing: 'vialattea:landing', trick: 'vialattea:trick' }

// The rider statistics still count a trick both from this event and from
// state(), so it stays on hold until they read only one. Empty the list then.
export const onHold = ['trick']

export function announce(type, detail) {
  if (onHold.includes(type)) return
  window.dispatchEvent(new CustomEvent(parkEvents[type], { detail }))
}
