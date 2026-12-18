import { gatePenalty } from './gate-race.js'

const format = (seconds) => seconds.toFixed(2) + ' s'
const compared = (gap) => (gap > 0 ? '+' : gap < 0 ? '−' : '±') + format(Math.abs(gap))

// Reuse the top-left plate, leaving the fall line clear on narrow screens.
export function raceHud(el, place) {
  el.innerHTML =
    '<div class="mini">Kandahar Sprint</div><div class="race-time"><strong></strong><b></b></div><div class="race-meter"></div><div class="race-split" role="status"></div><button data-act="race">Race again</button>'
  const time = el.querySelector('strong')
  const indicator = el.querySelector('b')
  const meter = el.querySelector('.race-meter')
  const label = el.querySelector('.race-split')
  const retry = el.querySelector('button')
  function show(q, event) {
    if (!q) {
      place.hidden = false
      el.hidden = true
      return
    }
    if (event === 'ready') {
      el.hidden = false
      place.hidden = true
      meter.replaceChildren(...Array.from({ length: q.total }, () => document.createElement('i')))
      retry.hidden = true
      indicator.textContent = '0 / ' + q.total
      label.textContent = q.best ? 'Best ' + format(q.best) : 'Through the start arch'
      label.className = 'race-split'
    }
    const nextTime = q.status === 'outside' ? 'Off course' : format(q.elapsed)
    if (nextTime !== time.textContent) time.textContent = nextTime
    if (!event || event === 'ready') return
    const finished = q.status === 'finished'
    retry.hidden = !finished && q.status !== 'outside'
    if (event === 'gate' || event === 'miss') meter.children[q.next - 2].className = event
    indicator.textContent = q.passed + ' / ' + q.total
    let sub
    if (event === 'outside') sub = 'Cross both arches'
    else if (finished) sub = q.personalBest ? 'Personal best' : 'Best ' + format(q.best)
    else if (event === 'miss') sub = 'Missed gate · +' + gatePenalty + ' s'
    else if (event === 'start') sub = 'Between the flags'
    else if (q.delta !== null) sub = compared(q.delta) + ' vs best'
    else sub = 'Gate ' + (q.next - 1) + ' · ' + format(q.splits.at(-1))
    if (finished && q.penalty) sub += ' · +' + q.penalty + ' s'
    label.textContent = sub
    const warning = event === 'miss' || event === 'outside' || (!finished && q.delta > 0)
    label.className = 'race-split ' + (warning ? 'behind' : finished ? 'result' : 'ahead')
  }
  return show
}
