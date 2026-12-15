import * as T from 'three/webgpu'
import { mountains } from './terrain.js'
import { woodland } from './woods.js'
import { person, liftBoard } from './people.js'
import { V, clamp } from './geometry.js'

export async function createView(prefs, houses) {
  let renderer
  async function setup(forceWebGL) {
    renderer = new T.WebGPURenderer({
      antialias: prefs.quality === 'High',
      logarithmicDepthBuffer: true,
      forceWebGL,
    })
    await renderer.init()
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
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null)
  const software = adapter?.info?.isFallbackAdapter || adapter?.info?.architecture === 'swiftshader'
  if (software) prefs.quality = 'Performance'
  await setup(location.search.includes('webgl') || !adapter || (software && !location.search.includes('webgpu')))
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(58, 1, 0.11, 29500)
  const terrain = await mountains(scene),
    trunks = [],
    trees = woodland(scene, terrain, houses, trunks)
  const actors = {}
  for (const type of ['walk', 'board', 'seat']) {
    actors[type] = person(type)
    scene.add(actors[type].root)
  }
  const board = liftBoard()
  actors.seat.root.add(board)
  const configure = () => {
    const quality = prefs.quality
    renderer.shadowMap.enabled = quality !== 'Performance'
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, quality === 'High' ? 1.5 : quality === 'Balanced' ? 1 : 0.74),
    )
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    terrain.weather(prefs.weather)
  }
  addEventListener('resize', configure)
  configure()
  function draw(p, kind, aim, cam, rot, t, pace, grab, tilt, spin, roll, lift = false, edge = 0) {
    board.visible = lift
    if (!ready) return
    terrain.move(p.x, p.z)
    terrain.focus(p, kind)
    trees(p.x, p.z)
    camera.position.copy(cam)
    camera.lookAt(aim)
    for (const [k, a] of Object.entries(actors)) {
      a.root.visible = k === kind && (prefs.camera !== 'First person' || (kind === 'seat' && !lift))
      if (a.root.visible) {
        a.root.position.copy(p)
        a.root.rotation.set(tilt, rot + spin, roll, 'YXZ')
        a.pose(-edge * 0.7, t, pace, grab)
      }
    }
    renderer.render(scene, camera)
  }
  return {
    scene,
    terrain,
    trunks,
    camera,
    draw,
    configure,
    get backend() {
      return renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'
    },
  }
}
