// Keep the user's loadout separate from the guest outfit number. Index zero
// is the original orange rider and keeps all existing players' choices.
export const riders = [
  { name: 'Alessio', face: 0, helmet: 'alessio', lodge: 'nico' },
  { name: 'Kenji', face: 6, helmet: 'kenji', lodge: 'kenji-knit' },
  { name: 'Lou', face: 2, helmet: 'lou', lodge: 'gioia' },
  { name: 'Céline', face: 4, helmet: 'celine', lodge: 'celine-knit' },
]
export const cuts = ['Shell', 'Puffer', 'Anorak']
export const dyes = ['Ember', 'Teal', 'Sunflower', 'Scarlet', 'Cobalt', 'Plum', 'Pine', 'Citrus']
export const pants = [
  ['Midnight', 0x293854],
  ['Graphite', 0x191c25],
  ['Blue', 0x184fd5],
  ['Mulberry', 0x7b274d],
  ['Ochre', 0xaf7930],
  ['Spruce', 0x0e715f],
]
export const decks = ['Glacier', 'Laguna', 'Vespa', 'Rossa', 'Cirrus', 'Violet', 'Bosco', 'Fuoco']
const choices = { rider: riders, cut: cuts, dye: dyes, pants, deck: decks }
export function normalizeKit(raw) {
  return Object.fromEntries(
    Object.entries(choices).map(([name, list]) => {
      const n = raw?.[name]
      return [name, Number.isInteger(n) && n >= 0 && n < list.length ? n : 0]
    }),
  )
}
export function readKit(env = globalThis) {
  try {
    return normalizeKit(JSON.parse(env.localStorage.getItem('viaRider')))
  } catch {
    return normalizeKit()
  }
}
export function saveKit(kit, env = globalThis) {
  try {
    env.localStorage.setItem('viaRider', JSON.stringify(normalizeKit(kit)))
    return true
  } catch {
    return false
  }
}
export const coatModel = (kit) => (!kit.cut && !kit.dye ? 'rider' : cuts[kit.cut].toLowerCase())
export const deckModel = (kit) => (kit.deck % 2 ? 'freestyle' : 'snowboard')
