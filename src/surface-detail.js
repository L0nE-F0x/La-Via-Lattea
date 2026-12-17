// One extra sampler across the resort. The XY channels are signed slopes
// and Z is a reflectance variation around the object's own colour.
import * as T from 'three/webgpu'
import {
  attribute,
  cameraPosition,
  float,
  materialColor,
  materialNormal,
  materialRoughness,
  mix,
  normalViewGeometry,
  positionView,
  positionWorld,
  texture,
  uniform,
  vec2,
} from 'three/tsl'

export const grainTile = { timber: 0, snow: 1, rock: 2, metal: 3, weave: 4, asphalt: 5 }
export const detailMap = new T.Texture()
const present = uniform(0)

export async function loadDetail(loader) {
  detailMap.image = await loader.loadAsync('./village/detail.jpg')
  detailMap.needsUpdate = true
  present.value = 1
}

export function scan(q, tile, strength = 1) {
  const id = float(tile)
  const cell = vec2(id.mod(3), id.div(3).floor().oneMinus())
  const size = vec2(3072, 2048)
  const scale = vec2(960).div(size)
  const uv = cell.mul(1024).add(32).div(size).add(q.fract().mul(scale))
  // Differentiate in metres, before wrapping. Wrapped gutters protect the
  // mip chain and the fade removes the last coarse mip before tiles bleed.
  const slope = texture(detailMap, uv).grad(q.dFdx().mul(scale), q.dFdy().mul(scale)).rgb
  const near = positionWorld.distance(cameraPosition).smoothstep(34, 92).oneMinus()
  return slope
    .mul(255 / 127)
    .sub(128 / 127)
    .mul(near)
    .mul(present)
    .mul(strength)
}

// Recover a cotangent frame from the final face, including slanted treads
// and mirrored parts. No tangent buffers or extra draw calls are needed.
export function faceNormal(q, xy, n = normalViewGeometry) {
  const dx = q.dFdx(),
    dy = q.dFdy()
  const a = positionView.dFdy().cross(normalViewGeometry),
    b = normalViewGeometry.cross(positionView.dFdx())
  const t = a.mul(dx.x).add(b.mul(dy.x)),
    bit = a.mul(dx.y).add(b.mul(dy.y))
  const size = t.dot(t).max(bit.dot(bit)).max(1e-14).inverseSqrt()
  return n.add(t.mul(xy.x).add(bit.mul(xy.y)).mul(size)).normalize()
}

// Project on the dominant face in object space, so fittings, moving chairs
// and articulated equipment carry the finish along with them.
export function faceUV() {
  const p = attribute('position', 'vec3')
  const n = attribute('normal', 'vec3').abs()
  const side = n.x.greaterThan(n.z).select(p.zy, p.xy)
  return n.y.greaterThan(n.x.max(n.z)).select(p.xz, side)
}

export function relief(m, q, tile, strength) {
  const layer = scan(q, tile, strength)
  m.colorNode = (m.colorNode ?? materialColor.rgb).mul(layer.z.add(1))
  m.normalNode = faceNormal(q, layer.xy, m.normalNode ?? (m.normalMap ? materialNormal : normalViewGeometry))
  if (m.isMeshStandardMaterial) {
    m.roughnessNode = (m.roughnessNode ?? materialRoughness).sub(layer.z.mul(0.46)).clamp(0.12, 1)
  }
  return m
}

export function equipment(kind, roughness, metalness, strength = 1, options = {}) {
  const m = new T.MeshStandardNodeMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    roughness,
    metalness,
    ...options,
  })
  const scale = kind === 'weave' ? 0.34 : kind === 'metal' ? 0.76 : 1.15
  return relief(m, faceUV().div(scale), grainTile[kind], strength)
}

// Older batches pack several substances in one mesh. Keep their vertex
// colours, picking a finish per face for timber, snow and coated fittings.
export function mixedSurfaces() {
  const m = new T.MeshStandardNodeMaterial({ vertexColors: true, side: T.DoubleSide })
  const color = attribute('color', 'vec3')
  const wood = color.r
    .greaterThan(color.g.mul(1.32))
    .and(color.g.greaterThan(color.b.mul(1.38)))
    .and(color.g.greaterThan(0.013))
    .and(color.r.lessThan(color.g.mul(4)))
  const white = color.r.min(color.g).min(color.b).greaterThan(0.78)
  const tile = wood.select(grainTile.timber, white.select(grainTile.snow, grainTile.metal))
  const q = faceUV().div(wood.select(vec2(1.14, 0.68), vec2(0.88)))
  m.roughnessNode = wood.select(0.69, white.select(0.81, 0.47))
  m.metalnessNode = wood.or(white).select(0, 0.16)
  return relief(m, q, tile, wood.select(1.12, white.select(0.51, 0.75)))
}

export function asphalt(material, snow, tile = grainTile.asphalt) {
  const q = positionWorld.xz.div(3.1)
  const road = scan(q, tile, 0.72)
  const frost = scan(q.mul(2.6), grainTile.snow, 0.74)
  const grain = mix(road, frost, snow)
  material.colorNode = material.colorNode.mul(grain.z.add(1))
  material.normalNode = faceNormal(q, grain.xy)
  return material
}
