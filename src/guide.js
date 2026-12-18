// Each action has a keyboard and a touch description. The screenshots are
// from the same browser builds as the gallery and load only when requested.
const pages = [
  {
    title: 'On foot',
    image: '17/claviere',
    alt: 'A rider carrying a board towards the red skipass sign',
    tip: 'Start at the red SKIPASS sign. Buy a day pass and choose Cit Roc for your first ride.',
    moves: [
      ['Walk', 'W A S D', 'Move stick'],
      ['Run', 'Shift', 'Push to rim'],
      ['Jump', 'Space', 'Jump'],
      ['Talk or enter', 'E', 'Tap prompt'],
      ['Put on gear', 'F', 'Ride'],
      ['Find a lift', 'L', 'Lifts'],
      ['Take the car', 'C', 'Car'],
    ],
  },
  {
    title: 'Lifts',
    image: '13/skate',
    alt: 'Pushing with the rear boot beside the snowboard',
    tip: 'On skis, glide straight off the ramp. On a board, push with the free boot and strap in.',
    moves: [
      ['Join or scan pass', 'E', 'Tap prompt'],
      ['Speed up', 'W', 'Hold Fast'],
      ['Exit line', 'F', 'Exit'],
      ['Panorama', 'V', 'View'],
      ['Skate', 'W', 'Push forward'],
      ['Fasten rear boot', 'Space', 'Strap in'],
      ['Step off board', 'F', 'Walk'],
    ],
  },
  {
    title: 'Riding',
    image: '41/carve',
    alt: 'A carved line and fine spray across the Kandahar piste',
    tip: 'Link left and right turns to score. Tap the brake while steering for a tighter turn. Hold it to stop. On skis, push forward to pole across flats. Amber warns of crossing traffic.',
    moves: [
      ['Carve', 'A D', 'Steer stick'],
      ['Tuck', 'W', 'Push forward'],
      ['Brake or slow a fall', 'S', 'Pull back'],
      ['Take a branch', '← →', 'Tap route'],
      ['Reset to piste', 'R', 'Reset'],
      ['Retry race', 'R', 'Retry'],
      ['Take off gear', 'F', 'Walk'],
    ],
  },
  {
    title: 'Tricks',
    image: '21/backflip',
    alt: 'A snowboarder tucked into a backflip over Kandahar Nasi bis',
    tip: 'Let go of tuck and brake. Hold Space for ¾ of a second, then release it and tap S or W at takeoff. Add a spin or grab in the air.',
    touchTip:
      'Centre the stick. Hold Jump for ¾ of a second. As you release Jump, flick the stick back or forward.',
    moves: [
      ['Crouch and jump', 'Space', 'Hold Jump'],
      ['Backflip', 'S', 'Flick back'],
      ['Frontflip', 'W', 'Flick forward'],
      ['Spin', 'A D', 'Steer stick'],
      ['Indy grab', 'Q', 'Indy'],
      ['Melon grab', 'E', 'Melon'],
      ['Slow a spin', 'Opposite key', 'Steer back'],
    ],
  },
  {
    title: 'Park',
    image: '27/boardslide',
    alt: 'Riding sideways along the yellow box on Baby dx',
    tip: 'Search Pistes for Baby dx. Aim at the yellow box on the left. On Standard · Snowpark, land Blue, Red and Black cleanly in one run.',
    moves: [
      ['50-50 on box', 'Coast', 'Centre stick'],
      ['Boardslide', 'A D', 'Hold sideways'],
      ['Retry line', 'Enter', 'Tap retry'],
      ['Replay', 'P', 'Tap replay'],
      ['Photo in replay', 'S', 'Photo'],
      ['Toggle grid', 'G', 'Grid'],
      ['Save PNG', 'S', 'Save PNG'],
      ['Back to replay', 'Esc', 'Back'],
    ],
  },
  {
    title: 'Explore',
    image: '17/lanterns',
    alt: 'A ski shop with brass lanterns at the entrance',
    tip: 'Choose Places on the map to find a café, hotel or shop. Look for the lanterns by the door.',
    moves: [
      ['Map and travel', 'M', 'Tap minimap'],
      ['Village guide', 'G', 'Map · Village guide'],
      ['Rider stats & tricks', 'I', 'Tap trophy'],
      ['Instant replay', 'P', 'Tap replay'],
      ['Look around', 'Mouse', 'Drag scene'],
      ['Resort time', 'T', 'Tap clock'],
      ['Exit building', 'F', 'Exit'],
      ['Steer car', 'A D', 'Steer stick'],
      ['Pause', 'Esc', 'Pause'],
      ['Free cursor', 'Alt', ''],
    ],
  },
]
const padGuide = {
  image: '41/parallel',
  alt: 'A skier leaning into a turn below the trees',
  tip: 'On the title screen, use the D-pad to choose equipment. Press A for Quick run or X for Race. While paused, A resumes, X restarts the run and Y returns to the title.',
  moves: [
    ['Carve or spin', 'Left stick'],
    ['Tuck or push', 'Right trigger'],
    ['Brake', 'Left trigger'],
    ['Hold and release to jump', 'A'],
    ['Flip at takeoff', 'Flick up or down'],
    ['Grab', 'LB / RB'],
    ['Look around', 'Right stick'],
    ['Reset or retry race', 'X'],
    ['Walk', 'Y'],
    ['Pause or resume', 'Menu'],
  ],
}

export function guideMarkup(device) {
  return `<div class="guide-input" role="group" aria-label="Input method">
    <button data-act="device:keys" aria-pressed="${device === 'keys'}">Keyboard</button>
    <button data-act="device:touch" aria-pressed="${device === 'touch'}">Touch</button>
    <button data-act="device:pad" aria-pressed="${device === 'pad'}">Gamepad</button>
  </div>
  <nav class="guide-tabs" aria-label="Controls by activity">${pages
    .map(({ title }, i) => `<button data-act="guide:${i}">${title}</button>`)
    .join('')}</nav>
  <div class="guide-spread" aria-live="polite"></div>`
}

export function showGuide(panel, active, device, sport) {
  const touch = device === 'touch'
  const pad = device === 'pad'
  const page = pad ? padGuide : pages[active]
  panel.querySelector('.guide-tabs').hidden = pad
  for (const [i, button] of panel.querySelectorAll('.guide-tabs button').entries())
    button.setAttribute('aria-pressed', String(i === active))
  for (const button of panel.querySelectorAll('.guide-input button'))
    button.setAttribute('aria-pressed', String(button.dataset.act === 'device:' + device))
  const rows = page.moves
    .map(([label, keys, gesture]) => {
      if (pad) return `<div><dt>${label}</dt><dd><b>${keys}</b></dd></div>`
      if (sport === 'Skis' && page.title === 'Lifts') {
        if (gesture === 'Strap in') return ''
        if (label === 'Skate') label = 'Pole on flats'
        if (gesture === 'Walk') label = 'Take off skis'
      }
      if (sport === 'Skis' && (gesture === 'Indy' || gesture === 'Melon')) {
        gesture = keys === 'Q' ? 'Left' : 'Right'
        label = gesture + ' grab'
      }
      if (touch && !gesture) return ''
      const binding = touch
        ? `<b>${gesture}</b>`
        : (keys === 'Opposite key' ? [keys] : keys.split(' ')).map((k) => `<kbd>${k}</kbd>`).join('')
      return `<div><dt>${label}</dt><dd>${binding}</dd></div>`
    })
    .join('')
  panel.querySelector('.guide-spread').innerHTML =
    `<figure><img src="/progress/${page.image}.webp" alt="${page.alt}" /><figcaption>${(touch && page.touchTip) || page.tip}</figcaption></figure>
      <dl>${rows}</dl>`
}
