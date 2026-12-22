import { Linking, Share } from 'react-native'
import { errorCodes, isErrorWithCode, pick, saveDocuments } from '@react-native-documents/picker'
import { CachesDirectoryPath, downloadFile, unlink } from '@dr.pogodin/react-native-fs'
import { TerminalView } from '@scherff/ui'
import type { KeyValue, LocalFiles, PickedFile, UiHost } from '@scherff/ui'
import { createLocalFiles, nativeFileActions } from './app/files'
import { createNativeSocketFactory } from './app/native-socket'
import { nativeGallery } from './gallery.native'
import { audioForm, nativeRecorder } from './recorder.native'
import { nativeShares } from './shares.native'
import type { NativeSocketConstructor } from './app/native-socket'
import { hubUrl } from './hub/address'
import type { Credentials } from './app/manager'
import type { Mirror } from './storage/mirror'

export interface PhoneHostDeps {
  credentials: Credentials
  mirror: Mirror
  fetch: typeof fetch
  socket: NativeSocketConstructor
  pairAgain: () => void
  onOutdated: () => void
  onUnauthorized: () => void
  onLoggedOut: () => void
  checkForUpdates: () => Promise<'ready' | 'current' | 'app'>
  appVersion: string
}

function attempt(run: () => void): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      run()
      resolve()
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)))
    }
  })
}

export function mirrorStorage(mirror: Mirror): KeyValue {
  return {
    get: (key) => Promise.resolve(mirror.getItem(key)),
    set: (key, value) =>
      attempt(() => {
        mirror.setItem(key, value)
      }),
    remove: (key) =>
      attempt(() => {
        mirror.removeItem(key)
      }),
    keys: () => Promise.resolve(Array.from({ length: mirror.length }, (_, index) => mirror.key(index)).filter((key): key is string => key !== null)),
  }
}

export function dataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '')
    }
    reader.onerror = () => {
      reject(new Error('the file could not be read'))
    }
    reader.readAsDataURL(blob)
  })
}

export function hubOrigin(credentials: Credentials): string {
  return hubUrl(credentials.hub).replace(/\/$/, '')
}

async function fetchFile(deps: PhoneHostDeps, fileId: string): Promise<{ uri: string; type: string }> {
  const response = await deps.fetch(`${hubOrigin(deps.credentials)}/api/files/${fileId}`, {
    headers: { authorization: `Bearer ${deps.credentials.token}` },
  })
  if (!response.ok) throw new Error(`the file answered ${String(response.status)}`)
  const blob = await response.blob()
  const type = (blob.type === '' ? (response.headers.get('content-type') ?? '') : blob.type).split(';')[0]?.trim() ?? ''
  return { uri: await dataUri(blob), type }
}

async function pickFiles({ multiple }: { multiple: boolean }): Promise<PickedFile[]> {
  try {
    const picked = await pick({ allowMultiSelection: multiple })
    return picked.map((file) => ({ name: file.name ?? 'file', type: file.type ?? 'application/octet-stream', size: file.size ?? 0, uri: file.uri }))
  } catch (error) {
    if (isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED) return []
    throw error
  }
}

async function download(deps: PhoneHostDeps, fileId: string, name: string): Promise<void> {
  const path = `${CachesDirectoryPath}/${fileId}`
  let type = ''
  try {
    const { promise } = downloadFile({
      fromUrl: `${hubOrigin(deps.credentials)}/api/files/${fileId}`,
      toFile: path,
      headers: { authorization: `Bearer ${deps.credentials.token}` },
      begin: ({ headers }) => {
        type =
          Object.entries(headers)
            .find(([key]) => key.toLowerCase() === 'content-type')?.[1]
            ?.split(';')[0]
            ?.trim() ?? ''
      },
    })
    const { statusCode } = await promise
    if (statusCode !== 200) throw new Error(`the file answered ${String(statusCode)}`)
    await saveDocuments({ sourceUris: [`file://${path}`], fileName: name, mimeType: type === '' ? 'application/octet-stream' : type })
  } finally {
    await unlink(path).catch(() => undefined)
  }
}

async function cachedUri(files: LocalFiles, fileId: string, name: string): Promise<string> {
  return (await files.cached(fileId)) ?? (await files.fetch(fileId, name, { onProgress: () => undefined, signal: new AbortController().signal }))
}

async function saveCached(files: LocalFiles, fileId: string, name: string): Promise<void> {
  await files.save(await cachedUri(files, fileId, name), name, '')
}

const FILE_CACHE_BYTES = 512 * 1024 * 1024

export function createPhoneHost(deps: PhoneHostDeps): UiHost {
  const native = nativeFileActions()
  const files =
    native === undefined
      ? undefined
      : createLocalFiles({ origin: hubOrigin(deps.credentials), token: deps.credentials.token, native, cacheLimit: FILE_CACHE_BYTES })
  const gallery = nativeGallery()
  const shares = nativeShares()
  return {
    platform: 'android',
    storage: mirrorStorage(deps.mirror),
    openUrl: (url) => {
      Linking.openURL(url).catch(() => undefined)
    },
    pickFiles,
    copy: async (text) => {
      await Share.share({ message: text })
    },
    fileUrl: async (fileId) => (files === undefined ? (await fetchFile(deps, fileId)).uri : cachedUri(files, fileId, fileId)),
    posterUrl: async (fileId) => (await fetchFile(deps, `${fileId}/poster`)).uri,
    download: (fileId, name) => (files === undefined ? download(deps, fileId, name) : saveCached(files, fileId, name)),
    ...(files === undefined ? {} : { files }),
    ...(gallery === undefined ? {} : { gallery }),
    ...(shares === undefined ? {} : { shares }),
    TerminalView,
    recorder: nativeRecorder(),
    audioForm,
    hub: { origin: hubOrigin(deps.credentials), auth: { bearer: deps.credentials.token } },
    socketFactory: createNativeSocketFactory(deps.credentials.token, deps.socket),
    pairAgain: deps.pairAgain,
    onOutdated: deps.onOutdated,
    onUnauthorized: deps.onUnauthorized,
    onLoggedOut: deps.onLoggedOut,
    checkForUpdates: deps.checkForUpdates,
    appVersion: deps.appVersion,
  }
}
