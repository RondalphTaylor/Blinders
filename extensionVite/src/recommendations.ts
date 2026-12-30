import { isOutsideFocus, usesGemini } from './relevance'
import type { FocusCommand, FocusSession } from './shared/focus'

const titleSelector = [
  'a#video-title-link[href]', 'a#video-title[href]', 'a.yt-lockup-metadata-view-model__title[href]',
  'a.ytLockupMetadataViewModelTitle[href]', 'a.yt-lockup-metadata-view-model-wiz__title[href]',
  'yt-lockup-metadata-view-model h3 a[href]', 'yt-lockup-metadata-view-model a[href]:has(h3)',
].join(', ')
const shortCardSelector = [
  'ytm-shorts-lockup-view-model-v2', 'ytm-shorts-lockup-view-model',
  'ytd-shorts-lockup-view-model', 'ytd-rich-grid-slim-media', 'ytd-reel-item-renderer',
].join(', ')
const standaloneTitleSelector = '#video-title, .shortsLockupViewModelHostMetadataTitle'
const compactCardSelector = 'ytd-compact-video-renderer'
const recommendationLinkSelector = 'a[href*="/watch?"], a[href*="/shorts/"]'
const watchRecommendationsSelector = 'ytd-watch-flexy:not([hidden]) :is(#related, ytd-watch-next-secondary-results-renderer)'
const gameCardSelector = 'mini-game-card-view-model, ytd-mini-game-card-renderer, ytd-game-card-renderer'
const gameLinkSelector = 'a[href*="/playables/"]'
type CoverKey = string | HTMLElement
const covered = new Map<HTMLElement, { overlay: HTMLElement; destination: CoverKey; link?: HTMLElement }>()
const revealed = new Set<CoverKey>()
let session: FocusSession | undefined
let visit = ''
let root: HTMLElement | null = null
let observer: MutationObserver | undefined
let frame: number | undefined

function removeCover(card: HTMLElement): void {
  covered.get(card)?.overlay.remove()
  card.classList.remove('blinders-covered-card')
  covered.delete(card)
}

function cover(card: HTMLElement, destination: CoverKey, link: HTMLElement | undefined, blur: boolean, game = false): void {
  const previous = covered.get(card)
  if (previous?.destination === destination && previous.link === link && previous.overlay.parentElement === card) return
  removeCover(card)
  const overlay = document.createElement('div')
  overlay.className = 'blinders-card-cover'
  overlay.classList.toggle('blinders-card-cover--blur', blur)
  const prompt = document.createElement('div')
  prompt.className = 'blinders-card-prompt'
  const label = document.createElement('span')
  label.textContent = game ? 'YouTube game' : 'Outside your focus'
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = game ? 'Show game' : 'Show video'
  button.addEventListener('click', event => {
    event.stopPropagation()
    revealed.add(destination)
    removeCover(card)
    link?.focus()
    scan()
  })
  prompt.append(label, button)
  overlay.append(prompt)
  card.classList.add('blinders-covered-card')
  card.append(overlay)
  covered.set(card, { overlay, destination, link })
}

export function videoDestination(url: URL): string | undefined {
  if (!['https://www.youtube.com', 'https://youtube.com'].includes(url.origin)) return
  const watchId = url.searchParams.get('v')
  if (url.pathname === '/watch' && watchId) return `/watch?v=${watchId}`
  const shortId = /^\/shorts\/([^/]+)\/?$/.exec(url.pathname)?.[1]
  if (shortId) return `/shorts/${shortId}`
}

function recommendationVisit(url: URL): string {
  if (url.pathname === '/') return '/'
  if (url.pathname === '/results') return '/results' + url.search
  return url.pathname === '/watch' ? videoDestination(url) ?? '' : ''
}

window.addEventListener('click', event => {
  if (!event.isTrusted || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (!session || session.endsAt <= Date.now() || !revealed.size) return
  const link = event.composedPath().find(node => node instanceof HTMLAnchorElement)
  if (!link || !root?.contains(link) || (link.target && link.target !== '_self') || !URL.canParse(link.href)) return
  const destination = videoDestination(new URL(link.href))
  if (!destination || !revealed.has(destination)) return
  if (usesGemini && destination.startsWith('/watch?')) return
  const message: FocusCommand = { type: 'open-revealed', id: session.id, destination }
  void chrome.runtime.sendMessage(message).catch(() => {})
}, true)

function coverGames(root: HTMLElement, active: Set<HTMLElement>): void {
  for (const candidate of root.querySelectorAll<HTMLElement>(`${gameCardSelector}, ${gameLinkSelector}`)) {
    const game = candidate.closest<HTMLElement>(gameCardSelector)
    const card = game ?? candidate.closest<HTMLElement>('ytd-rich-item-renderer, yt-lockup-view-model')
    if (!card || active.has(card)) continue
    const link = candidate instanceof HTMLAnchorElement ? candidate : card.querySelector<HTMLAnchorElement>(gameLinkSelector)
    let destination: CoverKey = card
    if (link && URL.canParse(link.href)) {
      const url = new URL(link.href)
      if (url.origin === location.origin && /\/playables\/[^/]/.test(url.pathname)) destination = url.pathname
    }
    if (!game && destination === card) continue
    if (revealed.has(destination)) continue
    active.add(card)
    cover(card, destination, link ?? card.querySelector<HTMLElement>('a[href], button, [tabindex="0"]') ?? undefined, false, true)
  }
}

function scan(): void {
  if (!session || session.endsAt <= Date.now()) {
    updateRecommendations()
    return
  }
  const url = new URL(location.href)
  if (visit !== recommendationVisit(url)) {
    updateRecommendations(session, url)
    return
  }
  if (!root) return

  const onWatchPage = url.pathname === '/watch'
  const onSearch = url.pathname === '/results'
  const candidates = `${titleSelector}, ${shortCardSelector}${onWatchPage ? `, ${compactCardSelector}` : ''}`
  const active = new Set<HTMLElement>()
  if (!onSearch) coverGames(root, active)
  const videoRoot = onWatchPage && !root.matches(watchRecommendationsSelector)
    ? root.querySelector<HTMLElement>(watchRecommendationsSelector) : root
  for (const candidate of videoRoot?.querySelectorAll<HTMLElement>(candidates) ?? []) {
    if (onSearch && candidate.closest('ytd-playlist-renderer, ytd-channel-renderer, ytd-ad-slot-renderer, ytd-radio-renderer')) continue
    const standaloneCard = candidate.closest<HTMLElement>(`${shortCardSelector}, ${compactCardSelector}`)
    if (standaloneCard && standaloneCard !== candidate) continue
    const card = candidate.closest<HTMLElement>(onSearch ? 'ytd-video-renderer, ytd-rich-item-renderer' : 'ytd-rich-item-renderer')
      ?? standaloneCard ?? candidate.closest<HTMLElement>('yt-lockup-view-model, ytd-rich-grid-media')
    const titleElement = standaloneCard
      ? standaloneCard.querySelector(standaloneTitleSelector) ?? standaloneCard.querySelector('h3')
      : candidate
    const link = titleElement?.closest<HTMLAnchorElement>(recommendationLinkSelector)
      ?? standaloneCard?.querySelector<HTMLAnchorElement>(recommendationLinkSelector)
      ?? (candidate instanceof HTMLAnchorElement ? candidate : null)
    const title = titleElement?.getAttribute('title')?.trim() || titleElement?.textContent?.trim() || ''
    if (!card || active.has(card) || !link || !URL.canParse(link.href) || !/[\p{L}\p{N}]/u.test(title)) continue
    const destination = videoDestination(new URL(link.href))
    if (!destination || revealed.has(destination)) continue
    const description = usesGemini ? card.querySelector(
      '#description-text, #description, .metadata-snippet-text, yt-lockup-metadata-view-model [class*="description"]',
    )?.textContent?.trim() ?? '' : ''
    if (!isOutsideFocus(title, description)) continue
    active.add(card)
    cover(card, destination, link, onWatchPage && !usesGemini)
  }
  for (const card of covered.keys()) {
    if (!active.has(card)) removeCover(card)
  }
}

export function scheduleScan(): void {
  if (!root || frame !== undefined) return
  frame = requestAnimationFrame(() => {
    frame = undefined
    scan()
  })
}

export function updateRecommendations(active?: FocusSession, url = new URL(location.href)): void {
  const nextVisit = active ? recommendationVisit(url) : ''
  const nextRoot = nextVisit === '/' ? document.body
    : nextVisit && url.pathname === '/results' ? document.querySelector<HTMLElement>('ytd-search:not([hidden])')
    : nextVisit ? document.querySelector<HTMLElement>('ytd-watch-flexy:not([hidden]) #secondary')
      ?? document.querySelector<HTMLElement>(watchRecommendationsSelector) : null
  const sameVisit = session?.id === active?.id && visit === nextVisit
  if (sameVisit && root === nextRoot) {
    if (session !== active) {
      session = active
      if (root) scan()
    }
    return
  }
  observer?.disconnect()
  observer = undefined
  if (frame !== undefined) cancelAnimationFrame(frame)
  frame = undefined
  for (const card of covered.keys()) removeCover(card)
  if (!sameVisit) revealed.clear()
  session = active
  visit = nextVisit
  root = nextRoot
  if (!root) return

  observer = new MutationObserver(scheduleScan)
  observer.observe(root, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['href', 'title'],
  })
  scan()
}
