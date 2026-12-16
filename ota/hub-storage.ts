import { createStorageAdapter, createStorageUri, parseStorageUri } from '@hot-updater/plugin-core'

const PROTOCOL = 'scherff-disk'
const BUCKET = 'ota'

export interface HubStorageOptions {
  origin: string
  token: string
}

function keyPath(key: string): string {
  return key.split('/').map(encodeURIComponent).join('/')
}

export function hubStorage({ origin, token }: HubStorageOptions) {
  const admin = (key: string): string => `${origin}/ota/admin/files/${keyPath(key)}`
  const keyOf = (storageUri: string): string => parseStorageUri(storageUri, PROTOCOL).key
  const headers = { authorization: `Bearer ${token}` }
  return createStorageAdapter({
    name: 'scherffHub',
    protocol: PROTOCOL,
    async put({ key, body, contentLength }) {
      const response = await fetch(admin(key), {
        method: 'PUT',
        headers: { ...headers, ...(contentLength === undefined ? {} : { 'content-length': String(contentLength) }) },
        body,
        duplex: 'half',
      } as RequestInit)
      if (!response.ok) throw new Error(`upload of ${key} failed with ${String(response.status)}`)
      return { storageUri: createStorageUri({ protocol: PROTOCOL, bucket: BUCKET, key }) }
    },
    async get({ storageUri }) {
      const response = await fetch(`${origin}/ota/files/${keyPath(keyOf(storageUri))}`)
      return { response: response.ok ? response : null }
    },
    async exists({ storageUri }) {
      return { exists: (await fetch(admin(keyOf(storageUri)), { method: 'HEAD', headers })).ok }
    },
    async delete({ storageUri }) {
      const response = await fetch(admin(keyOf(storageUri)), { method: 'DELETE', headers })
      if (!response.ok) throw new Error(`delete failed with ${String(response.status)}`)
      return { deleted: true as const }
    },
    getDownloadUrl({ storageUri }) {
      return Promise.resolve({ url: `${origin}/ota/files/${keyPath(keyOf(storageUri))}` })
    },
  })
}
