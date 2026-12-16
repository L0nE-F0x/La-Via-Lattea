import { loadModel } from './resort-models.js'
import { Batch, group, mesh, mix, solid } from './geometry.js'
import { board, highbacks, outfits } from './snowgear.js'
import { attachEquipment, kitPrint } from './equipment.js'

// Carry the same kit through the walk, chair and run. Only the deck
// changes when the detailed asset arrives. Boot and binding anchors stay put.
const pieces = new Map()
function part(owner, key, build) {
  if (!pieces.has(key)) {
    const batch = new Batch()
    build(batch)
    const geometry = batch.geom()
    geometry.userData.shared = true
    pieces.set(key, geometry)
  }
  return mesh(pieces.get(key), solid, owner)
}

export function skiPair(owner, outfit, variant = 0) {
  const style = kitPrint(outfit, variant)
  return [-1, 1].map((side) => {
    const pivot = group(owner, side * 0.163, -0.041, 0.451)
    pivot.name = side < 0 ? 'LeadSki' : 'RearSki'
    const ski = part(pivot, 'ski' + (style?.slot ?? -1), (b) =>
      b
        .box(style?.base ?? outfits[outfit], 0, 0.024, 0, 0.108, 0.036, 1.52)
        .box(0x101929, 0, 0.004, 0, 0.109, 0.008, 1.52)
        .box(style?.base ?? outfits[outfit], 0, 0.048, 0.762, 0.109, 0.039, 0.12, -0.445)
        .box(style?.highlight ?? 0xffffff, 0, 0.043, 0.589, 0.109, 0.008, 0.12),
    )
    ski.scale.x = side
    attachEquipment(ski, 'ski', style)
    part(pivot, 'clips', (b) =>
      b
        .box(0x344256, 0, 0.067, 0.225, 0.086, 0.082, 0.128)
        .box(0x344256, 0, 0.062, -0.15, 0.086, 0.072, 0.085),
    )
    return pivot
  })
}

function snowboard(owner, outfit, variant) {
  const pivot = group(owner)
  const print = kitPrint(outfit, variant)
  const deck = part(pivot, 'deck' + print.slot, (b) => board(b, print))
  attachEquipment(deck, outfit % 2 ? 'freestyle' : 'board', print)
  part(pivot, 'bindings', (b) => highbacks(b, 0, false))
  return pivot
}

// The free side of the pack swings out beside the body. Keep the tail
// above the ground while the tips rotate up and the bindings face out.
export function equipWalker(actor, kind, outfit, variant = 0) {
  const frame = actor.frame ?? actor.root.children[0]
  const rack = group(frame)
  rack.name = 'Pack-' + kind
  const skis = kind === 'ski'
  const kit = skis ? skiPair(rack, outfit, variant) : [snowboard(rack, outfit, variant)]
  const harness = part(rack, 'straps', (b) => {
    // The compact harness pad stays in place beneath the loaded pack.
    b.box(0x202d42, 0, 1.169, -0.16, 0.22, 0.365, 0.092)
    for (const side of [-1, 1]) {
      b.line(0x26374a, 0.158 * side, 1.414, -0.148, 0.158 * side, 1.43, 0.177, 0.023)
      b.line(0x26374a, 0.158 * side, 1.43, 0.177, 0.211 * side, 1.018, 0.101, 0.023)
      b.line(0x26374a, 0.211 * side, 1.018, 0.101, 0.132 * side, 1.07, -0.173, 0.022)
    }
  })
  if (typeof document !== 'undefined') {
    loadModel('summit-pack').then((model) => {
      const pack = model?.getObjectByProperty('isMesh', true)?.clone()
      if (!pack) return
      pack.rotation.y = Math.PI
      pack.scale.set(.97, .94, .83)
      pack.position.set(0, 1.169, -.172)
      harness.add(pack)
    })
  }
  actor.carry = (fraction = 1) => {
    const arc = fraction * Math.PI * 0.5
    harness.visible = fraction > 0.05
    for (let i = 0; i < kit.length; i++) {
      const side = skis ? 2 * i - 1 : 0
      kit[i].position.set(
        side * mix(0.14, 0.066, fraction) - 0.48 * Math.sin(2 * arc),
        1.105 * Math.sin(arc) - 0.025 * (1 - fraction),
        -0.252 * fraction,
      )
      kit[i].rotation.set(-arc, 0, -0.285 * fraction, 'ZYX')
    }
  }
  actor.carry()
}
export function packProxy(batch, kind, tint) {
  if (kind === 'ski')
    for (const s of [-1, 1]) batch.box(tint, 0.067 * s, 1.105, -0.264, 0.11, 1.6, 0.044, 0, 0, -0.285)
  else batch.box(tint, 0, 1.105, -0.264, 0.277, 1.69, 0.045, 0, 0, -0.285)
}
