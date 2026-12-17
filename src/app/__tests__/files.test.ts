import { NativeModules, Platform } from 'react-native'
import { saveDocuments } from '@react-native-documents/picker'
import { downloadFile, exists, mkdir, moveFile, readDir, stopDownload, unlink } from '@dr.pogodin/react-native-fs'
import { createLocalFiles, nativeFileActions, playerHtml, safeName } from '../files'
import type { FileActionsNative } from '../files'
import { createPhoneHost } from '../../host.native'
import { memoryMirror, TOKEN } from './support'

jest.mock('@dr.pogodin/react-native-fs', () => ({
  CachesDirectoryPath: '/cache',
  downloadFile: jest.fn(),
  exists: jest.fn(),
  mkdir: jest.fn(() => Promise.resolve()),
  moveFile: jest.fn(() => Promise.resolve()),
  readDir: jest.fn(),
  stopDownload: jest.fn(),
  unlink: jest.fn(() => Promise.resolve()),
}))
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  saveDocuments: jest.fn(() => Promise.resolve([])),
  errorCodes: {},
  isErrorWithCode: () => false,
}))

function native(): jest.Mocked<FileActionsNative> {
  const done = (): Promise<void> => Promise.resolve()
  const mock = (): jest.Mock<Promise<void>, [string, string, string]> => jest.fn<Promise<void>, [string, string, string]>(done)
  return { open: mock(), share: mock(), saveToDownloads: mock() }
}

const ORIGIN = 'https://hub.example.test/scherff'
const LIMIT = 1000

function serve(statusCode: number, events: { jobId?: number; bytes?: [number, number][] } = {}): void {
  jest.mocked(downloadFile).mockImplementationOnce(((options: { begin?: (r: unknown) => void; progress?: (r: unknown) => void }) => {
    options.begin?.({ jobId: events.jobId ?? 7, statusCode, contentLength: 100, headers: {} })
    for (const [bytesWritten, contentLength] of events.bytes ?? []) options.progress?.({ jobId: 7, bytesWritten, contentLength })
    return { jobId: events.jobId ?? 7, promise: Promise.resolve({ jobId: 7, statusCode, bytesWritten: 100 }) }
  }) as never)
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(exists).mockResolvedValue(false)
  Object.defineProperty(Platform, 'Version', { configurable: true, get: () => 34 })
})

describe('local files', () => {
  it('names cached files safely', () => {
    expect(safeName('a/b\\c.pdf')).toBe('a_b_c.pdf')
    expect(safeName('..hidden')).toBe('_hidden')
    expect(safeName('  ')).toBe('file')
  })

  it('reports a file as cached only when its folder holds a finished file', async () => {
    const files = createLocalFiles({ origin: ORIGIN, token: TOKEN, native: native(), cacheLimit: LIMIT })
    jest.mocked(exists).mockResolvedValueOnce(false)
    expect(await files.cached('01A')).toBeUndefined()
    jest.mocked(exists).mockResolvedValueOnce(true)
    jest.mocked(readDir).mockResolvedValueOnce([{ name: 'a.pdf', path: '/cache/files/01A/a.pdf', isFile: () => true }] as never)
    expect(await files.cached('01A')).toBe('file:///cache/files/01A/a.pdf')
  })

  it('streams to a partial file with the bearer, reports progress and moves it into place', async () => {
    const files = createLocalFiles({ origin: ORIGIN, token: TOKEN, native: native(), cacheLimit: LIMIT })
    serve(200, { bytes: [[25, 100]] })
    const seen: [number, number][] = []
    const uri = await files.fetch('01A', 'report.pdf', {
      signal: new AbortController().signal,
      onProgress: (received, total) => {
        seen.push([received, total])
      },
    })
    expect(uri).toBe('file:///cache/files/01A/report.pdf')
    expect(mkdir).toHaveBeenCalledWith('/cache/files/01A')
    expect(downloadFile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        fromUrl: `${ORIGIN}/api/files/01A`,
        toFile: '/cache/files/01A.part',
        headers: { authorization: `Bearer ${TOKEN}` },
      }),
    )
    expect(seen).toEqual([[25, 100]])
    expect(moveFile).toHaveBeenCalledWith('/cache/files/01A.part', '/cache/files/01A/report.pdf')
  })

  it('removes the partial file when the hub refuses', async () => {
    const files = createLocalFiles({ origin: ORIGIN, token: TOKEN, native: native(), cacheLimit: LIMIT })
    serve(404)
    await expect(files.fetch('01A', 'a.bin', { signal: new AbortController().signal, onProgress: jest.fn() })).rejects.toThrow('404')
    expect(unlink).toHaveBeenLastCalledWith('/cache/files/01A.part')
    expect(moveFile).not.toHaveBeenCalled()
  })

  it('stops the running download when the signal aborts', async () => {
    const files = createLocalFiles({ origin: ORIGIN, token: TOKEN, native: native(), cacheLimit: LIMIT })
    const controller = new AbortController()
    jest.mocked(downloadFile).mockImplementationOnce(((options: { begin?: (r: unknown) => void }) => {
      options.begin?.({ jobId: 9, statusCode: 200, contentLength: 100, headers: {} })
      return {
        jobId: 9,
        promise: new Promise((resolve) => {
          setTimeout(() => {
            resolve({ jobId: 9, statusCode: 200, bytesWritten: 1 })
          }, 0)
        }),
      }
    }) as never)
    const running = files.fetch('01A', 'a.bin', { signal: controller.signal, onProgress: jest.fn() })
    await Promise.resolve()
    await Promise.resolve()
    controller.abort()
    await expect(running).rejects.toThrow('cancelled')
    expect(stopDownload).toHaveBeenCalledWith(9)
    expect(moveFile).not.toHaveBeenCalled()
  })

  it('hands plain paths, type and name to the native actions', async () => {
    const actions = native()
    const files = createLocalFiles({ origin: ORIGIN, token: TOKEN, native: actions, cacheLimit: LIMIT })
    await files.open('file:///cache/files/01A/50% a b.pdf', 'a b.pdf', 'application/pdf')
    await files.share('file:///cache/files/01A/a.pdf', 'a.pdf', 'application/pdf')
    await files.save('file:///cache/files/01A/a.pdf', 'a.pdf', 'application/pdf')
    expect(actions.open).toHaveBeenCalledWith('/cache/files/01A/50% a b.pdf', 'application/pdf', 'a b.pdf')
    expect(actions.share).toHaveBeenCalledWith('/cache/files/01A/a.pdf', 'application/pdf', 'a.pdf')
    expect(actions.saveToDownloads).toHaveBeenCalledWith('/cache/files/01A/a.pdf', 'application/pdf', 'a.pdf')
  })

  it('builds a player page that cannot be broken out of by the file name', () => {
    const video = playerHtml('file:///cache/files/01A/"><script>x</script>.mp4', 'video')
    expect(video).toContain('<video controls autoplay playsinline src="file:///cache/files/01A/%22%3E%3Cscript%3Ex%3C/script%3E.mp4">')
    expect(video).not.toContain('<script>')
    expect(playerHtml('file:///c/a #1?.ogg', 'audio')).toContain('<audio controls src="file:///c/a%20%231%3F.ogg">')
  })

  it('saves through the system save dialog before Android 10', async () => {
    Object.defineProperty(Platform, 'Version', { configurable: true, get: () => 28 })
    const actions = native()
    const files = createLocalFiles({ origin: ORIGIN, token: TOKEN, native: actions, cacheLimit: LIMIT })
    await files.save('file:///cache/files/01A/a.pdf', 'a.pdf', '')
    expect(actions.saveToDownloads).not.toHaveBeenCalled()
    expect(saveDocuments).toHaveBeenCalledWith({ sourceUris: ['file:///cache/files/01A/a.pdf'], fileName: 'a.pdf', mimeType: 'application/octet-stream' })
  })

  it('drops the oldest downloads and stale partial files once the cache passes its limit', async () => {
    const dir = (path: string) => ({ path, isDirectory: () => true, isFile: () => false })
    const file = (size: number, time: number) => ({ size, mtime: new Date(time), isFile: () => true })
    jest.mocked(exists).mockResolvedValueOnce(true)
    jest.mocked(readDir).mockImplementation(((path: string) =>
      Promise.resolve(
        {
          '/cache/files': [
            dir('/cache/files/old'),
            dir('/cache/files/new'),
            dir('/cache/files/mid'),
            { path: '/cache/files/x.part', isDirectory: () => false },
          ],
          '/cache/files/old': [file(400, 1)],
          '/cache/files/mid': [file(400, 2)],
          '/cache/files/new': [file(500, 3)],
        }[path],
      )) as never)
    createLocalFiles({ origin: ORIGIN, token: TOKEN, native: native(), cacheLimit: LIMIT })
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(
      jest
        .mocked(unlink)
        .mock.calls.map(([path]) => path)
        .sort(),
    ).toEqual(['/cache/files/old', '/cache/files/x.part'])
    jest.mocked(readDir).mockReset()
  })
})

describe('phone host with the native file actions', () => {
  const deps = () => ({
    credentials: { hub: { origin: 'https://hub.example.test', base: '/scherff/' }, token: TOKEN },
    mirror: memoryMirror(),
    fetch: jest.fn() as never,
    socket: jest.fn() as never,
    pairAgain: jest.fn(),
    onOutdated: jest.fn(),
    onUnauthorized: jest.fn(),
    onLoggedOut: jest.fn(),
    checkForUpdates: jest.fn(),
    appVersion: '0.1.0 (3)',
  })

  afterEach(() => {
    delete (NativeModules as { FileActions?: unknown }).FileActions
  })

  it('has no local files on an app without the native module so the old save dialog still works', () => {
    expect(nativeFileActions()).toBeUndefined()
    expect(createPhoneHost(deps()).files).toBeUndefined()
  })

  it('offers local files and saves a download to Downloads without a picker', async () => {
    const actions = native()
    Object.assign(NativeModules, { FileActions: actions })
    const host = createPhoneHost(deps())
    expect(host.files).toBeDefined()
    jest.mocked(exists).mockResolvedValueOnce(false)
    serve(200)
    await host.download('01A', 'report.pdf')
    expect(actions.saveToDownloads).toHaveBeenCalledWith('/cache/files/01A/report.pdf', '', 'report.pdf')
  })
})
