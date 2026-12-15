import { clamp, random } from './geometry.js'
import { bearing, distance, point, wrap } from './routes.js'
import { slideTree } from './contacts.js'
import { advanceGait } from './guest-gait.js'

const names = [
  'Enzo',
  'Marta',
  'Luca',
  'Chloé',
  'Sofia',
  'Tom',
  'Noémie',
  'Chiara',
  'Pietro',
  'Giulia',
  'Hugo',
  'Jade',
  'Leo',
  'Mila',
]

// Each square retains its residents. Walkers slow near both ends of
// their loop and can pause to speak with the player.
export function residents(atlas, world, H, free) {
  const areas = [
    ...atlas.areas.map(({ p }) => ({ p, size: 6 })),
    ...atlas.huts.map(({ p }) => ({ p, size: 3 })),
    ...atlas.lifts.flatMap((l) => [
      { p: l.p[0], l, top: false, size: l.surface ? 1 : 3 },
      { p: l.p.at(-1), l, top: true, size: l.surface ? 1 : 2 },
    ]),
  ]
  function populate(area, index) {
    const list = [],
      rng = random(593 + index * 251)
    const landing = area.l && world.landing(area.l, area.top)
    for (let i = 0; i < area.size; i++) {
      for (let attempt = 0; attempt < 36; attempt++) {
        const r = rng() * 2 * Math.PI
        const home = point(area.p, r, (area.l ? 12 : 8) + rng() * 12)
        const ok =
          free(home, 2.76) &&
          (!landing || distance(home, landing) > 7) &&
          list.every((g) => distance(g.home, home) > 5.4)
        if (!ok) continue
        const phase = rng() * Math.PI * 2
        const radius = 2.6 + rng() * 1.9
        const loop = (a) => {
          const along = point(home, r + 1.57, Math.cos(a) * radius)
          return point(along, r, Math.sin(a) * 1.49)
        }
        let clear = true
        for (let j = 0; j < 14; j++) {
          const q = loop(j * 0.449)
          if (!free(q, 1.15) || Math.abs(H(...q) - H(...home)) > 1.42) clear = false
        }
        if (!clear) continue
        const id = (index * 5 + i) % names.length
        list.push({
          kind: 'walk',
          local: true,
          id,
          variant: Math.floor(id / 7),
          name: names[id],
          home,
          loop,
          scale: id === 2 || id === 5 ? 0.731 : 1,
          outfit: 1 + (id % 7),
          // Start the Sestriere walkers on the far leg of their loops
          // to keep the ski rack clear in the opening view.
          phase: index === 0 ? phase + 2.5 : phase,
          step: 0,
        })
        break
      }
    }
    return list
  }

  return function visit(p, t, yaw, speed, riding, trunks, emit) {
    const lead = point(p, yaw, Math.min(speed * 0.38, 5))
    for (let j = 0; j < areas.length; j++) {
      const area = areas[j]
      if (distance(area.p, p) > 185) continue
      area.people ??= populate(area, j)
      for (const g of area.people) {
        if (!g.p || t - g.last > 1) {
          const phase = g.phase + t * 0.26
          const angle = phase - 0.44 * Math.sin(2 * phase)
          g.p = g.loop(angle)
          g.yaw = bearing(g.p, g.loop(angle + 0.02))
          g.contact = [...g.p, 0.54]
          g.speed = g.pace = 0
        }
        const dt = clamp(t - (g.last ?? t), 0, 0.125)
        g.last = t
        const chatting = distance(g.p, p) < 2.9 && !riding
        if (chatting) g.phase -= dt * 0.26
        const a = g.phase + t * 0.26,
          path = g.loop(a - 0.44 * Math.sin(2 * a))
        const next = point(g.p, bearing(g.p, path), Math.min(dt * 1.41, distance(g.p, path)))
        const away = distance(lead, next)
        if (riding && away < 4) slideTree(next, [...lead, 4])
        for (const tree of trunks) slideTree(next, tree)
        const q = point(g.p, bearing(g.p, next), Math.min(dt * (riding ? 2.28 : 1.42), distance(g.p, next)))
        const moved = free(q, 0.62) ? distance(q, g.p) : 0
        const r = chatting ? bearing(g.p, p) : moved > dt * 0.034 ? bearing(g.p, q) : g.yaw
        g.yaw += wrap(r - g.yaw) * (1 - Math.exp(-8 * dt))
        advanceGait(g, moved, dt)
        if (moved) g.p = q
        g.contact[0] = g.p[0]
        g.contact[1] = g.p[1]
        emit(g, { x: g.p[0], z: g.p[1], yaw: g.yaw, speed: g.speed, turn: 0 })
      }
    }
  }
}
