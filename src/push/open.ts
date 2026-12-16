import { select, subscribe } from '@scherff/client'
import type { State } from '@scherff/client'

export interface ChatOpener {
  request(conversationId: string): void
  attach(state: State): () => void
}

export function createChatOpener(): ChatOpener {
  let pending: string | undefined
  let current: State | undefined

  const apply = (): void => {
    const id = pending
    if (id === undefined || current?.conversations.has(id) !== true) return
    pending = undefined
    select(current, id)
  }

  return {
    request(conversationId) {
      pending = conversationId
      apply()
    },
    attach(state) {
      current = state
      const release = subscribe(state, apply)
      apply()
      return () => {
        release()
        if (current === state) current = undefined
      }
    },
  }
}

export const chatOpener = createChatOpener()
