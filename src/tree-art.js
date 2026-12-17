import { random } from './random.js'

// Larch artwork is read back to build its mipmaps. Painting it in ordinary
// memory avoids waiting for the GPU while the game starts.
export function canvas(w, h, readable = false) {
  const c = typeof document === 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d', { willReadFrequently: readable })
  return c
}
function pen(ctx) {
  ctx.lineCap = 'round'
  return function line(x, y, u, v, width, color) {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(u, v)
    ctx.lineWidth = width
    ctx.strokeStyle = color
    ctx.stroke()
  }
}
// The painted stem follows the curve of the modelled limb behind it.
const stem = (f) => 99 + 25 * Math.sin(f * 2.48)

// Four boughs per species share an atlas. Each fan of needles grows out of
// a secondary branch, with powder settling on the upper side.
function sprig(seed, load) {
  const rng = random(seed),
    c = canvas(512, 256),
    ctx = c.getContext('2d')
  const line = pen(ctx)
  const needles = ['#0e2525', '#123129', '#1d4234', '#2d5742', '#547554']
  for (let i = 0; i < 24; i++) {
    const f = i / 24
    line(f * 488, stem(f), ((i + 1) / 24) * 488, stem((i + 1) / 24), 2 + (1 - f) * 10, '#583c2d')
  }
  const count = 43
  for (let j = 0; j < count; j++) {
    const f = (j + rng() * 0.6) / count,
      x = f * 467,
      y = stem(f)
    const scale = (1.2 - f * 0.83) * (0.72 + rng() * 0.48)
    const a = (48 + 54 * rng()) * scale
    const b = (rng() * 110 - 26) * scale
    const X = x + a,
      Y = y + b
    line(x, y, X, Y, 3.5 * scale, '#31322c')
    for (let k = 0; k < 14; k++) {
      const t = rng(),
        u = x + t * a,
        v = y + t * b
      const dx = (rng() * 33 + 15) * scale
      const dy = (rng() * 89 - 21) * scale
      const color = needles[Math.floor(rng() * needles.length)]
      line(u, v, u + dx, v + dy, 2.6, color)
      for (let n = 0; n < 13; n++) {
        const s = rng(),
          q = u + dx * s,
          r = v + dy * s
        const m = (1 - 0.62 * s) * scale
        const endX = q + (rng() * 28 - 5) * m,
          endY = r + (rng() * 45 - 15) * m
        line(q, r, endX, endY, 1.94, needles[Math.floor(rng() * needles.length)])
      }
    }
    if (rng() > load) continue
    for (let i = 0; i < 5; i++) {
      const t = rng() * 0.9
      const tx = x + t * a,
        ty = y + t * b
      const w = (6 + rng() * 16) * scale * 1.09
      const tint = ctx.createLinearGradient(tx, ty - w * 1.2, tx, ty + w * 0.8)
      tint.addColorStop(0, '#fffdf1')
      tint.addColorStop(0.56, '#cfdae9')
      tint.addColorStop(1, '#768bb4')
      line(tx, ty - 2, tx + w * 0.83, ty - 3 + b * 0.074, w * 1.75, tint)
      for (let n = 0; n < 9; n++) {
        const p = tx + rng() * w * 1.55,
          q = ty + rng() * w
        line(p, q, p + 2, q + rng() * 6, 1 + rng() * 3.2, tint)
      }
    }
  }
  return c
}

// Larch twigs hang from the limb in loose curves. Needles sit in small
// tufts along them, so light passes through a golden crown. Later in the
// winter only the knuckles, a few dry tufts and a line of frost are left.
const gold = ['#8f5b22', '#b87a2b', '#d09a40', '#e6bd6a']
const twigs = ['#58443a', '#6f5849', '#8b7260', '#a58f7c']
function larchSprig(seed, golden, load) {
  const rng = random(seed),
    c = canvas(512, 256, true),
    ctx = c.getContext('2d')
  const line = pen(ctx)
  const pick = (colors) => colors[Math.floor(rng() * colors.length)]
  function tuft(x, y, size) {
    const color = pick(gold)
    for (let i = 0, a = rng() * 6.28; i < 7; i++) {
      a += 0.6 + rng() * 0.6
      const reach = size * (0.7 + rng() * 0.6)
      line(x, y, x + Math.cos(a) * reach, y + Math.sin(a) * reach, 1.15, i % 3 ? color : pick(gold))
    }
  }
  function twig(x, y, angle, length, width, order) {
    const steps = Math.max(3, Math.round(length / 11))
    const step = length / steps
    const color = pick(twigs)
    const bend = (rng() - 0.28) * 0.15
    for (let i = 0; i < steps; i++) {
      const f = i / steps
      const u = x + Math.cos(angle) * step,
        v = y + Math.sin(angle) * step
      const w = width * (1 - 0.62 * f)
      line(x, y, u, v, w, color)
      if (golden) {
        if (rng() < 0.9) tuft(u, v, (5.4 + rng() * 4.4) * (1 - 0.3 * f))
        if (rng() < 0.5) tuft((x + u) / 2, (y + v) / 2, 4.2 + rng() * 3.4)
      } else {
        ctx.fillStyle = color
        ctx.fillRect(u - w * 0.8, v - w * 0.8, w * 1.6, w * 1.6)
        if (rng() < 0.05) tuft(u, v, 3.2 + rng() * 2)
      }
      // Frost settles where the twig runs flat enough to hold it.
      const flat = Math.abs(Math.cos(angle))
      if (rng() < load * flat) {
        const r = w * 0.7 + (golden ? 0.8 : 1.3)
        line(x, y - r * 0.75, u, v - r * 0.75, r * 1.5, '#b9c8df')
        line(x, y - r * 1.15, u, v - r * 1.15, r * 1.1, '#fbfaf5')
      }
      if (order && i && rng() < 0.76) {
        const side = rng() < 0.5 ? -1 : 1
        twig(u, v, angle + side * (0.5 + rng() * 0.5), length * (0.26 + rng() * 0.26), w * 0.66, order - 1)
      }
      angle += bend + (rng() - 0.5) * 0.24
      x = u
      y = v
    }
  }
  const count = golden ? 25 : 36
  for (let i = 0; i < count; i++) {
    const f = (i + rng() * 0.7) / count
    const scale = 1.12 - f * 0.66
    // Two in three hang. The rest reach up and out towards the light.
    const angle = rng() < 0.66 ? 0.35 + rng() * 0.85 : -0.25 - rng() * 0.65
    twig(f * 452, stem(f), angle, (46 + rng() * 52) * scale, (golden ? 3.6 : 4.5) * scale, 1)
  }
  for (let i = 0; i < 24; i++) {
    const a = i / 24,
      b = (i + 1) / 24
    const w = (golden ? 2.4 : 3.4) + (1 - a) * (golden ? 6.4 : 8.6)
    line(a * 488, stem(a), b * 488, stem(b), w, i % 3 ? '#614a3c' : '#7a604e')
    if (rng() > load * 0.95) continue
    line(a * 488, stem(a) - w * 0.46, b * 488, stem(b) - w * 0.46, w * 0.78, '#b4c4dd')
    line(a * 488, stem(a) - w * 0.7, b * 488, stem(b) - w * 0.7, w * 0.6, '#fffdf6')
  }
  return c
}

// Thin twigs fade out of ordinary mipmaps, leaving a dark fringe and then a
// bare pole. Keep the same share of solid texels at every level and bleed
// the leaf colour under the cut-out. Rows run bottom to top, as GL reads them.
export function cutout(source, width, height, threshold) {
  const chain = []
  let w = width,
    h = height,
    texels = new Float32Array(w * h * 4),
    solid = 0
  for (let y = 0; y < h; y++) {
    let from = (h - 1 - y) * w * 4
    for (let to = y * w * 4, end = to + w * 4; to < end; to += 4, from += 4) {
      const a = source[from + 3] / 255
      if (!a) continue
      texels[to] = source[from] * a
      texels[to + 1] = source[from + 1] * a
      texels[to + 2] = source[from + 2] * a
      texels[to + 3] = a
      if (a > threshold) solid++
    }
  }
  const share = solid / (w * h)
  for (;;) {
    chain.push({ texels, w, h })
    if (w === 1 && h === 1) break
    const W = Math.max(1, w >> 1),
      H = Math.max(1, h >> 1)
    const half = new Float32Array(W * H * 4)
    const right = w > 1 ? 4 : 0,
      above = h > 1 ? w * 4 : 0
    for (let y = 0, to = 0; y < H; y++)
      for (let x = 0, i = y * 2 * w * 4; x < W; x++, to += 4, i += 8) {
        const b = i + right,
          c = i + above,
          d = c + right
        const a = texels[i + 3] + texels[b + 3] + texels[c + 3] + texels[d + 3]
        if (!a) continue
        half[to] = (texels[i] + texels[b] + texels[c] + texels[d]) / 4
        half[to + 1] = (texels[i + 1] + texels[b + 1] + texels[c + 1] + texels[d + 1]) / 4
        half[to + 2] = (texels[i + 2] + texels[b + 2] + texels[c + 2] + texels[d + 2]) / 4
        half[to + 3] = a / 4
      }
    texels = half
    w = W
    h = H
  }
  const levels = []
  let under
  for (let level = chain.length - 1; level >= 0; level--) {
    const { texels, w, h } = chain[level]
    let gain = 1
    if (level && share) {
      // Find the alpha that this share of the level exceeds.
      const histogram = new Uint32Array(257)
      for (let i = 3; i < texels.length; i += 4) histogram[Math.floor(texels[i] * 256)]++
      let cut = 257,
        above = 0
      while (cut > 1 && above < share * w * h) above += histogram[--cut]
      gain = Math.max(1, (threshold * 256) / cut)
    }
    const data = new Uint8Array(w * h * 4)
    for (let y = 0, i = 0; y < h; y++)
      for (let x = 0; x < w; x++, i += 4) {
        const a = texels[i + 3]
        if (a > 0.02) {
          data[i] = texels[i] / a
          data[i + 1] = texels[i + 1] / a
          data[i + 2] = texels[i + 2] / a
        } else if (under) {
          const k = (Math.min(under.width - 1, x >> 1) + Math.min(under.height - 1, y >> 1) * under.width) * 4
          data[i] = under.data[k]
          data[i + 1] = under.data[k + 1]
          data[i + 2] = under.data[k + 2]
        }
        data[i + 3] = Math.min(255, a * gain * 255)
      }
    under = { data, width: w, height: h }
    levels.unshift(under)
  }
  return levels
}
function foliage(c, threshold) {
  const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height)
  return cutout(data, c.width, c.height, threshold)
}

function distantTree(limbs, sprigs, bark, shade) {
  // Project the same bough layout onto two perpendicular faces. Back
  // branches draw first and darker to suggest depth through the canopy.
  const c = canvas(768, 640, !!shade),
    ctx = c.getContext('2d')
  for (let a = 0; a < 2; a++) {
    const x = a * 384 + 192
    const depth = (limb) => (a ? limb.u : limb.v)
    ctx.fillStyle = bark
    ctx.beginPath()
    ctx.moveTo(x, 16)
    ctx.lineTo(x - 10, 640)
    ctx.lineTo(x + 10, 640)
    ctx.fill()
    for (const b of [...limbs].sort((a, b) => depth(a) - depth(b))) {
      const side = a ? b.v : b.u
      const r = b.radius * 51.2
      ctx.save()
      ctx.translate(x, 640 - 51.2 * b.y)
      ctx.scale(Math.sign(side), 1)
      const run = r * (0.32 + 0.68 * Math.abs(side))
      const sag = (b.drop - 0.63 * b.lift) * 51.2
      ctx.rotate(Math.atan2(sag, run))
      ctx.drawImage(
        sprigs[b.index + (depth(b) < -0.2 ? 4 : 0)],
        0,
        -r * 0.231,
        Math.hypot(run, sag),
        r * 0.551,
      )
      ctx.restore()
    }
    if (shade) {
      // Match the shade inside the modelled crown, so a larch keeps its tone
      // when it changes to this card.
      ctx.globalCompositeOperation = 'source-atop'
      ctx.fillStyle = shade
      ctx.fillRect(x - 192, 0, 384, 640)
      ctx.globalCompositeOperation = 'source-over'
    }
  }
  return c
}
export function paintTree(species, limbs) {
  const golden = species === 'golden',
    larch = golden || species === 'bare',
    loaded = species === 'snowy'
  const atlas = canvas(512, 1024, larch),
    ctx = atlas.getContext('2d')
  const sprigs = [0.19, 0.48, 0.71, 0.92].map((load, i) => {
    const c = larch
      ? larchSprig((golden ? 202 : 618) + i, golden, load * (golden ? 0.34 : 0.72))
      : sprig((loaded ? 1092 : 941) + i, loaded ? 0.29 + 0.71 * load : load)
    ctx.drawImage(c, 0, i * 256)
    return c
  })
  sprigs.push(
    ...sprigs.map((sprig) => {
      const c = canvas(512, 256, larch),
        ctx = c.getContext('2d')
      ctx.drawImage(sprig, 0, 0)
      ctx.globalCompositeOperation = 'source-atop'
      ctx.fillStyle = larch ? '#2b1f2488' : '#0c1a32a1'
      ctx.fillRect(0, 0, 512, 256)
      return c
    }),
  )
  const [bark, shade] = golden ? ['#4a3226', '#4a260a24'] : larch ? ['#463b36', '#1f1a2238'] : ['#654534']
  const distant = distantTree(limbs, sprigs, bark, shade)
  for (const s of sprigs) s.width = s.height = 0
  if (larch) {
    const near = foliage(atlas, 0.29)
    const far = foliage(distant, 0.19)
    atlas.width = atlas.height = 0
    distant.width = distant.height = 0
    return { near, far }
  }
  return { near: atlas, far: distant }
}
