import { Linking } from 'react-native'
import type { Manager } from './app/manager'
import { parseChatLink } from './push/chat-link'

let handledInitial: string | undefined

export function listen(manager: Manager, openChat: (conversationId: string) => void): () => void {
  const route = (url: string): void => {
    const conversationId = parseChatLink(url)
    if (conversationId === undefined) manager.receive(url)
    else openChat(conversationId)
  }
  const links = Linking.addEventListener('url', ({ url }) => {
    route(url)
  })
  void manager
    .restore()
    .then(() => Linking.getInitialURL())
    .then((url) => {
      if (typeof url !== 'string') return
      if (parseChatLink(url) === undefined) {
        if (url === handledInitial) return
        handledInitial = url
      }
      route(url)
    })
  return () => {
    links.remove()
  }
}
