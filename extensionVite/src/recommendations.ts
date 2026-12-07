import { isUnrelatedTitle } from './classifier'
import type { FocusSession } from './shared/focus'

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
const covered = new Map<HTMLElement, { overlay: HTMLElement; videoId: string; link: HTMLAnchorElement }>()
const revealed = new Set<string>()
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

function cover(card: HTMLElement, videoId: string, link: HTMLAnchorElement, blur: boolean): void {
  const previous = covered.get(card)
  if (previous?.videoId === videoId && previous.link === link && previous.overlay.parentElement === card) return
  removeCover(card)
  const overlay = document.createElement('div')
  overlay.className = 'blinders-card-cover'
  overlay.classList.toggle('blinders-card-cover--blur', blur)
  const label = document.createElement('span')
  label.textContent = 'Outside your focus'
  const button = document.createElement('button')
  button.type = 'button'
  button.textContent = 'Reveal'
  button.setAttribute('aria-label', 'Reveal covered recommendation')
  button.addEventListener('click', event => {
    event.stopPropagation()
    revealed.add(videoId)
    removeCover(card)
    link.focus()
    scan()
  })
  overlay.append(label, button)
  card.classList.add('blinders-covered-card')
  card.append(overlay)
  covered.set(card, { overlay, videoId, link })
}

function recommendationVisit(url: URL): string {
  if (url.pathname === '/') return '/'
  const videoId = url.searchParams.get('v')
  return url.pathname === '/watch' && videoId ? `/watch?v=${videoId}` : ''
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
  const candidates = `${titleSelector}, ${shortCardSelector}${onWatchPage ? `, ${compactCardSelector}` : ''}`
  const active = new Set<HTMLElement>()
  for (const candidate of root.querySelectorAll<HTMLElement>(candidates)) {
    const standaloneCard = candidate.closest<HTMLElement>(`${shortCardSelector}, ${compactCardSelector}`)
    if (standaloneCard && standaloneCard !== candidate) continue
    const card = candidate.closest<HTMLElement>('ytd-rich-item-renderer')
      ?? standaloneCard ?? candidate.closest<HTMLElement>('yt-lockup-view-model, ytd-rich-grid-media')
    const titleElement = standaloneCard
      ? standaloneCard.querySelector(standaloneTitleSelector) ?? standaloneCard.querySelector('h3')
      : candidate
    const link = titleElement?.closest<HTMLAnchorElement>(recommendationLinkSelector)
      ?? standaloneCard?.querySelector<HTMLAnchorElement>(recommendationLinkSelector)
      ?? (candidate instanceof HTMLAnchorElement ? candidate : null)
    const title = titleElement?.getAttribute('title')?.trim() || titleElement?.textContent?.trim() || ''
    if (!card || active.has(card) || !link || !URL.canParse(link.href) || !/[\p{L}\p{N}]/u.test(title)) continue
    const destination = new URL(link.href)
    if (!['https://www.youtube.com', 'https://youtube.com'].includes(destination.origin)) continue
    const videoId = destination.pathname === '/watch' ? destination.searchParams.get('v') : /^\/shorts\/([^/]+)\/?$/.exec(destination.pathname)?.[1]
    if (!videoId || revealed.has(videoId)) continue
    if (!isUnrelatedTitle(title, session)) continue
    active.add(card)
    cover(card, videoId, link, onWatchPage)
  }
  for (const card of covered.keys()) {
    if (!active.has(card)) removeCover(card)
  }
}

export function updateRecommendations(active?: FocusSession, url = new URL(location.href)): void {
  const nextVisit = active ? recommendationVisit(url) : ''
  const nextRoot = nextVisit === '/' ? document.body
    : nextVisit ? document.querySelector<HTMLElement>(watchRecommendationsSelector) : null
  const sameVisit = session?.id === active?.id && visit === nextVisit
  if (sameVisit && root === nextRoot) return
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

  observer = new MutationObserver(() => {
    if (frame !== undefined) return
    frame = requestAnimationFrame(() => {
      frame = undefined
      scan()
    })
  })
  observer.observe(root, {
    subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['href', 'title'],
  })
  scan()
}
