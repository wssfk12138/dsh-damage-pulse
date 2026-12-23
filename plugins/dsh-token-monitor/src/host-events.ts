/** Keep DSH event names and host capability checks outside accounting code. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type { Session, SessionEvent } from '@deepseek-ai/dsh-session'

type Boundary = { type: 'start'; turn: number; step: number } | { type: 'end' }

/** Stream boundaries freeze the quote. Only a committed session event charges it. */
export function onAssistantBoundary(ctx: Context, handle: (session: Session, frame: Boundary) => void) {
  ctx.on('agent/assistant-stream', ({ agent, frame }) => {
    if (frame.type === 'start') handle(agent.session, frame)
    else if (frame.type === 'end') handle(agent.session, frame)
  })
}

/** Replaying a session on restart must never charge it again. */
export function onLiveSessionEvent(ctx: Context, handle: (session: Session, event: SessionEvent) => void) {
  ctx.on('session/event', (session, event) => {
    if (typeof session.firstLiveSeq === 'number' && event.seq < session.firstLiveSeq) return
    handle(session, event)
  })
}

/** No next-request selector fallback. The request in progress may have used a different model. */
export function currentRequestConfig(session: Session) {
  return typeof session.requestHeader === 'function' ? session.requestHeader()?.config : undefined
}
