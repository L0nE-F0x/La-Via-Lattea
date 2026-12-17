import { person } from './people.js'
import { attachEquipment, kitPrint } from './equipment.js'
import { interiorShading, finishMaterial } from './interior-shading.js'
import { windowViews } from './window-view.js'
import { roomProps } from './room-props.js'
import { loft } from './snowgear.js'
import * as T from 'three/webgpu'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Batch, clamp, label, mesh, random } from './geometry.js'
import { Craft, timber, stone, glow, grain } from './craft.js'
import { slideBox } from './contacts.js'
import { deflect } from './motion.js'
import { partnerShopByKey } from './sestriere-shops.js'
import { alpineRoomByService, alpineRoomRug, furnishAlpineRoom } from './alpine-rooms.js'
import { applyLoadedImage, freezeStatic, loadBitmapImage, releaseAfterUpload } from './texture-memory.js'

const walnut = 0x653922,
  oak = 0xbc8150,
  spruce = 0x93552c,
  brass = 0xe0ac58,
  iron = 0x27272b
const cream = 0xfff1da,
  wine = 0x9d2428,
  fir = 0x16665a,
  ink = 0x14354e
const halfPi = Math.PI / 2

// A room lives in metres in its own scene. The outdoor simulation stays
// anchored at the threshold, including the map marker and any active pin.
export function moveInside({ p, boxes }, body, dt) {
  const [u, v] = p
  const x = u + body.vx * dt,
    z = v + body.vz * dt
  p[0] = clamp(x, -4.99, 4.99)
  p[1] = clamp(z, -3.34, 3.48)
  for (const box of boxes) slideBox(p, box, 0.305)
  deflect(body, p[0] - x, p[1] - z)
  return Math.hypot(p[0] - u, p[1] - v)
}

function countMeshes(root) {
  if (!root) return 0
  let n = 0
  root.traverse((o) => {
    if (o.isMesh && o.visible) n++
  })
  return n
}

export function viewInside(room, view, heading, look, air, step, speed, time, hour) {
  const { camera, light, fire, hearth } = room
  let camChanged = false
  if (camera.aspect !== view.camera.aspect) {
    camera.aspect = view.camera.aspect
    camera.updateProjectionMatrix()
    camChanged = true
  }
  const [x, z] = room.p
  const bob = air ? 0 : Math.sin(2 * step) * 0.018 * clamp(speed / 2)
  const py = 1.59 + air + bob
  const rx = look - 0.055
  const ry = heading + Math.PI
  if (
    camera.position.x !== x ||
    camera.position.y !== py ||
    camera.position.z !== z ||
    camera.rotation.x !== rx ||
    camera.rotation.y !== ry
  ) {
    camChanged = true
  }
  camera.position.set(x, py, z)
  camera.rotation.set(rx, ry, 0, 'YXZ')
  const sun = view.daylight ?? clamp(Math.min(hour - 6, 19 - hour) / 2)
  room.daylight.opacity = sun
  room.sun.intensity = sun * (view.terrain?.sun.intensity ?? 3.5) * 0.83
  light.intensity = 0.56 + sun * 0.64
  for (const source of room.sky) source.intensity = 0.18 + 5.6 * sun
  const state = (room._cacheState ??= {
    pendantBaked: false,
    sunBaked: false,
    mirrorBaked: false,
    sceneChildren: -1,
    clerkMeshes: -1,
    clerkYaw: NaN,
    clerkBreath: NaN,
    lastSun: NaN,
    lastHour: NaN,
    lastTime: NaN,
  })
  const sceneChildren = room.scene.children.length
  let clerkMoved = false
  let clerkMeshes = 0
  if (room.clerk) {
    const { root, pose } = room.clerk
    const yaw = Math.PI - clamp(Math.atan2(x - root.position.x, root.position.z - z), -0.85, 0.85)
    root.rotation.y = yaw
    const breath = Math.sin(time * 1.72)
    pose(0.09 * breath, 0, 0, 0, 0, 0, time)
    clerkMeshes = countMeshes(root)
    if (
      clerkMeshes !== state.clerkMeshes ||
      Math.abs(yaw - state.clerkYaw) > 0.008 ||
      Math.abs(breath - state.clerkBreath) > 0.08
    ) {
      clerkMoved = true
      state.clerkMeshes = clerkMeshes
      state.clerkYaw = yaw
      state.clerkBreath = breath
    }
  }
  const propsChanged = sceneChildren !== state.sceneChildren
  const hourChanged = Math.abs(hour - state.lastHour) > 0.002
  const sunChanged = Math.abs(sun - state.lastSun) > 1e-4
  const needPendantShadow = !state.pendantBaked || propsChanged || clerkMoved
  const needSunShadow = sun > 0 && (!state.sunBaked || propsChanged || clerkMoved || hourChanged)
  room.pendant.shadow.needsUpdate = needPendantShadow
  room.sun.shadow.needsUpdate = needSunShadow
  if (needPendantShadow) state.pendantBaked = true
  if (needSunShadow) state.sunBaked = true
  state.sceneChildren = sceneChildren
  state.lastHour = hour
  state.lastSun = sun
  if (fire) {
    const flicker = Math.sin(time * 8.4) * 0.13 + Math.sin(time * 19.2) * 0.084
    for (let i = 0; i < fire.length; i++) {
      const baseX = fire[i].userData.baseX ?? 0
      fire[i].scale.y = 1 + flicker * 0.36 + 0.145 * Math.sin(time * (5.2 + i) + i * 2.09)
      fire[i].position.x = baseX + 0.029 * Math.sin(6.1 * time + i * 1.7)
    }
    hearth.intensity = 6 + flicker * 5
  }
  const animated = Boolean(fire || room.clerk) && time !== state.lastTime
  room.mirrorDirty = !state.mirrorBaked || camChanged || sunChanged || propsChanged || animated
  state.mirrorBaked = true
  state.lastTime = time
  view.drawInterior(room, hour)
}

function painted(w, h, paint) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d'))
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return releaseAfterUpload(map, () => {
    c.width = w
    c.height = h
    paint(c.getContext('2d'))
    map.needsUpdate = true
  })
}

// The panorama is painted once for the counter, in the same limited
// colours as the prints on the rider equipment. Preskige replaces the
// generic skyline with an alpine Sestriere / Cit Roc piste trail map.
function panorama(shop, partner = null) {
  if (partner === 'school') {
    return painted(1024, 224, (g) => {
      const sky = g.createLinearGradient(0, 0, 0, 150)
      sky.addColorStop(0, '#2a537d')
      sky.addColorStop(0.65, '#8fb8d6')
      sky.addColorStop(1, '#e8f1f8')
      g.fillStyle = sky
      g.fillRect(0, 0, 1024, 224)
      const poly = (fill, pts) => {
        g.fillStyle = fill
        g.beginPath()
        for (const [x, y] of pts) g.lineTo(x, y)
        g.closePath()
        g.fill()
      }
      // Sestriere basin peaks: Fraiteve, Banchetta, Sises and Colle slope.
      poly('#5b7c9c', [
        [0, 224],
        [0, 118],
        [156, 44],
        [292, 92],
        [454, 30],
        [612, 82],
        [778, 38],
        [930, 88],
        [1024, 62],
        [1024, 224],
      ])
      poly('#f4f7fb', [
        [0, 224],
        [0, 146],
        [156, 48],
        [244, 110],
        [454, 34],
        [562, 102],
        [778, 42],
        [882, 104],
        [1024, 88],
        [1024, 224],
      ])
      poly('#d6e5f2', [
        [0, 224],
        [0, 178],
        [240, 134],
        [512, 162],
        [784, 132],
        [1024, 168],
        [1024, 224],
      ])
      const trail = (color, pts, width = 5, dash = []) => {
        g.save()
        g.strokeStyle = color
        g.lineWidth = width
        g.lineCap = 'round'
        g.setLineDash(dash)
        g.beginPath()
        pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
        g.stroke()
        g.restore()
      }
      // Color-coded pistes (blue, red, black) and chairlift lines.
      trail('#1d72c8', [
        [156, 52],
        [224, 116],
        [342, 148],
        [486, 178],
      ])
      trail('#c9342b', [
        [454, 40],
        [470, 96],
        [508, 138],
        [516, 176],
      ])
      trail('#c9342b', [
        [778, 46],
        [714, 106],
        [634, 148],
        [542, 178],
      ])
      trail('#1a2838', [
        [454, 40],
        [388, 92],
        [398, 142],
        [462, 174],
      ])
      trail(
        '#1c2a3a',
        [
          [518, 182],
          [652, 92],
        ],
        3,
        [8, 7],
      )
      trail(
        '#1c2a3a',
        [
          [506, 182],
          [296, 98],
        ],
        3,
        [8, 7],
      )
      // Highlighted Cit Roc meeting point callout badge.
      g.fillStyle = '#e0ac58'
      g.beginPath()
      g.arc(518, 182, 13, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = '#c4342b'
      g.beginPath()
      g.arc(518, 182, 7, 0, Math.PI * 2)
      g.fill()
      g.fillStyle = '#142744'
      g.fillRect(366, 188, 304, 30)
      g.strokeStyle = '#e0ac58'
      g.lineWidth = 2.5
      g.strokeRect(366, 188, 304, 30)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillStyle = '#fff2d0'
      g.font = '700 20px "Barlow Condensed", sans-serif'
      g.fillText('CIT ROC · LESSON MEETING POINT · 2035 M', 518, 203, 290)
      g.fillStyle = '#152947'
      g.font = '700 18px "Barlow Condensed", sans-serif'
      g.fillText('FRAITEVE 2701 M', 164, 24)
      g.fillText('BANCHETTA', 454, 18)
      g.fillText('SISES 2658 M', 778, 22)
    })
  }
  const rng = random(partner === 'surf' ? 57 : shop ? 13 : 38)
  return painted(768, 160, (g) => {
    function fill(color, points) {
      g.fillStyle = color
      g.beginPath()
      for (const [x, y] of points) g.lineTo(x, y)
      g.fill()
    }
    const sky = g.createLinearGradient(0, 0, 0, 132)
    sky.addColorStop(0, partner === 'surf' ? '#1e6e7d' : shop ? '#4b91a1' : '#a83c32')
    sky.addColorStop(1, partner === 'surf' ? '#f3d8a8' : shop ? '#e6efda' : '#ffc16a')
    g.fillStyle = sky
    g.fillRect(0, 0, 768, 160)
    g.fillStyle = partner === 'surf' ? '#f7b254' : '#ffdf8d'
    g.beginPath()
    g.arc(partner === 'surf' ? 548 : 574, 52, 36, 0, 2 * Math.PI)
    g.fill()
    const range = [
      [-66, 27],
      [70, 65],
      [165, 14],
      [247, 51],
      [393, 76],
      [501, 57],
      [664, 23],
      [814, 53],
    ]
    for (const [x, y] of range) {
      fill(partner === 'surf' ? '#24586a' : shop ? '#43718a' : '#864655', [
        [x - 184, 160],
        [x - 36, y + 28],
        [x - 23, y + 25],
        [x, y],
        [x + 44, y + 47],
        [x + 52, y + 46],
        [x + 199, 160],
      ])
      fill(partner === 'surf' ? '#f9edd6' : '#f6e3c4', [
        [x - 80, y + 64],
        [x - 36, y + 28],
        [x - 23, y + 25],
        [x, y],
        [x + 19, y + 21],
        [x + 1, y + 13],
        [x - 9, y + 44],
        [x - 14, y + 31],
        [x - 33, y + 44],
        [x - 30, y + 37],
      ])
    }
    if (partner === 'surf') {
      // Sweeping freeride powder carve line down the sunlit flank.
      g.strokeStyle = '#d95b34cc'
      g.lineWidth = 4
      g.beginPath()
      g.moveTo(165, 36)
      g.bezierCurveTo(212, 74, 152, 102, 232, 134)
      g.stroke()
    }
    for (const layer of [0, 1]) {
      const color = layer ? '#182d3b' : partner === 'surf' ? '#144c54' : shop ? '#215460' : '#563b4d'
      for (let x = 0; x < 780; x += 3) {
        const h = 100 + 16 * Math.sin(x / 47 + layer) + layer * 33
        const t = h - rng() * (12 + layer * 18)
        fill(color, [
          [x - 5, h + 8],
          [x, t],
          [x + 5, h + 8],
          [x + 5, 160],
          [x - 5, 160],
        ])
      }
    }
  })
}

function schoolBoardTexture() {
  return painted(640, 512, (g) => {
    g.fillStyle = '#142744'
    g.fillRect(0, 0, 640, 512)
    g.strokeStyle = '#e0ac58'
    g.lineWidth = 10
    g.strokeRect(14, 14, 612, 484)
    g.fillStyle = '#c4372c'
    g.fillRect(28, 92, 584, 7)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#fff2d0'
    g.font = '700 44px "Barlow Condensed", sans-serif'
    g.fillText('PRESKIGE · LESSON SCHEDULE', 320, 56, 560)
    const rows = [
      ['09:00', 'MORNING GROUP · SKI & BOARD', '#3c8cd8'],
      ['11:00', 'PRIVATE COACHING · ALL LEVELS', '#e0ac58'],
      ['14:00', 'CARVING & FREESTYLE SESSION', '#d84b3e'],
    ]
    rows.forEach(([time, title, pill], idx) => {
      const y = 148 + idx * 82
      g.fillStyle = '#1d365c'
      g.fillRect(36, y - 28, 568, 62)
      g.fillStyle = pill
      g.fillRect(46, y - 18, 96, 42)
      g.fillStyle = '#ffffff'
      g.font = '700 30px "Barlow Condensed", sans-serif'
      g.fillText(time, 94, y + 3)
      g.textAlign = 'left'
      g.fillStyle = '#f8ecd4'
      g.font = '700 28px "Barlow Condensed", sans-serif'
      g.fillText(title, 160, y + 3, 430)
      g.textAlign = 'center'
    })
    g.fillStyle = '#c4372c'
    g.fillRect(36, 386, 568, 86)
    g.strokeStyle = '#f2c774'
    g.lineWidth = 4
    g.strokeRect(42, 392, 556, 74)
    g.fillStyle = '#fff5d8'
    g.font = '700 34px "Barlow Condensed", sans-serif'
    g.fillText('MEETING POINT · CIT ROC CHAIRLIFT', 320, 418, 530)
    g.fillStyle = '#f6dfb2'
    g.font = '700 24px "Barlow Condensed", sans-serif'
    g.fillText('OFFICE · PIAZZA FRAITEVE 5/P · SESTRIERE', 320, 452, 530)
  })
}

function workshopSignTexture() {
  return painted(512, 160, (g) => {
    g.fillStyle = '#123e46'
    g.fillRect(0, 0, 512, 160)
    g.strokeStyle = '#e0ac58'
    g.lineWidth = 8
    g.strokeRect(10, 10, 492, 140)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#fff2d0'
    g.font = '700 50px "Barlow Condensed", sans-serif'
    g.fillText('OFFICINA · TUNING', 256, 58, 450)
    g.fillStyle = '#efb860'
    g.font = '700 28px "Barlow Condensed", sans-serif'
    g.fillText('WAX · EDGES · BINDINGS · VIA PINEROLO 14/D', 256, 114, 460)
  })
}

// Three base rooms plus lazy-cached bespoke interiors for Sestriere's partner
// venues (Surf Shoppe, Preskige) and alpine market, family home and apartment.
export function interiors() {
  const windows = windowViews(grain)
  const camera = new T.PerspectiveCamera(66, 1, 0.045, 42)
  const cache = new Map(),
    prints = new Map(),
    staff = new Map()
  function art(file) {
    if (!prints.has(file)) {
      const url = '/art/' + file + '.webp'
      let map
      if (typeof window === 'undefined' || typeof createImageBitmap !== 'function') {
        map = new T.TextureLoader().load(url)
        map.colorSpace = T.SRGBColorSpace
      } else {
        map = new T.Texture()
        map.colorSpace = T.SRGBColorSpace
        const loadArt = async () => {
          const loaded = await loadBitmapImage(url, { flipY: true })
          applyLoadedImage(map, loaded)
        }
        releaseAfterUpload(map, loadArt)
        loadArt().catch((err) => console.warn('Interior print fallback', file, err))
      }
      prints.set(file, map)
    }
    return prints.get(file)
  }
  return (door, outside, height) => {
    const partner =
      door.kind === 'shop' && (door.partner === 'surf' || door.partner === 'school') ? door.partner : null
    const serviceMeta = !partner ? alpineRoomByService(door.service) : null
    const service = serviceMeta?.service ?? null
    const variant = partner ? 'shop:' + partner : service ? 'service:' + service : door.kind
    if (!cache.has(variant)) cache.set(variant, furnish(door.kind, art, partner, service, windows, camera))
    const room = cache.get(variant)
    const sign = room.nameboard.map
    const g = sign.image.getContext('2d')
    g.fillStyle = room.bg
    g.fillRect(0, 0, 512, 96)
    // Inlaid peaks leave a fixed centre for the variable length names.
    g.strokeStyle = '#dcb575'
    g.lineWidth = 3
    for (const x of [45, 467]) {
      g.beginPath()
      g.moveTo(x - 29, 62)
      g.lineTo(x - 12, 39)
      g.lineTo(x + 5, 62)
      g.moveTo(x - 3, 50)
      g.lineTo(x + 10, 30)
      g.lineTo(x + 30, 62)
      g.stroke()
    }
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const meta = partner ? partnerShopByKey(partner) : null
    if (meta) {
      g.font = '700 46px "Barlow Condensed",sans-serif'
      g.fillStyle = '#ffefc4'
      g.fillText(door.name.toUpperCase(), 256, 35, 336)
      g.font = '700 20px "Barlow Condensed",sans-serif'
      g.fillStyle = '#ecc074'
      const sub = meta.meetingLabel
        ? meta.streetLabel + ' · ' + meta.meetingLabel
        : meta.streetLabel + ' · RENTAL & WORKSHOP'
      g.fillText(sub, 256, 74, 344)
    } else if (serviceMeta) {
      g.font = '700 46px "Barlow Condensed",sans-serif'
      g.fillStyle = '#ffefc4'
      g.fillText(door.name.toUpperCase(), 256, 35, 336)
      g.font = '700 19px "Barlow Condensed",sans-serif'
      g.fillStyle = '#ecc074'
      g.fillText(serviceMeta.subtitle, 256, 74, 344)
    } else {
      g.font = '700 60px "Barlow Condensed",sans-serif'
      g.fillStyle = '#ffefc4'
      g.fillText(door.name.toUpperCase(), 256, 46, 338)
    }
    sign.needsUpdate = true
    const hasClerk = serviceMeta ? serviceMeta.hasClerk : door.kind !== 'lodge'
    if (hasClerk) {
      const shop = door.kind === 'shop'
      const seed = door.building ?? Math.round(Math.abs(outside[0] + outside[1]))
      const team = shop ? [1, 4, 6] : [2, 3, 5, 7]
      const id =
        partner === 'surf'
          ? 6
          : partner === 'school'
            ? 4
            : service === 'market'
              ? 3
              : team[(seed + (door.area ?? 0)) % team.length]
      if (!staff.has(id)) staff.set(id, person('walk', id, 'counter'))
      room.clerk?.root.removeFromParent()
      room.clerk = staff.get(id)
      room.clerk.root.position.set(service === 'market' ? 0.55 : shop ? 0.45 : 0.64, 0, 3.28)
      room.scene.add(room.clerk.root)
    }
    return { ...room, p: [0, -2.93], door, outside: [...outside], height }
  }
}

function furnish(kind, art, partner, service, windows, camera) {
  const shop = kind === 'shop',
    lodge = kind === 'lodge',
    surf = shop && partner === 'surf',
    school = shop && partner === 'school',
    serviceMeta = alpineRoomByService(service)
  const bg = serviceMeta
    ? serviceMeta.bg
    : surf
      ? '#12464f'
      : school
        ? '#152947'
        : shop
          ? '#17474d'
          : lodge
            ? '#372438'
            : '#8d2924'
  const accent = serviceMeta
    ? serviceMeta.accent
    : surf
      ? 0x1a6e75
      : school
        ? 0x1b3860
        : shop
          ? fir
          : lodge
            ? ink
            : wine
  const scene = new T.Scene()
  const light = new T.HemisphereLight(0xddeaff, 0xd89f86, 1.44)
  scene.add(light)
  const sun = new T.DirectionalLight(0xfff1da, 1.7)
  // One shadow map for this room, shared with all its reflections.
  sun.castShadow = true
  sun.shadow.autoUpdate = false
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, { left: -7.8, right: 7.8, top: 7.8, bottom: -7.8, near: 1, far: 27 })
  sun.shadow.normalBias = 0.011
  sun.shadow.bias = -0.00024
  sun.shadow.radius = 1.65
  scene.add(sun)
  const wood = new Craft(5),
    rock = new Craft(20),
    b = new Batch(),
    lamps = new Batch()
  const { prop, install } = roomProps(b, wood, lamps)
  const rng = random(lodge ? 344 : shop ? 263 : 987)
  const boxes = []
  const staticMeshes = []
  const plane = (m, x, y, z, w, h, yaw = 0, rx = 0) => {
    const obj = mesh(new T.PlaneGeometry(w, h), m, scene, x, y, z)
    obj.rotation.set(rx, yaw, 0, 'YXZ')
    obj.castShadow = false
    staticMeshes.push(obj)
    return obj
  }
  const { patch, daylight, finish } = interiorShading(scene)
  function obstacle(x, z, w, d, solid = true) {
    boxes.push([x, z, w, d, 0])
    if (solid) {
      patch(x, 0.014, z, w * 0.97, d * 0.94, 0.27, 0.57)
      patch(x - 0.085, 0.014, z, w, d, 0.64, 0.26)
    } else patch(x - 0.08, 0.014, z, w * 0.54, d * 0.54, 0.49, 0.32, 'round')
  }
  function lamp(x, y, z, power, color = 0xffc17c) {
    const source = new T.PointLight(color, power, 8, 2)
    source.position.set(x, y, z)
    scene.add(source)
    return source
  }
  // Continuous tongue-and-groove floor, dovetailed rafters and wainscot.
  wood.age = 0.12
  wood.box(walnut, 0, -0.11, 0, 11, 0.18, 8.2)
  for (let i = 0; i < 44; i++) {
    const x = (i - 21.5) * 0.25
    for (let z = -4; z < 4;) {
      const length = Math.min(4 - z, (z === -4 ? 0.64 : 2.5) + rng() * 2.26)
      wood.box(
        [0xad7549, 0xa96b3d, 0xb67c4c, 0xb07954][i % 4],
        x,
        -0.04,
        z + length / 2,
        0.248,
        0.08,
        length - 0.005,
      )
      z += length
    }
  }
  wood.box(oak, 0, 3.95, 0, 11, 0.13, 8.2)
  for (let x = -5; x <= 5; x += 2) wood.box(walnut, x, 3.7, 0, 0.275, 0.392, 8.17)
  for (let z = -3.84; z <= 3.9; z += 1.92) wood.box(spruce, 0, 3.47, z, 11, 0.285, 0.235)
  for (const s of [-1, 1]) {
    patch(0, 0.006, s * 3.94, 11, 0.32, 0.39, 0.51)
    patch(s * 5.46, 0.006, 0, 0.34, 8, 0.39, 0.51)
    // True openings allow raking sunlight through the muntins. These
    // strips and the bevels below stay inside the existing mesh batches.
    if (s > 0) rock.box(cream, 0, 2, 4.096, 11, 4, 0.2)
    else {
      for (const side of [-1, 1]) rock.box(cream, side * 3.25, 2, -4.096, 4.5, 4, 0.2)
      rock.box(cream, 0, 3.25, -4.096, 2, 1.5, 0.2)
    }
    rock.box(cream, s * 5.596, 0.6, 0, 0.2, 1.2, 8.22)
    rock.box(cream, s * 5.596, 3.54, 0, 0.2, 0.92, 8.22)
    rock.box(cream, s * 5.596, 2.14, 0, 0.2, 1.88, 0.78)
    for (const end of [-1, 1]) rock.box(cream, s * 5.596, 2.14, end * 3.8, 0.2, 1.88, 0.62)
    for (let j = 0; j < 44; j++)
      wood.box(j % 2 ? spruce : 0xa96638, (j - 21.5) * 0.25, 0.54, s * 3.95, 0.246, 1.08, 0.113)
    wood.box(walnut, 0, 1.071, s * 3.908, 11, 0.119, 0.183)
    wood.box(walnut, 0, 0.095, s * 3.89, 11, 0.177, 0.22)
    for (let j = 0; j < 32; j++)
      wood.box(j % 2 ? spruce : 0xb67442, s * 5.445, 0.54, (j - 15.5) * 0.25, 0.113, 1.08, 0.246)
    wood.box(walnut, s * 5.398, 1.071, 0, 0.183, 0.119, 8.1)
    wood.box(walnut, s * 5.398, 0.095, 0, 0.22, 0.177, 8.1)
    for (const z of [-3.82, 0, 3.82]) {
      wood.box(walnut, s * 5.312, 1.94, z, 0.295, 3.88, 0.295)
      wood.box(spruce, s * 4.88, 3.04, z, 0.211, 1.41, 0.212, 0, 0, s * 0.782)
      b.line(iron, s * 5.33, 2.741, z - 0.125, s * 5.33, 2.741, z + 0.125, 0.059)
    }
    wood.box(walnut, s * 2.716, 1.92, 3.875, 0.209, 3.84, 0.259)
  }
  // Cool snow bounce at the window jambs. Keep it broad enough to
  // reach the faces at the counter without bleaching the window frames.
  const sky = [-1, 1].map((side) => {
    const light = new T.PointLight(0xbcd9ff, 6, 9, 1)
    light.position.set(side * 5.94, 2.32, 0)
    scene.add(light)
    return light
  })
  for (const s of [-1, 1]) {
    for (const z of [-1.94, 1.94]) {
      windows.install(plane, s, z)
      for (const t of [-1, 1]) {
        wood.box(walnut, s * 5.333, 2.14, z + 1.539 * t, 0.159, 2.046, 0.118)
        wood.box(walnut, s * 5.333, 2.14 + 0.944 * t, z, 0.159, 0.117, 3.232)
        wood.box(oak, s * 5.325, 2.14, z + 0.49 * t, 0.091, 1.79, 0.069)
        b.box(iron, s * 5.37, 2.14, z + 0.49 * t, 0.023, 1.79, 0.091)
        b.box(iron, s * 5.37, 2.14, z + 1.48 * t, 0.023, 1.79, 0.039)
        b.box(iron, s * 5.37, 2.14 + 0.886 * t, z, 0.023, 0.041, 2.98)
      }
      b.box(iron, s * 5.37, 2.562, z, 0.023, 0.109, 2.99)
      b.box(iron, s * 5.269, 1.817, z - 0.49, 0.026, 0.193, 0.052)
      b.line(brass, s * 5.27, 1.849, z - 0.49, s * 5.195, 1.849, z - 0.49, 0.021)
      b.line(brass, s * 5.195, 1.849, z - 0.49, s * 5.195, 1.849, z - 0.336, 0.019, 0.013)
      wood.box(oak, s * 5.319, 2.562, z, 0.096, 0.086, 2.99)
      wood.box(spruce, s * 5.252, 1.179, z, 0.397, 0.1, 3.36)
    }
    // Framed ski prints either side of the exit.
    wood.box(walnut, s * 3.21, 2.117, -3.938, 2.78, 1.6, 0.102)
    b.box(cream, s * 3.21, 2.117, -3.882, 2.67, 1.49, 0.012)
    const print = new T.MeshStandardMaterial({ map: art(s === 1 ? '02' : '04'), roughness: 0.42 })
    plane(print, s * 3.21, 2.117, -3.874, 2.485, 1.328)
  }
  for (const side of [-1, 1]) {
    wood.box(walnut, side * 0.876, 1.316, -3.892, 0.408, 2.685, 0.29)
    wood.box(oak, side * 0.756, 1.138, -3.704, 0.246, 2.283, 0.088)
    b.box(iron, side * 0.686, 1.52, -3.635, 0.048, 1.268, 0.058)
    b.box(iron, 0, 1.52 + side * 0.614, -3.635, 1.33, 0.04, 0.058)
  }
  wood.box(walnut, 0, 2.389, -3.892, 1.35, 0.54, 0.29)
  wood.box(walnut, 0, 0.44, -3.892, 1.35, 0.9, 0.29)
  for (let i = -2; i <= 2; i++) {
    wood.box(oak, i * 0.252, 0.44, -3.704, 0.246, 0.9, 0.088)
    wood.box(oak, i * 0.252, 2.21, -3.704, 0.246, 0.14, 0.088)
  }
  windows.install(plane, 0)
  wood.box(walnut, 0, 1.52, -3.578, 0.087, 1.24, 0.069)
  for (const y of [1.01, 1.51]) {
    b.line(iron, 0.746, y, -3.66, 0.746, y, -3.643, 0.053)
    b.line(brass, 0.746, y, -3.643, 0.746, y, -3.556, 0.025)
  }
  b.line(brass, 0.746, 1.01, -3.556, 0.746, 1.51, -3.556, 0.028)
  plane(label('EXIT', '#174438', '#fff7cc'), 0, 2.49, -3.726, 1.258, 0.227)
  const nameboard = label('', bg)
  patch(0, 2.78, 3.985, 4.74, 1.024, 0.38, 0.49, 'wall')
  for (const x of [-2.04, 2.04]) wood.box(walnut, x, 2.853, 3.813, 0.142, 0.71, 0.364)
  wood.box(walnut, 0, 2.864, 3.574, 4.74, 1.024, 0.202)
  b.box(brass, 0, 2.864, 3.447, 4.546, 0.913, 0.076)
  plane(nameboard, 0, 2.864, 3.406, 4.467, 0.842, Math.PI)

  // The central pendant throws a soft cone across the counter and rug.
  // The two outer pendants retain a diffuse spill on the rafters above.
  const pendant = new T.SpotLight(0xffc17c, 10.5, 8, 1.3, 0.63, 2)
  pendant.position.set(0, 2.45, -0.22)
  pendant.castShadow = true
  pendant.shadow.autoUpdate = false
  pendant.shadow.mapSize.set(512, 512)
  pendant.shadow.radius = 2
  pendant.shadow.normalBias = 0.017
  pendant.shadow.bias = -0.0003
  scene.add(pendant)
  for (const x of [-3.35, 0, 3.35]) {
    const z = x === 0 ? -0.22 : -1.19
    b.line(iron, x, 2.966, z, x, 3.89, z, 0.021)
    b.line(brass, x, 2.829, z, x, 3.023, z, 0.078)
    b.line(accent, x, 2.608, z, x, 2.923, z, 0.39, 0.093, 28)
    b.line(brass, x, 2.606, z, x, 2.634, z, 0.394, 0.38, 28)
    lamps.ball(0xffe2ae, x, 2.605, z, 0.367, 0.067, 0.367)
    if (x) lamp(x, 2.45, z, 5.6)
  }
  const rug = service
    ? alpineRoomRug(service, painted, random)
    : painted(768, 512, (g) => {
        g.fillStyle = bg
        g.fillRect(0, 0, 768, 512)
        g.strokeStyle = school ? '#e4b768' : '#e7cca5'
        for (const d of [8, 16, 50, 61]) {
          g.lineWidth = d === 50 ? 6 : 3
          g.strokeRect(d, d, 768 - 2 * d, 512 - 2 * d)
        }
        if (surf) {
          // Coastal-teal alpine chevron stripes for Surf Shoppe.
          g.strokeStyle = '#ea9f47'
          g.lineWidth = 6
          for (let j = 0; j < 4; j++) {
            const y = 128 + j * 86
            g.beginPath()
            for (let i = 0; i <= 10; i++) {
              const x = 84 + i * 60
              const dy = i % 2 ? -24 : 24
              if (i === 0) g.moveTo(x, y + dy)
              else g.lineTo(x, y + dy)
            }
            g.stroke()
          }
          g.strokeStyle = '#f2e0bd'
          g.lineWidth = 3
          for (let j = 0; j < 3; j++) {
            const y = 171 + j * 86
            g.beginPath()
            for (let i = 0; i <= 10; i++) {
              const x = 84 + i * 60
              const dy = i % 2 ? 18 : -18
              if (i === 0) g.moveTo(x, y + dy)
              else g.lineTo(x, y + dy)
            }
            g.stroke()
          }
        } else if (school) {
          // Deep alpine navy with crimson accent bar & compass crest for Preskige.
          g.strokeStyle = '#c4372c'
          g.lineWidth = 10
          g.strokeRect(32, 32, 704, 448)
          g.strokeStyle = '#e4b768'
          g.lineWidth = 4
          g.beginPath()
          g.arc(384, 256, 124, 0, Math.PI * 2)
          g.stroke()
          g.beginPath()
          g.arc(384, 256, 86, 0, Math.PI * 2)
          g.stroke()
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4
            const r0 = i % 2 ? 32 : 18
            const r1 = i % 2 ? 84 : 122
            g.beginPath()
            g.moveTo(384 + Math.cos(a) * r0, 256 + Math.sin(a) * r0)
            g.lineTo(384 + Math.cos(a) * r1, 256 + Math.sin(a) * r1)
            g.stroke()
          }
          for (const sx of [162, 606]) {
            g.beginPath()
            g.moveTo(sx - 56, 296)
            g.lineTo(sx - 18, 224)
            g.lineTo(sx + 16, 296)
            g.moveTo(sx - 6, 270)
            g.lineTo(sx + 24, 210)
            g.lineTo(sx + 60, 296)
            g.stroke()
          }
        } else {
          function diamond(x, y, r) {
            g.lineWidth = Math.max(2, r / 8)
            g.beginPath()
            g.moveTo(x - r, y)
            g.lineTo(x, y + r)
            g.lineTo(x + r, y)
            g.lineTo(x, y - r)
            g.closePath()
            g.stroke()
          }
          for (let i = 0; i < 22; i++) for (const y of [32, 480]) diamond(48 + 32 * i, y, 10)
          for (let i = 0; i < 14; i++) for (const x of [32, 736]) diamond(x, 48 + 32 * i, 10)
          for (let j = 0; j < 3; j++)
            for (let i = 0; i < 5; i++) {
              const x = 144 + i * 120,
                y = 136 + j * 120
              diamond(x, y, 52)
              diamond(x, y, 25)
              diamond(x, y, 13)
            }
        }
        const yarn = random(20)
        for (let i = 0; i < 512; i++) {
          g.fillStyle = i % 2 ? '#230e1933' : '#f8e7c51b'
          g.fillRect(0, i, 768, yarn())
        }
      })
  patch(0, 0.005, -0.63, 4.05, 2.72, 0.055, 0.46)
  plane(new T.MeshLambertMaterial({ map: rug }), 0, 0.009, -0.63, 4.064, 2.727, 0, -halfPi)
  let fire, hearth
  function stool(x, z) {
    obstacle(x, z, 0.46, 0.46, false)
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        patch(x + i * 0.165, 0.004, z + j * 0.165, 0.057, 0.057, 0.089, 0.8, 'round')
        wood.line(walnut, x + i * 0.165, 0, z + j * 0.165, x + i * 0.133, 0.48, z + j * 0.133, 0.032, 0.027)
      }
    b.add(new T.TorusGeometry(0.204, 0.012, 5, 16).rotateX(halfPi), brass, x, 0.17, z)
    wood.line(oak, x, 0.426, z, x, 0.49, z, 0.229, 0.236, 22)
    b.line(brass, x, 0.48, z, x, 0.494, z, 0.237, 0.237, 22)
    b.line(accent, x, 0.484, z, x, 0.546, z, 0.216, 0.201, 22)
  }
  function cup(x, y, z) {
    patch(x, y + 0.002, z, 0.188, 0.188, 0.054, 0.59, 'round')
    prop('cappuccino', x, y, z, x * 2, 1, () => {
      b.line(cream, x, y, z, x, y + 0.015, z, 0.094, 0.101, 20)
      b.line(cream, x, y + 0.012, z, x, y + 0.117, z, 0.041, 0.061, 20)
      b.line(accent, x, y + 0.091, z, x, y + 0.1, z, 0.057, 0.059, 20)
      b.line(0xd1904c, x, y + 0.116, z, x, y + 0.118, z, 0.055, 0.055, 20)
      b.line(0x5c2b18, x, y + 0.117, z, x, y + 0.119, z, 0.046, 0.046, 20)
      b.add(new T.TorusGeometry(0.034, 0.008, 6, 12), cream, x + 0.059, y + 0.068, z)
    })
  }
  function table(x, z) {
    obstacle(x, z, 1.04, 1.04, false)
    patch(x, 0.014, z, 0.59, 0.59, 0.18, 0.68, 'round')
    b.line(iron, x, lodge ? 0.009 : 0, z, x, 0.061, z, 0.302, 0.27, 20)
    b.line(brass, x, 0.059, z, x, 0.101, z, 0.125, 0.079, 20)
    b.line(iron, x, 0.061, z, x, 0.76, z, 0.057)
    b.line(brass, x, 0.68, z, x, 0.746, z, 0.067, 0.168, 20)
    wood.line(oak, x, 0.736, z, x, 0.826, z, 0.52, 0.515, 36)
    b.line(walnut, x, 0.75, z, x, 0.766, z, 0.521, 0.521, 36)
    cup(x - 0.205, 0.826, z + 0.16)
    cup(x + 0.2, 0.826, z - 0.161)
    patch(x, 0.829, z, 0.145, 0.145, 0.092, 0.62, 'round')
    prop('edelweiss', x, 0.826, z, x, 1, () => {
      b.line(accent, x, 0.826, z, x, 1.01, z, 0.074, 0.057)
      b.line(brass, x, 0.986, z, x, 1.014, z, 0.064)
      const flower = new T.IcosahedronGeometry(1)
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4,
          h = 1.231 - i * 0.017
        const u = x + Math.sin(a) * (0.038 + i * 0.014),
          v = z + Math.cos(a) * (0.038 + i * 0.014)
        b.line(fir, x, 0.964, z, u, h, v, 0.008, 0.005, 5)
        b.add(flower, i % 3 === 1 ? 0xffb948 : cream, u, h, v, 0.041, 0.032, 0.04)
        b.add(flower, i % 2 ? 0x559e62 : fir, u, h - 0.058, v, 0.042, 0.06, 0.041)
      }
    })
  }
  const cushion = (color, x, y, z, w, h, d, tilt = 0) => {
    b.add(new RoundedBoxGeometry(w, h, d, 2, 0.089).rotateZ(tilt), color, x, y, z)
  }
  if (service) {
    ;({ fire, hearth } = furnishAlpineRoom(service, {
      T,
      RoundedBoxGeometry,
      Batch,
      mesh,
      label,
      glow,
      loft,
      attachEquipment,
      kitPrint,
      scene,
      wood,
      rock,
      b,
      lamps,
      prop,
      patch,
      obstacle,
      plane,
      lamp,
      painted,
      rng,
      boxes,
    }))
  } else if (lodge) {
    // Deep hearth, stacked split logs and hand-laid stone chimney.
    obstacle(0, 3, 3.87, 1.98)
    rock.box(0x251b18, 0, 1.16, 3.79, 3.34, 2.32, 0.37)
    rock.box(0x584437, 0, 0.087, 3, 3.87, 0.174, 1.98)
    for (let i = -2; i <= 2; i++) {
      rock.box(i % 2 ? 0x84756c : 0x786c64, i * 0.768, 0.237, 3, 0.758, 0.152, 1.969)
      rock.box(0x9d8c76, i * 0.662, 2.086, 3.381, 0.649, 0.367, 0.577)
    }
    wood.box(walnut, 0, 1.795, 3.098, 3.922, 0.237, 0.73)
    for (const s of [-1, 1]) {
      rock.box(0x433731, s * 1.356, 0.99, 3.418, 0.629, 1.375, 0.755)
      for (let i = 0; i < 4; i++)
        rock.box(i % 2 ? 0xab9680 : 0x93806f, s * 1.356, 0.483 + i * 0.341, 3.309, 0.648, 0.327, 0.58)
      wood.box(walnut, s * 1.36, 1.551, 2.94, 0.245, 0.351, 0.189, 0.51)
      b.line(iron, s * 0.84, 0.312, 2.755, s * 0.84, 0.83, 2.755, 0.039)
      b.ball(brass, s * 0.84, 0.848, 2.755, 0.061, 0.061, 0.061)
    }
    b.line(iron, -0.84, 0.472, 2.755, 0.84, 0.472, 2.755, 0.026)
    b.box(0x301c16, 0, 0.336, 3.174, 1.978, 0.062, 0.782)
    for (let i = -3; i <= 3; i++) {
      wood.line(0x341b16, i * 0.244, 0.472, 2.823 + 0.09 * rng(), i * 0.221, 0.484, 3.483, 0.123)
      wood.line(0x48231b, i * 0.244 - 0.124, 0.492, 2.97, i * 0.244 + 0.18, 0.618, 3.245, 0.068)
    }
    // Interleaved tongues rise independently, their tips curled towards the flue.
    fire = [0, 1, 2].map((group) => {
      const blaze = new Batch()
      for (let i = 0; i < 11; i++) {
        const x = (i - 5) * 0.146 + rng() * 0.075 - 0.038
        const z = rng() * 0.123 + group * 0.132
        const h = (0.19 + rng() * 0.393 + group * 0.165) * (1 - 0.39 * Math.abs(x))
        const bend = 0.27 * (rng() - 0.5)
        loft(
          blaze,
          0xffd047,
          [
            [0, 0.063, 0.045, z, 0xff7012, 1, x],
            [h * 0.23, 0.115, 0.088, z, 0xfff398, 1, x + bend * 0.5],
            [h * 0.47, 0.089, 0.068, z + 0.026, 0xffbc26, 1, x + bend * 0.75],
            [h * 0.67, 0.053, 0.054, z + 0.046, 0xff8112, 1, x],
            [h * 0.79, 0.03, 0.036, z + 0.061, 0xff5612, 1, x - bend * 0.5],
            [h, 0.002, 0.002, z + 0.104, 0xed3d14, 1, x - bend * 0.32],
          ],
          7,
        )
        if (i % 2) blaze.ball(0xffad26, x, h + rng() * 0.34, z, 0.006, 0.015, 0.006)
      }
      return mesh(blaze.geom(), glow, scene, 0, 0.545, 2.954)
    })
    hearth = lamp(0, 0.856, 2.776, 6, 0xff752a)
    for (const s of [-1, 1]) {
      const x = 3.6 * s
      obstacle(x, 3.549, 1.846, 0.652)
      wood.box(walnut, x, 1.542, 3.721, 1.846, 3.09, 0.324)
      wood.box(walnut, x, 0.108, 3.554, 1.838, 0.216, 0.587)
      wood.box(walnut, x, 3.163, 3.53, 1.856, 0.092, 0.601)
      for (const edge of [-0.86, 0.86]) wood.box(walnut, x + edge, 1.579, 3.553, 0.097, 3.158, 0.644)
      for (let j = 0; j < 6; j++) {
        const y = 0.244 + j * 0.49
        wood.box(oak, x, y, 3.502, 1.807, 0.087, 0.52)
        for (let k = 0; k < 12; k++) {
          const h = 0.26 + rng() * 0.132
          b.box(
            [wine, ink, oak, fir, cream][Math.floor(rng() * 5)],
            x + (k - 5.5) * 0.13,
            y + h / 2 + 0.0435,
            3.404,
            0.122,
            h,
            0.251,
          )
          b.box(brass, x + (k - 5.5) * 0.13, y + h * 0.69, 3.274, 0.088, 0.029, 0.015)
        }
      }
      obstacle(s * 3.24, -0.17, 1.22, 2.824)
      prop('velluto', s * 3.24, 0, -0.8, -s * 1.43, 1.06, () => {
        wood.box(walnut, s * 3.24, 0.06, -0.17, 0.99, 0.12, 2.631)
        cushion(walnut, s * 3.24, 0.209, -0.17, 1.116, 0.344, 2.756)
        cushion(accent, s * 3.731, 0.771, -0.17, 0.248, 0.91, 2.808)
        for (const j of [-1, 1]) {
          cushion(accent, s * 3.24, 0.468, -0.17 + j * 0.61, 1.143, 0.228, 1.222)
          cushion(accent, s * 3.205, 0.68, -0.17 + j * 1.31, 1.14, 0.436, 0.204)
          cushion(j === 1 ? cream : wine, s * 3.45, 0.799, -0.17 + j * 0.91, 0.25, 0.482, 0.454, -s * 0.31)
          patch(s * 3.392, 0.586, -0.17 + j * 0.91, 0.196, 0.405, 0.13, 0.61)
        }
      })
      prop('velluto', s * 3.24, 0, 0.46, -s * 1.71, 1.06)
      table(s * 1.707, -0.21)
    }
  } else {
    wood.box(walnut, 0, 1.716, 3.93, 4.68, 1.043, 0.152)
    plane(new T.MeshLambertMaterial({ map: panorama(shop, partner) }), 0, 1.716, 3.847, 4.55, 0.929, Math.PI)
    patch(0, 1.675, 3.984, 4.69, 1.054, 0.134, 0.64, 'wall')
    obstacle(0, 2.51, 4.683, 1.039)
    // The serving area is reserved for the attendant.
    boxes.push([0, 3.477, 4.55, 0.998, 0])
    wood.box(walnut, 0, 0.546, 2.51, 4.546, 1.091, 0.848)
    for (let i = -13; i <= 13; i++)
      wood.box(i % 2 ? oak : spruce, i * 0.167, 0.531, 2.065, 0.159, 0.896, 0.075)
    wood.box(oak, 0, 1.104, 2.51, 4.683, 0.136, 1.039)
    wood.box(walnut, 0, 0.12, 2.5, 4.58, 0.153, 0.988)
    for (const s of [-1, 1]) {
      wood.box(walnut, 2.203 * s, 0.546, 2.04, 0.143, 0.978, 0.155)
      for (const x of [1.48, 1.95]) wood.box(walnut, x * s, 0.567, 2.02, 0.047, 0.86, 0.055)
    }
    b.box(brass, 0, 0.195, 2.002, 4.53, 0.022, 0.038)
    b.box(brass, 0, 1.023, 2.02, 4.621, 0.045, 0.064)
    patch(1.608, 1.175, 2.363, 0.362, 0.286, 0.114, 0.65)
    b.box(iron, 1.608, 1.193, 2.363, 0.362, 0.042, 0.286)
    b.box(iron, 1.608, 1.237, 2.363, 0.113, 0.11, 0.12)
    b.box(iron, 1.608, 1.395, 2.363, 0.512, 0.297, 0.098, 0.16)
    b.box(0x2a5459, 1.608, 1.397, 2.31, 0.462, 0.212, 0.021, 0.16)
    for (let j = 0; j < 3; j++)
      lamps.box(
        j === 2 ? 0x8bdbc2 : 0xf9d291,
        1.645 - j * 0.034,
        1.451 - j * 0.048,
        2.3 - j * 0.008,
        0.288 - j * 0.068,
        0.015,
        0.01,
        0.16,
      )
    wood.box(walnut, 0, 0.601, 2.013, 2.47, 0.584, 0.099)
    b.box(brass, 0, 0.601, 1.96, 2.316, 0.468, 0.029)
    const counterText = surf
      ? 'RENTAL · WORKSHOP'
      : school
        ? 'LESSONS · MEET AT CIT ROC'
        : shop
          ? 'DAY PASS   €65'
          : 'ESPRESSO   €2'
    plane(label(counterText, bg), 0, 0.601, 1.938, 2.245, 0.414, Math.PI)
    if (surf) {
      // Surf Shoppe: freeride & splitboard quiver, 3-tier heated boot dryer
      // rack, rental skis + poles, and an Officina tuning & waxing workbench.
      const surfPalette = [0x1c7a7c, 0xea9a3d, 0xd4502e, 0x245474, cream, 0x2b8c7c]
      const tip = new T.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, halfPi)
      const helmet = (x, y, z, col, lens) => {
        patch(x, y + 0.003, z, 0.28, 0.3, 0.095, 0.62, 'round')
        b.line(iron, x, y, z, x, y + 0.095, z, 0.128, 0.12, 16)
        b.ball(col, x, y + 0.152, z, 0.168, 0.148, 0.18)
        for (const s of [-1, 1]) {
          b.ball(iron, x + 0.12 * s, y + 0.068, z + 0.008, 0.042, 0.062, 0.066)
          b.ball(iron, x + 0.058 * s, y + 0.29, z, 0.011, 0.009, 0.04)
        }
        b.line(iron, x, y + 0.104, z, x, y + 0.158, z, 0.172, 0.172, 20)
        b.ball(iron, x, y + 0.136, z - 0.142, 0.15, 0.074, 0.075)
        b.ball(lens, x, y + 0.138, z - 0.162, 0.135, 0.056, 0.064)
        b.ball(cream, x + 0.044, y + 0.166, z - 0.214, 0.04, 0.006, 0.009)
      }
      const boot = (x, y, z, dir, col) => {
        // Player-scale sculpted alpine ski/snowboard boot facing dir along X.
        b.box(iron, x + dir * 0.03, y + 0.024, z, 0.29, 0.048, 0.112)
        b.box(col, x + dir * 0.025, y + 0.088, z, 0.275, 0.086, 0.106)
        b.box(col, x - dir * 0.045, y + 0.21, z, 0.125, 0.18, 0.108, 0, 0, -dir * 0.11)
        b.box(cream, x - dir * 0.052, y + 0.305, z, 0.118, 0.042, 0.1)
        for (const by of [0.14, 0.225]) b.box(brass, x + dir * 0.02, y + by, z, 0.026, 0.022, 0.116)
      }

      // Left side (-3.96): Freeride & splitboard quiver rack facing center aisle.
      obstacle(-3.96, -0.537, 1.01, 3.325)
      wood.box(walnut, -3.96, 0.218, -0.537, 0.94, 0.436, 3.325)
      wood.box(oak, -3.96, 0.443, -0.537, 1.01, 0.082, 3.325)
      wood.box(spruce, -4.34, 1.24, -0.537, 0.12, 1.56, 3.24)
      wood.box(walnut, -3.96, 1.56, -0.537, 0.56, 0.11, 3.16)
      b.box(brass, -3.65, 1.56, -0.537, 0.036, 0.036, 3.14)
      for (const z of [-2.09, 1.016]) wood.box(spruce, -3.96, 1.04, z, 0.145, 1.18, 0.13)
      for (let j = 0; j < 7; j++) {
        const z = -1.89 + j * 0.453
        const X = -3.64
        const c = surfPalette[j % surfPalette.length]
        const h = 1.48 + (j % 3) * 0.085
        patch(X, 0.489, z, 0.08, 0.32, 0.1, 0.62)
        if (j === 0 || j === 3 || j === 6) {
          const deck = new Batch().box(c, 0, 0, 0, 0.31, 0.047, 1.66).bake(scene, X, 1.185, z)
          deck.rotation.set(-halfPi, -halfPi, 0, 'YXZ')
          attachEquipment(deck, j === 3 ? 'freestyle' : 'snowboard', j === 0 ? null : kitPrint(j + 2))
        } else {
          b.box(c, X, 0.411 + h / 2, z, 0.056, h, 0.304)
          b.add(tip, c, X, 0.411 + h, z, 0.028, 0.165, 0.152)
          // Splitboard centre seam & touring hooks on alternating boards.
          if (j % 2 === 1) {
            b.box(iron, X + 0.032, 0.411 + h / 2, z, 0.008, h * 0.94, 0.014)
            for (const hy of [0.76, 1.54]) b.box(brass, X + 0.034, hy, z, 0.014, 0.038, 0.082)
          } else {
            b.box(cream, X + 0.032, 0.411 + h * 0.72, z, 0.01, 0.11, 0.296)
            b.box(0xea9a3d, X + 0.034, 0.411 + h * 0.64, z, 0.01, 0.042, 0.296)
          }
        }
        for (const t of [-1, 1]) {
          const y = 0.411 + h / 2 + t * 0.27
          b.box(iron, X + 0.036, y, z, 0.06, 0.143, 0.278)
          b.box(ink, X + 0.106, y, z + t * 0.112, 0.172, 0.142, 0.043)
          for (const k of [-1, 1]) {
            b.box(iron, X + 0.08, y + k * 0.056, z, 0.09, 0.03, 0.222)
            b.box(cream, X + 0.116, y, z + k * 0.055, 0.024, 0.156, 0.045)
          }
        }
      }

      // Right side (+3.96): 3-tier heated alpine boot dryer rack & helmet shelf.
      obstacle(3.96, -0.537, 1.01, 3.325)
      wood.box(walnut, 3.96, 0.218, -0.537, 0.94, 0.436, 3.325)
      wood.box(oak, 3.96, 0.443, -0.537, 1.01, 0.082, 3.325)
      wood.box(walnut, 4.34, 1.21, -0.537, 0.14, 1.56, 3.28)
      for (const z of [-2.08, -0.537, 1.01]) {
        b.box(iron, 3.98, 1.18, z, 0.075, 1.54, 0.075)
        b.box(brass, 3.68, 1.18, z, 0.04, 1.46, 0.04)
      }
      const bootCols = [0x1c7a7c, 0xd4502e, 0x243b55, 0xea9a3d, 0x285f66, 0xb8352c]
      for (let tier = 0; tier < 3; tier++) {
        const ty = 0.56 + tier * 0.44
        wood.box(oak, 3.94, ty, -0.537, 0.66, 0.046, 3.16)
        b.box(brass, 3.61, ty + 0.01, -0.537, 0.028, 0.028, 3.16)
        for (let pair = 0; pair < 3; pair++) {
          const pz = -1.62 + pair * 1.08
          const col = bootCols[(pair + tier * 2) % bootCols.length]
          for (const foot of [-1, 1]) {
            const bz = pz + foot * 0.135
            patch(3.86, ty + 0.026, bz, 0.3, 0.13, 0.04, 0.45)
            // Heated air dryer stem rising into each boot cuff.
            b.line(iron, 4.18, ty + 0.02, bz, 3.95, ty + 0.25, bz, 0.016)
            boot(3.84, ty + 0.024, bz, -1, col)
          }
        }
      }
      // Top helmet display shelf on the boot rack (facing aisle).
      wood.box(oak, 3.94, 1.88, -0.537, 0.68, 0.062, 3.24)
      b.box(brass, 3.6, 1.89, -0.537, 0.032, 0.036, 3.24)
      for (let hIdx = 0; hIdx < 5; hIdx++) {
        const hz = -1.78 + hIdx * 0.62
        const hx = 3.88
        patch(hx, 1.914, hz, 0.26, 0.26, 0.08, 0.55, 'round')
        b.line(iron, hx, 1.91, hz, hx, 1.995, hz, 0.115, 0.108, 14)
        b.ball(surfPalette[hIdx % surfPalette.length], hx, 2.05, hz, 0.155, 0.142, 0.165)
        b.ball(iron, hx - 0.13, 2.04, hz, 0.068, 0.068, 0.142)
        b.ball(hIdx % 2 ? 0x6ec3d8 : 0xeb9b41, hx - 0.15, 2.04, hz, 0.054, 0.052, 0.125)
      }

      // Back-left (-3.812, 3.311): Rental skis + brass-ringed ski pole caddy.
      obstacle(-3.812, 3.311, 2.312, 0.701)
      wood.box(walnut, -3.812, 0.19, 3.311, 2.312, 0.38, 0.701)
      wood.box(oak, -3.812, 0.38, 3.311, 2.312, 0.095, 0.716)
      for (const edge of [-1, 1]) {
        wood.box(spruce, -3.812 + edge * 1.091, 1.061, 3.43, 0.092, 1.395, 0.123)
        b.box(iron, -3.812 + edge * 1.091, 0.567, 3.43, 0.105, 0.284, 0.137)
      }
      wood.box(walnut, -3.812, 1.622, 3.325, 2.226, 0.117, 0.155)
      for (let j = 0; j < 5; j++) {
        const u = -4.64 + j * 0.36
        const c = surfPalette[j % surfPalette.length]
        const h = 1.56 + (j % 2) * 0.18
        patch(u, 0.431, 3.315, 0.282, 0.07, 0.098, 0.62)
        for (const s of [-1, 1]) {
          const X = u + s * 0.071
          if (j % 2 === 0) {
            const blade = new Batch().box(c, 0, 0, 0, 0.116, 0.041, 1.668).bake(scene, X, 1.143, 3.265)
            blade.rotation.x = -halfPi - 0.075
            attachEquipment(blade, 'ski', kitPrint(2 + j))
          } else {
            b.box(c, X, 0.269 + h / 2, 3.265, 0.125, h, 0.047, -0.09)
            b.ball(c, X, 0.274 + h, 3.181, 0.062, 0.094, 0.044)
          }
          b.box(iron, X, 1.01, 3.222, 0.093, 0.362, 0.089)
        }
      }
      // Ski pole caddy on the right end of the ski rack.
      b.add(new T.TorusGeometry(0.145, 0.015, 6, 18).rotateX(halfPi), brass, -2.92, 1.05, 3.28)
      for (let k = 0; k < 6; k++) {
        const pa = (k / 6) * Math.PI * 2
        const px = -2.92 + Math.cos(pa) * 0.08,
          pz = 3.28 + Math.sin(pa) * 0.08
        b.line(
          k % 2 ? iron : 0xd4502e,
          px,
          0.43,
          pz,
          px + Math.cos(pa) * 0.02,
          1.64,
          pz + Math.sin(pa) * 0.02,
          0.011,
        )
        b.line(
          0x1f2229,
          px + Math.cos(pa) * 0.02,
          1.54,
          pz + Math.sin(pa) * 0.02,
          px + Math.cos(pa) * 0.02,
          1.68,
          pz + Math.sin(pa) * 0.02,
          0.019,
        )
        b.line(brass, px, 0.52, pz, px, 0.54, pz, 0.042)
      }

      // Back-right (+3.812, 3.311): Open-frame Officina tuning & waxing workbench.
      obstacle(3.812, 3.311, 2.312, 0.701)
      wood.box(walnut, 3.812, 0.45, 3.62, 2.26, 0.9, 0.08)
      for (const lx of [2.74, 4.88])
        for (const lz of [3.02, 3.58]) wood.box(walnut, lx, 0.45, lz, 0.11, 0.9, 0.11)
      wood.box(oak, 3.812, 0.935, 3.311, 2.34, 0.085, 0.74)
      wood.box(oak, 3.812, 0.34, 3.3, 2.16, 0.06, 0.56)
      // Under-bench wax crates and spare bindings resting openly on lower shelf.
      for (const [cx, col] of [
        [3.16, 0x1c7a7c],
        [3.78, 0xea9a3d],
        [4.42, 0xd4502e],
      ]) {
        patch(cx, 0.372, 3.26, 0.48, 0.44, 0.05, 0.45)
        wood.box(spruce, cx, 0.53, 3.26, 0.48, 0.32, 0.44)
        b.box(col, cx, 0.54, 3.034, 0.34, 0.14, 0.016)
      }
      // Two cast-iron tuning vises clamping a snowboard horizontally on the bench.
      for (const vx of [3.22, 4.18]) {
        patch(vx, 0.98, 3.26, 0.18, 0.24, 0.05, 0.55)
        b.box(iron, vx, 1.03, 3.26, 0.14, 0.1, 0.22)
        b.box(brass, vx, 1.04, 3.12, 0.045, 0.045, 0.08)
      }
      b.box(0x1f2833, 3.7, 1.095, 3.26, 1.56, 0.036, 0.31)
      b.box(0xea9a3d, 3.7, 1.116, 3.26, 1.38, 0.008, 0.26)
      b.box(0xd8e0e8, 3.7, 1.096, 3.105, 1.54, 0.014, 0.012)
      // Waxing iron, wax bars, edge file & cork block beside the clamped deck.
      patch(4.62, 0.98, 3.25, 0.32, 0.28, 0.06, 0.52)
      b.box(iron, 4.62, 1.005, 3.26, 0.15, 0.045, 0.21)
      b.box(0xd4502e, 4.62, 1.06, 3.28, 0.12, 0.065, 0.16)
      lamps.box(0xffb54d, 4.62, 1.08, 3.19, 0.036, 0.018, 0.014)
      for (const [wx, col] of [
        [2.82, 0xebb14b],
        [2.94, 0x2f7ec4],
        [3.06, 0xd44b32],
      ])
        b.box(col, wx, 1.005, 3.16, 0.088, 0.042, 0.13)
      // Cedar tool pegboard + warm task lamp + framed Officina plaque on back wall.
      wood.box(spruce, 3.812, 1.84, 3.89, 2.24, 0.96, 0.09)
      wood.box(walnut, 3.812, 2.34, 3.8, 2.28, 0.08, 0.28)
      lamps.box(0xffe1a8, 3.812, 2.29, 3.74, 1.96, 0.025, 0.07)
      for (let t = 0; t < 7; t++) {
        const tx = 2.98 + t * 0.275
        b.box(iron, tx, 1.84 + (t % 2) * 0.06, 3.82, 0.036, 0.28, 0.036)
        b.box(t % 2 ? brass : 0xd4502e, tx, 1.98 + (t % 2) * 0.06, 3.81, 0.072, 0.075, 0.042)
      }
      wood.box(walnut, 3.812, 2.74, 3.89, 1.76, 0.56, 0.09)
      plane(new T.MeshBasicMaterial({ map: workshopSignTexture() }), 3.812, 2.74, 3.835, 1.66, 0.48, Math.PI)

      // Countertop: 3 rental helmets, wax/goggle display tray & address card.
      prop('casco', -0.85, 1.172, 2.29, Math.PI - 0.32, 1.1, () => {
        for (let i = 0; i < 3; i++)
          helmet(-1.82 + i * 0.48, 1.172, 2.29, surfPalette[i], i % 2 ? 0x70bfd5 : 0xe79441)
      })
      prop('scarpone', -1.79, 1.172, 2.29, Math.PI + 0.41, 1.15)
      prop('scarpone', -1.49, 1.172, 2.29, Math.PI + 0.53, 1.15)
      patch(-0.24, 1.176, 2.3, 0.72, 0.34, 0.07, 0.55)
      wood.box(walnut, -0.24, 1.19, 2.3, 0.72, 0.038, 0.34)
      for (let j = 0; j < 3; j++) {
        b.box(surfPalette[(j + 1) % 6], -0.46 + j * 0.22, 1.232, 2.3, 0.14, 0.055, 0.2)
        b.box(brass, -0.46 + j * 0.22, 1.262, 2.3, 0.09, 0.012, 0.12)
      }
    } else if (school) {
      // Preskige Ski & Snowboard School: lesson schedule board, alpine slalom
      // gate flags, waiting bench & trophy cabinet, Cit Roc meeting flags & desk.
      const navy = 0x1a3860,
        crimson = 0xc4372c,
        royal = 0x205da8
      const flagPole = (x, y0, z, h, col, flagDir, tilt = 0) => {
        b.line(iron, x, y0, z, x, y0 + 0.08, z, 0.055, 0.045, 12)
        b.line(col, x, y0 + 0.04, z, x + tilt * h, y0 + h, z, 0.019, 0.017, 10)
        b.ball(cream, x + tilt * h, y0 + h + 0.02, z, 0.028, 0.038, 0.028)
        const fy = y0 + h - 0.28
        const fx = x + tilt * (h - 0.28)
        b.box(col, fx + flagDir * 0.19, fy, z, 0.36, 0.32, 0.018)
        b.box(brass, fx + flagDir * 0.19, fy, z, 0.36, 0.055, 0.022)
        b.box(cream, fx + flagDir * 0.19, fy - 0.072, z, 0.36, 0.028, 0.021)
      }

      // Left side (-3.96): Lesson Schedule Briefing Board + Slalom Gate Flags.
      obstacle(-3.96, -0.537, 1.01, 3.325)
      wood.box(walnut, -3.96, 0.218, -0.537, 0.94, 0.436, 3.325)
      wood.box(oak, -3.96, 0.443, -0.537, 1.01, 0.082, 3.325)
      // Tall framed briefing & timetable board facing the centre aisle (+x).
      for (const bz of [-1.28, 0.38]) wood.box(walnut, -3.96, 1.38, bz, 0.14, 1.88, 0.14)
      wood.box(walnut, -3.96, 1.48, -0.45, 0.16, 1.48, 1.84)
      b.box(brass, -3.86, 1.48, -0.45, 0.036, 1.38, 1.74)
      plane(new T.MeshBasicMaterial({ map: schoolBoardTexture() }), -3.835, 1.48, -0.45, 1.66, 1.3, halfPi)
      // Flanking red & blue slalom race gate flags seated on the plinth.
      for (const [fz, col] of [
        [-1.82, crimson],
        [0.82, royal],
      ]) {
        patch(-3.92, 0.488, fz, 0.24, 0.24, 0.06, 0.55, 'round')
        b.line(iron, -3.92, 0.484, fz, -3.92, 0.57, fz, 0.065, 0.052, 12)
        b.line(col, -3.92, 0.52, fz, -3.92, 2.38, fz, 0.02, 0.018, 10)
        b.ball(cream, -3.92, 2.4, fz, 0.03, 0.04, 0.03)
        // Flag oriented along Z so it reads cleanly from the entrance and aisle.
        b.box(col, -3.89, 2.08, fz + (fz < 0 ? 0.22 : -0.22), 0.02, 0.38, 0.42)
        b.box(brass, -3.885, 2.08, fz + (fz < 0 ? 0.22 : -0.22), 0.024, 0.06, 0.42)
      }

      // Right side (+3.96): Upholstered Guest Waiting Bench & Trophy Cabinet.
      obstacle(3.96, -0.537, 1.01, 3.325)
      wood.box(walnut, 3.96, 0.19, -0.537, 0.94, 0.38, 3.325)
      wood.box(oak, 3.96, 0.4, -0.537, 1.01, 0.06, 3.325)
      for (const bz of [-1.42, -0.537, 0.35]) {
        cushion(navy, 3.84, 0.51, bz, 0.72, 0.16, 0.84)
        cushion(bz === -0.537 ? crimson : navy, 4.24, 0.82, bz, 0.18, 0.54, 0.82)
      }
      // Open-front walnut trophy, numbered bib & certificate shelving above bench.
      wood.box(walnut, 4.4, 1.78, -0.537, 0.08, 1.06, 3.16)
      for (const cz of [-2.08, 1.01]) wood.box(walnut, 4.2, 1.78, cz, 0.44, 1.06, 0.08)
      for (const sy of [1.32, 1.82, 2.28]) wood.box(oak, 4.18, sy, -0.537, 0.44, 0.055, 3.06)
      // Three brass alpine slalom trophies on the middle shelf.
      for (let t = 0; t < 3; t++) {
        const tz = -1.25 + t * 0.72
        patch(4.12, 1.852, tz, 0.16, 0.16, 0.05, 0.5, 'round')
        wood.box(walnut, 4.12, 1.89, tz, 0.12, 0.075, 0.12)
        b.line(brass, 4.12, 1.925, tz, 4.12, 2.04, tz, 0.025, 0.018, 12)
        b.line(brass, 4.12, 2.03, tz, 4.12, 2.18, tz, 0.038, 0.082, 14)
      }
      // Stacked colourful ski school numbered bibs & instructor helmets on lower shelf.
      const bibCols = [royal, 0xebb14b, crimson, 0x25847d]
      for (let k = 0; k < 4; k++) {
        const kz = -1.55 + k * 0.46
        b.box(bibCols[k], 4.14, 1.44, kz, 0.24, 0.16, 0.32)
        b.box(cream, 4.015, 1.44, kz, 0.014, 0.09, 0.12)
      }
      for (let hIdx = 0; hIdx < 2; hIdx++) {
        const hz = 0.25 + hIdx * 0.46
        b.line(iron, 4.14, 1.35, hz, 4.14, 1.43, hz, 0.105, 0.098, 14)
        b.ball(hIdx ? crimson : navy, 4.14, 1.48, hz, 0.145, 0.132, 0.155)
      }

      // Back-left (-3.812, 3.311): Tall Cit Roc Meeting-Point Flags + Instructor Skis.
      obstacle(-3.812, 3.311, 2.312, 0.701)
      wood.box(walnut, -3.812, 0.19, 3.311, 2.312, 0.38, 0.701)
      wood.box(oak, -3.812, 0.38, 3.311, 2.312, 0.095, 0.716)
      flagPole(-4.72, 0.43, 3.28, 2.02, navy, 1, -0.015)
      flagPole(-4.24, 0.43, 3.28, 1.94, crimson, 1, 0.01)
      wood.box(walnut, -3.22, 1.58, 3.34, 1.24, 0.1, 0.14)
      for (let j = 0; j < 3; j++) {
        const u = -3.62 + j * 0.38
        const col = j % 2 ? crimson : navy
        patch(u, 0.431, 3.315, 0.26, 0.07, 0.09, 0.6)
        for (const s of [-1, 1]) {
          const X = u + s * 0.068
          const blade = new Batch().box(col, 0, 0, 0, 0.114, 0.04, 1.66).bake(scene, X, 1.14, 3.265)
          blade.rotation.x = -halfPi - 0.075
          attachEquipment(blade, 'ski', kitPrint(j + 1))
          b.box(iron, X, 1.01, 3.222, 0.09, 0.34, 0.086)
        }
      }

      // Back-right (+3.812, 3.311): Instructor Dispatch Credenza, Radios & Binders.
      obstacle(3.812, 3.311, 2.312, 0.701)
      wood.box(walnut, 3.812, 0.46, 3.311, 2.26, 0.92, 0.68)
      wood.box(oak, 3.812, 0.94, 3.311, 2.32, 0.075, 0.72)
      // Open-front wall bookcase for lesson binders.
      wood.box(walnut, 3.812, 1.82, 3.92, 2.1, 0.92, 0.09)
      for (const cx of [2.79, 4.83]) wood.box(walnut, cx, 1.82, 3.76, 0.08, 0.92, 0.3)
      for (const sy of [1.46, 1.86, 2.26]) {
        wood.box(oak, 3.812, sy, 3.74, 2.02, 0.055, 0.28)
        if (sy < 2.2)
          for (let k = 0; k < 10; k++) {
            const bx = 2.94 + k * 0.19
            b.box(k % 3 === 0 ? crimson : k % 3 === 1 ? navy : cream, bx, sy + 0.16, 3.73, 0.11, 0.28, 0.21)
            b.box(brass, bx, sy + 0.22, 3.62, 0.07, 0.03, 0.015)
          }
      }
      // Four handheld instructor radios in a countertop charging dock.
      patch(3.38, 0.98, 3.22, 0.64, 0.2, 0.05, 0.52)
      b.box(iron, 3.38, 1.005, 3.22, 0.62, 0.045, 0.18)
      for (let r = 0; r < 4; r++) {
        const rx = 3.16 + r * 0.145
        b.box(0x20252f, rx, 1.09, 3.22, 0.072, 0.15, 0.052)
        b.line(iron, rx + 0.02, 1.16, 3.22, rx + 0.02, 1.32, 3.22, 0.008)
        lamps.ball(0x7be8a2, rx, 1.028, 3.128, 0.012, 0.012, 0.01)
      }
      // Framed Cit Roc meeting sign above the dispatch credenza.
      wood.box(walnut, 3.812, 2.66, 3.89, 1.82, 0.48, 0.09)
      plane(label('MEETING POINT · CIT ROC', '#152947', '#ffefc4'), 3.812, 2.66, 3.835, 1.72, 0.39, Math.PI)

      prop('campana', 1, 1.172, 2.3, Math.PI - 0.21, 1)
      // Reception countertop: open Lesson Ledger, brass bell, trail maps & pennant.
      patch(-1.56, 1.176, 2.32, 0.64, 0.44, 0.08, 0.58)
      wood.box(walnut, -1.56, 1.21, 2.34, 0.62, 0.07, 0.42, 0.14)
      b.box(cream, -1.56, 1.255, 2.33, 0.52, 0.022, 0.34, 0.14)
      b.box(navy, -1.56, 1.268, 2.33, 0.018, 0.01, 0.33, 0.14)
      b.line(brass, -1.24, 1.21, 2.26, -1.16, 1.23, 2.42, 0.009)
      // Polished brass reception desk bell.
      patch(-0.96, 1.176, 2.24, 0.16, 0.16, 0.05, 0.55, 'round')
      b.line(iron, -0.96, 1.172, 2.24, -0.96, 1.192, 2.24, 0.072, 0.068, 16)
      b.ball(brass, -0.96, 1.212, 2.24, 0.064, 0.044, 0.064)
      b.line(brass, -0.96, 1.25, 2.24, -0.96, 1.268, 2.24, 0.015)
      // Stack of folded Via Lattea trail maps + mini desktop Cit Roc flag.
      patch(-0.46, 1.176, 2.3, 0.42, 0.32, 0.06, 0.52)
      for (let m = 0; m < 4; m++) {
        b.box(m % 2 ? 0xd9e8f5 : cream, -0.46, 1.186 + m * 0.018, 2.3, 0.36, 0.014, 0.25)
        b.box(crimson, -0.46, 1.195 + m * 0.018, 2.3, 0.26, 0.004, 0.04)
      }
      b.line(brass, -0.04, 1.172, 2.36, -0.04, 1.54, 2.36, 0.01)
      b.line(brass, -0.04, 1.172, 2.36, -0.04, 1.195, 2.36, 0.062, 0.045, 14)
      b.box(crimson, -0.17, 1.44, 2.36, 0.25, 0.16, 0.012)
      b.box(brass, -0.17, 1.44, 2.352, 0.25, 0.028, 0.008)
    } else if (shop) {
      const palette = [0xebb14b, 0xd93229, 0x25847d, 0x245474, cream, 0xfb7743]
      const tip = new T.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, halfPi)
      for (const side of [-1, 1]) {
        const x = side * 3.812
        obstacle(x, 3.311, 2.312, 0.701)
        wood.box(walnut, x, 0.19, 3.311, 2.312, 0.38, 0.701)
        wood.box(oak, x, 0.38, 3.311, 2.312, 0.095, 0.716)
        for (const edge of [-1, 1]) {
          wood.box(spruce, x + edge * 1.091, 1.061, 3.43, 0.092, 1.395, 0.123)
          b.box(iron, x + edge * 1.091, 0.567, 3.43, 0.105, 0.284, 0.137)
        }
        wood.box(walnut, x, 1.622, 3.325, 2.226, 0.117, 0.155)
        for (let j = 0; j < 6; j++) {
          const u = x + (j - 2.5) * 0.355
          const c = palette[(j + (side > 0 ? 1 : 0)) % 6]
          const h = 1.53 + rng() * 0.33
          patch(u, 0.431, 3.315, 0.282, 0.07, 0.098, 0.62)
          for (const s of [-1, 1]) {
            const X = u + s * 0.071
            if (j % 3 === 0) {
              const blade = new Batch().box(c, 0, 0, 0, 0.116, 0.041, 1.668).bake(scene, X, 1.143, 3.265)
              blade.rotation.x = -halfPi - 0.075
              attachEquipment(blade, 'ski', kitPrint((side > 0 ? 1 : 2) + j))
            } else {
              b.box(c, X, 0.269 + h / 2, 3.265, 0.125, h, 0.047, -0.09)
              b.ball(c, X, 0.274 + h, 3.181, 0.062, 0.094, 0.044)
              b.box(ink, X, h + 0.132, 3.182, 0.126, 0.074, 0.031, -0.09)
              b.box(cream, X, h + 0.073, 3.187, 0.125, 0.021, 0.031, -0.09)
              b.box(ink, X, 0.601, 3.306, 0.126, 0.12, 0.048, -0.09)
            }
            b.box(iron, X, 1.01, 3.222, 0.093, 0.362, 0.089)
            for (const k of [-1, 1]) {
              b.box(ink, X, 1.01 + k * 0.137, 3.158, 0.12, 0.114, 0.097)
              b.box(cream, X, 1.01 + k * 0.124, 3.119, 0.084, 0.063, 0.048)
            }
          }
        }
        obstacle(side * 3.96, -0.537, 1.01, 3.325)
        wood.box(walnut, side * 3.96, 0.218, -0.537, 0.94, 0.436, 3.325)
        wood.box(oak, side * 3.96, 0.443, -0.537, 1.01, 0.082, 3.325)
        wood.box(walnut, side * 3.96, 1.54, -0.537, 0.595, 0.125, 3.122)
        for (const z of [-2.09, 1.016]) wood.box(spruce, side * 3.96, 1.036, z, 0.145, 1.184, 0.131)
        for (const d of [-1, 1]) {
          // d is the binding direction in room space on both racks.
          const X = side * 3.96 + d * 0.319
          for (let j = 0; j < 7; j++) {
            const z = -1.89 + j * 0.453
            const c = palette[(j + 3 + (d > 0 ? 1 : 0)) % 6]
            const h = 1.45 + rng() * 0.21
            patch(X, 0.489, z, 0.066, 0.313, 0.099, 0.62)
            if (j % 3 === 0) {
              const deck = new Batch().box(c, 0, 0, 0, 0.31, 0.047, 1.67).bake(scene, X, 1.185, z)
              deck.rotation.set(-halfPi, -d * halfPi, 0, 'YXZ')
              attachEquipment(
                deck,
                j === 3 ? 'freestyle' : 'snowboard',
                j === 0 ? null : kitPrint(j + (side > 0 ? 0 : 1)),
              )
            } else b.box(c, X, 0.411 + h / 2, z, 0.056, h, 0.302)
            for (const t of [-1, 1]) {
              const y = 0.411 + h / 2 + t * 0.273
              b.box(iron, X + d * 0.036, y, z, 0.06, 0.143, 0.278)
              b.box(ink, X + d * 0.107, y, z + t * 0.114, 0.176, 0.144, 0.043)
              for (const k of [-1, 1]) {
                b.box(iron, X + d * 0.081, y + k * 0.057, z, 0.091, 0.031, 0.224)
                b.box(cream, X + d * 0.118, y, z + k * 0.056, 0.024, 0.16, 0.046)
              }
            }
            if (j % 3) {
              b.add(tip, c, X, 0.411 + h, z, 0.028, 0.161, 0.151)
              b.box(ink, X + d * 0.03, 0.417 + h / 2, z, 0.012, 0.205, 0.302)
              for (let i = 0; i < 3; i++)
                b.box(
                  i === 0 ? ink : cream,
                  X + d * 0.033,
                  h + 0.15 + i * 0.064,
                  z,
                  0.013,
                  i === 0 ? 0.073 : 0.023,
                  0.294,
                  0.331,
                )
            }
          }
        }
      }
      for (let i = 0; i < 4; i++) {
        const x = -1.87 + i * 0.483
        if (i % 2 === 0) {
          prop(i === 0 ? 'scarpone' : 'casco', x, 1.172, 2.287, Math.PI + 0.28, 1.1)
          continue
        }
        patch(x, 1.175, 2.287, 0.286, 0.316, 0.102, 0.62, 'round')
        b.line(iron, x, 1.172, 2.287, x, 1.274, 2.287, 0.131, 0.123, 16)
        b.ball(palette[i], x, 1.328, 2.287, 0.171, 0.151, 0.184)
        for (const s of [-1, 1]) {
          b.ball(iron, x + 0.124 * s, 1.24, 2.296, 0.043, 0.064, 0.069)
          b.ball(iron, x + 0.061 * s, 1.467, 2.287, 0.011, 0.009, 0.042)
        }
        b.line(iron, x, 1.28, 2.287, x, 1.335, 2.287, 0.176, 0.176, 20)
        b.ball(iron, x, 1.312, 2.143, 0.153, 0.076, 0.077)
        b.ball(i % 2 ? 0x70bfd5 : 0xe79441, x, 1.313, 2.122, 0.138, 0.058, 0.066)
        b.ball(cream, x + 0.045, 1.342, 2.066, 0.043, 0.006, 0.009)
      }
    } else {
      for (const x of [-3.576, 3.576]) {
        for (const z of [-1.658, 1.248]) {
          table(x, z)
          stool(x - 0.818, z)
          stool(x + 0.818, z)
        }
        obstacle(x, 3.668, 1.648, 0.562)
        wood.box(walnut, x, 1.48, 3.823, 1.627, 2.96, 0.282)
        wood.box(spruce, x, 0.58, 3.683, 1.562, 1.16, 0.504)
        wood.box(oak, x, 2.927, 3.659, 1.693, 0.107, 0.581)
        for (const s of [-1, 1]) {
          wood.box(walnut, x + s * 0.767, 1.445, 3.648, 0.091, 2.89, 0.511)
          wood.box(walnut, x + s * 0.352, 0.597, 3.44, 0.67, 0.998, 0.065)
          b.ball(brass, x + s * 0.097, 0.66, 3.396, 0.032, 0.032, 0.028)
        }
        for (let j = 0; j < 3; j++) {
          const y = 1.177 + 0.558 * j
          wood.box(oak, x, y, 3.616, 1.573, 0.062, 0.44)
          // Keep each row on the existing shelf, clear of the cabinet sides.
          const spread = j === 1 ? 0.348 : 0.333
          prop('cantina', x + spread, y + 0.031, 3.557, Math.PI, j === 1 ? 0.95 : 1)
          prop('cantina', x - spread, y + 0.031, 3.557, Math.PI, j === 1 ? 0.95 : 1, () => {
            for (let i = -3; i <= 3; i++) {
              const u = x + i * 0.195
              const tint = j === 1 ? 0x562f22 : fir
              const shoulder = y + (j === 1 ? 0.248 : 0.311)
              patch(u, y + 0.034, 3.556, 0.12, 0.12, 0.053, 0.62, 'round')
              b.line(tint, u, y + 0.031, 3.556, u, shoulder, 3.556, 0.066, 0.059)
              b.line(tint, u, shoulder, 3.556, u, shoulder + 0.058, 3.556, 0.061, 0.026)
              b.line(tint, u, shoulder + 0.056, 3.556, u, shoulder + 0.125, 3.556, 0.026)
              b.line(brass, u, shoulder + 0.111, 3.556, u, shoulder + 0.155, 3.556, 0.031)
              b.line(i % 2 ? cream : wine, u, y + 0.08, 3.556, u, y + 0.229, 3.556, 0.068, 0.066)
              b.box(i % 2 ? wine : brass, u, y + 0.162, 3.488, 0.046, 0.046, 0.014, 0, 0, 0.785)
            }
          })
        }
      }
      patch(-0.445, 1.175, 2.354, 1.081, 0.314, 0.069, 0.69)
      wood.box(walnut, -0.445, 1.191, 2.354, 1.081, 0.038, 0.314)
      for (let i = 0; i < 2; i++) cup(-0.82 + i * 0.25, 1.21, 2.354)
      prop('cornetti', -0.198, 1.21, 2.354, Math.PI, 1)
      patch(-1.598, 1.175, 2.452, 0.908, 0.744, 0.111, 0.59)
      prop('barista', -1.598, 1.172, 2.444, Math.PI, 1, () => {
        cushion(wine, -1.598, 1.464, 2.551, 0.947, 0.584, 0.59)
        b.box(iron, -1.598, 1.388, 2.25, 0.801, 0.352, 0.155)
        b.box(iron, -1.598, 1.204, 2.203, 0.895, 0.064, 0.415)
        b.box(brass, -1.598, 1.218, 1.998, 0.89, 0.022, 0.027)
        b.box(wine, -1.598, 1.631, 2.293, 0.911, 0.179, 0.419)
        b.line(brass, -1.598, 1.635, 2.095, -1.598, 1.635, 2.054, 0.075, 0.075, 18)
        b.line(cream, -1.598, 1.635, 2.054, -1.598, 1.635, 2.049, 0.057, 0.057, 18)
        b.line(iron, -1.598, 1.615, 2.044, -1.574, 1.669, 2.044, 0.006)
        for (const s of [-1, 1]) {
          const x = -1.598 + s * 0.204
          b.line(brass, x, 1.552, 2.139, x, 1.424, 2.139, 0.068, 0.046)
          b.line(iron, x, 1.463, 2.139, x + s * 0.179, 1.448, 2.114, 0.022)
          for (let i = -1; i <= 1; i++)
            lamps.ball(i === 1 ? 0x7ce8ac : cream, x + i * 0.057, 1.631, 2.079, 0.015, 0.015, 0.012)
          b.line(cream, x, 1.236, 2.103, x, 1.324, 2.103, 0.036, 0.052)
        }
      })
    }
  }
  const boards = wood.bake(scene, finishMaterial(timber, grain, 0.54))
  const rocks = rock.bake(scene, finishMaterial(stone, grain, 0.89))
  const objects = b.bake(scene)
  const bulbs = mesh(lamps.geom(), glow, scene)
  finish()
  install(scene, sky[0], objects, boards, bulbs)
  for (const obj of staticMeshes) freezeStatic(obj)
  for (const obj of [boards, rocks, objects, bulbs]) freezeStatic(obj)
  return { scene, camera, windows, light, sun, sky, pendant, daylight, fire, hearth, boxes, nameboard, bg }
}
