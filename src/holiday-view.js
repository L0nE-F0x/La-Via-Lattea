import {
  activities,
  stays,
  stayOf,
  gateways,
  bases,
  village,
  addDays,
  boards,
  durations,
  estimate,
  flexes,
  passShop,
  prices,
  validDate,
} from './holiday.js'
import { createFoodPanel } from './trip-kitchen.js'
import { quantity } from './provisions.js'
import './resort-life.css'
import { clockText } from './resort.js'
import { boardProfiles } from './board-profiles.js'
import { downloadPlan } from './holiday-calendar.js'
import { forecast } from './resort-forecast.js'
import { villageDrives } from './village-drives.js'
import { streetGuide } from './street-guide.js'

const web = {
  surf: 'https://surfshoppe.com/',
  school: 'https://preskige.com/contacts/',
  market: 'https://www.vialattea.it/en/marketplace/',
  pass: passShop,
  snow: 'https://www.vialattea.it/en/slopes-and-facilities/',
  weather: 'https://www.vialattea.it/en/weather-forecast/',
  cams: 'https://www.vialattea.it/en/webcam/',
  bulletin: 'https://bollettini.aineva.it/bulletin',
  forecast: 'https://api.met.no/weatherapi/locationforecast/2.0/documentation',
  license: 'https://creativecommons.org/licenses/by/4.0/',
}
const dateText = (d) =>
  new Date(d + 'T12:00Z').toLocaleDateString('en-GB', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'Europe/Rome',
  })
const external = (url, label) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`
const link = (id, label) => external(web[id], label)
const map = (query) =>
  external(
    'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query + ', Sestriere, Italy'),
    'Google Maps',
  )
const btn = (id, label, style = '') =>
  `<button type="button" class="${style}" data-act="trip:${id}">${label}</button>`
const cta = (id, label) => btn(id, label + ' →', 'trip-go')
const choices = (values, v) =>
  values.map((x) => `<option value="${x}" ${x === v ? 'selected' : ''}>${x}</option>`).join('')
const place = (id, name, line, desc, query) =>
  `<div class="trip-stop"><strong>${name}</strong><div>${line}</div><small>${desc}</small><div class="trip-links">${link(id, 'Website')} ${map(query)}</div></div>`
const surf = place(
  'surf',
  'Surf Shoppe',
  'Via Pinerolo 14/D',
  'Published winter hours · Mon–Fri 08:30–13:00 & 15:30–18:30 · Sat–Sun 08:30–18:30',
  'Surf Shoppe Via Pinerolo 14/D',
)
const school = place(
  'school',
  'Preskige',
  'Piazza Fraiteve 5/P · Office',
  'Lessons 09:00–17:00 · Meet at the Cit Roc chairlift',
  'Preskige Ski & Snowboard School Piazza Fraiteve 5',
)
const demo =
  '<small class="trip-demo">Independent game demo · All prices and purchases here are simulated. Only the external sites offer real bookings.</small>'
const priceLabel = {
  pass: 'Lift pass',
  rental: 'Equipment rental',
  lesson: 'One lesson',
  lunch: 'Lunch',
  hotel: 'Hotel',
}
const esc = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

const select = (key, label, values, v) =>
  `<label class="trip-date">${label}<select name="${key}">${Object.entries(values)
    .map(([id, text]) => `<option value="${id}" ${v === id ? 'selected' : ''}>${text}</option>`)
    .join('')}</select></label>`
function driveGuide(active, icon) {
  const choices = [
    ['motor', 'Drive through town', 'Sestriere · free steering & parking', 'car'],
    ['upper', 'From the top of Via Fraiteve', 'Free steering · through the shops to the SP23', 'car'],
    ['garage', 'Park at Possetto', 'Free steering · pull into a covered bay', 'car'],
    ['east', 'From the Pragelato side', 'Via Borgata · Pinerolo approach', 'mountain'],
    ['west', 'From the Cesana side', 'Via the pass · Oulx approach', 'mountain'],
    ['pilotdrive', 'Via Fraiteve', 'Guided descent · 238 m', 'car'],
    ['road0', 'Across the border', 'Sestriere to Montgenèvre', 'car'],
  ]
  return `<div class="trip-grid"><div><div class="trip-kicker">Choose a drive</div>${choices.map(([dest, name, desc, i]) => `<button class="trip-route" data-act="travel:${dest}">${icon(i)}<span>${name}<small>${desc}</small></span>${icon('chevron-right')}</button>`).join('')}</div>
    <div class="trip-ticket driving-guide"><div class="trip-kicker">Free steering · 8 more bases</div>
    ${villageDrives
      .slice(1)
      .map(
        ({ name, lanes }, i) =>
          `<button class="trip-route" data-act="travel:streets${i + 1}">${icon('car')}<span>${name}<small>${lanes[0].name === name ? 'Mountain hairpins' : lanes[0].name} · 3 bays</small></span>${icon('chevron-right')}</button>`,
      )
      .join('')}
    ${btn('towns', 'Street maps', 'trip-alt')}</div>
    <div class="drive-help"><h3>Take the wheel</h3>
    <p>Steer with A and D or the stick. Push forward to accelerate. Hold back to brake, then reverse. Stop and use the prompt to park and step out. The radar marks open bays in turquoise and covered bays in purple.</p>
    <small>The valley approaches begin on the final mountain roads. These drives follow the road, with steering within the lane. In town, follow the radar back to parking. Each town has a selection of playable streets and simulated bays.</small>
    ${active ? btn('today', 'My day', 'trip-alt') : ''}</div></div>`
}

function planner(h) {
  const p = h.plan,
    t = h.trip
  const totals = estimate(p)
  return `<div class="trip-grid"><div>
    <div class="trip-kicker">Piemonte · Italy</div>
    <h3>From town to the slopes</h3>
    <button class="trip-motor-card" data-act="trip:drives"><span>Explore by car</span><small>Town streets and valley approaches →</small></button>
    <details class="local-guide"><summary>Surf Shoppe & Preskige</summary>${surf}${school}
    <small>Times in Italy. Check dates directly with each venue. Game entrances are approximate.</small></details>
    <div class="trip-kicker pantry-heading">Out on the snow</div>
    <small>Walk to the school, ride the lifts and try a piste. Stop for lunch at a refuge or make a sandwich at the grocer and take it to the trees.</small>
    <div class="trip-links">${link('market', 'Vialattea Marketplace')}${link('pass', 'Real ski passes')}</div>
    ${btn('calendar', 'Save draft to calendar · .ics', 'trip-alt')}
    </div>
    <div class="trip-ticket">
    <div class="trip-kicker">Game estimate · 1 rider</div>
    <label class="trip-date">Arrival<input name="arrival" type="date" min="2000-01-01" max="2099-12-31" value="${p.date}" required></label>
    ${select('arrivalRoute', 'Arrive', gateways, p.arrival ?? 'direct')}
    ${select('stay', 'Stay', stays, stayOf(p))}
    ${select('base', 'Base', Object.fromEntries(bases.map((v) => [v, v])), p.base ?? 'Sestriere')}
    <div class="trip-length">${durations.map((n) => `<label><input name="duration" type="radio" value="${n}" ${n === (p.days === 1 ? 3 : p.days) ? 'checked' : ''}><span>${n} days</span></label>`).join('')}</div>
    ${Object.keys(priceLabel)
      .map((k) =>
        k === 'hotel'
          ? '<div class="trip-item" data-lodging><span></span><b data-line="hotel"></b></div>'
          : `<label class="trip-item"><input type="checkbox" name="${k}" ${p[k] ? 'checked' : ''}><span>${priceLabel[k]}</span><b data-line="${k}">€${totals.lines[k]}</b></label>`,
      )
      .join('')}
    <div class="trip-total" aria-live="polite"><span data-range></span><strong data-total>€${totals.total}</strong></div>
    <small data-terms></small>
    ${t && !t.finished ? cta('resume', `${h.active ? 'Back to' : 'Resume'} day ${t.day} of ${t.plan.days}`) : ''}
    ${t ? btn('confirm', 'Start a new holiday', 'trip-alt') : cta('begin', 'Start holiday')}
    ${btn('free', 'Free ride · unlimited lifts', 'trip-alt')}
    </div></div>`
}
function wallet(t, skis) {
  const day = addDays(t.plan.date, t.day - 1)
  return `<div class="trip-kicker">Day ${t.day} of ${t.plan.days} · ${dateText(day)} · ${clockText(t.hour)}</div>
    <div class="trip-wallet">€${t.money} <small>game wallet</small></div>
    <div class="trip-meter"><i style="width:${t.energy}%"></i></div>
    <div class="trip-note">Energy ${Math.ceil(t.energy)}% · Hunger ${Math.floor(t.hunger)}%<br>${t.hunger >= 70 ? 'Low on food · Energy drains faster' : t.energy < 25 ? 'Tired · Stop for lunch or sleep' : 'Food and sleep restore energy'}</div>
    <div class="trip-stop">${t.setup ? `<strong>${boardProfiles[t.setup.board].name} ${skis ? 'skis' : 'board'}</strong>${t.setup.boots} boots · ${t.setup.bindings} bindings` : skis ? 'Own skis · All-mountain' : 'Own board · All-mountain'}</div>`
}
function today(t, icon, skis) {
  const days = t.plan.days - t.day + 1
  const daysLeft = t.until - t.day + 1
  const stay = stayOf(t.plan)
  const stops = [
    ['market', 'utensils', 'Alimentari', 'Buy groceries · prepare a picnic'],
    [
      'surf',
      'shirt',
      'Surf Shoppe',
      t.setup ? 'Exchange your rental' : skis ? 'Choose skis · €32' : 'Choose a board · €32',
    ],
    [
      'school',
      'mountain-snow',
      'Preskige',
      t.stamps.includes('school') ? 'Lesson added' : 'Lesson desk · €55',
    ],
    ['meeting', 'cable-car', 'Cit Roc', 'Meet at the chairlift'],
    [
      'turns',
      'mountain',
      'Piste 1',
      t.stamps.includes('meeting')
        ? 'Link three turns · ' + t.turns + '/3'
        : 'Meet at Cit Roc to start the lesson',
    ],
    ['food', 'utensils', 'Alpette terrace', 'Polenta concia · €13'],
    ['square', 'map-pin', 'Shop forecourt', 'Walk down the steps to Cit Roc'],
    ['coffee', 'utensils', 'Coffee kiosk', 'Espresso · €2'],
    ['drive', 'car', 'Via Fraiteve', 'Guided town drive'],
    [
      'sleep',
      'home',
      stays[stay],
      stay === 'day'
        ? 'Finish your visit'
        : (t.plan.base ?? 'Sestriere') +
          ' · ' +
          (days === 1 ? 'Last day' : stay === 'hotel' ? 'Overnight €95' : 'Kitchen & overnight'),
    ],
  ]
  return `<div class="day-tools">${btn('drives', icon('car') + ' Drive', 'trip-alt')}${btn('bag', icon('utensils') + ' Backpack · ' + quantity(t.food.pack), 'trip-alt')}${btn('go-sleep', icon('home') + stays[stay], 'trip-alt')}</div><div class="trip-grid"><div><div class="trip-kicker">Visit a stop · Walk up to the desk inside</div>
  ${stops.map(([id, i, name, sub]) => btn('go-' + id, `${icon(t.stamps.includes(id) ? 'check' : i)}<span>${name}<small>${sub}</small></span>${icon('chevron-right')}`, 'trip-route')).join('')}
  </div><div class="trip-ticket">${wallet(t, skis)}
  ${daysLeft > 0 ? `<strong>Lift pass · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left</strong>` : cta('buy-day', 'Day pass · €65') + (days > 1 ? btn('buy-multi', `${days} days · €${days * prices.multi}`, 'trip-alt') : '')}
  <div class="trip-links">${link('pass', 'Real ski passes')}</div>
  ${btn('night', days === 1 ? 'Finish trip' : 'Stay with friends · free', 'trip-alt')}
  ${btn('free', 'Save & free ride', 'trip-alt')}
  </div></div>`
}
function journal(t, icon, skis) {
  if (!t)
    return (
      '<h3>Your first day awaits</h3><p>Collect memories on the mountain. Your progress and last six photos stay in this browser.</p>' +
      cta('plan', 'Plan a trip')
    )
  return `<div class="trip-grid"><div><div class="trip-kicker">${t.finished ? 'Complete' : 'In progress'} · ${t.score} pts</div><h3>${t.stamps.length} / ${Object.keys(activities).length} memories</h3>
  ${Object.entries(activities)
    .map(
      ([id, text]) =>
        `<div class="trip-memory ${t.stamps.includes(id) ? 'done' : ''}">${icon(t.stamps.includes(id) ? 'check' : 'minus')} ${text}</div>`,
    )
    .join('')}
  <div class="trip-photos">${t.photos.map((p) => `<img src="${p.src}" alt="Trip photo from day ${p.day}">`).join('')}</div>
  <small>Save a photo from your picnic or instant replay. The latest six thumbnails stay in this browser.</small></div>
  <div class="trip-ticket">${wallet(t, skis)}
  <div class="trip-kicker">Spent €${t.plan.days * 250 + 100 - t.money} · Planned €${estimate(t.plan).total}</div>
  <div class="trip-log" tabindex="0">${t.log.map((e) => `<div><small>Day ${e.day}</small> ${esc(e.label)} <b>${e.cost ? '€' + e.cost : ''}</b></div>`).join('')}</div>
  </div></div>`
}

function counter(key, t, skis) {
  if (key === 'hotel') {
    const last = t.day === t.plan.days
    return `<div class="trip-grid"><div><div class="trip-kicker">${t.plan.base ?? 'Sestriere'} · Hotel · In game</div><h3>${last ? 'One last look' : 'Settle in for the night'}</h3>
    <p>${last ? 'Finish your trip and keep the journal. You can keep riding with unlimited lifts.' : 'Wake up at 08:00 with full energy. Day rentals return overnight. Your points and unexpired passes carry over.'}</p>
    ${cta('stay', last ? 'Finish holiday' : 'Check in · €95')}
    <div class="trip-links">${link('market', 'Find real accommodation')}</div></div><div class="trip-ticket">${wallet(t, skis)}</div></div>`
  }
  if (key === 'lesson')
    return `<div class="trip-grid"><div>${school}<p>Meet by the Cit Roc chairlift. Then make three alternating turns on the snow. The game tracks your turns on any run.</p>
  ${t.stamps.includes('school') ? cta('go-meeting', 'Go to Cit Roc') : cta('buy-lesson', 'Join in game · €55')}</div><div class="trip-ticket">${wallet(t, skis)}</div></div>`
  const kit = t.setup ?? { board: 'allmountain', boots: 'medium', bindings: 'medium' }
  return `<div class="trip-grid"><div><div class="trip-kicker">${skis ? 'Ski' : 'Snowboard'} rental · €${t.money} in game</div>
    ${boards.map((id) => `<label class="trip-board"><input type="radio" name="board" value="${id}" ${id === kit.board ? 'checked' : ''}><span>${boardProfiles[id].name}<small>${boardProfiles[id].summary}</small></span></label>`).join('')}
    </div><div class="trip-ticket">${surf}
    ${['boots', 'bindings'].map((k) => `<label class="trip-date">${k}<select name="${k}">${choices(flexes, kit[k])}</select></label>`).join('')}
    <small>Soft flex eases you into turns. Stiffer gear responds faster. Switch sports in Settings to use this setup on skis or a board.</small>
    ${cta('buy-rental', t.setup ? 'Exchange · free today' : 'Rent for today · €32')}</div></div>`
}
function conditions() {
  return `<div class="trip-kicker">Sestriere · 2,035 m · Italy local time</div><h3>Mountain forecast</h3>
  <div data-days aria-live="polite">Checking the latest forecast…</div>
  <small>Model forecast adapted from ${link('forecast', 'MET Norway')} · ${link('license', 'CC BY 4.0')} · Snow symbols describe precipitation, not snow depth.</small>
  <div class="trip-links official">${link('snow', 'Lifts & pistes')}${link('weather', 'Resort weather')}${link('cams', 'Webcams')}${link('bulletin', 'AINEVA · Piemonte avalanche bulletin')}</div>
  <p>Use the official sources above for current operations and warnings. In-game weather, opening times and terrain are simulated. This guide is for play and planning only.</p>`
}
async function populate(node) {
  const data = await forecast()
  if (!node.isConnected) return
  if (!data) {
    node.textContent = 'Current forecast unavailable. Check resort weather below.'
    return
  }
  const stamp = new Date(data.updated).toLocaleString('en-GB', {
    timeZone: 'Europe/Rome',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  node.innerHTML = `<div class="trip-weather">${data.days.map((d) => `<div>${dateText(d.at)}<small>${clockText(d.hour)}</small><strong>${d.t}°C</strong>${d.sky}<small>Wind ${d.wind} km/h</small></div>`).join('')}</div><small>Updated ${stamp} · Time shown for each forecast</small>`
}

export function createTripPanel({ holiday: h, panel, show, icon, data, start, prefs, game }) {
  const dest = {
    surf: 'pilotsurf',
    school: 'pilotschool',
    meeting: 'pilotmeeting',
    drive: 'pilotdrive',
    food: 'huts0',
    turns: 'runs0',
    glade: 'pilotglade',
    market: 'pilotmarket',
    square: 'pilotsquare',
    coffee: 'pilotcoffee',
  }
  const foodPanel = createFoodPanel(h, game)
  const find = (name) => panel.querySelector('[name="' + name + '"]')
  function updatePlan() {
    const p = {
      ...h.plan,
      date: find('arrival').value,
      stay: find('stay').value,
      base: find('base').value,
      arrival: find('arrivalRoute').value,
      days: find('stay').value === 'day' ? 1 : Number(panel.querySelector('[name="duration"]:checked').value),
    }
    for (const k of Object.keys(priceLabel)) p[k] = k === 'hotel' ? p.stay === 'hotel' : find(k).checked
    const day = p.stay === 'day'
    panel.querySelector('.trip-length').hidden = day
    find('base').parentElement.hidden = day
    if (day) p.base = 'Sestriere'
    panel.querySelector('[data-lodging] span').textContent = day
      ? 'Day visit'
      : stays[p.stay] + ' · ' + (p.days - 1) + ' nights'
    panel.querySelector('[data-terms]').textContent =
      p.stay === 'apartment'
        ? 'Game rates. Your apartment is paid in full when you start.'
        : 'Game rates. Pay as you play.'
    const valid = validDate(p.date)
    for (const b of panel.querySelectorAll(
      '[data-act="trip:begin"],[data-act="trip:confirm"],[data-act="trip:calendar"]',
    ))
      b.disabled = !valid
    if (!valid) {
      panel.querySelector('[data-range]').textContent = 'Choose a valid date'
      return
    }
    h.configure(p)
    const totals = estimate(p)
    for (const k of Object.keys(totals.lines))
      panel.querySelector('[data-line="' + k + '"]').textContent = '€' + totals.lines[k]
    panel.querySelector('[data-total]').textContent = '€' + totals.total
    panel.querySelector('[data-range]').textContent =
      dateText(p.date) + (day ? '' : ' – ' + dateText(addDays(p.date, p.days - 1)))
  }
  panel.addEventListener('change', () => {
    if (panel.classList.contains('holiday') && find('arrival')) updatePlan()
  })
  function render(key, notice = '') {
    const skis = prefs?.sport === 'Skis'
    let t = h.trip
    if (key === 'calendar') return downloadPlan(h.plan)
    if (key === 'home') key = h.active ? 'today' : 'plan'
    if (key === 'free' || key === 'resume' || key === 'begin') {
      if (key === 'resume' && h.active) return render('today')
      if (!h.enter(key === 'free' ? 'free' : key === 'resume' ? 'holiday' : 'new')) return render('plan')
      if (key === 'free') return start('home')
      const plan = h.trip.plan
      if (key === 'begin' && ['east', 'west'].includes(plan.arrival)) return start(plan.arrival)
      if (['home', 'apartment'].includes(stayOf(plan))) return start('pilotstay')
      if (village(plan) === 2) return start('areas2')
      return start(key === 'begin' && plan.rental ? 'pilotsurf' : 'home')
    }
    if (key === 'go-sleep' && h.active) return stayOf(t.plan) === 'day' ? render('night') : start('pilotstay')
    if (key.startsWith('go-') && h.active) return start(dest[key.slice(3)])
    if (h.active && (key.startsWith('pic-') || key.startsWith('taste-'))) return game()?.picnicAction(key)
    if (key.startsWith('buy-') && h.active) {
      const type = key.slice(4)
      const setup =
        type === 'rental'
          ? {
              board: panel.querySelector('[name=board]:checked').value,
              boots: find('boots').value,
              bindings: find('bindings').value,
            }
          : null
      if (!h.buy(type, setup))
        return render('today', 'Unable to purchase. Check your wallet and current pass.')
      game()?.syncHoliday()
      if (type === 'lesson') return render('lesson', 'Lesson added. Meet at Cit Roc.')
      return render(
        'today',
        setup ? boardProfiles[setup.board].name + ' equipped for today.' : 'Lift pass activated.',
      )
    }
    if (h.active && (key === 'stay' || key === 'next')) {
      if (!h.advanceDay(key === 'stay'))
        return render('today', 'Not enough euros. You can sleep elsewhere free of charge.')
      game()?.syncHoliday(true)
      if (t.finished) {
        start('home')
        return render('journal', 'Holiday complete · Free ride is open.')
      }
      return start(
        ['home', 'apartment'].includes(stayOf(t.plan))
          ? 'pilotstay'
          : village(t.plan) === 2
            ? 'areas2'
            : 'home',
      )
    }
    const desk = ['rent', 'lesson', 'hotel'].includes(key)
    const tabs = [
      ['plan', 'Plan'],
      ...(h.active ? [['today', 'My day']] : []),
      ['towns', 'Streets'],
      ['forecast', 'Weather'],
      ['journal', 'Journal'],
    ]
    let content
    const food = foodPanel(key)
    if (food) {
      content = food[1]
      notice = food[2] ?? notice
    } else if (key === 'arrived')
      content = `<h3>Welcome to Sestriere</h3><p>Choose the town drive to find parking, or continue on foot.</p><button class="trip-go" data-act="travel:motor">Drive into town →</button>${h.active && stayOf(t.plan) !== 'day' ? btn('go-sleep', 'Visit your accommodation') : ''}${h.active ? btn('go-market', 'Buy groceries') : ''}<button data-act="travel:pilotsquare">Walk to Cit Roc</button>`
    else if (key === 'drives') content = driveGuide(h.active, icon)
    else if (key === 'plan') content = planner(h)
    else if (key === 'confirm')
      content =
        '<h3>Replace this holiday?</h3><p>Your current journal, saved photos and progress for this trip will be replaced. Your rider stats and appearance stay.</p>' +
        cta('begin', 'Replace & start') +
        btn('plan', 'Keep my holiday', 'trip-alt')
    else if (key === 'night')
      content = `<h3>${t.day === t.plan.days ? 'Finish this holiday?' : 'Start tomorrow?'}</h3><p>${t.day === t.plan.days ? 'Your journal will stay available. Keep riding in free ride.' : 'Day rentals return overnight. Your groceries and packed lunch keep until tomorrow.'}</p>${cta('next', t.day === t.plan.days ? 'Finish holiday' : 'Next day')}${btn('today', 'Stay here', 'trip-alt')}`
    else if (key === 'journal') content = journal(t, icon, skis)
    else if (key === 'forecast') content = conditions()
    else if (key === 'towns') content = '<div data-streets>Loading street maps…</div>'
    else if (desk && !h.active)
      content =
        (key === 'rent' ? surf : school) +
        '<p>Start or resume a holiday to try the rental or lesson in the game.</p>' +
        cta('plan', 'My holiday')
    else if (desk) content = counter(key, t, skis)
    else if (h.active) content = today(t, icon, skis)
    else return render('plan')
    const title =
      food?.[0] ||
      {
        drives: 'Mountain roads',
        rent: 'Surf Shoppe',
        lesson: 'Preskige',
        hotel: 'Overnight',
        towns: 'Village streets',
        journal: 'Trip journal',
        forecast: 'Conditions',
      }[key] ||
      'Sestriere'
    const nav = tabs.map(([id, name]) => btn(id, name, key === id ? 'current' : '')).join('')
    const previousScroll = panel.scrollTop
    const focus = panel.contains(document.activeElement) ? document.activeElement?.dataset.act : null
    show(
      'holiday',
      title,
      `<nav aria-label="Holiday">${nav}</nav><section class="trip-page">
      ${notice ? `<div class="trip-message" role="status">${notice}</div>` : ''}
      ${h.warning ? `<div class="trip-message" role="alert">${h.warning}</div>` : ''}
      ${content}${demo}</section>`,
    )
    if (food && /^(add|remove|make|pack|unpack)-/.test(key)) {
      panel.scrollTop = previousScroll
      if (focus)
        Array.from(panel.querySelectorAll('button'))
          .find((b) => b.dataset.act === focus)
          ?.focus({ preventScroll: true })
    } else panel.scrollTop = 0
    if (key === 'plan') updatePlan()
    if (key === 'forecast') populate(panel.querySelector('[data-days]'))
    if (key === 'towns') streetGuide(panel.querySelector('[data-streets]'), game()?.position().p, data)
  }
  return render
}

export async function savePhoto(h, blob) {
  if (!h.active) return
  const owner = h.trip,
    day = owner.day
  try {
    const image = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    const ratio = Math.min(1, 320 / Math.max(image.width, image.height))
    canvas.width = Math.round(image.width * ratio)
    canvas.height = Math.round(image.height * ratio)
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    image.close()
    h.addPhoto(canvas.toDataURL('image/jpeg', 0.78), day, owner)
  } catch {} // The original download still succeeds without thumbnail support.
}
