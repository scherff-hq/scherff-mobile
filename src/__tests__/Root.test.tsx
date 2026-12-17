import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { BackHandler, I18nManager, PermissionsAndroid } from 'react-native'
import { setUiLocale } from '@scherff/client'
import { createManager } from '../app/manager'
import type { Manager } from '../app/manager'
import { memoryMirror, settle, TOKEN } from '../app/__tests__/support'
import { Root } from '../Root'

jest.mock('@react-native-documents/picker', () => ({ pick: jest.fn(), saveDocuments: jest.fn(), errorCodes: {}, isErrorWithCode: () => false }))
jest.mock('@dr.pogodin/react-native-fs', () => ({ CachesDirectoryPath: '/cache', writeFile: jest.fn() }))

jest.mock('../push/native', () => ({ startNativePush: () => () => undefined, resetNativePush: () => Promise.resolve(), permissionDeps: () => undefined }))

const mockUpdates: { latest: unknown; staged: boolean } = { latest: undefined, staged: false }

const mockApkDeps = jest.fn((baseUrl: string) => ({
  baseUrl,
  installedVersionCode: 1,
  folder: '/cache/apk-updates',
  fetch: () => (mockUpdates.latest === undefined ? Promise.reject(new Error('offline')) : Promise.resolve(Response.json(mockUpdates.latest))),
  download: jest.fn(),
  hash: jest.fn(),
  install: jest.fn(),
  remove: jest.fn(),
  onInstallResult: () => jest.fn(),
}))

jest.mock('../updates/native', () => ({
  apkDeps: (baseUrl: string) => mockApkDeps(baseUrl),
  stageBundle: () => Promise.resolve(mockUpdates.staged),
  appVersion: '0.1.0 (1)',
}))

const scanned: {
  onBarcodeScanned?: ((codes: { rawValue?: string }[]) => void) | undefined
  output?: { outputResolution?: string; barcodeFormats?: string[] } | undefined
  camera?: { torchMode?: string; enableNativeTapToFocusGesture?: boolean } | undefined
  hasTorch: boolean
} = { hasTorch: true }

jest.mock('react-native-vision-camera', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native')
  return {
    useCameraDevice: () => ({ hasTorch: scanned.hasTorch }),
    Camera: (props: NonNullable<typeof scanned.camera> & { testID?: string }) => {
      scanned.camera = props
      return <View testID={props.testID} />
    },
  }
})

jest.mock('react-native-vision-camera-barcode-scanner', () => ({
  useBarcodeScannerOutput: (options: NonNullable<typeof scanned.output> & { onBarcodeScanned: (codes: { rawValue?: string }[]) => void }) => {
    scanned.output = options
    scanned.onBarcodeScanned = options.onBarcodeScanned
    return {}
  },
}))

const shown: {
  host: {
    hub: unknown
    checkForUpdates?: () => Promise<string>
    appVersion?: string
    pairAgain?: () => void
    onOutdated?: () => void
    onUnauthorized?: () => void
    onLoggedOut?: () => void
  }
  key: string | null
}[] = []

jest.mock('@scherff/ui', () => {
  const actual = jest.requireActual<typeof import('@scherff/ui')>('@scherff/ui')
  const { Text } = jest.requireActual<typeof import('react-native')>('react-native')
  return {
    ...actual,
    ScherffApp: ({ host }: { host: (typeof shown)[number]['host'] }) => {
      shown.push({ host, key: null })
      return <Text>app is running</Text>
    },
  }
})

const CODE = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO-_'
const LINK = `https://hub.example.test/scherff/pair#c=${CODE}`
const HUB = { origin: 'https://hub.example.test', base: '/scherff/' }

function build(stored: { token?: string; hub?: boolean } = {}, reply?: Response) {
  const secret = { token: stored.token }
  const record = { value: stored.hub === true ? { hub: HUB, deviceName: 'Phone' } : undefined }
  const manager: Manager = createManager({
    fetch: async () => reply ?? Response.json({ token: TOKEN, device: {}, apiVersion: 1 }),
    tokens: {
      read: async () => secret.token,
      write: async (_hub, token) => {
        secret.token = token
      },
      clear: async () => {
        secret.token = undefined
      },
    },
    hubs: {
      read: async () => record.value,
      write: async (value) => {
        record.value = value
      },
      clear: async () => {
        record.value = undefined
      },
    },
    mirror: memoryMirror(),
    options: { allowPlainHttp: false },
    deviceName: 'Phone',
    appVersion: '0.0.0',
  })
  return { manager, secret }
}

async function mount(manager: Manager) {
  render(<Root ready={{ manager, mirror: memoryMirror() }} />)
  await act(async () => {
    await manager.restore()
    await settle()
  })
}

beforeEach(() => {
  shown.length = 0
  mockApkDeps.mockClear()
  mockUpdates.latest = undefined
  mockUpdates.staged = false
})

afterEach(() => {
  setUiLocale('en')
})

describe('Root', () => {
  it('looks for app updates only on the paired hub and not before pairing', async () => {
    const unpaired = build()
    await mount(unpaired.manager)
    expect(mockApkDeps).not.toHaveBeenCalled()
  })

  it('uses the address of the paired hub for app updates', async () => {
    const paired = build({ token: TOKEN, hub: true })
    await mount(paired.manager)
    expect(mockApkDeps).toHaveBeenCalledWith('https://hub.example.test/scherff')
  })

  it('checks for updates from the settings button, shows the banner for a newer app and reports a bundle or nothing new', async () => {
    const paired = build({ token: TOKEN, hub: true })
    await mount(paired.manager)
    const host = shown.at(-1)?.host
    expect(host?.appVersion).toBe('0.1.0 (1)')
    await expect(host?.checkForUpdates?.()).rejects.toThrow('offline')
    mockUpdates.staged = true
    mockUpdates.latest = { versionCode: 1, versionName: '0.1.0', sha256: 'a'.repeat(64), size: 5, url: 'https://hub.example.test/ota/apk/1.apk', notes: '' }
    await expect(host?.checkForUpdates?.()).resolves.toBe('ready')
    mockUpdates.staged = false
    await expect(host?.checkForUpdates?.()).resolves.toBe('current')
    expect(screen.queryByText(/0\.1\.1/)).toBeNull()
    mockUpdates.latest = { versionCode: 2, versionName: '0.1.1', sha256: 'a'.repeat(64), size: 5, url: 'https://hub.example.test/ota/apk/2.apk', notes: '' }
    let outcome: string | undefined
    await act(async () => {
      outcome = await host?.checkForUpdates?.()
      await settle()
    })
    expect(outcome).toBe('app')
    expect(screen.getByText(/0\.1\.1/)).toBeTruthy()
  })

  it('shows the pair screen when nothing is stored and complains about a bad pasted link', async () => {
    const { manager } = build()
    await mount(manager)
    expect(screen.getByText('Connect this phone')).toBeTruthy()
    fireEvent.changeText(screen.getByLabelText('Pair link'), 'hello')
    fireEvent.press(screen.getByText('Continue'))
    expect(screen.getByText('This is not a valid pair link')).toBeTruthy()
  })

  it('shows the pair and scan screens in the device language before any session has loaded', async () => {
    const { manager } = build()
    jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED)
    jest.spyOn(I18nManager, 'getConstants').mockReturnValue({ isRTL: false, doLeftAndRightSwapInRTL: true, localeIdentifier: 'tr_TR' })
    await mount(manager)
    expect(screen.getByText('Bu telefonu bağla')).toBeTruthy()
    await act(async () => {
      fireEvent.press(screen.getByTestId('pair-scan'))
      await settle()
    })
    expect(screen.getByText('Kamerayı panelin Cihaz bağla ekranındaki QR koda tut')).toBeTruthy()
    expect(screen.getByText('Kapat')).toBeTruthy()
    jest.restoreAllMocks()
  })

  it('asks for the camera, scans a pair link from a QR code and goes to the confirm screen', async () => {
    const { manager } = build()
    const ask = jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED)
    await mount(manager)
    await act(async () => {
      fireEvent.press(screen.getByTestId('pair-scan'))
      await settle()
    })
    expect(ask).toHaveBeenCalledWith(PermissionsAndroid.PERMISSIONS.CAMERA)
    expect(screen.getByTestId('qr-camera')).toBeTruthy()
    expect(scanned.output?.barcodeFormats).toEqual(['qr-code'])
    expect(scanned.output?.outputResolution).toBe('full')
    expect(scanned.camera?.enableNativeTapToFocusGesture).toBe(true)
    expect(screen.getByTestId('qr-frame')).toBeTruthy()
    act(() => {
      scanned.onBarcodeScanned?.([{ rawValue: 'hello' }])
    })
    expect(screen.getByText('This QR code is not a pair link')).toBeTruthy()
    act(() => {
      scanned.onBarcodeScanned?.([{ rawValue: LINK }])
    })
    expect(screen.queryByTestId('qr-scan')).toBeNull()
    expect(screen.getByTestId('pair-confirm')).toBeTruthy()
    expect(screen.getByText(/hub\.example\.test\/scherff/)).toBeTruthy()
    jest.restoreAllMocks()
  })

  it('turns the torch on and off from the scan screen and hides the button without a torch', async () => {
    const { manager } = build()
    jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.GRANTED)
    await mount(manager)
    await act(async () => {
      fireEvent.press(screen.getByTestId('pair-scan'))
      await settle()
    })
    expect(scanned.camera?.torchMode).toBe('off')
    fireEvent.press(screen.getByTestId('qr-torch'))
    expect(scanned.camera?.torchMode).toBe('on')
    fireEvent.press(screen.getByTestId('qr-torch'))
    expect(scanned.camera?.torchMode).toBe('off')
    fireEvent.press(screen.getByTestId('qr-close'))
    scanned.hasTorch = false
    await act(async () => {
      fireEvent.press(screen.getByTestId('pair-scan'))
      await settle()
    })
    expect(screen.queryByTestId('qr-torch')).toBeNull()
    scanned.hasTorch = true
    jest.restoreAllMocks()
  })

  it('shows no camera when the permission is refused and closes with the close button', async () => {
    const { manager } = build()
    jest.spyOn(PermissionsAndroid, 'request').mockResolvedValue(PermissionsAndroid.RESULTS.DENIED)
    await mount(manager)
    await act(async () => {
      fireEvent.press(screen.getByTestId('pair-scan'))
      await settle()
    })
    expect(screen.queryByTestId('qr-camera')).toBeNull()
    expect(screen.getByText(/camera is not allowed/i)).toBeTruthy()
    fireEvent.press(screen.getByTestId('qr-close'))
    expect(screen.queryByTestId('qr-scan')).toBeNull()
    jest.restoreAllMocks()
  })

  it('names the hub on the confirm screen and sends nothing until the user agrees', async () => {
    const { manager, secret } = build()
    await mount(manager)
    fireEvent.changeText(screen.getByLabelText('Pair link'), LINK)
    fireEvent.press(screen.getByText('Continue'))
    expect(screen.getByText(/hub\.example\.test\/scherff/)).toBeTruthy()
    expect(secret.token).toBeUndefined()
    await act(async () => {
      fireEvent.press(screen.getByTestId('pair-confirm-yes'))
      await settle()
    })
    expect(secret.token).toBe(TOKEN)
    expect(screen.getByText('app is running')).toBeTruthy()
  })

  it('cancels the confirm screen with the back button', async () => {
    const { manager } = build()
    await mount(manager)
    const listeners: (() => boolean | null | undefined)[] = []
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      listeners.push(handler as () => boolean | null | undefined)
      return { remove: () => undefined }
    })
    act(() => {
      manager.receive(`scherff://pair?hub=${encodeURIComponent('https://hub.example.test/scherff/')}&code=${CODE}`)
    })
    expect(screen.getByTestId('pair-confirm')).toBeTruthy()
    act(() => {
      listeners.at(-1)?.()
    })
    expect(screen.queryByTestId('pair-confirm')).toBeNull()
    jest.restoreAllMocks()
  })

  it('says the link is invalid for a hostile deep link', async () => {
    const { manager } = build()
    await mount(manager)
    act(() => {
      manager.receive('scherff://pair?hub=http%3A%2F%2Fevil.example.test%2F&code=x')
    })
    expect(screen.getByText('This is not a valid pair link')).toBeTruthy()
  })

  it('runs the shared app with the stored token and asks to replace when a new link arrives', async () => {
    const { manager } = build({ token: TOKEN, hub: true })
    await mount(manager)
    expect(screen.getByText('app is running')).toBeTruthy()
    expect(shown.at(-1)?.host.hub).toEqual({ origin: 'https://hub.example.test/scherff', auth: { bearer: TOKEN } })
    act(() => {
      manager.receive(`scherff://pair?hub=${encodeURIComponent('https://other.example.test/')}&code=${CODE}`)
    })
    expect(screen.getByText('Replace')).toBeTruthy()
  })

  it('shows the disconnected screen when the token is gone and goes back to pairing', async () => {
    const { manager } = build({ hub: true })
    await mount(manager)
    expect(screen.getByText('This phone was disconnected')).toBeTruthy()
    fireEvent.press(screen.getByTestId('pair-again'))
    expect(screen.getByText('Connect this phone')).toBeTruthy()
  })

  it('leaves the app for the pair screen when the shared app asks to pair again', async () => {
    const { manager, secret } = build({ token: TOKEN, hub: true })
    await mount(manager)
    act(() => {
      shown.at(-1)?.host.pairAgain?.()
    })
    await act(async () => {
      await settle()
    })
    expect(screen.getByText('Connect this phone')).toBeTruthy()
    expect(secret.token).toBeUndefined()
  })

  it('removes the token at once when the shared app reports an unauthorized session and keeps the disconnected screen for its Pair again button', async () => {
    const { manager, secret } = build({ token: TOKEN, hub: true })
    await mount(manager)
    act(() => {
      shown.at(-1)?.host.onUnauthorized?.()
    })
    await act(async () => {
      await settle()
    })
    expect(secret.token).toBeUndefined()
    expect(manager.view().status).toBe('connected')
  })

  it('shows the update text when the shared app finds a newer hub', async () => {
    const { manager } = build({ token: TOKEN, hub: true })
    await mount(manager)
    act(() => {
      shown.at(-1)?.host.onOutdated?.()
    })
    expect(screen.getByText(/update/i)).toBeTruthy()
  })

  it('goes back to pairing without a token or address after signing out in the settings', async () => {
    const { manager, secret } = build({ token: TOKEN, hub: true })
    await mount(manager)
    act(() => {
      shown.at(-1)?.host.onLoggedOut?.()
    })
    await act(async () => {
      await settle()
    })
    expect(screen.getByText('Connect this phone')).toBeTruthy()
    expect(secret.token).toBeUndefined()
  })
})
