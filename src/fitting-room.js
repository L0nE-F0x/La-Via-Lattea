import * as T from 'three/webgpu'
import { drawPrint, kitPrint } from './equipment.js'
import { restorePreviewTextures } from './alpine-surface.js'
import { person } from './people.js'
import { skiPair } from './travelling-gear.js'
import { preparePlayer, removePlayer } from './player.js'
import { pauseTextureRelease, resumeTextureRelease } from './texture-memory.js'

// Reuse the equipment graphics. Showing the nose keeps the sunset,
// mountains and slalom stripes readable even at the smallest size.
export function paintDecks(panel) {
  const icon = document.createElement('canvas')
  icon.width = 64
  icon.height = 96
  const ctx = icon.getContext('2d')
  ctx.scale(0.5, 0.25)
  for (const button of panel.querySelectorAll('[data-choice="deck"]')) {
    const print = kitPrint(Number(button.dataset.index))
    if (!print) continue
    drawPrint(ctx, print)
    button.querySelector('i').style.backgroundImage = 'url(' + icon.toDataURL() + ')'
  }
}

// Use the same cached heads, skinned clothes, boots and board as the three
// game poses. Only render a frame when the selection, light or view changes.
export async function fittingRoom(host, skis = false) {
  pauseTextureRelease()
  const renderer = new T.WebGPURenderer({ alpha: true, antialias: true, forceWebGL: true })
  try {
    await Promise.all([renderer.init(), restorePreviewTextures()])
  } catch (err) {
    resumeTextureRelease()
    throw err
  }
  renderer.toneMapping = T.NeutralToneMapping
  renderer.toneMappingExposure = 1
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(28, 1, 0.1, 16)
  // Match daylight.js alpine sun, cool sky fill and warm snow bounce so
  // garments, dark trousers and boots match the resort outdoors.
  const fill = new T.HemisphereLight(0xa4c6ff, 0xfbe5ce, 1.45)
  const sun = new T.DirectionalLight(0xffe5c8, 3.15)
  sun.position.set(-2.8, 3.8, 3.2)
  const rim = new T.DirectionalLight(0xd0e4ff, 0.85)
  rim.position.set(3.4, 2.2, -3.2)
  scene.add(fill, sun, rim)
  renderer.setClearColor(0, 0)
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  const canvas = renderer.domElement
  host.append(canvas)
  let closed = false,
    generation = 0,
    model,
    deck,
    drag,
    angle = -0.27
  function draw() {
    if (!model || closed) return
    model.root.rotation.y = angle
    deck.rotation.y = 0.18 + angle
    renderer.render(scene, camera)
  }
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h || closed) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.position.set(0, 1.11, Math.max(4.46, 2.88 / camera.aspect))
    camera.lookAt(0, 0.91, 0)
    camera.updateProjectionMatrix()
    draw()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, angle }
  }
  canvas.onlostpointercapture = () => {
    drag = null
  }
  canvas.onpointermove = (e) => {
    if (!drag) return
    angle = drag.angle + (e.clientX - drag.x) * 0.014
    draw()
  }
  function discard() {
    if (!model) return
    removePlayer(model.root)
    removePlayer(deck)
  }
  return {
    turn(delta) {
      angle += delta
      draw()
    },
    async fit(kit) {
      const ticket = ++generation
      await preparePlayer(kit, true, skis)
      if (ticket !== generation || closed) return false
      discard()
      model = person('walk', 0, skis ? 'carry-ski' : '', 0, kit)
      model.root.position.x = -0.18
      deck = skis ? new T.Group() : model.root.getObjectByName('Snowboard')
      if (skis) {
        for (const [i, pivot] of skiPair(deck, kit.deck).entries())
          pivot.position.set(i ? 0.071 : -0.071, 0, 0)
      }
      scene.add(model.root, deck)
      deck.position.set(0.41, 0.825, 0.04)
      deck.rotation.set(-Math.PI / 2, 0, Math.PI, 'YXZ')
      // Cached GLB attachments run in promise callbacks.
      await new Promise(requestAnimationFrame)
      if (ticket !== generation || closed) return false
      draw()
      return true
    },
    dispose() {
      if (closed) return
      closed = true
      observer.disconnect()
      canvas.remove()
      discard()
      renderer.dispose()
      resumeTextureRelease()
    },
  }
}
