import type { Hub } from './address'
import { hubUrl } from './address'

export interface PairInput {
  hub: Hub
  code: string
  name: string
  appVersion: string
}

export type PairOutcome =
  | { kind: 'paired'; token: string; apiVersion: number }
  | { kind: 'invalid_code' }
  | { kind: 'too_many'; retryAfter: number }
  | { kind: 'network' }
  | { kind: 'certificate' }
  | { kind: 'server' }

const TOKEN_LENGTH = 43
const RETRY_AFTER_DEFAULT = 60
const CERTIFICATE_FAILURE = /ssl|certificate|trust anchor|handshake/i

async function codeOf(response: Response): Promise<string | undefined> {
  const body = (await response.json().catch(() => undefined)) as { code?: unknown } | undefined
  return typeof body?.code === 'string' ? body.code : undefined
}

function retryAfterOf(response: Response): number {
  const seconds = Number(response.headers.get('retry-after'))
  return Number.isInteger(seconds) && seconds > 0 ? seconds : RETRY_AFTER_DEFAULT
}

async function paired(response: Response): Promise<PairOutcome> {
  const body = (await response.json().catch(() => undefined)) as { token?: unknown; apiVersion?: unknown } | undefined
  const { token, apiVersion } = body ?? {}
  if (typeof token !== 'string' || token.length !== TOKEN_LENGTH || typeof apiVersion !== 'number' || !Number.isInteger(apiVersion)) return { kind: 'server' }
  return { kind: 'paired', token, apiVersion }
}

async function outcomeOf(response: Response): Promise<PairOutcome> {
  if (response.status === 200) return paired(response)
  if (response.status === 429) return { kind: 'too_many', retryAfter: retryAfterOf(response) }
  if (response.status === 401 && (await codeOf(response)) === 'pair_invalid') return { kind: 'invalid_code' }
  return { kind: 'server' }
}

export async function pairWithHub(fetcher: typeof fetch, input: PairInput): Promise<PairOutcome> {
  let response: Response
  try {
    response = await fetcher(`${hubUrl(input.hub)}pair`, {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: input.code, name: input.name, platform: 'android', appVersion: input.appVersion }),
    })
  } catch (error) {
    return { kind: CERTIFICATE_FAILURE.test(error instanceof Error ? error.message : '') ? 'certificate' : 'network' }
  }
  return outcomeOf(response)
}
