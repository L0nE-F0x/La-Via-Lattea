import { Color } from 'three/webgpu'
import { random } from './geometry.js'

const snow = 0xf6faff,
  iron = 0x384045
export const rossa = 0xbd3922 // Survey key from scripts/sestriere.py

// Local metres about the surveyed centre. The two drums have different
// window spacing, but keep the footprint, floor pitch and roof datums.
export function tower(b, color, radius, floors) {
  const red = color === rossa,
    wall = new Color(red ? 0xca7040 : color)
  const rng = random(521),
    bays = red ? 20 : 26
  const step = (2 * Math.PI) / bays
  const pitch = 3.05,
    roof = floors * pitch,
    unit = roof / 34
  const ring = (tint, y, top, r, end = r) => b.line(tint, 0, y, 0, 0, top, 0, r, end, bays * 4)
  ring(0x938779, -5 * unit, 0, radius)
  ring(0xe4d4b8, pitch - 0.2, pitch, radius + 0.16)
  const crown = roof - pitch
  if (red) {
    ring(0x945332, crown - 0.24, crown - 0.08, radius, radius + 0.36)
    ring(0xe6a172, crown - 0.08, crown + 0.16, radius + 0.36)
    ring(snow, crown + 0.16, crown + 0.25, radius + 0.38)
  }

  for (let i = 0; i < bays; i++) {
    const angle = i * step,
      sin = Math.sin(angle),
      cos = Math.cos(angle)
    const panel = (tint, u, y, r, w, h, d) =>
      b.box(tint, sin * r + cos * u, y, cos * r - sin * u, w, h, d, 0, angle)

    // Split the curved plaster around each opening. Continuous radial
    // normals keep the drum smooth even at the edges of the flat reveals.
    function stucco(left, right, low, high, r, shade) {
      const k = b.p.length / 3
      for (const [a, y] of [
        [left, low],
        [right, low],
        [right, high],
        [left, high],
      ]) {
        const x = Math.sin(angle + a),
          z = Math.cos(angle + a)
        b.p.push(x * r, y, z * r)
        b.n.push(x, 0, z)
        b.c.push(wall.r * shade, wall.g * shade, wall.b * shade)
      }
      b.i.push(k, k + 1, k + 2, k, k + 2, k + 3)
    }
    for (let j = 0; j < floors; j++) {
      const base = j === 0,
        gallery = red && j === floors - 1
      const y = (j + 0.5) * pitch,
        r = radius + (gallery ? 0.21 : 0)
      const w = gallery ? 2.36 : base ? 2.26 : red ? 1.39 : 1.28
      const h = gallery ? 1.98 : base ? 2.48 : red ? 1.12 : 1.38
      const edge = Math.asin(w / (2 * r)),
        face = r * Math.cos(edge)
      const low = y - pitch / 2,
        high = y + pitch / 2
      const shade = 0.95 + rng() * 0.08
      stucco(-step / 2, -edge, low, high, r, shade)
      stucco(edge, step / 2, low, high, r, shade)
      stucco(-edge, edge, low, y - h / 2, r, shade * 0.97)
      stucco(-edge, edge, y + h / 2, high, r, shade)
      const frame = red ? 0x573725 : 0x514a41
      panel(frame, 0, y, face - 0.105, w + 0.034, h + 0.034, 0.06)
      const glassStart = b.p.length / 3
      const warm = rng() < 0.086
      panel(warm ? 0xffbd73 : 0x334351, 0, y, face - 0.067, w - 0.136, h - 0.109, 0.032)
      panel(warm ? 0xe79951 : 0x788d96, 0, y + h * 0.21, face - 0.046, w - 0.138, h * 0.4, 0.021)
      b.tag?.(glassStart, -2, Number(warm))
      panel(iron, 0, y, face - 0.018, 0.058, h, 0.052)
      for (const s of [-1, 1])
        panel(red ? 0x985237 : 0xb39e86, s * (w / 2 - 0.032), y, face - 0.05, 0.076, h, 0.135)
      panel(frame, 0, y + h / 2 - 0.027, face - 0.03, w, 0.066, 0.14)
      panel(snow, 0, y - h / 2 + 0.022, face + 0.011, w + 0.113, 0.082, 0.277)
      if (base || gallery) panel(iron, 0, y + 0.18, face, w, 0.067, 0.058)
    }

    if (!red) {
      const rib = angle + step / 2
      b.box(0xfff8ea, Math.sin(rib) * radius, roof / 2, Math.cos(rib) * radius, 0.27, roof, 0.26, 0, rib)
    }
    const rail = radius * 0.989
    panel(iron, 0, roof + 1.04, rail, 0.069, 0.92, 0.07)
    for (const dy of [0.96, 1.46])
      panel(iron, 0, roof + dy, rail, 2 * rail * Math.tan(step / 2), 0.059, 0.062)
  }

  ring(0xe5dbcb, roof - 0.19, roof + 0.15 * unit, radius, (radius * 13.7) / 13)
  ring(iron, roof + 0.15 * unit, roof + 0.22 * unit, (radius * 13.71) / 13)
  ring(snow, roof + 0.22 * unit, roof + 0.54 * unit, (radius * 13.8) / 13)
  ring(0x6c6a63, roof + 0.54 * unit, 36 * unit, (radius * 9) / 13)
  ring(snow, 36 * unit, 36.5 * unit, (radius * 9.4) / 13)
  return b.geom()
}
