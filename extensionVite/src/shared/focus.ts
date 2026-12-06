export interface FocusSession {
  id: string
  objective: string
  keywords: string[]
  endsAt: number
}
export type FocusCommand =
  | { type: 'start'; objective: string; keywords: string[]; minutes: number }
  | { type: 'end' | 'intervention'; id: string }
export type FocusReply = { ok: true } | { ok: false; error: string }
