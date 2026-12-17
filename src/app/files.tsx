import { createElement } from 'react'
import { NativeModules, Platform, View } from 'react-native'
import { saveDocuments } from '@react-native-documents/picker'
import { CachesDirectoryPath, downloadFile, exists, mkdir, moveFile, readDir, stopDownload, unlink } from '@dr.pogodin/react-native-fs'
import { WebView } from 'react-native-webview'
import type { LocalFiles, PlayerProps } from '@scherff/ui'

export interface FileActionsNative {
  open(path: string, mime: string, name: string): Promise<void>
  share(path: string, mime: string, name: string): Promise<void>
  saveToDownloads(path: string, mime: string, name: string): Promise<void>
}

export interface LocalFilesDeps {
  origin: string
  token: string
  native: FileActionsNative
  cacheLimit: number
}

const FOLDER = `${CachesDirectoryPath}/files`
const MEDIA_STORE_SDK = 29

export function nativeFileActions(): FileActionsNative | undefined {
  return (NativeModules as { FileActions?: FileActionsNative }).FileActions
}

export function safeName(name: string): string {
  const cleaned = name
    .replace(/[\\/\0]/g, '_')
    .replace(/^\.+/, '_')
    .trim()
  return cleaned === '' ? 'file' : cleaned.slice(-80)
}

function pathOf(uri: string): string {
  return uri.startsWith('file://') ? uri.slice('file://'.length) : uri
}

export function playerHtml(uri: string, kind: PlayerProps['kind']): string {
  const src = `file://${pathOf(uri).split('/').map(encodeURIComponent).join('/')}`
  const media = kind === 'video' ? `<video controls autoplay playsinline src="${src}"></video>` : `<audio controls src="${src}"></audio>`
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#000;display:flex;align-items:center;justify-content:center}video{width:100%;max-height:100%}audio{width:100%}</style></head><body>${media}</body></html>`
}

export function Player({ uri, kind }: PlayerProps): React.JSX.Element {
  return createElement(
    View,
    { style: { flex: 1, backgroundColor: '#000000' } },
    createElement(WebView, {
      originWhitelist: ['*'],
      source: { html: playerHtml(uri, kind), baseUrl: 'file:///' },
      allowFileAccess: true,
      allowingReadAccessToURL: 'file:///',
      mediaPlaybackRequiresUserAction: false,
      allowsInlineMediaPlayback: true,
      javaScriptEnabled: false,
      domStorageEnabled: false,
      style: { flex: 1, backgroundColor: '#000000' },
    }),
  )
}

async function cachedPath(fileId: string): Promise<string | undefined> {
  const folder = `${FOLDER}/${fileId}`
  if (!(await exists(folder))) return undefined
  const [found] = (await readDir(folder)).filter((entry) => entry.isFile())
  return found === undefined ? undefined : found.path
}

async function prune(limit: number): Promise<void> {
  if (!(await exists(FOLDER))) return
  const folders = await Promise.all(
    (await readDir(FOLDER)).map(async (entry) => {
      if (!entry.isDirectory()) return { path: entry.path, size: Infinity, time: 0 }
      const inside = await readDir(entry.path)
      return {
        path: entry.path,
        size: inside.reduce((sum, file) => sum + file.size, 0),
        time: Math.max(0, ...inside.map((file) => file.mtime?.getTime() ?? 0)),
      }
    }),
  )
  let used = 0
  for (const folder of folders.sort((a, b) => b.time - a.time)) {
    used += folder.size
    if (used > limit) await unlink(folder.path).catch(() => undefined)
  }
}

async function fetchInto(deps: LocalFilesDeps, fileId: string, name: string, options: Parameters<LocalFiles['fetch']>[2]): Promise<string> {
  const folder = `${FOLDER}/${fileId}`
  const target = `${folder}/${safeName(name)}`
  const partial = `${folder}.part`
  await mkdir(folder)
  let job = 0
  const { jobId, promise } = downloadFile({
    fromUrl: `${deps.origin}/api/files/${fileId}`,
    toFile: partial,
    headers: { authorization: `Bearer ${deps.token}` },
    progressInterval: 150,
    begin: ({ jobId: started }) => {
      job = started
    },
    progress: ({ bytesWritten, contentLength }) => {
      options.onProgress(bytesWritten, contentLength)
    },
  })
  const stop = (): void => {
    stopDownload(job === 0 ? jobId : job)
  }
  options.signal.addEventListener('abort', stop)
  try {
    const { statusCode } = await promise
    if (options.signal.aborted) throw new Error('cancelled')
    if (statusCode !== 200) throw new Error(`the file answered ${String(statusCode)}`)
    await moveFile(partial, target)
    return `file://${target}`
  } catch (error) {
    await unlink(partial).catch(() => undefined)
    throw error
  } finally {
    options.signal.removeEventListener('abort', stop)
  }
}

async function saveLegacy(uri: string, name: string, mime: string): Promise<void> {
  await saveDocuments({ sourceUris: [uri], fileName: name, mimeType: mime === '' ? 'application/octet-stream' : mime })
}

export function createLocalFiles(deps: LocalFilesDeps): LocalFiles {
  void prune(deps.cacheLimit).catch(() => undefined)
  return {
    cached: async (fileId) => {
      const found = await cachedPath(fileId)
      return found === undefined ? undefined : `file://${found}`
    },
    fetch: (fileId, name, options) => fetchInto(deps, fileId, name, options),
    open: (uri, name, mime) => deps.native.open(pathOf(uri), mime, name),
    share: (uri, name, mime) => deps.native.share(pathOf(uri), mime, name),
    save: (uri, name, mime) =>
      Number(Platform.Version) >= MEDIA_STORE_SDK ? deps.native.saveToDownloads(pathOf(uri), mime, name) : saveLegacy(uri, name, mime),
    Player,
  }
}
