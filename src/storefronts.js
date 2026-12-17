import { point } from './routes.js'
import { fittings } from './village-dressing.js'
import { doorGlass } from './door-glass.js'
import { treadDepth } from './base-ground.js'
import * as T from 'three/webgpu'
import { Batch, group } from './geometry.js'
import { signBatch } from './town-motor.js'
import { alpineKit, instanceLayer, placement } from './town-kits.js'
import { loadModel } from './resort-models.js'

const kit = 'ingressi.vlm'
const poses = { shop: 'Sci', cafe: 'Caffe', lodge: 'Locanda' }
const names = [...Object.values(poses), 'Casa', 'Bottega', 'Usci', 'Gradino']
function model({ service, partner, kind }) {
  if (partner || service === 'market') return 'Bottega'
  if (service === 'home' || service === 'apartment') return 'Casa'
  return poses[kind]
}

// An unlabelled backing remains usable if the kit fails to load offline.
function backing() {
  const b = new Batch()
  b.box(0x392619, 0, 1.08, 0.19, 2.136, 2.462, 0.435)
  b.box(0x77432b, 0, 1.071, 0.431, 1.81, 2.113, 0.054)
  b.box(0x5c3f2b, 0, 2.343, 0.217, 2.227, 0.488, 0.576)
  for (const s of [-1, 1]) {
    b.box(0xdeab57, s * 0.118, 1.01, 0.512, 0.047, 0.43, 0.141)
    b.box(0x5c3f2b, s * 1.226, 1.562, 0.238, 0.312, 0.063, 0.542)
  }
  return b.geom()
}

function instances(parent, geometry, material, count, shadow = false) {
  const m = new T.InstancedMesh(geometry, material, Math.max(1, count))
  m.count = 0
  m.visible = false
  m.castShadow = m.receiveShadow = shadow
  parent.add(m)
  m.updateMatrix()
  m.updateMatrixWorld(true)
  m.matrixAutoUpdate = false
  return m
}
function finish(m) {
  m.visible = m.count > 0
  if (!m.count) return
  m.instanceMatrix.clearUpdateRanges()
  m.instanceMatrix.addUpdateRange(0, m.count * 16)
  m.instanceMatrix.needsUpdate = true
  m.computeBoundingSphere()
}

// Only use trade names on the existing authored displays. A brass relief
// on a game room keeps its fictional name out of the real street directory.
export function storefronts(scene, doors) {
  const decor = fittings(scene)
  const nearby = group(scene)
  nearby.updateMatrix()
  nearby.updateMatrixWorld(true)
  nearby.matrixAutoUpdate = false
  const plates = []
  const entries = doors.map((d) => {
    const { wall, yaw, h, partner, name, kind } = d
    const [x, z] = wall
    const style = model(d)
    for (const s of [-1, 1]) {
      const [u, v] = point(point(wall, yaw, 0.494), yaw + Math.PI / 2, s * 1.24)
      decor.add('lanterna', u, h + 1.584, v, yaw)
    }
    if (style === 'Bottega' || style === 'Casa') {
      const shift = style === 'Casa' ? 0.192 : 0
      plates.push({
        text: partner === 'surf' ? 'NOLEGGIO' : name.toUpperCase(),
        bg: shift ? '#2d402f' : '#194048',
        fg: '#fff2cb',
        x: x + Math.sin(yaw) * 0.542 + Math.cos(yaw) * shift,
        y: h + 2.339,
        z: z + Math.cos(yaw) * 0.542 - Math.sin(yaw) * shift,
        w: shift ? 1.608 : 2.027,
        h: 0.377,
        yaw,
      })
    }
    const main = placement(style, x, h, z, yaw)
    return {
      door: d,
      kind,
      x,
      z,
      main,
      far: { ...main, name: 'Usci' },
      matrix: new T.Matrix4().fromArray(main.matrix),
      steps: Array.from({ length: d.steps }, (_, i) => {
        const [u, v] = point(wall, yaw, treadDepth(i + 1))
        return placement('Gradino', u, h + 0.025 - i * 0.178, v, yaw)
      }),
    }
  })
  // The arcade and holiday room nameplates fit in one static draw.
  const sign = signBatch(nearby, plates, T.FrontSide)
  const layers = instanceLayer(nearby, true)
  const windows = doorGlass()
  const panes = Object.fromEntries(
    Object.entries(windows).map(([id, w]) => [id, instances(nearby, w.geometry, w.material, doors.length)]),
  )
  const shell = instances(
    nearby,
    backing(),
    new T.MeshStandardMaterial({ vertexColors: true }),
    doors.length,
    true,
  )
  let ready = false,
    requested = false
  let X = Infinity,
    Z = Infinity
  let visible = []
  const levels = new Uint8Array(entries.length)
  function refresh(x, z, force = false) {
    if (!force && (x - X) ** 2 + (z - Z) ** 2 < 25) return
    X = x
    Z = z
    if (sign) sign.visible = plates.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < 240 ** 2)
    // Refresh the instance buffers only at changes of detail or district.
    let changed = force
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]
      const d2 = (x - e.x) ** 2 + (z - e.z) ** 2
      const close = levels[i] === 2 ? 71 : 60
      const level = d2 > 240 ** 2 ? 0 : d2 < close ** 2 ? 2 : 1
      if (levels[i] !== level) changed = true
      levels[i] = level
    }
    if (!changed) return
    visible = []
    shell.count = 0
    for (const pane of Object.values(panes)) pane.count = 0
    layers.start()
    for (let i = 0; i < entries.length; i++) {
      if (!levels[i]) continue
      const e = entries[i]
      visible.push(e.door)
      if (ready) {
        layers.show(levels[i] === 2 ? e.main : e.far, kit, alpineKit)
        for (const step of e.steps) layers.show(step, kit, alpineKit)
      } else shell.setMatrixAt(shell.count++, e.matrix)
      const pane = panes[e.kind]
      pane.setMatrixAt(pane.count++, e.matrix)
    }
    finish(shell)
    for (const pane of Object.values(panes)) finish(pane)
    layers.finish()
    if (visible.length && !requested && typeof window !== 'undefined') {
      requested = true
      loadModel('towns/' + kit).then((asset) => {
        if (!asset || !names.every((id) => asset.getObjectByName(id)?.isMesh)) return
        ready = true
        refresh(X, Z, true)
      })
    }
  }
  function display(x, z) {
    refresh(x, z)
    return visible
  }
  display.focus = (x, z) => {
    decor.focus(x, z)
    refresh(x, z)
  }
  return display
}
