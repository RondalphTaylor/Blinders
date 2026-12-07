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
  await browser.route('https://www.youtube.com/**', route => {
    const home = new URL(route.request().url()).pathname === '/'
    const body = home ? `<input aria-label="Search">
      <style>ytd-rich-item-renderer,yt-lockup-view-model,ytm-shorts-lockup-view-model-v2,ytd-reel-item-renderer{display:block;width:280px;height:140px}</style>
      <ytd-rich-item-renderer id="relevant"><a id="video-title-link" href="/watch?v=a">SQL lecture</a></ytd-rich-item-renderer>
      <ytd-rich-item-renderer id="music"><a class="yt-lockup-metadata-view-model__title" href="/watch?v=b">Live music</a></ytd-rich-item-renderer>
      <ytd-rich-item-renderer id="loading"><a id="video-title-link" href="/watch?v=c"></a></ytd-rich-item-renderer>
      <yt-lockup-view-model id="standalone"><yt-lockup-metadata-view-model>
        <h3><a href="/watch?v=e" title="Movie trailers"></a></h3>
      </yt-lockup-metadata-view-model></yt-lockup-view-model>
      <grid-shelf-view-model aria-label="Shorts">
        <ytm-shorts-lockup-view-model-v2 id="short-relevant">
          <a href="/shorts/sql">Thumbnail</a>
          <h3 class="shortsLockupViewModelHostMetadataTitle">SQL in 30 seconds</h3>
        </ytm-shorts-lockup-view-model-v2>
        <ytm-shorts-lockup-view-model-v2 id="short-unrelated">
          <a href="/shorts/skate?feature=share" aria-label="Watch skating Short">Thumbnail</a>
          <h3 class="shortsLockupViewModelHostMetadataTitle">Skateboarding tricks</h3>
        </ytm-shorts-lockup-view-model-v2>
        <ytm-shorts-lockup-view-model-v2 id="short-loading">
          <a href="/shorts/loading">Thumbnail</a><h3></h3>
        </ytm-shorts-lockup-view-model-v2>
      </grid-shelf-view-model>
      <ytd-reel-shelf-renderer>
        <ytd-reel-item-renderer id="short-legacy">
          <a id="thumbnail" href="/shorts/pets">Thumbnail</a>
          <span id="video-title" title="Funny pets"></span>
        </ytd-reel-item-renderer>
      </ytd-reel-shelf-renderer>`
      : `<title>SQL lecture - YouTube</title>
      <style>yt-lockup-view-model,ytd-compact-video-renderer{display:block;width:320px;height:90px}</style>
      <ytd-watch-flexy video-id="a">
        <div id="title"><h1>SQL lecture</h1></div>
        <yt-lockup-view-model id="outside-rail"><a id="video-title-link" href="/watch?v=extra">Outside the recommendations list</a></yt-lockup-view-model>
        <div id="related"><ytd-watch-next-secondary-results-renderer>
          <yt-lockup-view-model id="suggestion-relevant">
            <yt-lockup-metadata-view-model><h3><a href="/watch?v=joins">SQL joins</a></h3></yt-lockup-metadata-view-model>
          </yt-lockup-view-model>
          <yt-lockup-view-model id="suggestion-unrelated">
            <yt-lockup-metadata-view-model><h3><a href="/watch?v=cats">Funny cats</a></h3></yt-lockup-metadata-view-model>
          </yt-lockup-view-model>
          <ytd-compact-video-renderer id="suggestion-compact">
            <a id="thumbnail" href="/watch?v=football">Thumbnail</a>
            <a class="yt-simple-endpoint" href="/watch?v=football"><h3><span id="video-title" title="Football highlights"></span></h3></a>
          </ytd-compact-video-renderer>
          <yt-lockup-view-model id="suggestion-loading">
            <yt-lockup-metadata-view-model><h3><a href="/watch?v=guitar"></a></h3></yt-lockup-metadata-view-model>
          </yt-lockup-view-model>
        </ytd-watch-next-secondary-results-renderer></div>
      </ytd-watch-flexy>`
    return route.fulfill({ contentType: 'text/html', body })
  })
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
  const blur = card => watch.locator(card + ' .blinders-card-cover--blur')
  await blur('#suggestion-unrelated').waitFor()
  await blur('#suggestion-compact').waitFor()
  assert.equal(await watch.locator('#suggestion-relevant .blinders-card-cover, #outside-rail .blinders-card-cover, #suggestion-loading .blinders-card-cover').count(), 0)
  const blurredContent = watch.locator('#suggestion-unrelated yt-lockup-metadata-view-model')
  assert.equal(await blurredContent.evaluate(element => getComputedStyle(element).filter), 'blur(10px)')
  assert.equal(await blurredContent.locator('a').evaluate(link => {
    link.focus()
    return document.activeElement === link
  }), false)
  await blur('#suggestion-unrelated').getByRole('button').press('Enter')
  assert.equal(await blurredContent.evaluate(element => getComputedStyle(element).filter), 'none')
  assert.equal(await watch.evaluate(() => document.activeElement?.getAttribute('href')), '/watch?v=cats')
  await watch.locator('#suggestion-loading a').evaluate(link => { link.textContent = 'Guitar lessons' })
  await blur('#suggestion-loading').waitFor()
  assert.equal(await blur('#suggestion-unrelated').count(), 0)
  const home = await browser.newPage()
  await home.goto('https://www.youtube.com/')
  const cover = card => home.locator(card + ' .blinders-card-cover')
  await cover('#music').waitFor()
  await cover('#standalone').waitFor()
  await cover('#short-unrelated').waitFor()
  await cover('#short-legacy').waitFor()
  assert.equal(await cover('#relevant').count(), 0)
  assert.equal(await cover('#loading').count(), 0)
  assert.equal(await cover('#short-relevant').count(), 0)
  assert.equal(await cover('#short-loading').count(), 0)
  assert.equal(await home.getByRole('link', { name: 'Watch skating Short' }).count(), 0)
  await cover('#short-unrelated').getByRole('button').click()
  assert.equal(await home.evaluate(() => document.activeElement?.getAttribute('href')), '/shorts/skate?feature=share')
  await home.locator('#short-loading h3').evaluate(title => { title.textContent = 'Baking cookies' })
  await cover('#short-loading').waitFor()
  await home.locator('#short-loading').evaluate(card => {
    card.querySelector('a').href = '/shorts/sql-joins'
    card.querySelector('h3').textContent = 'SQL joins'
  })
  await cover('#short-loading').waitFor({ state: 'detached' })
  assert.equal(await cover('#short-unrelated').count(), 0)
  assert.equal(await home.getByRole('link', { name: 'Live music' }).count(), 0)
  await home.getByRole('textbox', { name: 'Search' }).fill('SQL')
  await cover('#music').getByRole('button').click()
  await home.getByRole('link', { name: 'Live music' }).waitFor()
  await home.evaluate(() => {
    const card = document.querySelector('#music').cloneNode(true)
    card.id = 'new-card'
    const title = card.querySelector('a')
    title.href = '/watch?v=d'
    title.textContent = 'Gaming highlights'
    document.body.append(card)
  })
  await cover('#new-card').waitFor()
  await home.evaluate(() => {
    history.pushState({}, '', '/results?search_query=SQL')
    document.dispatchEvent(new Event('yt-navigate-finish'))
  })
  await cover('#new-card').waitFor({ state: 'detached' })
  await cover('#short-legacy').waitFor({ state: 'detached' })
  await home.goBack()
  await cover('#new-card').waitFor()
  await cover('#short-unrelated').waitFor()
  await watch.waitForTimeout(1000)
  await count(0)
  await watch.evaluate(() => {
    history.pushState({}, '', '/watch?v=b')
    document.dispatchEvent(new Event('yt-navigate-finish'))
  })
  await blur('#suggestion-unrelated').waitFor()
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
  await blur('#suggestion-unrelated').waitFor({ state: 'detached' })
  await count(2)
  await watch.keyboard.press('Enter')
  await watch.waitForURL('https://www.youtube.com/')
  await browser.close()
  popup = await launch()
  await popup.getByRole('button', { name: 'End session' }).waitFor()
  await count(2)
  const restartedHome = await browser.newPage()
  await restartedHome.goto('https://www.youtube.com/')
  const restartedCover = restartedHome.locator('#music .blinders-card-cover')
  await restartedCover.waitFor()
  const restartedShortCover = restartedHome.locator('#short-unrelated .blinders-card-cover')
  await restartedShortCover.waitFor()
  const restartedWatch = await browser.newPage()
  await restartedWatch.goto('https://www.youtube.com/watch?v=a')
  const restartedBlur = restartedWatch.locator('#suggestion-unrelated .blinders-card-cover--blur')
  await restartedBlur.waitFor()
  const shorts = await browser.newPage()
  await shorts.goto('https://www.youtube.com/shorts/d')
  await count(3)
  await popup.getByRole('button', { name: 'End session' }).click()
  await popup.getByRole('button', { name: 'Start focus session' }).waitFor()
  await restartedCover.waitFor({ state: 'detached' })
  await restartedShortCover.waitFor({ state: 'detached' })
  await restartedBlur.waitFor({ state: 'detached' })
  await shorts.locator('[data-blinders-intervention]').waitFor({ state: 'detached' })
  await shorts.reload()
  await shorts.waitForTimeout(1000)
  await count(3)
  assert.deepEqual(await popup.evaluate(() => chrome.storage.local.get(null)), { interventions: 3 })
  console.log('Passed: homepage covers, watch suggestion blur, reveal, dynamic cards, navigation, interventions, profile restart and session end.')
} finally {
  await browser?.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}
