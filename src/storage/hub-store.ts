import { parseHub, hubUrl } from '../hub/address'
import type { Hub, LinkOptions } from '../hub/address'
import type { KeyValueStore } from './mirror'

export interface HubRecord {
  hub: Hub
  deviceName: string
}

export interface HubStore {
  read(): Promise<HubRecord | undefined>
  write(record: HubRecord): Promise<void>
  clear(): Promise<void>
}

const HUB_KEY = 'app.hub'
const DEVICE_KEY = 'app.device'

export function createHubStore(store: Pick<KeyValueStore, 'getMany' | 'setItem' | 'removeMany'>, options: LinkOptions): HubStore {
  return {
    async read() {
      const values = await store.getMany([HUB_KEY, DEVICE_KEY])
      const address = values[HUB_KEY]
      const deviceName = values[DEVICE_KEY]
      const hub = typeof address === 'string' ? parseHub(address, options) : undefined
      return hub === undefined || typeof deviceName !== 'string' ? undefined : { hub, deviceName }
    },
    async write(record) {
      await store.setItem(HUB_KEY, hubUrl(record.hub))
      await store.setItem(DEVICE_KEY, record.deviceName)
    },
    async clear() {
      await store.removeMany([HUB_KEY, DEVICE_KEY])
    },
  }
}
