import { harness, memoryMirror, settle, TOKEN } from './support'
import type { Harness } from './support'
import { createManager } from '../manager'
import type { Manager } from '../manager'
import { hubUrl } from '../../hub/address'
import type { HubRecord } from '../../storage/hub-store'

const CODE = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO-_'
const HUB = { origin: 'https://hub.example.test', base: '/scherff/' }
const LINK = `https://hub.example.test/scherff/pair#c=${CODE}`

function setup(options: { token?: string; record?: HubRecord; reply?: (url: string, init: RequestInit) => Response | Error | undefined } = {}) {
  const h: Harness = harness()
  const secrets: { token: string | undefined; hub: string | undefined } = {
    token: options.token,
    hub: options.record === undefined ? undefined : hubUrl(options.record.hub),
  }
  const hubs: { record: HubRecord | undefined } = { record: options.record }
  const tokens = {
    read: async (hub: string) => (secrets.hub === hub ? secrets.token : undefined),
    write: async (hub: string, token: string) => {
      secrets.hub = hub
      secrets.token = token
    },
    clear: async () => {
      secrets.token = undefined
    },
  }
  const hubStore = {
    read: async () => hubs.record,
    write: async (record: HubRecord) => {
      hubs.record = record
    },
    clear: async () => {
      hubs.record = undefined
    },
  }
  const reply = options.reply
  const gates = new Map<string, { opened: Promise<void>; answer: () => Response }>()
  const gate = (path: string, answer: () => Response) => {
    let release = (): void => undefined
    const opened = new Promise<void>((resolve) => {
      release = resolve
    })
    gates.set(path, { opened, answer })
    return {
      release: () => {
        release()
      },
    }
  }
  const inner = h.fetch
  const fetcher = (async (url: string, init: RequestInit) => {
    const held = [...gates].find(([path]) => url.endsWith(path))?.[1]
    if (held !== undefined) {
      await held.opened
      return held.answer()
    }
    const custom = reply?.(url, init)
    if (custom instanceof Error) throw custom
    if (custom !== undefined) {
      h.requests.push({ url, init })
      return custom
    }
    return (inner as unknown as (u: string, i: RequestInit) => Promise<Response>)(url, init)
  }) as unknown as typeof fetch
  const mirror = memoryMirror()
  const manager: Manager = createManager({
    fetch: fetcher,
    tokens,
    hubs: hubStore,
    mirror,
    options: { allowPlainHttp: false },
    deviceName: 'Phone',
    appVersion: '0.0.0',
  })
  return { h, manager, secrets, hubs, mirror, tokens, hubStore, gate }
}

const paired =
  (apiVersion = 1) =>
  (url: string) =>
    url.endsWith('/pair') ? Response.json({ token: TOKEN, device: {}, apiVersion }) : undefined

describe('restore', () => {
  it('starts unpaired with nothing stored', async () => {
    const { manager } = setup()
    await manager.restore()
    expect(manager.view().status).toBe('unpaired')
  })

  it('shows the disconnected screen when the hub is known but the token is gone', async () => {
    const { manager } = setup({ record: { hub: HUB, deviceName: 'Phone' } })
    await manager.restore()
    expect(manager.view().status).toBe('revoked')
    expect(manager.view().hub).toEqual(HUB)
  })

  it('connects with what is stored', async () => {
    const { manager, h } = setup({ token: TOKEN, record: { hub: HUB, deviceName: 'Phone' } })
    await manager.restore()
    await settle()
    expect(manager.view().status).toBe('connected')
    expect(manager.view().credentials).toEqual({ hub: HUB, token: TOKEN })
    expect(h.requests).toEqual([])
  })
})

describe('pairing', () => {
  it('sends nothing before the user confirms', async () => {
    const { manager, h } = setup({ reply: paired() })
    await manager.restore()
    expect(manager.submit(LINK)).toBe(true)
    expect(manager.view().pending).toEqual({ hub: HUB, code: CODE })
    expect(h.requests).toEqual([])
    manager.cancel()
    expect(manager.view().pending).toBeUndefined()
  })

  it('rejects an invalid pasted text and keeps no pending request', async () => {
    const { manager } = setup()
    await manager.restore()
    expect(manager.submit('nonsense')).toBe(false)
    expect(manager.view().pending).toBeUndefined()
  })

  it('marks an invalid deep link so the screen can say so', async () => {
    const { manager } = setup()
    await manager.restore()
    manager.receive('scherff://pair?hub=http%3A%2F%2Fevil.example.test%2F&code=x')
    expect(manager.view().badLink).toBe(true)
    expect(manager.view().pending).toBeUndefined()
    manager.cancel()
    expect(manager.view().badLink).toBe(false)
  })

  it('stores the token only in the keychain store and connects', async () => {
    const { manager, h, secrets, hubs, mirror } = setup({ reply: paired() })
    const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined)
    await manager.restore()
    manager.submit(LINK)
    await manager.confirm()
    await settle()
    expect(secrets.token).toBe(TOKEN)
    expect(JSON.stringify(hubs.record)).not.toContain(TOKEN)
    expect(JSON.stringify([...mirror.data])).not.toContain(TOKEN)
    expect(JSON.stringify(spy.mock.calls)).not.toContain(TOKEN)
    expect(manager.view()).toMatchObject({ status: 'connected', pending: undefined, error: undefined })
    expect(hubs.record).toEqual({ hub: HUB, deviceName: 'Phone' })
    const call = h.requests.find((request) => request.url.endsWith('/pair'))
    expect(JSON.parse(call?.init.body as string)).toEqual({ code: CODE, name: 'Phone', platform: 'android', appVersion: '0.0.0' })
    spy.mockRestore()
  })

  it.each([
    [{ status: 401, body: { code: 'pair_invalid' } }, 'invalid_code'],
    [{ status: 429, body: { code: 'too_many_attempts' } }, 'too_many'],
    [{ status: 500, body: {} }, 'server'],
  ])('shows a clear error for %j and stays unpaired', async (answer, kind) => {
    const { manager, secrets } = setup({
      reply: (url) => (url.endsWith('/pair') ? Response.json(answer.body, { status: answer.status }) : undefined),
    })
    await manager.restore()
    manager.submit(LINK)
    await manager.confirm()
    expect(manager.view().error?.kind).toBe(kind)
    expect(manager.view().status).toBe('unpaired')
    expect(secrets.token).toBeUndefined()
  })

  it('reports no network without losing the pending request', async () => {
    const { manager } = setup({ reply: () => new TypeError('Network request failed') })
    await manager.restore()
    manager.submit(LINK)
    await manager.confirm()
    expect(manager.view().error?.kind).toBe('network')
    expect(manager.view().pending).toEqual({ hub: HUB, code: CODE })
  })

  it('asks for an update when the hub is newer and keeps the login for later', async () => {
    const { manager, secrets } = setup({ reply: paired(5) })
    await manager.restore()
    manager.submit(LINK)
    await manager.confirm()
    await settle()
    expect(manager.view().status).toBe('outdated')
    expect(secrets.token).toBe(TOKEN)
    expect(manager.view().credentials).toBeUndefined()
  })

  it('keeps the running connection when the new token cannot be stored', async () => {
    const { manager, tokens, secrets } = setup({ token: TOKEN, record: { hub: HUB, deviceName: 'Phone' }, reply: paired() })
    await manager.restore()
    await settle()
    tokens.write = async () => {
      throw new Error('keystore')
    }
    manager.submit(LINK)
    await manager.confirm()
    expect(manager.view().error).toEqual({ kind: 'server' })
    expect(manager.view()).toMatchObject({ status: 'connected', credentials: { hub: HUB, token: TOKEN } })
    expect(secrets.token).toBe(TOKEN)
  })

  it('does not ask again when Android hands over the link that was already used', async () => {
    const { manager } = setup({ reply: paired() })
    const deep = `scherff://pair?hub=${encodeURIComponent('https://hub.example.test/scherff/')}&code=${CODE}`
    manager.receive(deep)
    await manager.confirm()
    manager.receive(deep)
    expect(manager.view().pending).toBeUndefined()
    expect(manager.view().badLink).toBe(false)
  })

  it('replacing another hub clears the old drafts, the same hub keeps them', async () => {
    const other = { origin: 'https://other.example.test', base: '/' }
    const first = setup({ token: 'x'.repeat(43), record: { hub: other, deviceName: 'Phone' }, reply: paired() })
    await first.manager.restore()
    first.mirror.setItem('scherff.draft.c1', 'text')
    first.manager.submit(LINK)
    await first.manager.confirm()
    expect(first.mirror.getItem('scherff.draft.c1')).toBeNull()
    const second = setup({ record: { hub: HUB, deviceName: 'Phone' }, reply: paired() })
    await second.manager.restore()
    second.mirror.setItem('scherff.draft.c1', 'text')
    second.manager.submit(LINK)
    await second.manager.confirm()
    expect(second.mirror.getItem('scherff.draft.c1')).toBe('text')
  })
})

describe('lost login', () => {
  async function connected() {
    const ctx = setup({ token: TOKEN, record: { hub: HUB, deviceName: 'Phone' } })
    await ctx.manager.restore()
    await settle()
    ctx.mirror.setItem('scherff.draft.c1', 'text')
    return ctx
  }

  it('pairing again from the disconnected screen removes the token, keeps the address and drafts and reaches the pair screen', async () => {
    const ctx = await connected()
    ctx.manager.pairAgain()
    await settle()
    expect(ctx.manager.view()).toMatchObject({ status: 'unpaired', credentials: undefined })
    expect(ctx.secrets.token).toBeUndefined()
    expect(ctx.hubs.record?.hub).toEqual(HUB)
    expect(ctx.mirror.getItem('scherff.draft.c1')).toBe('text')
  })

  it('an unauthorized session removes the token at once and keeps the address, drafts and the connected app for its disconnected screen', async () => {
    const ctx = await connected()
    ctx.manager.revoked()
    await settle()
    expect(ctx.secrets.token).toBeUndefined()
    expect(ctx.hubs.record?.hub).toEqual(HUB)
    expect(ctx.mirror.getItem('scherff.draft.c1')).toBe('text')
    expect(ctx.manager.view().status).toBe('connected')
  })

  it('a revoked token that cannot be cleared from the keychain does not throw', async () => {
    const ctx = await connected()
    ctx.tokens.clear = () => Promise.reject(new Error('storage'))
    expect(() => {
      ctx.manager.revoked()
    }).not.toThrow()
    await settle()
  })

  it('restarting after the token is gone shows the disconnected screen', async () => {
    const ctx = await connected()
    ctx.manager.pairAgain()
    await settle()
    const again = setup({ record: { hub: HUB, deviceName: 'Phone' } })
    await again.manager.restore()
    expect(again.manager.view().status).toBe('revoked')
  })

  it('a newer hub shows the update screen and keeps the login', async () => {
    const ctx = await connected()
    ctx.manager.outdated()
    expect(ctx.manager.view()).toMatchObject({ status: 'outdated', credentials: undefined })
    expect(ctx.secrets.token).toBe(TOKEN)
  })

  it('pairing again still leaves the connected screen when the keychain cannot be cleared', async () => {
    const ctx = await connected()
    ctx.tokens.clear = () => Promise.reject(new Error('storage'))
    ctx.manager.pairAgain()
    await settle()
    expect(ctx.manager.view().status).toBe('unpaired')
  })
})

describe('broken storage', () => {
  const broken = () => Promise.reject(new Error('storage'))

  it('shows the pair screen when the stored address cannot be read', async () => {
    const { manager, hubStore } = setup({ token: TOKEN })
    hubStore.read = broken
    await manager.restore()
    expect(manager.view().status).toBe('unpaired')
  })

  it('logs out and forgets the rest when the keychain cannot be cleared', async () => {
    const { manager, tokens, hubs, h } = setup({ token: TOKEN, record: { hub: HUB, deviceName: 'Phone' } })
    await manager.restore()
    await settle()
    tokens.clear = broken
    await manager.logout()
    expect(manager.view().status).toBe('unpaired')
    expect(hubs.record).toBeUndefined()
    expect(h.requests.at(-1)?.url).toBe('https://hub.example.test/scherff/logout')
  })
})

describe('logout', () => {
  it('tells the hub, then forgets the token, the address and the local data', async () => {
    const ctx = setup({ token: TOKEN, record: { hub: HUB, deviceName: 'Phone' } })
    await ctx.manager.restore()
    await settle()
    ctx.mirror.setItem('scherff.draft.c1', 'text')
    await ctx.manager.logout()
    const call = ctx.h.requests.find((request) => request.url.endsWith('/logout'))
    expect(call?.init.method).toBe('POST')
    expect(ctx.manager.view().status).toBe('unpaired')
    expect(ctx.secrets.token).toBeUndefined()
    expect(ctx.hubs.record).toBeUndefined()
    expect(ctx.mirror.length).toBe(0)
  })

  it('logs out at once even when the hub never answers', async () => {
    const { manager, h, secrets } = setup({ token: TOKEN, record: { hub: HUB, deviceName: 'Phone' } })
    await manager.restore()
    await settle()
    h.hang = true
    await manager.logout()
    expect(manager.view().status).toBe('unpaired')
    expect(secrets.token).toBeUndefined()
    expect(h.requests.at(-1)?.url).toBe('https://hub.example.test/scherff/logout')
  })

  it('forgets everything locally even when the hub cannot be reached', async () => {
    const ctx = setup({ token: TOKEN, record: { hub: HUB, deviceName: 'Phone' } })
    await ctx.manager.restore()
    await settle()
    ctx.h.answer.fn = () => new TypeError('Network request failed')
    await ctx.manager.logout()
    expect(ctx.manager.view().status).toBe('unpaired')
    expect(ctx.secrets.token).toBeUndefined()
  })
})

describe('signing out from the settings', () => {
  it('forgets the token, the address and the local data without calling the hub again', async () => {
    const ctx = setup({ token: TOKEN, record: { hub: HUB, deviceName: 'Phone' } })
    await ctx.manager.restore()
    ctx.mirror.setItem('scherff.draft.c1', 'text')
    ctx.manager.loggedOut()
    await settle()
    expect(ctx.manager.view()).toMatchObject({ status: 'unpaired', hub: undefined, credentials: undefined })
    expect(ctx.secrets.token).toBeUndefined()
    expect(ctx.hubs.record).toBeUndefined()
    expect(ctx.mirror.length).toBe(0)
    expect(ctx.h.requests).toEqual([])
  })
})

describe('changing hubs', () => {
  const OTHER = 'https://other.example.test/'
  const OTHER_LINK = `${OTHER}pair#c=${CODE}`
  const record = { hub: HUB, deviceName: 'Phone' }

  it('cancelling while the hub is still answering keeps the old hub and gives the new token back', async () => {
    const ctx = setup({ token: TOKEN, record })
    await ctx.manager.restore()
    await settle()
    ctx.mirror.setItem('scherff.draft.c1', 'text')
    ctx.manager.submit(OTHER_LINK)
    const fetched = ctx.gate('/pair', () => Response.json({ token: 'n'.repeat(43), device: {}, apiVersion: 1 }))
    const job = ctx.manager.confirm()
    ctx.manager.cancel()
    expect(ctx.manager.view().working).toBe(false)
    fetched.release()
    await job
    await settle()
    expect(ctx.manager.view()).toMatchObject({ status: 'connected', hub: HUB, pending: undefined })
    expect(ctx.secrets.token).toBe(TOKEN)
    expect(ctx.mirror.getItem('scherff.draft.c1')).toBe('text')
    const back = ctx.h.requests.at(-1)
    expect(back?.url).toBe(`${OTHER}logout`)
    expect((back?.init.headers as Record<string, string>).authorization).toBe(`Bearer ${'n'.repeat(43)}`)
  })

  it('hands a new generation to the app when the same hub is paired again', async () => {
    const ctx = setup({ token: TOKEN, record, reply: paired() })
    await ctx.manager.restore()
    const first = ctx.manager.view().generation
    ctx.manager.submit(LINK)
    await ctx.manager.confirm()
    expect(ctx.manager.view().generation).toBe(first + 1)
  })

  it('never uses a token that belongs to another hub', async () => {
    const ctx = setup({ token: TOKEN, record })
    ctx.secrets.hub = OTHER
    await ctx.manager.restore()
    expect(ctx.manager.view().status).toBe('revoked')
    expect(ctx.h.requests).toHaveLength(0)
  })

  it('goes back to the pair screen when the new address cannot be stored', async () => {
    const ctx = setup({ token: TOKEN, record, reply: paired() })
    await ctx.manager.restore()
    await settle()
    ctx.hubStore.write = () => Promise.reject(new Error('storage'))
    ctx.manager.submit(OTHER_LINK)
    await ctx.manager.confirm()
    expect(ctx.manager.view()).toMatchObject({ status: 'unpaired', error: { kind: 'server' } })
  })
})
