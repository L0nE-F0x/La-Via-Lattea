import * as T from 'three/webgpu'
import { placement } from './town-kits.js'

// Each continuous run has a single oriented collider. The uprights sit
// on the actual terrain triangles, including the uphill corner posts.
export function courtRuns(district) {
  return (district.fences ?? []).map(([x, z, w, d, a, style]) => ({
    x,
    z,
    w,
    a,
    style,
    box: [x, z, w, d, a],
    panels: null,
  }))
}

const screen = new T.MeshStandardNodeMaterial({
  color: 0x9ccee1,
  roughness: 0.137,
  metalness: 0.16,
  transparent: true,
  opacity: 0.21,
  depthWrite: false,
})

function divide(f, ground) {
  const { x, z, a, w, style } = f
  const n = Math.max(1, Math.round(w / 2.5))
  const width = w / n
  const c = Math.cos(a)
  const s = Math.sin(a)
  const at = (u) => ground(x + u * c, z - u * s)
  const panels = []
  let y = at(-w / 2)
  for (let j = 0; j < n; j++) {
    const u = (j + 0.5) * width - w / 2
    const end = at(u + width / 2)
    const roll = Math.atan2(end - y, width)
    const px = x + c * u,
      pz = z - s * u
    const span = Math.hypot(width, end - y) / 2.5
    const panel = (name) => placement(name, px, (y + end) / 2, pz, a, span, 1, 1, roll)
    panels.push({
      frame: panel(style),
      wire: panel(style + 'Close'),
      glass: style === 'Vetro' && panel('Cristallo'),
    })
    y = end
  }
  return panels
}

export function courtFence(f, props, ground, detail) {
  f.panels ??= divide(f, ground)
  for (const { frame, wire, glass } of f.panels) {
    props.show(frame, 'campi', undefined, detail)
    if (detail) props.show(wire, 'campi', undefined, false)
    if (glass) props.show(glass, 'campi', screen, false)
  }
  if (f.style === 'Poste') {
    props.show(placement('Fari', f.x, ground(f.x, f.z), f.z, f.a + Math.PI), 'campi')
  }
}
