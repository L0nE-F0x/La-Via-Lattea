import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createElevation } from '../src/elevation.js'

function grid(name) {
  const d = gunzipSync(readFileSync(new URL('../public/' + name + '.vl', import.meta.url)))
  return new Uint16Array(d.buffer, d.byteOffset, d.byteLength / 2)
}
export const height = createElevation(grid('height'), grid('detail'))
