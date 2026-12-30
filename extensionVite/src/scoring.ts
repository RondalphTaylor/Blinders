import type { FocusRules } from './rules'
import { words } from './classifier.ts'

const intents = {
  educational: ['tutorial', 'course', 'explained', 'lesson', 'lecture'],
  troubleshooting: ['fix', 'debug', 'troubleshoot', 'solve', 'diagnose'],
  research: ['study', 'research', 'analysis', 'review'],
  creative: ['create', 'design', 'build', 'make', 'compose'],
  general: [],
}
const weights = {
  core: [75, 60], related: [35, 20], supporting: [15, 10],
  exclusions: [-70, -35], intent: [10, 5], keyword: [10, 10],
}
type Group = keyof typeof weights
type Match = { group: Group; phrase: string; field: 'title' | 'description'; points: number }
const normalize = (text: string) => words(text).join(' ')

export function compileScorer(rules: FocusRules, keywords: string[]) {
  const explicit = new Set(keywords.map(normalize).filter(Boolean))
  const terms = new Map<string, Group>()
  // In case of duplicates, prefer a model's explicit exclusion to a keyword boost.
  for (const group of ['exclusions', 'core', 'related', 'supporting'] as const) {
    for (const term of rules[group]) {
      const phrase = normalize(term)
      if (phrase && !terms.has(phrase)) terms.set(phrase, group)
    }
  }
  for (const phrase of explicit) if (!terms.has(phrase)) terms.set(phrase, 'related')
  for (const phrase of intents[rules.intent]) if (!terms.has(phrase)) terms.set(phrase, 'intent')
  const ordered = [...terms].sort(([a], [b]) => b.length - a.length)
    .map(([phrase, group]) => ({ phrase, group, needle: ' ' + phrase + ' ' }))

  return (title: string, description = '') => {
    const fields = [title, description].map(text => ' ' + normalize(text) + ' ')
    const matches: Match[] = []
    const seen = new Set<string>()
    const left = { core: 1, related: 2, supporting: 2, exclusions: 1, keyword: 1, intent: 1 }
    for (const [index, text] of fields.entries()) {
      let remaining = text
      const add = (group: Group, phrase: string) => {
        if (!left[group]) return
        left[group]--
        matches.push({ group, phrase, field: index ? 'description' : 'title', points: weights[group][index] })
      }
      for (const { phrase, group, needle } of ordered) {
        if (!remaining.includes(needle)) continue
        // Consume all occurrences so nested terms cannot inflate a match.
        while (remaining.includes(needle)) remaining = remaining.replaceAll(needle, ' | ')
        if (seen.has(phrase)) continue
        seen.add(phrase)
        add(group, phrase)
        if (explicit.has(phrase)) add('keyword', phrase)
      }
    }
    const anchored = left.core === 0 || left.related < 2
    const total = matches.reduce((sum, match) => sum + match.points, 0)
    const score = anchored ? Math.max(0, Math.min(100, total)) : 0
    return { score, visible: score >= 60, matches }
  }
}
