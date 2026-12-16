export interface ApkInfo {
  versionCode: number
  versionName: string
  sha256: string
  size: number
  url: string
  notes: string
}

export interface InstallResult {
  status: number
  message: string
}

export const INSTALL_STATUS = { success: 0, aborted: 3 }

export interface ApkDeps {
  baseUrl: string
  installedVersionCode: number
  folder: string
  fetch: typeof fetch
  download: (url: string, path: string) => Promise<void>
  hash: (path: string) => Promise<string>
  install: (path: string) => Promise<void>
  remove: (path: string) => Promise<void>
  onInstallResult: (listener: (result: InstallResult) => void) => () => void
}

export function parseLatest(value: unknown): ApkInfo | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const { versionCode, versionName, sha256, size, url, notes } = value as Record<string, unknown>
  if (typeof versionCode !== 'number' || !Number.isInteger(versionCode) || versionCode < 1) return undefined
  if (typeof versionName !== 'string' || typeof url !== 'string' || typeof notes !== 'string') return undefined
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256)) return undefined
  if (typeof size !== 'number' || !Number.isInteger(size) || size < 0) return undefined
  return { versionCode, versionName, sha256, size, url, notes }
}

export async function checkApk(deps: ApkDeps): Promise<ApkInfo | undefined> {
  try {
    const response = await deps.fetch(`${deps.baseUrl}/ota/apk/latest.json`, { headers: { 'cache-control': 'no-cache' } })
    if (!response.ok) return undefined
    const latest = parseLatest(await response.json())
    if (latest === undefined || latest.versionCode <= deps.installedVersionCode) return undefined
    return new URL(latest.url).origin === new URL(deps.baseUrl).origin ? latest : undefined
  } catch {
    return undefined
  }
}

export async function applyApk(deps: ApkDeps, info: ApkInfo): Promise<void> {
  const path = `${deps.folder}/${String(info.versionCode)}.apk`
  try {
    await deps.download(info.url, path)
    if ((await deps.hash(path)) !== info.sha256) throw new Error('the downloaded update failed its checksum')
  } catch (error) {
    await deps.remove(path)
    throw error
  }
  await deps.install(path)
}

export function failureDetail(result: InstallResult): string | undefined {
  if (result.status === INSTALL_STATUS.success || result.status === INSTALL_STATUS.aborted) return undefined
  return result.message === '' ? `code ${String(result.status)}` : result.message
}
