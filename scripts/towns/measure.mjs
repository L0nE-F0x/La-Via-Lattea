// Binary in/out keeps the aerial and gameplay probes on the game's actual
// smoothed surface, including the cuts beside the SP23 pass road.
import { readFileSync, writeFileSync } from 'node:fs'
import { height } from '../height.mjs'
import { mountainRoad } from '../../src/road.js'
const a = JSON.parse(readFileSync(new URL('../../public/atlas.json', import.meta.url)))
const ground = mountainRoad(a.road, height).terrain
const input = readFileSync(0)
const samples = new Float64Array(input.buffer, input.byteOffset, input.byteLength / 8)
const h = new Float32Array(samples.length / 2)
for (let i = 0; i < h.length; i++) h[i] = ground(samples[i * 2], samples[i * 2 + 1])
writeFileSync(1, h)
