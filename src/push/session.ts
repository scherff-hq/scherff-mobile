import type { Session } from '@scherff/ui'
import { startNativePush } from './native'
import { chatOpener } from './open'

let teardown: (() => void) | undefined

export function bindSession(session: Session): void {
  teardown?.()
  const detach = chatOpener.attach(session.state)
  const stop = startNativePush(session.api)
  teardown = () => {
    detach()
    stop()
  }
}
