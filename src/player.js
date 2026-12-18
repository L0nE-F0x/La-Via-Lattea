import { loadModel } from './resort-models.js'
import { riders, coatModel, deckModel } from './rider-kit.js'
import { person, liftBoard } from './people.js'
import { equipWalker, skiPair } from './travelling-gear.js'

// Resolve the same cached GLBs for the changing room and all three poses.
// A failed asset still has the existing joint-driven fallback.
export async function preparePlayer(kit, preview = false, skis = false) {
  const { helmet, lodge } = riders[kit.rider]
  const assets = [helmet, coatModel(kit), 'softboot', deckModel(kit)]
  if (!preview || skis) assets.push('hardboot', 'ski')
  if (!preview) assets.push(lodge)
  await Promise.all(assets.map(loadModel))
}

// A replay can span an equipment change. Keep both sets of poses available
// without reloading a model or touching a saved outfit during playback.
export function skiActors(scene, kit) {
  const walk = person('walk', 0, 'carry-ski', 0, kit)
  const board = person('ski', 0, '', 0, kit)
  const seat = person('seat', 0, 'lift', 0, kit)
  equipWalker(walk, 'ski', kit.deck)
  const blades = skiPair(seat.root, kit.deck)
  for (const [i, limb] of seat.limbs.entries()) limb.blade = blades[i]
  const actors = { walk, board, seat }
  for (const actor of Object.values(actors)) {
    actor.root.visible = false
    scene.add(actor.root)
  }
  return { actors, blades }
}

export function playerActors(scene, kit) {
  const actors = {}
  for (const type of ['walk', 'board', 'seat']) {
    actors[type] = person(type, 0, '', 0, kit)
    actors[type].root.visible = false
    scene.add(actors[type].root)
  }
  const board = liftBoard(kit)
  actors.seat.root.add(board)
  for (const actor of Object.values(actors)) actor.board = actor.root.getObjectByName('Snowboard')
  return { actors, board }
}

// Geometry shared with the crowd and model cache stays alive across swaps.
export function removePlayer(root, released = new Set()) {
  root.removeFromParent()
  root.traverse((part) => {
    if (part.isSkinnedMesh) {
      part.skeleton.dispose()
      if (!released.has(part.geometry)) {
        released.add(part.geometry)
        part.geometry.dispose()
        part.material.dispose()
      }
    } else if (part.isMesh && (!part.geometry.userData.shared || part.name === 'Bindings'))
      part.geometry.dispose()
  })
}
