import { clamp } from './math.js'

// Standard Web Gamepad layout. Treat the sticks as circles, so a diagonal
// flick can pitch a jump without losing all the sideways rotation.
function stick(axes, i, dead) {
  const x = axes[i] || 0,
    y = axes[i + 1] || 0
  const length = Math.hypot(x, y)
  const scale = length > dead ? clamp((length - dead) / (1 - dead)) / length : 0
  return [x * scale, y * scale]
}

const buttons = [
  [0, ' '],
  [2, 'r'],
  [3, 'f'],
  [4, 'q'],
  [5, 'e'],
  [9, 'pause'],
]

export function gamepadInput(press, release, env = globalThis.navigator) {
  let controller,
    last = 0,
    unavailable = !env?.getGamepads
  const input = {
    x: 0,
    y: 0,
    lookX: 0,
    lookY: 0,
    brake: 0,
    tuck: false,
    active: false,
    reset() {
      input.x = input.y = input.lookX = input.lookY = input.brake = 0
      input.tuck = input.active = false
    },
    poll(enabled, focused = true) {
      if (unavailable) return
      const previous = controller
      try {
        const pads = env.getGamepads()
        controller = null
        for (const pad of pads) {
          if (pad?.connected && pad.mapping === 'standard') {
            controller = pad
            break
          }
        }
      } catch {
        // An embedded game can be denied access by its host.
        unavailable = true
        controller = null
      }
      input.reset()
      // A removed pad can be replaced in the same poll. Cancel the old
      // charge without turning its disappearance into a takeoff.
      if (previous && (!controller || previous.index !== controller.index || previous.id !== controller.id)) {
        last = 0
        release(null)
      }
      if (!controller) return
      enabled &&= focused
      if (enabled) {
        const { axes, buttons } = controller
        const [x, y] = stick(axes, 0, 0.14)
        const [lookX, lookY] = stick(axes, 2, 0.18)
        input.x = x
        input.y = y
        input.lookX = lookX
        input.lookY = lookY
        input.tuck = buttons[7]?.value > 0.18
        input.brake = buttons[1]?.pressed ? 1 : clamp(((buttons[6]?.value || 0) - 0.09) / 0.91)
        input.active = Boolean(x || y || lookX || lookY || input.tuck || input.brake)
      }
      let bits = 0
      for (const [index, key] of buttons) {
        const bit = 1 << index
        if (controller.buttons[index]?.pressed) bits |= bit
        if (!(bit & (bits ^ last))) continue
        if (bits & bit) {
          if (enabled || (focused && key === 'pause')) {
            input.active = true
            press(key)
          }
        } else if (enabled) release(key)
      }
      last = bits
    },
    pulse(ms) {
      const motor = controller?.vibrationActuator
      if (!motor?.playEffect) return
      try {
        motor
          .playEffect('dual-rumble', {
            duration: ms * 2,
            strongMagnitude: clamp(ms / 65),
            weakMagnitude: clamp(ms / 45),
          })
          ?.catch(() => {})
      } catch {
        // Some controllers expose only trigger rumble.
      }
    },
  }
  return input
}

// Keep menu controls separate from the simulation. Commit on release,
// so starting a race with X can't immediately reset it. Poll only while
// a shortcut menu and a connected standard controller are both present.
const shortcuts = [
  [14, '←'],
  [15, '→'],
  [0, 'A'],
  [2, 'X'],
  [3, 'Y'],
]
export function menuGamepad(getMenu, env = window) {
  let pending, frame, previous
  function poll() {
    frame = 0
    const menu = getMenu()
    let pad
    if (menu) {
      try {
        pad = Array.from(env.navigator.getGamepads()).find((p) => p?.connected && p.mapping === 'standard')
      } catch {
        // The browser may disable gamepads in a frame.
      }
      menu.classList.toggle('pad-ready', Boolean(pad))
    }
    if (!menu || !pad) {
      previous = pending = null
      return
    }
    const focused = env.document.hasFocus()
    const changed = previous?.menu !== menu || previous?.id !== pad.id || previous?.index !== pad.index
    if (changed || !focused) pending = null
    const key = shortcuts.find(([i]) => pad.buttons[i]?.pressed)?.[1]
    if (focused && key && key !== previous?.key && !(changed && menu.open)) pending = key
    if (changed) previous = { menu, id: pad.id, index: pad.index }
    previous.key = key
    if (!key && pending) {
      const shortcut = pending
      pending = null
      menu
        .querySelector('[data-pad="' + shortcut + '"]')
        ?.closest('button')
        ?.click()
    }
    wake()
  }
  function wake() {
    if (!frame) frame = env.requestAnimationFrame(poll)
  }
  env.addEventListener('gamepadconnected', wake)
  wake()
  return wake
}
