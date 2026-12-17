import { applyApk, checkApk, failureDetail, findApk, parseLatest } from '../apk'
import type { ApkDeps, ApkInfo } from '../apk'

const info: ApkInfo = { versionCode: 12, versionName: '0.1.0', sha256: 'a'.repeat(64), size: 5, url: 'https://hub.test/ota/apk/12.apk', notes: 'n' }

function deps(over: Partial<ApkDeps> = {}): ApkDeps {
  return {
    baseUrl: 'https://hub.test',
    installedVersionCode: 11,
    folder: '/cache/apk-updates',
    fetch: () => Promise.resolve(Response.json(info)),
    download: () => Promise.resolve(),
    hash: () => Promise.resolve(info.sha256),
    install: () => Promise.resolve(),
    remove: () => Promise.resolve(),
    onInstallResult: () => () => undefined,
    ...over,
  }
}

describe('parseLatest', () => {
  it('accepts a complete entry and rejects a partial one', () => {
    expect(parseLatest(info)).toEqual(info)
    expect(parseLatest({ ...info, sha256: 'short' })).toBeUndefined()
    expect(parseLatest({ versionCode: 'x' })).toBeUndefined()
    expect(parseLatest(null)).toBeUndefined()
  })
})

describe('findApk', () => {
  it('returns the newer entry and nothing when the installed one is current', async () => {
    await expect(findApk(deps())).resolves.toEqual(info)
    await expect(findApk(deps({ installedVersionCode: 12 }))).resolves.toBeUndefined()
  })

  it('says why a check failed so the settings button can show it', async () => {
    await expect(findApk(deps({ fetch: () => Promise.resolve(new Response('', { status: 404 })) }))).rejects.toThrow('the hub answered 404')
    await expect(findApk(deps({ fetch: () => Promise.resolve(Response.json({ nope: 1 })) }))).rejects.toThrow('the hub sent an unreadable update entry')
    await expect(findApk(deps({ fetch: () => Promise.resolve(Response.json({ ...info, url: 'https://evil.test/12.apk' })) }))).rejects.toThrow(
      'the update points at https://evil.test, not https://hub.test',
    )
    await expect(findApk(deps({ fetch: () => Promise.reject(new Error('offline')) }))).rejects.toThrow('offline')
  })
})

describe('checkApk', () => {
  it('returns the latest entry when its code is newer than the installed one', async () => {
    await expect(checkApk(deps())).resolves.toEqual(info)
  })

  it('returns nothing when the installed code is the same or newer', async () => {
    await expect(checkApk(deps({ installedVersionCode: 12 }))).resolves.toBeUndefined()
    await expect(checkApk(deps({ installedVersionCode: 99 }))).resolves.toBeUndefined()
  })

  it('returns nothing when the hub has no update, answers badly or cannot be reached', async () => {
    await expect(checkApk(deps({ fetch: () => Promise.resolve(new Response('', { status: 404 })) }))).resolves.toBeUndefined()
    await expect(checkApk(deps({ fetch: () => Promise.resolve(Response.json({ nope: 1 })) }))).resolves.toBeUndefined()
    await expect(checkApk(deps({ fetch: () => Promise.reject(new Error('offline')) }))).resolves.toBeUndefined()
  })

  it('ignores an entry whose download address is on another host', async () => {
    const foreign = { ...info, url: 'https://evil.test/12.apk' }
    await expect(checkApk(deps({ fetch: () => Promise.resolve(Response.json(foreign)) }))).resolves.toBeUndefined()
  })
})

describe('applyApk', () => {
  it('downloads, checks the checksum and hands the file to the installer', async () => {
    const calls: string[] = []
    await applyApk(
      deps({
        download: (url, path) => {
          calls.push(`download ${url} ${path}`)
          return Promise.resolve()
        },
        install: (path) => {
          calls.push(`install ${path}`)
          return Promise.resolve()
        },
      }),
      info,
    )
    expect(calls).toEqual(['download https://hub.test/ota/apk/12.apk /cache/apk-updates/12.apk', 'install /cache/apk-updates/12.apk'])
  })

  it('removes the file and never installs when the checksum differs', async () => {
    const removed: string[] = []
    let installed = false
    const run = applyApk(
      deps({
        hash: () => Promise.resolve('b'.repeat(64)),
        remove: (path) => {
          removed.push(path)
          return Promise.resolve()
        },
        install: () => {
          installed = true
          return Promise.resolve()
        },
      }),
      info,
    )
    await expect(run).rejects.toThrow('checksum')
    expect(removed).toEqual(['/cache/apk-updates/12.apk'])
    expect(installed).toBe(false)
  })
})

describe('failureDetail', () => {
  it('stays silent for success and a cancelled prompt and names real failures', () => {
    expect(failureDetail({ status: 0, message: '' })).toBeUndefined()
    expect(failureDetail({ status: 3, message: 'INSTALL_FAILED_ABORTED' })).toBeUndefined()
    expect(failureDetail({ status: 7, message: 'INSTALL_FAILED_INCOMPATIBLE' })).toBe('INSTALL_FAILED_INCOMPATIBLE')
    expect(failureDetail({ status: 1, message: '' })).toBe('code 1')
  })
})
