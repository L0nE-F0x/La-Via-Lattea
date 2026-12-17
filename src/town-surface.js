import * as T from 'three/webgpu'
import { vec2, vec3, texture, positionWorld, mix } from 'three/tsl'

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
  return (floor) => mix(floor, tone, path.mul(0.91))
}
