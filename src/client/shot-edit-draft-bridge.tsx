import { useEffect } from 'react'

export const SHOT_EDIT_DRAFT_EVENT = 'dsh-image-gen:edit-video-shot'

export interface ShotEditDraftDetail {
  sessionId: string
  text: string
}

/** Send a selected-shot edit into the active conversation without submitting it. */
export function requestShotEditDraft(detail: ShotEditDraftDetail): void {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<ShotEditDraftDetail>(SHOT_EDIT_DRAFT_EVENT, { detail }))
}

/** Session-scoped bridge mounted in the host composer overlay. */
export function ShotEditDraftBridge({ sessionId, setDraft }: {
  sessionId: string
  setDraft: (text: string) => void
}) {
  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<ShotEditDraftDetail>).detail
      if (!detail || detail.sessionId !== sessionId || typeof detail.text !== 'string') return
      setDraft(detail.text)
    }
    window.addEventListener(SHOT_EDIT_DRAFT_EVENT, receive)
    return () => window.removeEventListener(SHOT_EDIT_DRAFT_EVENT, receive)
  }, [sessionId, setDraft])
  return null
}
