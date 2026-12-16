// Fictional operating day. Lift mechanics run in seconds. The town clock
// runs faster so changes of light and demand are visible in one session.
export const OPEN = 8,
  CLOSE = 16.5
export const operating = (h) => h >= OPEN && h < CLOSE
export function clockText(h) {
  const m = Math.floor(h * 60 + 1e-6) % 1440
  return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')
}
export function demand(h) {
  if (!operating(h)) return 0
  if (h < 8.65 || h >= 16) return 1
  if (h >= 9.5 && h < 11.5) return 5
  if (h >= 14 && h < 15.5) return 4
  if (h < 9.5 || (h >= 12 && h < 13.5)) return 2
  return 3
}
export const activity = (h) => ['Closed', 'Quiet', 'Light', 'Steady', 'Busy', 'Peak'][demand(h)]
export const hours = [
  [7, 'Dawn'],
  [8, 'First lift'],
  [9, 'Morning'],
  [10, 'Morning rush'],
  [12.5, 'Lunch'],
  [14.5, 'Afternoon rush'],
  [16, 'Last runs'],
  [17.25, 'Dusk'],
  [21, 'Night'],
]
export function resortClock(start = 9) {
  let hour = start,
    day = 1,
    seconds = 0,
    drain = 0
  return {
    get hour() {
      return hour
    },
    get day() {
      return day
    },
    get now() {
      return seconds
    },
    get open() {
      return operating(hour)
    },
    restore(d, h) {
      day = d
      hour = h
      drain = seconds = 0
    },
    set(h, reset = false) {
      if (reset) day = 1
      else if (h < hour) day++
      hour = h
      drain = 0
      seconds = 0
    },
    advance(dt, rate, active = false) {
      const prev = operating(hour)
      if (rate > 0) hour += (dt * rate) / 3600
      if (hour >= 24) {
        hour -= 24
        day++
      }
      if (prev && !operating(hour)) drain = 520
      if (operating(hour) || active || drain > 0) seconds += dt
      drain = Math.max(0, drain - dt)
    },
  }
}
