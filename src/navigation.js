import { at, distance, prepare } from './routes.js'

const preparedAtlases = new WeakSet()
const graphCache = new WeakMap()
let routeCache = null

export function displayName(tab, item) {
  if (!item) return ''
  if (tab === 'runs') {
    if (item.name === 'Link') return 'Connecting trail'
    if (/^\d/.test(item.name)) return 'Piste ' + item.name
  }
  return item.name
}

export function validPoint(p) {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
}

export function ensurePrepared(a) {
  if (preparedAtlases.has(a)) return
  for (const r of a.runs) if (!r.s) prepare(r)
  for (const l of a.lifts) if (!l.s) prepare(l)
  preparedAtlases.add(a)
}

// Slice exact polyline vertices between s0 and s1 (supports reverse for bidirectional road)
function sliceLine(line, s0, s1) {
  if (!line.s) prepare(line)
  const forward = s1 >= s0
  const loS = Math.max(0, Math.min(s0, s1))
  const hiS = Math.min(line.len, Math.max(s0, s1))
  const pts = [at(line, loS)]
  for (let i = 0; i < line.s.length; i++) {
    if (line.s[i] > loS + 0.5 && line.s[i] < hiS - 0.5) pts.push(line.p[i])
  }
  pts.push(at(line, hiS))
  if (!forward) pts.reverse()
  return pts
}

function buildGraph(a) {
  let cached = graphCache.get(a)
  if (cached) return cached
  ensurePrepared(a)

  const roadLine = prepare({ p: a.road })
  const nodes = []
  const addNode = (p, kind, idx, s) => {
    const id = nodes.length
    nodes.push({ id, p, kind, idx, s, edges: [] })
    return id
  }

  // 1. Downhill piste nodes (0, end, every link position, and ~240m intervals)
  const runNodes = a.runs.map((r, ri) => {
    const ss = new Set([0, r.len])
    if (r.links) for (const [d] of r.links) ss.add(Math.max(0, Math.min(r.len, d)))
    for (let d = 240; d < r.len - 80; d += 240) ss.add(d)
    const sorted = [...ss].sort((u, v) => u - v)
    const merged = []
    for (const d of sorted) if (!merged.length || d - merged.at(-1) > 6) merged.push(d)
    if (merged.at(-1) !== r.len) merged[merged.length - 1] = r.len
    const ids = merged.map((d) => addNode(at(r, d), 'run', ri, d))
    for (let k = 0; k < ids.length - 1; k++) {
      const segLen = merged[k + 1] - merged[k]
      nodes[ids[k]].edges.push({
        to: ids[k + 1],
        cost: segLen,
        mode: 'run',
        idx: ri,
        s0: merged[k],
        s1: merged[k + 1],
        len: segLen,
      })
    }
    return { merged, ids }
  })

  const closestRunNode = (ri, targetS) => {
    const { merged, ids } = runNodes[ri]
    let best = 0,
      bd = Infinity
    for (let k = 0; k < merged.length; k++) {
      const d = Math.abs(merged[k] - targetS)
      if (d < bd) {
        bd = d
        best = k
      }
    }
    return ids[best]
  }

  a.runs.forEach((r, ri) => {
    if (!r.links) return
    for (const [d, j, e] of r.links) {
      if (!runNodes[j]) continue
      const u = closestRunNode(ri, d)
      const v = closestRunNode(j, e)
      if (u !== v) {
        const len = distance(nodes[u].p, nodes[v].p)
        nodes[u].edges.push({ to: v, cost: 8 + len, mode: 'walk', idx: -1, len })
      }
    }
  })

  // Lift nodes. Surface lifts have no valley service.
  a.lifts.forEach((l, li) => {
    const b = addNode(l.p[0], 'liftBase', li, 0)
    const t = addNode(l.p.at(-1), 'liftTop', li, l.len)
    if (!l.surface && !/drag|bar|platter|rope|magic/.test(l.type)) {
      nodes[t].edges.push({
        to: b,
        cost: l.len * 1.15 + 110,
        mode: 'lift',
        idx: li,
        s0: l.len,
        s1: 0,
        len: l.len,
      })
    }
    nodes[b].edges.push({
      to: t,
      cost: l.len * 1.15 + 110,
      mode: 'lift',
      idx: li,
      s0: 0,
      s1: l.len,
      len: l.len,
    })
  })

  // 3. Mountain pass road nodes (bidirectional)
  const roadSs = [0]
  for (let d = 420; d < roadLine.len - 200; d += 420) roadSs.push(d)
  roadSs.push(roadLine.len)
  const roadIds = roadSs.map((d) => addNode(at(roadLine, d), 'road', 0, d))
  for (let k = 0; k < roadIds.length - 1; k++) {
    const len = roadSs[k + 1] - roadSs[k]
    nodes[roadIds[k]].edges.push({
      to: roadIds[k + 1],
      cost: len * 2.15,
      mode: 'road',
      idx: 0,
      s0: roadSs[k],
      s1: roadSs[k + 1],
      len,
    })
    nodes[roadIds[k + 1]].edges.push({
      to: roadIds[k],
      cost: len * 2.15,
      mode: 'road',
      idx: 0,
      s0: roadSs[k + 1],
      s1: roadSs[k],
      len,
    })
  }

  // 4. Proximity transfer edges using a 200m spatial hash
  const CELL = 200
  const grid = new Map()
  for (const n of nodes) {
    const key = Math.floor(n.p[0] / CELL) + ',' + Math.floor(n.p[1] / CELL)
    let bucket = grid.get(key)
    if (!bucket) {
      bucket = []
      grid.set(key, bucket)
    }
    bucket.push(n)
  }
  for (const n of nodes) {
    const gx = Math.floor(n.p[0] / CELL),
      gz = Math.floor(n.p[1] / CELL)
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const bucket = grid.get(gx + dx + ',' + (gz + dz))
        if (!bucket) continue
        for (const m of bucket) {
          if (m.id === n.id) continue
          if (n.kind === m.kind && n.idx === m.idx) continue
          const d = distance(n.p, m.p)
          const isRoad = n.kind === 'road' || m.kind === 'road'
          const isLift =
            n.kind === 'liftTop' || n.kind === 'liftBase' || m.kind === 'liftTop' || m.kind === 'liftBase'
          const limit = isRoad ? 230 : isLift ? 195 : 55
          if (d < limit) {
            const penalty = isRoad ? d * 3.5 + 80 : isLift ? d * 3.4 + 30 : d * 3.6 + 35
            n.edges.push({ to: m.id, cost: penalty, mode: 'walk', idx: -1, len: d })
          }
        }
      }
    }
  }

  cached = { nodes, roadLine }
  graphCache.set(a, cached)
  return cached
}

function anchorRouteToPlayer(baseRoute, startP, endP) {
  if (!baseRoute.segments.length) return baseRoute
  const first = baseRoute.segments[0]
  if (distance(first.points[0], startP) < 1) return baseRoute
  const segments = baseRoute.segments.map((seg, i) => {
    if (i > 0) return seg
    const pts = seg.points.slice()
    if (seg.mode === 'walk' && pts.length === 2) {
      pts[0] = startP
    } else {
      pts.unshift(startP)
    }
    return { ...seg, points: pts }
  })
  const change = distance(startP, first.points[1]) - distance(first.points[0], first.points[1])
  const totalDist = Math.max(0, baseRoute.totalDist + change)
  return { ...baseRoute, segments, totalDist, directDist: distance(startP, endP) }
}

export function planRoute(a, startP, endP) {
  if (!a || !validPoint(startP) || !validPoint(endP)) return null
  if (
    routeCache &&
    routeCache.a === a &&
    distance(routeCache.endP, endP) <= 2 &&
    distance(routeCache.startP, startP) <= 28
  ) {
    return anchorRouteToPlayer(routeCache.route, startP, endP)
  }

  const direct = distance(startP, endP)
  if (direct < 24) {
    const simple = {
      segments: [{ mode: 'walk', points: [startP, endP], len: direct }],
      totalDist: direct,
      directDist: direct,
      steps: [],
      liftsCount: 0,
      runsCount: 0,
      usesRoad: false,
    }
    routeCache = { a, startP: [...startP], endP: [...endP], route: simple }
    return simple
  }

  const { nodes, roadLine } = buildGraph(a)
  const N = nodes.length
  const END = N
  const gScore = new Float64Array(N + 1).fill(Infinity)
  const prev = new Int32Array(N + 1).fill(-1)
  const prevEdge = new Array(N + 1).fill(null)

  const heap = []
  const push = (id, f) => {
    heap.push([id, f])
    let i = heap.length - 1
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heap[p][1] <= heap[i][1]) break
      const tmp = heap[p]
      heap[p] = heap[i]
      heap[i] = tmp
      i = p
    }
  }
  const pop = () => {
    const top = heap[0]
    const last = heap.pop()
    if (heap.length) {
      heap[0] = last
      let i = 0
      while (true) {
        const l = i * 2 + 1,
          r = i * 2 + 2
        let s = i
        if (l < heap.length && heap[l][1] < heap[s][1]) s = l
        if (r < heap.length && heap[r][1] < heap[s][1]) s = r
        if (s === i) break
        const tmp = heap[i]
        heap[i] = heap[s]
        heap[s] = tmp
        i = s
      }
    }
    return top
  }

  // Pick nearest candidate entry/exit nodes
  const startBest = []
  const endBest = []
  for (let i = 0; i < N; i++) {
    const ds = distance(startP, nodes[i].p)
    if (ds < 650 || startBest.length < 8) {
      startBest.push([i, ds])
      if (startBest.length > 24) {
        startBest.sort((u, v) => u[1] - v[1])
        startBest.length = 10
      }
    }
    const de = distance(endP, nodes[i].p)
    if (de < 700 || endBest.length < 8) {
      endBest.push([i, de])
      if (endBest.length > 24) {
        endBest.sort((u, v) => u[1] - v[1])
        endBest.length = 10
      }
    }
  }
  startBest.sort((u, v) => u[1] - v[1])
  endBest.sort((u, v) => u[1] - v[1])

  for (let k = 0; k < Math.min(8, startBest.length); k++) {
    const [id, d] = startBest[k]
    if (k > 2 && d > 500) break
    gScore[id] = d * 3.0
    push(id, gScore[id] + distance(nodes[id].p, endP) * 0.92)
  }

  // Walking is the fallback, with a smaller cost on short trips.
  const directCost = direct * (direct < 140 ? 2.0 : 4.2)
  gScore[END] = directCost
  push(END, directCost)

  const endMap = new Map()
  for (let k = 0; k < Math.min(10, endBest.length); k++) {
    const [id, d] = endBest[k]
    if (k > 2 && d > 550) break
    endMap.set(id, d)
  }

  while (heap.length) {
    const [u, f] = pop()
    if (u === END) break
    const h = distance(nodes[u].p, endP) * 0.92
    if (f - h > gScore[u] + 1e-5) continue
    const endD = endMap.get(u)
    if (endD !== undefined) {
      const nc = gScore[u] + endD * 3.0
      if (nc < gScore[END]) {
        gScore[END] = nc
        prev[END] = u
        prevEdge[END] = { mode: 'walk', toEnd: true, len: endD }
        push(END, nc)
      }
    }
    const edges = nodes[u].edges
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i]
      const nc = gScore[u] + e.cost
      if (nc < gScore[e.to]) {
        gScore[e.to] = nc
        prev[e.to] = u
        prevEdge[e.to] = e
        push(e.to, nc + distance(nodes[e.to].p, endP) * 0.92)
      }
    }
  }

  const rawEdges = []
  let cur = END
  while (cur !== -1 && prev[cur] !== -1) {
    rawEdges.push({ from: prev[cur], to: cur, edge: prevEdge[cur] })
    cur = prev[cur]
  }
  rawEdges.reverse()

  const segments = []
  const steps = []
  const seenLifts = new Set()
  const seenRuns = new Set()
  let usesRoad = false
  let totalDist = 0

  if (!rawEdges.length) {
    segments.push({ mode: 'walk', points: [startP, endP], len: direct })
    totalDist = direct
  } else {
    const firstNode = nodes[rawEdges[0].from]
    const entryDist = distance(startP, firstNode.p)
    if (entryDist > 2) {
      segments.push({ mode: 'walk', points: [startP, firstNode.p], len: entryDist })
      totalDist += entryDist
    }
    for (const { from, to, edge } of rawEdges) {
      if (edge.toEnd) {
        const uP = nodes[from].p
        const d = distance(uP, endP)
        if (d > 2) {
          segments.push({ mode: 'walk', points: [uP, endP], len: d })
          totalDist += d
        }
      } else if (edge.mode === 'run') {
        const r = a.runs[edge.idx]
        const pts = sliceLine(r, edge.s0, edge.s1)
        const name = displayName('runs', r)
        segments.push({ mode: 'run', points: pts, name, diff: r.diff, len: edge.len })
        totalDist += edge.len
        if (r.name !== 'Link') {
          seenRuns.add(name)
          if (steps.at(-1) !== name) steps.push(name)
        }
      } else if (edge.mode === 'lift') {
        const l = a.lifts[edge.idx]
        segments.push({ mode: 'lift', points: sliceLine(l, edge.s0, edge.s1), name: l.name, len: edge.len })
        totalDist += edge.len
        seenLifts.add(l.name)
        if (steps.at(-1) !== l.name) steps.push(l.name)
      } else if (edge.mode === 'road') {
        const pts = sliceLine(roadLine, edge.s0, edge.s1)
        segments.push({ mode: 'road', points: pts, name: 'Pass road', len: edge.len })
        totalDist += edge.len
        usesRoad = true
        if (steps.at(-1) !== 'Pass road') steps.push('Pass road')
      } else {
        const uP = nodes[from].p,
          vP = nodes[to].p
        const d = distance(uP, vP)
        if (d > 1) {
          segments.push({ mode: 'walk', points: [uP, vP], len: d })
          totalDist += d
        }
      }
    }
  }

  const route = {
    segments,
    totalDist,
    directDist: direct,
    steps,
    liftsCount: seenLifts.size,
    runsCount: seenRuns.size,
    usesRoad,
  }
  routeCache = { a, startP: [...startP], endP: [...endP], route }
  return route
}
