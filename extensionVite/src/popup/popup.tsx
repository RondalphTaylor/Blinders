import { useEffect, useState } from 'react'
import type { FormEvent, JSX } from 'react'
import type { FocusSession, FocusCommand, FocusReply } from '../shared/focus'

export default function Popup(): JSX.Element {
  const [session, setSession] = useState<FocusSession>()
  const [count, setCount] = useState(0)
  const [now, setNow] = useState(Date.now)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let version = 0
    const refresh = (): void => {
      const request = ++version
      void chrome.storage.local.get(['session', 'interventions']).then(data => {
        if (request !== version) return
        setSession(data.session)
        setCount(data.interventions ?? 0)
        setReady(true)
      }).catch(() => setError('Could not read local storage. Reopen the popup to retry.'))
    }
    chrome.storage.onChanged.addListener(refresh)
    refresh()
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => { version++; window.clearInterval(timer); chrome.storage.onChanged.removeListener(refresh) }
  }, [])
  async function command(message: FocusCommand): Promise<void> {
    setBusy(true)
    setError('')
    try {
      const result: FocusReply = await chrome.runtime.sendMessage(message)
      if (!result.ok) setError(result.error)
    } catch { setError('Could not update your session. Reopen the popup and try again.') }
    finally { setBusy(false) }
  }
  function start(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const keywords = String(fields.get('keywords')).split(',').map(word => word.trim()).filter(Boolean)
    void command({ type: 'start', objective: String(fields.get('objective')), keywords, minutes: Number(fields.get('minutes')) })
  }
  const left = Math.max(0, Math.ceil(((session?.endsAt ?? 0) - now) / 1000))
  return <main><header>Blinders <span>YouTube focus</span></header>
    {ready && (session && left > 0 ? <section>
      <p>Your objective</p><h1>{session.objective}</h1>
      <p className="clock">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>
      <button disabled={busy} onClick={() => void command({ type: 'end', id: session.id })}>End session</button>
    </section> : <form onSubmit={start}><h1>What are you working on?</h1>
      <label>Objective<input name="objective" required maxLength={180} placeholder="Study PostgreSQL indexes" /></label>
      <label>Video keywords <small>(optional, comma-separated)</small><input name="keywords" maxLength={300} placeholder="PostgreSQL, SQL, database indexes" /></label>
      <small>Leave blank to match words from your objective. Shorts pause during focus.</small>
      <label>Duration in minutes<input name="minutes" type="number" required min={1} max={180} defaultValue={25} /></label>
      <button disabled={busy}>Start focus session</button></form>)}
    {error && <p role="alert">{error}</p>}
    <footer>{count} total {count === 1 ? 'intervention' : 'interventions'} · Stored on this device</footer></main>
}
