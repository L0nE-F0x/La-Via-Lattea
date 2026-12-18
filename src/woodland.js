// Grid from scripts/towns/woodland.py. The individual planted trunks are
// estimates. A stand can be classified only where the forest survey says so.
const width = 2688,
  rows = 2400
export const woodlandBytes = width * rows

export function decodeWoodland(buffer) {
  if (buffer.byteLength !== woodlandBytes) throw Error('Incomplete stand survey')
  const data = new Uint8Array(buffer)
  return (x, z) => {
    const i = Math.floor((x + 15000) / 8)
    const j = Math.floor((z + 9600) / 8)
    return i < 0 || i >= width || j < 0 || j >= rows ? -1 : data[i + j * width]
  }
}

// Retain the ski and structure exclusions, including across the edge of a
// clearing. Match distant shadows to the same crown cover as nearby trees.
export function crownShade(mask, stand) {
  if (mask >= 2) return 0
  if (stand < 0) return mask
  return ((stand & 7) / 7) * Math.min(1, 0.45 + ((stand >> 3) & 7) * 0.16)
}
