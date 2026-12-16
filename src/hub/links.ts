import { LINK_TEXT_MAX } from '../config'
import { parseHub } from './address'
import type { Hub, LinkOptions } from './address'

export interface PairLink {
  hub: Hub
  code: string
}

const CODE = /^[A-Za-z0-9_-]{43}$/
const DEEP = /^scherff:\/\/pair\?([^#\s]*)$/
const PASTED = /^(https?:\/\/[^/?#@\s]+)((?:\/[^?#\s]*)?\/)pair#c=([A-Za-z0-9_-]{43})$/

function decoded(value: string): string | undefined {
  try {
    return decodeURIComponent(value)
  } catch {
    return undefined
  }
}

function fields(query: string): Map<string, string> | undefined {
  const found = new Map<string, string>()
  for (const part of query.split('&')) {
    const at = part.indexOf('=')
    const name = at < 0 ? undefined : part.slice(0, at)
    const value = at < 0 ? undefined : decoded(part.slice(at + 1))
    if (name === undefined || value === undefined || found.has(name)) return undefined
    found.set(name, value)
  }
  return found
}

export function parseDeepLink(text: string, options: LinkOptions): PairLink | undefined {
  if (text.length > LINK_TEXT_MAX) return undefined
  const query = DEEP.exec(text)?.[1]
  const values = query === undefined ? undefined : fields(query)
  if (values?.size !== 2) return undefined
  const code = values.get('code')
  const address = values.get('hub')
  if (code === undefined || address === undefined || !CODE.test(code)) return undefined
  const hub = parseHub(address, options)
  return hub === undefined ? undefined : { hub, code }
}

export function parsePastedLink(text: string, options: LinkOptions): PairLink | undefined {
  const trimmed = text.trim()
  if (trimmed.length > LINK_TEXT_MAX) return undefined
  const match = PASTED.exec(trimmed)
  if (match === null) return undefined
  const [, origin = '', path = '/', code = ''] = match
  const hub = parseHub(`${origin}${path}`, options)
  return hub === undefined ? undefined : { hub, code }
}

export function parseLink(text: string, options: LinkOptions): PairLink | undefined {
  const trimmed = text.trim()
  return parseDeepLink(trimmed, options) ?? parsePastedLink(trimmed, options)
}
