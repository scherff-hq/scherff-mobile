import { createAsyncStorage } from '@react-native-async-storage/async-storage'
import { APP_VERSION, ALLOW_PLAIN_HTTP } from '../build'
import { createHubStore } from '../storage/hub-store'
import { loadMirror } from '../storage/mirror'
import type { Mirror } from '../storage/mirror'
import { createKeychainTokenStore } from '../storage/vault'
import { deviceName } from './device'
import { omitCredentials } from './fetcher'
import { createManager } from './manager'
import type { Manager } from './manager'

const MIRROR_PREFIX = 'scherff.'

export async function createRealManager(): Promise<{ manager: Manager; mirror: Mirror }> {
  const store = createAsyncStorage('scherff')
  const options = { allowPlainHttp: ALLOW_PLAIN_HTTP }
  const mirror = await loadMirror(store, MIRROR_PREFIX)
  const manager = createManager({
    fetch: omitCredentials(fetch),
    tokens: createKeychainTokenStore(),
    hubs: createHubStore(store, options),
    mirror,
    options,
    deviceName: deviceName(),
    appVersion: APP_VERSION,
  })
  return { manager, mirror }
}
