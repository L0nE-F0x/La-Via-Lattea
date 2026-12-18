import * as T from 'three/webgpu'
import { pass, screenUV, mix, float, vec3, vec4, luminance, getViewPosition, uniform } from 'three/tsl'
import { ao } from 'three/addons/tsl/display/GTAONode.js'
import { godrays } from 'three/addons/tsl/display/GodraysNode.js'
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js'
import { bloom } from 'three/addons/tsl/display/BloomNode.js'
import { mountains } from './terrain.js'
import { prepareLarches } from './conifers.js'
import { woodland } from './woods.js'
import { preparePlayer, playerActors, skiActors, removePlayer } from './player.js'
import { normalizeKit } from './rider-kit.js'
import { groundFall } from './board-fall.js'
import { skiFall } from './guest-fall.js'
import { cabinPivot, smooth } from './lift-system.js'
import { pitchFlip } from './riding.js'
import { darkness, sunset, overcast } from './daylight.js'
import { prepareSurfaces, surfaceFiltering, focusGlass } from './alpine-surface.js'
import { grain } from './craft.js'
import { prepareVillageFacades } from './village-material.js'
import { releaseWindowTargets, windowRenderer } from './window-view.js'
import { ensureStars } from './sky.js'
import {
  prepareGrain,
  restoreAllTextures,
  setActiveBackend,
  setMainRenderer,
  updateTextureAnisotropy,
} from './texture-memory.js'

let webglReverseZSupport = null
function supportsWebGLReverseZ() {
  if (webglReverseZSupport !== null) return webglReverseZSupport
  if (typeof document === 'undefined') return false
  try {
    const probe = document.createElement('canvas')
    probe.width = probe.height = 1
    const gl = probe.getContext('webgl2')
    webglReverseZSupport = Boolean(gl?.getExtension('EXT_clip_control'))
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    webglReverseZSupport = false
  }
  return webglReverseZSupport
}

// Three.js 0.187 ShadowNode allocates both an unused rgba8 ShadowMap color
// target (16 MB at 2048²) and a ShadowDepthTexture (16 MB) even for standard
// PCFShadowMap without transmitted shadows. Use a depth-only RenderTarget
// (count: 0) to drop the unused color attachment (-20 MB VRAM across outdoor
// + interior sun shadows) with bit-identical PCF shadow sampling.
let depthOnlyShadowsInstalled = false
function installDepthOnlyShadows() {
  if (depthOnlyShadowsInstalled) return
  const proto = T.ShadowNode?.prototype
  if (typeof proto?.setupRenderTarget !== 'function') return
  depthOnlyShadowsInstalled = true
  const original = proto.setupRenderTarget
  proto.setupRenderTarget = function (shadow, builder) {
    const renderer = builder?.renderer
    if (
      renderer &&
      renderer.shadowMap.type === T.PCFShadowMap &&
      !renderer.shadowMap.transmitted &&
      !shadow.isPointLightShadow
    ) {
      const depthTexture = new T.DepthTexture(shadow.mapSize.width, shadow.mapSize.height)
      depthTexture.name = 'ShadowDepthTexture'
      depthTexture.compareFunction = renderer.reversedDepthBuffer
        ? T.GreaterEqualCompare
        : T.LessEqualCompare
      const shadowMap = builder.createRenderTarget(shadow.mapSize.width, shadow.mapSize.height, {
        count: 0,
      })
      shadowMap.depthTexture = depthTexture
      return { shadowMap, depthTexture }
    }
    return original.call(this, shadow, builder)
  }
}

// Three.js 0.187 _getShadowNodes unconditionally compiles colorNode.a and map.a
// into shadow pass fragment shaders even on strictly opaque materials (no alphaTest,
// no transparency, no mask/transmission). Bypass colorNode in that case so all
// opaque shadow casters share one minimal depth-only shadow shader.
function installOpaqueShadowBypass(renderer) {
  if (typeof renderer._getShadowNodes !== 'function') return
  const original = renderer._getShadowNodes.bind(renderer)
  renderer._getShadowNodes = function (material) {
    if (
      !material.transparent &&
      !material.alphaTest &&
      !material.alphaMap &&
      !material.castShadowNode &&
      !material.maskNode &&
      !material.maskShadowNode &&
      !this.shadowMap.transmitted
    ) {
      const version = material.version
      const store = this._cacheShadowNodes
      let cache = store?.get(material)
      if (cache === undefined || cache.version !== version) {
        const depthNode = material.depthNode && material.depthNode.isNode ? material.depthNode : null
        const positionNode =
          material.castShadowPositionNode && material.castShadowPositionNode.isNode
            ? material.castShadowPositionNode
            : material.positionNode && material.positionNode.isNode
              ? material.positionNode
              : null
        cache = { version, colorNode: null, depthNode, positionNode }
        store?.set(material, cache)
      }
      return cache
    }
    return original(material)
  }
}

// Short shafts of light between trees, cast from the same shadow map as
// the piste. Reconstruct distance at full resolution so upsampling cannot
// paint a luminous halo on the rider or the nearest snow.
function iceLight(depth, camera, terrain, outdoors) {
  const shafts = godrays(depth, camera, terrain.sun)
  shafts.resolutionScale = 0.32
  shafts.raymarchSteps.value = 27
  shafts.density.value = 0.58
  shafts.maxDensity.value = 0.28
  shafts.distanceAttenuation.value = 0
  const column = gaussianBlur(shafts.getTextureNode(), 1, 2).r
  const eye = getViewPosition(screenUV, depth.r, uniform(camera.projectionMatrixInverse))
  const ray = uniform(camera.matrixWorld).mul(vec4(eye.normalize(), 0)).xyz
  const sunward = ray.dot(terrain.shade.direction).clamp().pow(6)
  const phase = sunward.mul(1.36).add(sunset.mul(0.21)).add(0.13)
  const tint = mix(vec3(1.07, 0.97, 0.86), vec3(1.36, 0.76, 0.36), sunset)
  const sun = outdoors.mul(darkness.oneMinus()).mul(overcast.oneMinus())
  return tint.mul(column).mul(phase).mul(sun).mul(eye.length().smoothstep(4, 12))
}

function film(renderer, scene, camera, terrain) {
  const pipeline = new T.RenderPipeline(renderer)
  const beauty = pass(scene, camera)
  const color = beauty.getTextureNode('output')
  const depth = beauty.getTextureNode('depth')
  const occlusion = ao(depth, null, camera)
  occlusion.resolutionScale = 0.5
  occlusion.radius.value = 0.88
  occlusion.thickness.value = 0.62
  occlusion.samples.value = 12
  const shade = mix(vec3(0.27, 0.32, 0.44), vec3(1), occlusion.getTextureNode().r)
  const glare = bloom(color, 0.095, 0.38, 0.855)
  glare.smoothWidth.value = 0.23
  const outdoors = uniform(1)
  const rays = iceLight(depth, camera, terrain, outdoors)
  const light = color.rgb
    .mul(shade)
    .add(glare.rgb.mul(vec3(1, 0.87, 0.75)))
    .add(rays)
  const luma = luminance(light)
  // Cool the shadows and compress the top end so texture survives in sunlit snow.
  const split = mix(vec3(0.96, 1, 1.045), vec3(1.042, 1.021, 0.976), luma.smoothstep(0.12, 0.82))
  const rolloff = float(1.085).div(luma.sub(0.77).max(0).mul(0.745).add(1))
  const vignette = float(1).sub(screenUV.sub(0.5).length().smoothstep(0.21, 0.8).mul(0.19))
  pipeline.outputNode = vec4(light.mul(split).mul(rolloff).mul(vignette), 1)
  let currentCamera = camera
  return (source = scene, viewCamera = camera) => {
    outdoors.value = source === scene ? 1 : 0
    beauty.scene = source
    beauty.camera = viewCamera
    if (currentCamera !== viewCamera) {
      currentCamera = viewCamera
      occlusion._camera = viewCamera
      occlusion._cameraProjectionMatrix.value = viewCamera.projectionMatrix
      occlusion._cameraProjectionMatrixInverse.value = viewCamera.projectionMatrixInverse
      occlusion._cameraNear.object = viewCamera
      occlusion._cameraFar.object = viewCamera
    }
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
  const models = preparePlayer(kit)
  const forestArt = prepareLarches()
  let renderer, pipeline, activeInteriorWindows = null
  const drawWindows = windowRenderer()
  const threshold = new T.Vector3()
  const up = new T.Vector3(0, 1, 0)
  let restoringContext = false
  async function setup(forceWebGL) {
    const useReverseZ = !forceWebGL || supportsWebGLReverseZ()
    renderer = new T.WebGPURenderer({
      antialias: prefs.quality !== 'Performance',
      alpha: false,
      powerPreference: 'high-performance',
      reversedDepthBuffer: useReverseZ,
      logarithmicDepthBuffer: !useReverseZ,
      forceWebGL,
    })
    await renderer.init()
    installDepthOnlyShadows()
    installOpaqueShadowBypass(renderer)
    setActiveBackend(renderer.backend.isWebGPUBackend)
    setMainRenderer(renderer)
    pipeline = null
    renderer.shadowMap.type = T.PCFShadowMap
    renderer.domElement.id = 'game'
    document.body.prepend(renderer.domElement)
    if (renderer.backend.isWebGPUBackend) {
      renderer.onDeviceLost = async (info) => {
        console.warn('Switching to WebGL 2', info.message)
        ready = false
        setMainRenderer(null)
        if (activeInteriorWindows) {
          releaseWindowTargets(activeInteriorWindows, true)
          activeInteriorWindows = null
        }
        const stale = renderer
        try {
          stale.dispose()
        } catch {}
        stale.domElement.remove()
        await setup(true)
        await restoreAllTextures()
        configure()
        ready = true
      }
    } else {
      const current = renderer
      const canvas = current.domElement
      current.onDeviceLost = (info) => {
        if (renderer !== current) return
        ready = false
        setMainRenderer(null)
        console.warn('WebGL context lost', info?.message ?? '')
      }
      canvas.addEventListener(
        'webglcontextlost',
        (event) => {
          event.preventDefault()
          if (renderer !== current) return
          ready = false
          setMainRenderer(null)
        },
        false,
      )
      canvas.addEventListener(
        'webglcontextrestored',
        async () => {
          if (restoringContext || renderer !== current) return
          restoringContext = true
          try {
            const stale = current
            const gl = stale?.backend?.gl
            // On webglcontextrestored, all prior GL object handles belong to the
            // lost context; calling stale.dispose() against the restored context
            // emits deleteVertexArray/delete warnings. Detach stale callbacks,
            // lose the discarded context so releasing window RT listeners is a
            // silent no-op, skip stale.dispose(), and replace the canvas cleanly.
            stale.onDeviceLost = () => {}
            renderer = null
            if (gl && !gl.isContextLost()) {
              try {
                gl.getExtension('WEBGL_lose_context')?.loseContext()
              } catch {}
            }
            if (activeInteriorWindows) {
              releaseWindowTargets(activeInteriorWindows, true)
              activeInteriorWindows = null
            }
            canvas.remove()
            await setup(true)
            await restoreAllTextures()
            configure()
            ready = true
          } catch (err) {
            console.warn('WebGL context restore failed', err)
          } finally {
            restoringContext = false
          }
        },
        false,
      )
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
  const [terrain, larches] = await Promise.all([
    mountains(scene, road),
    forestArt,
    prepareSurfaces(),
  ])
  // Adopt terrain.grain's already-downloaded image into shared grain.png so
  // grain.png is fetched once over the wire while still releasing its CPU copy.
  await prepareGrain(terrain.grain?.image)
  prepareVillageFacades()
  // Fallback if grain.png decode failed while terrain already has it.
  if (!grain.image && terrain.grain?.image) {
    grain.image = terrain.grain.image
    grain.needsUpdate = true
  }
  onStage?.('terrain')
  const trunks = [],
    trees = woodland(scene, terrain, houses, trunks, larches)
  await models
  let { actors, board } = playerActors(scene, kit)
  let ski = skiActors(scene, kit)
  onStage?.('actors')
  let revision = 0
  const configure = () => {
    revision++
    const quality = prefs.quality
    if (quality === 'High' && renderer.backend.isWebGPUBackend)
      pipeline ??= film(renderer, scene, camera, terrain)
    const samples = Math.min(
      renderer.getMaxAnisotropy() || 1,
      quality === 'High' ? 16 : quality === 'Balanced' ? 8 : 4,
    )
    surfaceFiltering(samples)
    for (const map of [terrain.grain, grain]) {
      updateTextureAnisotropy(map, samples)
    }
    renderer.shadowMap.enabled = quality !== 'Performance'
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, quality === 'High' ? 1.5 : quality === 'Balanced' ? 1 : 0.74),
    )
    renderer.setSize(innerWidth, innerHeight)
    camera.coordinateSystem = renderer.coordinateSystem
    camera._reversedDepth = Boolean(renderer.reversedDepthBuffer)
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
    const skis = !!skating?.skis
    board.visible = showBoard && !skis
    for (const blade of ski.blades) blade.visible = showBoard && skis
    if (!ready) return
    if (activeInteriorWindows) {
      releaseWindowTargets(activeInteriorWindows)
      activeInteriorWindows = null
    }
    terrain.move(p.x, p.z)
    let support
    camera.position.copy(cam)
    camera.lookAt(aim)
    const active = skis ? ski.actors : actors
    for (const actor of Object.values(skis ? actors : ski.actors)) actor.root.visible = false
    for (const [k, a] of Object.entries(active)) {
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
        if (fall && skis) skiFall(a, fall)
        else if (fall) support = groundFall(a, fall, terrain.snowHeight)
      }
    }
    focusGlass(p)
    terrain.focus(p, skis && kind === 'board' ? 'ski' : kind, rot + spin, carve?.cant, support)
    trees.sight.fit(camera, p, active[kind])
    ensureStars()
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
      const skis = skiActors(scene, next)
      const released = new Set()
      for (const actor of Object.values(actors)) removePlayer(actor.root, released)
      for (const actor of Object.values(ski.actors)) removePlayer(actor.root, released)
      ski = skis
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
      activeInteriorWindows = room.windows
      if (room.camera.reversedDepth !== Boolean(renderer.reversedDepthBuffer) || room.camera.coordinateSystem !== renderer.coordinateSystem) {
        room.camera.coordinateSystem = renderer.coordinateSystem
        room.camera._reversedDepth = Boolean(renderer.reversedDepthBuffer)
        room.camera.updateProjectionMatrix()
      }
      for (const actor of Object.values(actors)) actor.root.visible = false
      for (const actor of Object.values(ski.actors)) actor.root.visible = false
      trees.sight.clear()
      const [x, z] = room.door.p
      terrain.move(x, z)
      terrain.focus(threshold.set(x, room.height, z), 'seat', 0)
      const sun = terrain.sun
      room.sun.color.copy(sun.color)
      const prevSunX = room.sun.position.x,
        prevSunY = room.sun.position.y,
        prevSunZ = room.sun.position.z
      room.sun.position
        .copy(sun.position)
        .sub(sun.target.position)
        .applyAxisAngle(up, -Math.PI - room.door.yaw)
        .setLength(14)
      if (
        room.sun.intensity > 0 &&
        (room.sun.position.x - prevSunX) ** 2 +
          (room.sun.position.y - prevSunY) ** 2 +
          (room.sun.position.z - prevSunZ) ** 2 >
          1e-6
      ) {
        room.sun.shadow.needsUpdate = true
      }
      if (!renderer.shadowMap.enabled) room.sun.intensity *= 0.26
      room.daylight.visible = !renderer.shadowMap.enabled
      // Window views share the sun and the same nearby town. Draw its
      // 2048² outdoor shadow once per frame even when two bays are in shot.
      const auto = sun.shadow.autoUpdate
      sun.shadow.autoUpdate = false
      sun.shadow.needsUpdate = true
      ensureStars()
      try {
        drawWindows(renderer, scene, room, prefs.quality)
      } finally {
        sun.shadow.autoUpdate = auto
      }
      if (pipeline && prefs.quality === 'High') {
        pipeline(room.scene, room.camera)
      } else renderer.render(room.scene, room.camera)
    },
    configure,
    setHour(hour) {
      terrain.setHour(hour)
      ensureStars()
    },
    setResort: terrain.setResort,
    get backend() {
      return renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'
    },
  }
}
