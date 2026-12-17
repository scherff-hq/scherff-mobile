import { NativeEventEmitter, NativeModules } from 'react-native'
import { downloadFile, hash, mkdir, unlink, CachesDirectoryPath } from '@dr.pogodin/react-native-fs'
import { HotUpdater } from '@hot-updater/react-native'
import type { ApkDeps, InstallResult } from './apk'

interface ApkInstallerNative {
  versionCode: number
  versionName: string
  apkFolder: string
  install: (path: string) => Promise<void>
}

const installer = NativeModules.ApkInstaller as ApkInstallerNative
const installEvents = new NativeEventEmitter(NativeModules.ApkInstaller as ConstructorParameters<typeof NativeEventEmitter>[0])
const HTTP_OK_MIN = 200
const HTTP_OK_MAX = 299

let bundleBase: string | undefined

export const hotUpdater = HotUpdater.init({
  baseURL: () => {
    if (bundleBase === undefined) throw new Error('no hub is paired')
    return `${bundleBase}/ota/hot-updater`
  },
})

export async function stageBundle(base: string | undefined): Promise<boolean> {
  if (base === undefined) return false
  bundleBase = base
  const update = await hotUpdater.checkForUpdate({ updateStrategy: 'fingerprint' })
  if (update === null) return false
  await update.updateBundle()
  return true
}

export const appVersion = `${installer.versionName} (${String(installer.versionCode)})`

export function apkDeps(baseUrl: string): ApkDeps {
  const folder = `${CachesDirectoryPath}/${installer.apkFolder}`
  return {
    baseUrl,
    installedVersionCode: installer.versionCode,
    folder,
    fetch,
    download: async (url, path) => {
      await mkdir(folder)
      const { statusCode } = await downloadFile({ fromUrl: url, toFile: path }).promise
      if (statusCode < HTTP_OK_MIN || statusCode > HTTP_OK_MAX) throw new Error(`the update download failed with status ${String(statusCode)}`)
    },
    hash: (path) => hash(path, 'sha256'),
    install: (path) => installer.install(path),
    remove: (path) => unlink(path).catch(() => undefined),
    onInstallResult: (listener) => {
      const subscription = installEvents.addListener('ApkInstallResult', (result) => {
        listener(result as InstallResult)
      })
      return () => {
        subscription.remove()
      }
    },
  }
}
