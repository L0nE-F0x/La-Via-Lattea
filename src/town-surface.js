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
  const { grid, samples, width, height, bias, stride, pad, slot, edge } = towns
  const lookup = new T.DataTexture(grid, edge, edge, T.RGBAFormat)
  const mask = new T.DataTexture(samples, width, height, T.RedFormat)
  mask.minFilter = mask.magFilter = T.LinearFilter
  lookup.needsUpdate = mask.needsUpdate = true
  const q = positionWorld.xz.div(stride)
  const cell = q
    .floor()
    .add(vec2(...bias))
    .add(0.5)
    .div(edge)
  const pages = texture(lookup, cell).mul(255).round().mul(slot)
  const offset = q.fract().mul(stride).add(pad)
  const read = (page) => texture(mask, page.add(offset).div(vec2(width, height))).r
  const amount = read(pages.rg)
  const water = read(pages.ba)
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
  // The bed follows the relief, including valley bends, without a
  // second surface floating above the snow. Use blue ice on reservoirs,
  // darker cobbles and broken shelf ice on the narrower river channels.
  // Road and bridge decking always takes precedence.
  const bed = mix(vec3(0.048, 0.113, 0.138), vec3(0.08, 0.125, 0.14), detail.g)
  const still = mix(vec3(0.18, 0.31, 0.38), vec3(0.44, 0.59, 0.66), powder.b)
  const shards = powder.g.mul(0.53).add(detail.g.mul(0.35)).add(detail.r.mul(0.12))
  const ice = mix(still, bed, water.smoothstep(0.75, 0.96))
  const ripple = mix(ice, vec3(0.62, 0.73, 0.77), shards.smoothstep(0.58, 0.74))
  const margin = water.add(grit.mul(0.25)).smoothstep(0.04, 0.225)
  const groomed = vec3(0.8, 0.867, 0.92).mul(powder.g.mul(0.21).add(0.83))
  const valley = mix(groomed, ripple, water.add(grit.mul(0.42)).smoothstep(0.335, 0.629))
  return (floor) => mix(mix(floor, valley, margin), road, path.mul(0.91))
}
