import assert from 'node:assert/strict'
import test from 'node:test'
import { gamepadInput, menuGamepad } from '../src/gamepad.js'

function fixture() {
  const pad = {
    id: 'test pad',
    index: 2,
    mapping: 'standard',
    connected: true,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  }
  const events = []
  const env = { getGamepads: () => [null, { mapping: '', connected: true }, pad] }
  const input = gamepadInput(
    (k) => events.push(['down', k]),
    (k) => events.push(['up', k]),
    env,
  )
  return { pad, input, events, env }
}

test('both sticks ignore drift and retain direction at diagonal limits', () => {
  const { pad, input } = fixture()
  pad.axes = [0.08, -0.08, -0.09, 0.11]
  pad.buttons[6].value = 0.06
  input.poll(true)
  assert.equal(input.active, false)
  pad.axes = [1, -1, -1, 0.5]
  input.poll(true)
  assert(Math.abs(Math.hypot(input.x, input.y) - 1) < 1e-6)
  assert.equal(input.x, -input.y)
  assert.equal(input.lookX, -2 * input.lookY)
  assert.equal(input.active, true)
  input.poll(false)
  assert.equal(input.active, false)
  assert.equal(input.lookX, 0)
})

test('trigger travel feathers the brake, the face button stops fully and the right trigger tucks', () => {
  const { pad, input } = fixture()
  pad.buttons[6].value = 0.545
  pad.buttons[7].value = 0.38
  input.poll(true)
  assert(Math.abs(input.brake - 0.5) < 1e-6)
  assert.equal(input.tuck, true)
  pad.buttons[1].pressed = true
  input.poll(true)
  assert.equal(input.brake, 1)
  pad.connected = false
  input.poll(true)
  assert.equal(input.brake, 0)
  assert.equal(input.tuck, false)
})

test('hold and release jump once, discard a charge on unplug and reset even for stick-only use', () => {
  const { pad, input, events } = fixture()
  pad.buttons[0].pressed = true
  input.poll(true)
  input.poll(true)
  pad.buttons[0].pressed = false
  input.poll(true)
  assert.deepEqual(events.splice(0), [
    ['down', ' '],
    ['up', ' '],
  ])
  pad.buttons[0].pressed = true
  input.poll(true)
  pad.connected = false
  input.poll(true)
  input.poll(true)
  assert.deepEqual(events.splice(0), [
    ['down', ' '],
    ['up', null],
  ])
  pad.buttons[0].pressed = false
  pad.connected = true
  pad.axes[0] = 0.7
  input.poll(true)
  assert(input.active)
  pad.connected = false
  input.poll(true)
  assert.deepEqual(events, [['up', null]])
  assert.equal(input.active, false)
})

test('menu works on pause but never in a background tab or from a stale press', () => {
  const { pad, input, events } = fixture()
  pad.buttons[9].pressed = true
  input.poll(true, false)
  input.poll(true, true)
  assert.deepEqual(events, [])
  pad.buttons[9].pressed = false
  input.poll(false)
  pad.buttons[9].pressed = true
  pad.buttons[4].pressed = true
  input.poll(false)
  input.poll(true)
  assert.deepEqual(events, [['down', 'pause']])
})

test('browsers can withhold access to gamepads or rumble without breaking movement', () => {
  const { pad, input, events, env } = fixture()
  pad.axes[0] = 0.85
  pad.vibrationActuator = {
    playEffect() {
      throw Error('unsupported')
    },
  }
  input.poll(true)
  input.pulse(30)
  assert(input.active)
  let calls = 0
  env.getGamepads = () => {
    calls++
    throw Error('blocked')
  }
  input.poll(true)
  input.poll(true)
  assert.equal(calls, 1)
  assert.equal(input.active, false)
  assert.deepEqual(events, [['up', null]])
  gamepadInput(null, null, {}).poll(true)
})

test('title and pause act once on release and lose pending presses on blur or disconnect', () => {
  const { pad, env } = fixture()
  const actions = []
  let frame,
    focus = true
  const screen = (open) => ({
    open,
    classList: { toggle() {} },
    querySelector(name) {
      return { closest: () => ({ click: () => actions.push(name) }) }
    },
  })
  let menu = screen(false)
  const wake = menuGamepad(() => menu, {
    document: { hasFocus: () => focus },
    navigator: env,
    requestAnimationFrame(fn) {
      frame = fn
      return 1
    },
    addEventListener() {},
  })
  const press = (n, down) => {
    pad.buttons[n].pressed = down
    const draw = frame
    frame = null
    draw()
  }
  press(15, true)
  press(15, true)
  assert.equal(actions.length, 0)
  press(15, false)
  press(2, true)
  press(2, false)
  assert.deepEqual(actions.splice(0), ['[data-pad="→"]', '[data-pad="X"]'])
  press(0, true)
  focus = false
  press(0, false)
  focus = true
  press(2, true)
  menu = screen(true)
  press(2, true)
  press(2, false)
  assert.equal(actions.length, 0)
  press(0, true)
  press(0, false)
  assert.deepEqual(actions.splice(0), ['[data-pad="A"]'])
  press(3, true)
  pad.connected = false
  press(3, false)
  assert.equal(frame, null)
  pad.connected = true
  wake()
  press(3, false)
  assert.equal(actions.length, 0)
  menu = null
  frame()
})
