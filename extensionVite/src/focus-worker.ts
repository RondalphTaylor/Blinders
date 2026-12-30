import { parseRules, type FocusRules } from './rules'
import type { FocusSession, FocusCommand, FocusReply, FocusPreset, FocusSettings } from './shared/focus'

const alarm = 'focus-expiry'
const revealLifetime = 30_000
interface RevealPass { sessionId: string; destination: string; expiresAt: number }
let pending: Promise<void> = Promise.resolve()
function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = pending.then(task)
  pending = result.then(() => {}, () => {})
  return result
}

async function reconcile(): Promise<FocusSession | undefined> {
  const { session } = await chrome.storage.local.get('session') as { session?: FocusSession }
  if (session && session.endsAt <= Date.now()) {
    await chrome.storage.local.remove('session')
    return
  }
  return session
}

function validateSettings({ objective, keywords, minutes }: FocusSettings): FocusSettings {
  const trimmedObjective = objective.trim()
  if (!trimmedObjective || trimmedObjective.length > 180 || !Number.isInteger(minutes)
    || minutes < 1 || minutes > 180) throw new Error('Enter an objective and a duration from 1 to 180 minutes.')
  return { objective: trimmedObjective, keywords, minutes }
}

async function readPresets(): Promise<FocusPreset[]> {
  const { presets = [] } = await chrome.storage.local.get('presets') as { presets?: FocusPreset[] }
  return presets
}

async function savePreset(settings: FocusSettings, presetId?: string): Promise<FocusReply> {
  const validated = validateSettings(settings)
  const presets = await readPresets()
  const index = presetId ? presets.findIndex(preset => preset.id === presetId) : -1
  if (presetId && index === -1) throw new Error('This preset was removed. Switch to a custom session to save a new one.')
  if (index === -1) {
    const existing = presets.find(preset => preset.objective === validated.objective && preset.minutes === validated.minutes
      && preset.keywords.length === validated.keywords.length
      && preset.keywords.every((keyword, position) => keyword === validated.keywords[position]))
    if (existing) return { ok: true, presetId: existing.id }
  }
  const preset = { id: presetId ?? crypto.randomUUID(), ...validated }
  if (index === -1) presets.push(preset)
  else presets[index] = preset
  await chrome.storage.local.set({ presets })
  return { ok: true, presetId: preset.id }
}

async function handle(command: FocusCommand, tabId?: number): Promise<FocusReply> {
  if (command.type === 'save-preset') return savePreset(command.settings, command.presetId)
  if (command.type === 'remove-preset') {
    const presets = (await readPresets()).filter(preset => preset.id !== command.id)
    if (presets.length) await chrome.storage.local.set({ presets })
    else await chrome.storage.local.remove('presets')
    return { ok: true }
  }
  const session = await reconcile()
  if (command.type === 'start') {
    if (session) throw new Error('A session is already running.')
    const settings = validateSettings(command)
    const fresh: FocusSession = { id: crypto.randomUUID(), ...settings, endsAt: Date.now() + settings.minutes * 60_000 }
    await chrome.alarms.create(alarm, { when: fresh.endsAt })
    await chrome.storage.local.set({ session: fresh })
  } else if (command.type === 'save-session-preset') {
    if (session?.id !== command.id || session.minutes === undefined) throw new Error('This session is unavailable to save.')
    return savePreset({ objective: session.objective, keywords: session.keywords, minutes: session.minutes })
  } else if (command.type === 'open-revealed' || command.type === 'consume-reveal') {
    if (tabId === undefined || session?.id !== command.id) return { ok: true, allowed: false }
    const key = `reveal:${tabId}`
    if (command.type === 'open-revealed') {
      const pass: RevealPass = { sessionId: session.id, destination: command.destination,
        expiresAt: Math.min(session.endsAt, Date.now() + revealLifetime) }
      await chrome.storage.session.set({ [key]: pass })
    } else {
      const { [key]: pass } = await chrome.storage.session.get(key) as Record<string, RevealPass | undefined>
      if (pass) await chrome.storage.session.remove(key)
      return { ok: true, allowed: !!pass && pass.sessionId === session.id
        && pass.destination === command.destination && pass.expiresAt > Date.now() }
    }
  } else if (command.type === 'add-keyword' || command.type === 'remove-keyword') {
    if (session?.id !== command.id) throw new Error('This focus session has ended.')
    const keyword = command.keyword.trim()
    if (command.type === 'add-keyword' && !/[\p{L}\p{N}+#]/u.test(keyword)) throw new Error('Enter a word or phrase.')
    const normalized = keyword.normalize('NFKC').toLowerCase()
    const remaining = session.keywords.filter(term => term.normalize('NFKC').toLowerCase() !== normalized)
    const exists = remaining.length !== session.keywords.length
    if (command.type === 'add-keyword' && !exists) {
      const keywords = [...session.keywords, keyword]
      if (keywords.join(',').length > 300) throw new Error('Keep your focus keywords within 300 characters total.')
      await chrome.storage.local.set({ session: { ...session, keywords } })
    } else if (command.type === 'remove-keyword' && exists) {
      await chrome.storage.local.set({ session: { ...session, keywords: remaining } })
    }
  } else if (session?.id === command.id) {
    if (command.type === 'end') {
      await chrome.storage.local.remove('session')
      await chrome.alarms.clear(alarm)
    } else if (command.type === 'intervention') {
      const { interventions = 0 } = await chrome.storage.local.get('interventions')
      await chrome.storage.local.set({ interventions: interventions + 1 })
    }
  }
  return { ok: true }
}

interface RuleCacheEntry { scope: string; sessionId: string; rules: FocusRules | null }
const ruleCacheKey = 'youtubeFocusRulesV3'
const ruleRequests = new Map<string, Promise<RuleCacheEntry>>()

async function readRuleCache(): Promise<RuleCacheEntry[]> {
  const data = await chrome.storage.session.get(ruleCacheKey)
  return data[ruleCacheKey] ?? []
}

async function requestRules(session: FocusSession, scope: string): Promise<RuleCacheEntry> {
  const entry: RuleCacheEntry = { scope, sessionId: session.id, rules: null }
  try {
    const response = await fetch('http://127.0.0.1:8765/youtube/focus-rules', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ objective: session.objective, keywords: session.keywords.join(',') }),
      signal: AbortSignal.timeout(24_000),
    })
    if (response.ok) entry.rules = parseRules(await response.json())
  } catch {
    // Keep local matching and avoid retries from every new tab.
  }
  await enqueue(async () => {
    const cache = await readRuleCache()
    await chrome.storage.session.set({ [ruleCacheKey]: [entry, ...cache.filter(item => item.scope !== scope)].slice(0, 12) })
  })
  return entry
}

async function focusRules(id: string): Promise<FocusRules | null> {
  const session = await enqueue(reconcile)
  if (session?.id !== id) return null
  const scope = JSON.stringify([session.objective, session.keywords])
  const cached = (await readRuleCache()).find(item => item.scope === scope && (item.rules || item.sessionId === id))
  if (cached) return cached.rules
  let request = ruleRequests.get(scope)
  if (!request) {
    request = requestRules(session, scope).finally(() => ruleRequests.delete(scope))
    ruleRequests.set(scope, request)
  }
  return (await request).rules
}

chrome.runtime.onMessage.addListener((command: FocusCommand | { type: 'youtube-focus-rules'; id: string }, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !command) return false
  if (command.type === 'youtube-focus-rules') {
    if (import.meta.env.VITE_YOUTUBE_RELEVANCE !== 'gemini'
      || sender.frameId !== 0 || !/^https:\/\/(?:www\.)?youtube\.com\//.test(sender.url ?? '')) return false
    void focusRules(command.id).then(reply, () => reply(null))
    return true
  }
  const reveal = command.type === 'open-revealed' || command.type === 'consume-reveal'
  if (reveal) {
    if (sender.frameId !== 0 || !/^https:\/\/(?:www\.)?youtube\.com\//.test(sender.url ?? '')) return false
  } else if (command.type !== 'intervention' && sender.url !== chrome.runtime.getURL('index.html')) return false
  void enqueue(() => handle(command, sender.tab?.id)).then(reply, (error: Error) => reply({ ok: false, error: error.message }))
  return true
})
chrome.tabs.onRemoved.addListener(tabId => {
  void enqueue(() => chrome.storage.session.remove(`reveal:${tabId}`))
})
chrome.alarms.onAlarm.addListener(({ name }) => {
  if (name === alarm) void enqueue(reconcile)
})
chrome.runtime.onStartup.addListener(() => {
  void enqueue(async () => {
    const session = await reconcile()
    if (session) await chrome.alarms.create(alarm, { when: session.endsAt })
  })
})
