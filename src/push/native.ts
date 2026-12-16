import { Linking, NativeEventEmitter, NativeModules, PermissionsAndroid } from 'react-native'
import type { ApiClient } from '@scherff/client'
import { startPush } from './register'
import type { PushDeps } from './register'
import type { PermissionDeps } from './permission'

interface PushNative {
  appId: string
  getToken: () => Promise<string | null>
  deleteToken: () => Promise<void>
  clearAll: () => void
}

const native = NativeModules.ScherffPush as PushNative | undefined
const TOKEN_EVENT = 'ScherffPushToken'

async function permitted(): Promise<boolean> {
  const answer = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS)
  return answer === PermissionsAndroid.RESULTS.GRANTED
}

function realDeps(api: ApiClient, module: PushNative): PushDeps {
  const events = new NativeEventEmitter(module as unknown as ConstructorParameters<typeof NativeEventEmitter>[0])
  return {
    appId: module.appId,
    permitted,
    token: () => module.getToken(),
    onToken: (listener) => {
      const subscription = events.addListener(TOKEN_EVENT, (token) => {
        listener(token as string)
      })
      return () => {
        subscription.remove()
      }
    },
    register: (token) => api.registerPush(token),
  }
}

export function startNativePush(api: ApiClient): () => void {
  return native === undefined ? () => undefined : startPush(realDeps(api, native))
}

export async function resetNativePush(): Promise<void> {
  if (native === undefined) return
  native.clearAll()
  await native.deleteToken().catch(() => undefined)
}

export function permissionDeps(): PermissionDeps | undefined {
  if (native === undefined) return undefined
  const { appId } = native
  return {
    allowed: () => PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS),
    openSettings: () => Linking.sendIntent('android.settings.APP_NOTIFICATION_SETTINGS', [{ key: 'android.provider.extra.APP_PACKAGE', value: appId }]),
  }
}
