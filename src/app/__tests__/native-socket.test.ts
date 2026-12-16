import { createNativeSocketFactory } from '../native-socket'

class FakeSocket {
  static last: FakeSocket
  onopen: (() => void) | null = null
  onmessage: ((event: { data: unknown }) => void) | null = null
  onclose: ((event: { code: number }) => void) | null = null
  onerror: (() => void) | null = null
  closed = false
  constructor(
    readonly url: string,
    readonly protocols: unknown,
    readonly options: { headers: Record<string, string> },
  ) {
    FakeSocket.last = this
  }
  close(): void {
    this.closed = true
  }
}

describe('native socket factory', () => {
  const handlers = { open: jest.fn(), message: jest.fn(), close: jest.fn() }

  it('connects with the token in a header and never in the address', () => {
    const factory = createNativeSocketFactory('secret', FakeSocket)
    factory('wss://hub.example.test/ws?since=3', handlers)
    expect(FakeSocket.last.url).toBe('wss://hub.example.test/ws?since=3')
    expect(FakeSocket.last.options.headers).toEqual({ Authorization: 'Bearer secret' })
  })

  it('passes text frames and the close code on and ignores binary frames', () => {
    createNativeSocketFactory('secret', FakeSocket)('wss://hub.example.test/ws', handlers)
    const socket = FakeSocket.last
    socket.onopen?.()
    socket.onmessage?.({ data: '{"kind":"beat"}' })
    socket.onmessage?.({ data: new ArrayBuffer(2) })
    socket.onclose?.({ code: 4401 })
    expect(handlers.open).toHaveBeenCalledTimes(1)
    expect(handlers.message).toHaveBeenCalledTimes(1)
    expect(handlers.message).toHaveBeenCalledWith('{"kind":"beat"}')
    expect(handlers.close).toHaveBeenCalledWith(4401)
  })

  it('closes the socket through the handle', () => {
    const handle = createNativeSocketFactory('secret', FakeSocket)('wss://hub.example.test/ws', handlers)
    handle.close()
    expect(FakeSocket.last.closed).toBe(true)
  })
})
