import test from 'node:test'
import assert from 'node:assert/strict'
import { createHoliday, defaultPlan, estimate, validPlan, stayOf, prices } from '../src/holiday.js'
import { cost, kitchen, starter, validFood } from '../src/provisions.js'

function start(stay = 'apartment') {
  let raw
  const env = {
    localStorage: {
      setItem(k, v) {
        raw = v
      },
      getItem() {
        return raw
      },
    },
  }
  const h = createHoliday(env)
  assert.ok(
    h.configure({
      ...defaultPlan(),
      stay,
      days: stay === 'day' ? 1 : 3,
      base: 'Pragelato',
      arrival: 'east',
      hotel: stay === 'hotel',
    }),
  )
  assert.ok(h.enter('new'))
  return {
    h,
    k: kitchen(h),
    reload: () => {
      const r = createHoliday(env)
      assert.ok(r.enter('holiday'))
      return r
    },
  }
}

test('overnight fees match the estimate and cannot be charged twice', () => {
  for (const stay of ['apartment', 'hotel', 'home']) {
    const { h, reload } = start(stay)
    const expected = stay === 'home' ? 0 : 2 * prices[stay]
    assert.equal(estimate(h.plan).lines.hotel, expected)
    assert.equal(850 - h.trip.money, stay === 'apartment' ? expected : 0)
    assert.ok(h.advanceDay(true))
    const next = reload()
    assert.equal(next.status().base, 'Pragelato')
    assert.ok(next.advanceDay(true))
    assert.equal(850 - next.trip.money, expected)
    assert.ok(next.advanceDay(true))
    assert.equal(next.mode, 'free')
    assert.equal(850 - next.trip.money, expected)
  }
})
test('day visitors pay for one day and leave without a night', () => {
  const { h } = start('day')
  assert.equal(estimate(h.plan).lines.pass, 65)
  assert.ok(!validPlan({ ...h.plan, days: 7 }))
  assert.ok(!validPlan({ ...h.plan, arrival: 'anywhere' }))
  assert.ok(!validPlan({ ...h.plan, stay: 'castle' }))
  assert.equal(stayOf({ ...defaultPlan(), hotel: false }), 'home')
  assert.ok(h.advanceDay(true))
  assert.ok(h.trip.finished)
  assert.equal(h.trip.money, 350)
})
test('a picnic can be prepared at home and eaten the next day after reloading', () => {
  const { h, k, reload } = start('home')
  assert.equal(cost(starter), 11)
  assert.ok(k.checkout(starter))
  assert.equal(h.trip.money, 839)
  assert.ok(k.cook('sandwich'))
  assert.ok(!k.cook('sandwich'))
  assert.ok(k.cook('tea'))
  assert.ok(k.transfer('apple', true))
  assert.ok(h.advanceDay(true))
  const next = reload()
  next.tick(10, 0, 0, 4300, 0)
  const meal = kitchen(next)
  assert.deepEqual(next.status().food, { shelf: {}, pack: { sandwich: 1, tea: 1, apple: 1 } })
  const { energy, hunger } = next.trip
  assert.ok(meal.consume('sandwich'))
  assert.ok(!meal.consume('sandwich'))
  assert.ok(next.trip.energy > energy && next.trip.hunger < hunger)
  assert.equal(next.trip.money, 839)
  const again = reload()
  assert.ok(again.trip.stamps.includes('picnic'))
  assert.deepEqual(again.trip.food.pack, { tea: 1, apple: 1 })
})
test('full pack and failed purchases leave supplies and money intact', () => {
  const { k, h } = start()
  for (const items of [
    {},
    { bread: -1 },
    { water: 0.5 },
    { tea: 1 },
    { bread: Infinity },
    { constructor: 1 },
    { water: 65 },
  ])
    assert.ok(!k.checkout(items))
  assert.ok(k.checkout({ apple: 9, pasta: 1, cheese: 1, water: 1, teaLeaves: 1 }))
  for (let i = 0; i < 8; i++) assert.ok(k.transfer('apple', true))
  h.trip.money = 0
  const before = structuredClone(h.trip)
  assert.ok(!k.checkout({ ham: 1 }))
  assert.ok(!k.cook('tea'))
  assert.ok(!k.transfer('apple', true))
  assert.deepEqual(h.trip, before)
  assert.ok(k.cook('dinner'))
  assert.ok(!k.cook('dinner'))
  assert.ok(k.transfer('apple', false))
  assert.ok(k.cook('tea'))
  assert.ok(validFood(h.trip.food))
  assert.ok(!validFood({ pack: { apple: 9 }, shelf: {} }))
  assert.ok(!validFood({ pack: { salami: 1 }, shelf: {} }))
})
