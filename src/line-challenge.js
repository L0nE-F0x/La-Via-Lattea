// The line on lower Standard: one clean trick off each of the three
// kickers, in order and in one attempt. The observer feeds it the same
// settled landings that it counts, so a trick can never mean two things.
//
// A state holds everything the interface needs:
//
//   status    'idle' | 'ready' | 'linking' | 'complete' | 'ended'
//   reason    why it ended: 'saved' | 'flat' | 'fall' | 'missed' | 'left' | 'restart'
//   linked    clean kickers so far
//   points    what those tricks already paid. The line adds nothing.
//   steps     { name, short, size, status, points, label } for each kicker,
//             where status is 'pending' | 'next' | 'clean' | 'failed'
//
// `lip` is in metres from the top of the piste, as laid out in park-shape.js.
// That module needs the terrain, so keep the numbers here. A test compares them.
export const standardLine = {
  run: 55,
  gate: 70,
  name: 'Standard line',
  kickers: [
    { name: 'Blue kicker', short: 'Blue', size: 'S', lip: 86 },
    { name: 'Red kicker', short: 'Red', size: 'M', lip: 137.5 },
    { name: 'Black kicker', short: 'Black', size: 'L', lip: 204 },
  ],
}

// Metres beyond a lip before rolling past on the snow counts as a miss.
const past = 3
// Seconds off the piste before the line is lost, and how long a result stays.
const stray = 1
const linger = 12

export function createLineChallenge({ line = standardLine, onChange = () => {} } = {}) {
  const { kickers } = line
  let status = 'idle',
    reason = '',
    linked = 0,
    results = [],
    attempt,
    since = 0,
    // Whether the last frame was on the piste, and when the rider left it.
    riding = false,
    strayed = null,
    // The board is down beyond the next lip and the landing is still open.
    touched = false

  const over = () => status === 'complete' || status === 'ended'

  function state() {
    const running = status === 'ready' || status === 'linking'
    const lost = status === 'ended' && reason !== 'left' && reason !== 'restart'
    return {
      status,
      reason,
      linked,
      points: results.reduce((sum, r) => sum + r.points, 0),
      run: line.run,
      name: line.name,
      steps: kickers.map(({ name, short, size }, i) => ({
        name,
        short,
        size,
        status:
          i < linked ? 'clean' : i > linked ? 'pending' : running ? 'next' : lost ? 'failed' : 'pending',
        points: results[i]?.points ?? 0,
        label: results[i]?.label ?? '',
      })),
    }
  }

  function enter(next, why = '', time = 0) {
    status = next
    reason = why
    since = time
    strayed = null
    touched = false
    if (next === 'idle' || next === 'ready') {
      linked = 0
      results = []
    }
    onChange(state())
  }
  const clear = () => status !== 'idle' && enter('idle')

  // One settled landing off a kicker: { kicker, points, save, label }.
  function settle({ kicker, points, save, label }, here, time) {
    const i = kickers.findIndex((k) => k.name === kicker)
    // A second landing off the same lip changes nothing.
    if (i < linked || over() || status === 'idle') return
    if (!here) return enter('ended', 'left', time)
    if (i > linked) return enter('ended', 'missed', time)
    if (!(points > 0)) return enter('ended', 'flat', time)
    if (save) return enter('ended', 'saved', time)
    results.push({ points, label })
    linked++
    enter(linked === kickers.length ? 'complete' : 'linking', '', time)
  }

  function watch(snap, here) {
    const { time } = snap
    const next = kickers[linked]
    if (snap.wipeout) {
      // The approach is free. The padded gate legs can stop the rider
      // just uphill of the gate centre, before reaching the Blue lip.
      if (linked || touched || snap.s >= (line.gate ?? next.lip) - 2) enter('ended', 'fall', time)
      return
    }
    if (!here) {
      strayed ??= time
      if (time - strayed <= stray) return
      if (linked) enter('ended', 'left', time)
      else clear()
      return
    }
    strayed = null
    if (snap.landing?.jump?.name === next.name) touched = true
    // Another hop or a long skid can lose a landing before it settles.
    else if (touched) enter('ended', 'flat', time)
    // Any height counts as flight here, down to the last centimetre.
    else if (!snap.air && snap.s > next.lip + past) enter('ended', 'missed', time)
  }

  return {
    state,
    // Call once per new snapshot of the live game, never with replay footage.
    step(snap, result = null) {
      const { time } = snap
      const here = snap.mode === 'ride' && snap.runIndex === line.run
      const restarted = snap.attempt !== attempt
      // A landing that settles just before a restart belongs to the old attempt.
      if (result) settle(result, restarted ? riding : here, time)
      riding = here
      const above = here && snap.s < kickers[0].lip && !snap.wipeout
      if (restarted) {
        attempt = snap.attempt
        if (above) enter('ready')
        else if (here && status === 'linking') enter('ended', 'restart', time)
        // Reset after a fall goes back four metres. Leave the retry in view.
        else if (!here || !over()) clear()
      } else if (over()) {
        if (time - since > linger) clear()
      } else if (status === 'idle') {
        if (above) enter('ready')
      } else watch(snap, here)
    },
    reset() {
      attempt = undefined
      riding = false
      clear()
    },
  }
}

export function lineText({ status, reason, linked, points, steps }) {
  const next = steps[linked]?.short
  if (status === 'ready') return 'Land all three clean'
  if (status === 'linking') return next + ' next'
  if (status === 'complete') return 'Line linked · ' + points + ' pts'
  return (
    {
      saved: next + ' was a rough landing',
      flat: 'No trick off ' + next,
      fall: 'Wipeout',
      missed: 'Missed ' + next,
      left: 'Left the line',
      restart: 'Start again from Blue',
    }[reason] || ''
  )
}

const svg = (...paths) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  paths.map((d) => `<path d="${d}"/>`).join('') +
  '</svg>'
const marks = {
  clean: svg('M20 6 9 17l-5-5'),
  failed: svg('M18 6 6 18', 'M6 6l12 12'),
  retry: svg('M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'),
}
const spoken = { clean: 'linked', failed: 'not linked', next: 'next', pending: 'to come' }

// A small card for the line. `root` is an empty element inside #play. The
// button uses the same travel action as the piste map, so the page's own
// click handler starts the next attempt. Pass `retryKey` to print a shortcut.
export function createLineHUD(root, { line = standardLine, retryKey = '' } = {}) {
  if (!root) return { update() {}, clear() {}, canRetry: () => false }
  root.hidden = true
  root.classList.add('line-hud')
  root.innerHTML = `<div class="line-head"><b>${line.name}</b><span class="line-count"></span></div>
    <ol>${line.kickers
      .map(({ short, size }) => `<li data-size="${size}"><i></i><span>${short}</span></li>`)
      .join('')}</ol>
    <p role="status"></p>
    <button type="button" hidden>${marks.retry}<span></span>${
      retryKey ? `<kbd>${retryKey}</kbd>` : ''
    }</button>`
  const count = root.querySelector('.line-count')
  const items = [...root.querySelectorAll('li')]
  const text = root.querySelector('p')
  const button = root.querySelector('button')
  const label = button.querySelector('span')

  function update(state) {
    const { status, linked, steps } = state
    root.dataset.status = status
    root.hidden = status === 'idle'
    button.hidden = status !== 'ended' && status !== 'complete'
    // Only while it shows. The piste map has a button with the same action.
    if (button.hidden) delete button.dataset.act
    else button.dataset.act = 'travel:runs' + line.run
    if (root.hidden) return
    count.textContent = linked + '/' + steps.length
    steps.forEach((step, i) => {
      const item = items[i]
      if (item.dataset.step === step.status) return
      item.dataset.step = step.status
      item.firstElementChild.innerHTML = marks[step.status] ?? ''
      item.setAttribute('aria-label', step.name + ', ' + spoken[step.status])
    })
    text.textContent = lineText(state)
    label.textContent = status === 'complete' ? 'Ride again' : 'Retry'
  }
  return {
    update,
    clear: () => update({ status: 'idle' }),
    canRetry: () => !button.hidden,
  }
}
