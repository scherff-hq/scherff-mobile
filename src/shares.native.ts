import { AppState, NativeModules } from 'react-native'
import type { SharedContent, Shares } from '@scherff/ui'

export interface SharesNative {
  take(): Promise<SharedContent | null>
}

export function createShares(native: SharesNative, app: Pick<typeof AppState, 'addEventListener'>): Shares {
  return {
    take: async () => (await native.take()) ?? undefined,
    watch(listener) {
      const subscription = app.addEventListener('change', (status) => {
        if (status === 'active') listener()
      })
      return () => {
        subscription.remove()
      }
    },
  }
}

export function nativeShares(): Shares | undefined {
  const native = (NativeModules as { IncomingShare?: SharesNative }).IncomingShare
  return native === undefined ? undefined : createShares(native, AppState)
}
