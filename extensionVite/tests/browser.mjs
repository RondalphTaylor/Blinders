// Exercise the production manifest, popup, worker, and content script on offline YouTube fixtures.
import { strict as assert } from 'node:assert'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'

const profile = await mkdtemp(join(tmpdir(), 'blinders-test-'))
const dist = resolve('dist')
let browser
async function launch() {
  browser = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true,
    args: ['--disable-extensions-except=' + dist, '--load-extension=' + dist],
  })
  const worker = browser.serviceWorkers()[0] ?? await browser.waitForEvent('serviceworker')
  const popup = await browser.newPage()
  await popup.goto(new URL('index.html', worker.url()).href)
  await browser.route('https://www.youtube.com/**', route => route.fulfill({
    contentType: 'text/html', body: '<title>SQL lecture - YouTube</title><ytd-watch-flexy video-id="a"><div id="title"><h1>SQL lecture</h1></div></ytd-watch-flexy>',
  }))
  return popup
}
try {
  let popup = await launch()
  const watch = await browser.newPage()
  await watch.goto('https://www.youtube.com/watch?v=a')
  await popup.getByLabel('Objective').fill('Prepare for databases')
  await popup.getByLabel('Video keywords').fill('SQL')
  await popup.getByRole('button', { name: 'Start focus session' }).click()
  await popup.getByRole('button', { name: 'End session' }).waitFor()
  const count = n => popup.locator('footer').filter({ hasText: new RegExp('^' + n + ' total') }).waitFor()
  await watch.waitForTimeout(1000)
  await count(0)
  await watch.evaluate(() => {
    history.pushState({}, '', '/watch?v=b')
    document.dispatchEvent(new Event('yt-navigate-finish'))
  })
  await watch.waitForTimeout(900)
  await count(0)
  await watch.evaluate(() => {
    document.title = 'Live music - YouTube'
    document.querySelector('h1').textContent = 'Live music'
    document.querySelector('ytd-watch-flexy').setAttribute('video-id', 'b')
  })
  await count(1)
  const wall = watch.locator('[data-blinders-intervention]')
  await wall.waitFor({ state: 'attached' })
  await watch.keyboard.press('Tab')
  await watch.keyboard.press('Enter')
  await wall.waitFor({ state: 'detached' })
  assert.ok(watch.url().endsWith('v=b'))
  await watch.evaluate(() => {
    history.pushState({}, '', '/shorts/c')
    document.dispatchEvent(new Event('yt-navigate-finish'))
  })
  await count(2)
  await watch.keyboard.press('Enter')
  await watch.waitForURL('https://www.youtube.com/')
  await browser.close()
  popup = await launch()
  await popup.getByRole('button', { name: 'End session' }).waitFor()
  await count(2)
  const shorts = await browser.newPage()
  await shorts.goto('https://www.youtube.com/shorts/d')
  await count(3)
  await popup.getByRole('button', { name: 'End session' }).click()
  await popup.getByRole('button', { name: 'Start focus session' }).waitFor()
  await shorts.locator('[data-blinders-intervention]').waitFor({ state: 'detached' })
  await shorts.reload()
  await shorts.waitForTimeout(1000)
  await count(3)
  assert.deepEqual(await popup.evaluate(() => chrome.storage.local.get(null)), { interventions: 3 })
  console.log('Passed: popup, relevant video, SPA metadata, override, Shorts, return, profile restart, local count and end.')
} finally {
  await browser?.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}
