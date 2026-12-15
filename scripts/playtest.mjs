import { preview } from 'vite'
import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { mkdir } from 'node:fs/promises'

const server = process.env.GAME_URL ? null : await preview({ preview: { host: '127.0.0.1', port: 4181 } })
const url = process.env.GAME_URL || server.resolvedUrls.local[0]
const args = process.env.VULKAN
  ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--use-angle=gl']
  : ['--enable-unsafe-swiftshader']
const browser = await chromium.launch({ args })
const failures = []
const folder = process.env.CAPTURES
if (folder) await mkdir(folder, { recursive: true })
async function play(mobile) {
  const page = await browser.newPage({
    hasTouch: mobile,
    isMobile: mobile,
    viewport: mobile ? { width: 844, height: 390 } : { width: 1366, height: 768 },
  })
  const press = (k) => page.keyboard.press(k)
  const tap = async (selector) => {
    const el = page.locator(selector).first()
    if (mobile) await el.tap()
    else await el.click()
  }
  const act = (name) => tap('[data-act="' + name + '"]:visible')
  const shot = async (name) => {
    if (folder) await page.screenshot({ path: folder + '/' + name + '.jpg', quality: 93 })
  }
  const check = async (selector, part) => {
    await page.locator(selector).filter({ hasText: part }).first().waitFor({ timeout: 45000 })
    console.log(mobile ? 'Touch' : 'Desktop', part)
  }
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(r.status() + ' ' + r.url())
  })
  await page.goto(url)
  await page.evaluate(() => document.fonts.ready)
  await act('start')
  await check('#callout button', 'Talk to ticket seller')
  if (mobile) {
    await tap('[data-key=c]')
    await check('#callout button', 'Skip to arrival')
    await shot('drive')
    await act('interact')
    await check('#place', 'France')
    await check('#toast', 'Bienvenue')
    await tap('[data-key=l]')
    await check('#panel', 'Bonjour')
    await shot('french')
    await act('purchase')
    await check('#panel', 'Prarial')
  } else {
    await shot('start')
    await act('settings')
    console.log('Graphics:', await page.locator('#panel .mini').textContent())
    await act('close')
    await press('e')
    await check('#panel', 'Buongiorno')
    await act('purchase')
    await check('#panel', 'Cit Roc')
    await act('board:0')
    await check('#place', 'Cit Roc')
    await page.keyboard.down('w')
    await page.waitForTimeout(2600)
    await page.keyboard.up('w')
    await shot('chair')
    await act('interact')
    await check('#panel', 'Choose a descent')
    await act('descend:0')
    await check('#place', 'Piste 1')
    await shot('descent')
    async function travel(tab, query) {
      await press('m')
      await tap('[data-tab="' + tab + '"]')
      const button = page.locator('[data-index]').filter({ hasText: query }).first()
      const id = await button.getAttribute('data-index')
      await button.click()
      await act('travel:' + tab + id)
    }
    await travel('runs', 'Kandahar Agnelli')
    await check('#objective', 'Join Standard')
    await act('branch')
    await check('#objective', 'Following Standard')
    await shot('junction')
    await page.keyboard.down('w')
    await check('#place', 'Standard')
    await page.keyboard.up('w')
    await page.keyboard.down('Space')
    await page.waitForTimeout(620)
    await page.keyboard.up('Space')
    await page.keyboard.down('q')
    await page.waitForTimeout(560)
    await shot('trick')
    await check('#toast', 'Indy')
    await page.keyboard.up('q')
    await shot('landing')
    await travel('huts', 'Baita Gimont')
    await check('#panel', 'Polenta')
    await act('order:0')
    await check('#callout button', 'Enjoy Polenta')
    await act('interact')
    await page.waitForTimeout(530)
    await shot('terrace')
    await check('#place', '€72')
  }
  await page.close()
}
try {
  await play(false)
  await play(true)
  assert.deepEqual(failures, [])
  console.log('Playtest passed')
} finally {
  await browser.close()
  await server?.close()
}
