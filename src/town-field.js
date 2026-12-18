// A compact, sparse map. All page coordinates are integer metres on the
// same east/south grid as the survey. The first page is always blank.
export function decodeTowns(buffer) {
  const head = new DataView(buffer)
  if (head.getUint32(0) !== 0x54574e32) throw Error('Unknown town survey')
  const size = head.getUint32(4, true)
  const data = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, size)))
  const { width, height, bias, stride, pad, edge } = data
  const first = 8 + size
  const grid = new Uint8Array(buffer, first, edge * edge * 4)
  const samples = new Uint8Array(buffer, first + grid.length)
  const slot = stride + pad * 2
  if (width % slot || height % slot || samples.byteLength !== width * height || !data.districts.length)
    throw Error('Incomplete streets')
  function lookup(x, z, channel) {
    const u = Math.floor(x / stride)
    const v = Math.floor(z / stride)
    if (u + bias[0] < 0 || u + bias[0] >= edge || v + bias[1] < 0 || v + bias[1] >= edge) return 0
    const cell = (u + bias[0] + edge * (v + bias[1])) * 4 + channel
    const i = grid[cell] * slot + pad + Math.floor(x) - u * stride
    const j = grid[cell + 1] * slot + pad + Math.floor(z) - v * stride
    return samples[j * width + i]
  }
  const sample = (x, z) => lookup(x, z, 0)
  const water = (x, z) => lookup(x, z, 2)
  return { ...data, slot, grid, samples, sample, water }
}

async function readTowns() {
  const response = await fetch('./towns/districts.vl?v=42')
  if (!response.ok) throw Error('Missing district map')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  return decodeTowns(await new Response(stream).arrayBuffer())
}

// A pre-ride piste map and the mountain renderer share the same decode.
// A failed offline request may be retried the next time the guide opens.
let pending, current
export function loadTowns() {
  return (pending ??= readTowns()
    .then((data) => (current = data))
    .catch((error) => {
      pending = null
      throw error
    }))
}

export function surveyedDistricts() {
  return current?.districts
}

// Use an opaque key from the compiled survey so a stale guide cannot send
// the rider to a different business after the list has been reordered.
export function visitKey(destination) {
  const token = /^visit([0-8])-([0-9a-f]{12})$/.exec(destination)
  return token && { area: Number(token[1]), key: token[2] }
}
