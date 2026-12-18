// Regenerate this report from the same district files the street guide reads.
// Run after the source and fitted geometry checks. No network access needed.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { streetsIndex } from '../../src/street-index.js'
import { decodeTowns } from '../../src/town-field.js'

const dir = new URL('../../public/towns/', import.meta.url)
const read = (name) => readFileSync(new URL(name, dir))
const towns = readdirSync(dir)
  .filter((s) => s.endsWith('.json'))
  .map((s) => JSON.parse(read(s)))
  .sort((a, b) => a.area - b.area)
const bytes = new Uint8Array(gunzipSync(read('districts.vl')))
const { districts } = decodeTowns(bytes.buffer)
const business = new Set(['restaurant', 'bar', 'shop', 'stay', 'service'])
const lines = [
  '# What the game contains',
  '',
  'This is a count of the [survey windows and sources](TOWN_SURVEY.md) used by the game. Click a town for its downloadable data. Each row corresponds to one street map in the game. [Open the current play notes and pictures](VALLEYS.md).',
  '',
  '## Buildings',
  '',
  'Source counts include outbuildings. A shape is one source building represented by one or more modelled polygons. The high overlap column requires a 90% intersection over union with the source outline. Separate playable stations and restaurant terraces substitute for the corresponding closed buildings. Skipped footprints protect playable space or a documented opening in a square.',
  '',
]
const link = (d) => '[' + d.name + '](../public/towns/' + d.id + '.json)'
const table = (heads, rows) => {
  const entries = towns.map((d) => [link(d), ...rows(d, d.coverage)])
  const totals = heads.map((h, i) => entries.reduce((s, row) => s + row[i + 1], 0))
  entries.push(['**Total**', ...totals])
  for (const row of [['Base', ...heads], ['---', ...heads.map(() => '---:')], ...entries])
    lines.push('| ' + row.join(' | ') + ' |')
  lines.push('')
}
for (const d of towns) {
  const c = d.coverage
  const packed = districts.find((q) => q.area === d.area)
  assert.equal(packed.id, d.id)
  assert.equal(c.models, new Set(packed.blocks.map((b) => b.i)).size)
  assert.equal(
    c.total,
    c.models + (c.status.station ?? 0) + (c.status.terrace ?? 0) + (c.status.omitted ?? 0),
  )
  assert.equal(c.businesses, d.places.filter((q) => business.has(q.kind)).length)
  assert.equal(c.walks, Object.keys(packed.visits).length)
  assert.equal(
    c.operator,
    d.places.filter((q) => business.has(q.kind) && (q.checks?.includes('operator') || q.partner)).length,
  )
}
table(['Source', 'Shapes', 'High overlap', 'Stations', 'Terraces', 'Skipped'], (d, c) => [
  c.total,
  c.models,
  c.overlap90,
  c.status.station ?? 0,
  c.status.terrace ?? 0,
  c.status.omitted ?? 0,
])
lines.push(
  '## Model detail',
  '',
  'Estimated attributes are counted independently. Even a photo may show only one wall or part of a roof. A modelled height is counted as an estimate if terrain or a visual check changed the source height. A separate detailed landmark file is counted once here. Several older models, towers, clock parts and station buildings use other files.',
  '',
)
table(
  [
    'Height estimates',
    'Floor estimates',
    'Roof estimates',
    'Facade estimates',
    'Photo references by building',
    'Individual landmark files',
  ],
  (d, c) => [
    c.estimated.height ?? 0,
    c.estimated.floors ?? 0,
    c.estimated.roof ?? 0,
    c.estimated.facade ?? 0,
    c.photo,
    d.buildings.filter((b) => b.model?.landmark).length,
  ],
)
lines.push(
  '## Business locations',
  '',
  'Counted after matching repeated records and checking for conflicting names and addresses. The map includes unverified historical listings. An operator check confirms a name or address on a published page, without guaranteeing the business is currently trading. Unresolved source rows may include duplicates. Their locations remain off the map. Signs count named displays on modelled facades. Playable partner doors are counted separately.',
  '',
)
table(
  ['In guide', 'Operator checks', 'Linked to shape', 'Signs', 'Partner doors', 'Unresolved records'],
  (d, c) => [
    c.businesses,
    c.operator,
    c.hosted,
    d.places.filter((q) => q.front || q.sign).length,
    d.places.filter((q) => q.partner).length,
    c.unresolved,
  ],
)
lines.push(
  'An address estimate uses the location of a street number. A site or point comes from the map. These figures describe location evidence and include no claim about the exact entrance.',
  '',
)
table(
  [
    'Points',
    'Sites',
    'Address estimates',
    'Other positions',
    'Shops',
    'Bars',
    'Restaurants',
    'Stays',
    'Services',
  ],
  (d, c) => {
    const v = c.location
    const a = v.point ?? 0,
      b = v.site ?? 0,
      r = v.address ?? 0
    return [
      a,
      b,
      r,
      c.businesses - a - b - r,
      ...['shop', 'bar', 'restaurant', 'stay', 'service'].map(
        (k) => d.places.filter((q) => q.kind === k).length,
      ),
    ]
  },
)
lines.push(
  '## Street guide',
  '',
  'The directory also lists named landmarks, parking groups and mapped streets. Walks count working destinations, which can share the same viewpoint. Route lengths count the map records individually and exclude tagged tunnels. The last two columns show portions masked by buildings or a winter piste. These are not additional lengths.',
  '',
)
table(
  [
    'Results',
    'Walks',
    'Parking groups',
    'Named roads and paths',
    'Surface lines, m',
    'Under buildings, m',
    'Under pistes, m',
  ],
  (d, c) => {
    const { entries } = streetsIndex(d),
      n = c.network
    return [
      entries.length,
      c.walks,
      c.parkingGroups,
      entries.filter((q) => q.kind === 'street').length,
      Math.round(n.openMapMetres),
      Math.round(n.underBuildings),
      Math.round(n.underPistes),
    ]
  },
)
lines.push(
  '## Trees near buildings',
  '',
  'A mapped point comes from OpenStreetMap. Canopy peaks come from [WRI and Meta CHMv2](https://registry.opendata.aws/dataforgood-fb-forestsv2/). Photo estimates use the positions of buildings and garden edges. Each inferred trunk has a source and estimate flags. These counts exclude the wider forest.',
  '',
)
table(['OSM points', 'Points used', 'Canopy estimates', 'Photo estimates', 'Total in game'], (d, c) => [
  c.trees?.sourcePoints ?? 0,
  c.trees?.mapped ?? 0,
  c.trees?.canopy ?? 0,
  c.trees?.photo ?? 0,
  d.trees?.length ?? 0,
])
lines.push(
  '## Gaps to check',
  '',
  'Each omitted feature still has an identifier, date, use, original outline and reason in the town file. The lists below are review leads. They are not signs in the game.',
  '',
)
for (const d of towns) {
  lines.push('### ' + d.name, '')
  const gaps = d.buildings
    .filter((b) => b.status === 'omitted')
    .map((q) => '\u0060' + q.ref + '\u0060 (' + q.edits.join(', ') + ')')
  if (gaps.length) lines.push('Skipped ' + gaps.join(', ') + '.', '')
  if (d.unresolved.length)
    lines.push('Unresolved listings include ' + d.unresolved.map((q) => q.name).join(', ') + '.', '')
  if (!gaps.length && !d.unresolved.length)
    lines.push(
      'No skipped shapes or unresolved listings in this extract. Unrecorded sites can still be missing.',
      '',
    )
}
lines.push('Regenerate the tables from the local survey files with `node scripts/towns/coverage.mjs`.', '')
writeFileSync(new URL('../../docs/TOWN_COVERAGE.md', import.meta.url), lines.join('\n'))
