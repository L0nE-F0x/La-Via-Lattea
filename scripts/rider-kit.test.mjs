import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { Group } from 'three/webgpu'
import { playerActors, removePlayer } from '../src/player.js'
import {
  riders,
  cuts,
  decks,
  dyes,
  pants,
  normalizeKit,
  readKit,
  saveKit,
  coatModel,
  deckModel,
} from '../src/rider-kit.js'

const original = { rider: 0, cut: 0, dye: 0, pants: 0, deck: 0 }
const custom = { rider: 3, cut: 2, dye: 1, pants: 3, deck: 2 }

test('rider choices recover independently from obsolete, malformed and blocked storage', () => {
  let store = '{'
  const env = {
    localStorage: {
      getItem(key) {
        assert.equal(key, 'viaRider')
        return store
      },
      setItem(key, value) {
        assert.equal(key, 'viaRider')
        store = value
      },
    },
  }
  assert.deepEqual(readKit(env), original)
  store = JSON.stringify({ ...custom, cut: 2.5, dye: '4', pants: -1, deck: decks.length, side: 'switch' })
  assert.deepEqual(readKit(env), { ...original, rider: 3 })
  assert(saveKit({ ...custom, extra: true }, env))
  assert.deepEqual(readKit(env), custom)
  assert.deepEqual(JSON.parse(store), custom)
  const blocked = {
    get localStorage() {
      throw Error('Private storage')
    },
  }
  assert.deepEqual(readKit(blocked), original)
  assert.equal(saveKit(custom, blocked), false)
})

test('every rider, jacket and board choice references shipped gear', () => {
  const assets = new Set()
  for (const { helmet, lodge } of riders) {
    assets.add(helmet)
    assets.add(lodge)
  }
  for (const cut of cuts.keys())
    for (const dye of dyes.keys()) {
      const kit = { ...original, cut, dye }
      assert.equal(coatModel(kit), !cut && !dye ? 'rider' : cuts[cut].toLowerCase())
      assets.add(coatModel(kit))
    }
  for (const deck of decks.keys()) assets.add(deckModel({ ...original, deck }))
  assert.equal(new Set(riders.map((r) => r.helmet)).size, 4)
  assert.equal(new Set(pants.map(([, color]) => color)).size, 6)
  assert(assets.has('snowboard') && assets.has('freestyle'))
  for (const name of assets) assert(existsSync(new URL('../public/' + name + '.glb', import.meta.url)), name)
})

test('the same deck print follows the rider from the hand to the bindings and lift', () => {
  const scene = new Group()
  function inspect(input) {
    const { actors, board } = playerActors(scene, normalizeKit(input))
    assert.equal(actors.seat.board, board)
    assert.equal(actors.board.board.getObjectByName('Bindings').morphTargetInfluences.length, 4)
    const print = board.geometry.attributes.color.array
    for (const actor of Object.values(actors)) {
      assert.deepEqual(actor.board.geometry.attributes.color.array, print)
      assert.equal(actor.root.getObjectByName('Snowboard'), actor.board)
      assert(actor.board.getObjectByName('Bindings'))
      removePlayer(actor.root)
    }
    assert.equal(scene.children.length, 0)
    return print
  }
  assert.deepEqual(inspect(custom), inspect({ deck: custom.deck }))
  assert.notDeepEqual(inspect(custom), inspect(original))
})
