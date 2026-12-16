import { Linking } from 'react-native'
import type { Manager } from '../app/manager'
import { listen } from '../listen'

const URL = 'scherff://pair?hub=https%3A%2F%2Fhub.example.test%2F&code=abc'
const OTHER = 'scherff://pair?hub=https%3A%2F%2Fhub.example.test%2F&code=def'

function fake(): { manager: Manager; received: string[] } {
  const received: string[] = []
  const manager = {
    restore: () => Promise.resolve(),
    receive: (url: string) => {
      received.push(url)
    },
  } as unknown as Manager
  return { manager, received }
}

async function settle(): Promise<void> {
  for (let round = 0; round < 4; round += 1) await Promise.resolve()
}

describe('listen', () => {
  beforeEach(() => {
    jest.spyOn(Linking, 'addEventListener').mockReturnValue({ remove: () => undefined })
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(URL)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('hands the launch link over once, even when the activity is recreated and listens again', async () => {
    const { manager, received } = fake()
    listen(manager, () => undefined)()
    await settle()
    listen(manager, () => undefined)()
    await settle()
    expect(received).toEqual([URL])
  })

  it('still hands over a different launch link', async () => {
    const { manager, received } = fake()
    listen(manager, () => undefined)()
    await settle()
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(OTHER)
    listen(manager, () => undefined)()
    await settle()
    expect(received).toEqual([OTHER])
  })
})

describe('listen with chat links', () => {
  const CHAT = 'scherff://chat/01JAAAAAAAAAAAAAAAAAAAAAAA'

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('opens the conversation of a notification link instead of treating it as a pair link', async () => {
    const handlers: ((event: { url: string }) => void)[] = []
    jest.spyOn(Linking, 'addEventListener').mockImplementation((_: string, handler: (event: { url: string }) => void) => {
      handlers.push(handler)
      return { remove: () => undefined }
    })
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue('scherff://chat/01JBBBBBBBBBBBBBBBBBBBBBBB')
    const { manager, received } = fake()
    const opened: string[] = []
    listen(manager, (id) => opened.push(id))()
    await settle()
    handlers[0]?.({ url: CHAT })
    expect(opened).toEqual(['01JBBBBBBBBBBBBBBBBBBBBBBB', '01JAAAAAAAAAAAAAAAAAAAAAAA'])
    expect(received).toEqual([])
  })

  it('opens the same conversation again when the activity is recreated and the notification is tapped again', async () => {
    jest.spyOn(Linking, 'addEventListener').mockReturnValue({ remove: () => undefined })
    jest.spyOn(Linking, 'getInitialURL').mockResolvedValue(CHAT)
    const { manager } = fake()
    const opened: string[] = []
    listen(manager, (id) => opened.push(id))()
    await settle()
    listen(manager, (id) => opened.push(id))()
    await settle()
    expect(opened).toEqual(['01JAAAAAAAAAAAAAAAAAAAAAAA', '01JAAAAAAAAAAAAAAAAAAAAAAA'])
  })
})
