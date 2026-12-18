import * as T from 'three/webgpu'
import { cameraPosition, fog, mix as blend, normalize, positionWorld, uniform, vec3 } from 'three/tsl'
import { V, clamp, mix } from './geometry.js'
import { skyDome } from './sky.js'

// Shared by windows, station fixtures and their pools of light on the snow.
export const darkness = uniform(0)
export const sunset = uniform(0),
  overcast = uniform(0)

function smooth(a, b, v) {
  const x = clamp((v - a) / (b - a))
  return x * x * (3 - 2 * x)
}

// Azimuth from local solar time, winter sun at 45°N. The two fixed lighting
// presets still work as photography modes, independent of the resort clock.
function solar(hour, weather, sun, moon) {
  const phase = ((hour - 12.25) * Math.PI) / 12
  const x = -0.978 * Math.sin(phase),
    z = 0.692 * Math.cos(phase)
  sun.set(x, z - 0.147, z + 0.147).normalize()
  moon.set(-x, -z * 0.63, -z + 0.147).normalize()
  if (weather === 'Clear') sun.set(-0.77, 0.506, 0.38).normalize()
  if (weather === 'Golden hour') sun.set(-0.77, 0.154, 0.38).normalize()
}

// Keyed by elevation, so the same continuous sky passes through alpenglow
// and blue hour on either side of the day. Colours interpolate in linear light.
const palette = [
  // y      zenith   horizon  mist     clouds   sky      bounce   sun      key   hemi  fog/km
  [-0.19, 0x050d29, 0x304b79, 0x19335c, 0x304870, 0x8ba8de, 0x828cbc, 0xb8d6ff, 0.69, 0.66, 0.191],
  [-0.09, 0x102c69, 0xb28ba6, 0x425c90, 0x555e8d, 0x94b5ff, 0xb6a6b7, 0xcbddff, 0.14, 1.02, 0.176],
  [-0.06, 0x15448d, 0xfe9b87, 0x5d73ae, 0xca8294, 0x9fc1ff, 0xcba9bb, 0xff9d6a, 0, 1.19, 0.166],
  [0.01, 0x215591, 0xffaf68, 0x837da6, 0xffaf84, 0x9dbdff, 0xffbb92, 0xff9059, 1.64, 1.26, 0.149],
  [0.16, 0x16539f, 0xffce94, 0x9ba8c6, 0xffd8ad, 0xa4c2ff, 0xffca99, 0xffbe83, 4.53, 1.36, 0.137],
  [0.3, 0x0f4b9a, 0xc9e2ff, 0x88a8d0, 0xfff3ea, 0x9fc3ff, 0xffe2c3, 0xffdfb9, 4.27, 1.39, 0.119],
  [0.55, 0x003881, 0xa1d4ff, 0x789bd4, 0xfffaff, 0x99bcff, 0xfce7d4, 0xffebd7, 3.42, 1.41, 0.108],
]

// Keep the shader's light count fixed across sunset and across resorts.
// Only the nearest station and the nearby counter / terrace need spill.
function practicals(scene) {
  const bulbs = Array.from({ length: 3 }, (_, i) => {
    // A lantern has a broad glass diffuser; softer falloff keeps the post
    // directly behind the lamp from washing out in the pool of light.
    const light = new T.PointLight(0xffb26a, 0, 13, i < 2 ? 1.12 : 1.7)
    scene.add(light)
    return light
  })
  const terminals = []
  let counter,
    hut,
    lanterns = []
  function setResort(world, lifts) {
    lanterns = world.lanterns ?? []
    counter = world.counter
    hut = world.hut
    terminals.length = 0
    for (const line of lifts) {
      if (!line.poles || line.surface) continue
      for (const node of [line.poles[0], line.poles.at(-1)]) {
        const { p, yaw, h, s } = node
        const axis = V(Math.cos(yaw), 0, -Math.sin(yaw))
        const at = V(p[0], h + (line.tram ? 1.18 : 0) - 0.76, p[1])
        at.addScaledVector(V(Math.sin(yaw), 0, Math.cos(yaw)), s ? 3.95 : -3.95)
        terminals.push({ at, axis: axis.multiplyScalar(line.tram ? 2.95 : 4.6) })
      }
    }
  }
  function focus(p) {
    const strength = darkness.value
    const lamp = bulbs[2]
    for (const light of bulbs) light.intensity = 0
    if (!strength || !counter) return
    let closest,
      range = 75 ** 2
    for (const terminal of terminals) {
      const d = p.distanceToSquared(terminal.at)
      if (d < range) {
        closest = terminal
        range = d
      }
    }
    if (closest) {
      for (let i = 0; i < 2; i++) {
        bulbs[i].position.copy(closest.at).addScaledVector(closest.axis, i ? 1 : -1)
        bulbs[i].intensity = strength * 8.8 * (1 - smooth(40 ** 2, 75 ** 2, range))
      }
    }
    const desk = p.distanceToSquared(counter.position) < p.distanceToSquared(hut.position)
    if (desk) counter.localToWorld(lamp.position.set(0, 2.45, 2.1))
    else hut.localToWorld(lamp.position.set(0, 2.8, -1.52))
    lamp.intensity = (desk ? 11 : 17) * strength * (1 - smooth(30, 70, lamp.position.distanceTo(p)))
    // Reuse the two station lamps only when closer to a street entrance.
    // Weight by the next candidate to make a change of pair continuous.
    let first,
      second,
      d1 = Infinity,
      d2 = Infinity,
      d3 = Math.min(22 ** 2, range)
    for (const at of lanterns) {
      const d = p.distanceToSquared(at)
      if (!(d < d3)) continue
      if (d < d1) {
        d3 = Math.min(d3, d2)
        d2 = d1
        second = first
        d1 = d
        first = at
      } else if (d < d2) {
        d3 = Math.min(d3, d2)
        d2 = d
        second = at
      } else d3 = d
    }
    for (let i = 0; i < 2; i++) {
      const at = i ? second : first
      if (!at) continue
      const d = i ? d2 : d1
      bulbs[i].position.copy(at)
      bulbs[i].intensity = strength * 5.2 * smooth(0, 56, d3 - d) * (1 - smooth(11 ** 2, 22 ** 2, d))
    }
  }
  return { setResort, focus }
}

export function daylight(scene, grain, direction, dynamic, shadowStrength, wind) {
  const lamps = practicals(scene)
  const rim = new T.DirectionalLight(0xffddaa)
  const sun = new T.DirectionalLight()
  const hemi = new T.HemisphereLight()
  scene.add(sun, sun.target, hemi, rim)
  sun.castShadow = true
  const span = 68
  Object.assign(sun.shadow.camera, {
    left: -span / 2,
    right: span / 2,
    top: span / 2,
    bottom: -span / 2,
    near: 2,
    far: 218,
  })
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.normalBias = 0.031
  sun.shadow.bias = -0.00016
  sun.shadow.radius = 1.22
  const across = V(),
    up = V()
  function anchorSun(p) {
    // Snap to texels in light space to keep cable and branch shadows stable.
    const unit = span / sun.shadow.mapSize.x
    const target = sun.target.position.copy(p)
    for (const axis of [across, up]) {
      const t = target.dot(axis)
      target.addScaledVector(axis, Math.round(t / unit) * unit - t)
    }
    sun.position.copy(target).addScaledVector(direction.value, 110)
  }
  const top = uniform(new T.Color()),
    low = uniform(new T.Color()),
    haze = uniform(new T.Color()),
    clouds = uniform(new T.Color()),
    density = uniform(0),
    sunshine = uniform(0),
    stars = uniform(0),
    moonlight = uniform(0),
    solarVector = uniform(V()),
    lunarVector = uniform(V()),
    storm = uniform(0)
  const alpenglow = uniform(0)
  // Pool denser air below the tree line. Limit orange forward scattering
  // to the sunward valley so opposing ridges retain their blue silhouettes.
  const w = positionWorld,
    range = w.distance(cameraPosition)
  const valley = w.y.smoothstep(1630, 2760).oneMinus()
  // Integrate a layer of suspended ice between the two elevations.
  // The integral of a triangular profile is piecewise quadratic, so a
  // horizontal view through the valley needs no expensive marching loop.
  function column(y) {
    const d = y.sub(2040).div(168)
    const tail = d.abs().oneMinus().clamp()
    return d.greaterThan(0).select(tail.mul(tail).mul(-0.5).add(1), tail.mul(tail).mul(0.5))
  }
  const rise = w.y.sub(cameraPosition.y).abs()
  const level = w.y.add(cameraPosition.y).mul(0.5).sub(2040).abs().div(168).oneMinus().clamp()
  const integral = column(w.y).sub(column(cameraPosition.y)).abs().mul(168).div(rise.max(0.1))
  const ice = blend(level, integral, rise.smoothstep(0.1, 1)).mul(range.smoothstep(16, 145))
  const fogDistance = range.mul(density)
  const opticalDepth = fogDistance.mul(valley.mul(0.99).add(0.74))
  const intoLight = normalize(w.sub(cameraPosition)).dot(solarVector).clamp().pow(5)
  const veil = ice.mul(fogDistance.mul(1.81).add(storm.mul(0.13))).min(0.78)
  const extinction = opticalDepth.mul(opticalDepth.mul(0.27).add(0.73)).add(veil)
  const mist = extinction.negate().exp().oneMinus()
  const layer = opticalDepth.smoothstep(0.32, 2.18).mul(valley.mul(0.16).add(0.16))
  const air = blend(haze, low, layer.add(intoLight.mul(0.28)).add(ice.mul(0.29)).clamp())
  const forward = intoLight.mul(sunshine).mul(ice.mul(0.33).add(0.34))
  const scattering = blend(vec3(1, 0.84, 0.63), vec3(1.45, 0.67, 0.27), alpenglow).mul(forward)
  scene.fogNode = fog(air.add(scattering), mist)
  const sky = skyDome(grain, wind, {
    top,
    low,
    haze,
    clouds,
    solarVector,
    lunarVector,
    storm,
    stars,
    moonlight,
    sunshine,
    alpenglow,
  })
  scene.add(sky)
  let preset,
    currentHour = 9
  const tint = new T.Color()
  const channels = [top.value, low.value, haze.value, clouds.value, hemi.color, hemi.groundColor, sun.color]
  function setHour(hour, force = false) {
    if (!force && currentHour === hour) return
    currentHour = hour
    const light = solarVector.value,
      moon = lunarVector.value
    solar(hour, preset, light, moon)
    const y = light.y
    alpenglow.value = storm.value ? 0 : smooth(-0.06, 0.011, y) * (1 - smooth(0.14, 0.335, y))
    sunset.value = alpenglow.value
    overcast.value = storm.value
    const night = y < -0.06
    direction.value.copy(night ? moon : light)
    direction.value.y = Math.max(direction.value.y, 0.13)
    direction.value.normalize()
    across.set(direction.value.z, 0, -direction.value.x).normalize()
    up.crossVectors(direction.value, across)
    rim.position.set(-direction.value.x, 0.21, -direction.value.z)
    let i = 1
    while (i < palette.length - 1 && palette[i][0] < y) i++
    const a = palette[i - 1],
      b = palette[i],
      k = clamp((y - a[0]) / (b[0] - a[0]))
    channels.forEach((color, j) => color.setHex(a[j + 1]).lerp(tint.setHex(b[j + 1]), k))
    sun.intensity = mix(a[8], b[8], k)
    hemi.intensity = mix(a[9], b[9], k) * (1 - 0.055 * smooth(0, 0.31, y))
    density.value = mix(a[10], b[10], k) * 0.001
    darkness.value = 1 - smooth(-0.07, 0.14, y)
    const day = smooth(-0.17, 0.17, y)
    rim.color.setHex(0xa5bef7).lerp(tint.setHex(0xffe8ce), day)
    rim.intensity = mix(0.265, 0.51, day) * smooth(0, 0.06, Math.abs(y + 0.06))
    sunshine.value = smooth(-0.06, 0.045, y) * (1.4 - 0.4 * smooth(0.16, 0.36, y))
    stars.value = 1 - smooth(-0.24, -0.06, y)
    moonlight.value = 1 - smooth(-0.14, -0.04, y)
    shadowStrength.value = night ? 0.41 * smooth(0, 0.5, sun.intensity) : smooth(0, 2.4, sun.intensity)
    const d = ((hour - 9) * Math.PI) / 12
    wind.value.set(0.56 * Math.sin(d), 0.25 * (Math.cos(d) - 1))
    if (storm.value) {
      const greys = [0x647891, 0xc5cee0, 0x8597b5, 0xc4d3e1, 0xd5deff, 0xacc1de]
      greys.forEach((color, j) => channels[j].lerp(tint.setHex(color), day))
      sunshine.value = stars.value = moonlight.value = 0
      shadowStrength.value *= 0.25
      density.value = 0.00057
      sun.intensity *= 0.12
      hemi.intensity *= 1.58
      rim.intensity *= 0.2
    }
  }
  function weather(type, shadows) {
    preset = type
    storm.value = type === 'Snowfall' ? 1 : 0
    dynamic.value = shadows ? 1 : 0
    setHour(currentHour, true)
  }
  function focus(p) {
    sky.position.copy(p)
    anchorSun(p)
    lamps.focus(p)
  }
  return { sun, focus, weather, setHour, alpenglow, setResort: lamps.setResort }
}
