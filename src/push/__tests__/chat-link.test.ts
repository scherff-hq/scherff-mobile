import { parseChatLink } from '../chat-link'

describe('parseChatLink', () => {
  it('reads the conversation id of a notification link', () => {
    expect(parseChatLink('scherff://chat/01JAAAAAAAAAAAAAAAAAAAAAAA')).toBe('01JAAAAAAAAAAAAAAAAAAAAAAA')
  })

  it('refuses pair links, other hosts, extra path and odd ids', () => {
    expect(parseChatLink('scherff://pair?hub=x&code=y')).toBeUndefined()
    expect(parseChatLink('https://chat/01JAAAAAAAAAAAAAAAAAAAAAAA')).toBeUndefined()
    expect(parseChatLink('scherff://chat/01JAAAAAAAAAAAAAAAAAAAAAAA/x')).toBeUndefined()
    expect(parseChatLink('scherff://chat/short')).toBeUndefined()
    expect(parseChatLink('scherff://chat/../../etc')).toBeUndefined()
  })
})
