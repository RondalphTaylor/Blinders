import { useEffect, useState } from 'react'
import type { FormEvent, JSX } from 'react'
import type { FocusSession, FocusCommand, FocusReply, FocusPreset, FocusSettings } from '../shared/focus'

const emptyDraft = { objective: '', keywordText: '', minutes: '25' }

export default function Popup(): JSX.Element {
  const [session, setSession] = useState<FocusSession>()
  const [presets, setPresets] = useState<FocusPreset[]>([])
  const [presetId, setPresetId] = useState('')
  const [draft, setDraft] = useState(emptyDraft)
  const [count, setCount] = useState(0)
  const [now, setNow] = useState(Date.now)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [keyword, setKeyword] = useState('')
  useEffect(() => {
    let version = 0
    const refresh = (): void => {
      const request = ++version
      void chrome.storage.local.get(['session', 'interventions', 'presets']).then(data => {
        if (request !== version) return
        setSession(data.session)
        setCount(data.interventions ?? 0)
        setPresets(data.presets ?? [])
        setReady(true)
      }).catch(() => setError('Could not read local storage. Reopen the popup to retry.'))
    }
    const onStorageChange: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && (changes.session || changes.interventions || changes.presets)) refresh()
    }
    chrome.storage.onChanged.addListener(onStorageChange)
    refresh()
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => { version++; window.clearInterval(timer); chrome.storage.onChanged.removeListener(onStorageChange) }
  }, [])
  async function command(message: FocusCommand): Promise<Extract<FocusReply, { ok: true }> | undefined> {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result: FocusReply = await chrome.runtime.sendMessage(message)
      if (result.ok) return result
      setError(result.error)
    } catch { setError('Could not update your session. Reopen the popup and try again.') }
    finally { setBusy(false) }
  }
  const selectedPreset = presets.find(preset => preset.id === presetId)
  function loadPreset(id: string): void {
    const preset = presets.find(item => item.id === id)
    setPresetId(id)
    setDraft(preset ? { objective: preset.objective, keywordText: preset.keywords.join(', '), minutes: String(preset.minutes) } : emptyDraft)
    setError('')
    setNotice('')
  }
  async function submitSetup(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (busy) return
    const keywords = selectedPreset && draft.keywordText === selectedPreset.keywords.join(', ')
      ? selectedPreset.keywords : draft.keywordText.split(',').map(word => word.trim()).filter(Boolean)
    const settings: FocusSettings = { objective: draft.objective, keywords, minutes: Number(draft.minutes) }
    const submitter = (event.nativeEvent as SubmitEvent).submitter
    if (submitter instanceof HTMLButtonElement && submitter.value === 'save') {
      const result = await command({ type: 'save-preset', settings, presetId: selectedPreset?.id })
      if (result?.presetId) {
        setPresetId(result.presetId)
        setNotice('Preset saved.')
      }
    } else if (await command({ type: 'start', ...settings })) {
      setDraft(emptyDraft)
      setPresetId('')
      setKeyword('')
    }
  }
  async function removePreset(): Promise<void> {
    if (!selectedPreset || busy) return
    if (await command({ type: 'remove-preset', id: selectedPreset.id })) {
      setPresetId('')
      setNotice('Preset removed.')
    }
  }
  async function saveSessionPreset(): Promise<void> {
    if (!session || busy) return
    if (await command({ type: 'save-session-preset', id: session.id })) setNotice('Preset saved.')
  }
  async function addKeyword(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!session || busy || !keyword.trim()) return
    if (await command({ type: 'add-keyword', id: session.id, keyword })) setKeyword('')
  }
  const left = Math.max(0, Math.ceil(((session?.endsAt ?? 0) - now) / 1000))
  return <main><header>Blinders <span>YouTube focus · v{chrome.runtime.getManifest().version}</span></header>
    {ready && (session && left > 0 ? <section>
      <p>Your objective</p><h1>{session.objective}</h1>
      <p className="clock">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>
      <form className="keywords" onSubmit={addKeyword}>
        <label htmlFor="focus-keyword">Focus keywords</label>
        {session.keywords.length ? <ul className="keyword-chips">
          {Array.from(new Set(session.keywords)).map(term => <li key={term}>
            <span>{term}</span>
            <button type="button" aria-label={`Remove ${term}`} aria-disabled={busy}
              onClick={() => {
                if (busy) return
                document.getElementById('focus-keyword')?.focus()
                void command({ type: 'remove-keyword', id: session.id, keyword: term })
              }}>×</button>
          </li>)}
        </ul> : <small>Matching words from your objective.</small>}
        <div className="keyword-entry">
          <input id="focus-keyword" aria-label="Add a keyword or phrase" maxLength={300}
            placeholder="Add a word or phrase" value={keyword} onChange={event => setKeyword(event.target.value)} />
          <button disabled={busy || !keyword.trim()}>Add</button>
        </div>
      </form>
      <div className="focus-actions">
        <button disabled={busy} onClick={() => void command({ type: 'end', id: session.id })}>End session</button>
        {session.minutes !== undefined && <button className="secondary" disabled={busy} onClick={saveSessionPreset}>Save as preset</button>}
      </div>
    </section> : <form onSubmit={submitSetup}><h1>What are you working on?</h1>
      {presets.length > 0 && <label>Focus preset<select value={selectedPreset?.id ?? ''} disabled={busy} onChange={event => loadPreset(event.target.value)}>
        <option value="">Custom session</option>
        {presets.map(preset => <option key={preset.id} value={preset.id}>
          {preset.objective} · {preset.minutes} min{preset.keywords.length > 0 ? ` · ${preset.keywords.join(', ')}` : ''}
        </option>)}
      </select></label>}
      <label>Objective<input name="objective" required maxLength={180} placeholder="Study PostgreSQL indexes"
        value={draft.objective} onChange={event => setDraft({ ...draft, objective: event.target.value })} /></label>
      <label>Video keywords <small>(optional, comma-separated)</small><input name="keywords" maxLength={300} placeholder="PostgreSQL, SQL, database indexes"
        value={draft.keywordText} onChange={event => setDraft({ ...draft, keywordText: event.target.value })} /></label>
      <small>Leave blank to match words from your objective. Shorts pause during focus.</small>
      <label>Duration in minutes<input name="minutes" type="number" required min={1} max={180}
        value={draft.minutes} onChange={event => setDraft({ ...draft, minutes: event.target.value })} /></label>
      <button disabled={busy}>Start focus session</button>
      <div className="focus-actions">
        <button className="secondary" value="save" disabled={busy}>{selectedPreset ? 'Update preset' : 'Save preset'}</button>
        {selectedPreset && <button className="secondary" type="button" disabled={busy} onClick={removePreset}>Remove preset</button>}
      </div>
    </form>)}
    {error && <p role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <footer>{count} total {count === 1 ? 'intervention' : 'interventions'} · Stored on this device</footer></main>
}
