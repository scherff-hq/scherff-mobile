import * as Keychain from 'react-native-keychain'

export interface TokenStore {
  read(hub: string): Promise<string | undefined>
  write(hub: string, token: string): Promise<void>
  clear(): Promise<void>
}

const SERVICE = 'scherff.device-token'

export function createKeychainTokenStore(): TokenStore {
  return {
    async read(hub) {
      const found = await Keychain.getGenericPassword({ service: SERVICE })
      return found === false || found.username !== hub ? undefined : found.password
    },
    async write(hub, token) {
      const saved = await Keychain.setGenericPassword(hub, token, { service: SERVICE, storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH })
      if (saved === false) throw new Error('the keychain refused the token')
    },
    async clear() {
      await Keychain.resetGenericPassword({ service: SERVICE })
    },
  }
}
