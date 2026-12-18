import * as T from 'three/webgpu'
import { Batch, random } from './geometry.js'
import { Craft, powder, stone, timber } from './craft.js'
import { mortar, rect, rubbleWall, wall } from './stonework.js'
import { evergreen, facade, lump } from './facade.js'
import {
  backpack,
  blanket,
  company,
  dog,
  ground,
  helmet,
  logs,
  server,
  ski,
  skiRack,
  vapour,
  ware,
} from './terrace-life.js'
import { person } from './people.js'

const larch = 0x9a673d,
  dark = 0x6d4529,
  steel = 0xaab2bb,
  white = 0xf7faff
const tables = [-4, 0, 4]
const TOP = 0.8125

// The terrace in front of a mountain hut. The 14 x 8 m deck, its tables, ski
// racks and seats keep fixed places because walking and dining depend on
// them. Props either belong to those footprints or sit within 0.33 m of one,
// where a walker cannot stand. The front (z = 4) and right side (x = 7) stay
// open for steps and railings.
export function terrace(hut) {
  const shell = hut.userData.shell ?? hut
  const house = facade(shell)
  const wood = new Craft(71),
    rock = new Craft(37),
    snow = new Craft(9),
    misc = new Batch(),
    rng = random(87)

  deck(wood, rock, misc, rng)
  for (const x of tables) table(wood, misc, x, rng)
  skiRack(wood, snow, misc, -2.12, -2.2, 0, rng)
  skiRack(wood, snow, misc, 2.54, -2.2, 3, rng)
  rail(wood, snow, misc, rng)
  wood.age = 0.2
  logs(wood, snow, 4.16, 5.62, -2.97, 6, rng)
  lump(snow, 4.89, 0.8, -2.97, 1.44, 0.05, 0.3, 4)
  for (const [x, z, r, h] of [
    [-3.46, -2.93, 0.15, 0.5],
    [1.62, -2.94, 0.14, 0.44],
  ]) {
    misc.line(0x8b939b, x, 0.01, z, x, 0.33, z, r * 0.78, r, 20)
    for (const y of [0.06, 0.3])
      misc.line(0x9fa7ae, x, y, z, x, y + 0.014, z, r * (0.81 + y * 0.66), r * (0.82 + y * 0.66), 20)
    evergreen(misc, x, 0.3, z, r * 1.75, h, rng, { sprigs: 34, berries: 34, snow: 9 })
  }
  // Powder gathered where nobody walks.
  for (const [x, z, w, d, h] of [
    [-6.42, -2.6, 0.5, 1.1, 0.13],
    [-6.5, 3.5, 0.42, 0.9, 0.1],
    [-5.75, -3.0, 0.9, 0.28, 0.1],
    [-2.5, -2.98, 1.2, 0.26, 0.11],
    [2.9, -2.98, 1.5, 0.28, 0.1],
    [5.86, -2.96, 0.34, 0.3, 0.09],
    [-4.6, 0.1, 0.5, 0.36, 0.035],
    [4.5, -0.1, 0.62, 0.4, 0.04],
    [-2.1, -1.98, 2.3, 0.34, 0.05],
    [2.5, -1.98, 2.4, 0.36, 0.055],
  ])
    lump(snow, x, 0, z, w, h, d, x * 3)
  table.props(misc, rng)

  const seats = [
    { outfit: 6, at: [-3.57, 0, 0.86], turn: Math.PI + 0.32, lift: 0.1, moment: 3.1 },
    { outfit: 1, at: [-4.43, 0, -0.87], turn: 0.34, lift: 0.75, moment: 1.2 },
    { outfit: 1, at: [4.45, 0, 0.86], turn: Math.PI + 0.3, lift: 0, moment: 4.4 },
    { outfit: 3, at: [3.6, 0.1, -0.86], turn: 0.24, size: 0.84, lift: 0.5, moment: 0.7 },
  ]
  company(hut, seats)
  dog(hut, -2.83, 0.02, -1.45)
  ground(
    hut,
    14,
    8,
    [
      ...tables.flatMap((x) => [
        [x, 0, 1.5, 0.85, 0.42],
        [x, 0.86, 1.45, 0.42, 0.55],
        [x, -0.86, 1.45, 0.42, 0.55],
        ...[-0.88, 0.88].flatMap((u) => [-0.332, 0.332].map((z) => [x + u, z, 0.19, 0.19, 0.6])),
        ...[-0.45, 0.4].flatMap((u) => [-0.42, 0.42].map((z) => [x + u, z, 0.3, 0.24, 0.42])),
      ]),
      [-2.12, -1.98, 1.5, 0.42, 0.6],
      [2.54, -1.98, 1.5, 0.42, 0.6],
      [0, -3.12, 6.6, 0.55, 0.62],
      [0.3, -2.86, 1.4, 0.36, 0.5],
      [4.9, -2.85, 1.0, 0.34, 0.6],
      [-6.68, 0, 0.36, 4.6, 0.45],
      [-2.85, 0.05, 0.34, 0.72, 0.7],
      [-3.46, -2.9, 0.34, 0.3, 0.55],
      [1.62, -2.9, 0.32, 0.3, 0.55],
      [-5.2, 0.98, 0.28, 0.24, 0.55],
      [2.62, 0.9, 0.28, 0.24, 0.55],
    ],
    powderCover,
  )

  // Each side table has two interactive guests. Leave the centre table free.
  const guests = [-4, 4].flatMap((x) =>
    [-1, 1].map((k) => {
      const guest = person('seat', x < 0 ? (k < 0 ? 2 : 3) : k < 0 ? 5 : 4)
      guest.root.position.set(x + 0.39 * k, 0, -0.86 * k)
      guest.root.rotation.y = k < 0 ? Math.PI - 0.35 : -0.35
      hut.add(guest.root)
      return guest
    }),
  )
  // Walkers can talk to these four.
  hut.userData.diners = guests
  const clerk = server(hut, house.clerk)

  wood.bake(hut, timber)
  rock.bake(hut, stone)
  snow.bake(hut, powder)
  misc.bake(hut)
  const { pan, dishes } = meals(hut)
  const food = [
    ...tables.map((x) => [x - 0.366, 0.95, 0.176, 0.022, 0.36, 0.085, 0.3, 7]),
    [0, 0.9, 0, 0.09, 0.4, 0.12, 0.2, 6],
    [...house.steam, 0.05, 0.5, 0.16, 0.26, 7],
  ]
  const steam = vapour(hut, [...food, [...house.flue, 0.16, 5.4, 1.05, 0.34, 18]])
  const foodIndices = food.reduce((n, source) => n + 6 * source[7], 0)
  hut.userData.localBuilding = (fixed) => {
    shell.visible = !fixed
    // Keep the seated server's knees behind the narrower stone counter.
    clerk.root.position.z = house.clerk[2] - (fixed ? 0.39 : 0)
    steam.geometry.setDrawRange(0, fixed ? foodIndices : Infinity)
  }
  return (time, bites, item) => {
    guests.forEach((guest, i) =>
      guest.pose(0, time * 2 + i * 18, 0.41, Math.max(0, Math.sin(time * 1.28 + i * 2.37)) ** 4),
    )
    clerk.pose(0, time * 2 + 40, 0.41, 0.35 * Math.max(0, Math.sin(time * 0.71)) ** 2)
    pan.visible = item !== 3
    dishes.forEach((m, i) => {
      m.visible = i === item && bites > 0
      if (i !== 3) m.scale.setScalar(0.22 + 0.26 * bites)
    })
  }
}

// Powder lasts along the rail, the wall and the outer corners. Feet keep the
// steps, the aisles and the way to the hatch clear.
function powderCover(x, z) {
  const near = (d, reach) => Math.exp(-Math.max(0, d) / reach)
  const edge =
    0.92 * near(x + 6.9, 0.55) +
    0.6 * near(7 - x, 0.42) +
    0.62 * near(4 - z, 0.34) * (0.35 + 0.65 * Math.min(1, Math.abs(x) / 4.5)) +
    0.55 * near(z + 3.15, 0.3)
  const ends = tables.reduce(
    (a, u) => a + near(Math.hypot((Math.abs(x - u) - 1.35) * 1.3, (z - 0.1) * 0.7), 0.3),
    0,
  )
  const drift = 0.13 + 0.12 * Math.sin(x * 1.1 + 1.7 * Math.sin(z * 0.8)) * Math.sin(z * 1.4 + x * 0.35)
  return Math.min(1, edge + ends * 0.3 + Math.max(0, drift))
}

// Butt-jointed boards on joists, over a rubble footing that runs to ground.
function deck(wood, rock, misc, rng) {
  const tones = [0xa07a58, 0x8f6a4a, 0xad8863, 0x94714f, 0x85613f, 0xa8835f]
  wood.age = 0.85
  for (let j = -16; j <= 16; j++) {
    let x = -7
    const z = j * 0.241
    while (x < 6.99) {
      let end = Math.min(7, x + 2.4 + Math.floor(rng() * 4) * 0.6)
      if (7 - end < 1.2) end = 7
      wood.box(
        tones[Math.floor(rng() * 6)],
        (x + end) / 2,
        -0.045 - rng() * 0.003,
        z,
        end - x - 0.006,
        0.087,
        0.231,
        (rng() - 0.5) * 0.006,
      )
      for (const u of [x + 0.05, end - 0.05])
        for (const s of [-1, 1]) misc.box(0x2b2625, u, 0, z + s * 0.065, 0.009, 0.003, 0.009)
      x = end
    }
  }
  wood.age = 0.5
  // Rim boards carry the deck edge; masonry sits 9 cm behind them.
  for (const s of [-1, 1]) {
    wood.box(dark, 0, -0.19, s * 3.95, 14, 0.2, 0.08)
    wood.box(dark, s * 6.96, -0.19, 0, 0.08, 0.2, 7.9)
  }
  rock.box(0x847b70, 0, -2.02, 0, 13.74, 3.66, 7.74)
  for (const [frame, half] of [
    [wall([0, 0, 3.87], [1, 0, 0]), 6.87],
    [wall([6.87, 0, 0], [0, 0, -1]), 3.87],
    [wall([-6.87, 0, 0], [0, 0, 1]), 3.87],
  ])
    rubbleWall(rock, frame, [-half, half], [-2.5, -0.28], { size: 0.56, depth: 0.07 })
}

function table(wood, misc, x, rng) {
  wood.age = 0.45
  for (let j = -2; j <= 2; j++)
    wood.box(
      [0xc08e5c, 0xb17f4e, 0xc99a68, 0xa97648, 0xbc8956][j + 2],
      x + (rng() - 0.5) * 0.02,
      0.76,
      j * 0.212,
      2.3,
      0.105,
      0.206,
    )
  for (const s of [-1, 1]) {
    wood
      .box(0xa87648, x, 0.472, s * 0.758, 2.42, 0.054, 0.19)
      .box(0xb5824f, x, 0.472, s * 0.952, 2.42, 0.054, 0.186)
    wood.box(larch, x + s * 0.88, 0.68, 0, 0.1, 0.075, 0.95)
    for (const k of [-1, 1]) {
      // Splayed trestle legs and bench feet on one cross-bearer.
      wood.box(larch, x + s * 0.88, 0.37, k * 0.332, 0.13, 0.71, 0.12, k * -0.14)
      wood.box(dark, x + s * 0.81, 0.22, k * 0.854, 0.12, 0.45, 0.27)
    }
    wood.box(larch, x + s * 0.88, 0.3, 0, 0.07, 0.09, 1.7)
    wood.box(larch, x + s * 0.47, 0.47, 0, 0.92, 0.07, 0.075, 0, 0, s * -0.49)
  }
}
table.props = (misc, rng) => {
  for (const x of tables) {
    ware.mug(misc, x - 0.366, TOP, 0.176, 2.6)
    // Woven red check place mat.
    misc.box(0x9f2319, x + 0.75, 0.819, 0.198, 0.34, 0.01, 0.51)
    for (let j = -3; j <= 3; j++) {
      misc.box(0xfae8cb, x + 0.75, 0.825, 0.198 + j * 0.07, 0.34, 0.002, 0.019)
      misc.box(0xfae8cb, x + 0.75 + j * 0.048, 0.826, 0.198, 0.011, 0.002, 0.51)
    }
    if (!x) misc.line(steel, x + 0.75, 0.834, 0.12, x + 0.75, 0.834, 0.35, 0.009, 0.006, 6)
  }
  const ragu = [0xd98a2c, 0x8a3d1a, 0xffcf55, 0x5c8a35, 0xc85a24],
    soup = [0xd9722a, 0xf2c14e, 0x6f9a3d, 0xfff1d0]
  ware.bowl(misc, -3.25, TOP + 0.017, 0.24, ragu, rng)
  ware.bowl(misc, 4.75, TOP + 0.017, 0.24, soup, rng)
  for (const [x, z, food] of [
    [-4.42, -0.39, soup],
    [-3.72, -0.39, ragu],
    [3.62, -0.39, ragu],
    [3.5, 0.4, soup],
  ])
    ware.bowl(misc, x, TOP, z, food, rng)
  for (const [x, z, drink] of [
    [-4.1, 0.38, 0xe9a13a],
    [-3.5, -0.2, 0xe9a13a],
    [0.2, -0.4, 0xf0b24a],
    [4.2, 0.33, 0xe9a13a],
    [3.9, -0.33, 0xb8401f],
    [5.02, -0.12, 0xe9a13a],
  ])
    ware.glass(misc, x, TOP, z, drink)
  for (const x of [-4, 4]) {
    ware.skillet(misc, x, TOP, 0)
    ware.polenta(misc, x, TOP + 0.061, 0, rng)
  }
  // Kit dropped where people sat down.
  helmet(misc, -5.06, 0.5, 0.88, 0.5, 0x2a2f38, 0xd9662b)
  helmet(misc, 1.04, 0.5, -0.87, -0.4, 0xe9ebee, 0x4b5bb0)
  helmet(misc, 5.08, 0.5, 0.86, 0.9, 0x9e2b25, 0x3c8c86)
  backpack(misc, -5.2, 0, 1.0, -1.1, 0xd0782a, 0xe7b13c)
  backpack(misc, 2.6, 0, 0.92, -1.3, 0x2e5e63, 0xc9502c)
  for (const [x, z, a] of [
    [0.86, -0.82, 0.3],
    [3.02, 0.84, -0.5],
  ])
    for (const s of [-1, 1]) {
      misc.ball(0x24282f, x + s * 0.05, 0.515, z + s * 0.03, 0.045, 0.02, 0.075, 0, a + s * 0.3)
      misc.ball(
        0xc9502c,
        x + s * 0.05 + Math.sin(a) * 0.07,
        0.515,
        z + s * 0.03 + Math.cos(a) * 0.07,
        0.042,
        0.022,
        0.03,
        0,
        a,
      )
    }
}

// Rough-sawn rail down the closed left side, capped with snow.
function rail(wood, snow, misc, rng) {
  wood.age = 0.7
  for (let i = 0; i < 7; i++) {
    const z = -3.5 + i * 1.14
    wood.box(0x8e6240, -6.68, 0.43, z, 0.15, 1.2, 0.15, 0, (rng() - 0.5) * 0.16)
    snow.ball(white, -6.68, 1.06, z, 0.12, 0.085, 0.12)
  }
  for (const y of [0.42, 0.93])
    wood.box(0x9c6d46, -6.665, y, 0.02, 0.085, 0.15, 7.86, 0, 0, (rng() - 0.5) * 0.06)
  for (let i = 0; i < 6; i++) {
    const z = -2.93 + i * 1.14
    if (i !== 3) lump(snow, -6.665, 1.0, z, 0.15, 0.065 + rng() * 0.05, 1.0, i * 5)
  }
  blanket(misc, -6.665, 1.03, 0.49, 0.78, 0.72)
  // Two pairs left against the top rail.
  for (const [z, length, inks, pattern] of [
    [2.2, 1.66, [0xcf3f27, 0x1b1f26, 0xf3eee2], 2],
    [2.46, 1.74, [0x1f6f9c, 0xf0b83a, 0x14202f], 0],
  ]) {
    const g = ski(length, inks, pattern)
    for (const s of [-1, 1])
      misc.add(
        g,
        0xffffff,
        -6.36,
        0.012,
        z + s * 0.063,
        1,
        1,
        1,
        new T.Quaternion().setFromEuler(new T.Euler(-0.23 - s * 0.01, Math.PI / 2, s * 0.02, 'YXZ')),
      )
  }
}

// What the player ordered. The skillet is shared by the first three dishes.
function meals(hut) {
  const rng = random(58),
    pan = new Batch()
  ware.skillet(pan, 0, TOP, 0)
  const polenta = new Batch(),
    pasta = new Batch(),
    toast = new Batch(),
    chocolate = new Batch()
  ware.polenta(polenta, 0, -0.033, 0, rng)
  for (let k = 0; k < 34; k++)
    pasta.add(
      new T.TorusGeometry(0.06 + rng() * 0.045, 0.0065, 4, 16),
      [0xffd569, 0xf6c14a, 0xffdf86, 0xe9a83a][k % 4],
      (rng() - 0.5) * 0.12,
      rng() * 0.034 - 0.012,
      (rng() - 0.5) * 0.12,
      1,
      0.96,
      1,
      new T.Quaternion().setFromEuler(new T.Euler(1.49 + rng() * 0.42, 0.3, rng() * 3)),
    )
  for (let k = 0; k < 21; k++)
    pasta.ball(
      [0x9a3a18, 0x7c2c12, 0xb9511f][k % 3],
      (rng() - 0.5) * 0.13,
      0.036 + rng() * 0.008,
      (rng() - 0.5) * 0.13,
      0.02,
      0.012,
      0.017,
    )
  for (let k = 0; k < 16; k++)
    pasta.box(
      k % 3 ? 0xfff4d8 : 0x4d8a35,
      (rng() - 0.5) * 0.14,
      0.05,
      (rng() - 0.5) * 0.14,
      0.022,
      0.003,
      0.007,
      rng() * 0.3,
      rng() * 3,
    )
  for (let k = 0; k < 2; k++) {
    toast.box(0xcd7836, 0, 0.036 * k - 0.018, 0, 0.25, 0.031, 0.202, 0, 0.15)
    toast.box(0xffdb7b, 0, 0.036 * k - 0.005, 0, 0.242, 0.012, 0.196, 0, 0.15)
  }
  toast.box(0xe18b79, 0, 0.009, 0, 0.251, 0.015, 0.187, 0, 0.1)
  for (let i = 0; i < 9; i++)
    toast.ball(
      [0xffe08a, 0xd98a34][i % 2],
      (rng() - 0.5) * 0.19,
      0.036,
      (rng() - 0.5) * 0.14,
      0.03,
      0.005,
      0.024,
    )
  ware.mug(chocolate, 0, TOP, 0, 0.4)
  return {
    pan: pan.bake(hut),
    dishes: [
      polenta.bake(hut, 0, 0.905, 0),
      pasta.bake(hut, 0, 0.905, 0),
      toast.bake(hut, 0, 0.904, 0),
      chocolate.bake(hut),
    ],
  }
}
