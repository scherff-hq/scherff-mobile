import { applyFrame, createState } from '@scherff/client'
import { conversation } from '@scherff/sdk/testing'
import { createChatOpener } from '../open'

describe('chat opener', () => {
  it('opens the requested conversation at once when it is known', () => {
    const state = createState()
    applyFrame(state, { kind: 'event', event: { type: 'conversation.opened', seq: 1, at: 1, conversation: conversation(1) } })
    const opener = createChatOpener()
    opener.attach(state)
    opener.request(conversation(1).id)
    expect(state.current).toBe(conversation(1).id)
  })

  it('waits for the conversation to arrive after a cold start', () => {
    const state = createState()
    const opener = createChatOpener()
    opener.request(conversation(1).id)
    opener.attach(state)
    expect(state.current).toBeUndefined()
    applyFrame(state, { kind: 'event', event: { type: 'conversation.opened', seq: 1, at: 1, conversation: conversation(1) } })
    expect(state.current).toBe(conversation(1).id)
  })

  it('stops listening once detached', () => {
    const state = createState()
    const opener = createChatOpener()
    const detach = opener.attach(state)
    detach()
    opener.request(conversation(1).id)
    applyFrame(state, { kind: 'event', event: { type: 'conversation.opened', seq: 1, at: 1, conversation: conversation(1) } })
    expect(state.current).toBeUndefined()
  })
})
