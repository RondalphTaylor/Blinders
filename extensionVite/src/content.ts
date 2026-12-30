import { classify } from './classifier'
import type { Reason, VideoContext } from './classifier'
import type { FocusCommand, FocusReply, FocusSession } from './shared/focus'
import { scheduleScan, updateRecommendations, videoDestination } from './recommendations'
import { prepareRelevance, usesGemini } from './relevance'

let session: FocusSession | undefined
let visit = ''
let dismissed = false
let recorded = false
let host: HTMLElement | undefined
let timer: number | undefined
let pendingReveal: Promise<FocusReply> | undefined

function context(url: URL): VideoContext {
  const id = url.searchParams.get('v')
  const playerTitle = document.querySelector<HTMLAnchorElement>('#movie_player .ytp-title-link')
  const linkedTitle = playerTitle?.textContent?.trim()
  if (playerTitle?.href && new URL(playerTitle.href).searchParams.get('v') === id && linkedTitle) {
    return { url, title: linkedTitle, metadataId: id }
  }
  const container = document.querySelector('ytd-watch-flexy:not([hidden])')
  const heading = container?.querySelector('#title h1, h1.title')?.textContent?.trim()
  const tabTitle = document.title.replace(/^\(\d+\)\s*/, '').replace(/\s*[-–]\s*YouTube\s*$/, '').trim()
  return { url, title: heading === tabTitle ? tabTitle : '', metadataId: container?.getAttribute('video-id') ?? null }
}

function closeWall(): void {
  host?.remove()
  host = undefined
}
function showWall(active: FocusSession, reason: Reason): void {
  if (!host) {
    host = document.createElement('div')
    host.dataset.blindersIntervention = ''
    const shadow = host.attachShadow({ mode: 'closed' })
    shadow.innerHTML = `<style>
      dialog {color-scheme:light;border:0;border-radius:16px;padding:32px;width:min(380px,75vw);background:#fff;color:#000;font:16px/1.5 system-ui}
      dialog::backdrop {background:#000e}
      h2 {line-height:1.2;overflow-wrap:anywhere} small {font-weight:650}
      button {display:block;width:100%;padding:11px;border:1px solid #000;border-radius:7px;background:#fff;color:#000;font:inherit;cursor:pointer}
      button:first-of-type {background:#000;color:#fff;margin-bottom:8px}
      button:focus-visible {outline:2px solid #000;outline-offset:3px}
    </style><dialog aria-labelledby="objective"><small>Blinders · Your objective</small><h2 id="objective"></h2><p></p>
    <button>Return to YouTube home</button><button>Continue this once</button></dialog>`
    const dialog = shadow.querySelector('dialog')!
    dialog.querySelector('h2')!.textContent = active.objective
    dialog.querySelector('p')!.textContent = reason === 'shorts' ? 'Shorts are paused during this session.'
      : 'This video title does not match your focus terms.'
    dialog.oncancel = event => event.preventDefault()
    const [leave, override] = dialog.querySelectorAll('button')
    leave.onclick = () => location.replace('/')
    override.onclick = () => { dismissed = true; closeWall() }
    document.documentElement.append(host)
    dialog.showModal()
    if (!recorded) {
      recorded = true
      void chrome.runtime.sendMessage({ type: 'intervention', id: active.id })
    }
  }
  document.querySelectorAll('video').forEach(video => { if (!video.paused) video.pause() })
}

function evaluate(): void {
  if (!session || session.endsAt <= Date.now()) {
    prepareRelevance(undefined, scheduleScan)
    pendingReveal = undefined
    updateRecommendations()
    closeWall()
    return
  }
  const url = new URL(location.href)
  updateRecommendations(session, url)
  const next = JSON.stringify([session.id, url.pathname, url.searchParams.get('v')])
  if (visit !== next) {
    visit = next
    dismissed = false
    recorded = false
    pendingReveal = undefined
    closeWall()
    const destination = videoDestination(url)
    if (destination && !(usesGemini && url.pathname === '/watch')) {
      const message: FocusCommand = { type: 'consume-reveal', id: session.id, destination }
      const check: Promise<FocusReply> = chrome.runtime.sendMessage(message)
      pendingReveal = check
      void check.then(result => {
        if (pendingReveal === check && result.ok && result.allowed) dismissed = true
      }).catch(() => {}).finally(() => {
        if (pendingReveal !== check) return
        pendingReveal = undefined
        evaluate()
      })
    }
  }
  if (dismissed || pendingReveal || (usesGemini && url.pathname === '/watch')) return
  const page = url.pathname === '/watch' ? context(url) : { url, title: '', metadataId: null }
  const reason = classify(page, session, Date.now())
  if (reason) showWall(session, reason)
  else closeWall()
}

function activate(value?: FocusSession): void {
  session = value
  prepareRelevance(value, scheduleScan)
  window.clearInterval(timer)
  if (session && session.endsAt > Date.now()) timer = window.setInterval(evaluate, 750)
  evaluate()
}
let updated = false
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.session) { updated = true; activate(changes.session.newValue) }
})
void chrome.storage.local.get('session').then(data => { if (!updated) activate(data.session) })
document.addEventListener('yt-navigate-finish', evaluate)
window.addEventListener('popstate', evaluate)
window.addEventListener('pageshow', event => {
  if (!event.persisted) return
  visit = ''
  evaluate()
})
document.addEventListener('play', event => {
  if (host && event.target instanceof HTMLVideoElement) event.target.pause()
}, true)
