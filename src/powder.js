import * as T from 'three/webgpu'
import { normalWorldGeometry, transformNormalToView, vec3 } from 'three/tsl'
import { clamp, mix, random } from './geometry.js'
import { darkness } from './daylight.js'
import { snowContact, snowRush } from './snow-contact.js'
import { pisteThickness } from './snow-surface.js'
import { releaseAfterUpload } from './texture-memory.js'

// Integrate a small, turbulent sphere of suspended powder along the view
// ray. Reuse that optical depth for each billow instead of raymarching
// each particle on the GPU. The denser core scatters less skylight.
let mist
function buildCloudPixels(n) {
  const pixels = new Uint8Array(n * n * 4)
  const rng = random(1161628)
  const field = Float32Array.from({ length: 32 ** 3 }, () => rng())
  const at = (x, y, z) => field[(x & 31) + ((y & 31) << 5) + ((z & 31) << 10)]
  function density(x, y, z) {
    const a = Math.floor(x),
      b = Math.floor(y),
      c = Math.floor(z)
    const u = x - a,
      v = y - b
    const layer = (k) =>
      mix(mix(at(a, b, k), at(a + 1, b, k), u), mix(at(a, b + 1, k), at(a + 1, b + 1, k), u), v)
    return mix(layer(c), layer(c + 1), z - c)
  }
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * 2) / n - 1,
        y = ((j + 0.5) * 2) / n - 1
      const radius = 1 - x * x - y * y
      let depth = 0
      if (radius > 0)
        for (let k = 0; k < 13; k++) {
          const z = (k - 6) / 6
          if (z * z >= radius) continue
          const d =
            density(x * 3.8, y * 3.8, z * 3.8) * 0.63 +
            density(x * 13, y * 13, z * 13) * 0.26 +
            density(x * 41, y * 41, z * 41) * 0.11
          depth += clamp((d - 0.34) * 2.8) * Math.sqrt(radius - z * z)
        }
      const index = 4 * (i + j * n)
      pixels[index] = 250 - 3.15 * depth
      pixels[index + 1] = 253 - 2.31 * depth
      pixels[index + 2] = 255 - 0.64 * depth
      pixels[index + 3] = (1 - Math.exp(-depth * 0.25)) * (212 + 43 * rng())
    }
  return pixels
}
export function cloudMap() {
  if (mist) return mist
  const n = 128
  const map = new T.DataTexture(buildCloudPixels(n), n, n, T.RGBAFormat)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  releaseAfterUpload(map, (tex) => {
    tex.image.data = buildCloudPixels(n)
    tex.needsUpdate = true
  })
  mist = map
  return map
}

export function particles(scene, geometry, capacity, map = null) {
  const color = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  color.setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('color', color)
  const options = { vertexColors: true, transparent: true, depthWrite: false, map }
  // Individual chips are solid. Bias their normals towards the sky for
  // scattered skylight, but let the facets turn with the tumbling ice.
  const material = map ? new T.MeshBasicMaterial(options) : new T.MeshLambertNodeMaterial(options)
  if (!map)
    material.normalNode = transformNormalToView(
      normalWorldGeometry
        .mul(0.54)
        .add(vec3(0, 1, 0))
        .normalize(),
    )
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.count = 0
  mesh.visible = false
  mesh.frustumCulled = false
  scene.add(mesh)
  mesh.updateMatrix()
  mesh.updateMatrixWorld(true)
  mesh.matrixAutoUpdate = false
  const matArr = mesh.instanceMatrix.array
  const colArr = color.array
  function draw(x, y, z, width, height, alpha, shade, orientation, spin) {
    const idx = mesh.count
    if (idx === capacity || alpha <= 0) return
    const o = idx * 16
    if (orientation) {
      const qx = orientation.x,
        qy = orientation.y,
        qz = orientation.z,
        qw = orientation.w
      const xx = qx * qx,
        yy = qy * qy,
        zz = qz * qz
      const xy = qx * qy,
        xz = qx * qz,
        yz = qy * qz
      const wx = qw * qx,
        wy = qw * qy,
        wz = qw * qz
      const r00 = 1 - 2 * (yy + zz),
        r10 = 2 * (xy + wz),
        r20 = 2 * (xz - wy)
      const r01 = 2 * (xy - wz),
        r11 = 1 - 2 * (xx + zz),
        r21 = 2 * (yz + wx)
      const r02 = 2 * (xz + wy),
        r12 = 2 * (yz - wx),
        r22 = 1 - 2 * (xx + yy)
      const cs = Math.cos(spin),
        sn = Math.sin(spin)
      matArr[o] = (r00 * cs + r01 * sn) * width
      matArr[o + 1] = (r10 * cs + r11 * sn) * width
      matArr[o + 2] = (r20 * cs + r21 * sn) * width
      matArr[o + 3] = 0
      matArr[o + 4] = (r01 * cs - r00 * sn) * height
      matArr[o + 5] = (r11 * cs - r10 * sn) * height
      matArr[o + 6] = (r21 * cs - r20 * sn) * height
      matArr[o + 7] = 0
      matArr[o + 8] = r02 * width
      matArr[o + 9] = r12 * width
      matArr[o + 10] = r22 * width
      matArr[o + 11] = 0
    } else {
      const a = spin,
        b = 0.31 * spin,
        g = 0.65 * spin
      const ca = Math.cos(a),
        sa = Math.sin(a)
      const cb = Math.cos(b),
        sb = Math.sin(b)
      const cg = Math.cos(g),
        sg = Math.sin(g)
      const ae = ca * cg,
        af = ca * sg,
        be = sa * cg,
        bf = sa * sg
      matArr[o] = cb * cg * width
      matArr[o + 1] = (af + be * sb) * width
      matArr[o + 2] = (bf - ae * sb) * width
      matArr[o + 3] = 0
      matArr[o + 4] = -cb * sg * height
      matArr[o + 5] = (ae - bf * sb) * height
      matArr[o + 6] = (be + af * sb) * height
      matArr[o + 7] = 0
      matArr[o + 8] = sb * width
      matArr[o + 9] = -sa * cb * width
      matArr[o + 10] = ca * cb * width
      matArr[o + 11] = 0
    }
    matArr[o + 12] = x
    matArr[o + 13] = y
    matArr[o + 14] = z
    matArr[o + 15] = 1
    const c = idx * 4
    colArr[c] = shade
    colArr[c + 1] = shade
    colArr[c + 2] = shade
    colArr[c + 3] = alpha
    mesh.count = idx + 1
  }
  function finish() {
    const n = mesh.count
    mesh.visible = n > 0
    if (!n) return
    color.clearUpdateRanges()
    color.addUpdateRange(0, n * 4)
    color.needsUpdate = true
    mesh.instanceMatrix.clearUpdateRanges()
    mesh.instanceMatrix.addUpdateRange(0, n * 16)
    mesh.instanceMatrix.needsUpdate = true
  }
  return { mesh, draw, finish }
}

// A free-running world-space particle pool. Chips follow ballistic arcs,
// mist loses momentum in the air and drifts with the wind. Stopping or
// jumping cuts off emission but leaves the cloud from the last turn behind.
export function powderSpray(scene, camera, terrain, prefs, pisteHeight) {
  const H = terrain.height
  const small = globalThis.matchMedia?.('(pointer:coarse)').matches
  const reduced = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')
  const rng = random(92103)
  const clouds = particles(scene, new T.PlaneGeometry(1, 1), small ? 125 : 234, cloudMap())
  const chips = particles(scene, new T.IcosahedronGeometry(1, 0), small ? 1080 : 2240)
  const blue = new T.Color(0x526996)
  // Use the same coarse canopy stamp as the ground. A plume leaving
  // the trees should not turn white until it crosses into open light.
  function shade(x, z) {
    const atlas = terrain.shade
    if (!atlas?.texture) return 1
    const { data, width: n } = atlas.texture.image
    const u = (0.5 + (x - atlas.origin.value.x) / atlas.width) * n - 0.5
    const v = (0.5 + (z - atlas.origin.value.y) / atlas.width) * n - 0.5
    const i = Math.floor(u),
      j = Math.floor(v),
      k = i + j * n
    if (i < 0 || i >= n - 1 || j < 0 || j >= n - 1) return 1
    const a = mix(data[k], data[k + 1], u - i)
    const b = mix(data[k + n], data[k + n + 1], u - i)
    return 1 - (0.53 * mix(a, b, v - j)) / 255
  }
  const pool = Array.from({ length: small ? 500 : 1120 }, () => ({ life: 0 }))
  let cursor = 0,
    activeCount = 0,
    cost = 0,
    haze = 0,
    lastTime = 0,
    x0 = 0,
    z0 = 0
  const snowfall = Array.from({ length: small ? 565 : 1150 }, () => ({
    x: rng() * 40,
    z: rng() * 40,
    y: rng() * 19,
    speed: 1.33 + rng() * 1.49,
    size: 0.009 + rng() * 0.024,
  }))
  const mod = (x, n) => x - n * Math.floor(x / n)
  function flurries(x, z, t) {
    const h = H(x, z)
    const storm = prefs.weather === 'Snowfall'
    if (storm)
      for (const f of snowfall) {
        const X = x + mod(f.x - x + t * 1.46 + Math.sin(0.82 * t + f.x) * 0.38, 40) - 20
        const Z = z + mod(f.z - z + t * 0.33 + Math.sin(0.43 * t + f.z) * 0.35, 40) - 20
        const y = h + mod(f.y - t * f.speed - h, 19) - 5
        const fade = clamp((20 - Math.max(Math.abs(X - x), Math.abs(Z - z))) * 0.21)
        chips.draw(X, y, Z, f.size, f.size * 1.14, 0.78 * fade, 1, null, f.x + t)
      }
    // Snow streaming low across exposed ground. Keep the origin in world
    // space so a stationary plume doesn't follow the chase camera.
    const wind = storm ? 1 : clamp((h - 2100) / 330)
    if (!wind) return
    for (let i = 0; i < 10; i++) {
      const X = x + mod(i * 38.1 - x + t * 4.3, 59) - 29.5
      const Z = z + mod(i * 7.98 - z + t * 1.1, 59) - 29.5
      const fade = clamp((29 - Math.hypot(X - x, Z - z)) * 0.18)
      if (!fade) continue
      const puff = wind * fade * (0.46 + 0.42 * Math.sin(0.83 * t + 2.38 * i))
      clouds.draw(
        X,
        H(X, Z) + 0.18,
        Z,
        5 + i * 0.17,
        0.76 + i * 0.047,
        0.26 * puff,
        1,
        camera.quaternion,
        0.11 * Math.sin(t + i),
      )
    }
  }
  return function spray(p, t, yaw, edge, slip, speed, riding, air, surface, landing = null) {
    const [x, z] = landing?.p ?? p
    const elapsed = t - lastTime
    const moved = (x - x0) ** 2 + (z - z0) ** 2
    if (elapsed < 0 || elapsed > 0.6 || moved > 100) {
      if (activeCount) {
        for (const item of pool) item.life = 0
        activeCount = 0
      }
      haze = cost = 0
      x0 = x
      z0 = z
    }
    const dt = clamp(elapsed, 0, 0.125)
    lastTime = t
    clouds.mesh.material.color.setHex(0xffffff).lerp(blue, darkness.value)
    chips.mesh.count = clouds.mesh.count = 0
    flurries(x, z, t)
    if (riding && !air && (speed > 1 || landing)) {
      const { loose, skid, load } = snowContact(edge, slip, surface)
      const fast = landing || reduced?.matches || prefs.motion === 'Reduced' ? 0 : snowRush(speed)
      const quality = small || prefs.quality === 'Performance' ? 0.43 : 1
      let broadside, bias, kick
      if (landing) {
        // One impulse at the measured contact, even when several physics
        // ticks fit in one frame. The angle already accounts for switch.
        yaw = landing.yaw
        slip = landing.skid
        speed = landing.speed
        const impact = clamp(landing.impact / 5)
        bias = clamp((-Math.sin(slip) * speed) / 8, -1, 1)
        broadside = Math.abs(bias)
        const amount = quality * impact * (1 + 0.6 * broadside)
        cost = Math.round((50 + 22 * loose) * amount)
        haze = Math.round((6 + 4 * loose) * amount)
        kick = 0.24 + 0.35 * impact + 0.12 * broadside
      } else {
        // Shear a narrow wake off both sides of a fast, flat board.
        // Keep a full brake inside the existing pooled particle budget.
        const energy = clamp(speed / 15) * clamp(0.097 + load + 0.27 * loose + 0.32 * fast)
        cost += quality * (530 + 830 * loose) * energy * dt
        haze += quality * (75 + 55 * loose) * energy * dt
        // A carve sheds snow at the tail. A sideways stop engages the
        // whole running length. Let the working edge pick the spray side.
        broadside = clamp((skid - 0.12) / 0.84)
        bias = clamp(edge * 3.5, -1, 1)
        kick = 0.39 + 0.84 * mix(energy, Math.sqrt(energy), broadside)
      }
      kick *= 0.95 + 0.28 * loose
      const u = Math.sin(yaw),
        v = Math.cos(yaw)
      const a = Math.sin(yaw + slip),
        b = Math.cos(yaw + slip)
      const span = landing ? 1 : broadside
      const tail = mix(-0.71, -0.63, span)
      const length = mix(0.58, 1.26, span)
      // Sample the raised ribbon once for this short burst. Its lip can
      // still support the rider where the snow has already turned loose.
      const rise = pisteHeight?.(x, z) ?? pisteThickness * surface.groomed
      const height = landing ? 0.035 : 0.05
      const wake = landing ? clamp(landing.impact / 5) : Math.max(load, fast * 0.58) * clamp(speed / 10)
      const moisture = surface.wetness
      const lifetime = (1 - 0.29 * moisture) * (landing ? 0.6 : 1)
      // Powder already sheds more particles. Give a firm edge a denser
      // fine spray but keep a clear view when the whole board digs in.
      const mistAlpha =
        (0.22 + 0.055 * loose + 0.22 * wake * (1 - loose)) * (1 - 0.35 * moisture) * (1 - 0.38 * broadside)
      const crystal = (1 + 0.25 * loose) * (1 + 0.52 * broadside + 0.29 * fast)
      while (cost >= 1 || haze >= 1) {
        const dust = haze >= 1
        if (dust) haze--
        else cost--
        const item = pool[cursor]
        cursor = (cursor + 1) % pool.length
        if (!item.life) activeCount++
        const side = rng() * 2 - 1 < bias ? 1 : -1
        const fraction = landing ? 1 : rng()
        const along = tail + rng() * length
        const contact = 0.135 + 0.038 * along * along
        item.x = mix(x0, x, fraction) + a * along + side * b * contact
        item.z = mix(z0, z, fraction) + b * along - side * a * contact
        // Compression pushes snow out from both edges. A skid throws
        // more of it in the direction of motion across the deck.
        const high = rng() ** 2
        const outward = (landing ? side : -side) * kick * (dust ? 2.37 + 4.94 * rng() : 1.8 + 5.85 * rng())
        const forward = speed * (landing ? 0.15 + 0.23 * rng() : 0.24 + 0.36 * rng() + 0.24 * broadside)
        const fan = along * broadside * kick * (dust ? 4.6 : 8.5)
        item.vx = u * forward + b * outward + a * fan
        item.vz = v * forward - a * outward + b * fan
        const ground = H(item.x, item.z)
        const slope = (H(item.x + item.vx * 0.14, item.z + item.vz * 0.14) - ground) / 0.14
        item.rise = rise
        item.y = ground + rise + height
        // Keep the veil below the arcing fragments as the edge digs in.
        const loft = dust ? (0.74 + 2.56 * high) * (1 - 0.38 * broadside) : 1.04 + 3.59 * high
        item.vy = slope + kick * loft
        item.dust = dust
        item.wake = wake
        item.age = 0
        item.life = (dust ? 0.43 + rng() * 0.48 : 0.36 + rng() * 0.47) * lifetime
        item.size = dust
          ? (0.46 + rng() * 0.67) * (0.84 + 0.24 * loose)
          : (0.004 + rng() ** 3 * 0.013) * crystal
        item.alpha = dust ? mistAlpha : 0.65 + 0.32 * rng()
        item.phase = 6.28 * rng()
        item.born = dt * (1 - fraction)
      }
    }
    x0 = x
    z0 = z
    if (activeCount) {
      for (const item of pool) {
        if (!item.life) continue
        const step = item.born ?? dt
        item.born = null
        item.age += step
        const f = item.age / item.life
        if (f >= 1) {
          item.life = 0
          activeCount--
          continue
        }
        const dust = item.dust
        if (dust) {
          // Integrate exponential drag exactly so a low frame rate leaves
          // the same plume, including partially elapsed birth frames.
          const drag = 1 - Math.exp(-3.08 * step)
          const span = drag / 3.08
          item.x += item.vx * span + 0.91 * (step - span)
          item.z += item.vz * span + 0.26 * (step - span)
          item.y += item.vy * span - 0.42 * (step - span)
          item.vx = mix(item.vx, 0.91, drag)
          item.vz = mix(item.vz, 0.26, drag)
          item.vy = mix(item.vy, -0.42, drag)
        } else {
          item.x += item.vx * step
          item.z += item.vz * step
          item.y += step * (item.vy - 4.905 * step)
          item.vy -= 9.81 * step
        }
        const ground = H(item.x, item.z) + item.rise
        if (item.y < ground) {
          if (!dust) {
            item.life = 0
            activeCount--
            continue
          }
          item.y = ground + 0.013
        }
        const alpha = item.alpha * (1 - f * f)
        const eye = camera.position
        const d2 = (item.x - eye.x) ** 2 + (item.y - eye.y) ** 2 + (item.z - eye.z) ** 2
        if (dust) {
          // A short, dense sheet of snow fans out from the cut. It loses
          // its shape in the wind as the fine crystals settle.
          const sheet = item.wake * (1 - f) ** 3
          const r = item.size * (0.17 + 0.37 * sheet + 1.41 * Math.sqrt(f))
          // Fade soft billows before they clip the chase camera. Dense
          // crystals still show through the more translucent wake.
          const clear = clamp((d2 - r * r * 0.59) / 5.21)
          const light =
            (0.71 + 0.25 * clamp((item.y - ground) * 2) + 0.068 * Math.cos(item.phase)) * shade(item.x, item.z)
          clouds.draw(
            item.x,
            // Let the thin skirt meet the ground. Cutting the bright
            // centre of a billow at the snow plane leaves a straight seam.
            Math.max(item.y, ground + (0.29 + 0.06 * sheet) * r),
            item.z,
            r * (1.18 + 0.67 * sheet),
            r * (1 - 0.25 * sheet),
            alpha * (1 - 0.48 * f) * clear,
            light,
            camera.quaternion,
            item.phase * (1 - 0.9 * item.wake) + f * 0.68,
          )
        } else {
          const clear = clamp((d2 - 0.24) / 1.91)
          const r = item.size * (1 - 0.55 * f) * (0.52 + 0.48 * clear)
          chips.draw(item.x, item.y, item.z, r, r * 1.38, alpha * clear, 1.18, null, item.phase + f * 12)
        }
      }
    }
    chips.finish()
    clouds.finish()
  }
}
