import { bearing, wrap } from './routes.js'
import { fallLine } from './motion.js'

// Use exactly the same deck orientation for terrain fitting, walking and
// the offline building survey. The lift and restaurant points are separate.
export function terraceAngle(h, H, approach) {
  if (h.front != null) return h.front
  // If the survey is unavailable, the old mobile lodge still needs
  // to face the forecourt to leave the chair queue open. A loaded
  // survey attaches the deck directly to the south wall instead.
  if (h.name === 'Il Capret') return (69 * Math.PI) / 180
  const uphill = fallLine(H, h.p, 5).yaw + Math.PI
  if (!approach) return uphill
  return uphill + Math.min(0.91, Math.max(-0.91, wrap(bearing(h.p, approach) - uphill)))
}
