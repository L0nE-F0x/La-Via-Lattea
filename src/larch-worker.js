import { paintTree } from './tree-art.js'

self.onmessage = ({ data }) => {
  const art = {},
    buffers = []
  for (const [species, limbs] of Object.entries(data)) {
    const maps = paintTree(species, limbs)
    art[species] = maps
    for (const level of [...maps.near, ...maps.far]) buffers.push(level.data.buffer)
  }
  self.postMessage(art, buffers)
}
