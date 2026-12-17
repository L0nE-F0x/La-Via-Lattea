import * as T from 'three/webgpu'
import { pass, screenUV, mix, float, vec3, vec4, luminance } from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { mountains } from './terrain.js'
import { prepareLarches } from './conifers.js'
import { woodland } from './woods.js'
import { loadModel } from './resort-models.js'
import { preparePlayer, playerActors, removePlayer } from './player.js'
import { normalizeKit } from './rider-kit.js'
import { groundFall } from './board-fall.js'
import { cabinPivot, smooth } from './lift-system.js'
import { pitchFlip } from './riding.js'
import { darkness } from './daylight.js'
import { prepareSurfaces, surfaceFiltering, focusGlass } from './alpine-surface.js'
import { grain } from './craft.js'
import { windowRenderer } from './window-view.js'

function film(renderer, scene, camera) {
  const pipeline = new T.RenderPipeline(renderer)
  const beauty = pass(scene, camera)
  const color = beauty.getTextureNode('output')
  const occlusion = ao(beauty.getTextureNode('depth'), null, camera)
  occlusion.resolutionScale = 0.5
  occlusion.radius.value = 0.88
  occlusion.thickness.value = 0.62
  occlusion.samples.value = 12
  const shade = mix(vec3(0.27, 0.32, 0.44), vec3(1), occlusion.getTextureNode().r)
  const glare = bloom(color, 0.095, 0.38, 0.855)
  glare.smoothWidth.value = 0.23
  const light = color.rgb.mul(shade).add(glare.rgb.mul(vec3(1, 0.87, 0.75)))
  const luma = luminance(light)
  // Cool the shadows and compress the top end so texture survives in sunlit snow.
  const split = mix(vec3(0.96, 1, 1.045), vec3(1.042, 1.021, 0.976), luma.smoothstep(0.12, 0.82))
  const rolloff = float(1.085).div(luma.sub(0.77).max(0).mul(0.745).add(1))
  const vignette = float(1).sub(screenUV.sub(0.5).length().smoothstep(0.21, 0.8).mul(0.19))
  pipeline.outputNode = vec4(light.mul(split).mul(rolloff).mul(vignette), 1)
  return (source = scene) => {
    beauty.scene = source
    pipeline.render()
  }
}

// Wait once on arrival, including the final postprocessing pass. The first
// shaders may still be compiling after the renderer submits its commands.
async function presented(renderer) {
  const backend = renderer.backend
  if (backend.isWebGPUBackend) {
    await backend.device.queue.onSubmittedWorkDone()
    await new Promise(requestAnimationFrame)
    return
  }
  const gl = backend.gl
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  if (!sync) throw Error('Could not submit the first WebGL frame')
  try {
    gl.flush()
    let status
    do {
      await new Promise(requestAnimationFrame)
      status = gl.clientWaitSync(sync, 0, 0)
    } while (status === gl.TIMEOUT_EXPIRED)
    if (status === gl.WAIT_FAILED) throw Error('Could not complete the first WebGL frame')
  } finally {
    gl.deleteSync(sync)
  }
}

export async function createView(prefs, { houses, road }, onStage, kit = normalizeKit()) {
  const models = Promise.all([preparePlayer(kit), loadModel('car')])
  const forestArt = prepareLarches()
  let renderer, pipeline, interiorFilm
  const drawWindows = windowRenderer()
  const threshold = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  async function setup(forceWebGL) {
    renderer = new T.WebGPURenderer({
      antialias: prefs.quality !== 'Performance',
      logarithmicDepthBuffer: true,
      forceWebGL,
    })
    await renderer.init()
    pipeline = interiorFilm = null
    renderer.shadowMap.type = T.PCFShadowMap
    renderer.domElement.id = 'game'
    document.body.prepend(renderer.domElement)
    if (renderer.backend.isWebGPUBackend)
      renderer.onDeviceLost = async (info) => {
        console.warn('Switching to WebGL 2', info.message)
        renderer.domElement.remove()
        ready = false
        await setup(true)
        configure()
        ready = true
      }
  }
  let ready = true
  const adapter = await navigator.gpu
    ?.requestAdapter({ powerPreference: 'high-performance' })
    .catch(() => null)
  const software = adapter?.info?.isFallbackAdapter || adapter?.info?.architecture === 'swiftshader'
  if (software) prefs.quality = 'Performance'
  await setup(
    location.search.includes('webgl') || !adapter || (software && !location.search.includes('webgpu')),
  )
  onStage?.('renderer')
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(58, 1, 0.11, 29500)
  const [terrain, larches] = await Promise.all([mountains(scene, road), forestArt, prepareSurfaces()])
  // Both maps use grain.png. The terrain awaits its image, but the timber
  // material can still be loading when configure() requests a GPU upload.
  if (!grain.image) {
    grain.image = terrain.grain.image
    grain.needsUpdate = true
  }
  onStage?.('terrain')
  const trunks = [],
    trees = woodland(scene, terrain, houses, trunks, larches)
  await models
  let { actors, board } = playerActors(scene, kit)
  onStage?.('actors')
  let revision = 0
  const configure = () => {
    revision++
    const quality = prefs.quality
    if (quality === 'High' && renderer.backend.isWebGPUBackend) pipeline ??= film(renderer, scene, camera)
    const samples = Math.min(
      renderer.getMaxAnisotropy() || 1,
      quality === 'High' ? 16 : quality === 'Balanced' ? 8 : 4,
    )
    surfaceFiltering(samples)
    for (const map of [terrain.grain, grain]) {
      if (map.anisotropy === samples) continue
      map.anisotropy = samples
      map.needsUpdate = true
    }
    renderer.shadowMap.enabled = quality !== 'Performance'
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, quality === 'High' ? 1.5 : quality === 'Balanced' ? 1 : 0.74),
    )
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    terrain.weather(prefs.weather, renderer.shadowMap.enabled)
  }
  addEventListener('resize', configure)
  configure()
  // In walk mode the body stays upright. Give the boots the gradient in the
  // local forward/right axes instead of rotating the whole person on a slope.
  function footing(p, yaw) {
    const x = Math.sin(yaw) * 0.5,
      z = Math.cos(yaw) * 0.5,
      h = terrain.walkHeight ?? terrain.height
    return {
      pitch: Math.atan(h(p.x - x, p.z - z) - h(p.x + x, p.z + z)),
      roll: Math.atan(h(p.x + z, p.z - x) - h(p.x - z, p.z + x)),
    }
  }
  function draw(
    p,
    kind,
    aim,
    cam,
    rot,
    t,
    pace,
    grab,
    tilt,
    spin,
    roll,
    lift = false,
    edge = 0,
    slip = 0,
    compression = 0,
    clock = t,
    stand = 0,
    scan = 0,
    showBoard = lift,
    glide = 0,
    jump = 0,
    landing = 0,
    fall = null,
    skating = null,
    carve = null,
  ) {
    board.visible = showBoard
    if (!ready) return
    terrain.move(p.x, p.z)
    let support
    camera.position.copy(cam)
    camera.lookAt(aim)
    for (const [k, a] of Object.entries(actors)) {
      a.root.visible = k === kind && (prefs.camera !== 'First person' || (kind === 'seat' && !lift))
      if (a.root.visible) {
        a.root.position.copy(p)
        a.root.rotation.set(tilt, rot, roll, 'YXZ')
        if (k === 'seat' && skating?.cabin?.type === 'gondola') cabinPivot(a.root, stand)
        const flip = fall ? fall.flipError * (1 - smooth(0, 0.25, fall.age)) : carve?.flip
        if (flip) pitchFlip(a.root, flip, fall?.air ?? carve.clearance, spin, fall?.flipSkid)
        if (spin) a.root.rotateY(spin)
        if (carve?.pop) a.root.rotateX(carve.pop)
        // Look over the new leading shoulder when riding switch.
        const lead = fall?.lead ?? Math.cos(spin)
        a.pose(
          -edge * 0.7 * lead,
          t,
          pace,
          grab,
          slip,
          compression,
          clock,
          lift,
          k === 'walk' ? footing(p, rot) : undefined,
          false,
          stand,
          scan,
          glide,
          jump,
          landing,
          lead,
          skating,
          carve,
        )
        if (fall) support = groundFall(a, fall, terrain.snowHeight)
      }
    }
    focusGlass(p)
    terrain.focus(p, kind, rot + spin, carve?.cant, support)
    trees.sight.fit(camera, p, actors[kind])
    if (pipeline && prefs.quality === 'High') pipeline()
    else renderer.render(scene, camera)
  }
  return {
    scene,
    terrain,
    moveTrees: trees.move,
    trunks,
    camera,
    async changeRider(next, current) {
      await preparePlayer(next)
      if (!current()) return
      const replacement = playerActors(scene, next)
      const released = new Set()
      for (const actor of Object.values(actors)) removePlayer(actor.root, released)
      actors = replacement.actors
      board = replacement.board
    },
    get liftBoard() {
      return board.visible && actors.seat.root.visible
    },
    draw,
    async captureFrame(redraw) {
      if (!ready) throw Error('Camera unavailable')
      const canvas = renderer.domElement
      const drawing = revision
      // WebGPU can still expose the last presented camera right after a
      // cut. Wait for the new image, then draw in the readback frame too
      // so WebGL's non-preserved drawing buffer is populated.
      await presented(renderer)
      if (!ready || drawing !== revision || !canvas.width || !canvas.height) throw Error('Camera unavailable')
      redraw()
      return new Promise((resolve, reject) => {
        canvas.toBlob((png) => {
          if (png?.size) resolve(png)
          else reject(Error('Unable to encode the photo'))
        }, 'image/png')
      })
    },
    async present(drawFrame) {
      // Resizing clears the canvas. A device switch also replaces it.
      // Submit again if either happened while the GPU was working.
      let drawing
      do {
        await new Promise(requestAnimationFrame)
        if (!ready) continue
        drawing = revision
        drawFrame()
        await presented(renderer)
      } while (!ready || drawing !== revision)
    },
    get daylight() {
      return 1 - darkness.value
    },
    drawInterior(room) {
      if (!ready) return
      for (const actor of Object.values(actors)) actor.root.visible = false
      trees.sight.clear()
      const [x, z] = room.door.p
      terrain.move(x, z)
      terrain.focus(threshold.set(x, room.height, z), 'seat', 0)
      const sun = terrain.sun
      room.sun.color.copy(sun.color)
      room.sun.position
        .copy(sun.position)
        .sub(sun.target.position)
        .applyAxisAngle(up, -Math.PI - room.door.yaw)
        .setLength(14)
      if (!renderer.shadowMap.enabled) room.sun.intensity *= 0.26
      room.daylight.visible = !renderer.shadowMap.enabled
      // Window views share the sun and the same nearby town. Draw its
      // 2048² outdoor shadow once per frame even when two bays are in shot.
      const auto = sun.shadow.autoUpdate
      sun.shadow.autoUpdate = false
      sun.shadow.needsUpdate = true
      try {
        drawWindows(renderer, scene, room, prefs.quality)
      } finally {
        sun.shadow.autoUpdate = auto
      }
      if (pipeline && prefs.quality === 'High') {
        interiorFilm ??= film(renderer, room.scene, room.camera)
        interiorFilm(room.scene)
      } else renderer.render(room.scene, room.camera)
    },
    configure,
    setHour: terrain.setHour,
    setResort: terrain.setResort,
    get backend() {
      return renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'
    },
  }
}
