import { pick, saveDocuments } from '@react-native-documents/picker'
import { NativeModules } from 'react-native'
import { downloadFile, exists, readDir, unlink } from '@dr.pogodin/react-native-fs'
import { createPhoneHost, dataUri, hubOrigin, mirrorStorage } from '../host.native'
import type { PhoneHostDeps } from '../host.native'
import { memoryMirror, TOKEN } from '../app/__tests__/support'

jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  saveDocuments: jest.fn(),
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
  isErrorWithCode: (error: unknown) => typeof error === 'object' && error !== null && 'code' in error,
}))
jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/cache',
  downloadFile: jest.fn(),
  exists: jest.fn(() => Promise.resolve(false)),
  mkdir: jest.fn(() => Promise.resolve()),
  moveFile: jest.fn(() => Promise.resolve()),
  readDir: jest.fn(() => Promise.resolve([])),
  unlink: jest.fn(() => Promise.resolve()),
}))

class StubReader {
  result: string | null = null
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  readAsDataURL(blob: Blob): void {
    void blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString('base64')}`
      this.onload?.()
    })
  }
}

Object.assign(globalThis, { FileReader: StubReader })

const HUB = { origin: 'https://hub.example.test', base: '/scherff/' }

function deps(over: Partial<PhoneHostDeps> = {}): PhoneHostDeps {
  return {
    credentials: { hub: HUB, token: TOKEN },
    mirror: memoryMirror(),
    fetch: jest.fn(),
    socket: jest.fn() as never,
    pairAgain: jest.fn(),
    onOutdated: jest.fn(),
    onUnauthorized: jest.fn(),
    onLoggedOut: jest.fn(),
    checkForUpdates: jest.fn(),
    appVersion: '0.1.0 (3)',
    ...over,
  }
}

describe('phone host', () => {
  it('speaks as an Android phone with the device token as a bearer and the hub path as origin', () => {
    const host = createPhoneHost(deps())
    expect(host.platform).toBe('android')
    expect(host.hub).toEqual({ origin: 'https://hub.example.test/scherff', auth: { bearer: TOKEN } })
    expect(hubOrigin({ hub: { origin: 'https://h.example.test', base: '/' }, token: TOKEN })).toBe('https://h.example.test')
  })

  it('hands the pairing, outdated and sign out hooks through', () => {
    const given = deps()
    const host = createPhoneHost(given)
    host.pairAgain?.()
    host.onOutdated?.()
    host.onUnauthorized?.()
    host.onLoggedOut?.()
    expect(given.pairAgain).toHaveBeenCalledTimes(1)
    expect(given.onOutdated).toHaveBeenCalledTimes(1)
    expect(given.onUnauthorized).toHaveBeenCalledTimes(1)
    expect(given.onLoggedOut).toHaveBeenCalledTimes(1)
  })

  it('hands the update check and the app version to the settings button', () => {
    const given = deps()
    const host = createPhoneHost(given)
    void host.checkForUpdates?.()
    expect(given.checkForUpdates).toHaveBeenCalledTimes(1)
    expect(host.appVersion).toBe('0.1.0 (3)')
  })

  it('keeps drafts and folder state in the mirror and refuses keys outside it', async () => {
    const mirror = memoryMirror()
    const storage = mirrorStorage(mirror)
    await storage.set('scherff.draft.c1', 'half')
    expect(await storage.get('scherff.draft.c1')).toBe('half')
    expect(await storage.keys()).toEqual(['scherff.draft.c1'])
    await storage.remove('scherff.draft.c1')
    expect(await storage.get('scherff.draft.c1')).toBeNull()
    mirror.setItem = () => {
      throw new Error('key outside the mirror')
    }
    await expect(storage.set('app.hub', 'x')).rejects.toThrow()
  })

  it('opens the socket with the token in a header and never in the address', () => {
    const opened: { url: string; options: unknown }[] = []
    class Socket {
      onopen = null
      onmessage = null
      onclose = null
      onerror = null
      constructor(url: string, _protocols: undefined, options: unknown) {
        opened.push({ url, options })
      }
      close(): void {
        opened.length += 0
      }
    }
    const host = createPhoneHost(deps({ socket: Socket }))
    host.socketFactory?.('wss://hub.example.test/scherff/ws?since=1', { open: jest.fn(), message: jest.fn(), close: jest.fn() })
    expect(opened[0]?.url).not.toContain(TOKEN)
    expect(opened[0]?.options).toEqual({ headers: { Authorization: `Bearer ${TOKEN}` } })
  })

  it('fetches a file with the bearer and no credentials and turns it into a data address', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = []
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return new Response(new Blob(['abc'], { type: 'image/png' }))
    }) as unknown as typeof fetch
    const host = createPhoneHost(deps({ fetch: fetcher }))
    const uri = await host.fileUrl('01HFILE')
    expect(calls[0]?.url).toBe('https://hub.example.test/scherff/api/files/01HFILE')
    expect((calls[0]?.init?.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`)
    expect(uri.startsWith('data:image/png;base64,')).toBe(true)
  })

  it('fetches a video poster with the bearer and turns it into a data address', async () => {
    const calls: { url: string; init: RequestInit | undefined }[] = []
    const fetcher = (async (url: string, init?: RequestInit) => {
      calls.push({ url, init })
      return new Response(new Blob(['abc'], { type: 'image/jpeg' }))
    }) as unknown as typeof fetch
    const host = createPhoneHost(deps({ fetch: fetcher }))
    const uri = await host.posterUrl('01HFILE')
    expect(calls[0]?.url).toBe('https://hub.example.test/scherff/api/files/01HFILE/poster')
    expect((calls[0]?.init?.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`)
    expect(uri.startsWith('data:image/jpeg;base64,')).toBe(true)
  })

  it('fails the file address when the hub refuses', async () => {
    const host = createPhoneHost(deps({ fetch: (async () => new Response('no', { status: 404 })) as unknown as typeof fetch }))
    await expect(host.fileUrl('01HFILE')).rejects.toThrow('404')
  })

  it('reads a blob as a data address', async () => {
    expect(await dataUri(new Blob(['x'], { type: 'text/plain' }))).toBe('data:text/plain;base64,eA==')
  })

  it('returns no files when the picker is cancelled and the picked ones with name, type and size otherwise', async () => {
    const host = createPhoneHost(deps())
    jest.mocked(pick).mockRejectedValueOnce({ code: 'OPERATION_CANCELED' })
    expect(await host.pickFiles({ multiple: true })).toEqual([])
    jest.mocked(pick).mockResolvedValueOnce([{ uri: 'content://a', name: 'a.png', type: 'image/png', size: 5 }] as never)
    expect(await host.pickFiles({ multiple: false })).toEqual([{ uri: 'content://a', name: 'a.png', type: 'image/png', size: 5 }])
    expect(pick).toHaveBeenLastCalledWith({ allowMultiSelection: false })
  })

  function serve(statusCode: number, headers: Record<string, string>): void {
    jest.mocked(downloadFile).mockImplementationOnce(((options: { begin?: (r: unknown) => void }) => {
      options.begin?.({ jobId: 1, statusCode, contentLength: 51282089, headers })
      return { jobId: 1, promise: Promise.resolve({ jobId: 1, statusCode, bytesWritten: 51282089 }) }
    }) as never)
  }

  it('streams a download to the cache folder with the bearer, never through memory, and asks where to save', async () => {
    const fetcher = jest.fn()
    serve(200, { 'content-type': 'application/octet-stream' })
    const host = createPhoneHost(deps({ fetch: fetcher as unknown as typeof fetch }))
    await host.download('01HFILE', 'scherff-preview-0.1.0-29960401.apk')
    expect(fetcher).not.toHaveBeenCalled()
    expect(downloadFile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fromUrl: 'https://hub.example.test/scherff/api/files/01HFILE',
        toFile: '/cache/01HFILE',
        headers: { authorization: `Bearer ${TOKEN}` },
      }),
    )
    expect(saveDocuments).toHaveBeenLastCalledWith({
      sourceUris: ['file:///cache/01HFILE'],
      fileName: 'scherff-preview-0.1.0-29960401.apk',
      mimeType: 'application/octet-stream',
    })
    expect(unlink).toHaveBeenLastCalledWith('/cache/01HFILE')
  })

  it('takes the type of the download from the response header whatever its case and falls back to a generic type', async () => {
    serve(200, { 'Content-Type': 'application/pdf; charset=binary' })
    await createPhoneHost(deps()).download('01HFILE', 'report.pdf')
    expect(saveDocuments).toHaveBeenLastCalledWith({ sourceUris: ['file:///cache/01HFILE'], fileName: 'report.pdf', mimeType: 'application/pdf' })
    serve(200, {})
    await createPhoneHost(deps()).download('01HFILE', 'notes')
    expect(saveDocuments).toHaveBeenLastCalledWith({ sourceUris: ['file:///cache/01HFILE'], fileName: 'notes', mimeType: 'application/octet-stream' })
  })

  describe('with files kept on the phone', () => {
    const modules = NativeModules as Record<string, unknown>
    beforeEach(() => {
      modules.FileActions = {}
    })
    afterEach(() => {
      delete modules.FileActions
    })

    it('shows a picture from a file on the phone instead of carrying its bytes as text', async () => {
      const fetcher = jest.fn()
      serve(200, { 'content-type': 'image/jpeg' })
      const host = createPhoneHost(deps({ fetch: fetcher as unknown as typeof fetch }))
      expect(await host.fileUrl('01HFILE')).toBe('file:///cache/files/01HFILE/01HFILE')
      expect(fetcher).not.toHaveBeenCalled()
      expect(downloadFile).toHaveBeenLastCalledWith(
        expect.objectContaining({ fromUrl: 'https://hub.example.test/scherff/api/files/01HFILE', headers: { authorization: `Bearer ${TOKEN}` } }),
      )
    })

    it('shows a picture that is already on the phone without downloading it again', async () => {
      const host = createPhoneHost(deps())
      await Promise.resolve()
      jest.mocked(downloadFile).mockClear()
      jest.mocked(exists).mockResolvedValueOnce(true)
      jest.mocked(readDir).mockResolvedValueOnce([{ path: '/cache/files/01HFILE/a.jpg', isFile: () => true }] as never)
      expect(await host.fileUrl('01HFILE')).toBe('file:///cache/files/01HFILE/a.jpg')
      expect(downloadFile).not.toHaveBeenCalled()
    })

    it('fails the picture when the hub refuses it', async () => {
      serve(404, {})
      await expect(createPhoneHost(deps()).fileUrl('01HFILE')).rejects.toThrow('404')
    })
  })

  it('fails the download and clears the cache copy when the hub refuses or the save is cancelled', async () => {
    serve(404, {})
    await expect(createPhoneHost(deps()).download('01HFILE', 'a.bin')).rejects.toThrow('404')
    expect(unlink).toHaveBeenLastCalledWith('/cache/01HFILE')
    serve(200, {})
    jest.mocked(saveDocuments).mockRejectedValueOnce(new Error('cancelled'))
    await expect(createPhoneHost(deps()).download('01HFILE', 'a.bin')).rejects.toThrow('cancelled')
    expect(unlink).toHaveBeenLastCalledWith('/cache/01HFILE')
  })
})
