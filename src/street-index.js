// Street search uses the same east / south grid and source IDs as the town
// compiler. Only pre-checked standing positions can become game destinations.
export function spelling(s) {
  return s
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function distanceFrom(p, q) {
  return Math.hypot(q[0] - p[0], q[1] - p[1])
}

const kinds = {
  stay: ['Stay', 'Accommodation', '#cdbbff'],
  bar: ['Eat & drink', 'Bar or café', '#ffa98e'],
  restaurant: ['Eat & drink', 'Restaurant', '#ffa98e'],
  shop: ['Shopping', 'Shop', '#72e0c2'],
  service: ['Shopping', 'Service', '#72e0c2'],
  lift: ['Lifts', 'Lift station', '#6fdcff'],
  landmark: ['Sights', 'Local place', '#f9d979'],
  church: ['Sights', 'Church', '#f9d979'],
  building: ['Sights', 'Named building', '#f9d979'],
  parking: ['Parking', 'Parking', '#97c4ff'],
  street: ['Streets', 'Street or path', '#c3dbea'],
  square: ['Streets', 'Square', '#c3dbea'],
}

export const categories = [...new Set(Object.values(kinds).map((s) => s[0]))]

function label(name) {
  if (name !== name.toUpperCase()) return name
  return name
    .toLowerCase()
    .replace(/\b\p{L}+/gu, (s, i) =>
      /^(sp|ss|ii|iii|iv|vi|vii|viii|ix|xx|xv|xii)$/.test(s)
        ? s.toUpperCase()
        : i && /^(di|da|du|de|del|della|des|delle|dei|dai)$/.test(s)
          ? s
          : s[0].toUpperCase() + s.slice(1),
    )
}

// A raw road-name axis can cut through a roof. Keep the original in the
// database, and show only the spans supported by street or path geometry.
export function wayLines(w) {
  if (w.traces) return w.traces
  return Array.isArray(w.p?.[0]) ? [w.aligned ?? w.p] : []
}

function midpoint(p) {
  let total = 0
  for (let j = 1; j < p.length; j++) total += distanceFrom(p[j - 1], p[j])
  let left = total / 2
  for (let j = 1; j < p.length; j++) {
    const a = p[j - 1],
      b = p[j],
      d = distanceFrom(a, b)
    if (d && left <= d)
      return { p: [a[0] + ((b[0] - a[0]) * left) / d, a[1] + ((b[1] - a[1]) * left) / d], length: total }
    left -= d
  }
  return { p: p[0], length: total }
}

function range(paths) {
  let l = Infinity,
    r = -Infinity,
    t = Infinity,
    b = -Infinity
  for (const path of paths) {
    for (const [x, z] of path) {
      l = Math.min(l, x)
      t = Math.min(t, z)
      r = Math.max(r, x)
      b = Math.max(b, z)
    }
  }
  return [l, t, r, b]
}

export function sourceNote(place) {
  if (place.gameLabel) return 'Game lift · Approximate station position'
  if (place.partner) return 'Playable entrance · Approximate position'
  if (place.kind === 'street' || (place.paths && !place.anonymous)) return 'Mapped route or area'
  if (place.anonymous) return 'Mapped parking · Access unconfirmed'
  if (place.precision?.some((p) => p.includes('disagree') || p.includes('different restaurant')))
    return 'Conflicting records · Check location or name'
  if (place.accuracy === 'address' || place.accuracy === 'block') return 'Estimated from a street number'
  if (place.accuracy === 'site') return 'Approximate point on a mapped site'
  return 'Mapped point · Entrance estimated'
}

export function streetsIndex(town) {
  const entries = [],
    named = new Map()
  function add(q) {
    const [category, type, color] = kinds[q.kind] ?? kinds.landmark
    const parts = [q.name, q.address, type, category, ...(q.aliases ?? [])].filter(Boolean)
    const text = spelling(parts.join(' '))
    const item = { ...q, category, type, color, index: entries.length, text, flat: text.replaceAll(' ', '') }
    if (q.sports) item.polys = town.sports.filter((s) => q.sports.includes(s.ref)).map((s) => s.court)
    if (q.partner) item.destination = 'pilot' + q.partner
    else if (q.walk) item.destination = 'visit' + town.area + '-' + q.walk.key
    if (q.host != null) {
      const host = town.buildings[q.host]
      if (host?.model) {
        item.polys = (q.siteBuildings ?? [q.host]).flatMap((index) => {
          const b = town.buildings[index]
          return b.modelPolygons ?? b.polygons
        })
        item.individual = !!host.model.photo
      }
    }
    item.note = sourceNote(q)
    entries.push(item)
    return item
  }

  const groups = new Map()
  for (const w of town.ways) {
    if (w.kind !== 'parking') continue
    const k = w.parkingGroup ?? w.ref
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(w)
  }
  for (const q of town.places) if (q.kind !== 'parking') add(q)
  const represented = new Set()
  for (const areas of groups.values()) {
    const names = town.places.filter(
      (q) => q.kind === 'parking' && areas.some((a) => Object.hasOwn(q.source, a.ref)),
    )
    for (const q of names) represented.add(q)
    const paths = areas.flatMap((a) => a.rings ?? [])
    const first = areas.find((a) => a.nearStreet) ?? areas[0]
    const p = first.labelPoint ?? first.p ?? paths[0]?.[0]
    if (!p) continue
    const anon = {
      name: 'Parking area',
      p,
      anonymous: true,
      kind: 'parking',
      address: first.nearStreet ? 'Near ' + label(first.nearStreet) : '',
      source: Object.fromEntries(areas.map((w) => [w.ref, w.day])),
    }
    for (const q of names.length ? names : [anon]) add({ ...q, paths: paths.length ? paths : undefined })
  }
  for (const q of town.places) if (q.kind === 'parking' && !represented.has(q)) add(q)
  for (const [i, b] of town.buildings.entries()) {
    if (!b.station) continue
    const [x, z, u, v] = range(b.polygons[0])
    const p = [(x + u) / 2, (z + v) / 2]
    const entry = entries.find(
      (q) => q.kind === 'lift' && (q.host === i || (q.name === b.station && distanceFrom(q.p, p) < 85)),
    )
    if (!entry) {
      add({ gameLabel: true, name: b.station, p, kind: 'lift', source: { [b.ref]: b.day } })
    } else if (distanceFrom(entry.p, p) > 28) {
      entry.note =
        'Mapped pin · Game station about ' + Math.round(distanceFrom(entry.p, p) / 5) * 5 + ' m away'
    } else if (entry.name !== b.station) {
      entry.text += ' ' + spelling(b.station)
      entry.flat = entry.text.replaceAll(' ', '')
      entry.gameLabel = b.station
    }
  }

  for (const way of town.ways) {
    const { name, kind, rings, ref, day } = way
    if (kind === 'parking') continue
    const site = kind === 'square'
    if (kind === 'surface' || (!site && !name)) continue
    const lines = rings ? [rings[0]] : wayLines(way)
    if (!lines.length) continue
    if (!name) continue
    const key = name && spelling(name).replaceAll(' ', '')
    const mid = lines.map(midpoint).reduce((a, b) => (a.length >= b.length ? a : b))
    const match = site
      ? entries.find(
          (q) =>
            q.kind === kind &&
            ((key && spelling(q.name).replaceAll(' ', '') === key) ||
              (Object.hasOwn(q.source, ref) && distanceFrom(mid.p, q.p) < 220)),
        )
      : named.get(key)
    if (match) {
      match.paths ??= []
      match.paths.push(...lines)
      if (!site) match.source[ref] = day
      if (!site && mid.length > match.length) {
        match.length = mid.length
        match.p = mid.p
      }
      if (!site && name !== name.toUpperCase()) match.name = name
      continue
    }
    let p = mid.p
    if (rings) {
      const [x, z, u, v] = range(rings)
      p = [(x + u) / 2, (z + v) / 2]
    }
    const entry = add({
      name: label(name),
      source: { [ref]: day },
      kind: site ? kind : 'street',
      p,
      length: mid.length,
      paths: lines.slice(),
    })
    if (!site) named.set(key, entry)
  }
  for (const item of entries) {
    if (item.paths) item.bounds = range(item.paths)
  }
  return { entries, bounds: range(town.extent.flat()) }
}

function priority(q, phrase) {
  if (phrase) {
    const name = spelling(q.name)
    if (name === phrase) return 0
    if (name.replace(/^(?:hotel|albergo|residence|bar|ristorante|pizzeria|restaurant|cafe) /, '') === phrase)
      return 1
    if (name.startsWith(phrase)) return 2
    if (name.includes(phrase)) return q.kind === 'street' ? 4 : 3
    return 5
  }
  if (q.partner) return 0
  if (q.kind === 'church' || (q.individual && q.kind === 'stay' && q.destination)) return 1
  if (q.destination) return 2
  if (q.anonymous) return 5
  return q.kind === 'street' ? 4 : 3
}

export function matches(entries, query = '', category = '', origin = null) {
  const phrase = spelling(query)
  const tokens = phrase.split(' ')
  const flat = phrase.replaceAll(' ', '')
  const result = []
  for (const q of entries) {
    if (category && category !== q.category) continue
    if (phrase && !q.flat.includes(flat) && !tokens.every((s) => q.text.includes(s))) continue
    const rank = priority(q, phrase)
    const metres = origin ? distanceFrom(q.p, origin) : 0
    result.push({ q, rank, metres })
  }
  result.sort((a, b) => a.rank - b.rank || a.metres - b.metres || a.q.name.localeCompare(b.q.name))
  return result.map((r) => r.q)
}
