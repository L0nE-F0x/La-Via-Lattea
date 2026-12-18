import * as T from 'three/webgpu'
import { uniform } from 'three/tsl'
import { clamp } from './geometry.js'

// Both the groomed runs and the mountain read this local height field.
// 128 is untouched snow, lower values are compressed under the board,
// higher values are snow pushed onto the lip. Replaying a short history
// when the window moves keeps previous turns visible on a traverse.
export function snowTracks(small = false) {
  const n = small ? 512 : 1024
  const scale = small ? 17 : 25
  const width = n / scale
  const bytes = new Uint8Array(n * n).fill(128)
  const texture = new T.DataTexture(bytes, n, n, T.RedFormat)
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  const origin = uniform(new T.Vector2())
  // Keep the rider's marks independent of crowd size.
  const player = { items: Array(1600), cursor: 0, count: 0 }
  const guests = { items: Array(3000), cursor: 0, count: 0 }
  let lastX, lastZ, hour, slide, oxTex, ozTex, evictedInWindow = false, hasMarks = false
  function paint(i, height) {
    // Leave the trough unbroken at the shared end of two segments.
    const prev = bytes[i]
    let next = prev
    if (height < 0) next = Math.min(prev, Math.max(0, 128 + height))
    else if (prev >= 128) next = Math.max(prev, Math.min(255, 128 + height))
    if (next !== prev) {
      bytes[i] = next
      return true
    }
    return false
  }

  function draw(mark, clipLeft = 0, clipTop = 0, clipRight = n - 1, clipBottom = n - 1) {
    const x = (mark.x - origin.value.x) * scale + (n - 1) * 0.5
    const z = (mark.z - origin.value.y) * scale + (n - 1) * 0.5
    const dx = mark.dx * scale,
      dz = mark.dz * scale
    const radius = mark.foot ? 0 : mark.radius * scale
    const extent = mark.foot ? 0.22 * scale : radius * (mark.board ? 2.02 : 1.74)
    const span = mark.board ? mark.skid * 0.54 * scale : 0
    // Fast AABB reject before sqrt/trig when replaying marks against an exposed strip.
    const maxReach = extent + (span ? span * (1 + Math.abs(mark.sweep)) : 0)
    if (
      x + (dx > 0 ? dx : 0) + maxReach < clipLeft ||
      x + (dx < 0 ? dx : 0) - maxReach > clipRight ||
      z + (dz > 0 ? dz : 0) + maxReach < clipTop ||
      z + (dz < 0 ? dz : 0) - maxReach > clipBottom
    )
      return false
    const len = mark.board ? Math.sqrt(dx * dx + dz * dz) : 1
    const s = dx / len,
      c = dz / len
    const reachX = extent + (span ? span * Math.abs(c + mark.sweep * s) : 0)
    const reachZ = extent + (span ? span * Math.abs(mark.sweep * c - s) : 0)
    const left = Math.max(clipLeft, Math.ceil(x + Math.min(0, dx) - reachX))
    const top = Math.max(clipTop, Math.ceil(z + Math.min(0, dz) - reachZ))
    const right = Math.min(clipRight, Math.floor(x + Math.max(0, dx) + reachX))
    const bottom = Math.min(clipBottom, Math.floor(z + Math.max(0, dz) + reachZ))
    if (left > right || top > bottom) return false
    const inv = 1 / (dx * dx + dz * dz || 1)
    const ox = oxTex ?? Math.round(origin.value.x * scale),
      oz = ozTex ?? Math.round(origin.value.y * scale)
    const transition = radius * 1.3
    let touched = false
    for (let j = top; j <= bottom; j++)
      for (let i = left; i <= right; i++) {
        const u = i - x,
          v = j - z,
          index = i + j * n
        if (mark.foot) {
          const across = (u * mark.c - v * mark.s) / scale
          const along = (u * mark.s + v * mark.c) / scale
          // Rounded toe, waist and separate heel. Leave the negative space
          // between tread blocks visible under a low sun.
          const heel = along < -0.037
          const edge = Math.hypot(across, along - clamp(along, heel ? -0.102 : 0.018, heel ? -0.099 : 0.108))
          const d = edge / (heel ? 0.065 : 0.073)
          const lug = clamp(Math.sin(along * 96) * 0.5 + 0.5)
          if (d < 1) {
            if (paint(index, -(66 + 39 * lug) * clamp((1 - d) * 3.8))) touched = true
          } else if (d < 1.49) {
            if (paint(index, 29 * clamp((1.49 - d) * 2))) touched = true
          }
          continue
        }
        if (mark.board) {
          // Sweep the contact patch along this segment. When the board
          // swings across travel the scar widens along the steel, ending
          // in a short angled bank where the rider comes to a stop.
          const across = u * c - v * s
          const offset = clamp(across, -span, span)
          const along = u * s + v * c - offset * mark.sweep
          const end = along - clamp(along, 0, len)
          const d2 = (across - offset) ** 2 + end * end
          if (d2 > 4 * radius * radius) continue
          const d = Math.sqrt(d2) / radius
          const outer = 0.5 + 0.5 * (Math.sign(across) * mark.side + Math.sign(end) * mark.skid)
          // Seed from world texels so a recentered atlas replays exactly.
          let hash = Math.imul(i + ox, 374761393) + Math.imul(j + oz, 668265263)
          hash = Math.imul(hash ^ (hash >>> 13), 1274126177)
          const grain = ((hash ^ (hash >>> 16)) & 255) / 255
          const loose = mark.loose
          const softness = grain * loose
          const profile = d * (1 - 0.139 * softness * outer + mark.bite * 0.21 * (1 - outer))
          // When the rider goes down, only the loaded part of the edge
          // cuts a deep groove. Vary the scrape along the deck and break
          // the rim into small clumps instead of planing a flat strip.
          let pressure = mark.pressure
          if (mark.tumble) {
            const tip = clamp(Math.abs(across) / (span + radius))
            const ridge = Math.sin(across * (41 / scale) + grain * 2)
            pressure *= (1 - 0.52 * tip) * (0.68 + 0.53 * grain + 0.17 * ridge)
          }
          if (profile < 1) {
            const line = clamp(1 - Math.abs(profile - 0.655) * 3.3)
            const cut = line * mark.bite * 0.4 * (1 - outer)
            const bed = 0.54 + 0.25 * (1 - profile * profile) + (softness - 0.5 * loose) * 0.21
            if (paint(index, -pressure * (cut + bed) * clamp((1 - profile) * transition + 0.19))) touched = true
          } else {
            const width = 0.296 + (0.074 + 0.187 * softness) * outer
            const height = 0.39 + 0.26 * grain + (0.37 + 0.16 * grain) * outer
            const rim = clamp(1 - Math.abs(profile - (1 + width * 0.91)) / width)
            if (paint(index, rim * pressure * height)) touched = true
          }
          continue
        }
        const t = clamp((u * dx + v * dz) * inv)
        const a = u - dx * t,
          b = v - dz * t
        const d = Math.sqrt(a * a + b * b) / radius
        const side = (dz * u - dx * v) * mark.side > 0 ? 1 : 0.52
        if (d <= 1) {
          if (paint(index, -mark.pressure * (0.49 + 0.51 * clamp(1 - d * d)))) touched = true
        } else if (d < 1.7) {
          if (paint(index, (1 - Math.abs(d - 1.35) / 0.35) * mark.pressure * side)) touched = true
        }
      }
    if (touched) hasMarks = true
    return touched
  }
  function inWindow(mark) {
    const half = width * 0.5 + 3
    return (
      Math.abs(mark.x - origin.value.x) <= half &&
      Math.abs(mark.z - origin.value.y) <= half
    )
  }
  function stamp(mark, bank = player) {
    if (bank.count === bank.items.length) {
      const old = bank.items[bank.cursor]
      if (old && inWindow(old)) evictedInWindow = true
    }
    bank.items[bank.cursor] = mark
    bank.cursor = (bank.cursor + 1) % bank.items.length
    bank.count = Math.min(bank.count + 1, bank.items.length)
    if (draw(mark)) texture.needsUpdate = true
  }
  function replayStrip(l, t, r, b) {
    for (const { items, cursor, count } of [guests, player]) {
      const len = items.length
      for (let i = count; i > 0; i--) draw(items[(cursor - i + len) % len], l, t, r, b)
    }
  }
  function move(p, time = hour) {
    const groomed = hour !== undefined && (time < hour || (hour < 22 && time >= 22))
    hour = time
    if (groomed) {
      player.count = guests.count = 0
      lastX = slide = undefined
      evictedInWindow = false
    }
    const dx = p[0] - origin.value.x,
      dz = p[1] - origin.value.y
    if (!groomed && oxTex !== undefined && Math.max(Math.abs(dx), Math.abs(dz)) < width * 0.17) return
    const nextOx = Math.round(p[0] * scale),
      nextOz = Math.round(p[1] * scale)
    const hadOrigin = oxTex !== undefined
    const shiftX = hadOrigin ? nextOx - oxTex : n
    const shiftZ = hadOrigin ? nextOz - ozTex : n
    oxTex = nextOx
    ozTex = nextOz
    origin.value.set(oxTex / scale, ozTex / scale)
    if (!groomed && hadOrigin && shiftX === 0 && shiftZ === 0) return
    if (groomed || !hadOrigin || evictedInWindow || Math.abs(shiftX) >= n || Math.abs(shiftZ) >= n) {
      evictedInWindow = false
      const wasDirty = hasMarks
      if (hasMarks || groomed) bytes.fill(128)
      hasMarks = false
      if (player.count || guests.count) replayStrip(0, 0, n - 1, n - 1)
      if (wasDirty || hasMarks || groomed) texture.needsUpdate = true
      return
    }
    if (!hasMarks && !player.count && !guests.count) return
    // Shift existing texels in place by exact integer (shiftX, shiftZ),
    // clear only the exposed L-strip, and replay only marks touching that strip.
    const jStart = shiftZ >= 0 ? 0 : n - 1
    const jEnd = shiftZ >= 0 ? n - shiftZ : -shiftZ - 1
    const jStep = shiftZ >= 0 ? 1 : -1
    for (let j = jStart; j !== jEnd; j += jStep) {
      const dstRow = j * n
      const srcRow = (j + shiftZ) * n
      if (shiftX > 0) {
        bytes.copyWithin(dstRow, srcRow + shiftX, srcRow + n)
        bytes.fill(128, dstRow + n - shiftX, dstRow + n)
      } else if (shiftX < 0) {
        const ax = -shiftX
        bytes.copyWithin(dstRow + ax, srcRow, srcRow + n - ax)
        bytes.fill(128, dstRow, dstRow + ax)
      } else {
        bytes.copyWithin(dstRow, srcRow, srcRow + n)
      }
    }
    if (shiftZ > 0) bytes.fill(128, (n - shiftZ) * n, n * n)
    else if (shiftZ < 0) bytes.fill(128, 0, -shiftZ * n)
    if (player.count || guests.count) {
      if (shiftZ > 0) replayStrip(0, n - shiftZ, n - 1, n - 1)
      else if (shiftZ < 0) replayStrip(0, 0, n - 1, -shiftZ - 1)
      if (shiftX !== 0) {
        const vTop = shiftZ < 0 ? -shiftZ : 0
        const vBottom = shiftZ > 0 ? n - 1 - shiftZ : n - 1
        if (shiftX > 0) replayStrip(n - shiftX, vTop, n - 1, vBottom)
        else replayStrip(0, vTop, -shiftX - 1, vBottom)
      }
    }
    texture.needsUpdate = true
  }
  function footfall([x, z], yaw, side) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    stamp({
      foot: true,
      x: x + c * 0.116 * side,
      z: z - s * 0.116 * side,
      dx: 0,
      dz: 0,
      c: Math.cos(yaw + side * 0.07),
      s: Math.sin(yaw + side * 0.07),
    })
  }
  let lastBladeX, lastBladeZ
  function carve(p, yaw, slip, edge, surface, skis = false) {
    if (!p) {
      lastX = undefined
      return
    }
    const cant = clamp(edge, -1, 1)
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const x = p[0] + c * cant * (skis ? 0.024 : 0.09)
    const z = p[1] - s * cant * (skis ? 0.024 : 0.09)
    const stance = skis ? 0.157 + 0.035 * Math.abs(cant) + 0.062 * Math.abs(Math.sin(slip)) : 0
    const bladeX = c * stance
    const bladeZ = -s * stance
    if (lastX !== undefined && skis === (lastBladeX !== undefined)) {
      const dx = x - lastX,
        dz = z - lastZ
      const d = dx * dx + dz * dz
      if (d < 0.073 ** 2) return
      if (d < 4.8 ** 2) {
        const cross = Math.sin(slip)
        const skid = clamp((Math.abs(cross) - 0.1) / 0.86)
        const bite = Math.abs(cant) * (1 - 0.71 * skid) * (0.8 + 0.2 * surface.grip)
        const loose = clamp(surface.powder * 0.82 + skid * 0.67 + surface.roughness * 0.18)
        const radius = Math.max(1.49 / scale, 0.131 - 0.071 * bite + 0.071 * surface.powder)
        const pressure = 69 + 29 * surface.powder + 21 * bite + 13 * skid
        // Trace each binding from its previous position. The outside ski
        // carries more load and digs deeper even as the two arcs change radii.
        for (let side = skis ? -1 : 0; side <= (skis ? 1 : 0); side += 2) {
          const a = side && side * lastBladeX,
            b = side && side * lastBladeZ
          const u = dx + side * bladeX - a,
            v = dz + side * bladeZ - b
          if (u * u + v * v < 1e-8) continue
          stamp({
            x: lastX + a,
            z: lastZ + b,
            dx: u,
            dz: v,
            radius: skis ? Math.max(1.32 / scale, 0.065 + 0.046 * loose - 0.013 * bite) : radius,
            pressure: pressure * (skis ? 1.03 - 0.31 * side * cant : 1.16),
            side: -cant * (1 - skid),
            sweep: cross * Math.cos(slip),
            skid,
            board: true,
            bite,
            loose,
          })
        }
      }
    }
    lastX = x
    lastZ = z
    lastBladeX = skis ? bladeX : undefined
    lastBladeZ = bladeZ
  }
  // Two contacts leave a crash trail. The jacket compresses a soft bed
  // and the displaced board sweeps the snow into a sharper broken lip.
  // Reuse the same marks and texture as normal turns, including on touch.
  function tumble([x, z], fall, surface) {
    if (!fall || fall.air || fall.age > fall.rise) {
      slide = undefined
      return
    }
    const { boardYaw, side, tilt, force } = fall
    const offset = side * 0.54 * tilt
    const bx = x + offset * Math.cos(boardYaw)
    const bz = z - offset * Math.sin(boardYaw)
    const prev = slide
    if (!prev || prev.fall !== fall) {
      slide = { x, z, bx, bz, fall }
      return
    }
    const dx = bx - prev.bx,
      dz = bz - prev.bz
    const distance = Math.hypot(dx, dz)
    if (distance < 0.065 && Math.hypot(x - prev.x, z - prev.z) < 0.065) return
    slide = { x, z, bx, bz, fall }
    if (distance > 4.8) return
    const loose = clamp(surface.powder + 0.45 * surface.roughness)
    if (tilt > 0.21)
      stamp({
        x: prev.x,
        z: prev.z,
        dx: x - prev.x,
        dz: z - prev.z,
        radius: 0.12 + tilt * (0.16 + loose * 0.077),
        pressure: (63 + loose * 25 + 23 * force) * tilt,
        side,
      })
    if (distance < 0.001) return
    const angle = boardYaw - Math.atan2(dx, dz)
    const cross = Math.sin(angle)
    stamp({
      x: prev.bx,
      z: prev.bz,
      dx,
      dz,
      radius: 0.096 + loose * 0.075,
      pressure: 54 + loose * 38 + force * 16,
      tumble: true,
      side: -side * Math.cos(angle),
      sweep: cross * Math.cos(angle),
      skid: Math.abs(cross),
      board: true,
      bite: tilt * surface.grip,
      loose: 0.65 + 0.35 * loose,
    })
  }
  function skier([x, z], [u, v], yaw, skis) {
    const dx = u - x,
      dz = v - z,
      d = dx * dx + dz * dz
    if (
      d < 0.00001 ||
      d > 9 ||
      Math.max(Math.abs(x - origin.value.x), Math.abs(z - origin.value.y)) > width * 0.5
    )
      return
    if (skis) {
      const a = Math.cos(yaw) * 0.157,
        b = -Math.sin(yaw) * 0.157
      stamp({ x: x + a, z: z + b, dx, dz, radius: 0.056, pressure: 60, side: 1 }, guests)
      stamp({ x: x - a, z: z - b, dx, dz, radius: 0.056, pressure: 60, side: -1 }, guests)
    } else stamp({ x, z, dx, dz, radius: 0.098, pressure: 56, side: 1 }, guests)
  }
  return { texture, origin, width, move, carve, tumble, footfall, skier }
}
