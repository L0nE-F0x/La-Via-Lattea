import { loadModel } from './resort-models.js'
import { riders, coatModel, deckModel } from './rider-kit.js'
import { person, liftBoard } from './people.js'

// Resolve the same cached GLBs for the changing room and all three poses.
// A failed asset still has the existing joint-driven fallback.
export async function preparePlayer(kit, preview = false) {
  const { helmet, lodge } = riders[kit.rider]
  const assets = [helmet, coatModel(kit), 'softboot', deckModel(kit)]
  if (!preview) assets.push(lodge)
  await Promise.all(assets.map(loadModel))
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
