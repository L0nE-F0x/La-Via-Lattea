import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  addDays,
  createHoliday,
  defaultPlan,
  durations,
  estimate,
  localDate,
  validDate,
  validPlan,
} from '../src/holiday.js'
import { calendar } from '../src/holiday-calendar.js'
import { outlook, forecast } from '../src/resort-forecast.js'
import { resortClock } from '../src/resort.js'

function storage() {
  const entries = new Map([
    ['viaSettings', 'sentinel'],
    ['viaRider', 'untouched'],
  ])
  return { entries, localStorage: { getItem: (k) => entries.get(k), setItem: (k, v) => entries.set(k, v) } }
}
const kit = { board: 'powder', bindings: 'stiff', boots: 'soft' }
const instant = new Date('2026-12-16T13:20:00Z')
test('resort dates handle Rome midnight, leap days, DST and year changes', () => {
  assert.equal(localDate(new Date('2027-07-15T22:15Z')), '2027-07-16')
  assert.equal(localDate(new Date('2027-01-15T22:15Z')), '2027-01-15')
  assert.equal(addDays('2028-02-27', 2), '2028-02-29')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2026-03-28', 2), '2026-03-30')
  assert.equal(defaultPlan('2026-12-16').date, '2026-12-18')
  for (const d of ['2026-02-29', '2026-13-01', 'x', '']) assert.equal(validDate(d), false)
  assert.equal(validPlan({ ...defaultPlan(), days: 4 }), false)
})
test('one rider gets daily equipment, one lesson and one fewer night than days', () => {
  const p = defaultPlan('2026-12-16')
  assert.deepEqual(estimate(p), {
    lines: { pass: 177, rental: 96, lesson: 55, lunch: 39, hotel: 190 },
    total: 557,
  })
  for (const days of durations) {
    const result = estimate({ ...p, days, rental: false, hotel: false })
    assert.equal(result.total, days * 72 + 55)
  }
})
test('calendar is tentative with an exclusive end, only planned venues, and no invites', () => {
  const p = { ...defaultPlan(), date: '2026-12-30', lesson: false }
  const text = calendar(p, instant)
  for (const line of text.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75)
  const report = text.replaceAll('\r\n ', '')
  assert.match(report, /DTSTAMP:20261216T132000Z/)
  assert.match(report, /DTEND;VALUE=DATE:20270102/)
  assert.match(report, /STATUS:TENTATIVE/)
  assert.match(report, /Surf Shoppe/)
  assert.ok(report.includes('https://vialattea-webshop.axess.shop/it/Products/Tickets/'))
  assert.ok(!calendar({ ...p, pass: false }, instant).includes('axess.shop'))
  assert.doesNotMatch(report, /Preskige|ATTENDEE|ORGANIZER/)
})
test('a rental can be exchanged. A saved trip keeps its original budget and kit on reload', () => {
  const s = storage(),
    h = createHoliday(s)
  assert.equal(h.hasPass, false)
  assert.equal(h.buy('day'), false)
  h.enter('new')
  assert.equal(h.buy('rental', { ...kit, board: 'unknown' }), false)
  assert.ok(h.buy('rental', { ...kit, board: 'beginner' }))
  h.buy('rental', kit)
  assert.equal(h.trip.money, 818)
  h.buy('multi')
  h.buy('lesson')
  assert.equal(h.buy('lesson'), false)
  assert.equal(h.buy('day'), false)
  h.tick(13.25, 170, 1, 850, 0.5)
  h.configure({ ...h.plan, days: 14 })
  const other = createHoliday(s)
  assert.equal(other.plan.days, 14)
  assert.equal(other.trip.plan.days, 3)
  other.enter('holiday')
  assert.deepEqual(other.trip.setup, kit)
  assert.equal(other.trip.money, 586)
  assert.equal(other.trip.hour, 13.25)
  assert.equal(other.trip.score, 170)
  assert.equal(s.entries.get('viaSettings'), 'sentinel')
  assert.equal(s.entries.get('viaRider'), 'untouched')
  const copy = other.status()
  copy.setup.board = 'other'
  assert.equal(other.trip.setup.board, kit.board)
})
test('insufficient funds reject spending. Staying with friends is always possible', () => {
  const h = createHoliday(storage())
  h.enter('new')
  assert.equal(h.charge('refund', -1), false)
  assert.equal(h.charge('café', h.trip.money), true)
  assert.equal(h.buy('rental', kit), false)
  assert.equal(h.buy('day'), false)
  assert.equal(h.advanceDay(true), false)
  assert.equal(h.trip.day, 1)
  assert.ok(h.advanceDay())
  assert.equal(h.trip.day, 2)
  assert.equal(h.trip.energy, 75)
})
test('meeting, alternating edge distance and hunger track rides. Food and a hotel restore energy', () => {
  const h = createHoliday(storage())
  h.enter('new')
  h.buy('lesson')
  h.tick(9, 0, 1, 4500, -1)
  assert.equal(h.trip.turns, 0)
  assert.ok(h.trip.hunger >= 70)
  h.stamp('meeting')
  for (const side of [1, 1, 1, 1, -1]) h.tick(10, 0, 1, 8, side)
  assert.equal(h.trip.turns, 2)
  h.tick(10, 0, 1, 1, 1)
  assert.equal(h.trip.turns, 2)
  h.tick(10, 0, 1, 9, 1)
  assert.ok(h.trip.stamps.includes('turns'))
  const low = h.trip.energy
  h.charge('Polenta', 13, 55)
  assert.ok(h.trip.energy > low && h.trip.hunger === 0)
  h.buy('day')
  h.buy('rental', kit)
  h.advanceDay(true)
  assert.equal(h.trip.energy, 100)
  assert.equal(h.trip.setup, null)
  assert.equal(h.hasPass, false)
  assert.equal(h.trip.money, 590)
  const clock = resortClock()
  clock.restore(h.trip.day, h.trip.hour)
  assert.ok(clock.open)
  assert.equal(clock.day, 2)
  assert.equal(clock.hour, 8)
})
test('all lengths carry a pass across midnight, end once and preserve the journal during free ride', () => {
  for (const days of durations) {
    const s = storage(),
      h = createHoliday(s)
    h.configure({ ...h.plan, days })
    h.enter('new')
    h.buy('multi')
    for (let day = 1; day <= days; day++) {
      assert.ok(h.hasPass)
      assert.equal(h.trip.day, day)
      assert.ok(h.advanceDay(true))
    }
    assert.equal(h.mode, 'free')
    assert.equal(h.enter('holiday'), false)
    assert.equal(h.buy('rental', kit), false)
    assert.ok(h.hasPass)
    assert.equal(h.trip.money, 100 + days * (250 - 59) - (days - 1) * 95)
    assert.equal(createHoliday(s).trip.finished, true)
  }
})
test('journal keeps six JPEG previews and rejects old completions and invalid URLs', () => {
  const h = createHoliday(storage())
  h.enter('new')
  const owner = h.trip
  for (let i = 0; i < 7; i++) h.addPhoto('data:image/jpeg;base64,' + i + 'aaa', 1, owner)
  assert.equal(h.trip.photos.length, 6)
  assert.ok(h.trip.stamps.includes('photo'))
  h.enter('new')
  h.addPhoto('data:image/jpeg;base64,aaaa', 1, owner)
  h.addPhoto('not-an-image', 1, h.trip)
  assert.deepEqual(h.trip.photos, [])
})
test('corrupt, newer and unavailable stores never overwrite existing data', () => {
  for (const raw of ['bad', '{"version":2}', JSON.stringify({ version: 1, plan: defaultPlan(), trip: {} })]) {
    const s = storage()
    s.entries.set('viaHoliday.v1', raw)
    const h = createHoliday(s)
    assert.ok(h.warning)
    h.enter('new')
    assert.equal(s.entries.get('viaHoliday.v1'), raw)
  }
  const h = createHoliday({
    get localStorage() {
      throw Error('denied')
    },
  })
  h.enter('new')
  assert.ok(h.warning)
  assert.ok(h.buy('day'))
})
const model = {
  properties: {
    meta: { updated_at: instant.toISOString() },
    timeseries: ['2026-12-16T14:00Z', '2026-12-17T08:00Z', '2026-12-17T11:00Z'].map((time) => ({
      time,
      data: {
        instant: { details: { air_temperature: -3, wind_speed: 5 } },
        next_1_hours: { summary: { symbol_code: 'snowshowers_day' } },
      },
    })),
  },
}
test('forecast shows nearest local midday and wind in km/h. Stale and incomplete feeds disappear', () => {
  const report = outlook(model, +instant)
  assert.equal(report.days.length, 2)
  assert.deepEqual(report.days[1], { at: '2026-12-17', hour: 12, t: -3, wind: 18, sky: 'Snow showers' })
  assert.equal(outlook(model, +instant + 13 * 3600000), null)
  assert.equal(outlook(null, +instant), null)
})
test('forecast is shared across requests, cached until expiry, and gracefully unavailable offline', async () => {
  let count = 0
  const env = {
    ...storage(),
    fetch: async () => {
      count++
      return {
        ok: true,
        json: async () => model,
        headers: { get: () => new Date(+instant + 3600000).toUTCString() },
      }
    },
  }
  await Promise.all([forecast(env, +instant), forecast(env, +instant)])
  assert.equal(count, 1)
  assert.ok(await forecast(env, +instant + 90000))
  assert.equal(count, 1)
  assert.equal(
    await forecast(
      {
        ...env,
        fetch: async () => {
          throw Error('offline')
        },
      },
      +instant + 4e6,
    ),
    null,
  )
})
test('street guide covers exactly the nine atlas bases, with finite road and path geometry', () => {
  const load = (file) => JSON.parse(readFileSync(new URL('../public/' + file, import.meta.url)))
  const areas = load('atlas.json').areas
  const guide = load('streets.json')
  assert.equal(guide.length, 9)
  guide.forEach(({ name, p, layers }, i) => {
    assert.equal(name, areas[i].name)
    assert.deepEqual(p, areas[i].p)
    assert.ok(layers[0].length > 0 && layers[1].length > 0)
    assert.ok(layers.flat(3).every((v) => Number.isInteger(v) && Math.abs(v) <= 640))
  })
})
