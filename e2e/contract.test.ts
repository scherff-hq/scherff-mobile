import { afterEach, expect, test } from 'bun:test'
import { cleanRigs, conversation, message, ulid } from '@scherff/sdk/testing'
import { applyBoot, connectSocket, createApiClient, createOutbox, createState, invokeAction, outboxRetry, subscribe } from '@scherff/client'
import type { Outbox, SocketFactory, SocketLink, State } from '@scherff/client'
import { hubUrl, socketOrigin } from '../src/hub/address'
import { createManager } from '../src/app/manager'
import type { Manager } from '../src/app/manager'
import type { HubRecord } from '../src/storage/hub-store'
import type { Mirror } from '../src/storage/mirror'
import { RING_MAX } from '../core/packages/adapter-web/src/server/api/socket'
import { call, newCode, sites, upSite } from '../core/packages/adapter-web/test/pair-support'
import type { Up } from '../core/packages/adapter-web/test/pair-support'

const SILENCE_FLOOR_MS = 60_000

afterEach(async () => {
  for (const site of sites.splice(0)) await site.stop()
  cleanRigs()
})

interface Rig {
  manager: Manager
  secret: { token: string | undefined }
  record: { value: HubRecord | undefined }
  mirror: Map<string, string>
  sockets: { ws: WebSocket; url: string }[]
  socketFactory: (token: string) => SocketFactory
}

function memoryMirror(data: Map<string, string>): Mirror {
  return {
    get length() {
      return data.size
    },
    key: (index) => [...data.keys()][index] ?? null,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    },
    clear: () => {
      data.clear()
    },
  }
}

function rigFor(fetcher: typeof fetch = fetch): Rig {
  const secret: Rig['secret'] = { token: undefined }
  const record: Rig['record'] = { value: undefined }
  const mirror = new Map<string, string>()
  const sockets: Rig['sockets'] = []
  const socketFactory =
    (token: string): SocketFactory =>
    (url, handlers) => {
      const ws = new WebSocket(url, { headers: { Authorization: `Bearer ${token}` } } as never)
      sockets.push({ ws, url })
      ws.onopen = () => {
        handlers.open()
      }
      ws.onmessage = (event) => {
        handlers.message(String(event.data))
      }
      ws.onclose = (event) => {
        handlers.close(event.code)
      }
      return {
        close: () => {
          ws.close()
        },
      }
    }
  const manager = createManager({
    fetch: fetcher,
    tokens: {
      read: async () => secret.token,
      write: async (_hub, token) => {
        secret.token = token
      },
      clear: async () => {
        secret.token = undefined
      },
    },
    hubs: {
      read: async () => record.value,
      write: async (value) => {
        record.value = value
      },
      clear: async () => {
        record.value = undefined
      },
    },
    mirror: memoryMirror(mirror),
    options: { allowPlainHttp: true },
    deviceName: 'Test phone',
    appVersion: '0.0.0',
  })
  return { manager, secret, record, mirror, sockets, socketFactory }
}

const schedule = (run: () => void, ms: number): (() => void) => {
  const handle = setTimeout(run, ms < SILENCE_FLOOR_MS ? Math.min(ms, 40) : ms)
  return () => {
    clearTimeout(handle)
  }
}

interface Live {
  state: State
  api: ReturnType<typeof createApiClient>
  outbox: Outbox
  link: SocketLink
  unauthorized: { count: number }
}

async function connect(rig: Rig, fetcher: typeof fetch): Promise<Live> {
  const credentials = rig.manager.view().credentials
  if (credentials === undefined) throw new Error('not connected')
  const unauthorized = { count: 0 }
  const state = createState()
  const api = createApiClient({
    fetch: fetcher,
    base: hubUrl(credentials.hub),
    headers: () => ({ authorization: `Bearer ${credentials.token}` }),
    onUnauthorized: () => {
      unauthorized.count += 1
      rig.manager.revoked()
    },
  })
  const outbox = createOutbox({ state, api, toast: () => undefined, now: Date.now, changed: () => undefined, retry: outboxRetry(schedule) })
  subscribe(state, () => {
    outbox.reconcile()
  })
  applyBoot(state, await api.boot())
  const link = connectSocket({
    state,
    api,
    base: credentials.hub.base,
    origin: socketOrigin(credentials.hub),
    factory: rig.socketFactory(credentials.token),
    schedule,
    onUnauthorized: () => {
      unauthorized.count += 1
      rig.manager.revoked()
    },
    silenceMs: 75_000,
  })
  return { state, api, outbox, link, unauthorized }
}

async function until(check: () => boolean, what: string): Promise<void> {
  for (let turn = 0; turn < 400; turn += 1) {
    if (check()) return
    await Bun.sleep(10)
  }
  throw new Error(`timed out waiting for ${what}`)
}

async function pairedRig(up: Up, fetcher: typeof fetch = fetch): Promise<Rig> {
  const rig = rigFor(fetcher)
  await rig.manager.restore()
  expect(rig.manager.view().status).toBe('unpaired')
  expect(rig.manager.submit(`${up.site.base}/pair#c=${newCode(up)}`)).toBe(true)
  await rig.manager.confirm()
  expect(rig.manager.view().status).toBe('connected')
  return rig
}

async function liveRig(up: Up, fetcher: typeof fetch = fetch): Promise<{ rig: Rig; live: Live }> {
  const rig = await pairedRig(up, fetcher)
  const live = await connect(rig, fetcher)
  await until(() => live.state.link === 'up', 'the socket to open')
  return { rig, live }
}

test('pairs with the real hub and keeps the token only in the secret store', async () => {
  const up = await upSite()
  const { rig } = await liveRig(up)
  const token = rig.secret.token ?? ''
  expect(token).toHaveLength(43)
  expect(JSON.stringify(rig.record.value)).not.toContain(token)
  expect(JSON.stringify([...rig.mirror])).not.toContain(token)
  expect(rig.sockets.map((socket) => socket.url).join(' ')).not.toContain(token)
  expect(rig.record.value?.hub).toEqual({ origin: up.site.base, base: '/' })
})

test('a code works once: the same link pairs no second phone', async () => {
  const up = await upSite()
  const code = newCode(up)
  const link = `${up.site.base}/pair#c=${code}`
  const first = rigFor()
  await first.manager.restore()
  first.manager.submit(link)
  await first.manager.confirm()
  expect(first.manager.view().status).toBe('connected')
  const second = rigFor()
  await second.manager.restore()
  second.manager.submit(link)
  await second.manager.confirm()
  expect(second.manager.view().error?.kind).toBe('invalid_code')
  expect(second.manager.view().status).toBe('unpaired')
})

test('after a dropped connection the missed events arrive through since', async () => {
  const up = await upSite()
  const { rig, live: session } = await liveRig(up)
  up.core.emit({ type: 'conversation.opened', conversation: conversation(1) })
  await until(() => session.state.conversations.size === 1, 'the first event')
  const seen = session.state.seq
  rig.sockets[0]?.ws.close()
  await until(() => session.state.link === 'down', 'the link to drop')
  up.core.emit({ type: 'message.created', message: message(5, ulid(1)) })
  up.core.emit({ type: 'message.created', message: message(6, ulid(1)) })
  await until(() => rig.sockets.length === 2 && session.state.link === 'up', 'the reconnect')
  expect(rig.sockets[1]?.url).toContain(`since=${String(seen)}`)
  await until(() => (session.state.messages.get(ulid(1))?.length ?? 0) === 2, 'the missed messages')
  expect(session.state.seq).toBe(seen + 2)
})

test('a since older than the hub keeps makes the app load everything again', async () => {
  const up = await upSite()
  const { rig, live: session } = await liveRig(up)
  const epoch = session.state.epoch
  rig.sockets[0]?.ws.close()
  await until(() => session.state.link === 'down', 'the link to drop')
  for (let n = 1; n <= RING_MAX + 10; n += 1) up.core.emit({ type: 'message.created', message: message(n, ulid(1)) })
  await until(() => session.state.epoch > epoch && session.state.link === 'up', 'the reload after resync')
  expect(session.state.seq).toBe(RING_MAX + 10)
})

test('revoking the phone in the panel closes the socket with 4401, so the app leaves and the disconnected screen follows', async () => {
  const up = await upSite()
  const { rig, live } = await liveRig(up)
  const listed = (await (await call(up, '/api/devices', { cookie: up.cookie })).json()) as { devices: { id: string }[] }
  const id = listed.devices[0]?.id ?? ''
  expect(id).toHaveLength(64)
  const revoked = await call(up, '/api/devices/revoke', { cookie: up.cookie }, { method: 'POST', body: JSON.stringify({ id }) })
  expect(revoked.status).toBe(200)
  await until(() => live.unauthorized.count > 0, 'the app to notice the revoke')
  expect(live.state.link).not.toBe('up')
  await until(() => rig.secret.token === undefined, 'the token to go at the revoke')
  expect(rig.manager.view().status).toBe('connected')
  rig.manager.pairAgain()
  await until(() => rig.secret.token === undefined, 'the token to go')
  expect(rig.manager.view().status).toBe('unpaired')
  expect(rig.record.value?.hub.origin).toBe(up.site.base)
  await rig.manager.logout()
  expect(rig.manager.view().status).toBe('unpaired')
})

test('logging out tells the hub, so the phone leaves the device list', async () => {
  const up = await upSite()
  const rig = await pairedRig(up)
  await rig.manager.logout()
  const listed = (await (await call(up, '/api/devices', { cookie: up.cookie })).json()) as { devices: unknown[] }
  expect(listed.devices).toEqual([])
  expect(rig.secret.token).toBeUndefined()
})

function sentMessages(up: Up): number {
  return up.core.sent.filter((intent) => intent.type === 'userMessage').length
}

test('a reply lost on the way is sent again and the core receives one message', async () => {
  const up = await upSite()
  let lost = 0
  let posts = 0
  const flaky = (async (input: string, init?: RequestInit) => {
    const response = await fetch(input, init)
    if (input.endsWith('/api/intent') && (init?.body as string).includes('userMessage')) {
      posts += 1
      if (posts === 1) {
        lost += 1
        throw new TypeError('connection lost')
      }
    }
    return response
  }) as typeof fetch
  const { live: session } = await liveRig(up, flaky)
  up.core.conversations.push(conversation(1))
  up.core.emit({ type: 'conversation.opened', conversation: conversation(1) })
  await until(() => session.state.conversations.size === 1, 'the conversation')
  session.outbox.send(ulid(1), 'only once please', undefined)
  await until(() => session.outbox.of(ulid(1))[0]?.status === 'sent', 'the second try to be accepted')
  expect(lost).toBe(1)
  expect(posts).toBe(2)
  expect(sentMessages(up)).toBe(1)
})

test('a stale button gives the understandable catalogue text and sends nothing twice', async () => {
  const up = await upSite()
  const { live: session } = await liveRig(up)
  up.core.reply = () => ({ ok: false, code: 'action_stale' })
  const told: string[] = []
  const button = { id: ulid(7), action: { type: 'held.sendNow', conversationId: ulid(1) }, label: { text: 'Send now' } } as const
  await invokeAction({ api: session.api, state: session.state, toast: (text) => told.push(text) }, button)
  expect(told).toEqual(['This action no longer applies'])
  expect(up.core.sent).toHaveLength(1)
})
