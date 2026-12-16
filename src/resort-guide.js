import { clockText, operating } from './resort.js'
import { distance } from './routes.js'

// The specials and prices belong to the game. One shared list for both
// the travel guide and the order at each outdoor counter.
export const specials = [
  ['Espresso', 2],
  ['Focaccia', 4],
  ['Tè caldo', 3],
  ['Tagliere', 9],
  ['Cioccolata calda', 5],
  ['Panino caldo', 6],
  ['Bicerin', 4],
  ['Zuppa alpina', 7],
  ['Crêpe', 5],
]

export function counterOrder(index, money, pass) {
  const [item, price] = specials[index]
  if (money < price + (pass ? 0 : 65))
    return { money, message: pass ? 'Not enough euros' : 'Keep €65 for the lift pass' }
  return {
    money: money - price,
    message: item + ' · €' + price + '<small>Wallet · €' + (money - price) + '</small>',
  }
}

export function nearestBase(areas, p) {
  if (!p) return 0
  return areas.reduce((i, area, j) => (distance(area.p, p) < distance(areas[i].p, p) ? j : i), 0)
}

export function villageGuide(panel, areas, index, hour, icon, refresh) {
  const body = panel.querySelector('section')
  const select = document.createElement('select')
  select.setAttribute('aria-label', 'Village')
  areas.forEach((area, i) => select.add(new Option(area.name, String(i))))
  select.selectedIndex = index
  body.innerHTML = `
    <div class="village-picker">
      <button type="button" aria-label="Previous village">${icon('chevron-left')}</button>
      <label></label>
      <button type="button" aria-label="Next village">${icon('chevron-right')}</button>
    </div>
    <div class="village-scene">
      <div class="village-caption" aria-live="polite"></div>
    </div>
    <div class="village-trips"></div>`
  body.querySelector('label').append(select)
  const [prev, next] = body.querySelectorAll('.village-picker button')
  function display(i) {
    i = (i + areas.length) % areas.length
    select.selectedIndex = i
    const area = areas[i]
    const [item, price] = specials[i]
    const fr = i === 8
    const scene = body.querySelector('.village-scene')
    scene.style.backgroundImage = 'url("./villages/' + i + '.webp")'
    body.querySelector('.village-caption').innerHTML = `
        <span class="village-flag${fr ? ' france' : ''}"></span>
        ${fr ? 'France' : 'Italy'} · ${area.h} m
        <span>${clockText(hour)}</span>`
    const trips = body.querySelector('.village-trips')
    const trip = (key, symbol, title, note) => `
      <button type="button" ${key ? 'data-act="travel:' + key + i + '"' : 'data-shift'}>
        ${icon(symbol)}<span>${title}<small>${note}</small></span>${icon('arrow-right')}
      </button>`
    trips.innerHTML =
      trip('square', 'home', 'Visit the square', item + ' · €' + price + ' at the counter') +
      (operating(hour)
        ? trip('guest', 'eye', 'Follow a guest', 'Live from the street to the café')
        : trip('areas', 'ticket', 'Lifts closed', 'Visit the base · First lift at 08:00')) +
      trip(null, 'mountain-snow', 'See the groomer', 'Visit now or watch the night shift') +
      (i === 0 || fr
        ? trip('road', 'car', 'Drive to ' + (fr ? 'Sestriere' : 'Montgenèvre'), 'Take the mountain road')
        : '')
    trips.querySelector('[data-shift]').onclick = () => {
      trips.innerHTML =
        trip('shift', 'mountain-snow', 'Visit now', 'Go to the piste at ' + clockText(hour)) +
        trip(
          'night',
          'eye',
          'Night shift · 19:00',
          hour > 19 ? 'Next day · Resets wallet and pass' : 'Move the clock to 19:00',
        ) +
        '<button type="button" class="village-back">' +
        icon('chevron-left') +
        'Back to the village</button>'
      trips.querySelector('.village-back').onclick = () => {
        display(i)
        trips.querySelector('[data-shift]').focus()
      }
      refresh()
      trips.querySelector('button').focus()
    }
    refresh()
  }
  prev.onclick = () => display(select.selectedIndex - 1)
  next.onclick = () => display(select.selectedIndex + 1)
  select.onchange = () => display(select.selectedIndex)
  display(index)
}
