import { computeAlpineRelief } from './alpine-relief.js'
import { decodeElevationBuffers } from './elevation.js'

// Off-main-thread worker for heavy pure-math startup tables (skyline relief & DEM decode).
self.onmessage = (event) => {
  const msg = event.data
  if (!msg || typeof msg !== 'object') return
  if (msg.type === 'relief') {
    const { height, data } = computeAlpineRelief()
    self.postMessage({ type: 'relief', height, data }, [height.buffer, data.buffer])
  } else if (msg.type === 'elevation' && msg.grid && msg.fine) {
    const grid = new Uint16Array(msg.grid)
    const fine = new Uint16Array(msg.fine)
    decodeElevationBuffers(grid, fine)
    self.postMessage({ type: 'elevation', grid: grid.buffer, fine: fine.buffer }, [grid.buffer, fine.buffer])
  }
}
