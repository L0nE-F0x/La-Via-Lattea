// One local rehearsal per browser profile. Provider websites never read or
// mutate this ledger. Dates are resort-local calendar days, not browser time.
import { newFood, validFood } from './provisions.js'
const key = 'viaHoliday.v1'
export const stays = {
  hotel: 'Hotel',
  home: 'Family home',
  apartment: 'Holiday apartment',
  day: 'Day visitor',
}
export const gateways = {
  direct: 'Start in town',
  east: 'Pinerolo · via Pragelato',
  west: 'Oulx · via Cesana',
}
export const bases = ['Sestriere', 'Pragelato']
export const stayOf = (p) => p.stay ?? (p.hotel ? 'hotel' : 'home')
export const village = (p) => (p.base === 'Pragelato' ? 2 : 0)
export const passShop = 'https://vialattea-webshop.axess.shop/it/Products/Tickets/'
export const durations = [3, 7, 14]
export const flexes = ['soft', 'medium', 'stiff']
export const boards = ['beginner', 'allmountain', 'freestyle', 'freeride', 'carving', 'powder']
export const prices = { day: 65, multi: 59, rental: 32, lesson: 55, hotel: 95, apartment: 72, lunch: 13 }
export const activities = {
  surf: 'Rent a board at Surf Shoppe',
  school: 'Join a Preskige lesson',
  meeting: 'Meet at Cit Roc',
  turns: 'Link three turns on the snow',
  food: 'Stop for a bite',
  drive: 'Drive through Sestriere',
  sleep: 'Stay overnight',
  photo: 'Keep a photograph',
  market: 'Shop for the mountain',
  cook: 'Prepare a meal or flask',
  picnic: 'Enjoy a picnic in the snow',
  park: 'Park the car in town',
  arrival: 'Drive in from the valley',
}
export function localDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(now)
  const get = (type) => parts.find((p) => p.type === type).value
  return [get('year'), get('month'), get('day')].join('-')
}
export function addDays(date, n) {
  const t = new Date(date + 'T12:00:00Z')
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}
export function validDate(value) {
  return (
    typeof value === 'string' &&
    /^20\d\d-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    addDays(value, 0) === value
  )
}
export function defaultPlan(today = localDate()) {
  const day = new Date(today + 'T12:00:00Z').getUTCDay()
  return {
    date: addDays(today, (5 - day + 7) % 7),
    arrival: 'direct',
    base: 'Sestriere',
    days: 3,
    pass: true,
    rental: true,
    lesson: true,
    lunch: true,
    hotel: true,
  }
}
export function estimate(plan) {
  const lines = {}
  for (const k of ['pass', 'rental', 'lesson', 'lunch', 'hotel']) {
    const units = k === 'hotel' ? plan.days - 1 : k === 'lesson' ? 1 : plan.days
    if (k === 'hotel')
      lines[k] =
        units *
        (stayOf(plan) === 'apartment' ? prices.apartment : stayOf(plan) === 'hotel' ? prices.hotel : 0)
    else
      lines[k] = plan[k]
        ? units * (k === 'pass' ? (plan.days === 1 ? prices.day : prices.multi) : prices[k])
        : 0
  }
  return { lines, total: Object.values(lines).reduce((sum, v) => sum + v, 0) }
}
export function validPlan(plan) {
  return (
    validDate(plan?.date) &&
    (plan.stay === 'day' ? plan.days === 1 : durations.includes(plan.days)) &&
    (plan.stay === undefined || (typeof plan.stay === 'string' && Object.hasOwn(stays, plan.stay))) &&
    (plan.arrival === undefined ||
      (typeof plan.arrival === 'string' && Object.hasOwn(gateways, plan.arrival))) &&
    (plan.base === undefined || bases.includes(plan.base)) &&
    ['pass', 'rental', 'lesson', 'lunch', 'hotel'].every((k) => typeof plan[k] === 'boolean')
  )
}
export function validSetup(s) {
  return boards.includes(s?.board) && flexes.includes(s?.boots) && flexes.includes(s?.bindings)
}
const amount = (n, max = 1e8) => Number.isSafeInteger(n) && n >= 0 && n <= max
const dayOK = (day, plan) => amount(day, plan.days) && day > 0
const snapshotOK = (p) =>
  typeof p.src === 'string' &&
  p.src.length <= 100000 &&
  /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p.src)
function validTrip(t) {
  return (
    validPlan(t?.plan) &&
    (t.food === undefined || validFood(t.food)) &&
    dayOK(t.day, t.plan) &&
    Number.isFinite(t.hour) &&
    t.hour >= 0 &&
    t.hour < 24 &&
    Number.isFinite(t.hunger) &&
    t.hunger >= 0 &&
    t.hunger <= 100 &&
    amount(t.score) &&
    amount(t.money) &&
    amount(t.until, t.plan.days) &&
    Number.isFinite(t.energy) &&
    t.energy >= 0 &&
    t.energy <= 100 &&
    (t.setup === null || validSetup(t.setup)) &&
    amount(t.turns, 3) &&
    typeof t.finished === 'boolean' &&
    Array.isArray(t.stamps) &&
    t.stamps.every((k) => Object.hasOwn(activities, k)) &&
    Array.isArray(t.log) &&
    t.log.length <= 300 &&
    t.log.every(
      (e) => dayOK(e.day, t.plan) && typeof e.label === 'string' && e.label.length <= 100 && amount(e.cost),
    ) &&
    Array.isArray(t.photos) &&
    t.photos.length <= 6 &&
    t.photos.every((p) => dayOK(p.day, t.plan) && snapshotOK(p))
  )
}
export function createHoliday(env = globalThis) {
  let plan = defaultPlan(),
    trip = null,
    mode = 'classic',
    warning = '',
    writable = true
  let lastEdge = 0,
    distance = 0,
    sinceSave = 0
  try {
    const raw = env.localStorage.getItem(key)
    if (raw) {
      const data = JSON.parse(raw)
      if (data.version !== 1 || !validPlan(data.plan) || (data.trip !== null && !validTrip(data.trip)))
        throw Error('read')
      plan = data.plan
      trip = data.trip
      if (trip) trip.food ??= newFood()
    }
  } catch {
    writable = false
    warning = 'Local save unavailable. Playing in memory only. Existing data will stay untouched.'
  }
  function save() {
    if (!writable) return
    try {
      env.localStorage.setItem(key, JSON.stringify({ version: 1, plan, trip }))
      warning = ''
    } catch {
      warning = 'Could not save in this browser. Keep the tab open to continue.'
    }
  }
  const active = () => mode === 'holiday' && trip && !trip.finished
  function log(label, cost = 0) {
    trip.log.unshift({ label, day: trip.day, cost })
    if (trip.log.length > 300) trip.log.length = 300
  }
  function stamp(k) {
    if (!active() || !Object.hasOwn(activities, k) || trip.stamps.includes(k)) return false
    trip.stamps.push(k)
    save()
    return true
  }
  function enter(next) {
    if (active() && next !== 'new') save()
    if (next === 'new') {
      trip = {
        plan: { ...plan },
        day: 1,
        hour: 9,
        score: 0,
        money: plan.days * 250 + 100,
        energy: 100,
        hunger: 0,
        until: 0,
        setup: null,
        turns: 0,
        stamps: [],
        log: [],
        photos: [],
        food: newFood(),
        finished: false,
      }
      log('Trip · ' + (plan.base ?? 'Sestriere'))
      if (stayOf(plan) === 'apartment') {
        const total = prices.apartment * (plan.days - 1)
        trip.money -= total
        log('Apartment · ' + (plan.days - 1) + ' nights', total)
      }
      save()
      next = 'holiday'
    }
    if (next === 'holiday' && (!trip || trip.finished)) return false
    if (!['holiday', 'free', 'classic'].includes(next)) return false
    mode = next
    lastEdge = distance = sinceSave = 0
    return true
  }
  function charge(label, cost, food = 0) {
    if (!active() || !amount(cost) || cost > trip.money) return false
    trip.money -= cost
    log(label, cost)
    if (food) {
      trip.hunger = Math.max(0, trip.hunger - food * 1.5)
      trip.energy = Math.min(100, trip.energy + food)
      stamp('food')
    }
    save()
    return true
  }
  function buy(type, setup) {
    if (!active()) return false
    const t = trip
    if (type === 'rental') {
      if (!validSetup(setup)) return false
      if (!t.setup && !charge('Surf Shoppe · day rental', prices.rental)) return false
      if (t.setup) log('Equipment exchange')
      t.setup = { ...setup }
      stamp('surf')
    } else if (type === 'lesson') {
      if (t.stamps.includes('school') || !charge('Preskige · lesson', prices.lesson)) return false
      stamp('school')
    } else if (type === 'day' || type === 'multi') {
      if (t.until >= t.day) return false
      const days = type === 'day' ? 1 : t.plan.days - t.day + 1
      if (
        !charge(days === 1 ? 'Day pass' : days + '-day pass', days * (days === 1 ? prices.day : prices.multi))
      )
        return false
      t.until = t.day + days - 1
    } else return false
    save()
    return true
  }
  function advanceDay(stay = false) {
    if (!active()) return false
    if (trip.day === trip.plan.days) {
      log('Holiday complete')
      trip.finished = true
      mode = 'free'
    } else {
      if (stay) {
        const booked = stayOf(trip.plan)
        if (booked === 'hotel') {
          if (!charge('Hotel · overnight stay', prices.hotel)) return false
        } else log(stays[booked] + ' · overnight stay')
        stamp('sleep')
      }
      trip.day++
      trip.setup = null
      trip.energy = stay ? 100 : 75
      trip.hunger = stay ? 0 : 25
      trip.hour = 8
      lastEdge = distance = 0
      log('Morning in ' + (trip.plan.base ?? 'Sestriere'))
    }
    save()
    return true
  }
  function tick(hour, score, dt, metres, edge) {
    if (!active()) return
    trip.hour = hour
    trip.score = score
    trip.hunger = Math.min(100, trip.hunger + metres / 60 + dt / 85)
    const effort = metres / 100 + dt / 160
    trip.energy = Math.max(0, trip.energy - effort * (trip.hunger >= 70 ? 1.5 : 1))
    if (trip.stamps.includes('meeting') && trip.turns < 3 && metres > 0) {
      distance += metres
      const side = Math.sign(edge)
      if (distance >= 6 && Math.abs(edge) > 0.38 && side !== lastEdge) {
        trip.turns++
        lastEdge = side
        distance = 0
        if (trip.turns === 3) stamp('turns')
      }
    }
    sinceSave += dt
    if (sinceSave > 12) {
      sinceSave = 0
      save()
    }
  }
  function addPhoto(source, day, owner) {
    if (!trip || owner !== trip || !dayOK(day, trip.plan) || !snapshotOK({ src: source })) return
    trip.photos.unshift({ day, src: source })
    trip.photos.length = Math.min(6, trip.photos.length)
    stamp('photo')
    save()
  }
  return {
    get mode() {
      return mode
    },
    get plan() {
      return plan
    },
    get trip() {
      return trip
    },
    get warning() {
      return warning
    },
    get active() {
      return !!active()
    },
    get hasPass() {
      return mode === 'free' || (!!active() && trip.day <= trip.until)
    },
    configure(next) {
      if (!validPlan(next)) return false
      plan = { ...next }
      save()
      return true
    },
    status() {
      if (!active()) return { mode }
      const { day, energy, hunger, turns, stamps, setup, until, plan } = trip
      return {
        mode,
        day,
        days: plan.days,
        stay: stayOf(plan),
        base: plan.base ?? 'Sestriere',
        arrival: plan.arrival ?? 'direct',
        food: { shelf: { ...trip.food.shelf }, pack: { ...trip.food.pack } },
        energy,
        hunger,
        turns,
        stamps: [...stamps],
        setup: setup && { ...setup },
        until,
      }
    },
    save,
    enter,
    buy,
    charge,
    stamp,
    advanceDay,
    tick,
    addPhoto,
  }
}
