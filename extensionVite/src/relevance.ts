import { compileScorer } from './scoring'
import { createPhraseMatcher, createFallbackMatcher, focusTerms } from './classifier'
import type { FocusSession } from './shared/focus'

export const usesGemini = import.meta.env.VITE_YOUTUBE_RELEVANCE === 'gemini'

let current: { scope: string; matches: (text: string, description: string) => boolean } | undefined

export function prepareRelevance(active: FocusSession | undefined, onReady: () => void): void {
  if (!active || active.endsAt <= Date.now()) {
    current = undefined
    return
  }
  const scope = JSON.stringify([active.id, active.objective, active.keywords])
  if (scope === current?.scope) return

  const state = { scope, matches: usesGemini ? createFallbackMatcher(active) : createPhraseMatcher(focusTerms(active)) }
  current = state
  if (!usesGemini) return

  void chrome.runtime.sendMessage({ type: 'youtube-focus-rules', id: active.id }).then(result => {
    if (state !== current || !result || active.endsAt <= Date.now()) return
    const score = compileScorer(result, active.keywords)
    state.matches = (title, description) => score(title, description).visible
    onReady()
  }).catch(() => {})
}

export function isOutsideFocus(title: string, description: string): boolean {
  return !!current && !current.matches(title, description)
}
