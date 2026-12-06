import type { FocusSession, FocusCommand, FocusReply } from './shared/focus'

const alarm = 'focus-expiry'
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

async function handle(command: FocusCommand): Promise<void> {
  const session = await reconcile()
  if (command.type === 'start') {
    if (session) throw new Error('A session is already running.')
    const objective = command.objective.trim()
    if (!objective || objective.length > 180 || !Number.isInteger(command.minutes)
      || command.minutes < 1 || command.minutes > 180) throw new Error('Enter an objective and a duration from 1 to 180 minutes.')
    const fresh: FocusSession = { id: crypto.randomUUID(), objective, keywords: command.keywords,
      endsAt: Date.now() + command.minutes * 60_000 }
    await chrome.alarms.create(alarm, { when: fresh.endsAt })
    await chrome.storage.local.set({ session: fresh })
  } else if (session?.id === command.id) {
    if (command.type === 'end') {
      await chrome.storage.local.remove('session')
      await chrome.alarms.clear(alarm)
    } else if (command.type === 'intervention') {
      const { interventions = 0 } = await chrome.storage.local.get('interventions')
      await chrome.storage.local.set({ interventions: interventions + 1 })
    }
  }
}

chrome.runtime.onMessage.addListener((command: FocusCommand, sender, reply: (value: FocusReply) => void) => {
  if (sender.id !== chrome.runtime.id || !command) return false
  if (command.type !== 'intervention' && sender.url !== chrome.runtime.getURL('index.html')) return false
  void enqueue(() => handle(command)).then(() => reply({ ok: true }), (error: Error) => reply({ ok: false, error: error.message }))
  return true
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
