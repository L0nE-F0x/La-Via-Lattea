import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { matches, streetsIndex } from '../src/street-index.js'

const district = JSON.parse(readFileSync('public/towns/borgata.json', 'utf8'))
const { entries } = streetsIndex(district)

test('Borgata preserves conflicting records as search terms and avoids guessed signs', () => {
  for (const [a, b] of [
    ['Poloni', 'Dispensa del borgo'],
    ['Yaya Sport', 'Iaya Sport'],
    ['antica spelonca', 'ristorante la spelonca'],
  ]) {
    const found = matches(entries, a)
    assert.equal(found.length, 1)
    const [q] = found
    assert.equal(matches(entries, b)[0], q)
    assert.match(q.note, /Conflicting records/)
    assert(!q.front)
    assert(Object.keys(q.source).length >= 2 && q.links.length >= 1)
  }
  const teit = matches(entries, 'teit')
  assert.deepEqual(teit.map((q) => q.kind).sort(), ['restaurant', 'stay'])
  assert(teit[0].host !== undefined && teit[0].host === teit[1].host)
  assert.notEqual(teit[0].address, teit[1].address)
})

test('camping pitches retain their individual footprints in the survey, with explicit group estimates', () => {
  const pitches = district.buildings.filter((b) => b.use === 'campeggio')
  assert.equal(new Set(pitches.map((b) => b.ref)).size, 125)
  for (const b of pitches) {
    assert(b.model.groupReference && b.model.checked && !b.model.photo)
    assert.equal(b.model.floors, 1)
    assert(b.model.estimated.includes('floors'))
  }
  assert.equal(matches(entries, 'Camping Chisonetto').length, 1)
})
