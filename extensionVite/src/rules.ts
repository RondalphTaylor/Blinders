export interface FocusRules {
  core: string[]
  related: string[]
  supporting: string[]
  exclusions: string[]
  intent: 'educational' | 'troubleshooting' | 'research' | 'creative' | 'general'
}

export function parseRules(value: unknown): FocusRules | null {
  if (!value || typeof value !== 'object') return null
  const rules = value as FocusRules
  if (!['educational', 'troubleshooting', 'research', 'creative', 'general'].includes(rules.intent)) return null
  let total = 0
  for (const group of [rules.core, rules.related, rules.supporting, rules.exclusions]) {
    if (!Array.isArray(group) || (total += group.length) > 80 ||
      !group.every(term => typeof term === 'string' && term.length <= 100 && /[\p{L}\p{N}]/u.test(term))) return null
  }
  return rules.core.length ? rules : null
}
