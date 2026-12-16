import {
  inventory,
  recipes,
  starter,
  packLimit,
  kitchen,
  foodName,
  energyFor,
  quantity,
  cost,
} from './provisions.js'
import { stayOf, stays } from './holiday.js'

const shapes = {
  bread:
    '<rect x="3" y="11" width="26" height="11" rx="5.5" fill="#ffc572"/><path d="M10 14v5m5-5v5m5-5v5" stroke="#bd6a31"/>',
  salami:
    '<path d="M9 11h15v12H9a6 6 0 0 1 0-12" fill="#cd6147"/><circle cx="23" cy="17" r="6.2" fill="#f48668"/><path d="M22 15h.2M25 17h.2M21 19h.2" stroke="#fff2da" stroke-width="2.5"/>',
  ham: '<path d="M6 10q6-5 14 2l8 8-6 6-9-2Q0 21 6 10Z" fill="#ffbaa3"/><path d="M9 12q7-3 12 5l-4 4q-12-1-8-9" fill="#de615a"/>',
  cheese:
    '<path d="M3 14 21 6l8 8v10H3Z" fill="#ffc84e"/><path d="M3 14 21 6l8 8Z" fill="#ffed9e"/><circle cx="19" cy="20" r="2" fill="#da8c25"/><circle cx="9" cy="17.5" r="1.4" fill="#da8c25"/>',
  teaLeaves: '<path d="M6 20Q4 5 26 6q-3 24-20 14" fill="#76d4ad"/><path d="M4 26 19 13" stroke="#256456"/>',
  pasta: '<path d="M5 10h15M11 16h15M5 22h15" stroke="#ffdb76" stroke-width="4"/>',
  apple:
    '<path d="M16 11C-4-1 6 33 16 26c12 6 19-26 0-15" fill="#ff7b57"/><path d="M16 10Q16 3 23 4Q22 9 16 10" fill="#65c888"/>',
  chocolate:
    '<rect x="8" y="3" width="16" height="26" rx="2" fill="#b87d56"/><path d="M16 4v22M9 10h14" stroke="#734533"/><path d="M8 14h16v15H8Z" fill="#db6956"/><path d="M8 17h16" stroke="#fff4dc" stroke-width="3"/>',
  water:
    '<path d="M12 5h8v5l3 4v14H9V14l3-4Z" fill="#9ad5ed"/><path d="M10 18h12M12 5h8" stroke="#287cba" stroke-width="4"/>',
  sandwich:
    '<path d="M4 13q1-10 12-10t12 10M4 21h24q0 7-12 7T4 21" fill="#ffd791"/><path d="M4 18h24" stroke="#f17347" stroke-width="4"/><path d="M3 15h26" stroke="#8ad58a"/>',
  tea: '<rect x="10" y="3" width="12" height="26" rx="4" fill="#ff9456"/><path d="M10 6h12M10 26h12" stroke="#c9e3e6" stroke-width="5"/>',
}
const symbol = (k) =>
  `<svg class="provision" aria-hidden="true" viewBox="0 0 32 32" stroke-width="1.8" stroke-linecap="round" stroke="none"><g transform="rotate(-12 16 16)">${shapes[k] ?? shapes[k === 'dinner' ? 'pasta' : 'sandwich']}</g></svg>`
const button = (k, label, style = 'trip-alt', off = false) =>
  `<button type="button" class="${style}" data-act="trip:${k}" ${off ? 'disabled' : ''}>${label}</button>`
const list = (items) =>
  Object.entries(items)
    .map(([k, n]) => `<span>${symbol(k)}${foodName(k)} × ${n}</span>`)
    .join('') || '<small>Empty</small>'

function grocery(t, order) {
  const price = cost(order)
  return `<div class="trip-grid"><div>
  <div class="trip-kicker">Alimentari · Sestriere</div>
  ${Object.entries(inventory)
    .map(
      ([
        k,
        [name, note, unit],
      ]) => `<div class="store-row">${symbol(k)}<span>${name}<small>${note}</small></span><b>€${unit}</b>
    <button aria-label="Remove ${name}" data-act="trip:remove-${k}" ${order[k] ? '' : 'disabled'}>−</button>
    <output>${order[k] || 0}</output>
    <button aria-label="Add ${name}" data-act="trip:add-${k}" ${order[k] === 14 ? 'disabled' : ''}>+</button></div>`,
    )
    .join('')}</div>
  <aside class="trip-ticket"><div class="trip-kicker">House special · €${cost(starter)}</div>
  <h3>Pranzo al sacco</h3><small>A bread roll, salami, toma cheese, tea, water and an apple. Put your sandwich together at the counter or your kitchen.</small>
  ${button('bundle', 'Add picnic ingredients')}
  <div class="trip-total"><span>${quantity(order)} items</span><strong>€${price}</strong></div>
  <small>Wallet €${t.money} · Game prices</small>
  ${button('checkout', price > t.money ? 'Over budget' : 'Buy & prepare →', 'trip-go', !price || price > t.money)}
  ${button('prep', 'Prep counter')}
  <div class="provision-shelf">${list(t.food.shelf)}</div></aside></div>`
}

function prep(t, atMarket) {
  const { shelf, pack } = t.food
  const full = quantity(pack) >= packLimit
  const last = t.day === t.plan.days
  const house = ['home', 'apartment'].includes(stayOf(t.plan))
  return `<div class="trip-grid"><div><div class="trip-kicker">${atMarket ? 'Market counter' : 'Your kitchen'} · Make a meal</div>
    ${Object.entries(recipes)
      .filter(([k]) => k !== 'dinner' || !atMarket)
      .map(([k, [name, needs, , note]]) => {
        const ingredients = Object.keys(needs)
        const can =
          ingredients.every((id) => shelf[id]) && (k === 'dinner' || (!full && (k !== 'tea' || !pack.tea)))
        return button(
          'make-' + k,
          `${symbol(k)}<span>${name} <small>${note}</small><small>${ingredients.map((id) => `<em class="${shelf[id] ? 'in-stock' : ''}">${foodName(id)}</em>`).join(' + ')}</small></span><b>${k === 'dinner' ? 'Cook' : k === 'tea' ? 'Fill' : 'Make'}</b>`,
          'recipe',
          !can,
        )
      })
      .join('')}
    <div class="trip-kicker pantry-heading">Supplies</div><div class="provision-shelf">${list(shelf)}</div>
    ${atMarket ? button('market', 'Back to groceries') : button('go-market', 'Visit the grocer')}
    </div><aside class="trip-ticket">
    <div class="trip-kicker">Backpack · ${quantity(pack)} / ${packLimit}</div>
    <div class="provision-shelf">${list(pack)}</div>
    ${Object.entries(shelf)
      .filter(([k]) => energyFor(k))
      .map(([k]) => button('pack-' + k, 'Pack ' + foodName(k), 'trip-alt', full || (k === 'tea' && pack.tea)))
      .join('')}
    ${Object.keys(pack)
      .map((k) => button('unpack-' + k, 'Unpack ' + foodName(k), 'unpack'))
      .join('')}
    <small>${full ? 'Bag full. Unpack an item to make room.' : 'Your prepared food stays in the bag until you eat it.'}</small>
    ${button('today', 'My day →', 'trip-go')}
    ${!atMarket ? button('stay', last ? 'Finish holiday' : 'Sleep until 08:00') : house ? button('go-sleep', 'Return to ' + stays[stayOf(t.plan)]) : ''}
    </aside></div>`
}

function backpack(t, picnicking) {
  const { pack } = t.food
  const full = quantity(pack)
  return `<div class="trip-grid"><div>
    <div class="trip-kicker">On the snow · ${full} / ${packLimit} packed</div>
    ${
      Object.entries(pack)
        .map(([k, n]) =>
          button(
            'taste-' + k,
            `${symbol(k)}<span>${foodName(k)} × ${n}<small>+${energyFor(k)} energy</small></span><b>${k === 'tea' || k === 'water' ? 'Drink' : 'Eat'}</b>`,
            'recipe',
            !picnicking,
          ),
        )
        .join('') ||
      '<h3>Time to stock up</h3><p>Visit the grocer in Sestriere to buy ingredients. Prepare food at the counter or back at home.</p>'
    }
    ${picnicking ? button('pic-photo', 'Take a photograph', 'trip-go') + button('pic-end', 'Pack up & stand') : full ? button('pic-start', 'Sit down here →', 'trip-go') : ''}
    </div><aside class="trip-ticket"><div class="trip-kicker">${picnicking ? 'Lunch break' : 'Find a view'}</div>
    <h3>${picnicking ? 'Buon appetito' : 'A picnic anywhere'}</h3>
    <p>${picnicking ? 'Look around with the camera. Open the bag to take another bite or keep a photo in your journal.' : 'Walk to an open patch of snow or brake to a stop on your board. Choose your own spot away from the road, lift and buildings.'}</p>
    <small>Energy ${Math.ceil(t.energy)}% · Hunger ${Math.floor(t.hunger)}%</small>
    ${picnicking ? '' : button('go-glade', 'Find a snowy clearing') + button('go-market', 'Visit the grocer') + button('go-square', 'Walk to Cit Roc')}</aside></div>`
}

export function createFoodPanel(h, game) {
  let order = {},
    customer
  const pantry = kitchen(h)
  function handle(command) {
    if (!h.active) return
    const t = h.trip
    if (customer !== t) {
      order = {}
      customer = t
    }
    const station = game()?.foodStation()
    if (command === 'bag') return ['Backpack', backpack(t, station === 'picnic')]
    if (
      !['market', 'prep', 'bundle', 'checkout'].includes(command) &&
      !/^(add|remove|make|pack|unpack)-/.test(command)
    )
      return
    if (!['market', 'kitchen'].includes(station))
      return ['Groceries', 'Visit the shop or your kitchen first.' + button('go-market', 'Visit the grocer')]
    const [action, k] = command.split('-')
    const shopping =
      ['market', 'add', 'remove', 'bundle', 'checkout'].includes(action) && station === 'market'
    let notice = ''
    if (shopping) {
      if (action === 'bundle')
        for (const [id, n] of Object.entries(starter)) order[id] = Math.min(14, (order[id] || 0) + n)
      if (['add', 'remove'].includes(action) && Object.hasOwn(inventory, k)) {
        order[k] = Math.max(0, Math.min(14, (order[k] || 0) + (action === 'add' ? 1 : -1)))
        if (!order[k]) delete order[k]
      }
      if (action === 'checkout') {
        if (!pantry.checkout(order))
          return ['Alimentari', grocery(t, order), 'Check funds and storage space.']
        game()?.syncHoliday()
        notice = 'Groceries added · €' + cost(order)
        order = {}
      } else return ['Alimentari', grocery(t, order)]
    }
    if (action === 'make' && (k !== 'dinner' || station === 'kitchen') && pantry.cook(k))
      notice = k === 'dinner' ? 'Dinner served · Energy restored' : foodName(k) + ' packed'
    if (action === 'pack' || action === 'unpack') pantry.transfer(k, action === 'pack')
    return [
      station === 'market' ? 'Prep counter' : stays[stayOf(t.plan)],
      prep(t, station === 'market'),
      notice,
    ]
  }
  return handle
}
