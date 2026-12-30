export interface FocusSettings {
  objective: string
  keywords: string[]
  minutes: number
}
export interface FocusPreset extends FocusSettings {
  id: string
}
export interface FocusSession {
  id: string
  objective: string
  keywords: string[]
  endsAt: number
  minutes?: number
}
export type FocusCommand =
  | ({ type: 'start' } & FocusSettings)
  | { type: 'save-preset'; settings: FocusSettings; presetId?: string }
  | { type: 'save-session-preset' | 'remove-preset'; id: string }
  | { type: 'end' | 'intervention'; id: string }
  | { type: 'add-keyword' | 'remove-keyword'; id: string; keyword: string }
  | { type: 'open-revealed' | 'consume-reveal'; id: string; destination: string }
export type FocusReply = { ok: true; allowed?: boolean; presetId?: string } | { ok: false; error: string }
