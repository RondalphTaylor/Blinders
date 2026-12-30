// Exercise the production manifest, popup, worker, and content script on offline YouTube fixtures.
import { strict as assert } from 'node:assert'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'

const profile = await mkdtemp(join(tmpdir(), 'blinders-test-'))
const dist = resolve('dist')
const { version } = JSON.parse(await readFile('public/manifest.json', 'utf8'))
let browser
async function launch() {
  browser = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', headless: true,
    args: ['--disable-extensions-except=' + dist, '--load-extension=' + dist],
  })
  const worker = browser.serviceWorkers()[0] ?? await browser.waitForEvent('serviceworker')
  const popup = await browser.newPage()
  await popup.goto(new URL('index.html', worker.url()).href)
  assert.equal(await popup.evaluate(() => chrome.runtime.getManifest().version), version)
  await popup.locator('header').getByText('YouTube focus · v' + version, { exact: true }).waitFor()
  console.log('Verified installed Blinders v' + version + ' and popup version.')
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
async function testGemini(popup) {
  const requests = []
  await browser.route('http://127.0.0.1:8765/youtube/**', route => {
    requests.push({ url: route.request().url(), body: route.request().postDataJSON() })
    if (requests.length > 1) return route.fulfill({ status: 503 })
    return route.fulfill({ json: { core: ['WAL replay'], related: ['SQL'], supporting: [], exclusions: [], intent: 'troubleshooting' } })
  })
  const objective = 'Fix PostgreSQL replication lag'
  await popup.getByLabel('Objective').fill(objective)
  await popup.getByLabel('Video keywords').fill('SQL')
  await popup.getByRole('button', { name: 'Start focus session' }).click()
  const [home, secondTab] = await Promise.all([browser.newPage(), browser.newPage()])
  await Promise.all([home, secondTab].map(async page => {
    await page.goto('https://www.youtube.com/')
    await page.locator('#music').getByRole('button', { name: 'Show video' }).waitFor()
  }))
  await popup.waitForFunction(async () => (await chrome.storage.session.get('youtubeFocusRulesV3')).youtubeFocusRulesV3?.length)
  await home.locator('#relevant .blinders-card-cover').waitFor()
  await home.evaluate(() => {
    const spacer = document.createElement('div')
    spacer.style.height = '2000px'
    document.body.append(spacer)
    window.addEventListener('scroll', () => {
      const shelf = document.createElement('ytd-rich-section-renderer')
      shelf.innerHTML = `<mini-game-card-view-model id="game" style="display:block;width:280px;height:100px">
        <a href="/playables/game/test">SQL Puzzle</a></mini-game-card-view-model>
        <mini-game-card-view-model id="game-without-link" style="display:block;width:280px;height:100px">
          <button>Play arcade</button></mini-game-card-view-model>
        <ytd-rich-item-renderer id="adjacent"><a id="video-title-link" href="/watch?v=wal">Recovery overview</a>
          <span id="description">How WAL replay works</span></ytd-rich-item-renderer>
        <ytd-rich-item-renderer id="new-miss"><a id="video-title-link" href="/watch?v=cats">Funny cats</a></ytd-rich-item-renderer>`
      document.body.append(shelf)
    }, { once: true })
    window.scrollTo(0, document.body.scrollHeight)
  })
  await home.locator('#new-miss').getByRole('button', { name: 'Show video' }).waitFor()
  await home.locator('#game-without-link').getByRole('button', { name: 'Show game' }).waitFor()
  assert.equal(await home.locator('#adjacent .blinders-card-cover').count(), 0)
  await home.locator('#game').getByRole('button', { name: 'Show game' }).click()
  await home.getByRole('link', { name: 'SQL Puzzle' }).waitFor()
  await home.locator('#new-miss').getByRole('button', { name: 'Show video' }).click()
  await home.getByRole('link', { name: 'Funny cats' }).waitFor()
  await secondTab.goto('https://www.youtube.com/watch?v=b')
  await secondTab.evaluate(() => {
    document.title = 'Live music - YouTube'
    document.querySelector('h1').textContent = 'Live music'
    document.querySelector('ytd-watch-flexy').setAttribute('video-id', 'b')
  })
  await secondTab.locator('#suggestion-unrelated').getByRole('button', { name: 'Show video' }).waitFor()
  assert.equal(await secondTab.locator('[data-blinders-intervention]').count(), 0)
  assert.deepEqual(requests, [{ url: 'http://127.0.0.1:8765/youtube/focus-rules', body: { objective, keywords: 'SQL' } }])
  const keyword = popup.getByRole('textbox', { name: 'Add a keyword or phrase' })
  await keyword.fill('cats')
  await keyword.press('Enter')
  await home.locator('#relevant .blinders-card-cover').waitFor({ state: 'detached' })
  await secondTab.locator('#suggestion-unrelated .blinders-card-cover').waitFor({ state: 'detached' })
  await popup.waitForFunction(async () => (await chrome.storage.session.get('youtubeFocusRulesV3')).youtubeFocusRulesV3?.length === 2)
  assert.equal(requests.length, 2)
  await popup.getByRole('button', { name: 'End session' }).click()
  await home.locator('.blinders-card-cover').first().waitFor({ state: 'detached' })
  console.log('Passed: shared Gemini rule cache, local scroll filtering, Playables, and video overrides.')
}

async function testKeywordMode(popup) {
  const watch = await browser.newPage()
  await watch.goto('https://www.youtube.com/watch?v=a')
  await popup.getByLabel('Objective').fill('Prepare for databases')
  await popup.getByLabel('Video keywords').fill('SQL')
  await popup.getByLabel('Duration in minutes').fill('40')
  await popup.getByRole('button', { name: 'Save preset', exact: true }).click()
  await popup.getByRole('status').filter({ hasText: 'Preset saved.' }).waitFor()
  const storedPresets = () => popup.evaluate(async () => (await chrome.storage.local.get('presets')).presets)
  const [databasePreset] = await storedPresets()
  assert.deepEqual(databasePreset, { id: databasePreset.id, objective: 'Prepare for databases', keywords: ['SQL'], minutes: 40 })
  assert.equal(await popup.evaluate(async () => (await chrome.storage.local.get('session')).session), undefined)
  await popup.reload()
  await popup.getByLabel('Focus preset').selectOption(databasePreset.id)
  assert.equal(await popup.getByLabel('Objective').inputValue(), 'Prepare for databases')
  assert.equal(await popup.getByLabel('Video keywords').inputValue(), 'SQL')
  assert.equal(await popup.getByLabel('Duration in minutes').inputValue(), '40')
  await popup.getByRole('button', { name: 'Start focus session' }).click()
  await popup.getByRole('button', { name: 'End session' }).waitFor()
  const count = n => popup.locator('footer').filter({ hasText: new RegExp('^' + n + ' total') }).waitFor()
  const session = () => popup.evaluate(async () => (await chrome.storage.local.get('session')).session)
  const originalSession = await session()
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
  await popup.getByRole('textbox', { name: 'Add a keyword or phrase' }).fill('guitar')
  await popup.getByRole('button', { name: 'Add', exact: true }).click()
  await blur('#suggestion-loading').waitFor({ state: 'detached' })
  assert.deepEqual(await session(), { ...originalSession, keywords: ['SQL', 'guitar'] })
  await popup.getByRole('button', { name: 'Save as preset', exact: true }).click()
  await popup.getByRole('status').filter({ hasText: 'Preset saved.' }).waitFor()
  const [unchangedPreset, refinedPreset] = await storedPresets()
  assert.deepEqual(unchangedPreset, databasePreset)
  assert.deepEqual(refinedPreset, { id: refinedPreset.id, objective: 'Prepare for databases', keywords: ['SQL', 'guitar'], minutes: 40 })
  await popup.getByRole('button', { name: 'Remove guitar', exact: true }).click()
  await blur('#suggestion-loading').waitFor()
  assert.deepEqual(await session(), originalSession)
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
  const prompt = cover('#short-unrelated').locator('.blinders-card-prompt')
  assert.equal(await prompt.evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(255, 255, 255)')
  await home.evaluate(() => document.documentElement.setAttribute('dark', ''))
  assert.equal(await prompt.evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(15, 15, 15)')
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
  await cover('#short-unrelated').getByRole('button').click()
  await home.getByRole('link', { name: 'Watch skating Short' }).press('Enter')
  await home.waitForURL('**/shorts/skate?feature=share')
  await home.waitForTimeout(900)
  assert.equal(await home.locator('[data-blinders-intervention]').count(), 0)
  await home.close()

  const revealedLink = watch.getByRole('link', { name: 'Funny cats' })
  await revealedLink.evaluate(link => link.addEventListener('click', event => {
    event.preventDefault()
    history.pushState({}, '', link.href)
    document.title = 'Funny cats - YouTube'
    document.querySelector('h1').textContent = 'Funny cats'
    document.querySelector('ytd-watch-flexy').setAttribute('video-id', 'cats')
    document.dispatchEvent(new Event('yt-navigate-finish'))
  }, { once: true }))
  await revealedLink.press('Enter')
  await watch.waitForURL('**/watch?v=cats')
  await watch.waitForTimeout(1000)
  assert.equal(await watch.locator('[data-blinders-intervention]').count(), 0)
  assert.deepEqual(await popup.evaluate(() => chrome.storage.session.get(null)), {})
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
  await popup.getByRole('textbox', { name: 'Add a keyword or phrase' }).fill('music')
  await popup.getByRole('textbox', { name: 'Add a keyword or phrase' }).press('Enter')
  await wall.waitFor({ state: 'detached' })
  await popup.getByRole('button', { name: 'Remove music', exact: true }).click()
  await wall.waitFor({ state: 'attached' })
  await count(1)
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
  await shorts.goto('https://www.youtube.com/shorts/skate?feature=share')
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
  assert.deepEqual(await popup.evaluate(() => chrome.storage.local.get(null)), { interventions: 3, presets: [databasePreset, refinedPreset] })
  await popup.getByLabel('Focus preset').selectOption(refinedPreset.id)
  assert.equal(await popup.getByLabel('Video keywords').inputValue(), 'SQL, guitar')
  await popup.getByLabel('Duration in minutes').fill('15')
  await popup.getByRole('button', { name: 'Update preset' }).click()
  await popup.getByRole('status').filter({ hasText: 'Preset saved.' }).waitFor()
  assert.deepEqual(await storedPresets(), [databasePreset, { ...refinedPreset, minutes: 15 }])
  await popup.getByRole('button', { name: 'Remove preset' }).click()
  await popup.getByRole('status').filter({ hasText: 'Preset removed.' }).waitFor()
  assert.deepEqual(await storedPresets(), [databasePreset])
  console.log('Passed: saved and reused focus presets, live snapshots, persistence, updates and removal, plus YouTube focus flows.')
  return popup
}

async function testSearch(popup, gemini) {
  const requests = []
  await browser.route('http://127.0.0.1:8765/youtube/**', route => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ json: { core: ['Pandas', 'PySpark'], related: ['Python'], supporting: [],
      exclusions: ['data engineering'], intent: 'educational' } })
  })
  const objective = 'Learn Python for data science'
  await popup.reload()
  await popup.getByLabel('Objective').fill(objective)
  await popup.getByLabel('Video keywords').fill('')
  await popup.getByRole('button', { name: 'Start focus session' }).click()
  await popup.getByRole('button', { name: 'End session' }).waitFor()
  const page = await browser.newPage()
  await page.route('https://www.youtube.com/results**', route => route.fulfill({
    contentType: 'text/html', body: `
      <style>ytd-video-renderer{display:block;height:140px}</style>
      <input aria-label="Search"><ytd-search>
      <ytd-video-renderer id="engineering"><a id="video-title" href="/watch?v=a">Data Engineering Course</a></ytd-video-renderer>
      <ytd-video-renderer id="miss"><a id="video-title" href="/watch?v=b">Funny cats</a></ytd-video-renderer>
      <ytd-video-renderer id="snippet"><a id="video-title" href="/watch?v=c">My workflow</a>
        <span class="metadata-snippet-text">Using PySpark</span></ytd-video-renderer>
      <ytd-video-renderer id="broad"><a id="video-title" href="/watch?v=d">Python basics</a></ytd-video-renderer>
      <ytd-channel-renderer>Music channel</ytd-channel-renderer></ytd-search>`,
  }))
  await page.goto('https://www.youtube.com/results?search_query=python')
  await page.getByLabel('Search').fill('data engineering')
  const reveal = page.locator('#miss').getByRole('button', { name: 'Show video' })
  await reveal.waitFor()
  if (gemini) {
    await page.locator('#broad .blinders-card-cover').waitFor()
    await page.locator('#snippet .blinders-card-cover').waitFor({ state: 'detached' })
    await page.locator('#engineering .blinders-card-cover').waitFor()
  } else {
    assert.equal(await page.locator('#engineering .blinders-card-cover').count(), 0)
  }
  await reveal.click()
  await page.getByRole('link', { name: 'Funny cats' }).waitFor()
  await page.evaluate(() => {
    history.pushState({}, '', '/results?search_query=data+engineering')
    document.dispatchEvent(new Event('yt-navigate-finish'))
  })
  await reveal.waitFor()
  await page.evaluate(() => document.querySelector('ytd-search').insertAdjacentHTML('beforeend',
    '<ytd-video-renderer id="late"><a id="video-title" href="/watch?v=e">Football</a></ytd-video-renderer>'))
  await page.locator('#late .blinders-card-cover').waitFor()
  assert.deepEqual(requests, gemini ? [{ objective, keywords: '' }] : [])
  await popup.getByRole('button', { name: 'End session' }).click()
  await page.locator('.blinders-card-cover').first().waitFor({ state: 'detached' })
  console.log('Passed: search filtering, query changes, reveal, dynamic results and cleanup.')
}

try {
  let popup = await launch()
  if (process.argv.includes('--gemini')) await testGemini(popup)
  else popup = await testKeywordMode(popup)
  await testSearch(popup, process.argv.includes('--gemini'))
} finally {
  await browser?.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 3 })
}
