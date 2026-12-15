import { avoid, slideTree } from './contacts.js'
import { createView } from './render.js'
import { effects } from './effects.js'
import { scenery } from './scenery.js'
import { V, clamp, mix } from './geometry.js'
import { distance, point, wrap, bearing, prepare, at, nearest, nearRoutes, nextFork } from './routes.js'
import { sound } from './sound.js'

const $ = (s) => document.querySelector(s)
const subtitles = {
  welcome: ['Welcome to Sestriere! Enjoy your day on the snow.', 'Welcome to Montgenèvre! Enjoy the snow.'],
  tickets: 'A pass for the whole Via Lattea?',
  lift: 'Come on through. Enjoy the ride up!',
  hut: 'Welcome! What can I get you?',
  food: 'Here you go. Enjoy your meal!',
  school: 'Well done, kids! Now turn left.',
  hello: 'What snow today! See you at the bottom!',
}
const grades = ['Green', 'Blue', 'Red', 'Black', 'Itinerary']
const cafes = [
  [
    ['Polenta concia', 13],
    ['Tagliatelle al ragù', 16],
    ['Cioccolata calda', 5],
  ],
  [
    ['Tartiflette', 17],
    ['Croque-monsieur', 11],
    ['Chocolat chaud', 5],
  ],
]
const safe = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const pretty = (s) => s.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())
function france(a, [x, z]) {
  if (z > 9500) return x < -4800
  let crossings = 0
  for (const p of a.border)
    for (let j = 1; j < p.length; j++) {
      const [u, v] = p[j - 1],
        [U, W] = p[j]
      if (v > z !== W > z && mix(u, U, (z - v) / (W - v)) < x) crossings++
    }
  return crossings % 2 === 0
}
function closest(items, p, coord = (r) => r.p) {
  return items.reduce((a, b) => (distance(p, coord(a)) < distance(p, coord(b)) ? a : b))
}
const options = (items, act, name, hint) =>
  items
    .map(
      (item, i) =>
        `<button class="option" data-act="${act}:${i}"><span>${safe(name(item, i))}<small>${safe(hint(item, i))}</small></span><b>›</b></button>`,
    )
    .join('')
export async function createGame(a, prefs, ui) {
  const view = await createView(prefs, a.houses),
    H = view.terrain.height
  a.runs.forEach(prepare)
  const world = scenery(view, a),
    fx = effects(view, a, prefs)
  const { road, counter, vehicle, hut } = world
  const { show, primary, dismiss, icon } = ui
  let mode = 'walk',
    p = [0, 0],
    yaw = 0,
    camYaw = 0,
    speed = 0,
    tilt = 0,
    edge = 0,
    turn = 0,
    time = 0,
    step = 0,
    charge = 0,
    air = 0,
    vy = 0,
    spin = 0,
    grab = 0
  let run = null,
    ride = null,
    area = a.areas[0],
    localHut,
    destination,
    selectedLift,
    selection = [],
    meal = '',
    dish = 0,
    bites = 0,
    foodTime = -2
  let routeS = 0,
    driveDir = 1,
    offset = 0,
    fr = false,
    pass = false,
    money = 150,
    score = 0
  let interact = '',
    viewOffset = 0,
    lookUp = 0,
    lastSpeech = -100,
    keys = new Set(),
    pendingJump = false,
    free = false
  let popupTimer,
    nextHUD = 0,
    drag = null,
    routeClock = 0,
    branch = null
  let crossSlope = 0,
    chosen = null
  const pos = () => ({ p, rot: yaw, route: mode === 'ride' && !free ? run : null, s: routeS })
  function toast(text) {
    clearTimeout(popupTimer)
    $('#toast').innerHTML = text
    $('#toast').classList.add('show')
    popupTimer = setTimeout(() => $('#toast').classList.remove('show'), 3450)
  }
  function say(key, dialog = false) {
    const line = sound.speak(key, fr, prefs.voices === 'On')
    lastSpeech = time
    const caption = subtitles[key]
    const speech = `<b lang="${fr ? 'fr' : 'it'}">“${line}”</b><small>${Array.isArray(caption) ? caption[+fr] : caption}</small>`
    if (!dialog) toast(speech)
    return '<p>' + speech + '</p>'
  }
  const down = (...ids) => ids.some((id) => keys.has(id))
  function clear() {
    keys.clear()
    charge = 0
    pendingJump = false
    drag = null
  }
  function reset(next, q, r) {
    clear()
    mode = next
    p = q
    yaw = camYaw = r
    speed = tilt = turn = edge = spin = air = vy = grab = offset = viewOffset = lookUp = 0
    free = false
    ride = null
    run = null
    branch = null
    chosen = null
    nextHUD = 0
    interact = ''
    fr = france(a, q)
    routeClock = 0
    crossSlope = 0
    $('#toast').classList.remove('show')
    hudKeys()
  }
  function hudKeys() {
    const def = {
      walk: [
        ['WASD', 'Move'],
        ['E', 'Interact'],
        ['L', 'Lifts'],
        ['C', 'Car'],
        ['F', 'Ride'],
      ],
      ride: [
        ['A D', 'Carve'],
        ['S', 'Brake'],
        ['Space', 'Jump'],
        ['Q E', 'Grab'],
        ['F', 'Walk'],
        ['R', 'Reset'],
      ],
      lift: [
        ['Drag', 'Look around'],
        ['W', 'Fast forward'],
        ['E', 'Skip ride'],
      ],
      drive: [
        ['W', 'Accelerate'],
        ['A D', 'Steer'],
        ['S', 'Brake'],
        ['E', 'Skip drive'],
      ],
      meal: [
        ['E', 'Eat'],
        ['F', 'Leave table'],
      ],
    }[mode]
    $('#shortcuts').innerHTML = def.map(([k, v]) => `<span><kbd>${k}</kbd>${v}</span>`).join('')
    const buttons = {
      walk: ['a', 'w', 's', 'd', 'l', 'c', 'f'],
      ride: ['a', 'w', 's', 'd', ' ', 'q', 'e', 'f', 'r'],
      drive: ['a', 'w', 's', 'd'],
      lift: ['w'],
      meal: ['f'],
    }[mode]
    const names = {
      a: '◀',
      d: '▶',
      w: mode === 'lift' ? 'Fast' : '▲',
      s: '▼',
      l: 'Lifts',
      c: 'Car',
      f: mode === 'walk' ? 'Ride' : 'Walk',
      ' ': 'Jump',
      r: 'Reset',
      q: 'Indy',
      e: 'Melon',
    }
    $('#touch').innerHTML = buttons.map((k) => `<button data-key="${k}">${names[k]}</button>`).join('')
  }
  function setArea(ar) {
    area = ar
    const angle = ar === a.areas[0] ? -1.83 : bearing(ar.p, closest(a.lifts, ar.p, (l) => l.p[0]).p[0])
    world.base(ar.p, angle, france(a, ar.p))
    return angle
  }
  function visit(ar) {
    const r = setArea(ar)
    reset('walk', ar.p, r)
    if (ar === a.areas[0] || ar === a.areas[8]) say('welcome')
    else say('hello')
  }
  function tickets(dest) {
    destination = dest
    show(
      'tickets',
      'Day pass',
      `<span class="sub">${fr ? 'Montgenèvre · France' : safe(area.name) + ' · Italy'} · Ticket office</span>` +
        say('tickets', true) +
        `<div class="pass"><div class="sub">Via Lattea · International</div><h3>All lifts</h3><div>Italy & France <b>€65</b></div></div>
    <p>Wallet · €${money} in game</p>` +
        primary('Buy day pass · €65', 'purchase'),
    )
  }
  function liftList() {
    if (!pass) return tickets('liftList')
    selection = [...a.lifts].sort((l, k) => distance(p, l.p[0]) - distance(p, k.p[0])).slice(0, 12)
    show(
      'lifts',
      'Choose a lift',
      '<div class="sub">Nearest stations · Day pass active</div><div class="choices">' +
        options(
          selection,
          'board',
          (l) => l.name,
          (l) => pretty(l.type) + ' · ' + Math.round(distance(p, l.p[0])) + ' m away · ' + l.h + ' m',
        ) +
        '</div>',
    )
  }
  function board(l) {
    selectedLift = l
    if (!pass) return tickets('board')
    dismiss()
    reset('lift', l.p[0], bearing(l.p[0], l.p.at(-1)))
    ride = { l, s: 0 }
    say('lift')
  }
  function runsNear(q) {
    const candidates = nearRoutes(a.runs, q, 1000).filter((r) => r.line.len - r.s > 22)
    return candidates.sort(
      (r, s) => r.d + (r.line.name === 'Link' ? 190 : 0) - (s.d + (s.line.name === 'Link' ? 190 : 0)),
    )
  }
  function summit() {
    const l = ride.l,
      q = l.p.at(-1)
    reset('walk', q, bearing(q, l.p[0]))
    selection = runsNear(p).slice(0, 9)
    const nearestHut = closest(a.huts, p)
    show(
      'summit',
      safe(l.name),
      `<span class="sub">${l.h} m · Choose a descent</span><div class="choices">` +
        options(
          selection,
          'descend',
          (r) => routeName(r.line),
          (r) =>
            grades[r.line.diff] +
            ' · ' +
            Math.round(r.line.len - r.s) +
            ' m · ' +
            Math.round(r.d) +
            ' m away',
        ) +
        '</div>' +
        `<button class="plain" data-act="travel:huts${a.huts.indexOf(nearestHut)}">${icon('utensils')} ${safe(nearestHut.name)} · ${Math.round(distance(p, nearestHut.p))} m</button>` +
        primary('Explore summit', 'close'),
    )
  }
  function routeName(line) {
    return /^\d/.test(line.name)
      ? 'Piste ' + line.name
      : line.name === 'Link'
        ? 'Connecting trail'
        : line.name
  }
  function startRun(r, s = 0, q = null) {
    if (!pass) return tickets('runs' + a.runs.indexOf(r))
    // Lift and trail ways can share the same station node.
    if (!q && s < 10 && r.len > 30 && a.lifts.some((l) => distance(l.p.at(-1), at(r, s)) < 9))
      s = Math.min(20, r.len * 0.25)
    const loc = q || at(r, s)
    reset('ride', loc, bearing(at(r, Math.max(0, s - 1)), at(r, s + 12)))
    run = r
    routeS = s
    speed = 4
    toast(safe(routeName(run)) + ' · ' + grades[run.diff])
  }
  function drive() {
    driveDir = distance(p, road.p[0]) < distance(p, road.p.at(-1)) ? 1 : -1
    routeS = driveDir === 1 ? 11 : road.len - 11
    reset('drive', at(road, routeS), bearing(at(road, routeS), at(road, routeS + driveDir * 10)))
    speed = 10
    offset = -1.85
    toast(
      (driveDir === 1 ? 'Montgenèvre' : 'Sestriere') +
        ' · ' +
        (road.len / 1000).toFixed(1) +
        ' km<small>Follow the road through Cesana and Claviere</small>',
    )
  }
  function arrive() {
    visit(a.areas[driveDir === 1 ? 8 : 0])
  }
  function placeHut(h) {
    localHut = h
    let r = 0,
      d = Infinity
    for (let j = 0; j < 12; j++) {
      const angle = (j * Math.PI) / 6
      const test = Math.abs(H(...point(h.p, angle, 6)) - H(...h.p))
      if (test < d) {
        d = test
        r = angle
      }
    }
    world.locate(hut, h.p, r, 0)
    for (let i = 0; i < 12; i++) {
      const q = point(h.p, (i * Math.PI) / 6, 6.38)
      hut.position.y = Math.max(hut.position.y, H(...q) + 0.12)
    }
  }
  function restaurant(h) {
    placeHut(h)
    const r = hut.rotation.y
    reset('walk', point(h.p, r, 3.25), r + Math.PI)
    selectedLift = null
    const menu = cafes[+fr]
    show(
      'cafe',
      safe(h.name),
      say('hut', true) +
        `<span class="sub">Terrace · Wallet €${money}</span>` +
        options(
          menu,
          'order',
          (d) => d[0],
          (d) => '€' + d[1] + ' · Sit at a table',
        ) +
        '<p><small>Menu and prices are fictional.</small></p>',
    )
  }
  function order(i) {
    const [name, price] = cafes[+fr][i]
    if (money - price < (pass ? 0 : 65)) {
      $('#panel p:last-child').textContent = pass ? 'Your wallet is empty.' : 'Keep €65 for the lift pass.'
      return
    }
    money -= price
    meal = name
    dish = i === 2 ? 3 : i === 1 && fr ? 2 : i
    bites = 3
    dismiss()
    reset('meal', point(localHut.p, hut.rotation.y, 0.85), hut.rotation.y + Math.PI)
    say('food')
  }
  function leaveTable() {
    reset('walk', point(localHut.p, hut.rotation.y, 4), hut.rotation.y)
  }
  function go(dest) {
    dismiss()
    if (dest === 'home') return visit(a.areas[0])
    const [, key, n] = dest.match(/(\D+)(\d+)/)
    const item = a[key][n]
    setArea(key === 'areas' ? item : a.areas[item.area])
    if (key === 'areas') visit(item)
    if (key === 'huts') restaurant(item)
    if (key === 'lifts' || key === 'runs') {
      if (!pass) {
        visit(area)
        tickets(dest)
        return
      }
      if (key === 'lifts') board(item)
      else startRun(item)
    }
  }
  function action(name, v) {
    switch (name) {
      case 'newday':
        money = 150
        pass = false
        score = 0
        dismiss()
        visit(a.areas[0])
        break
      case 'purchase':
        if (!pass) {
          money -= 65
          pass = true
        }
        dismiss()
        sound.click(940)
        if (destination === 'liftList') liftList()
        else if (destination === 'board') board(selectedLift)
        else if (destination) go(destination)
        else toast('Pass active · Italy & France')
        break
      case 'board':
        board(selection[+v])
        break
      case 'descend': {
        const r = selection[+v]
        dismiss()
        startRun(r.line, r.s)
        break
      }
      case 'order':
        order(+v)
        break
      case 'interact':
        use()
        break
      case 'branch':
        switchRun()
        break
    }
  }
  function use() {
    switch (interact) {
      case 'pass':
        tickets('liftList')
        break
      case 'lift':
        liftList()
        break
      case 'skip':
        summit()
        break
      case 'drive':
        arrive()
        break
      case 'hut':
        restaurant(localHut)
        break
      case 'eat':
        if (bites > 0 && time - foodTime > 0.65) {
          foodTime = time
          bites--
          if (!bites) {
            score += 100
            toast('Enjoyed ' + safe(meal) + ' · +100 pts')
          }
          nextHUD = 0
        }
        break
      case 'leave':
        leaveTable()
        break
      case 'car':
        drive()
        break
      case 'runs': {
        selection = runsNear(p).slice(0, 10)
        show(
          'runs',
          'Nearby pistes',
          options(
            selection,
            'descend',
            (r) => routeName(r.line),
            (r) => grades[r.line.diff] + ' · ' + Math.round(r.d) + ' m away',
          ),
        )
        break
      }
    }
  }
  function switchRun() {
    if (!branch) return
    chosen = chosen ? null : branch
    nextHUD = 0
  }
  function follow(link) {
    run = link.line
    routeS = link.entry
    free = false
    branch = null
    chosen = null
    routeClock = time + 0.8
    yaw = bearing(at(run, routeS), at(run, routeS + 14))
    toast(safe(routeName(run)))
  }
  function press(k) {
    if (ui.paused()) return
    keys.add(k)
    if (k === 'e' && !air) use()
    if (k === 'l' && mode === 'walk') liftList()
    if (k === 'c' && mode === 'walk') drive()
    if (k === 'f') {
      if (mode === 'ride') reset('walk', p, yaw)
      else if (mode === 'meal') leaveTable()
      else if (mode === 'walk') {
        reset('ride', p, yaw)
        free = true
        run = runsNear(p)[0]?.line || a.runs[0]
        routeS = nearest(run, p).s
      }
    }
    if (mode === 'ride') {
      if (k === 'r') startRun(run, Math.max(0, routeS - 4))
      if (k === ' ' && !air) charge = 0.01
      if (!air && (k === 'arrowleft' || k === 'arrowright') && branch) {
        keys.delete(k)
        switchRun()
      }
    }
  }
  function release(k) {
    keys.delete(k)
    if (k === ' ' && charge > 0) pendingJump = true
  }
  addEventListener('keydown', (e) => {
    if (ui.paused() || e.repeat) return
    if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowRight', 'ArrowLeft'].includes(e.key)) e.preventDefault()
    press(e.key.toLowerCase())
  })
  addEventListener('keyup', (e) => release(e.key.toLowerCase()))
  addEventListener('blur', clear)
  $('#touch').addEventListener('click', (e) => {
    const k = e.target.dataset.key
    if (['l', 'c', 'f', 'r'].includes(k)) {
      press(k)
      release(k)
    }
  })
  addEventListener('pointerdown', (e) => {
    if (ui.paused()) return
    const k = e.target.dataset.key
    if (k && !['l', 'c', 'f', 'r'].includes(k)) {
      e.target.setPointerCapture(e.pointerId)
      press(k)
    } else if (!e.target.closest('button')) drag = [e.clientX, e.clientY, viewOffset, lookUp, e.pointerId]
  })
  addEventListener('pointermove', (e) => {
    if (drag && drag[4] === e.pointerId) {
      viewOffset = drag[2] + (e.clientX - drag[0]) * 0.006
      lookUp = clamp(drag[3] + (e.clientY - drag[1]) * 0.004, -0.45, 0.35)
    }
  })
  for (const key of ['pointerup', 'pointercancel'])
    addEventListener(key, (e) => {
      if (e.target.dataset?.key) release(e.target.dataset.key)
      if (drag?.[4] === e.pointerId) drag = null
    })
  function contacts() {
    const box = (obj, w, d) => [obj.position.x, obj.position.z, w, d, obj.rotation.y]
    const booth = box(counter, 4.1, 3.06),
      car = box(vehicle, 2.07, 4.4)
    const depth = avoid(p, world.solids, view.trunks, [booth, car])
    for (const [x, z] of a.towers) slideTree(p, [x, z, 13.35])
    if (depth > 0.035) speed *= 0.48
  }
  function advance(dt) {
    const left = +down('a', 'arrowleft') - down('d', 'arrowright'),
      push = down('w', 'arrowup'),
      brake = down('s', 'arrowdown')
    turn = mix(turn, left, 1 - Math.exp(-dt * 9))
    if (mode === 'walk') {
      yaw += turn * 2.04 * dt
      speed = mix(speed, (+push - brake) * 4.7, dt * 8)
      p = point(p, yaw, speed * dt)
      step += speed * dt * 2.4
      contacts()
    } else if (mode === 'drive') {
      speed = clamp(speed + (push ? 12 : brake ? -24 : 0) * dt, 0, 42)
      const bend = wrap(bearing(at(road, routeS + driveDir * 7), at(road, routeS + driveDir * 25)) - yaw)
      speed = mix(speed, Math.min(speed, Math.max(8, 42 - 31 * Math.abs(bend))), dt * 4)
      routeS = clamp(routeS + speed * dt * driveDir, 0, road.len)
      if ((routeS === road.len && driveDir > 0) || (routeS === 0 && driveDir < 0)) return arrive()
      offset = clamp(offset + turn * dt * 4, -2.9, 2.9)
      const r = bearing(at(road, routeS - 3 * driveDir), at(road, routeS + 7 * driveDir))
      yaw += wrap(r - yaw) * dt * 9
      p = point(at(road, routeS), yaw + Math.PI / 2, offset)
      vehicle.position.set(p[0], H(...p) + 0.18, p[1])
      const facing = yaw + turn * 0.06
      const slope = (angle) => Math.atan2(H(...point(p, angle, 1)) - H(...point(p, angle, -1)), 2)
      vehicle.rotation.set(-slope(facing), facing, slope(facing + Math.PI / 2), 'YXZ')
    } else if (mode === 'lift') {
      speed = push ? 78 : ride.l.carpet ? 2 : ride.l.surface ? 4 : Math.max(6, ride.l.len / 95)
      ride.s += dt * speed
      if (ride.s >= ride.l.len) return summit()
      const q = world.cable(ride.l, ride.s)
      p = [q.x, q.z]
      yaw = q.yaw
    } else if (mode === 'ride') {
      const n = nearest(run, p)
      if (!free) routeS = n.s
      if (chosen && n.s >= chosen.exit - 1.2 && n.d < 14 && !air) {
        follow(chosen)
        return
      }
      if (!air) {
        yaw += turn * dt * (speed < 3 ? 2.4 : 1.32)
        if (!free && n.d > run.width * 0.66) {
          free = true
          chosen = branch = null
        }
        if (!free && !left && run.len - n.s > 3) {
          const target = bearing(p, at(run, n.s + Math.max(10, speed * 1.24)))
          yaw += wrap(target - yaw) * dt * 2.6
        }
        const grade = clamp((H(...p) - H(...point(p, yaw, 4))) / 4, -0.83, 0.9)
        const accel = grade * 9.8 + push * 5.8 - brake * 17 - 0.009 * speed ** 2 - 0.2 - Math.abs(turn) * 0.85
        speed = clamp(speed + accel * dt, 0, 32)
        if (brake && speed < 0.5) speed = 0
        if (charge) charge = clamp(charge + dt, 0, 0.75)
        if (pendingJump) {
          vy = 4.9 + charge * 4
          pendingJump = false
          charge = 0
          air = 0.03
          spin = 0
          grab = 0
        }
      } else {
        air += vy * dt
        vy -= 10.4 * dt
        spin += left * dt * 5.9
        if (down('q')) grab = 1
        else if (down('e')) grab = -1
        if (air <= 0) {
          const degrees = Math.round(Math.abs(spin) / Math.PI) * 180
          const points = 50 + degrees + (grab ? 150 : 0)
          score += points
          sound.land()
          toast(
            (grab ? (grab === 1 ? 'Indy' : 'Melon') : 'Ollie') +
              (degrees ? ' · ' + degrees + '°' : '') +
              ' · +' +
              points,
          )
          air = spin = grab = 0
        }
      }
      edge = mix(edge, left, dt * 6)
      p = point(p, yaw, speed * dt)
      if (free && !air) contacts()
      if (time > routeClock || (!free && run.len - n.s < 2)) {
        routeClock = time + 0.22
        const routes = nearRoutes(a.runs, p, 32)
        if (
          free &&
          routes[0] &&
          routes[0].d < routes[0].line.width * 0.4 &&
          Math.abs(wrap(bearing(p, at(routes[0].line, routes[0].s + 12)) - yaw)) < 1.1
        ) {
          run = routes[0].line
          free = false
        }
        branch = free ? null : chosen || nextFork(a.runs, run, routeS, Math.max(42, speed * 3.5))
        if (!air && !free && n.line === run && run.len - n.s < 3) {
          const continuations = run.links
            .filter(([d]) => Math.abs(run.len - d) < 4)
            .map(([, i, entry]) => ({ line: a.runs[i], entry }))
          const cost = (link) =>
            Math.abs(wrap(bearing(at(link.line, link.entry), at(link.line, link.entry + 12)) - yaw)) +
            (link.line.name === run.name ? 0 : link.line.name === 'Link' ? 0.63 : 0.31)
          continuations.sort((a, b) => cost(a) - cost(b))
          if (continuations.length && cost(continuations[0]) < 1.87) {
            follow(continuations[0])
            return
          }
          const next = routes.find(
            (r) =>
              r.line !== run &&
              r.s < r.line.len - 15 &&
              r.d < 14 &&
              Math.abs(wrap(bearing(p, at(r.line, r.s + 14)) - yaw)) < 1.6,
          )
          if (next) {
            run = next.line
            routeS = next.s
            branch = null
            toast(safe(routeName(run)))
          } else {
            score += 250
            reset('walk', p, yaw)
            toast('Run complete · +250')
            return
          }
        }
      }
    }
    if (p[0] < -17300 || p[0] > 5300 || p[1] < -9500 || p[1] > 9400) {
      visit(area)
      toast('Returned to base')
      return
    }
    if (france(a, p) !== fr) {
      fr = !fr
      say(fr ? 'welcome' : 'hello')
    }
    if (!drag && mode !== 'meal') {
      viewOffset *= Math.exp(-dt * 3)
      lookUp *= Math.exp(-dt * 3)
    }
    let cameraHeading = yaw
    if (mode === 'ride' && !free && prefs.camera !== 'First person' && run.len - routeS > 4) {
      const next = at(run, routeS + clamp(speed * 2.15, 20, 57))
      const corner = clamp(wrap(bearing(p, next) - yaw), -0.88, 0.88)
      cameraHeading += corner * (0.72 - Math.abs(turn) * 0.48)
    }
    camYaw += wrap(cameraHeading - camYaw) * (1 - Math.exp(-dt * (mode === 'drive' ? 4 : 7)))
  }
  function hud() {
    const walking = mode === 'walk',
      riding = mode === 'ride',
      near = closest(a.areas, p),
      cafe = closest(a.huts, p)
    const d = distance(cafe.p, p),
      station = closest(a.lifts, p, (l) => l.p[0]),
      liftDistance = distance(station.p[0], p)
    if (cafe !== localHut && d < 250) placeHut(cafe)
    if (walking && area !== near && distance(near.p, p) < 55) setArea(near)
    const nearTown = distance(p, near.p) < 105
    const title =
      mode === 'drive'
        ? driveDir === 1
          ? 'To Montgenèvre'
          : 'To Sestriere'
        : mode === 'meal'
          ? localHut.name
          : mode === 'lift'
            ? ride.l.name
            : riding
              ? free
                ? 'Off piste'
                : routeName(run)
              : near.name
    const h = nearTown && walking ? near.h : Math.round(H(...p))
    $('#place').innerHTML =
      `<div class="mini">${fr ? 'France' : 'Italy'} · ${h.toLocaleString('en-US')} m</div><h3>${safe(title)}</h3><div class="balance">${pass ? 'Day pass' : 'No pass'} · €${money} · ${score} pts</div>`
    let prompt = '',
      sub = ''
    interact = ''
    if (walking || riding) {
      const boothDist = Math.hypot(p[0] - counter.position.x, p[1] - counter.position.z)
      const carDist = Math.hypot(p[0] - vehicle.position.x, p[1] - vehicle.position.z)
      if (walking && carDist < 3.6) {
        interact = 'car'
        prompt = 'Get in car'
      } else if (walking && boothDist < 10 && !pass) {
        interact = 'pass'
        prompt = 'Talk to ticket seller'
      } else if (d < 16) {
        interact = 'hut'
        prompt = 'Eat at ' + cafe.name
      } else if (liftDistance < 55 || (walking && nearTown && pass)) {
        interact = 'lift'
        prompt = pass ? 'Choose a lift' : 'Buy a day pass'
      } else if (walking) {
        interact = 'runs'
        prompt = 'Choose a piste'
      }
      if (riding && branch)
        sub = `<button data-act="branch"><kbd>${branch.side === 'left' ? '←' : '→'}</kbd>${chosen ? 'Following' : 'Join'} ${safe(routeName(branch.line))} · ${Math.max(0, Math.round(branch.exit - routeS))} m</button>`
      if (time - lastSpeech > 32 && walking && nearTown) say('hello')
    } else if (mode === 'lift' || mode === 'drive') {
      const lift = mode === 'lift',
        fraction = lift ? ride.s / ride.l.len : driveDir === 1 ? routeS / road.len : 1 - routeS / road.len
      sub = `<progress value="${fraction}" max="1"></progress> ${Math.round(fraction * 100)}%`
      interact = lift ? 'skip' : 'drive'
      prompt = lift ? 'Skip to summit' : 'Skip to arrival'
    } else {
      interact = bites ? 'eat' : 'leave'
      prompt = bites ? 'Enjoy ' + meal + ' · ' + bites : 'Leave table'
    }
    const hint = $('#objective')
    if (hint.firstElementChild?.matches('button') && sub.startsWith('<button')) {
      const current = hint.firstElementChild
      current.firstElementChild.textContent = branch.side === 'left' ? '←' : '→'
      current.lastChild.textContent =
        (chosen ? 'Following ' : 'Join ') +
        routeName(branch.line) +
        ' · ' +
        Math.max(0, Math.round(branch.exit - routeS)) +
        ' m'
    } else hint.innerHTML = sub
    const callout = $('#callout'),
      html = prompt ? `<button data-act="interact"><kbd>E</kbd>${safe(prompt)}</button>` : ''
    if (callout.dataset.content !== html) {
      callout.innerHTML = html
      callout.dataset.content = html
    }
    $('#gauge').innerHTML =
      mode === 'drive' || riding
        ? `<strong>${Math.round(speed * 3.6)}</strong> km/h ${charge ? '<progress value="' + charge + '" max=".75"></progress>' : ''}`
        : ''
    ui.drawRadar(a, pos())
  }
  function render(dt) {
    const walk = mode === 'walk',
      riding = mode === 'ride',
      lift = mode === 'lift',
      car = mode === 'drive',
      sitting = mode === 'meal'
    const h = lift
      ? world.cable(ride.l, ride.s).y
      : sitting
        ? hut.position.y
        : H(...p) + (walk ? 0.025 : 0.084)
    const player = V(p[0], h + air, p[1])
    const slope = (H(...p) - H(...point(p, yaw, 4))) / 4
    tilt = mix(tilt, riding || (lift && ride.l.surface) ? Math.atan(slope) : 0, 1 - Math.exp(-dt * 7))
    const across = (H(...point(p, yaw + Math.PI / 2, 0.9)) - H(...point(p, yaw - Math.PI / 2, 0.9))) / 1.8
    crossSlope = mix(crossSlope, riding && !air ? Math.atan(across) : 0, 1 - Math.exp(-dt * 12))
    let r = camYaw + viewOffset + (sitting ? 1.11 : lift && prefs.camera !== 'First person' ? -2.56 : 0)
    const range =
      (prefs.camera === 'Wide' ? 1.52 : 1) *
      (car
        ? 7.8
        : lift
          ? ride.l.type === 'cable_car'
            ? 9.7
            : ride.l.type === 'gondola'
              ? 7
              : 5.84
          : sitting
            ? 2.58
            : walk
              ? 4.15
              : 3.54)
    const [cx, cz] = point(p, r, -range)
    const y = Math.max(
      H(cx, cz) + 1.32,
      h +
        air * 0.7 +
        (lift ? 1.55 : car ? 3.65 : sitting ? 1.48 : 2.04) +
        (riding ? Math.sin(tilt) * range * 0.83 : 0),
    )
    const cam = V(cx, y, cz),
      aim = V(
        p[0],
        h + air * 0.8 + (sitting ? 1.03 : lift ? 1.46 : car ? 1.71 : riding ? 1.18 : 1.31) + lookUp * range,
        p[1],
      )
    if (riding) {
      const dx = Math.cos(r) * 0.49,
        dz = -Math.sin(r) * 0.49
      aim.x -= dx
      aim.z -= dz
      cam.x -= dx
      cam.z -= dz
    }
    if (prefs.camera === 'First person' && !sitting) {
      const [x, z] = point(p, r, 8)
      const eye =
        lift && !ride.l.surface && ride.l.type !== 'chair_lift'
          ? point(p, yaw, ride.l.type === 'cable_car' ? 2.27 : 1.12)
          : p
      cam.set(eye[0], h + air + (car ? 2.44 : lift ? 1.32 : 1.58), eye[1])
      aim.set(x, cam.y + lookUp * 9 - (riding ? tilt * 8 : lift ? -1.18 : car ? 0.46 : 0.79), z)
    }
    world.update(p, time, ride, mode)
    if (sitting) world.dine(time, bites, dish)
    const teacherDistance = fx(p, yaw, mode, time, speed, edge, air)
    if ((walk || riding) && teacherDistance < 19 && time - lastSpeech > 9) say('school')
    const kind = walk
      ? 'walk'
      : riding || (lift && ride.l.surface)
        ? 'board'
        : sitting || (lift && ride.l.type === 'chair_lift')
          ? 'seat'
          : 'none'
    view.draw(
      player,
      kind,
      aim,
      cam,
      yaw,
      walk ? step : time * 3,
      walk ? Math.abs(speed) * 0.23 : 0.6,
      sitting ? Math.sin(Math.PI * clamp((time - foodTime) / 1.18)) : grab,
      tilt,
      spin,
      crossSlope - edge * 0.105,
      lift,
      edge,
    )
    if (time >= nextHUD) {
      hud()
      nextHUD = time + 0.14
      sound.update(speed, Math.abs(edge), mode, air > 0)
    }
  }
  let last = performance.now()
  function frame(now) {
    const dt = clamp((now - last) * 0.001, 0, 0.12)
    last = now
    requestAnimationFrame(frame)
    if (ui.paused()) return
    time += dt
    for (let t = 0; t < dt; t += 0.016) advance(Math.min(0.016, dt - t))
    render(dt)
  }
  requestAnimationFrame(frame)
  return {
    go,
    action,
    clear,
    position: pos,
    configure: view.configure,
    get backend() {
      return view.backend
    },
  }
}
