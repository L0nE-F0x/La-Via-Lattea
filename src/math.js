export { random } from './random.js'

export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(x, b))
export const mix = (a, b, t) => a + (b - a) * t
