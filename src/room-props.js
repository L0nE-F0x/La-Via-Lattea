import * as T from 'three/webgpu'
import {
  mix,
  normalView,
  positionGeometry,
  positionWorld,
  positionViewDirection,
  reference,
  reflectVector,
  smoothstep,
  texture,
  vec2,
  vec3,
} from 'three/tsl'
import { loadModel } from './resort-models.js'

// Trace one specular ray from each shaded point against a simplified room.
// The four window apertures, entrance and three round pendants use the same
// metres as the room shell. No history buffer or off-screen scene capture.
function roomReflection(material, sky) {
  const origin = positionWorld.sub(vec3(0, 1.92, 0))
  const ray = reflectVector
  const half = vec3(5.385, 1.92, 3.9)
  const exit = half.sub(origin.mul(ray.sign())).div(ray.abs().max(1e-5))
  const travel = exit.x.min(exit.y.min(exit.z))
  const hit = origin.add(ray.mul(travel))
  const surface = texture(material.metalnessMap)
  const blur = surface.g.mul(surface.g).mul(0.82).add(0.024)
  const coverage = (d) => smoothstep(blur.negate(), blur, d).oneMinus()
  const side = hit.z.abs().sub(1.94).abs().sub(1.55).max(hit.y.sub(0.22).abs().sub(0.94))
  const mullion = hit.z.abs().sub(1.94).abs().sub(0.49).abs().sub(0.044)
  const frame = hit.y.sub(0.642).abs().sub(0.047)
  const glazing = coverage(side.max(mullion.negate()).max(frame.negate())).mul(
    exit.x.lessThanEqual(travel).select(1, 0),
  )
  const door = coverage(hit.x.abs().sub(0.665).max(hit.y.add(0.4).abs().sub(0.595))).mul(
    hit.z.lessThan(-3.89).select(1, 0),
  )
  const light = reference('intensity', 'float', sky).mul(0.42)
  const radiance = mix(vec3(0.16, 0.081, 0.044), vec3(0.81, 0.91, 1).mul(light), glazing.max(door))
  const t = positionWorld.y.oneMinus().add(1.605).div(ray.y.max(0.00001))
  const xy = positionWorld.xz.add(ray.xz.mul(t))
  const pool = xy
    .sub(vec2(0, -0.22))
    .length()
    .min(vec2(xy.x.abs().sub(3.35), xy.y.add(1.19)).length())
  const lamp = coverage(pool.sub(0.367)).mul(ray.y.greaterThan(0).and(t.lessThan(travel)).select(1, 0))
  const f0 = mix(vec3(0.04), texture(material.map).rgb, surface.b.mul(material.metalness))
  const rim = normalView.dot(positionViewDirection).clamp().oneMinus().pow(5)
  const fresnel = mix(f0, vec3(1), rim)
  return mix(radiance, vec3(3.2, 2.41, 1.67), lamp)
    .mul(fresnel)
    .mul(surface.g.oneMinus())
}

const reflective = new Set(['polenta', 'barista', 'campana', 'cappuccino', 'casco', 'scarpone'])
function finish(source, key, sky) {
  const original = source.material
  if (!reflective.has(key) && key !== 'cervo') return original
  const material = new T.MeshStandardNodeMaterial().copy(original)
  if (key === 'barista') material.metalness = 0.67
  if (key === 'cervo') {
    const shade = smoothstep(0.205, 0.233, positionGeometry.y)
    material.emissiveNode = texture(material.map)
      .rgb.mul(vec3(1.8, 1.24, 0.64))
      .mul(shade)
  } else {
    material.emissiveNode = roomReflection(material, sky)
  }
  return material
}

// The immediate-mode builder still makes the low-detail furnishings. Record
// their index spans at construction. A failed load leaves every fallback in
// place. Each successful GLB replaces just its own spans, in one draw per room.
export function roomProps(...batches) {
  const groups = new Map()
  function prop(key, x, y, z, yaw, scale, draw) {
    const start = batches.map((batch) => batch.i.length)
    draw?.()
    if (!groups.has(key)) groups.set(key, { placements: [], spans: [] })
    const { placements, spans } = groups.get(key)
    placements.push(
      new T.Matrix4().makeRotationY(yaw).scale(new T.Vector3().setScalar(scale)).setPosition(x, y, z),
    )
    for (const [i, batch] of batches.entries()) {
      if (batch.i.length > start[i]) spans.push([i, start[i], batch.i.length])
    }
  }
  function install(scene, sky, ...meshes) {
    if (typeof window === 'undefined') return
    for (const [key, { placements, spans }] of groups) {
      loadModel(key).then((file) => {
        const source = file?.getObjectByProperty('isMesh', true)
        if (!source) return
        const layer = new T.InstancedMesh(source.geometry, finish(source, key, sky), placements.length)
        placements.forEach((matrix, i) => layer.setMatrixAt(i, matrix))
        layer.name = 'Furnishing-' + key
        layer.receiveShadow = true
        scene.add(layer)
        for (const [i, start, end] of spans) {
          const index = meshes[i].geometry.index
          index.array.fill(0, start, end)
          index.needsUpdate = true
        }
      })
    }
  }
  return { prop, install }
}
