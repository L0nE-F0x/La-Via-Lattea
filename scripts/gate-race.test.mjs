import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { at, prepare, widthAt } from '../src/routes.js'
import { gateRace, gatePenalty } from '../src/gate-race.js'

const map = JSON.parse(readFileSync(new URL('../public/atlas.json', import.meta.url)))
const line = prepare(map.runs[25])
function browser() {
  const data = new Map()
  return { localStorage: { getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) } }
}
function cross(race, index, time, side = 0) {
  const g = race.gates[index]
  // Change the lateral position and move 36 cm across the timing plane.
  // A clean inside hit may already be outside at the end of the tick.
  function tick(step, offset) {
    const d = side + step * 0.08
    return race.step(
      [g.x + step * 0.18 * g.dx + d * g.dz, g.z + step * 0.18 * g.dz - d * g.dx],
      time + offset,
    )
  }
  tick(-1, -1 / 240)
  return tick(1, 1 / 240)
}

function fullRun(race, sport, pace, miss = -1) {
  race.start(sport, at(line, 82), 0)
  assert.equal(cross(race, 0, 4), 'start')
  for (const { index, half } of race.gates.slice(1, -1)) {
    assert.equal(
      cross(race, index, 4 + index * pace, half + (miss === index ? 0.02 : -0.02)),
      index === miss ? 'miss' : 'gate',
    )
    assert.equal(race.state.next, index + 1)
  }
  assert.equal(cross(race, 10, 4 + 10 * pace), 'finished')
  return race.snapshot()
}
test('nine alternating gates fit the mapped pitch and leave a clear runout', () => {
  const { gates } = gateRace(line)
  assert.equal(line.name, 'Kandahar Agnelli')
  assert.equal(gates.length, 11)
  for (const g of gates) {
    assert(Math.abs(g.offset) + g.half + 1.5 < widthAt(line, g.s) / 2)
    if (g.index > 0) assert(g.s - gates[g.index - 1].s >= 47)
    if (g.index >= 2 && !g.arch) assert(g.offset * gates[g.index - 1].offset < 0)
  }
  assert(line.len - gates.at(-1).s > 180)
})
test('time is interpolated at the beams, a missed gate only charges once and a result stops changing', () => {
  const race = gateRace(line, browser())
  const result = fullRun(race, 'Skis', 2, 4)
  assert.equal(result.passed, 8)
  assert.equal(result.elapsed, 20 + gatePenalty)
  assert.equal(result.splits[3], 6)
  assert.equal(result.splits[4], 8 + gatePenalty)
  race.step([1000, 500], 100)
  assert.deepEqual(race.snapshot(), result)
  race.stop()
  assert.equal(race.snapshot(), null)
})
test('the best complete run and all its splits persist separately for each sport', () => {
  const env = browser()
  const race = gateRace(line, env)
  const first = fullRun(race, 'Skis', 2)
  assert.equal(first.best, 20)
  const board = fullRun(race, 'Snowboard', 2.5)
  assert.equal(board.best, 25)
  assert.equal(board.delta, null)
  const again = gateRace(line, env)
  const slow = fullRun(again, 'Skis', 2.25)
  assert.equal(slow.personalBest, false)
  assert.equal(slow.best, 20)
  assert.equal(slow.delta, 2.5)
  const fast = fullRun(again, 'Skis', 1.9)
  assert.equal(fast.personalBest, true)
  assert.equal(fast.delta, -1)
  again.start('Snowboard', at(line, 82), 99)
  assert.equal(again.state.best, 25)
  assert.equal(again.state.elapsed, 0)
})
test('missing a timing arch ends the sprint without awarding a record', () => {
  const race = gateRace(line, browser())
  race.start('Snowboard', at(line, 82), 0)
  assert.equal(cross(race, 0, 4, -9), 'outside')
  assert.equal(race.state.best, null)
  assert.equal(race.state.next, 0)
})
test('malformed and disabled storage allow a session best', () => {
  for (const env of [
    { localStorage: { getItem: () => JSON.stringify(new Array(11).fill(0)) } },
    {
      get localStorage() {
        throw Error('blocked')
      },
    },
  ]) {
    const race = gateRace(line, env)
    assert.equal(fullRun(race, 'Skis', 2).delta, null)
    assert.equal(fullRun(race, 'Skis', 2.2).best, 20)
  }
})
