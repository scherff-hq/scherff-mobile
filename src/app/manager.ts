import { API_VERSION, createApiClient } from '@scherff/client'
import { hubUrl } from '../hub/address'
import type { Hub, LinkOptions } from '../hub/address'
import { parseDeepLink, parseLink } from '../hub/links'
import type { PairLink } from '../hub/links'
import { pairWithHub } from '../hub/pair'
import type { PairOutcome } from '../hub/pair'
import type { HubStore } from '../storage/hub-store'
import type { Mirror } from '../storage/mirror'
import type { TokenStore } from '../storage/vault'

export type Status = 'loading' | 'unpaired' | 'connected' | 'revoked' | 'outdated'
export type PairError = Exclude<PairOutcome, { kind: 'paired' }>

export interface Credentials {
  hub: Hub
  token: string
}

export interface ManagerView {
  status: Status
  credentials: Credentials | undefined
  generation: number
  hub: Hub | undefined
  pending: PairLink | undefined
  badLink: boolean
  error: PairError | undefined
  working: boolean
}

export interface ManagerDeps {
  fetch: typeof fetch
  tokens: TokenStore
  hubs: HubStore
  mirror: Mirror
  options: LinkOptions
  deviceName: string
  appVersion: string
}

export interface Manager {
  view: () => ManagerView
  subscribe: (listener: () => void) => () => void
  restore(): Promise<void>
  submit(text: string): boolean
  receive(url: string): void
  cancel(): void
  confirm(): Promise<void>
  pairAgain(): void
  outdated(): void
  revoked(): void
  loggedOut(): void
  logout(): Promise<void>
}

const USED_CODE_KEY = 'scherff.pair.used'

const INITIAL: ManagerView = {
  status: 'loading',
  credentials: undefined,
  generation: 0,
  hub: undefined,
  pending: undefined,
  badLink: false,
  error: undefined,
  working: false,
}

async function readable<T>(read: () => Promise<T | undefined>): Promise<T | undefined> {
  try {
    return await read()
  } catch {
    return undefined
  }
}

class AppManager implements Manager {
  private current: ManagerView = INITIAL
  private readonly listeners = new Set<() => void>()

  constructor(private readonly deps: ManagerDeps) {}

  view = (): ManagerView => this.current

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  async restore(): Promise<void> {
    const record = await readable(() => this.deps.hubs.read())
    const token = record === undefined ? undefined : await readable(() => this.deps.tokens.read(hubUrl(record.hub)))
    if (record === undefined) this.set({ status: 'unpaired' })
    else if (token === undefined) this.set({ status: 'revoked', hub: record.hub })
    else this.begin(record.hub, token)
  }

  submit(text: string): boolean {
    const link = parseLink(text, this.deps.options)
    if (link === undefined) return false
    this.set({ pending: link, badLink: false, error: undefined, working: false })
    return true
  }

  receive(url: string): void {
    const link = parseDeepLink(url.trim(), this.deps.options)
    if (link?.code === this.deps.mirror.getItem(USED_CODE_KEY)) return
    this.set({ pending: link, badLink: link === undefined, error: undefined, working: false })
  }

  cancel(): void {
    this.set({ pending: undefined, badLink: false, error: undefined, working: false })
  }

  async confirm(): Promise<void> {
    const link = this.current.pending
    if (link === undefined || this.current.working) return
    this.set({ working: true, error: undefined })
    const { deviceName, appVersion } = this.deps
    const outcome = await pairWithHub(this.deps.fetch, { hub: link.hub, code: link.code, name: deviceName, appVersion })
    if (this.current.pending !== link) {
      if (outcome.kind === 'paired') this.giveBack(link.hub, outcome.token)
      return
    }
    if (outcome.kind === 'paired') await this.settle(link, outcome.token, outcome.apiVersion)
    else this.set({ error: outcome })
    this.set({ working: false })
  }

  pairAgain(): void {
    this.set({ status: 'unpaired', credentials: undefined, error: undefined })
    void Promise.allSettled([this.deps.tokens.clear()])
  }

  outdated(): void {
    this.set({ status: 'outdated', credentials: undefined })
  }

  revoked(): void {
    void Promise.allSettled([this.deps.tokens.clear()])
  }

  loggedOut(): void {
    void this.forget()
  }

  async logout(): Promise<void> {
    const old = this.current.credentials
    await this.forget()
    if (old !== undefined) this.giveBack(old.hub, old.token)
  }

  private async forget(): Promise<void> {
    this.set({ status: 'unpaired', credentials: undefined, hub: undefined, pending: undefined, error: undefined })
    await Promise.allSettled([this.deps.tokens.clear(), this.deps.hubs.clear()])
    this.deps.mirror.clear()
  }

  private giveBack(hub: Hub, token: string): void {
    const api = createApiClient({ fetch: this.deps.fetch, base: hubUrl(hub), headers: () => ({ authorization: `Bearer ${token}` }) })
    void api.logout().catch(() => undefined)
  }

  private set(patch: Partial<ManagerView>): void {
    this.current = { ...this.current, ...patch }
    for (const listener of [...this.listeners]) listener()
  }

  private begin(hub: Hub, token: string): void {
    this.set({ status: 'connected', hub, credentials: { hub, token }, generation: this.current.generation + 1 })
  }

  private async settle(link: PairLink, token: string, apiVersion: number): Promise<void> {
    try {
      await this.deps.tokens.write(hubUrl(link.hub), token)
      this.set({ credentials: undefined })
      const known = this.current.hub
      if (known !== undefined && hubUrl(known) !== hubUrl(link.hub)) this.deps.mirror.clear()
      this.deps.mirror.setItem(USED_CODE_KEY, link.code)
      await this.deps.hubs.write({ hub: link.hub, deviceName: this.deps.deviceName })
      this.set({ pending: undefined, hub: link.hub })
      if (apiVersion > API_VERSION) this.outdated()
      else this.begin(link.hub, token)
    } catch {
      this.set({ error: { kind: 'server' }, ...(this.current.credentials === undefined ? { status: 'unpaired' } : {}) })
    }
  }
}

export function createManager(deps: ManagerDeps): Manager {
  return new AppManager(deps)
}
