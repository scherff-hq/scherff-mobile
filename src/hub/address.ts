import { LINK_TEXT_MAX } from '../config'

export interface Hub {
  origin: string
  base: string
}

export interface LinkOptions {
  allowPlainHttp: boolean
}

const ADDRESS = /^(https?):\/\/([^/?#@\s:]+)(?::(\d{1,5}))?(\/[^?#\s]*)?$/
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/
const SEGMENT = /^[A-Za-z0-9._~-]+$/
const DEFAULT_PORTS: Record<string, string> = { https: '443', http: '80' }

function portOf(digits: string | undefined, scheme: string): string | undefined {
  if (digits === undefined) return ''
  const value = Number(digits)
  if (value < 1 || value > 65535 || String(value) !== digits) return undefined
  return digits === DEFAULT_PORTS[scheme] ? '' : `:${digits}`
}

function baseOf(path: string): string | undefined {
  const segments = path.split('/').slice(1)
  if (segments.at(-1) === '') segments.pop()
  if (!segments.every((segment) => SEGMENT.test(segment) && segment !== '.' && segment !== '..')) return undefined
  return segments.length === 0 ? '/' : `/${segments.join('/')}/`
}

export function parseHub(text: string, options: LinkOptions): Hub | undefined {
  if (text.length > LINK_TEXT_MAX) return undefined
  const match = ADDRESS.exec(text)
  if (match === null) return undefined
  const [, scheme = '', rawHost = '', digits, path = '/'] = match
  if (scheme === 'http' && !options.allowPlainHttp) return undefined
  const host = rawHost.toLowerCase()
  const port = portOf(digits, scheme)
  const base = baseOf(path)
  if (!HOST.test(host) || port === undefined || base === undefined) return undefined
  return { origin: `${scheme}://${host}${port}`, base }
}

export function hubUrl(hub: Hub): string {
  return `${hub.origin}${hub.base}`
}

export function hubName(hub: Hub): string {
  const host = hub.origin.slice(hub.origin.indexOf('://') + 3)
  return hub.base === '/' ? host : `${host}${hub.base.slice(0, -1)}`
}

export function socketOrigin(hub: Hub): string {
  return hub.origin.replace(/^http/, 'ws')
}
