import type { FocusSession } from './shared/focus'

// Only classify a watch page when its metadata belongs to the requested video.
export interface VideoContext { url: URL; title: string; metadataId: string | null }
export type Reason = 'shorts' | 'unrelated'
const stop = new Set('a an the in of to for on at and or i my learn learning study studying review watch video videos about understand finish prepare work with how introduction tutorial'.split(' '))
export function words(text: string): string[] {
  return text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? []
}
export function focusTerms(session: FocusSession): string[] {
  if (session.keywords.length) return session.keywords
  return words(session.objective).filter(word => !stop.has(word))
}

// With no generated rules, a single broad word is weak evidence for a specific goal.
export function createFallbackMatcher(session: FocusSession) {
  const terms = new Set(focusTerms(session))
  if (session.keywords.length || terms.size < 2) {
    const matches = createPhraseMatcher([...terms])
    return (title: string, description: string) => matches(title) || matches(description)
  }
  return (title: string, description: string) => {
    const found = new Set(words(title + ' ' + description).filter(word => terms.has(word)))
    return found.size >= 2
  }
}

export function createPhraseMatcher(terms: string[]): (text: string) => boolean {
  const phrases = [...new Set(terms.map(term => words(term).join(' ')).filter(Boolean))]
    .map(phrase => ' ' + phrase + ' ')
  return text => {
    const normalized = ' ' + words(text).join(' ') + ' '
    return !phrases.length || phrases.some(phrase => normalized.includes(phrase))
  }
}
export function isUnrelatedTitle(title: string, session: FocusSession): boolean {
  return !createPhraseMatcher(focusTerms(session))(title)
}
export function classify(page: VideoContext, session: FocusSession, now: number): Reason | null {
  const { url, title, metadataId } = page
  if (session.endsAt <= now || !['https://www.youtube.com', 'https://youtube.com'].includes(url.origin)) return null
  if (/^\/shorts(?:\/|$)/.test(url.pathname)) return 'shorts'
  const id = url.searchParams.get('v')
  if (url.pathname !== '/watch' || !id || id !== metadataId || !title.trim()) return null
  return isUnrelatedTitle(title, session) ? 'unrelated' : null
}
