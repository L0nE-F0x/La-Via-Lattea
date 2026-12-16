// Quantities are portions. Raw groceries stay on the kitchen shelf.
// A day visitor or hotel guest can use the grocer’s prep counter.
export const inventory = {
  bread: ['Panini', 'Bread rolls', 2],
  salami: ['Salame', 'Sliced salami', 3],
  ham: ['Prosciutto', 'Cured ham', 4],
  cheese: ['Toma', 'Mountain cheese', 3],
  pasta: ['Pasta', 'Short pasta', 2],
  teaLeaves: ['Tè nero', 'Tea for the flask', 1],
  apple: ['Mela', 'Fresh apple', 1, 12],
  chocolate: ['Cioccolato', 'Chocolate bar', 2, 16],
  water: ['Acqua', 'Water bottle', 1, 5],
}
export const recipes = {
  sandwich: ['Salame e toma', { bread: 1, salami: 1, cheese: 1 }, 46, 'Salami & cheese roll'],
  panino: ['Prosciutto', { bread: 1, ham: 1 }, 38, 'Cured ham roll'],
  veggie: ['Pane e toma', { bread: 1, cheese: 1 }, 35, 'Cheese roll'],
  tea: ['Tè caldo', { teaLeaves: 1, water: 1 }, 10, 'Flask of hot tea'],
  dinner: ['Pasta alla toma', { pasta: 1, cheese: 1 }, 62, 'Hot dinner · eat now'],
}
export const packLimit = 8
const ingredients = Object.keys(inventory)
export const snacks = [
  ...Object.keys(recipes).filter((k) => k !== 'dinner'),
  ...ingredients.filter((k) => inventory[k][3]),
]
export const foodName = (k) => recipes[k]?.[0] ?? inventory[k]?.[0]
export const energyFor = (k) => recipes[k]?.[2] ?? inventory[k]?.[3]
export const quantity = (items) => Object.values(items).reduce((sum, v) => sum + v, 0)
export const starter = { bread: 1, salami: 1, cheese: 1, water: 1, teaLeaves: 1, apple: 1 }
export const cost = (items) => Object.entries(items).reduce((total, [k, n]) => total + inventory[k][2] * n, 0)
export const newFood = () => ({ shelf: {}, pack: {} })
const validItems = (items, keys) =>
  items &&
  typeof items === 'object' &&
  !Array.isArray(items) &&
  Object.entries(items).every(([k, n]) => keys.includes(k) && Number.isInteger(n) && n > 0 && n <= 64)
export const validFood = (f) =>
  !!(
    f &&
    validItems(f.shelf, [...ingredients, ...snacks]) &&
    validItems(f.pack, snacks) &&
    quantity(f.pack) <= packLimit
  )
function move(items, k, n) {
  const next = (items[k] || 0) + n
  if (next) items[k] = next
  else delete items[k]
}
export function kitchen(h) {
  const allowed = () => h.active && h.trip.food
  function checkout(items) {
    const f = allowed()
    if (!f || !validItems(items, ingredients) || !quantity(items)) return false
    if (Object.keys(items).some((k) => (f.shelf[k] || 0) + items[k] > 64)) return false
    const price = cost(items)
    if (price > h.trip.money) return false
    for (const [k, n] of Object.entries(items)) move(f.shelf, k, n)
    h.charge('Groceries · ' + quantity(items) + ' items', price)
    h.stamp('market')
    return true
  }
  function cook(k) {
    const f = allowed()
    if (!f || !Object.hasOwn(recipes, k)) return false
    const [name, needs, value] = recipes[k]
    if (k !== 'dinner' && (quantity(f.pack) >= packLimit || (k === 'tea' && f.pack.tea))) return false
    if (Object.entries(needs).some(([id, n]) => (f.shelf[id] || 0) < n)) return false
    for (const [id, n] of Object.entries(needs)) move(f.shelf, id, -n)
    if (k === 'dinner') h.charge(name, 0, value)
    else move(f.pack, k, 1)
    h.stamp('cook')
    h.save()
    return true
  }
  function transfer(k, toPack) {
    const f = allowed()
    if (!f || !snacks.includes(k)) return false
    const [from, to] = toPack ? [f.shelf, f.pack] : [f.pack, f.shelf]
    if (!from[k] || to[k] >= 64 || (toPack && (quantity(to) >= packLimit || (k === 'tea' && to.tea))))
      return false
    move(from, k, -1)
    move(to, k, 1)
    h.save()
    return true
  }
  function consume(k) {
    const f = allowed()
    if (!f || !snacks.includes(k) || !f.pack[k]) return false
    move(f.pack, k, -1)
    h.charge('Picnic · ' + foodName(k), 0, energyFor(k))
    h.stamp('picnic')
    return true
  }
  return { checkout, cook, transfer, consume }
}
