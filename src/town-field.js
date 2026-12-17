// A compact, sparse map. All page coordinates are integer metres on the
// same east/south grid as the survey. The first page is always blank.
export function decodeTowns(buffer) {
  const head = new DataView(buffer)
  if (head.getUint32(0) !== 0x54574e31) throw Error('Unknown town survey')
  const size = head.getUint32(4, true)
  const data = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, size)))
  const { width, height, bias, stride, pad } = data
  const first = 8 + size
  const grid = new Uint8Array(buffer, first, 256 * 256 * 2)
  const samples = new Uint8Array(buffer, first + grid.length)
  const slot = stride + pad * 2
  if (width % slot || height % slot || samples.byteLength !== width * height || !data.districts.length)
    throw Error('Incomplete streets')
  function sample(x, z) {
    const u = Math.floor(x / stride)
    const v = Math.floor(z / stride)
    if (u + bias[0] < 0 || u + bias[0] > 255 || v + bias[1] < 0 || v + bias[1] > 255) return 0
    const cell = (u + bias[0] + 256 * (v + bias[1])) * 2
    const i = grid[cell] * slot + pad + Math.floor(x) - u * stride
    const j = grid[cell + 1] * slot + pad + Math.floor(z) - v * stride
    return samples[j * width + i]
  }
  return { ...data, slot, grid, samples, sample }
}

export async function loadTowns() {
  const response = await fetch('./towns/districts.vl')
  if (!response.ok) throw Error('Missing district map')
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'))
  return decodeTowns(await new Response(stream).arrayBuffer())
}
