// One fixed resort point. Request on demand only, with the browser's Origin
// and HTTP cache. Never infer lift operations or avalanche risk from a model.
import { localDate } from './holiday.js'
export const endpoint =
  'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=44.9563&lon=6.8807&altitude=2035'
const fresh = (date, now) => date <= now + 600000 && now - date < 12 * 3600000
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hourCycle: 'h23' })
const sky = (code) => {
  if (!code || typeof code !== 'string') return '—'
  const name = code.split('_')[0]
  if (name.includes('thunder')) return 'Thunder'
  if (name.includes('snow')) return name.includes('showers') ? 'Snow showers' : 'Snow'
  if (name.includes('sleet')) return 'Sleet'
  if (name.includes('rain')) return 'Rain'
  return (
    { clearsky: 'Clear', fair: 'Fair', partlycloudy: 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog' }[name] ??
    '—'
  )
}
export function outlook(data, now = Date.now()) {
  const updated = Date.parse(data?.properties?.meta?.updated_at)
  if (!fresh(updated, now)) return null
  const days = new Map()
  for (const row of data.properties.timeseries) {
    const date = new Date(row.time)
    if (!Number.isFinite(+date) || +date < now || +date - now > 7 * 86400000) continue
    const at = localDate(date),
      hour = Number(clock.format(date))
    const { air_temperature: t, wind_speed: w } = row.data?.instant?.details ?? {}
    if (!Number.isFinite(t) || !Number.isFinite(w) || w < 0) continue
    const summary = row.data.next_1_hours?.summary ?? row.data.next_6_hours?.summary
    if (!days.has(at) || Math.abs(hour - 12) < Math.abs(days.get(at).hour - 12)) {
      days.set(at, { at, hour, t: Math.round(t), wind: Math.round(w * 3.6), sky: sky(summary?.symbol_code) })
    }
  }
  return days.size ? { updated, days: [...days.values()].slice(0, 5) } : null
}
let current
export function forecast(env = globalThis, now = Date.now()) {
  if (current && current.until > now) return current.pending
  current = { until: now + 60000, pending: load(env, now) }
  return current.pending
}
async function load(env, now) {
  const key = 'viaResortForecast.v1'
  try {
    const cache = JSON.parse(env.localStorage.getItem(key))
    if (cache?.until > now) return outlook(cache.data, now)
  } catch {}
  try {
    const res = await env.fetch(endpoint, { signal: AbortSignal.timeout(8000) })
    if (!res.ok) return null
    const data = await res.json()
    const result = outlook(data, now)
    if (result) {
      const until = Math.max(now + 300000, Date.parse(res.headers.get('Expires')) || now + 3600000)
      try {
        env.localStorage.setItem(key, JSON.stringify({ until, data }))
      } catch {}
    }
    return result
  } catch {
    return null
  }
}
