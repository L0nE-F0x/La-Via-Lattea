import { cuts, decks, dyes, riders, pants, normalizeKit } from './rider-kit.js'

const jacketColors = ['#f25920', '#00a1a9', '#ffb315', '#e22943', '#176ce8', '#9950b0', '#358263', '#f7893b']
const boardColors = [
  ['#10518a', '#ffba22'],
  ['#068987', '#ee8443'],
  ['#ffb932', '#212938'],
  ['#c5354a', '#ffe9bc'],
  ['#2542c0', '#44cce8'],
  ['#522679', '#ff908b'],
  ['#124f40', '#ff814a'],
  ['#d73812', '#1e273d'],
]
const swatch = (name, colors, key, i) => {
  const fill = Array.isArray(colors)
    ? `linear-gradient(120deg,${colors[0]} 30%,#fff 31% 36%,${colors[1]} 37% 62%,#fff 63% 68%,${colors[0]} 69%)`
    : colors
  return `<button type="button" data-choice="${key}" data-index="${i}" aria-label="${name}" title="${name}"><i style="background:${fill} center/cover"></i></button>`
}
const option = (key, i, text) => `<button data-choice="${key}" data-index="${i}">${text}</button>`
const colors = (
  label,
  key,
  buttons,
) => `<div class="kit-row"><div class="kit-label">${label}<span data-value="${key}"></span></div>
  <div class="kit-colors" role="group" aria-label="${label}">${buttons.join('')}</div></div>`

export function kitMarkup(icon, primary, sport = 'Snowboard') {
  return `<div class="kit-layout">
   <div class="kit-view">
     <div class="kit-stage"></div>
     <span role="status" class="kit-wait">Fitting gear…</span>
     <div class="kit-turn"><button aria-label="Turn rider left" data-turn="-1">${icon('chevron-left')}</button>
     <span>Rotate</span><button aria-label="Turn rider right" data-turn="1">${icon('chevron-right')}</button></div>
   </div>
   <div class="kit-options">
     <div class="kit-buttons" role="group" aria-label="Rider type">${option('type', 0, 'Man')}${option('type', 1, 'Woman')}</div>
     <div class="kit-name"><button data-cycle="-1" aria-label="Previous rider">${icon('chevron-left')}</button>
      <strong data-value="rider"></strong><button data-cycle="1" aria-label="Next rider">${icon('chevron-right')}</button></div>
     <div class="kit-buttons" role="group" aria-label="Jacket style">${cuts.map((s, i) => option('cut', i, s)).join('')}</div>
     ${colors(
       'Jacket',
       'dye',
       dyes.map((label, i) => swatch(label, jacketColors[i], 'dye', i)),
     )}
     ${colors(
       'Pants',
       'pants',
       pants.map(([label, hex], i) => swatch(label, '#' + hex.toString(16).padStart(6, '0'), 'pants', i)),
     )}
     ${colors(
       sport,
       'deck',
       decks.map((label, i) => swatch(label, boardColors[i], 'deck', i)),
     )}
     ${primary('Save rider', 'save-kit')}
   </div>
  </div>`
}

export function changeRoom(panel, original, click, sport = 'Snowboard') {
  const draft = normalizeKit(original)
  const status = panel.querySelector('.kit-wait')
  const stage = panel.querySelector('.kit-stage')
  let room,
    closed = false
  function update() {
    for (const b of panel.querySelectorAll('[data-choice]')) {
      const key = b.dataset.choice
      const value = key === 'type' ? Math.floor(draft.rider / 2) : draft[key]
      b.setAttribute('aria-pressed', String(+b.dataset.index === value))
    }
    const values = {
      rider: riders[draft.rider].name,
      dye: dyes[draft.dye],
      pants: pants[draft.pants][0],
      deck:
        decks[draft.deck] +
        ' · ' +
        (sport === 'Skis' ? 'Twin tip' : draft.deck % 2 ? 'Freestyle' : 'All mountain'),
    }
    for (const el of panel.querySelectorAll('[data-value]')) el.textContent = values[el.dataset.value]
    if (room) {
      status.hidden = false
      room
        .fit({ ...draft })
        .then((current) => {
          if (current) status.hidden = true
        })
        .catch(unavailable)
    }
  }
  function unavailable() {
    if (closed) return
    status.textContent = '3D preview unavailable'
    status.hidden = false
  }
  const layout = panel.querySelector('.kit-layout')
  layout.addEventListener('click', (event) => {
    const button = event.target.closest('button')
    if (!button || button.dataset.act) return
    click()
    const { cycle, turn, choice, index } = button.dataset
    if (turn) return room?.turn((Number(turn) * Math.PI) / 4)
    if (cycle) draft.rider = (draft.rider + Number(cycle) + riders.length) % riders.length
    else if (choice === 'type') draft.rider = 2 * Number(index) + (draft.rider % 2)
    else if (choice) draft[choice] = Number(index)
    update()
  })
  update()
  import('./fitting-room.js')
    .then(async (module) => {
      if (closed) return
      module.paintDecks(panel)
      room = await module.fittingRoom(stage, sport === 'Skis')
      if (closed) room.dispose()
      else update()
    })
    .catch(unavailable)
  return {
    draft,
    close() {
      closed = true
      room?.dispose()
    },
  }
}
