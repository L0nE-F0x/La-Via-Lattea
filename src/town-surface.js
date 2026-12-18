import * as T from 'three/webgpu'
import { vec2, vec3, texture, positionWorld, mix } from 'three/tsl'

// One 2.4 m tile of rough porphyry setts. Draw the courses as arcs,
// stagger their joints and let mipmaps blend them into a single tone.
// The municipality identifies the stone. The pattern is an estimate.
function setts() {
  const side = 256
  const tile = new Uint8Array(side * side)
  let seed = 6271
  for (let x = 0; x < side; ++x) {
    const dx = (x + 0.5) / side - 0.5
    const rise = 20 * (0.66 - Math.sqrt(0.66 ** 2 - dx ** 2))
    const along = (Math.asin(dx / 0.66) / Math.asin(0.5 / 0.66) + 1) * 11
    for (let y = 0; y < side; ++y) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const chip = seed / 4294967296 - 0.5
      const v = ((y + 0.5) * 20) / side + rise + chip * 0.065
      const row = Math.floor(v) % 20
      const u = along + (row & 1) * 0.5 + chip * 0.078
      const id = row * 22 + (Math.floor(u) % 22)
      const tint = (Math.imul(id + 1, 17839277) ^ Math.imul(id, 709411013)) >>> 24
      const edge = Math.max(Math.abs((u % 1) - 0.5), Math.abs((v % 1) - 0.5))
      const bevel = Math.min(1, (0.5 - edge) * 8)
      tile[y * side + x] = 40 + (62 + tint * 0.46) * bevel + chip * 35
    }
  }
  const map = new T.DataTexture(tile, side, side, T.RedFormat)
  map.generateMipmaps = true
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}

// Map the physical edges directly onto the terrain, including concave
// squares, parking aprons, ski paths and the side of a steep bank.
// Fitted driving lanes still have their own grade, rails and tyre tracks.
export function townGround(towns, detail, powder) {
  const { grid, samples, width, height, bias, stride, pad, slot } = towns
  const lookup = new T.DataTexture(grid, 256, 256, T.RGFormat)
  const mask = new T.DataTexture(samples, width, height, T.RedFormat)
  mask.minFilter = mask.magFilter = T.LinearFilter
  lookup.needsUpdate = mask.needsUpdate = true
  const q = positionWorld.xz.div(stride)
  const cell = q
    .floor()
    .add(vec2(...bias))
    .add(0.5)
    .div(256)
  const origin = texture(lookup, cell).rg.mul(255).round().mul(slot)
  const uv = origin.add(q.fract().mul(stride)).add(pad).div(vec2(width, height))
  const amount = texture(mask, uv).r
  const path = amount.smoothstep(0.13, 0.43)
  const grit = detail.r.mul(0.21).add(powder.g.mul(0.235)).sub(0.21)
  const cleared = amount.add(grit).smoothstep(0.36, 0.86)
  const pavement = mix(vec3(0.42, 0.45, 0.47), vec3(0.105, 0.121, 0.147), cleared)
  const tone = pavement.mul(detail.r.mul(0.45).add(powder.b.mul(0.57)).add(0.54))
  const uvStone = vec2(positionWorld.x.add(positionWorld.z), positionWorld.z.sub(positionWorld.x)).div(3.394)
  const tile = texture(setts(), uvStone).r
  const stone = mix(vec3(0.054, 0.048, 0.059), vec3(0.382, 0.305, 0.282), tile)
  const frost = grit.add(detail.b.mul(0.12)).smoothstep(0.15, 0.31)
  const laid = mix(stone, vec3(0.56, 0.585, 0.61), frost)
  const road = mix(tone, laid, amount.smoothstep(0.919, 0.985))
  return (floor) => mix(floor, road, path.mul(0.91))
}
