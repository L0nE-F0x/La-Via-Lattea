import { addDays, estimate, passShop, stayOf, stays, gateways } from './holiday.js'

// RFC 5545 uses an exclusive all-day end and folds content lines at 75 octets.
// The export stays local. There are no attendees, invitations or bookings.
function fold(line) {
  const bytes = new TextEncoder()
  let size = 0,
    output = ''
  for (const c of line) {
    const n = bytes.encode(c).length
    if (size + n > 75) {
      output += '\r\n '
      size = 1
    }
    size += n
    output += c
  }
  return output
}
export function calendar(plan, now = new Date()) {
  const { date, days } = plan
  const iso = (s) => s.replaceAll('-', '')
  const text = [
    'Draft itinerary. All prices are game estimates for one rider. Nothing has been booked.',
    (plan.base ?? 'Sestriere') + ' · ' + stays[stayOf(plan)] + ' · ' + gateways[plan.arrival ?? 'direct'],
    ...Object.entries(estimate(plan).lines)
      .filter(([, cost]) => cost)
      .map(([id, cost]) => `${id === 'hotel' ? stays[stayOf(plan)] : id} EUR ${cost}`),
    'Estimated total EUR ' + estimate(plan).total,
    plan.pass && 'Vialattea ski passes · ' + passShop,
    plan.rental && 'Surf Shoppe · Via Pinerolo 14/D · https://surfshoppe.com/',
    plan.lesson &&
      'Preskige · Piazza Fraiteve 5/P · Lessons meet at Cit Roc · https://preskige.com/contacts/',
    'Check current lifts and pistes · https://www.vialattea.it/en/slopes-and-facilities/',
    'Check availability and book · https://www.vialattea.it/en/marketplace/',
  ]
    .filter(Boolean)
    .join('\\n')
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Via Lattea Game//Trip planner//EN',
    'BEGIN:VEVENT',
    `UID:${date}-${days}@la-via-lattea.netlify.app`,
    'DTSTAMP:' + now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
    'DTSTART;VALUE=DATE:' + iso(date),
    'DTEND;VALUE=DATE:' + iso(addDays(date, days)),
    'SUMMARY:' + (plan.base ?? 'Sestriere') + ' · Draft ski trip',
    'STATUS:TENTATIVE',
    'TRANSP:TRANSPARENT',
    'DESCRIPTION:' + text,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')
}
export function downloadPlan(plan) {
  const url = URL.createObjectURL(new Blob([calendar(plan)], { type: 'text/calendar;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = (plan.base ?? 'Sestriere') + '-' + plan.date + '.ics'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
