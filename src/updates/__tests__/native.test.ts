const mockCheck = jest.fn()

jest.mock('@hot-updater/react-native', () => ({
  HotUpdater: { init: jest.fn(() => ({ checkForUpdate: (...args: unknown[]) => mockCheck(...args) as unknown })) },
}))
jest.mock('@dr.pogodin/react-native-fs', () => ({
  downloadFile: jest.fn(),
  hash: jest.fn(),
  mkdir: jest.fn(),
  unlink: jest.fn(),
  CachesDirectoryPath: '/cache',
}))
jest.mock('react-native', () => ({
  NativeEventEmitter: jest.fn(),
  NativeModules: { ApkInstaller: { versionCode: 3, versionName: '1.0.0', apkFolder: 'apk-updates', install: jest.fn() } },
}))

import { HotUpdater } from '@hot-updater/react-native'
import { apkDeps, appVersion, stageBundle } from '../native'

const mockInit = HotUpdater.init as unknown as jest.Mock<unknown, [{ baseURL: () => string }]>

function resolvedBase(): string {
  const call = mockInit.mock.calls[0]
  if (call === undefined) throw new Error('HotUpdater was not initialised')
  return call[0].baseURL()
}

beforeEach(() => {
  mockCheck.mockReset()
})

describe('stageBundle', () => {
  it('checks nothing before a hub is paired', async () => {
    await expect(stageBundle(undefined)).resolves.toBe(false)
    expect(mockCheck).not.toHaveBeenCalled()
  })

  it('asks the paired hub for bundles', async () => {
    const updateBundle = jest.fn()
    mockCheck.mockResolvedValue({ updateBundle })
    await expect(stageBundle('https://hub.example.test/scherff')).resolves.toBe(true)
    expect(resolvedBase()).toBe('https://hub.example.test/scherff/ota/hot-updater')
    expect(updateBundle).toHaveBeenCalledTimes(1)
  })

  it('follows the hub when the phone is paired to another one', async () => {
    mockCheck.mockResolvedValue(null)
    await expect(stageBundle('https://other.example.test')).resolves.toBe(false)
    expect(resolvedBase()).toBe('https://other.example.test/ota/hot-updater')
  })
})

describe('appVersion', () => {
  it('names the installed app version and its code', () => {
    expect(appVersion).toBe('1.0.0 (3)')
  })
})

describe('apkDeps', () => {
  it('looks for installers on the paired hub', () => {
    expect(apkDeps('https://hub.example.test').baseUrl).toBe('https://hub.example.test')
  })
})
