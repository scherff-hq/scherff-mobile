import { pairWithHub } from '../pair'
import type { Hub } from '../address'

const HUB: Hub = { origin: 'https://hub.example.test', base: '/scherff/' }
const CODE = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO-_'
const TOKEN = 't'.repeat(43)
const INPUT = { hub: HUB, code: CODE, name: 'Phone', appVersion: '0.0.0' }

function reply(status: number, body: unknown, headers: Record<string, string> = {}): typeof fetch {
  return jest.fn(() => Promise.resolve(new Response(JSON.stringify(body), { status, headers })))
}

describe('pairWithHub', () => {
  it('posts the code to the hub with no credentials and returns the token', async () => {
    const fetcher = reply(200, { token: TOKEN, device: {}, apiVersion: 1 })
    const result = await pairWithHub(fetcher, INPUT)
    expect(result).toEqual({ kind: 'paired', token: TOKEN, apiVersion: 1 })
    const [url, init] = (fetcher as jest.Mock).mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://hub.example.test/scherff/pair')
    expect(init.method).toBe('POST')
    expect(init.credentials).toBe('omit')
    expect(JSON.parse(init.body as string)).toEqual({ code: CODE, name: 'Phone', platform: 'android', appVersion: '0.0.0' })
    expect(JSON.stringify(init.headers)).not.toContain(TOKEN)
  })

  it('names each failure', async () => {
    expect(await pairWithHub(reply(401, { code: 'pair_invalid' }), INPUT)).toEqual({ kind: 'invalid_code' })
    expect(await pairWithHub(reply(429, { code: 'too_many_attempts' }, { 'retry-after': '42' }), INPUT)).toEqual({ kind: 'too_many', retryAfter: 42 })
    expect(await pairWithHub(reply(429, { code: 'too_many_attempts' }), INPUT)).toEqual({ kind: 'too_many', retryAfter: 60 })
    expect(await pairWithHub(reply(400, { code: 'bad_request' }), INPUT)).toEqual({ kind: 'server' })
    expect(await pairWithHub(reply(502, {}), INPUT)).toEqual({ kind: 'server' })
    expect(await pairWithHub(reply(200, { token: 'short', apiVersion: 1 }), INPUT)).toEqual({ kind: 'server' })
    expect(await pairWithHub(reply(200, { token: TOKEN }), INPUT)).toEqual({ kind: 'server' })
  })

  it('treats a proxy 401 without the pair code as a server problem', async () => {
    expect(await pairWithHub(reply(401, { code: 'unauthorized' }), INPUT)).toEqual({ kind: 'server' })
  })

  it('tells a certificate failure from a missing network', async () => {
    const down = jest.fn(async () => {
      throw new TypeError('Network request failed')
    }) as unknown as typeof fetch
    const cert = jest.fn(async () => {
      throw new TypeError('javax.net.ssl.SSLHandshakeException: Trust anchor for certification path not found')
    }) as unknown as typeof fetch
    expect(await pairWithHub(down, INPUT)).toEqual({ kind: 'network' })
    expect(await pairWithHub(cert, INPUT)).toEqual({ kind: 'certificate' })
  })

  it('passes a newer api version through so the app can ask for an update', async () => {
    expect(await pairWithHub(reply(200, { token: TOKEN, apiVersion: 9 }), INPUT)).toEqual({ kind: 'paired', token: TOKEN, apiVersion: 9 })
  })
})
