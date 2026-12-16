import * as Keychain from 'react-native-keychain'
import { createHubStore } from '../hub-store'
import { createKeychainTokenStore } from '../vault'
import type { KeyValueStore } from '../mirror'

jest.mock('react-native-keychain', () => ({
  STORAGE_TYPE: { AES_GCM_NO_AUTH: 'KeystoreAESGCM_NoAuth' },
  setGenericPassword: jest.fn(async () => ({ service: 's', storage: 'x' })),
  getGenericPassword: jest.fn(async () => false),
  resetGenericPassword: jest.fn(async () => true),
}))

function memory(): KeyValueStore {
  const data = new Map<string, string>()
  return {
    getAllKeys: async () => [...data.keys()],
    getMany: async (keys) => Object.fromEntries(keys.map((key) => [key, data.get(key) ?? null])),
    setItem: async (key, value) => {
      data.set(key, value)
    },
    removeItem: async (key) => {
      data.delete(key)
    },
    removeMany: async (keys) => {
      for (const key of keys) data.delete(key)
    },
  }
}

describe('token store', () => {
  it('keeps the token in the keychain with the keystore encryption and no biometrics', async () => {
    const store = createKeychainTokenStore()
    await store.write('https://hub.example.test/', 'secret-token')
    expect(Keychain.setGenericPassword).toHaveBeenCalledWith('https://hub.example.test/', 'secret-token', {
      service: 'scherff.device-token',
      storage: 'KeystoreAESGCM_NoAuth',
    })
    expect(await store.read('https://hub.example.test/')).toBeUndefined()
    ;(Keychain.getGenericPassword as jest.Mock).mockResolvedValue({
      username: 'https://hub.example.test/',
      password: 'secret-token',
      service: 's',
      storage: 'x',
    })
    expect(await store.read('https://hub.example.test/')).toBe('secret-token')
    expect(await store.read('https://other.example.test/')).toBeUndefined()
    await store.clear()
    expect(Keychain.resetGenericPassword).toHaveBeenCalledWith({ service: 'scherff.device-token' })
  })

  it('fails loudly when the keychain refuses to save', async () => {
    ;(Keychain.setGenericPassword as jest.Mock).mockResolvedValueOnce(false)
    await expect(createKeychainTokenStore().write('https://hub.example.test/', 'x')).rejects.toThrow()
  })
})

describe('hub store', () => {
  const options = { allowPlainHttp: false }

  it('round trips the hub address and the device name', async () => {
    const hubs = createHubStore(memory(), options)
    expect(await hubs.read()).toBeUndefined()
    await hubs.write({ hub: { origin: 'https://hub.example.test', base: '/a/' }, deviceName: 'Phone' })
    expect(await hubs.read()).toEqual({ hub: { origin: 'https://hub.example.test', base: '/a/' }, deviceName: 'Phone' })
    await hubs.clear()
    expect(await hubs.read()).toBeUndefined()
  })

  it('ignores a stored address that no longer passes validation', async () => {
    const raw = memory()
    await raw.setItem('app.hub', 'http://hub.example.test/')
    await raw.setItem('app.device', 'Phone')
    expect(await createHubStore(raw, options).read()).toBeUndefined()
  })
})
