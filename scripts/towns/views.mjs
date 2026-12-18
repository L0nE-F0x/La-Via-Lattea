// Matched cameras, memory, loading and frame delivery. Only the temporary
// build sees the camera and render counters. Never write into dist or public.
// CAPTURES=/tmp/views node scripts/towns/views.mjs [0 1 ...]
import { strict as assert } from 'node:assert'
import { mkdtemp, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { build, preview } from 'vite'
import { villageDrives } from '../../src/village-drives.js'
import { at, prepare } from '../../src/routes.js'

const out = process.env.CAPTURES
assert(out, 'Set CAPTURES to the report folder')
await mkdir(out, { recursive: true })
const temp = await mkdtemp(join(tmpdir(), 'via-town-views-'))
const trials = Number(process.env.FRAMES || 85)
const warm = Number(process.env.WARMUP || 50)
const gl = !!process.env.WEBGL
const indices = process.argv.slice(2).map(Number)
const focus = [
  [-145, 215, 830],
  [1130, -1200, 620],
  [3105, -3270, 710],
  [-1530, -7350, 900],
  [-2440, -7120, 525],
  [-5050, -620, 1140],
  [-6920, 720, 1030],
  [-10150, 2310, 660],
  [-12455, 3160, 790],
]
const names = [
  'sestriere',
  'borgata',
  'pragelato',
  'sauze',
  'jouvenceaux',
  'sansicario',
  'cesana',
  'claviere',
  'montgenevre',
]

function angles(i) {
  const [x, z, h] = focus[i]
  const aerial = [x, z, h, x, z - 0.01, 0, 58]
  let street
  if (i === 0) street = [-84, 222, 1.74, -88, 194, 3.35, 64]
  else {
    const line = villageDrives[i].lanes[0]
    prepare(line)
    const d = [0, 0.54, 0.46, 0.36, 0.47, 0.35, 0.08, 0.28, 0.5][i] * line.len
    street = [...at(line, d), 1.73, ...at(line, d + 19), 3.2, 63]
  }
  const extra = [
    {
      fraiteve: [-96, 188, 1.72, -72, 218, 3.1, 65],
      louset: [-52.8, 301.8, 1.74, -60.4, 283.5, 3.6, 64],
      pinerolo: [169, 202, 1.72, 145, 204, 5, 68],
      skyline: [127, 625, 44, -112, 180, 10, 57],
      towers: [-155, 390, 1.7, -113, 443, 12, 64],
      plagnol: [-634, 371, 1.7, -654, 356, 4, 64],
      piazza: [59, 412, 1.72, 34, 409, 4.3, 65],
    },
    {},
    { village: [4680, -5700, 1450, 4680, -5700.01, 0, 59] },
    {},
    {},
    {},
    { centre: [-7030, 743, 1.75, -7030, 705, 4, 64] },
    {},
    {},
  ][i]
  return { aerial, street, ...extra }
}
const observer = `
  let survey = null
  globalThis.townCamera = (i, spec) => {
    if (!survey || survey.i !== i) {
      visit(a.areas[i])
      const terrace = ${JSON.stringify(process.env.TERRACE || '')}
      if (terrace) placeHut(a.huts.find(h => h.name === terrace && h.area === i))
    }
    const [x,z,above,tx,tz,look,fov,hour=11] = spec
    const ground = view.terrain.walkHeight ?? H
    const h = ground(x,z)
    const eye = V(x,h+above,z)
    const aim = V(tx,ground(tx,tz)+look,tz)
    const centre=V(x,h,z)
    const yaw=Math.atan2(tx-x,tz-z)
    const q=[x,z]
    const intervals=[], cpu=[]
    let last=0
    view.camera.fov=fov
    view.camera.updateProjectionMatrix()
    clock.set(hour)
    view.setHour(hour)
    view.surveyStats.autoReset = false
    survey={i,intervals,cpu,draw(now) {
      if(last) intervals.push(now-last)
      last=now
      const start=performance.now()
      view.surveyStats.reset()
      surround(q)
      if (hut.visible) world.dine(time, 0, 3)
      view.moveTrees(x,z)
      view.draw(centre,'none',aim,eye,yaw,time,0,0,0,0,0)
      cpu.push(performance.now()-start)
    }}
    globalThis.townStats = () => {
      const {memory,render}=view.surveyStats
      const instances=[]
      if(${Number(process.env.NEARBY) || 0}) view.scene.traverseVisible(o=>{
        if (!o.isInstancedMesh || !o.name) return
        const a=o.instanceMatrix.array
        for(let j=0;j<o.count*16;j+=16){
          const u=a[j+12],v=a[j+14]
          if(Math.hypot(u-x,v-z)<${Number(process.env.NEARBY) || 0})
            instances.push([o.name,...[u,v,a[j+13]].map(n=>+n.toFixed(2))])
        }
      })
      return {instances,intervals,cpu,memory:{...memory},render:{...render},backend:view.backend,
              position:[x,z],ground:h, buildings:world.buildings.length,
              visible:world.survey?.inspect?.() ?? null}
    }
  }
`
const plugin = {
  name: 'test-only-cameras',
  enforce: 'pre',
  transform(code, id) {
    if (id.endsWith('/src/game.js')) {
      const marker = '  function frame(now) {'
      assert(code.includes(marker) && code.includes('    if (document.hidden) return'))
      return code
        .replace(marker, observer + '\n' + marker)
        .replace(
          '    if (document.hidden) return',
          '    if (survey) return survey.draw(now)\n    if (document.hidden) return',
        )
    }
    if (id.endsWith('/src/render.js')) {
      const marker = '    moveTrees: trees.move,'
      assert(code.includes(marker))
      return code.replace(marker, '    get surveyStats(){return renderer.info},\n' + marker)
    }
  },
}
let server, browser
try {
  await build({ build: { outDir: temp }, plugins: [plugin], logLevel: 'error' })
  server = await preview({
    build: { outDir: temp },
    preview: { host: '127.0.0.1', port: 4295 },
    logLevel: 'error',
  })
  const url = server.resolvedUrls.local[0] + (gl ? '?webgl' : '')
  browser = await chromium.launch({
    args: [
      '--enable-unsafe-webgpu',
      '--enable-features=Vulkan',
      '--use-angle=gl',
      '--enable-precise-memory-info',
    ],
  })
  const errors = []
  const dims = process.env.PORTRAIT ? [390, 844] : gl ? [844, 390] : [1280, 720]
  const m = gl || !!process.env.PORTRAIT
  const [width, height] = dims
  const page = await browser.newPage({
    viewport: { width, height },
    isMobile: m,
    hasTouch: m,
    deviceScaleFactor: m ? 2 : 1,
  })
  page.setDefaultTimeout(90000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error' || (m.type() === 'warning' && /failed|warning:|error/i.test(m.text())))
      console.warn(m.text().slice(0, 175))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.url())
  })
  const cdp = await page.context().newCDPSession(page)
  await page.addInitScript(
    (quality) =>
      localStorage.setItem(
        'viaSettings',
        JSON.stringify({ quality: quality.name, clockRate: '0', weather: quality.weather, audio: false }),
      ),
    { name: gl ? 'Balanced' : 'High', weather: process.env.WEATHER || 'Clear' },
  )
  await page.goto(url)
  const start = Date.now()
  await page.locator('[data-act=start]').first().click()
  await page.waitForFunction(
    () => window.viaLattea?.state()?.mode === 'walk' && window.townCamera !== undefined,
  )
  const bootMs = Date.now() - start
  console.log('First walk', bootMs, 'ms')
  await page.addStyleTag({ content: '#tools,#play,#home,#panel,#loading {visibility:hidden!important}' })
  const report = { bootMs, dims, gl, errors, scenes: {} }
  const round = (x) => Math.round(x * 10) / 10
  const percentile = (list, q) => round(list[Math.min(list.length - 1, Math.floor(q * list.length))])
  const mb = (v) => round(v / 1048576)
  for (const i of indices.length ? indices : names.map((_, i) => i)) {
    const selected = process.env.CAMERAS ? JSON.parse(process.env.CAMERAS) : angles(i)
    for (const [label, camera] of Object.entries(selected)) {
      if (process.env.ONLY && !process.env.ONLY.split(',').includes(label)) continue
      const key = names[i] + '-' + label
      const since = Date.now()
      await page.evaluate(([i, spec]) => window.townCamera(i, spec), [i, camera])
      const frames = ['street', 'aerial'].includes(label) ? trials : Math.min(20, trials)
      await page.waitForFunction((n) => window.townStats().cpu.length >= n, warm + frames)
      const times = await page.evaluate(() => window.townStats())
      const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage')
      const sort = (v) => v.slice(-frames).sort((a, b) => a - b)
      const intervals = sort(times.intervals)
      const cpu = sort(times.cpu)
      const stats = {
        camera,
        backend: times.backend,
        arrivalMs: Date.now() - since,
        firstDraw: round(times.cpu[0]),
        frames,
        fps: round((1000 * intervals.length) / intervals.reduce((n, v) => n + v, 0)),
        p95: percentile(intervals, 0.95),
        max: percentile(intervals, 1),
        cpu95: percentile(cpu, 0.95),
        calls: times.render.drawCalls,
        triangles: Math.round(times.render.triangles),
        textures: times.memory.textures,
        gpu: mb(times.memory.total),
        heap: mb(usedSize),
        buffers: mb(backingStorageSize),
        visible: times.visible,
        nearby: times.instances.length ? times.instances : undefined,
        requests: await page.evaluate(() =>
          performance.getEntriesByType('resource').reduce((s, r) => s + r.transferSize, 0),
        ),
      }
      report.scenes[key] = stats
      console.log(
        key,
        stats.backend,
        stats.fps,
        'fps',
        stats.p95,
        'ms p95',
        stats.calls,
        'calls',
        stats.triangles,
        'tris',
        stats.gpu,
        'MiB',
      )
      await page.screenshot({ path: join(out, key + '.jpg'), quality: 95 })
      await writeFile(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
      assert.deepEqual(errors, [])
    }
  }
} finally {
  await browser?.close()
  await server?.close()
  await rm(temp, { recursive: true, force: true })
}
