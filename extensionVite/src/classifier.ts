import type { FocusSession } from './shared/focus'

// Only classify a watch page when its metadata belongs to the requested video.
export interface VideoContext { url: URL; title: string; metadataId: string | null }
export type Reason = 'shorts' | 'unrelated'
const stop = new Set('a an the in of to for on at and or i my learn learning study studying review watch video videos about understand finish prepare work with how introduction tutorial'.split(' '))
function words(text: string): string[] {
  return text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? []
}
export function isUnrelatedTitle(title: string, session: FocusSession): boolean {
  const terms = session.keywords.length ? session.keywords : words(session.objective).filter(word => !stop.has(word))
  const normalized = ' ' + words(title).join(' ') + ' '
  const phrases = terms.map(term => words(term).join(' ')).filter(Boolean)
  return phrases.length > 0 && !phrases.some(term => normalized.includes(' ' + term + ' '))
}
export function classify(page: VideoContext, session: FocusSession, now: number): Reason | null {
  const { url, title, metadataId } = page
  if (session.endsAt <= now || !['https://www.youtube.com', 'https://youtube.com'].includes(url.origin)) return null
  if (/^\/shorts(?:\/|$)/.test(url.pathname)) return 'shorts'
  const id = url.searchParams.get('v')
  if (url.pathname !== '/watch' || !id || id !== metadataId || !title.trim()) return null
  return isUnrelatedTitle(title, session) ? 'unrelated' : null
}
