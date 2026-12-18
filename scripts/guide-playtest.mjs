import { strict as assert } from 'node:assert'
import { readFile, mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const url = process.env.GAME_URL ?? 'http://127.0.0.1:4283/'
const folder = process.env.CAPTURES
if (folder) await mkdir(folder, { recursive: true })
const sizes = { desktop: [1440, 810], phone: [390, 844], landscape: [844, 390], short: [360, 640] }
const browser = await chromium.launch({
  args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl'],
})
async function visit(device) {
  const [width, height] = sizes[device]
  const mobile = device !== 'desktop'
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: mobile,
    isMobile: mobile,
  })
  const town = process.env.TOWN ?? 'sestriere'
  const data = JSON.parse(await readFile('public/towns/' + town + '.json', 'utf8'))
  const fail = []
  page.on('pageerror', (e) => {
    fail.push(e.message)
    console.warn(e.message)
  })
  page.on('response', (r) => {
    if (r.status() >= 400 && new URL(r.url()).origin === new URL(url).origin) fail.push(r.url())
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.warn(m.text().slice(0, 150))
  })
  await page.addInitScript(
    (q) => localStorage.setItem('viaSettings', JSON.stringify({ quality: q, clockRate: '1' })),
    mobile ? 'Balanced' : 'High',
  )
  const shot = async (name) => {
    await page.waitForTimeout(220)
    if (folder) await page.screenshot({ path: folder + '/' + device + '-' + name + '.jpg', quality: 93 })
  }
  const click = async (selector) => {
    const b = page.locator(selector + ':visible').first()
    await (mobile ? b.tap() : b.click())
  }
  const action = (s) => click('[data-act="' + s + '"]')
  const search = page.locator('[aria-label="Search village"]')
  const gui = page.locator('[data-streets]')
  const choose = page.locator('[name=village]')
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => document.fonts.ready)
    await action('trip:home')
    await action('trip:towns')
    await choose.waitFor({ timeout: 11000 })
    if (data.area) await choose.selectOption(String(data.area))
    await search.waitFor({ timeout: 9500 })
    await page.waitForFunction(
      (name) => document.querySelector('.placeDetail strong')?.textContent === name,
      data.name,
    )
    assert.equal(await gui.evaluate((el) => el.scrollWidth <= el.clientWidth + 2), true)
    await shot('open')
    const before = await gui.locator('[data-distance]').evaluate((el) => el.innerHTML + el.style.width)
    await click('[data-zoom=in]')
    await page.waitForTimeout(160)
    assert.notEqual(
      await gui.locator('[data-distance]').evaluate((el) => el.innerHTML + el.style.width),
      before,
    )
    const canvas = page.locator('.guideStage canvas')
    await click('[data-zoom=all]')
    await canvas.press('Home')
    if (mobile) {
      const cdp = await page.context().newCDPSession(page)
      const box = await canvas.boundingBox()
      const points = (radius) =>
        [-1, 1].map((sign, id) => ({
          id,
          x: Math.round(box.x + box.width / 2 + sign * radius),
          y: Math.round(box.y + box.height / 2),
        }))
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(22) })
      for (const size of [35, 48, 60, 68]) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(size) })
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      await page.waitForTimeout(140)
      assert.notEqual(
        await gui.locator('[data-distance]').evaluate((el) => el.innerHTML + el.style.width),
        before,
      )
      await click('[data-zoom=home]')
      await cdp.detach()
    }
    await search.fill('zzzzzznoresult')
    assert.equal(await page.locator('.guideResults button').count(), 0)
    await search.press('Escape')
    assert.equal(await search.inputValue(), '')
    if (!data.area) {
      await gui.locator('[name=category]').selectOption('Shopping')
      await search.fill('passet sport')
      assert.equal(await page.locator('.guideResults button').count(), 2)
      await search.press('ArrowDown')
      await page.keyboard.press('ArrowDown')
      await shot('two')
      await click('.resultCount button')
      await search.fill('shackleton')
      assert.equal(await gui.locator('.placeDetail strong').textContent(), 'Nest Hotel')
      await search.fill('studio consulenza')
      await shot('long')
      await choose.selectOption('1')
      if (device === 'desktop') {
        // Check the game still offers all starts with a partial offline cache.
        const path = '**/towns/sestriere.json'
        await page.route(path, (route) => route.fulfill({ status: 204 }))
        await choose.selectOption('0')
        await gui.getByText('Detailed survey unavailable.', { exact: false }).waitFor({ timeout: 5500 })
        assert.equal(await gui.locator('[data-visit] button').count(), 6)
        await page.unroute(path)
        await choose.selectOption('1')
      }
      await choose.selectOption('0')
      await search.waitFor()
    }
    if (process.env.STREET) {
      await gui.locator('[name=category]').selectOption('Streets')
      await search.fill(process.env.STREET)
      await search.press('Enter')
      assert.equal(await gui.locator('.placeDetail strong').textContent(), process.env.STREET)
      assert.equal(await gui.locator('.guideWalk').count(), 0)
      await shot('street')
      await click('.resultCount button')
    }
    const text = process.env.PLACE ?? 'Principi di Piemonte'
    await search.fill(text)
    const active = gui.locator('.placeDetail strong')
    const name = await active.textContent()
    await search.press('Enter')
    await shot('found')
    const expected = data.places.find((p) => p.walk && p.name === name)
    assert(expected, text + ' returned ' + name)
    console.log(device, town, name, expected.walk.key)
    if (process.env.VISIT) {
      await click('.guideWalk')
      await page.waitForFunction(() => window.viaLattea?.state()?.mode === 'walk', null, { timeout: 90000 })
      await page.waitForTimeout(1700)
      const state = await page.evaluate(() => window.viaLattea.state())
      const [x, z] = expected.walk.p
      console.log(state.backend, 'walk', state.p, expected.walk.p)
      assert(Math.hypot(state.p[0] - x, state.p[1] - z) < 1.05)
      await shot('arrive')
      await page.waitForTimeout(3400)
      await shot('view')
      assert.equal(await page.locator('#objective .direction').count(), 0)
      if (!mobile) {
        await page.keyboard.press('m')
        await page.waitForTimeout(650)
        await shot('atlas')
        await page.keyboard.press('m')
        if (name === 'Cappella della Madonna Regina Pacis') {
          await page.keyboard.down('w')
          await page.locator('#objective .direction').waitFor({ timeout: 4800 })
          await page.keyboard.up('w')
          const here = await page.evaluate(() => window.viaLattea.state().p)
          assert(Math.hypot(here[0] - x, here[1] - z) >= 3.95)
          await shot('steps')
        }
      }
      if (expected.machine) {
        assert.equal(state.pass, false)
        assert.equal(state.interact, 'pass')
        if (mobile) await action('interact')
        else await page.keyboard.press('e')
        await page.locator('[data-act=purchase]:visible').waitFor({ timeout: 4500 })
        await shot('offer')
        await action('purchase')
        await page.waitForFunction(() => window.viaLattea.state().pass, null, { timeout: 4500 })
        const paid = await page.evaluate(() => window.viaLattea.state())
        assert.equal(paid.money, state.money - 65)
        await shot('paid')
      }
      if (!mobile && expected.host != null && data.buildings[expected.host].deck?.name === expected.name) {
        await page.keyboard.down('w')
        try {
          await page.waitForFunction(() => window.viaLattea.state().onDeck, null, { timeout: 5700 })
        } finally {
          await page.keyboard.up('w')
        }
        await page.waitForFunction(() => window.viaLattea.state().interact === 'hut', null, { timeout: 2500 })
        await shot('terrace')
        await page.keyboard.press('e')
        await page.locator('[data-act="order:0"]:visible').waitFor({ timeout: 4000 })
        await shot('menu')
      }
    }
    assert.deepEqual(fail, [])
  } catch (e) {
    await shot('failed')
    throw e
  } finally {
    await page.close()
  }
}
try {
  for (const d of (process.env.SIZES ?? 'desktop phone landscape short').split(' ')) await visit(d)
} finally {
  await browser.close()
}
