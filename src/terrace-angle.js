import { bearing, wrap } from './routes.js'
import { fallLine } from './motion.js'

// Use exactly the same deck orientation for terrain fitting, walking and
// the offline building survey. The lift and restaurant points are separate.
export function terraceAngle(h, H, approach) {
  if (h.front != null) return h.front
  // The Il Capret pin is in the east wing of Piemonte 001263/edifc/143.
  // Face the forecourt. The uphill-facing layout instead puts the back
  // of the lodge through the chair queue. The 69° heading is estimated.
  if (h.name === 'Il Capret') return (69 * Math.PI) / 180
  const uphill = fallLine(H, h.p, 5).yaw + Math.PI
  if (!approach) return uphill
  return uphill + Math.min(0.91, Math.max(-0.91, wrap(bearing(h.p, approach) - uphill)))
}
