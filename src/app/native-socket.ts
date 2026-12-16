import type { SocketFactory } from '@scherff/client'

interface NativeSocket {
  onopen: (() => void) | null
  onmessage: ((event: { data: unknown }) => void) | null
  onclose: ((event: { code: number }) => void) | null
  onerror: (() => void) | null
  close(): void
}

export type NativeSocketConstructor = new (url: string, protocols: undefined, options: { headers: Record<string, string> }) => NativeSocket

export function createNativeSocketFactory(token: string, Socket: NativeSocketConstructor): SocketFactory {
  return (url, handlers) => {
    const socket = new Socket(url, undefined, { headers: { Authorization: `Bearer ${token}` } })
    socket.onopen = () => {
      handlers.open()
    }
    socket.onmessage = (event) => {
      if (typeof event.data === 'string') handlers.message(event.data)
    }
    socket.onclose = (event) => {
      handlers.close(event.code)
    }
    socket.onerror = () => undefined
    return {
      close: () => {
        socket.close()
      },
    }
  }
}
