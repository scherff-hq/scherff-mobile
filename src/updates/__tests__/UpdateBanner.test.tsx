import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { UpdateBanner } from '../UpdateBanner'
import { INSTALL_RESULT_TIMEOUT_MS } from '../../config'
import type { ApkDeps, InstallResult } from '../apk'

const latest = { versionCode: 12, versionName: '0.1.0', sha256: 'a'.repeat(64), size: 5, url: 'https://hub.test/ota/apk/12.apk', notes: 'n' }
const metrics = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }

function build(over: Partial<ApkDeps> = {}): { deps: ApkDeps; emit: (result: InstallResult) => void } {
  let listener: ((result: InstallResult) => void) | undefined
  const deps: ApkDeps = {
    baseUrl: 'https://hub.test',
    installedVersionCode: 11,
    folder: '/cache/apk-updates',
    fetch: () => Promise.resolve(Response.json(latest)),
    download: () => Promise.resolve(),
    hash: () => Promise.resolve(latest.sha256),
    install: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    onInstallResult: (next) => {
      listener = next
      return () => {
        listener = undefined
      }
    },
    ...over,
  }
  return {
    deps,
    emit: (result) => {
      act(() => {
        listener?.(result)
      })
    },
  }
}

async function mount(deps: ApkDeps): Promise<void> {
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <UpdateBanner deps={deps} checks={0} />
    </SafeAreaProvider>,
  )
  await screen.findByText(/0\.1\.0/)
}

describe('UpdateBanner', () => {
  it('shows the installer failure after the update is handed over', async () => {
    const { deps, emit } = build()
    await mount(deps)
    fireEvent.press(screen.getByText(/update|güncelle/i))
    await act(async () => {
      await Promise.resolve()
    })
    emit({ status: 7, message: 'INSTALL_FAILED_INCOMPATIBLE' })
    expect(screen.getByText(/INSTALL_FAILED_INCOMPATIBLE/)).toBeTruthy()
  })

  it('shows why a download or checksum failure stopped the update', async () => {
    const { deps } = build({ download: () => Promise.reject(new Error('the update download failed with status 404')) })
    await mount(deps)
    fireEvent.press(screen.getByText(/update|güncelle/i))
    expect(await screen.findByText(/status 404/)).toBeTruthy()
  })

  it('returns to the update button when the install prompt is cancelled', async () => {
    const { deps, emit } = build()
    await mount(deps)
    fireEvent.press(screen.getByText(/update|güncelle/i))
    await act(async () => {
      await Promise.resolve()
    })
    emit({ status: 3, message: 'INSTALL_FAILED_ABORTED' })
    expect(screen.getByText(/update|güncelle/i)).toBeTruthy()
  })

  it('leaves the busy state with an error when the installer never answers', async () => {
    const { deps } = build()
    await mount(deps)
    jest.useFakeTimers()
    try {
      fireEvent.press(screen.getByText(/update|güncelle/i))
      await act(async () => {
        await Promise.resolve()
      })
      expect(screen.getByText(/downloading|indiriliyor/i)).toBeTruthy()
      act(() => {
        jest.advanceTimersByTime(INSTALL_RESULT_TIMEOUT_MS)
      })
      expect(screen.getByText(/no answer from the installer|yanıt gelmedi/)).toBeTruthy()
    } finally {
      jest.useRealTimers()
    }
  })

  it('does not time out once the installer has answered', async () => {
    const { deps, emit } = build()
    await mount(deps)
    jest.useFakeTimers()
    try {
      fireEvent.press(screen.getByText(/update|güncelle/i))
      await act(async () => {
        await Promise.resolve()
      })
      emit({ status: 3, message: 'INSTALL_FAILED_ABORTED' })
      act(() => {
        jest.advanceTimersByTime(INSTALL_RESULT_TIMEOUT_MS)
      })
      expect(screen.queryByText(/no answer from the installer|yanıt gelmedi/)).toBeNull()
      expect(screen.getByText(/update|güncelle/i)).toBeTruthy()
    } finally {
      jest.useRealTimers()
    }
  })
})
