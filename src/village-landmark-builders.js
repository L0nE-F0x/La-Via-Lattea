import * as T from 'three/webgpu'
import { Batch, V, clamp, group, mesh, mix, random } from './geometry.js'
import { archStones, mortar, quoins, rect, rubbleWall, wall } from './stonework.js'
import { localToWorld } from './village-landmark-sites.js'
import { CraftBatch, GlowBatch, SignBatch } from './village-landmark-materials.js'

const SNOW = 0xf4f8ff
const ICE = 0xc5e1f8
const IRON = 0x262a31
const BRONZE = 0x8f6b40
const COPPER = 0x4c7166
const AMBER_DAY = 0xf8c878
const AMBER_GLOW = 0xffc666
const GLASS_DAY = 0x2e455c
const GLASS_WARM_DAY = 0x5c4738
const WARM_GLOW = 0xffbd63
const DIM_GLOW = 0x8d5724
const DARK_GLOW = 0x000000

const _bead = new T.IcosahedronGeometry(1, 1)
const _steamGeo = new T.PlaneGeometry(0.42, 0.42)
const _qAxis = V(0, 1, 0)

function createContext(place, surface) {
  const seed = 1301 + place.area * 997
  const wood = new CraftBatch(seed + 1)
  const rock = new CraftBatch(seed + 2)
  const snow = new CraftBatch(seed + 3)
  const stucco = new Batch()
  const metal = new Batch()
  const windows = new GlowBatch()
  const lanterns = new GlowBatch()
  const signs = new SignBatch()
  const rng = random(seed + 7)
  const lights = [] // [{ u, v, strength }] for night snow spill
  const clocks = [] // [{ x, y, z, r, yaw }]
  const steamSpots = [] // [{ x, y, z, scale }]

  const ground = (u, v) => {
    const [x, z] = localToWorld(place.p, place.yaw, u, v)
    return surface(x, z) - place.baseY
  }

  // Helper: sculpted snow drift cushion (matches facade.js lump aesthetic)
  function snowCap(x, y, z, w, h, d, tiltX = 0, tiltY = 0, tiltZ = 0) {
    snow.box(SNOW, x, y + h * 0.42, z, w, h * 0.84, d, tiltX, tiltY, tiltZ)
    const count = Math.max(2, Math.round(w / 0.72))
    for (let i = 0; i < count; i++) {
      const u = (count === 1 ? 0 : (i / (count - 1) - 0.5) * (w - 0.25)) + (rng() - 0.5) * 0.08
      const r = h * (0.48 + rng() * 0.26)
      snow.ball(SNOW, x + u, y + h * 0.74, z + (rng() - 0.5) * d * 0.25, (w / count) * 0.65, r, d * 0.48, tiltX, tiltY, tiltZ)
    }
  }

  function icicleRow(x0, x1, y, z, step = 0.24, prob = 0.56) {
    for (let x = x0; x <= x1; x += step) {
      if (rng() > prob) continue
      const len = 0.08 + rng() ** 2 * 0.28
      const r = 0.011 + rng() * 0.008
      snow.line(ICE, x, y, z, x, y - len * 0.5, z, r, r * 0.6, 5)
      snow.line(0xe2f2ff, x, y - len * 0.5, z, x, y - len, z, r * 0.6, 0.001, 5)
    }
  }

  // Recessed multi-pane alpine window with selective warm/dark occupancy
  function addWindow(x, y, z, w, h, {
    yaw = 0,
    frameCol = 0x5c3923,
    sillCol = 0x9b9286,
    shutterCol = null,
    lit = 1,
    muntins = 2,
    arched = false,
  } = {}) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const pt = (u, v, d) => [x + u * c + d * s, y + v, z - u * s + d * c]
    const dayGlass = lit > 0.6 ? GLASS_WARM_DAY : GLASS_DAY
    const glowCol = lit > 0.75 ? WARM_GLOW : lit > 0.25 ? DIM_GLOW : DARK_GLOW

    // Glass pane sits strictly proud of wall surface (+0.032 m) inside a deeper framed reveal (+0.06..+0.13 m)
    // so zero wall faces can ever z-fight or occlude illuminated night glass.
    windows.boxGlow(dayGlass, glowCol, ...pt(0, 0, 0.034), w - 0.08, h - 0.08, 0.022, 0, yaw)
    // Outer frame rails & stiles projecting forward to form an authentic recessed reveal
    for (const k of [-1, 1]) {
      wood.box(frameCol, ...pt(k * (w / 2 - 0.04), 0, 0.065), 0.09, h + 0.05, 0.14, 0, yaw)
      wood.box(frameCol, ...pt(0, k * (h / 2 - 0.04), 0.065), w + 0.06, 0.09, 0.14, 0, yaw)
    }
    // Muntins proud of glass
    wood.box(frameCol, ...pt(0, 0.08, 0.06), w - 0.06, 0.038, 0.048, 0, yaw)
    for (let m = 1; m < muntins; m++) {
      const u = -w / 2 + (w * m) / muntins
      wood.box(frameCol, ...pt(u, 0, 0.06), 0.038, h - 0.06, 0.048, 0, yaw)
    }
    if (arched) {
      for (let a = 0; a < 7; a++) {
        const th = (a / 6) * Math.PI
        const au = Math.cos(th) * (w * 0.48),
          av = h * 0.45 + Math.sin(th) * (w * 0.24)
        rock.box(sillCol, ...pt(au, av, 0.075), 0.14, 0.13, 0.15, 0, yaw, th - Math.PI / 2)
      }
    }
    // Stone/timber sill + winter snow strip
    rock.box(sillCol, ...pt(0, -h / 2 - 0.045, 0.11), w + 0.22, 0.095, 0.24, 0, yaw)
    snow.box(SNOW, ...pt(0, -h / 2 + 0.018, 0.13), w + 0.15, 0.055, 0.16, 0, yaw)
    // Optional plank shutters folded beside opening
    if (shutterCol !== null) {
      const sw = Math.min(0.46, w * 0.45)
      for (const k of [-1, 1]) {
        const su = k * (w / 2 + sw / 2 + 0.055)
        wood.box(shutterCol, ...pt(su, 0, 0.065), sw, h + 0.02, 0.048, 0, yaw)
        for (const ky of [-0.34, 0.34]) {
          metal.box(IRON, ...pt(su - k * sw * 0.15, ky * h, 0.095), sw * 0.65, 0.032, 0.016, 0, yaw)
        }
      }
    }
    if (lit > 0.35) {
      const [lu, lv] = [x + s * 1.1, z + c * 1.1]
      lights.push({ u: lu, v: lv, strength: lit * 0.55 })
    }
  }

  // Wrought-iron wall bracket lantern with luminous glass and snow cap
  function addWallLantern(x, y, z, yaw = 0, scale = 1) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const pt = (u, v, d) => [x + u * c + d * s, y + v, z - u * s + d * c]
    metal.box(IRON, ...pt(0, 0.12 * scale, 0.02), 0.065 * scale, 0.24 * scale, 0.03, 0, yaw)
    metal.line(IRON, ...pt(0, 0.2 * scale, 0.02), ...pt(0, 0.23 * scale, 0.26 * scale), 0.015 * scale)
    metal.line(IRON, ...pt(0, 0.23 * scale, 0.26 * scale), ...pt(0, 0.14 * scale, 0.26 * scale), 0.012 * scale)
    metal.line(IRON, ...pt(0, 0.09 * scale, 0.26 * scale), ...pt(0, 0.16 * scale, 0.26 * scale), 0.12 * scale, 0.025 * scale, 4)
    metal.line(IRON, ...pt(0, -0.14 * scale, 0.26 * scale), ...pt(0, -0.1 * scale, 0.26 * scale), 0.055 * scale, 0.08 * scale, 4)
    lanterns.lineGlow(AMBER_DAY, AMBER_GLOW, ...pt(0, -0.1 * scale, 0.26 * scale), ...pt(0, 0.09 * scale, 0.26 * scale), 0.068 * scale, 0.092 * scale, 4)
    snow.ball(SNOW, ...pt(0, 0.165 * scale, 0.26 * scale), 0.1 * scale, 0.045 * scale, 0.1 * scale)
    lights.push({ u: x + s * 0.45, v: z + c * 0.45, strength: 1.0 })
  }

  // Ground-anchored Alpine streetlamp post (for piazzas and French places)
  function addLampPost(u, v, height = 3.35, postCol = IRON, doubleHead = false) {
    const gy = ground(u, v)
    rock.line(0x7c7870, u, gy - 0.35, v, u, gy + 0.32, v, 0.17, 0.13, 8)
    metal.line(postCol, u, gy + 0.28, v, u, gy + height * 0.45, v, 0.085, 0.062, 10)
    metal.line(postCol, u, gy + height * 0.45, v, u, gy + height, v, 0.058, 0.042, 10)
    metal.line(postCol, u, gy + height * 0.45, v, u, gy + height * 0.49, v, 0.095, 0.095, 10)
    const offsets = doubleHead ? [-0.42, 0.42] : [0]
    for (const dx of offsets) {
      if (dx) {
        metal.line(postCol, u, gy + height - 0.12, v, u + dx, gy + height + 0.06, v, 0.024)
        metal.line(postCol, u + dx * 0.5, gy + height - 0.28, v, u + dx, gy + height - 0.02, v, 0.016)
      }
      const lx = u + dx,
        ly = gy + height + (dx ? 0.16 : 0.14)
      metal.line(postCol, lx, ly - 0.14, v, lx, ly - 0.09, v, 0.06, 0.11, 6)
      lanterns.lineGlow(AMBER_DAY, AMBER_GLOW, lx, ly - 0.09, v, lx, ly + 0.19, v, 0.095, 0.125, 6)
      metal.line(postCol, lx, ly + 0.19, v, lx, ly + 0.31, v, 0.155, 0.028, 6)
      snow.ball(SNOW, lx, ly + 0.28, v, 0.12, 0.055, 0.12)
    }
    lights.push({ u, v, strength: doubleHead ? 1.35 : 1.15 })
  }

  // Swagged festoon string of warm café bulbs between two points
  function addFestoon(ax, ay, az, bx, by, bz, bulbs = 7, sag = 0.24) {
    const segs = bulbs * 2
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs,
        t1 = (i + 1) / segs
      const p0 = [mix(ax, bx, t0), mix(ay, by, t0) - 4 * sag * t0 * (1 - t0), mix(az, bz, t0)]
      const p1 = [mix(ax, bx, t1), mix(ay, by, t1) - 4 * sag * t1 * (1 - t1), mix(az, bz, t1)]
      metal.line(IRON, ...p0, ...p1, 0.007, 0.007, 4)
      if (i % 2 === 1) {
        metal.line(IRON, p0[0], p0[1], p0[2], p0[0], p0[1] - 0.04, p0[2], 0.013, 0.013, 5)
        lanterns.ballGlow(0xffe19c, 0xffca66, p0[0], p0[1] - 0.068, p0[2], 0.032, 0.04, 0.032)
      }
    }
    lights.push({ u: (ax + bx) * 0.5, v: (az + bz) * 0.5, strength: 0.75 })
  }

  // Ground-fitted Alpine bench (each leg sampled cleanly into snow!)
  function addBench(u, v, width = 1.9, yaw = 0, woodCol = 0x8e5c36, legCol = IRON) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const pt = (lx, lz) => [u + lx * c + lz * s, v - lx * s + lz * c]
    const yL = ground(...pt(-width * 0.38, 0))
    const yR = ground(...pt(width * 0.38, 0))
    const seatY = Math.max(yL, yR) + 0.46
    for (const k of [-1, 1]) {
      const [lx, lz] = pt(k * width * 0.38, 0)
      const gy = ground(lx, lz)
      const h = seatY - gy + 0.22
      metal.box(legCol, lx, gy - 0.16 + h / 2, lz, 0.09, h, 0.44, 0, yaw)
      // Backrest stanchion
      const [bx, bz] = pt(k * width * 0.38, -0.22)
      metal.box(legCol, bx, seatY + 0.25, bz, 0.06, 0.54, 0.06, -0.15, yaw)
    }
    // Seat & backrest planks
    for (const dz of [-0.14, 0.0, 0.14]) {
      const [px, pz] = pt(0, dz)
      wood.box(woodCol, px, seatY + 0.03, pz, width, 0.055, 0.12, 0, yaw)
    }
    for (const dy of [0.24, 0.42]) {
      const [px, pz] = pt(0, -0.22 - dy * 0.14)
      wood.box(woodCol, px, seatY + dy, pz, width, 0.12, 0.045, -0.15, yaw)
    }
    // Light snow cap on top edge of backrest
    const [sx, sz] = pt(0, -0.28)
    snow.box(SNOW, sx, seatY + 0.5, sz, width * 0.92, 0.045, 0.08, 0, yaw)
  }

  // Wooden Alpine ski-rest rack loaded with colourful carved skis
  function addSkiRack(u, v, yaw = 0, count = 4) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const pt = (lx, lz) => [u + lx * c + lz * s, v - lx * s + lz * c]
    const w = 1.65
    const yL = ground(...pt(-w * 0.45, 0)),
      yR = ground(...pt(w * 0.45, 0))
    const topY = Math.max(yL, yR) + 0.92
    for (const k of [-1, 1]) {
      const [lx, lz] = pt(k * w * 0.45, 0)
      const gy = ground(lx, lz)
      const h = topY - gy + 0.24
      wood.box(0x6e4429, lx, gy - 0.18 + h / 2, lz, 0.11, h, 0.14, 0, yaw)
      wood.box(0x5b3721, lx, gy + 0.04, lz, 0.12, 0.09, 0.48, 0, yaw)
    }
    wood.box(0x8e5d38, u, topY - 0.04, v, w + 0.14, 0.095, 0.11, 0, yaw)
    snow.box(SNOW, u, topY + 0.04, v, w + 0.1, 0.055, 0.12, 0, yaw)
    const skiColors = [0xc93524, 0x1d68a6, 0xecb22e, 0x227d6b, 0xd85a26, 0x283a5e]
    for (let i = 0; i < count; i++) {
      const lx = (i - (count - 1) / 2) * 0.34
      const [sx, sz] = pt(lx, 0.2)
      const gy = ground(sx, sz)
      const col = skiColors[(i + place.area) % skiColors.length]
      const h = 1.56 + (i % 3) * 0.09
      for (const side of [-0.045, 0.045]) {
        const [kx, kz] = pt(lx + side, 0.18)
        metal.box(col, kx, gy + h * 0.48, kz, 0.072, h, 0.022, -0.18, yaw, (i % 2 ? 1 : -1) * 0.03)
        metal.box(IRON, kx, gy + h * 0.46, kz, 0.068, 0.16, 0.045, -0.18, yaw)
      }
    }
  }

  // Round Alpine / French bistro table with ceramic mugs
  function addBistroTable(u, v, topCol = 0xe8dfd0, legCol = IRON, stools = true) {
    const gy = ground(u, v)
    const h = 0.86
    metal.line(legCol, u, gy - 0.18, v, u, gy + h - 0.04, v, 0.038, 0.032, 8)
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3
      metal.line(legCol, u, gy + 0.12, v, u + Math.cos(a) * 0.32, gy - 0.06, v + Math.sin(a) * 0.32, 0.022, 0.016, 6)
    }
    metal.line(topCol, u, gy + h - 0.035, v, u, gy + h, v, 0.42, 0.43, 18)
    metal.line(BRONZE, u, gy + h - 0.042, v, u, gy + h + 0.002, v, 0.435, 0.435, 18)
    // Two warm ceramic mugs on top
    for (const [dx, dz, col] of [
      [-0.14, 0.08, 0xf6efe2],
      [0.13, -0.09, 0xa83428],
    ]) {
      metal.line(col, u + dx, gy + h, v + dz, u + dx, gy + h + 0.1, v + dz, 0.04, 0.046, 10)
    }
    if (stools) {
      for (const [dx, dz] of [
        [-0.64, 0.12],
        [0.64, -0.12],
      ]) {
        const sy = ground(u + dx, v + dz)
        metal.line(legCol, u + dx, sy - 0.14, v + dz, u + dx, sy + 0.52, v + dz, 0.028, 0.024, 8)
        wood.line(0x8a5733, u + dx, sy + 0.51, v + dz, u + dx, sy + 0.56, v + dz, 0.19, 0.19, 12)
      }
    }
  }

  // Standing wooden A-frame chalkboard menu
  function addChalkboard(u, v, yaw = 0) {
    const gy = ground(u, v)
    const key = place.lang === 'fr' ? 'chalk_fr' : 'chalk_it'
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    wood.box(0x5d3922, u, gy + 0.48, v, 0.68, 0.96, 0.07, -0.14, yaw)
    wood.box(0x4b2d1b, u - s * 0.22, gy + 0.46, v - c * 0.22, 0.64, 0.92, 0.05, 0.18, yaw)
    signs.panel(key, u + s * 0.055, gy + 0.54, v + c * 0.055, 0.58, 0.48, yaw, 0.35, -0.14)
  }

  // Evergreen alpine planter tub dusted with snow
  function addPlanter(u, v, r = 0.32, woodCol = 0x71472c) {
    const gy = ground(u, v)
    wood.line(woodCol, u, gy - 0.18, v, u, gy + 0.38, v, r * 0.85, r, 10)
    metal.line(IRON, u, gy + 0.12, v, u, gy + 0.15, v, r * 0.92, r * 0.93, 10)
    metal.line(IRON, u, gy + 0.31, v, u, gy + 0.34, v, r * 0.99, r * 1.0, 10)
    const greens = [0x214a32, 0x2c5c3d, 0x1a3c29]
    for (let i = 0; i < 3; i++) {
      const ry = gy + 0.36 + i * 0.2
      const rad = r * (1.28 - i * 0.26)
      metal.line(greens[i], u, ry, v, u, ry + 0.34, v, rad, rad * 0.18, 7)
      snow.ball(SNOW, u + (i - 1) * 0.07, ry + 0.22, v + (i % 2 ? 0.06 : -0.05), rad * 0.48, 0.08, rad * 0.45)
    }
  }

  // Regional outdoor café counter facing local +Z towards place.service
  function addCafeCounter(x, baseY, z, {
    width = 2.75,
    plinthCol = 0x8e867c,
    topCol = 0xa87143,
    backCol = 0x5c3923,
    awningCols = [0x9c2f27, 0xf3ead8],
    espressoCol = 0xb82d24,
    withAwning = true,
    withSteps = true,
  } = {}) {
    const counterH = 1.04
    const hatchTop = baseY + 2.38
    // Solid counter plinth & thick serving ledge
    rock.box(plinthCol, x, baseY + counterH * 0.48, z, width, counterH * 0.96, 0.62)
    wood.box(topCol, x, baseY + counterH, z + 0.06, width + 0.2, 0.085, 0.78)
    // Back timber shelving recess + warm glowing under-header bar
    wood.box(backCol, x, baseY + 1.68, z - 0.48, width, 1.38, 0.12)
    for (const sy of [1.46, 1.84]) {
      wood.box(topCol, x, baseY + sy, z - 0.34, width - 0.22, 0.04, 0.22)
      for (let i = 0; i < 8; i++) {
        const bx = x - width * 0.4 + (i * (width * 0.8)) / 7
        const bottleCol = [0x3d6639, 0x9b3124, 0xd8a040, 0xeee5d3, 0x3b5868][i % 5]
        metal.line(bottleCol, bx, baseY + sy + 0.02, z - 0.34, bx, baseY + sy + 0.18 + (i % 3) * 0.04, z - 0.34, 0.036, 0.028, 7)
      }
    }
    lanterns.boxGlow(0xffe1a4, 0xffc96d, x, hatchTop - 0.08, z - 0.1, width - 0.3, 0.045, 0.09)
    // Twin-group espresso machine + chrome tray + stacked porcelain cups
    const mx = x + width * 0.24
    const cy = baseY + counterH + 0.045
    metal.box(0xc4cbd3, mx, cy + 0.19, z - 0.06, 0.56, 0.28, 0.34)
    metal.box(espressoCol, mx, cy + 0.35, z - 0.06, 0.58, 0.08, 0.36)
    metal.box(IRON, mx, cy + 0.04, z - 0.03, 0.56, 0.08, 0.35)
    for (const s of [-0.14, 0.14]) {
      metal.line(0xf7f5ef, mx + s, cy + 0.08, z + 0.08, mx + s, cy + 0.15, z + 0.08, 0.032, 0.038, 8)
      metal.line(0xf7f5ef, mx + s * 0.7, cy + 0.39, z - 0.08, mx + s * 0.7, cy + 0.46, z - 0.08, 0.028, 0.034, 8)
    }
    lanterns.boxGlow(0xff6b35, 0xff5a22, mx - 0.2, cy + 0.24, z + 0.115, 0.035, 0.022, 0.01)
    // Copper mulled-wine / hot-chocolate urn + wicker pastry basket on left
    const ux = x - width * 0.26
    metal.line(0xb56436, ux, cy, z - 0.02, ux, cy + 0.34, z - 0.02, 0.14, 0.13, 12)
    metal.line(0xd78b4b, ux, cy + 0.34, z - 0.02, ux, cy + 0.41, z - 0.02, 0.145, 0.04, 12)
    metal.line(0x9a6434, x - 0.05, cy, z + 0.14, x - 0.05, cy + 0.08, z + 0.14, 0.18, 0.21, 12)
    for (let k = 0; k < 4; k++) {
      wood.ball(0xc9843b, x - 0.12 + k * 0.055, cy + 0.1, z + 0.14 + (k % 2 ? 0.03 : -0.02), 0.055, 0.04, 0.045)
    }
    // Local-language café menu board mounted clearly above counter / awning snow cap
    const menuY = withAwning ? hatchTop + 0.32 : hatchTop + 0.22
    wood.box(0x3a2417, x, menuY, z + 0.05, width * 0.88, 0.54, 0.09)
    signs.panel(`menu_${place.area}`, x, menuY, z + 0.11, width * 0.84, 0.48, 0, 0.94)
    // Striped canvas awning with snow cap sitting cleanly below the menu board
    if (withAwning) {
      const awY = hatchTop - 0.12
      const stripes = 7
      const sw = (width + 0.36) / stripes
      for (let i = 0; i < stripes; i++) {
        const sx = x - (width + 0.36) / 2 + (i + 0.5) * sw
        metal.box(awningCols[i % awningCols.length], sx, awY, z + 0.54, sw - 0.005, 0.055, 1.16, 0.26)
        metal.box(awningCols[i % awningCols.length], sx, awY - 0.22, z + 1.09, sw - 0.005, 0.19, 0.045)
      }
      for (const s of [-1, 1]) {
        metal.line(IRON, x + s * (width * 0.52), awY - 0.42, z + 0.06, x + s * (width * 0.52), awY - 0.14, z + 1.06, 0.022)
      }
      snowCap(x, awY + 0.04, z + 0.52, width + 0.28, 0.09, 1.04, 0.26)
      icicleRow(x - width * 0.5, x + width * 0.5, awY - 0.28, z + 1.11, 0.26, 0.55)
    }
    // Stepped stone treads connecting deck down to exact snow elevation in front of counter
    if (withSteps) {
      const frontY = ground(x, z + 1.05)
      const drop = baseY - frontY
      const steps = clamp(Math.ceil(Math.max(0.08, drop) / 0.19), 1, 4)
      for (let i = 1; i <= steps; i++) {
        const sy = baseY - (i * Math.max(0.14, drop)) / steps
        const sz = z + 0.44 + i * 0.28
        const h = Math.max(0.45, sy - (frontY - 0.55))
        rock.box(0x888178, x, sy - h / 2, sz, width + 0.36 + i * 0.12, h, 0.32)
        rock.box(0xbdb4a4, x, sy + 0.01, sz + 0.02, width + 0.4 + i * 0.12, 0.045, 0.34)
      }
    }
    steamSpots.push({ x: mx, y: cy + 0.52, z: z + 0.04, scale: 0.75 })
    lights.push({ u: x, v: z + 0.95, strength: 1.25 })
  }

  // Register a live animated Alpine clock face on the structure
  function addClock(x, y, z, radius = 0.52, yaw = 0) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const pt = (d) => [x + d * s, y, z + d * c]
    // Bronze / iron moulded clock bezel
    const q = new T.Quaternion().setFromEuler(new T.Euler(Math.PI / 2, yaw, 0, 'YXZ'))
    const ring = new T.CylinderGeometry(radius + 0.075, radius + 0.085, 0.13, 24)
    metal.add(ring, BRONZE, ...pt(0.02), 1, 1, 1, q)
    ring.dispose()
    signs.panel('clock', ...pt(0.095), radius * 1.96, radius * 1.96, yaw, 1.0)
    clocks.push({ x: pt(0.115)[0], y, z: pt(0.115)[2], r: radius, yaw })
    lights.push({ u: x + s * 0.8, v: z + c * 0.8, strength: 0.65 })
  }

  // Pitched alpine gable roof with snow blanket, fascia boards, purlins & icicles
  function addGableRoof(x, eaveY, z, w, d, ridgeRise, {
    roofCol = 0x585d66,
    fasciaCol = 0x694228,
    eaveX = 0.55,
    eaveZ = 0.55,
    useRock = true,
  } = {}) {
    const spanW = w + eaveX * 2
    const spanD = d + eaveZ * 2
    const halfD = spanD / 2
    const slopeLen = Math.hypot(halfD, ridgeRise)
    const pitch = Math.atan2(ridgeRise, halfD)
    const target = useRock ? rock : wood
    for (const s of [-1, 1]) {
      const cy = eaveY + ridgeRise * 0.5
      const cz = z + s * halfD * 0.5
      target.box(roofCol, x, cy, cz, spanW, 0.16, slopeLen + 0.08, s * pitch)
      // Thick winter snow blanket on roof slope
      snow.box(SNOW, x, cy + 0.15, cz, spanW + 0.08, 0.19, slopeLen + 0.14, s * pitch)
      // Fascia beam along front & rear eaves + mid-slope purlin running cleanly along X
      wood.box(fasciaCol, x, eaveY - 0.04, z + s * (halfD - 0.06), spanW + 0.06, 0.18, 0.08)
      wood.line(
        fasciaCol,
        x - spanW * 0.5 - 0.14,
        eaveY + ridgeRise * 0.48 - 0.14,
        z + s * halfD * 0.5,
        x + spanW * 0.5 + 0.14,
        eaveY + ridgeRise * 0.48 - 0.14,
        z + s * halfD * 0.5,
        0.085,
        0.085,
        8,
      )
      icicleRow(x - spanW * 0.46, x + spanW * 0.46, eaveY - 0.06, z + s * (halfD + 0.04), 0.28, 0.52)
    }
    // Central ridge purlin running cleanly along X beneath the roof crest
    wood.line(
      fasciaCol,
      x - spanW * 0.5 - 0.18,
      eaveY + ridgeRise - 0.16,
      z,
      x + spanW * 0.5 + 0.18,
      eaveY + ridgeRise - 0.16,
      z,
      0.1,
      0.1,
      8,
    )
    // Snow ridge cap
    snow.line(SNOW, x - spanW * 0.5, eaveY + ridgeRise + 0.21, z, x + spanW * 0.5, eaveY + ridgeRise + 0.21, z, 0.2, 0.2, 8)
    // Triangular gable infill panels on left and right ends
    for (const sx of [-1, 1]) {
      const gx = x + sx * (w / 2 - 0.04)
      for (let step = 0; step < 6; step++) {
        const f = (step + 0.5) / 6
        const bw = d * (1 - f)
        const by = eaveY + f * ridgeRise
        wood.box(fasciaCol, gx, by, z, 0.18, ridgeRise / 6 + 0.04, bw)
      }
    }
  }

  // Snow drifts tucked organically around building plinth corners
  function addPlinthDrifts(w, d) {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const u = sx * (w * 0.48),
          v = sz * (d * 0.48)
        const gy = ground(u, v)
        snow.ball(0xe8effc, u, gy + 0.05, v, 0.72, 0.28, 0.65)
      }
    }
  }

  return {
    place,
    wood,
    rock,
    snow,
    stucco,
    metal,
    windows,
    lanterns,
    signs,
    rng,
    lights,
    clocks,
    steamSpots,
    ground,
    snowCap,
    icicleRow,
    addWindow,
    addWallLantern,
    addLampPost,
    addFestoon,
    addBench,
    addSkiRack,
    addBistroTable,
    addChalkboard,
    addPlanter,
    addCafeCounter,
    addClock,
    addGableRoof,
    addPlinthDrifts,
  }
}

// ============================================================================
// 0. SESTRIERE — Piazza del Colle (1930s Rationalist Alpine Colonnade & Rotunda)
// ============================================================================
function buildSestriere(ctx) {
  const { place, wood, rock, snow, stucco, metal, lanterns, signs } = ctx
  const y0 = place.deckY
  const bot = place.plinthBottom

  // Dressed Valsusa gneiss podium + curved drum corner base
  rock.box(0x88847c, 0, (y0 + bot) / 2, -0.4, 8.75, y0 - bot, 4.35)
  rock.box(0xb5aea0, 0, y0 - 0.04, -0.4, 8.9, 0.14, 4.5)
  // Rubble facing strip on front & side podiums
  const frontW = wall([0, 0, 1.78], [1, 0, 0])
  rubbleWall(rock, frontW, [-4.3, 4.3], [bot + 0.2, y0 - 0.1], { size: 0.46, depth: 0.045 })

  // Main rationalist travertine-stucco colonnade wing (left & centre)
  stucco.box(0xebe0cd, -0.95, y0 + 1.85, -1.05, 6.4, 3.7, 2.75)
  // Rust-red Torre-Rossa fascia band & curved horizontal stringcourse
  stucco.box(0x9e3c28, -0.95, y0 + 3.45, -0.3, 6.65, 0.62, 4.4)
  stucco.box(0xf4ecdc, -0.95, y0 + 3.84, -0.3, 6.85, 0.22, 4.6)
  snow.box(SNOW, -0.95, y0 + 4.06, -0.3, 6.9, 0.24, 4.65)
  ctx.icicleRow(-4.2, 2.2, y0 + 3.74, 1.98, 0.28, 0.55)
  // Warm larch soffit under colonnade canopy
  wood.box(0x9a643b, -0.95, y0 + 3.16, 0.95, 6.4, 0.1, 1.75)
  // Three sleek rationalist granite-and-bronze colonnade columns framing the wide open café bay
  for (const cx of [-4.05, -2.15, 1.32]) {
    rock.line(0x8f8a80, cx, y0, 1.56, cx, y0 + 0.45, 1.56, 0.21, 0.18, 12)
    stucco.line(0xe8dcc8, cx, y0 + 0.45, 1.56, cx, y0 + 3.16, 1.56, 0.15, 0.15, 12)
    metal.line(BRONZE, cx, y0 + 3.06, 1.56, cx, y0 + 3.18, 1.56, 0.175, 0.175, 12)
  }

  // Signature cylindrical Belvedere Rotunda on the right corner (echoing Sestriere's towers!)
  const rx = 2.85,
    rz = -0.35,
    rr = 1.62
  rock.line(0x87837b, rx, bot, rz, rx, y0 + 0.2, rz, rr + 0.14, rr + 0.12, 24)
  stucco.line(0xefe4d2, rx, y0 + 0.2, rz, rx, y0 + 4.95, rz, rr, rr, 24)
  // Panoramic clerestory glazing ring around upper drum
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    const wx = rx + Math.sin(a) * (rr + 0.01)
    const wz = rz + Math.cos(a) * (rr + 0.01)
    ctx.addWindow(wx, y0 + 3.55, wz, 0.72, 1.05, {
      yaw: a,
      frameCol: 0x3b3530,
      sillCol: 0x9b948a,
      lit: i % 3 === 0 ? 0.3 : 1.05,
      muntins: 2,
    })
  }
  // Rust-red terracotta frieze + weathered copper dome cap + spire finial
  stucco.line(0x9e3c28, rx, y0 + 4.65, rz, rx, y0 + 5.18, rz, rr + 0.09, rr + 0.09, 24)
  metal.line(COPPER, rx, y0 + 5.18, rz, rx, y0 + 6.18, rz, rr + 0.14, 0.34, 24)
  snow.line(SNOW, rx, y0 + 5.34, rz, rx, y0 + 6.26, rz, rr + 0.12, 0.22, 24)
  metal.line(BRONZE, rx, y0 + 6.2, rz, rx, y0 + 7.05, rz, 0.055, 0.018, 8)
  metal.ball(BRONZE, rx, y0 + 7.08, rz, 0.11, 0.11, 0.11)
  // Illuminated brass resort clock on front of rotunda
  ctx.addClock(rx, y0 + 2.35, rz + rr + 0.02, 0.56, 0)

  // Main civic sign mounted on the colonnade frieze
  metal.box(0x3a2a24, -1.0, y0 + 3.48, 1.93, 4.36, 0.78, 0.08)
  signs.panel('sign_0', -1.0, y0 + 3.48, 1.99, 4.24, 0.72, 0, 0.95)

  // Back wall recessed windows behind colonnade
  ctx.addWindow(-2.8, y0 + 1.8, 0.33, 1.25, 1.45, { lit: 1.0, frameCol: 0x4b3526 })
  ctx.addWindow(-2.8, y0 + 1.8, -2.43, 1.25, 1.35, { yaw: Math.PI, lit: 0.45, frameCol: 0x4b3526 })
  ctx.addWindow(0.1, y0 + 1.8, -2.43, 1.35, 1.35, { yaw: Math.PI, lit: 0.9, frameCol: 0x4b3526 })

  // Outdoor Bar del Colle counter centred cleanly in the wide bay between columns (-2.15 .. +1.32)
  ctx.addCafeCounter(-0.42, y0, 1.12, {
    width: 2.75,
    plinthCol: 0x868078,
    topCol: 0xb17b4c,
    awningCols: [0x9e3c28, 0xf2e8d4],
    espressoCol: 0x9e2a20,
    withAwning: false,
  })
  ctx.addWallLantern(-3.95, y0 + 2.45, 1.7, 0, 1.05)
  ctx.addWallLantern(1.32, y0 + 2.45, 1.7, 0, 1.05)
  ctx.addFestoon(-3.95, y0 + 3.05, 1.62, 1.32, y0 + 3.05, 1.62, 7, 0.16)

  // Street furniture: curved-feel bench, ski rack, snow gauge, chalkboard, planter
  ctx.addBench(-2.8, 2.05, 2.0, 0.08, 0x9b683e, 0x3b3d42)
  ctx.addSkiRack(2.55, 2.0, -0.35, 4)
  ctx.addChalkboard(1.45, 2.25, -0.22)
  ctx.addPlanter(-4.1, 2.15, 0.34, 0x734a2e)
  // Alpine snow-depth measuring staff beside the rotunda
  const sgy = ctx.ground(4.2, 0.6)
  wood.line(0x7c5030, 4.2, sgy - 0.3, 0.6, 4.2, sgy + 2.25, 0.6, 0.045, 0.04, 8)
  for (let k = 0; k < 6; k++) {
    metal.box(k % 2 ? 0xf3f5f8 : 0x9e3c28, 4.2, sgy + 0.25 + k * 0.32, 0.64, 0.11, 0.31, 0.025)
  }
  ctx.addPlinthDrifts(8.8, 4.4)
}

// ============================================================================
// 1. BORGATA — Corte della Borgata (Piedmontese Stone Forno, Bell-Cote & Trough)
// ============================================================================
function buildBorgata(ctx) {
  const { place, wood, rock, snow, metal, signs } = ctx
  const y0 = place.deckY
  const bot = place.plinthBottom

  // Heavy dry-laid Piedmontese gneiss foundation & stepped stone walls:
  // Left bakehouse arch wing projects forward (z=+1.65), right bay recesses to z=+0.78 to shelter Osteria del Forno!
  const bx = -0.4,
    bw = 7.2,
    bd = 4.2
  rock.box(0x827a70, bx, (y0 + bot) / 2, -0.45, bw, y0 - bot, bd)
  // Rear full-width stone volume (z in [-2.55 .. +0.78])
  rock.box(0x827a70, bx, y0 + 1.76, -0.88, bw, 3.52, 3.32)
  // Projecting left bakehouse stone wing housing the semicircular voussoir arch (u in [-4.0 .. -0.75], z in [+0.78 .. +1.65])
  rock.box(0x827a70, -2.38, y0 + 1.76, 1.22, 3.25, 3.52, 0.88)
  const frontF = wall([-2.38, 0, 1.67], [1, 0, 0])
  rubbleWall(rock, frontF, [-1.5, 1.5], [bot + 0.15, y0 + 3.42], {
    size: 0.4,
    depth: 0.055,
    holes: [rect(0, y0 + 1.35, 2.0, 2.55)],
  })
  // Broad semicircular stone voussoir archway framing the hamlet alcove!
  archStones(rock, frontF, 0, y0, 1.85, 2.5, 0.45)
  // Right recessed masonry pier & timber lintel carrying the lauze roof over Osteria del Forno
  wood.box(0x694227, 2.95, y0 + 1.76, 1.52, 0.24, 3.52, 0.24)
  wood.box(0x694227, 1.1, y0 + 3.42, 1.52, 4.1, 0.24, 0.26)
  // Dressed granite corner quoins
  quoins(rock, -4.0, 1.65, y0 - 0.6, y0 + 3.42, -1, 1, 0.36)
  quoins(rock, -4.0, -2.55, y0 - 0.6, y0 + 3.42, -1, -1, 0.36)
  quoins(rock, 3.2, -2.55, y0 - 0.6, y0 + 3.42, 1, -1, 0.36)
  // Recessed dark arched doorway inside the stone arch
  wood.box(0x52311d, -2.38, y0 + 1.25, 1.48, 1.68, 2.38, 0.12)
  ctx.addWindow(-2.38, y0 + 1.55, 1.56, 0.86, 0.92, { lit: 1.05, frameCol: 0x432717, muntins: 2 })

  // Steep dark grey lauze-slate stone gable roof (authentic high-hamlet silhouette!)
  ctx.addGableRoof(bx, y0 + 3.52, -0.45, bw + 0.2, bd + 0.4, 2.15, {
    roofCol: 0x484e57,
    fasciaCol: 0x5c3c27,
    eaveX: 0.62,
    eaveZ: 0.72,
    useRock: true,
  })
  // Signature stone Bell-Cote (campaniletto) on the left ridge + hung bronze hamlet bell!
  const cx = bx - 2.35,
    cy = y0 + 5.46,
    cz = -0.45
  rock.box(0x8c857c, cx, cy + 0.35, cz, 1.45, 0.7, 0.52)
  for (const s of [-0.52, 0.52]) rock.box(0x888076, cx + s, cy + 1.15, cz, 0.38, 1.0, 0.46)
  rock.box(0x7c756c, cx, cy + 1.8, cz, 1.56, 0.34, 0.58)
  snow.box(SNOW, cx, cy + 2.04, cz, 1.5, 0.16, 0.54)
  metal.line(IRON, cx - 0.4, cy + 1.45, cz, cx + 0.4, cy + 1.45, cz, 0.03)
  metal.line(BRONZE, cx, cy + 1.0, cz, cx, cy + 1.44, cz, 0.24, 0.11, 12)
  metal.ball(IRON, cx, cy + 0.97, cz, 0.06, 0.06, 0.06)

  // Projecting stone bakehouse oven chimney with gentle woodsmoke!
  const fx = bx + 2.65,
    fz = -1.75
  rock.box(0x7e776e, fx, y0 + 4.72, fz, 1.05, 3.85, 1.05)
  rock.box(0x525760, fx, y0 + 6.72, fz, 1.28, 0.14, 1.28)
  snow.box(SNOW, fx, y0 + 6.86, fz, 1.22, 0.15, 1.22)
  ctx.steamSpots.push({ x: fx, y: y0 + 7.02, z: fz, scale: 1.45 })

  // Regional weathered-slate fascia signboard mounted cleanly on the raised front eave fascia clear of Osteria del Forno
  wood.box(0x462d1f, bx - 0.15, y0 + 3.44, 2.58, 4.15, 0.7, 0.1)
  signs.panel('sign_1', bx - 0.15, y0 + 3.44, 2.65, 4.02, 0.63, 0, 0.95)

  // Deep-set timber-shuttered hamlet windows on sides and back
  ctx.addWindow(bx + 1.8, y0 + 1.9, -2.56, 1.1, 1.15, { yaw: Math.PI, lit: 0.85, shutterCol: 0x5c3721 })
  ctx.addWindow(bx - 1.5, y0 + 1.9, -2.56, 1.05, 1.15, { yaw: Math.PI, lit: 0.2, shutterCol: 0x5c3721 })
  ctx.addWindow(bx - bw / 2 - 0.02, y0 + 1.85, -0.45, 1.05, 1.15, { yaw: -Math.PI / 2, lit: 0.9, shutterCol: 0x5c3721 })

  // Outdoor Osteria del Forno counter cleanly framed in the sheltered right bay
  ctx.addCafeCounter(0.95, y0, 1.35, {
    width: 2.55,
    plinthCol: 0x7e766b,
    topCol: 0x9b683b,
    awningCols: [0x6e3523, 0xe8d9be],
    espressoCol: 0x7d291c,
    withAwning: true,
  })
  ctx.addWallLantern(bx - 3.0, y0 + 2.35, 1.72, 0, 1.0)
  ctx.addWallLantern(bx + 2.45, y0 + 2.35, 1.72, 0, 1.0)

  // Signature hewn-granite Borgata village water trough (fontana) at [3.35, 1.35]
  const tx = 3.35,
    tz = 1.35,
    tgy = ctx.ground(tx, tz)
  rock.box(0x888177, tx, tgy + 0.15, tz, 1.48, 0.86, 1.28)
  rock.box(0xa59d90, tx, tgy + 0.62, tz, 1.54, 0.1, 1.34)
  metal.box(0x284359, tx, tgy + 0.59, tz, 1.22, 0.06, 1.02)
  // Upright stone spout column + iron spout + winter icicle
  rock.box(0x7c756c, tx + 0.56, tgy + 1.05, tz - 0.42, 0.34, 1.45, 0.34)
  snow.ball(SNOW, tx + 0.56, tgy + 1.82, tz - 0.42, 0.2, 0.09, 0.2)
  metal.line(IRON, tx + 0.42, tgy + 1.18, tz - 0.26, tx + 0.18, tgy + 1.12, tz - 0.05, 0.024)
  snow.line(ICE, tx + 0.18, tgy + 1.11, tz - 0.05, tx + 0.18, tgy + 0.64, tz - 0.05, 0.025, 0.008, 6)

  // Stacked split birch/larch firewood & rustic bench
  const lgy = ctx.ground(-3.1, 1.92)
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      wood.line(col % 2 ? 0x996b42 : 0x7a4f2f, -3.55 + col * 0.18, lgy + 0.08 + row * 0.15, 1.76, -3.55 + col * 0.18, lgy + 0.08 + row * 0.15, 2.08, 0.068, 0.065, 6)
    }
  }
  ctx.addBench(-2.35, 2.25, 1.85, 0.1, 0x7e5030, 0x5c3b24)
  ctx.addChalkboard(2.2, 2.15, -0.25)
  ctx.addPlinthDrifts(8.4, 4.4)
}

// ============================================================================
// 2. PRAGELATO — Portico di Pattemouche (Val Chisone Timber Loggia & Cupola)
// ============================================================================
function buildPragelato(ctx) {
  const { place, wood, rock, snow, stucco, metal, signs } = ctx
  const y0 = place.deckY
  const bot = place.plinthBottom

  // Chisone river-stone dwarf plinth & broad timber veranda floor
  rock.box(0x88857f, 0, (y0 + bot) / 2, -0.35, 8.75, y0 - bot, 4.55)
  wood.box(0x8e5d38, 0, y0 + 0.02, -0.35, 8.85, 0.12, 4.65)
  // Rear enclosed chalet volume (timber lower, Occitan lime-washed upper)
  wood.box(0x7c4c2b, 0, y0 + 1.65, -1.25, 8.3, 3.25, 2.55)
  stucco.box(0xf0e4cf, 0, y0 + 2.45, -1.25, 8.36, 1.62, 2.6)
  // Vertical larch batten detailing along side walls
  for (let i = -10; i <= 10; i++) {
    wood.box(i % 2 ? 0x926037 : 0x7c4e2b, i * 0.39, y0 + 0.9, 0.05, 0.16, 1.68, 0.06)
  }
  // Twin-bay carved timber veranda loggia with diagonal knee-braces
  for (const px of [-4.05, -1.6, 1.6, 4.05]) {
    rock.box(0x7e7a72, px, y0 + 0.25, 1.72, 0.32, 0.5, 0.32)
    wood.box(0x85532f, px, y0 + 1.7, 1.72, 0.22, 3.05, 0.22)
    for (const s of [-1, 1]) {
      wood.box(0x714424, px + s * 0.34, y0 + 2.86, 1.72, 0.66, 0.13, 0.14, 0, 0, s * 0.68)
    }
    wood.box(0x714424, px, y0 + 2.86, 1.38, 0.14, 0.13, 0.66, 0.68, 0, 0)
  }
  wood.box(0x6d4223, 0, y0 + 3.22, 1.72, 8.65, 0.24, 0.24)
  // Low stone-and-timber balustrade on side bays leaving centre wide open for counter
  for (const sx of [-1, 1]) {
    wood.box(0x8a5833, sx * 2.82, y0 + 0.96, 1.72, 2.35, 0.1, 0.16)
    snow.box(SNOW, sx * 2.82, y0 + 1.04, 1.72, 2.32, 0.07, 0.18)
    for (let k = -4; k <= 4; k++) {
      wood.box(0x7a4c2a, sx * 2.82 + k * 0.24, y0 + 0.5, 1.72, 0.07, 0.85, 0.07)
    }
  }

  // Broad overhanging split-shingle Val Chisone gable roof
  ctx.addGableRoof(0, y0 + 3.28, -0.35, 8.75, 4.85, 2.15, {
    roofCol: 0x62452f,
    fasciaCol: 0x7d4f2d,
    eaveX: 0.65,
    eaveZ: 0.68,
    useRock: false,
  })
  // Signature louvred wooden ridge cupola + weathervane + resort clock!
  const cy = y0 + 5.42
  wood.box(0x7d4f2d, 0, cy + 0.58, -0.35, 1.52, 1.2, 1.52)
  for (const s of [-0.45, 0, 0.45]) {
    wood.box(0x472d1c, 0, cy + 0.45 + s * 0.55, 0.43, 0.92, 0.11, 0.06)
  }
  metal.line(0x2a4a3c, 0, cy + 1.18, -0.35, 0, cy + 2.15, -0.35, 1.12, 0.08, 4)
  snow.line(SNOW, 0, cy + 1.32, -0.35, 0, cy + 2.24, -0.35, 1.06, 0.06, 4)
  metal.line(IRON, 0, cy + 2.15, -0.35, 0, cy + 2.75, -0.35, 0.028, 0.015, 6)
  metal.box(0xd7a84f, 0.18, cy + 2.6, -0.35, 0.56, 0.12, 0.025)
  ctx.addClock(0, y0 + 4.32, 2.1, 0.48, 0)

  // Forest-green regional fascia signboard mounted proudly on the front veranda eave fascia
  wood.box(0x3a2518, 0, y0 + 3.06, 2.82, 4.35, 0.72, 0.1)
  signs.panel('sign_2', 0, y0 + 3.06, 2.89, 4.22, 0.66, 0, 0.96)

  // Shuttered forest-green alpine windows
  ctx.addWindow(-2.85, y0 + 1.95, 0.06, 1.2, 1.25, { lit: 1.05, shutterCol: 0x244738 })
  ctx.addWindow(2.85, y0 + 1.95, 0.06, 1.2, 1.25, { lit: 0.65, shutterCol: 0x244738 })
  ctx.addWindow(-2.2, y0 + 2.0, -2.56, 1.2, 1.2, { yaw: Math.PI, lit: 0.9, shutterCol: 0x244738 })
  ctx.addWindow(2.2, y0 + 2.0, -2.56, 1.2, 1.2, { yaw: Math.PI, lit: 0.25, shutterCol: 0x244738 })

  // Outdoor Baita del Fondo counter centred under the sheltered veranda
  ctx.addCafeCounter(0, y0, 1.22, {
    width: 2.7,
    plinthCol: 0x868178,
    topCol: 0xa97240,
    awningCols: [0x244738, 0xf2e8d2],
    espressoCol: 0x23523f,
    withAwning: false,
  })
  ctx.addFestoon(-3.95, y0 + 2.98, 1.72, 3.95, y0 + 2.98, 1.72, 9, 0.2)
  ctx.addWallLantern(-3.95, y0 + 2.25, 1.85, 0, 1.0)
  ctx.addWallLantern(3.95, y0 + 2.25, 1.85, 0, 1.0)

  // Carved larch Nordic ski rack + bench + valley planters
  ctx.addSkiRack(-3.45, 2.2, 0.12, 5)
  ctx.addBench(3.15, 2.32, 1.85, -0.15, 0x8a5832, 0x5e3c23)
  ctx.addPlanter(-1.75, 2.15, 0.3, 0x6c4327)
  ctx.addPlanter(1.75, 2.15, 0.3, 0x6c4327)
  ctx.addPlinthDrifts(8.8, 4.6)
}

// ============================================================================
// 3. SAUZE D'OULX — Belvedere Clotes (Sun-Ochre Terraced Portico & Aperitivo Deck)
// ============================================================================
function buildSauze(ctx) {
  const { place, wood, rock, snow, stucco, metal, signs } = ctx
  const y0 = place.deckY
  const bot = place.plinthBottom

  // High stepped Piedmontese retaining wall tailored to Sauze's lively hillside!
  rock.box(0x887f74, 0, (y0 + bot) / 2, -0.3, 8.55, y0 - bot, 4.35)
  const retWall = wall([0, 0, 1.88], [1, 0, 0])
  rubbleWall(rock, retWall, [-4.2, 4.2], [bot + 0.15, y0 - 0.05], { size: 0.42, depth: 0.05 })
  // Warm cedar sun-deck planking + dressed stone edge coping
  wood.box(0xa16a3d, 0, y0 + 0.03, -0.25, 8.72, 0.1, 4.5)

  // Warm sun-ochre Piedmontese stucco main volume + apricot upper storey
  stucco.box(0xe2a86e, 0, y0 + 2.15, -1.25, 8.2, 4.3, 2.35)
  stucco.box(0xf3dfc0, 0, y0 + 2.25, -0.05, 8.32, 0.24, 0.22)
  // Triple arched ground-floor arcade recesses on front wall
  for (const ax of [-2.55, 0, 2.55]) {
    stucco.box(0xbf7d46, ax, y0 + 1.35, -0.08, 1.92, 2.45, 0.16)
    const archF = wall([ax, 0, -0.04], [1, 0, 0])
    archStones(rock, archF, 0, y0, 1.65, 2.25, 0.25)
  }
  // Upper-floor wrought-iron cantilevered Juliette balconies + lit French doors!
  for (const bx of [-2.55, 0, 2.55]) {
    ctx.addWindow(bx, y0 + 3.25, -0.05, 1.22, 1.55, {
      lit: bx === 0 ? 1.15 : bx < 0 ? 0.9 : 0.45,
      frameCol: 0x623923,
      shutterCol: 0x8c292b,
    })
    // Balconette deck + scrolled wrought-iron balustrade
    rock.box(0xb5aa9b, bx, y0 + 2.44, 0.34, 1.82, 0.12, 0.72)
    metal.box(IRON, bx, y0 + 3.28, 0.66, 1.82, 0.055, 0.055)
    for (let k = -4; k <= 4; k++) {
      metal.box(IRON, bx + k * 0.2, y0 + 2.86, 0.66, 0.032, 0.82, 0.032)
    }
    snow.box(SNOW, bx, y0 + 3.33, 0.66, 1.8, 0.055, 0.08)
  }
  // Terracotta-trimmed low-pitched Piedmontese roof with heavy snow cornice
  ctx.addGableRoof(0, y0 + 4.32, -1.25, 8.35, 2.6, 1.32, {
    roofCol: 0x8c442d,
    fasciaCol: 0x6b3f27,
    eaveX: 0.55,
    eaveZ: 0.58,
    useRock: false,
  })
  // Sun-pergola cantilevered over the front aperitivo terrace
  for (const px of [-3.95, -1.45, 1.45, 3.95]) {
    wood.box(0x7c4b2a, px, y0 + 1.48, 1.68, 0.17, 2.96, 0.17)
    metal.box(IRON, px, y0 + 0.16, 1.68, 0.22, 0.32, 0.22)
  }
  wood.box(0x6d3f22, 0, y0 + 2.98, 1.68, 8.35, 0.18, 0.18)
  for (let i = -5; i <= 5; i++) {
    wood.box(0x8c5733, i * 0.76, y0 + 3.06, 0.85, 0.09, 0.12, 2.02, 0.14)
  }
  // Burgundy & cream striped retractable sun-awning + festive string lights sitting cleanly above pitched rafters
  for (let i = 0; i < 10; i++) {
    const sx = -3.75 + (i + 0.5) * 0.75
    metal.box(i % 2 ? 0xf5ebd6 : 0x8c292b, sx, y0 + 3.22, 0.92, 0.74, 0.05, 1.75, 0.14)
  }
  ctx.snowCap(0, y0 + 3.29, 0.9, 7.6, 0.12, 1.65, 0.14)
  ctx.addFestoon(-3.9, y0 + 2.86, 1.68, 3.9, y0 + 2.86, 1.68, 11, 0.22)

  // Main Belvedere Clotes fascia sign mounted on pergola front
  wood.box(0x4c1d1f, 0, y0 + 3.12, 1.82, 4.2, 0.72, 0.09)
  signs.panel('sign_3', 0, y0 + 3.12, 1.89, 4.08, 0.66, 0, 0.96)

  // Outdoor Terrazza del Sole aperitivo & espresso bar
  ctx.addCafeCounter(-0.1, y0, 1.15, {
    width: 2.7,
    plinthCol: 0x918373,
    topCol: 0xb67f4c,
    espressoCol: 0x8c292b,
    withAwning: false,
  })
  ctx.addWallLantern(-3.88, y0 + 2.2, 1.78, 0, 1.0)
  ctx.addWallLantern(3.88, y0 + 2.2, 1.78, 0, 1.0)

  // Après-ski oak barrel table, stools, ski rack & chalkboard
  ctx.addBistroTable(3.15, 2.05, 0x9b6438, 0x5c3721, true)
  ctx.addSkiRack(-3.1, 2.1, 0.16, 4)
  ctx.addChalkboard(1.75, 2.12, -0.2)
  ctx.addPlinthDrifts(8.6, 4.4)
}

// ============================================================================
// 4. JOUVENCEAUX — Antica Fontana (Corbelled Larch Grangia & Hexagonal Fountain)
// ============================================================================
function buildJouvenceaux(ctx) {
  const { place, wood, rock, snow, stucco, metal, signs } = ctx
  const y0 = place.deckY
  const bot = place.plinthBottom

  // Left volume: traditional Upper-Susa stacked-larch Grangia with recessed stone ground porch!
  const gx = -1.05,
    gw = 6.1,
    gd = 4.2
  // Full stone foundation podium + recessed ground-floor stone wall (front at z=+0.72) under overhanging hayloft
  // Raised porch clearance (y0+2.92) keeps both the recessed counter and Ristoro della Grangia menu fully unobstructed!
  rock.box(0x7c766d, gx, (y0 + bot) / 2, -0.45, gw - 0.15, y0 - bot, gd - 0.15)
  rock.box(0x7c766d, gx, y0 + 1.44, -0.92, gw - 0.25, 2.88, 3.24)
  const gf = wall([gx, 0, 0.72], [1, 0, 0])
  rubbleWall(rock, gf, [-2.8, 2.8], [y0, y0 + 2.84], { size: 0.38, depth: 0.05 })
  // Heavy corner larch posts supporting the cantilevered upper hayloft porch
  for (const sx of [-1, 1]) {
    wood.box(0x6d4327, gx + sx * (gw / 2 - 0.22), y0 + 1.44, 1.56, 0.24, 2.88, 0.24)
  }
  // Corbelled heavy larch cantilever beams supporting overhanging upper hayloft gallery!
  wood.age = 0.72
  for (let i = -3; i <= 3; i++) {
    wood.line(0x6d4327, gx + i * 0.92, y0 + 2.94, -2.55, gx + i * 0.92, y0 + 2.94, 2.02, 0.11, 0.1, 8)
  }
  // Stacked horizontal chestnut-larch upper logwork (blockbau look!)
  for (let row = 0; row < 7; row++) {
    const ly = y0 + 3.16 + row * 0.23
    const hue = row % 2 ? 0x6f4328 : 0x825131
    wood.box(hue, gx, ly, -0.45, gw + 0.35, 0.21, gd + 0.32)
    // Protruding interlocking corner log notches
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        wood.box(0x5e3820, gx + sx * (gw / 2 + 0.24), ly, -0.45 + sz * (gd / 2 + 0.18), 0.3, 0.19, 0.3)
      }
    }
  }
  // Carved front wooden hayloft balcony rail & sunlit warm dormer windows
  wood.box(0x7c4d2d, gx, y0 + 3.74, 1.94, gw + 0.25, 0.12, 0.14)
  snow.box(SNOW, gx, y0 + 3.83, 1.94, gw + 0.2, 0.075, 0.16)
  for (let i = -11; i <= 11; i++) {
    wood.box(i % 2 ? 0x8b5734 : 0x6b4024, gx + i * 0.26, y0 + 3.38, 1.92, 0.11, 0.68, 0.06)
  }
  ctx.addWindow(gx - 1.45, y0 + 3.82, 1.82, 1.0, 0.96, { lit: 1.0, frameCol: 0x4b2c1a })
  ctx.addWindow(gx + 1.45, y0 + 3.82, 1.82, 1.0, 0.96, { lit: 0.35, frameCol: 0x4b2c1a })
  ctx.addWindow(gx, y0 + 3.82, -2.72, 1.25, 1.05, { yaw: Math.PI, lit: 0.85, frameCol: 0x4b2c1a })

  // Steep dark mountain-slate overhanging roof on the Grangia
  ctx.addGableRoof(gx, y0 + 4.66, -0.45, gw + 0.45, gd + 0.65, 2.05, {
    roofCol: 0x424852,
    fasciaCol: 0x5c3721,
    eaveX: 0.65,
    eaveZ: 0.72,
    useRock: true,
  })
  wood.box(0x472a18, gx, y0 + 4.46, 2.0, 3.9, 0.68, 0.09)
  signs.panel('sign_4', gx, y0 + 4.46, 2.07, 3.78, 0.62, 0, 0.9)

  // Warm recessed stone-wall window beside the left bench + open Ristoro della Grangia counter
  ctx.addWindow(gx - 2.0, y0 + 1.68, 0.74, 0.92, 1.05, { lit: 0.95, frameCol: 0x4b2c1a })
  ctx.addCafeCounter(-0.35, y0, 1.28, {
    width: 2.6,
    plinthCol: 0x7c746a,
    topCol: 0x9b6437,
    espressoCol: 0x7c2d1f,
    withAwning: false,
  })
  ctx.addWallLantern(gx - 2.65, y0 + 2.25, 1.72, 0, 1.0)
  ctx.addWallLantern(gx + 2.45, y0 + 2.25, 1.72, 0, 1.0)

  // Signature Right Monument: Covered Hexagonal Village Wash-House Fountain (Fontana Coperta)
  const fx = 3.05,
    fz = 0.45
  const fgy = ctx.ground(fx, fz)
  // Stepped octagonal granite plinth & water basin
  rock.line(0x888177, fx, fgy - 0.65, fz, fx, fgy + 0.18, fz, 1.28, 1.22, 8)
  rock.line(0x9a9285, fx, fgy + 0.18, fz, fx, fgy + 0.88, fz, 1.06, 1.02, 8)
  metal.line(0x27465c, fx, fgy + 0.84, fz, fx, fgy + 0.87, fz, 0.86, 0.86, 8)
  // Central stone spout column with twin forged-iron spouts & icicles
  rock.line(0x7c766d, fx, fgy + 0.2, fz, fx, fgy + 1.95, fz, 0.24, 0.19, 8)
  for (const s of [-1, 1]) {
    metal.line(IRON, fx, fgy + 1.48, fz, fx + s * 0.46, fgy + 1.4, fz, 0.025)
    snow.line(ICE, fx + s * 0.44, fgy + 1.38, fz, fx + s * 0.44, fgy + 0.9, fz, 0.025, 0.008, 5)
  }
  // Four corner larch posts carrying a steep shingled hexagonal pyramid canopy!
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4
    const px = fx + Math.cos(a) * 1.02,
      pz = fz + Math.sin(a) * 1.02
    const py = ctx.ground(px, pz)
    wood.box(0x6e4327, px, (py - 0.2 + fgy + 2.75) / 2, pz, 0.16, fgy + 2.95 - py, 0.16)
  }
  wood.line(0x633c23, fx, fgy + 2.68, fz, fx, fgy + 4.18, fz, 1.56, 0.1, 6)
  snow.line(SNOW, fx, fgy + 2.86, fz, fx, fgy + 4.28, fz, 1.52, 0.08, 6)
  metal.line(IRON, fx, fgy + 4.24, fz, fx, fgy + 4.68, fz, 0.028, 0.012, 6)
  ctx.addWallLantern(fx, fgy + 2.28, fz + 0.96, 0, 0.92)

  ctx.addBench(-3.2, 2.02, 1.75, 0.16, 0x764729, 0x56341e)
  ctx.addChalkboard(1.35, 2.15, -0.22)
  ctx.addPlinthDrifts(8.6, 4.4)
}

// ============================================================================
// 5. SANSICARIO — Terrazza Sole (1970s Cantilevered Monopitch Timber & Concrete)
// ============================================================================
function buildSansicario(ctx) {
  const { place, wood, rock, snow, stucco, metal, lanterns, signs } = ctx
  const y0 = place.deckY
  const bot = place.plinthBottom

  // Bold board-formed concrete stepped podium
  const px = -0.55,
    pw = 7.2,
    pd = 4.0
  stucco.box(0xb2aea6, px, (y0 + bot) / 2, -0.25, pw, y0 - bot, pd)
  stucco.box(0xc7c2b9, px, y0 - 0.03, -0.25, pw + 0.18, 0.12, pd + 0.18)

  // Iconic 1970s Sansicario angled concrete wing-fins & sweeping monopitch shed roof!
  for (const sx of [-1, 1]) {
    const fx = px + sx * (pw * 0.46)
    stucco.box(0xb6b2a9, fx, y0 + 2.25, -0.35, 0.44, 4.5, 3.85)
    // Dramatic diagonal forward concrete strut
    stucco.box(0xa5a098, fx, y0 + 2.35, 1.58, 0.36, 4.15, 0.48, -0.22)
  }
  // Warm vertical golden-cedar slatted rear pavilion core
  wood.age = 0.22
  stucco.box(0x3a3f46, px, y0 + 1.9, -1.05, pw - 0.6, 3.8, 2.1)
  for (let i = -14; i <= 14; i++) {
    wood.box(i % 2 ? 0xc28445 : 0xb3763a, px + i * 0.23, y0 + 1.85, 0.04, 0.14, 3.6, 0.08)
  }
  // Wraparound floor-to-ceiling clerestory ribbon glazing band
  ctx.addWindow(px - 1.95, y0 + 2.95, 0.1, 2.4, 1.15, { lit: 1.15, frameCol: 0x262c34, muntins: 3 })
  ctx.addWindow(px + 1.55, y0 + 2.95, 0.1, 2.4, 1.15, { lit: 0.95, frameCol: 0x262c34, muntins: 3 })
  ctx.addWindow(px, y0 + 2.75, -2.14, 4.6, 1.35, { yaw: Math.PI, lit: 0.75, frameCol: 0x262c34, muntins: 4 })

  // Sweeping single-slope cantilevered monopitch roof (high at front, raked back!)
  const roofPitch = -0.26
  metal.box(0x2d333c, px, y0 + 4.35, 0.1, pw + 1.1, 0.24, pd + 1.45, roofPitch)
  wood.box(0xb97b3f, px, y0 + 4.18, 0.1, pw + 0.95, 0.1, pd + 1.32, roofPitch)
  // Signature 1970s alpine-orange racing stripe fascia along high front lip!
  metal.box(0xd95826, px, y0 + 4.92, 2.66, pw + 1.14, 0.34, 0.12)
  snow.box(SNOW, px, y0 + 4.56, 0.06, pw + 1.16, 0.22, pd + 1.48, roofPitch)
  ctx.icicleRow(px - pw * 0.5, px + pw * 0.5, y0 + 4.74, 2.7, 0.32, 0.45)

  // Recessed linear warm architectural soffit light strip
  lanterns.boxGlow(0xffe1a0, 0xffc663, px, y0 + 4.52, 1.75, pw - 0.8, 0.06, 0.12)

  // Modernist bold fascia sign mounted cleanly on cantilevered beam
  metal.box(0x232931, px - 0.2, y0 + 3.92, 2.15, 4.3, 0.76, 0.1)
  signs.panel('sign_5', px - 0.2, y0 + 3.92, 2.22, 4.18, 0.68, 0, 0.96)

  // Sleek Chiosco Moderno ski-in espresso counter
  ctx.addCafeCounter(-0.35, y0, 1.25, {
    width: 2.65,
    plinthCol: 0x9b9790,
    topCol: 0xc28445,
    espressoCol: 0xd95826,
    withAwning: false,
  })

  // Signature Right Monument: 1970s Architectural Concrete & Cedar Clock Monolith Totem!
  const mx = 3.65,
    mz = 0.65,
    mgy = ctx.ground(mx, mz)
  stucco.box(0xb4b0a8, mx, mgy + 2.05, mz, 1.12, 4.95, 0.86)
  metal.box(0xd95826, mx, mgy + 4.25, mz + 0.44, 1.16, 0.38, 0.06)
  wood.box(0xc08244, mx, mgy + 1.35, mz + 0.44, 0.84, 2.15, 0.06)
  snow.box(SNOW, mx, mgy + 4.6, mz, 1.18, 0.18, 0.92)
  ctx.addClock(mx, mgy + 3.25, mz + 0.44, 0.48, 0)
  lanterns.boxGlow(0xffe09c, 0xffbe59, mx, mgy + 4.48, mz + 0.45, 0.9, 0.05, 0.05)

  // Minimalist cantilevered bench, geometric ski rack & angular planter
  ctx.addBench(-2.9, 2.12, 1.9, 0.06, 0xc28445, 0x2e343d)
  ctx.addSkiRack(2.15, 2.05, -0.18, 4)
  ctx.addPlanter(-4.15, 1.95, 0.32, 0x8f8a82)
  ctx.addPlinthDrifts(8.4, 4.2)
}

// ============================================================================
// 6. CESANA TORINESE — Arco della Dora (Piedmontese Civic Clock Archway & Loggia)
// ============================================================================
function buildCesana(ctx) {
  const { place, wood, rock, snow, stucco, metal, signs } = ctx
  const y0 = place.deckY
  const bot = place.plinthBottom

  // Valley ashlar stone base spanning the twin-wing civic portico
  rock.box(0x8e887f, 0, (y0 + bot) / 2, -0.25, 8.95, y0 - bot, 4.05)
  rock.box(0xbeb5a5, 0, y0 - 0.03, -0.25, 9.1, 0.12, 4.2)

  // Venetian-red Piedmontese lime stucco town wings flanking an open central archway loggia!
  stucco.box(0xb54e38, 0, y0 + 2.05, -1.05, 8.65, 4.1, 2.35)
  // Projecting left & right portico wings (leaving u in [-1.58 .. +1.58] open for Caffè del Ponte!)
  for (const sx of [-1, 1]) {
    stucco.box(0xb54e38, sx * 2.98, y0 + 2.05, 0.48, 2.68, 4.1, 0.72)
  }
  // Upper lintel across central archway loggia
  stucco.box(0xb54e38, 0, y0 + 3.55, 0.48, 3.35, 1.1, 0.72)
  // Cream travertine classical pilasters, cornice & quoins
  stucco.box(0xeee2cd, 0, y0 + 4.12, -0.65, 8.95, 0.28, 3.35)
  stucco.box(0xeee2cd, 0, y0 + 2.08, 0.85, 8.85, 0.16, 0.16)
  for (const px of [-4.22, -1.78, 1.78, 4.22]) {
    stucco.box(0xebe0cb, px, y0 + 2.05, 0.86, 0.44, 4.05, 0.22)
    rock.box(0x9a9387, px, y0 + 0.45, 0.88, 0.52, 0.9, 0.28)
  }

  // Signature Central Stepped Civic Pediment & Tall Clock Archway (Arco della Dora)!
  stucco.box(0xc05841, 0, y0 + 5.15, -0.45, 3.95, 2.1, 3.25)
  stucco.box(0xf0e4cf, 0, y0 + 6.22, -0.42, 4.25, 0.26, 3.48)
  // Triangular classical pediment crest + stone urn finials
  for (let k = 0; k < 5; k++) {
    const f = k / 5
    stucco.box(0xeae0cc, 0, y0 + 6.45 + k * 0.22, -0.42, 4.1 * (1 - f * 0.85), 0.24, 3.35 * (1 - f * 0.2))
  }
  snow.box(SNOW, 0, y0 + 7.56, -0.42, 1.2, 0.18, 2.8)
  for (const s of [-1, 1]) {
    rock.line(0xded4c2, s * 1.95, y0 + 6.32, 1.12, s * 1.95, y0 + 6.82, 1.12, 0.16, 0.22, 10)
    snow.ball(SNOW, s * 1.95, y0 + 6.88, 1.12, 0.18, 0.08, 0.18)
  }
  // Illuminated Piedmontese town clock centred in the civic pediment!
  ctx.addClock(0, y0 + 5.2, 1.2, 0.62, 0)

  // Low slate pitched gable roofs over both flanking wings
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      rock.box(0x47515c, sx * 3.1, y0 + 4.54, -0.7 + sz * 0.85, 2.58, 0.16, 1.85, sz * 0.24)
      snow.box(SNOW, sx * 3.1, y0 + 4.71, -0.7 + sz * 0.85, 2.62, 0.18, 1.88, sz * 0.24)
    }
  }
  ctx.icicleRow(-4.35, 4.35, y0 + 4.02, 1.05, 0.3, 0.5)

  // Venetian-red civic plaque mounted beneath clock pediment
  stucco.box(0xeee2cd, 0, y0 + 3.85, 0.96, 4.3, 0.78, 0.12)
  signs.panel('sign_6', 0, y0 + 3.85, 1.04, 4.16, 0.68, 0, 0.95)

  // Bottle-green shuttered Piedmontese town windows
  for (const wx of [-3.0, 3.0]) {
    ctx.addWindow(wx, y0 + 3.05, 0.86, 1.1, 1.22, { lit: wx < 0 ? 1.05 : 0.75, shutterCol: 0x25483d })
    ctx.addWindow(wx, y0 + 1.25, 0.86, 1.1, 1.22, { lit: wx > 0 ? 1.0 : 0.4, shutterCol: 0x25483d })
    ctx.addWindow(wx, y0 + 2.5, -2.25, 1.15, 1.25, { yaw: Math.PI, lit: 0.65, shutterCol: 0x25483d })
  }

  // Outdoor Caffè del Ponte counter set cleanly inside the recessed civic archway!
  ctx.addCafeCounter(0, y0, 1.16, {
    width: 2.68,
    plinthCol: 0x9b9284,
    topCol: 0xa47144,
    awningCols: [0x26483d, 0xf2e8d4],
    espressoCol: 0x9b3326,
    withAwning: true,
  })
  ctx.addWallLantern(-1.78, y0 + 2.6, 0.98, 0, 1.05)
  ctx.addWallLantern(1.78, y0 + 2.6, 0.98, 0, 1.05)

  // Cast-iron valley-town streetlamp + bistro table + stone bollards
  ctx.addLampPost(4.15, 1.85, 3.35, IRON, false)
  ctx.addBistroTable(-3.4, 1.9, 0xede5d7, IRON, true)
  ctx.addChalkboard(2.1, 1.95, -0.2)
  ctx.addPlanter(-4.2, 1.55, 0.32, 0x8d857b)
  ctx.addPlinthDrifts(9.0, 4.1)
}

// ============================================================================
// 7. CLAVIERE — La Dogana (Alpine Frontier Customs House, Watch-Turret & Milestone)
// ============================================================================
function buildClaviere(ctx) {
  const { place, wood, rock, snow, stucco, metal, signs } = ctx
  const y0 = place.deckY
  const bot = place.plinthBottom

  // Sturdy frontier limestone plinth & whitewashed alpine customs house
  // Ground floor recesses cleanly on the right (u > -1.4) to form a sheltered timber snow-porch for Bistrot del Confine!
  const hx = -0.55,
    hw = 6.8,
    hd = 4.1
  rock.box(0x8c8a84, hx, (y0 + bot) / 2, -0.35, hw, y0 - bot, hd)
  rock.box(0x8c8a84, hx, y0 + 0.75, -0.85, hw, 1.5, 3.1)
  // Left ground & mid-level customs bastion linking turret cleanly to upper overhanging storey (u in [-3.50 .. -1.15])
  rock.box(0x8c8a84, -2.32, y0 + 0.75, 1.19, 2.35, 1.5, 0.94)
  stucco.box(0xf0ebe0, -2.32, y0 + 2.28, 1.19, 2.32, 1.56, 0.94)
  const cf = wall([-2.32, 0, 1.67], [1, 0, 0])
  rubbleWall(rock, cf, [-1.1, 1.1], [bot + 0.15, y0 + 1.45], { size: 0.36, depth: 0.045 })
  // Upper whitewashed floor (z in [-2.36 .. +0.72] at ground, overhanging above y0+3.04 so Bistrot del Confine & menu sit completely open!)
  stucco.box(0xf0ebe0, hx, y0 + 2.78, -0.82, hw - 0.12, 2.58, 3.12)
  stucco.box(0xf0ebe0, hx + 0.6, y0 + 3.56, 1.18, 5.4, 1.02, 0.96)
  // Timber porch corner post & moulded fascia supporting overhanging upper customs storey
  wood.box(0x224637, hx + hw / 2 - 0.18, y0 + 1.54, 1.56, 0.22, 3.08, 0.22)
  wood.box(0x224637, hx + 0.6, y0 + 3.02, 1.62, 5.35, 0.12, 0.16)
  for (const sx of [-1, 1]) {
    quoins(rock, hx + sx * (hw / 2 - 0.04), -2.36, y0 + 1.4, y0 + 4.0, sx, -1, 0.32)
  }
  quoins(rock, hx + hw / 2 - 0.04, 1.64, y0 + 3.04, y0 + 4.0, 1, 1, 0.32)

  // Steep dark frontier slate roof over customs pavilion
  ctx.addGableRoof(hx, y0 + 4.08, -0.35, hw + 0.1, hd + 0.25, 1.95, {
    roofCol: 0x3b444f,
    fasciaCol: 0x224637,
    eaveX: 0.58,
    eaveZ: 0.62,
    useRock: true,
  })

  // Signature Octagonal Corner Watch-Turret (Torretta di Confine) on left front corner!
  const tx = hx - hw / 2 + 0.45,
    tz = 1.25
  rock.line(0x8b8982, tx, bot, tz, tx, y0 + 2.55, tz, 1.05, 1.02, 8)
  stucco.line(0xf1ece1, tx, y0 + 2.55, tz, tx, y0 + 5.15, tz, 0.98, 0.98, 8)
  wood.line(0x234a3a, tx, y0 + 5.02, tz, tx, y0 + 5.25, tz, 1.08, 1.08, 8)
  // Watch-turret narrow glowing lantern windows around the octagon
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - 0.5
    ctx.addWindow(tx + Math.sin(a) * 0.97, y0 + 4.25, tz + Math.cos(a) * 0.97, 0.46, 0.85, {
      yaw: a,
      lit: i % 2 === 0 ? 1.1 : 0.4,
      frameCol: 0x224637,
      muntins: 1,
    })
  }
  // Steep pointed octagonal turret spire + snow cap + wrought-iron finial
  rock.line(0x37414c, tx, y0 + 5.22, tz, tx, y0 + 7.15, tz, 1.22, 0.08, 8)
  snow.line(SNOW, tx, y0 + 5.4, tz, tx, y0 + 7.24, tz, 1.15, 0.06, 8)
  metal.line(IRON, tx, y0 + 7.16, tz, tx, y0 + 7.75, tz, 0.032, 0.012, 6)
  metal.box(0xb83227, tx + 0.16, y0 + 7.56, tz, 0.36, 0.14, 0.025)

  // Pine-green customs fascia signboard
  wood.box(0x1f3f32, hx + 0.6, y0 + 3.6, 1.78, 3.85, 0.7, 0.1)
  signs.panel('sign_7', hx + 0.6, y0 + 3.6, 1.85, 3.74, 0.64, 0, 0.94)

  // Shuttered pine-green customs windows (left bastion window flush on stucco + rear windows, completely clear of porch counter!)
  ctx.addWindow(-1.82, y0 + 2.26, 1.67, 0.72, 0.92, { lit: 1.0, shutterCol: 0x214738 })
  ctx.addWindow(hx - 1.2, y0 + 2.65, -2.37, 1.1, 1.15, { yaw: Math.PI, lit: 0.85, shutterCol: 0x214738 })
  ctx.addWindow(hx + 1.5, y0 + 2.65, -2.37, 1.1, 1.15, { yaw: Math.PI, lit: 0.3, shutterCol: 0x214738 })

  // Outdoor Bistrot del Confine counter sheltered cleanly under the raised front porch
  ctx.addCafeCounter(0.42, y0, 1.32, {
    width: 2.55,
    plinthCol: 0x87847c,
    topCol: 0x9b683e,
    awningCols: [0x214738, 0xf2ebdc],
    espressoCol: 0xa82e24,
    withAwning: true,
  })
  ctx.addWallLantern(-1.18, y0 + 2.75, 1.74, 0, 1.0)
  ctx.addWallLantern(hx + 2.85, y0 + 2.75, 1.74, 0, 1.0)

  // Signature Right Monument: Carved Stone IT / FR Frontier Milestone Pillar + Red/White Barrier Post!
  const mx = 3.45,
    mz = 1.15,
    mgy = ctx.ground(mx, mz)
  rock.box(0x88857d, mx, mgy + 0.18, mz, 1.26, 0.92, 1.26)
  rock.box(0xa6a39a, mx, mgy + 1.25, mz, 0.84, 1.65, 0.78)
  rock.line(0x98958c, mx, mgy + 2.06, mz, mx, mgy + 2.56, mz, 0.56, 0.08, 4)
  snow.ball(SNOW, mx, mgy + 2.48, mz, 0.34, 0.14, 0.34)
  signs.panel('milestone', mx, mgy + 1.38, mz + 0.42, 0.74, 0.64, 0, 0.45)
  // Striped border marker post beside milestone
  for (let k = 0; k < 5; k++) {
    metal.box(k % 2 ? 0xf6f4ee : 0xb83227, mx + 0.68, mgy + 0.25 + k * 0.26, mz + 0.2, 0.11, 0.25, 0.11)
  }

  // Rustic wooden alpine bench + ski rack
  ctx.addBench(-2.65, 2.22, 1.8, 0.15, 0x7c4e2d, IRON)
  ctx.addSkiRack(2.15, 2.1, -0.22, 4)
  ctx.addPlinthDrifts(8.4, 4.3)
}

// ============================================================================
// 8. MONTGENÈVRE (FRANCE) — Place du Col (French Mansard Buvette & Pass Obelisk)
// ============================================================================
function buildMontgenevre(ctx) {
  const { place, wood, rock, snow, stucco, metal, lanterns, signs } = ctx
  const y0 = place.deckY
  const bot = place.plinthBottom

  // Left volume: French Hautes-Alpes cut-limestone & blue-slate Mansard Pavillon-Buvette
  // Right-front serving bay recesses cleanly to z=+0.72 so Buvette du Col opens warmly onto Place du Col!
  const bx = -1.05,
    bw = 6.7,
    bd = 4.1
  rock.box(0xc9c0b0, bx, (y0 + bot) / 2, -0.4, bw, y0 - bot, bd)
  // Full-width rear pavilion core (z in [-2.45 .. +0.72])
  stucco.box(0xf2e9d8, bx, y0 + 1.8, -0.86, bw - 0.08, 3.6, 3.16)
  // Left closed parlour wing extending to z=+1.65 (u in [-4.4 .. -1.45]) with carved French blue boiserie wainscoting & window
  stucco.box(0xf2e9d8, -2.92, y0 + 1.8, 1.18, 2.95, 3.6, 0.94)
  wood.box(0x1b3f66, -2.92, y0 + 0.64, 1.66, 2.92, 1.26, 0.08)
  // Cream moulded dado rail & framed recessed boiserie panels along the blue French café panelling
  stucco.box(0xf2e9d8, -2.92, y0 + 1.28, 1.7, 2.98, 0.09, 0.08)
  for (const px of [-3.65, -2.25]) {
    wood.box(0x285482, px, y0 + 0.66, 1.7, 1.08, 0.84, 0.04)
    wood.box(0x163354, px, y0 + 0.66, 1.715, 0.92, 0.68, 0.03)
  }
  // Upper frieze header spanning above the open Buvette serving bay (y0+2.85 .. y0+3.6)
  stucco.box(0xf2e9d8, 0.35, y0 + 3.22, 1.18, 3.85, 0.78, 0.94)
  // Cream limestone corner pilasters framing both parlour and open buvette porch
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      stucco.box(0xe2d8c5, bx + sx * (bw / 2 - 0.14), y0 + 1.8, -0.4 + sz * (bd / 2 - 0.14), 0.34, 3.65, 0.34)
    }
  }
  stucco.box(0xe8decb, bx, y0 + 3.58, -0.4, bw + 0.24, 0.22, bd + 0.24)

  // Signature French Mansard steep blue-slate hipped roof + central clock dormer!
  const mY = y0 + 3.68
  const mw = bw + 0.35,
    md = bd + 0.35,
    mh = 1.48
  for (const sz of [-1, 1]) {
    rock.box(0x364456, bx, mY + mh * 0.5, -0.4 + sz * (md * 0.5 - 0.22), mw - 0.18, mh + 0.15, 0.16, -sz * 0.36)
    snow.box(SNOW, bx, mY + mh * 0.56, -0.4 + sz * (md * 0.5 - 0.12), mw - 0.12, mh * 0.85, 0.11, -sz * 0.36)
  }
  for (const sx of [-1, 1]) {
    rock.box(0x364456, bx + sx * (mw * 0.5 - 0.22), mY + mh * 0.5, -0.4, 0.16, mh + 0.15, md - 0.18, 0, 0, sx * 0.36)
    snow.box(SNOW, bx + sx * (mw * 0.5 - 0.12), mY + mh * 0.56, -0.4, 0.11, mh * 0.85, md - 0.12, 0, 0, sx * 0.36)
  }
  // Upper shallow mansard cap + ornate bronze ridge cresting
  rock.box(0x2e3b4b, bx, mY + mh + 0.04, -0.4, mw - 0.95, 0.22, md - 0.95)
  snow.box(SNOW, bx, mY + mh + 0.24, -0.4, mw - 0.9, 0.22, md - 0.9)
  metal.box(IRON, bx, mY + mh + 0.44, -0.4, mw - 1.4, 0.26, 0.05)
  ctx.icicleRow(bx - bw * 0.48, bx + bw * 0.48, mY - 0.06, 1.78, 0.28, 0.52)

  // Central French Station-Clock Dormer Gable projecting from the front mansard slope!
  stucco.box(0xf3ead8, bx, mY + 0.82, 1.38, 1.82, 1.56, 0.95)
  for (const s of [-1, 1]) {
    rock.box(0x324052, bx + s * 0.52, mY + 1.85, 1.4, 1.15, 0.12, 1.12, 0, 0, -s * 0.52)
    snow.box(SNOW, bx + s * 0.52, mY + 1.98, 1.4, 1.18, 0.12, 1.16, 0, 0, -s * 0.52)
  }
  ctx.addClock(bx, mY + 0.88, 1.86, 0.52, 0)

  // Classic French cobalt-blue enamel fascia plaque (`PLACE DU COL · MONTGENÈVRE · 1845 M`)
  metal.box(0x132d4a, bx, y0 + 3.24, 1.72, 4.3, 0.72, 0.09)
  signs.panel('sign_8', bx, y0 + 3.24, 1.79, 4.18, 0.65, 0, 0.96)

  // French tall multi-pane windows with blue-painted wooden shutters
  ctx.addWindow(bx - 2.15, y0 + 2.12, 1.65, 1.12, 1.38, { lit: 1.1, frameCol: 0x1b3f66, shutterCol: 0x1f4975 })
  ctx.addWindow(bx - 1.6, y0 + 2.12, -2.44, 1.15, 1.35, { yaw: Math.PI, lit: 0.9, frameCol: 0x1b3f66, shutterCol: 0x1f4975 })
  ctx.addWindow(bx + 1.5, y0 + 2.12, -2.44, 1.15, 1.35, { yaw: Math.PI, lit: 0.35, frameCol: 0x1b3f66, shutterCol: 0x1f4975 })

  // Outdoor French Buvette du Col counter centred cleanly in the open serving bay!
  ctx.addCafeCounter(0.32, y0, 1.32, {
    width: 2.72,
    plinthCol: 0xc2b8a8,
    topCol: 0x9b6b42,
    awningCols: [0x8d282e, 0xf6edd9],
    espressoCol: 0x1b3f66,
    withAwning: true,
  })
  ctx.addWallLantern(bx - 3.05, y0 + 2.5, 1.76, 0, 1.0)
  ctx.addWallLantern(bx + 3.05, y0 + 2.5, 1.76, 0, 1.0)

  // Signature Right Monument: Tapering Carved Limestone Pass Obelisk (honouring Montgenèvre's iconic pass!)
  const ox = 3.45,
    oz = 0.55,
    ogy = ctx.ground(ox, oz)
  // Two-stepped dressed granite podium + moulded limestone die with carved pass plaque
  rock.box(0xa69f93, ox, ogy - 0.15, oz, 1.98, 1.1, 1.98)
  rock.box(0xbeb7aa, ox, ogy + 0.54, oz, 1.66, 0.34, 1.66)
  snow.box(SNOW, ox, ogy + 0.74, oz, 1.62, 0.08, 1.62)
  stucco.box(0xddd4c3, ox, ogy + 1.48, oz, 1.24, 1.55, 1.24)
  stucco.box(0xebe3d4, ox, ogy + 2.28, oz, 1.42, 0.2, 1.42)
  snow.box(SNOW, ox, ogy + 2.42, oz, 1.38, 0.09, 1.38)
  // Front & back carved Pass Obelisk inscriptions
  signs.panel('obelisk', ox, ogy + 1.48, oz + 0.65, 1.02, 0.88, 0, 0.52)
  signs.panel('obelisk', ox, ogy + 1.48, oz - 0.65, 1.02, 0.88, Math.PI, 0.35)
  // Tapering 4-sided obelisk shaft + pyramidion apex + antique bronze orb finial!
  const shaftQ = new T.Quaternion().setFromAxisAngle(_qAxis, Math.PI / 4)
  const shaftG = new T.CylinderGeometry(0.32, 0.58, 3.65, 4)
  stucco.add(shaftG, 0xe4dccb, ox, ogy + 4.18, oz, 1, 1, 1, shaftQ)
  shaftG.dispose()
  const apexG = new T.CylinderGeometry(0.02, 0.32, 0.72, 4)
  stucco.add(apexG, 0xd8cebc, ox, ogy + 6.36, oz, 1, 1, 1, shaftQ)
  apexG.dispose()
  metal.ball(BRONZE, ox, ogy + 6.84, oz, 0.13, 0.13, 0.13)
  // Warm low bronze uplight strips on obelisk pedestal
  lanterns.boxGlow(0xffe09c, 0xffc663, ox, ogy + 2.4, oz + 0.68, 0.78, 0.045, 0.05)

  // Parisian-alpine dark green double streetlamp, French marble bistro table, chalkboard & ski rack clear of the Pass Obelisk!
  ctx.addLampPost(2.1, 2.02, 3.3, 0x1c3a32, true)
  ctx.addBistroTable(-2.95, 2.08, 0xf2ece2, 0x1c3a32, true)
  ctx.addChalkboard(-1.68, 2.15, 0.2)
  ctx.addSkiRack(-4.45, 1.75, 0.45, 4)
  ctx.addPlinthDrifts(8.8, 4.4)
}

const BUILDERS = {
  sestriere: buildSestriere,
  borgata: buildBorgata,
  pragelato: buildPragelato,
  sauze: buildSauze,
  jouvenceaux: buildJouvenceaux,
  sansicario: buildSansicario,
  cesana: buildCesana,
  claviere: buildClaviere,
  montgenevre: buildMontgenevre,
}

// Conformed terrain decals for each landmark:
// 1. Daytime multiply contact shadow + compacted snow apron around the café counter
// 2. Nighttime additive warm amber light spill pools from every lamp & lit window
function buildGroundPatches(ctx, materials, owner) {
  const { place, ground, lights } = ctx
  const halfW = place.w * 0.66
  const backV = -place.d * 0.65
  const frontV = place.svcFwd + 2.4
  const nx = Math.max(10, Math.ceil((halfW * 2) / 0.85))
  const nz = Math.max(10, Math.ceil((frontV - backV) / 0.85))
  const pos = [],
    uv = [],
    spillColors = [],
    idx = []
  for (let j = 0; j <= nz; j++) {
    for (let i = 0; i <= nx; i++) {
      const fx = i / nx,
        fz = j / nz
      const u = mix(-halfW, halfW, fx)
      const v = mix(backV, frontV, fz)
      const gy = ground(u, v)
      const k = pos.length / 3
      pos.push(u, gy + 0.025, v)
      uv.push(fx, 1 - fz)
      // Edge fade keeps the patch boundary invisible on the snow.
      const edge = clamp(Math.min(fx, 1 - fx, fz, 1 - fz) * 5.5)
      let gain = 0
      for (const l of lights) {
        const d2 = (u - l.u) ** 2 + (v - l.v) ** 2
        gain += l.strength * Math.exp(-d2 * 0.14)
      }
      gain = Math.min(1.45, gain) * edge
      spillColors.push(gain, gain * 0.56, gain * 0.18)
      if (i && j) idx.push(k - nx - 2, k - 1, k - nx - 1, k - nx - 1, k - 1, k)
    }
  }
  const decalGeo = new T.BufferGeometry()
  decalGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  decalGeo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  decalGeo.setIndex(idx)
  const decalMesh = mesh(decalGeo, materials.groundDecal, owner)
  decalMesh.castShadow = decalMesh.receiveShadow = false
  decalMesh.renderOrder = -2

  const spillGeo = new T.BufferGeometry()
  spillGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  spillGeo.setAttribute('color', new T.Float32BufferAttribute(spillColors, 3))
  spillGeo.setIndex(idx)
  const spillMesh = mesh(spillGeo, materials.snowSpill, owner)
  spillMesh.castShadow = spillMesh.receiveShadow = false
  spillMesh.renderOrder = -1
  return { decalMesh, spillMesh }
}

// Build live clock hand meshes driven by resort fractional hour.
function buildClockHands(clocks, owner, materials) {
  const hands = []
  for (const c of clocks) {
    const pivot = group(owner, c.x, c.y, c.z)
    pivot.rotation.y = c.yaw
    const hourPivot = group(pivot, 0, 0, 0.008)
    const minPivot = group(pivot, 0, 0, 0.016)
    const hGeo = new T.BoxGeometry(0.042 * (c.r / 0.52), c.r * 0.5, 0.012)
    hGeo.translate(0, c.r * 0.22, 0)
    const mGeo = new T.BoxGeometry(0.028 * (c.r / 0.52), c.r * 0.72, 0.012)
    mGeo.translate(0, c.r * 0.32, 0)
    const hMesh = mesh(hGeo, materials.metal, hourPivot)
    const mMesh = mesh(mGeo, materials.metal, minPivot)
    for (const hm of [hMesh, mMesh]) {
      const count = hm.geometry.attributes.position.count
      const cols = new Float32Array(count * 3).fill(0.11)
      hm.geometry.setAttribute('color', new T.Float32BufferAttribute(cols, 3))
      hm.castShadow = false
    }
    hands.push({ hourPivot, minPivot })
  }
  return hands
}

// Build lightweight crossed-quad steam/woodsmoke wisps animated purely from real elapsed seconds.
function buildSteam(steamSpots, owner, materials) {
  const wisps = []
  for (const s of steamSpots) {
    for (let i = 0; i < 3; i++) {
      const puff = group(owner, s.x, s.y, s.z)
      for (const rot of [0, Math.PI / 2]) {
        const m = mesh(_steamGeo, materials.steam, puff)
        m.rotation.y = rot
        m.castShadow = m.receiveShadow = false
        m.geometry.userData.shared = true
      }
      wisps.push({ mesh: puff, origin: s, phase: i / 3 })
    }
  }
  return wisps
}

export function buildVillageLandmark(place, surface, materials, parent) {
  const root = group(parent, place.p[0], place.baseY, place.p[1])
  root.rotation.y = place.yaw
  root.name = `Landmark_${place.area}_${place.style}`

  const ctx = createContext(place, surface)
  const builder = BUILDERS[place.style]
  if (!builder) throw new Error(`Unknown landmark style: ${place.style}`)
  builder(ctx)

  // Bake each material category into a single merged draw call per landmark.
  const meshes = []
  const bake = (batch, mat, shadow = true, name = '') => {
    if (!batch.i.length) return null
    const m = mesh(batch.geom(), mat, root)
    m.castShadow = shadow
    m.receiveShadow = shadow
    if (name) m.name = name
    meshes.push(m)
    return m
  }
  bake(ctx.wood, materials.timber, true, 'timber')
  bake(ctx.rock, materials.stone, true, 'stone')
  bake(ctx.snow, materials.powder, true, 'snow')
  bake(ctx.stucco, materials.stucco, true, 'stucco')
  bake(ctx.metal, materials.metal, true, 'metal')
  bake(ctx.windows, materials.windows, true, 'windows')
  const lanternMesh = bake(ctx.lanterns, materials.lanterns, false, 'lanterns')
  if (lanternMesh) lanternMesh.receiveShadow = false
  const signMesh = bake(ctx.signs, materials.signs, false, 'signs')
  if (signMesh) signMesh.receiveShadow = true

  const { decalMesh, spillMesh } = buildGroundPatches(ctx, materials, root)
  const hands = buildClockHands(ctx.clocks, root, materials)
  const animRoot = group(root)
  const wisps = buildSteam(ctx.steamSpots, animRoot, materials)

  return {
    place,
    root,
    animRoot,
    decalMesh,
    spillMesh,
    hands,
    wisps,
    drawCount: meshes.length + 2,
    lightCount: ctx.lights.length,
    clockCount: hands.length,
    windowTriangles: ctx.windows.i.length / 3,
    signQuads: ctx.signs.i.length / 6,
  }
}
