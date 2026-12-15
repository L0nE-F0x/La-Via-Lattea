import * as T from 'three/webgpu'
import {
  cameraPosition,
  fog,
  mix as blend,
  normalize,
  positionLocal,
  positionWorld,
  texture,
  uniform,
  vec2,
  vec3,
} from 'three/tsl'
import { V, clamp, mix, random } from './geometry.js'

// Shared by windows, station fixtures and their pools of light on the snow.
export const darkness = uniform(0)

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
  if (weather === 'Golden hour') sun.set(-0.77, 0.232, 0.38).normalize()
}

// Keyed by elevation, so the same continuous sky passes through alpenglow
// and blue hour on either side of the day. Colours interpolate in linear light.
const palette = [
  // y      zenith   horizon  mist     clouds   sky      bounce   sun      key   hemi  fog/km
  [-0.19, 0x040a20, 0x293f64, 0x122343, 0x26365a, 0x728bcd, 0x787aaf, 0xb7d5ff, 0.52, 0.52, 0.227],
  [-0.09, 0x0b2055, 0x967e98, 0x384e80, 0x4e5885, 0x92adfc, 0xb990a7, 0xcbddff, 0.12, 0.78, 0.213],
  [-0.06, 0x133471, 0xd89899, 0x626496, 0xb08197, 0x96afff, 0xca93a6, 0xff9d6a, 0, 0.96, 0.195],
  [0.01, 0x214580, 0xffb07d, 0x967899, 0xff9e81, 0xa0aff9, 0xffbb8e, 0xff9156, 1.53, 1.31, 0.183],
  [0.21, 0x204d94, 0xffd9b6, 0xb4a6c3, 0xffd5b5, 0xa2b4ff, 0xffcca2, 0xffce98, 4.43, 1.45, 0.144],
  [0.34, 0x083b8d, 0xc4d8f8, 0x92a8d3, 0xfff5ed, 0x9bb8ff, 0xffe2c3, 0xffe1c1, 4.32, 1.49, 0.119],
  [0.55, 0x003186, 0x97c3f8, 0x809bd4, 0xfffaff, 0x99b6ff, 0xffebd7, 0xffead4, 3.48, 1.43, 0.106],
]

// A stereographic projection covers the whole visible hemisphere, avoiding
// a polar seam and glitter from subpixel hash noise when looking around.
function starMap() {
  const rng = random(13731)
  const c = document.createElement('canvas')
  c.width = c.height = 2048
  const ctx = c.getContext('2d')
  for (let i = 0; i < 6900; i++) {
    const x = rng() * 2048,
      y = rng() * 2048,
      mag = rng() ** 5
    ctx.fillStyle = i % 7 ? '#cfdefe' : '#ffd6b9'
    ctx.globalAlpha = 0.27 + 0.72 * mag
    const radius = 0.39 + 0.91 * mag
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, Math.PI * 2)
    ctx.fill()
    if (mag > 0.8) {
      ctx.globalAlpha = 0.09
      ctx.beginPath()
      ctx.arc(x, y, radius * 2.1, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  return new T.CanvasTexture(c)
}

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
  let counter, hut
  function setResort(world, lifts) {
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
  const w = positionWorld,
    range = w.distance(cameraPosition)
  // Haze pools in valleys, leaving peaks clearer above the tree line.
  const opticalDepth = range.mul(density).mul(blend(1.29, 0.83, w.y.smoothstep(1750, 2720)))
  const mist = opticalDepth.mul(opticalDepth.mul(0.43).add(0.71)).negate().exp().oneMinus()
  const intoLight = normalize(w.sub(cameraPosition)).dot(solarVector).max(0).pow(5)
  const air = blend(haze, low, opticalDepth.smoothstep(0.42, 2.38).add(intoLight.mul(0.48)).clamp())
  scene.fogNode = fog(air, mist)
  const skyMat = new T.MeshBasicNodeMaterial({ side: T.BackSide, fog: false, depthWrite: false })
  const eye = normalize(positionLocal)
  const grad = eye.y.max(0).mul(-5.5).exp().oneMinus()
  const sunlight = eye.dot(solarVector).clamp()
  const skyColor = blend(low, top, grad)
  // Broken high cirrus and a bank of heavier cloud above the peaks.
  const cloudUV = eye.xz.div(eye.y.max(0.004).add(0.236)).add(wind)
  const weatherMap = texture(grain, cloudUV.mul(0.094))
  const cirrus = texture(grain, cloudUV.mul(vec2(0.43, 0.64)).add(weatherMap.b.mul(0.085)))
  const wisps = weatherMap.b.mul(0.46).add(cirrus.b.mul(0.39)).add(cirrus.r.mul(0.23))
  const bank = texture(grain, cloudUV.mul(0.29).add(vec2(0.34, 0.12)))
    .b.mul(eye.y.smoothstep(0.088, 0.39).oneMinus())
    .mul(0.124)
  const cloudMask = wisps
    .add(bank)
    .add(storm.mul(0.23))
    .smoothstep(0.684, 0.92)
    .mul(eye.y.smoothstep(0.01, 0.126))
  const glow = sunlight
    .pow(11)
    .mul(0.23)
    .add(sunlight.pow(125).mul(0.44))
    .add(sunlight.pow(1200).mul(1.44))
    .add(sunlight.smoothstep(0.99991, 0.99995).mul(2.85))
  const map = texture(starMap(), eye.xz.div(eye.y.max(0).add(1)).mul(0.5).add(0.5))
  const heavens = map.rgb.mul(map.a).mul(eye.y.smoothstep(0.025, 0.24)).mul(stars)
  const alignment = eye.dot(lunarVector).clamp()
  const phaseUV = eye.sub(lunarVector).xy
  const maria = texture(grain, phaseUV.mul(6.5)).b
  const moon = alignment
    .smoothstep(0.99979, 0.99983)
    .mul(maria.mul(1.12).add(0.48))
    .add(alignment.pow(480).mul(0.28))
    .add(alignment.pow(24).mul(0.11))
  const disc = vec3(0.71, 0.84, 1).mul(moonlight).mul(moon)
  const underCloud = clouds.mul(blend(0.8, 1.04, wisps.smoothstep(0.65, 0.83)))
  skyMat.colorNode = blend(skyColor.add(heavens).add(disc), underCloud, cloudMask.mul(0.91)).add(
    vec3(1, 0.795, 0.581).mul(glow).mul(sunshine).mul(cloudMask.mul(0.6).oneMinus()),
  )
  const sky = new T.Mesh(new T.SphereGeometry(24300, 40, 24), skyMat)
  sky.renderOrder = 100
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
    hemi.intensity = mix(a[9], b[9], k)
    density.value = mix(a[10], b[10], k) * 0.001
    darkness.value = 1 - smooth(-0.07, 0.14, y)
    const day = smooth(-0.17, 0.17, y)
    rim.color.setHex(0xa5bef7).lerp(tint.setHex(0xffe8ce), day)
    rim.intensity = mix(0.18, 0.76, day) * smooth(0, 0.06, Math.abs(y + 0.06))
    sunshine.value = smooth(-0.06, 0.045, y) * (1.61 - 0.61 * smooth(0.16, 0.36, y))
    stars.value = 1 - smooth(-0.24, -0.06, y)
    moonlight.value = 1 - smooth(-0.14, -0.04, y)
    shadowStrength.value = night ? 0.41 * smooth(0, 0.5, sun.intensity) : smooth(0, 2.4, sun.intensity)
    const d = ((hour - 9) * Math.PI) / 12
    wind.value.set(0.56 * Math.sin(d), 0.25 * (Math.cos(d) - 1))
    if (storm.value) {
      const greys = [0x80869c, 0xc5cee0, 0x868aad, 0xbec5d6, 0xd5deff, 0xabbad6]
      greys.forEach((color, j) => channels[j].lerp(tint.setHex(color), day))
      sunshine.value = stars.value = moonlight.value = 0
      shadowStrength.value *= 0.25
      density.value = 0.00063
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
  return { sun, focus, weather, setHour, setResort: lamps.setResort }
}
