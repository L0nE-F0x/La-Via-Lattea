import './stats-replay.css'
import {
  cleanLandingRate,
  formatDistance,
  formatDuration,
  formatResortClock,
  formatVertical,
  jumpZoneLabel,
} from './rider-stats.js'

const esc = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

const HISTORY_FILTERS = [
  ['all', 'All'],
  ['landed', 'Landed'],
  ['park', 'Snowpark'],
  ['big', 'Big & Flips'],
  ['saved', 'Saves'],
  ['wipeout', 'Wipeouts'],
  ['sestriere', 'Sestriere'],
]

export function createTrickFeed(container) {
  if (!container) return { push() {}, clear() {} }
  const timers = new Map()

  function removeEl(el) {
    const t = timers.get(el)
    if (t) {
      clearTimeout(t.fade)
      clearTimeout(t.drop)
      timers.delete(el)
    }
    el.remove()
  }

  function push(entry) {
    if (!entry) return
    const highlight =
      entry.outcome !== 'wipeout' &&
      (entry.flip || entry.degrees >= 360 || entry.points >= 350 || Boolean(entry.feature))
    const cls =
      entry.outcome === 'wipeout'
        ? 'is-wipeout'
        : highlight
          ? 'is-highlight'
          : entry.outcome === 'saved'
            ? 'is-saved'
            : 'is-clean'
    const item = document.createElement('div')
    item.className = `feed-item ${cls}`
    const metaParts = [entry.route]
    if (entry.jumpSize) metaParts.push(`Size ${entry.jumpSize}`)
    if (entry.jumpDistanceM > 0) metaParts.push(`${entry.jumpDistanceM.toFixed(1)} m`)
    if (entry.jumpZone) metaParts.push(jumpZoneLabel(entry.jumpZone))
    if (entry.slideDistanceM > 0) metaParts.push(`${entry.slideDistanceM.toFixed(1)} m slide`)
    if (entry.airHeightM >= 0.4) metaParts.push(`${entry.airHeightM.toFixed(1)} m peak`)
    if (entry.airTimeS >= 0.3) metaParts.push(`${entry.airTimeS.toFixed(1)}s`)
    item.innerHTML = `<div class="feed-main">
      <span class="feed-label">${esc(entry.label)}</span>
      <span class="feed-meta">${esc(metaParts.filter(Boolean).join(' · '))}</span>
    </div>
    <span class="feed-pts">${entry.outcome === 'wipeout' ? 'Wipeout' : '+' + entry.points}</span>`
    container.prepend(item)
    while (container.children.length > 3) removeEl(container.lastElementChild)

    const fade = setTimeout(() => item.classList.add('is-fading'), 5000)
    const drop = setTimeout(() => removeEl(item), 5450)
    timers.set(item, { fade, drop })
  }

  function clear() {
    for (const el of [...container.children]) removeEl(el)
  }

  return { push, clear }
}

export function openStatsDialog(
  panel,
  { stats, replay = null, riderLabel = '', inPlay = false, icon, refresh, onOpenReplay, onNotice },
) {
  let scope = inPlay ? 'session' : 'lifetime'
  let tab = 'overview'
  let filter = 'all'
  let query = ''
  let armedReset = ''
  let armTimer = null
  let statusNotice = ''
  let statusTimer = null

  function clearArm() {
    armedReset = ''
    clearTimeout(armTimer)
    armTimer = null
  }

  function showStatus(text) {
    statusNotice = text
    clearTimeout(statusTimer)
    statusTimer = setTimeout(() => {
      statusNotice = ''
      if (panel.open && panel.classList.contains('stats')) render()
    }, 3500)
  }

  function replayBounds() {
    const s = replay?.getState?.()
    if (!s || !s.canReplay) return null
    return { startTime: s.startTime, endTime: s.endTime }
  }

  function canWatchEntry(entry, bounds) {
    if (!inPlay || !bounds || entry.replayTime === null || !entry.inCurrentSession) return false
    return entry.replayTime >= bounds.startTime - 0.5 && entry.replayTime <= bounds.endTime + 0.5
  }

  function overviewMarkup(b, snap) {
    const rate = cleanLandingRate(b)
    const active = scope === 'session' ? snap.activeRun : null
    const sest = b.sestriere
    return `
      <div class="stats-kpis">
        <div class="kpi-card is-accent">
          <span class="kpi-label">${icon('mountain')}Vertical drop</span>
          <span class="kpi-value">${formatVertical(b.verticalDropM)}</span>
          <span class="kpi-sub">${formatDistance(b.distanceM)} ridden</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${icon('gauge')}Top speed</span>
          <span class="kpi-value">${Math.round(b.topSpeedKmh)} <small style="display:inline;font:700 15px Barlow;color:#bfd4ec">km/h</small></span>
          <span class="kpi-sub">${formatDuration(b.rideTimeS)} on snow</span>
        </div>
        <div class="kpi-card is-gold">
          <span class="kpi-label">${icon('trophy')}Ride points</span>
          <span class="kpi-value">${b.points.toLocaleString('en-US')}</span>
          <span class="kpi-sub">${b.tricksLanded} landed · ${rate === null ? '—' : rate + '% landed'}</span>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">${icon('flame')}Best streak</span>
          <span class="kpi-value">${b.bestStreak}</span>
          <span class="kpi-sub">${b.currentStreak > 0 ? 'Current · ' + b.currentStreak : 'Land tricks cleanly'}</span>
        </div>
      </div>

      <div class="stats-split">
        <section class="stats-card is-sestriere">
          <div class="stats-card-head">
            <span class="stats-card-title">${icon('mountain-snow')}Sestriere sector</span>
            <span class="stats-pill">${sest.pistes.length} ${sest.pistes.length === 1 ? 'piste' : 'pistes'} · ${sest.lifts.length} ${sest.lifts.length === 1 ? 'lift' : 'lifts'}${sest.linesLinked ? ` · ${sest.linesLinked} ${sest.linesLinked === 1 ? 'line' : 'lines'}` : ''}</span>
          </div>
          <div class="stats-mini-grid">
            <div class="mini-stat">
              <span>Vertical</span>
              <strong>${formatVertical(sest.verticalDropM)}</strong>
            </div>
            <div class="mini-stat">
              <span>Top speed</span>
              <strong>${Math.round(sest.topSpeedKmh)} km/h</strong>
            </div>
            <div class="mini-stat">
              <span>Tricks</span>
              <strong>${sest.tricksLanded}</strong>
            </div>
            <div class="mini-stat">
              <span>Best trick</span>
              <strong>${sest.bestTrickPoints ? '+' + sest.bestTrickPoints : '—'}</strong>
            </div>
            <div class="mini-stat">
              <span>Park hits</span>
              <strong>${sest.parkHits}</strong>
            </div>
            <div class="mini-stat">
              <span>Longest jump</span>
              <strong>${sest.longestJumpM > 0 ? sest.longestJumpM.toFixed(1) + ' m' : formatDistance(sest.distanceM)}</strong>
            </div>
          </div>
        </section>

        <section class="stats-card">
          <div class="stats-card-head">
            <span class="stats-card-title">${icon('award')}${active ? 'Current run & best trick' : 'Best single trick'}</span>
            <span class="stats-pill is-gold">${b.bestSpinDeg ? b.bestSpinDeg + '° max spin' : 'No spin yet'}</span>
          </div>
          <div class="best-trick-box">
            <div class="best-trick-name">${b.bestTrickLabel ? esc(b.bestTrickLabel) : 'Land a trick off a crest or kicker'}</div>
            <div class="best-trick-pts">${b.bestTrickPoints ? '+' + b.bestTrickPoints : '—'}</div>
          </div>
          ${
            active
              ? `<div class="stats-mini-grid">
                  <div class="mini-stat"><span>Current piste</span><strong title="${esc(active.route)}">${esc(active.route)}</strong></div>
                  <div class="mini-stat"><span>Run drop</span><strong>${formatVertical(active.verticalDropM)}</strong></div>
                  <div class="mini-stat"><span>Tricks · Points</span><strong>${active.tricks} · +${active.points}</strong></div>
                </div>`
              : `<div class="stats-mini-grid">
                  <div class="mini-stat"><span>Longest air</span><strong>${b.longestAirS.toFixed(1)}s</strong></div>
                  <div class="mini-stat"><span>Highest air</span><strong>${b.highestAirM.toFixed(1)} m</strong></div>
                  <div class="mini-stat"><span>Total air</span><strong>${formatDuration(b.airTimeS)}</strong></div>
                </div>`
          }
        </section>
      </div>

      <div class="stats-metrics">
        <div class="metric-cell"><span>Most linked turns</span><strong>${b.bestLinkedTurns}</strong></div>
        <div class="metric-cell"><span>Turn points</span><strong>${b.turnPoints}</strong></div>
        <div class="metric-cell"><span>Clean landings</span><strong>${b.cleanLandings}</strong></div>
        <div class="metric-cell"><span>Saved landings</span><strong>${b.savedLandings}</strong></div>
        <div class="metric-cell"><span>Flips landed</span><strong>${b.flipsLanded}</strong></div>
        <div class="metric-cell"><span>Grabs landed</span><strong>${b.grabsLanded}</strong></div>
        <div class="metric-cell"><span>Spins (180°+)</span><strong>${b.spinsLanded}</strong></div>
        <div class="metric-cell"><span>Switch landings</span><strong>${b.switchLandings}</strong></div>
        <div class="metric-cell"><span>Runs completed</span><strong>${b.runsCompleted}</strong></div>
        <div class="metric-cell"><span>Wipeouts</span><strong>${b.wipeouts}</strong></div>
      </div>
    `
  }

  function historyMarkup() {
    const items = stats.getHistory({ scope, filter, query })
    const bounds = replayBounds()
    const rows = items.length
      ? items
          .map((entry) => {
            const highlight =
              entry.outcome !== 'wipeout' &&
              (entry.flip || entry.degrees >= 360 || entry.points >= 350 || Boolean(entry.feature))
            const cls =
              entry.outcome === 'wipeout'
                ? 'is-wipeout'
                : highlight
                  ? 'is-highlight'
                  : entry.outcome === 'saved'
                    ? 'is-saved'
                    : ''
            const statusText =
              entry.outcome === 'wipeout' ? 'Wipeout' : entry.outcome === 'saved' ? 'Saved' : 'Clean'
            const meta = [
              entry.route,
              entry.area,
              entry.hour !== null ? formatResortClock(entry.hour) : '',
              entry.jumpSize ? `Kicker ${entry.jumpSize}` : '',
              entry.jumpDistanceM > 0 ? `${entry.jumpDistanceM.toFixed(1)} m jump` : '',
              entry.jumpZone ? jumpZoneLabel(entry.jumpZone) : '',
              entry.slideDistanceM > 0 ? `${entry.slideDistanceM.toFixed(1)} m slide` : '',
              entry.airTimeS > 0 ? `${entry.airTimeS.toFixed(1)}s air` : '',
              entry.airHeightM > 0 ? `${entry.airHeightM.toFixed(1)} m peak` : '',
              entry.speedKmh > 0 ? `${entry.speedKmh} km/h` : '',
            ]
              .filter(Boolean)
              .join(' · ')
            const watchable = canWatchEntry(entry, bounds)
            return `<article class="trick-row ${cls}">
              <span class="trick-status">${statusText}</span>
              <div class="trick-info">
                <span class="trick-name">${esc(entry.label)}</span>
                <span class="trick-meta">${esc(meta)}</span>
              </div>
              <div class="trick-score">${entry.outcome === 'wipeout' ? '0 pts' : '+' + entry.points}</div>
              ${
                watchable
                  ? `<button type="button" class="trick-watch" data-watch-time="${entry.replayTime}" title="Jump to this moment in Replay">${icon('play')}Watch</button>`
                  : ''
              }
            </article>`
          })
          .join('')
      : `<div class="stats-empty">
          <strong>${query || filter !== 'all' ? 'No matching tricks' : 'No tricks logged yet'}</strong>
          <p>${
            query || filter !== 'all'
              ? 'Try another filter or clear the search box.'
              : 'Hold Space on Kandahar Nasi bis or hit a Sestriere kicker to log spins, grabs, and flips here.'
          }</p>
        </div>`

    return `
      <div class="history-toolbar">
        <div class="history-filters" role="group" aria-label="Filter trick history">
          ${HISTORY_FILTERS.map(
            ([id, label]) =>
              `<button type="button" class="filter-chip" data-filter="${id}" aria-pressed="${filter === id}">${label}</button>`,
          ).join('')}
        </div>
        <input type="search" class="history-search" value="${esc(query)}" placeholder="Search tricks or pistes…" aria-label="Search trick history" />
      </div>
      <div class="history-list" aria-live="polite">${rows}</div>
    `
  }

  function terrainMarkup(b) {
    const snowTotal = Math.max(0.01, b.groomedDistanceM + b.powderDistanceM)
    const groomedPct = b.distanceM > 0 ? Math.round((b.groomedDistanceM / snowTotal) * 100) : 100
    const powderPct = b.distanceM > 0 ? 100 - groomedPct : 0
    const switchPct = b.distanceM > 0 ? Math.min(100, Math.round((b.switchDistanceM / b.distanceM) * 100)) : 0
    const regularPct = 100 - switchPct
    const sestSet = new Set(b.sestriere.pistes)

    return `
      <div class="stats-split">
        <section class="stats-card">
          <div class="stats-card-head">
            <span class="stats-card-title">${icon('activity')}Snow & stance split</span>
            <span class="stats-pill">${formatDistance(b.distanceM)}</span>
          </div>
          <div class="ratio-group">
            <div class="ratio-row">
              <div class="ratio-head">
                <span>Prepared piste · ${groomedPct}%</span>
                <span>Powder · ${powderPct}%</span>
              </div>
              <div class="ratio-bar" aria-hidden="true">
                <div class="ratio-fill-a" style="width:${groomedPct}%"></div>
                <div class="ratio-fill-b" style="width:${powderPct}%"></div>
              </div>
            </div>
            <div class="ratio-row">
              <div class="ratio-head">
                <span>Regular · ${regularPct}%</span>
                <span>Switch · ${switchPct}%</span>
              </div>
              <div class="ratio-bar" aria-hidden="true">
                <div class="ratio-fill-a" style="width:${regularPct}%"></div>
                <div class="ratio-fill-b" style="width:${switchPct}%"></div>
              </div>
            </div>
          </div>
        </section>

        <section class="stats-card">
          <div class="stats-card-head">
            <span class="stats-card-title">${icon('cable-car')}Lifts & sectors</span>
            <span class="stats-pill">${b.liftsRidden} rides</span>
          </div>
          <div class="stats-mini-grid">
            <div class="mini-stat"><span>Areas</span><strong>${b.areasVisited.length}</strong></div>
            <div class="mini-stat"><span>Pistes</span><strong>${b.pistesVisited.length}</strong></div>
            <div class="mini-stat"><span>Lifts</span><strong>${b.liftsVisited.length}</strong></div>
          </div>
          <div class="tag-cloud">
            ${
              b.liftsVisited.length
                ? b.liftsVisited
                    .map((name) => `<span class="tag-item">${esc(name)}</span>`)
                    .join('')
                : '<span class="mini">Catch Cit Roc or Sestriere–Fraiteve to log lift rides.</span>'
            }
          </div>
        </section>
      </div>

      <section class="stats-card">
        <div class="stats-card-head">
          <span class="stats-card-title">${icon('map-pin')}Pistes ridden</span>
          <span class="stats-pill">${b.pistesVisited.length} visited</span>
        </div>
        <div class="tag-cloud">
          ${
            b.pistesVisited.length
              ? b.pistesVisited
                  .map(
                    (name) =>
                      `<span class="tag-item ${sestSet.has(name) ? 'is-sestriere' : ''}">${esc(name)}</span>`,
                  )
                  .join('')
              : '<span class="mini">Drop into a piste in Sestriere to start your mountain log.</span>'
          }
        </div>
      </section>
    `
  }

  function render() {
    const snap = stats.snapshot()
    const b = scope === 'lifetime' ? snap.lifetime : snap.session
    const historyCount = scope === 'lifetime' ? snap.totalHistoryCount.lifetime : snap.totalHistoryCount.session
    const replayState = replay?.getState?.()
    const canReplayNow = Boolean(inPlay && replayState?.canReplay)
    const subtitle = [riderLabel, scope === 'session' ? 'Current session' : 'Career totals']
      .filter(Boolean)
      .join(' · ')

    panel.innerHTML = `
      <div class="top">
        <div class="stats-heading">
          <h2>Rider Stats</h2>
          <small>${esc(subtitle)}</small>
        </div>
        <div class="stats-top-actions">
          <div class="stats-scope" role="group" aria-label="Statistics timeframe">
            <button type="button" data-scope="session" aria-pressed="${scope === 'session'}">This session</button>
            <button type="button" data-scope="lifetime" aria-pressed="${scope === 'lifetime'}">Career</button>
          </div>
          <button data-act="close" class="close" aria-label="Close">${icon('x')}</button>
        </div>
      </div>
      <nav class="stats-tabs" role="tablist" aria-label="Rider statistics sections">
        <button type="button" role="tab" data-tab="overview" aria-selected="${tab === 'overview'}">Overview</button>
        <button type="button" role="tab" data-tab="history" aria-selected="${tab === 'history'}">Trick history <span class="stats-badge">${historyCount}</span></button>
        <button type="button" role="tab" data-tab="terrain" aria-selected="${tab === 'terrain'}">Runs &amp; terrain</button>
      </nav>
      <div class="stats-body" role="tabpanel">
        ${tab === 'overview' ? overviewMarkup(b, snap) : tab === 'history' ? historyMarkup() : terrainMarkup(b)}
      </div>
      <div class="stats-footer">
        <div class="stats-footer-left">
          <button type="button" class="stats-btn-secondary ${armedReset === scope ? 'is-armed' : ''}" data-reset="${scope}">
            ${icon(scope === 'session' ? 'rotate-ccw' : 'trash-2')}
            ${
              armedReset === scope
                ? scope === 'session'
                  ? 'Confirm reset session?'
                  : 'Confirm clear career?'
                : scope === 'session'
                  ? 'Reset session'
                  : 'Clear career'
            }
          </button>
          ${
            statusNotice
              ? `<span class="stats-note" role="status">${esc(statusNotice)}</span>`
              : !snap.storageAvailable
                ? '<span class="stats-note" role="status">Storage blocked · stats last until reload</span>'
                : ''
          }
        </div>
        <div class="stats-footer-right">
          ${
            inPlay
              ? `<button type="button" class="stats-btn-secondary" data-open-replay="1" ${canReplayNow ? '' : 'title="Ride first to record replay footage"'}>${icon('clapperboard')}Instant replay</button>`
              : ''
          }
          <button type="button" class="primary" data-act="close"><span>${inPlay ? 'Back to mountain' : 'Done'}${icon('arrow-right')}</span></button>
        </div>
      </div>
    `
    refresh()
  }

  function onClick(event) {
    const btn = event.target.closest('button')
    if (!btn || !panel.contains(btn) || btn.dataset.act) return
    if (btn.dataset.scope) {
      scope = btn.dataset.scope
      clearArm()
      render()
      return
    }
    if (btn.dataset.tab) {
      tab = btn.dataset.tab
      clearArm()
      render()
      return
    }
    if (btn.dataset.filter) {
      filter = btn.dataset.filter
      render()
      return
    }
    if (btn.dataset.watchTime !== undefined) {
      const targetTime = Number(btn.dataset.watchTime)
      onOpenReplay?.({ time: Math.max(0, targetTime - 1.2) })
      return
    }
    if (btn.dataset.openReplay) {
      onOpenReplay?.({})
      return
    }
    if (btn.dataset.reset) {
      const target = btn.dataset.reset
      if (armedReset !== target) {
        armedReset = target
        clearTimeout(armTimer)
        armTimer = setTimeout(() => {
          armedReset = ''
          if (panel.open && panel.classList.contains('stats')) render()
        }, 4500)
        render()
        return
      }
      clearArm()
      if (target === 'session') {
        stats.resetSession()
        showStatus('Session stats reset')
        onNotice?.('Session stats reset')
      } else {
        stats.resetAll()
        showStatus('Career records cleared')
        onNotice?.('Career records cleared')
      }
      render()
    }
  }

  function onInput(event) {
    if (!event.target.matches('.history-search')) return
    query = event.target.value
    const list = panel.querySelector('.history-list')
    if (!list) return
    const pos = event.target.selectionStart
    render()
    const input = panel.querySelector('.history-search')
    if (input) {
      input.focus()
      if (pos !== null) input.setSelectionRange(pos, pos)
    }
  }

  function onKeydown(event) {
    if (!panel.open || !panel.classList.contains('stats')) return
    const tabBtn = event.target.closest?.('.stats-tabs button')
    if (tabBtn && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
      event.preventDefault()
      const order = ['overview', 'history', 'terrain']
      const idx = order.indexOf(tab)
      const next = order[(idx + (event.key === 'ArrowRight' ? 1 : -1) + order.length) % order.length]
      tab = next
      render()
      panel.querySelector(`.stats-tabs button[data-tab="${next}"]`)?.focus()
    }
  }

  panel.addEventListener('click', onClick)
  panel.addEventListener('input', onInput)
  panel.addEventListener('keydown', onKeydown)
  render()

  return () => {
    clearArm()
    clearTimeout(statusTimer)
    panel.removeEventListener('click', onClick)
    panel.removeEventListener('input', onInput)
    panel.removeEventListener('keydown', onKeydown)
  }
}
