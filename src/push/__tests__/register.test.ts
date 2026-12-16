import { startPush } from '../register'
import type { PushDeps } from '../register'

function rig(overrides: Partial<PushDeps> = {}) {
  const registered: [string, string][] = []
  const state = { listener: undefined as ((token: string) => void) | undefined, released: 0 }
  const deps: PushDeps = {
    appId: 'com.scherffhq.mobile',
    permitted: () => Promise.resolve(true),
    token: () => Promise.resolve('first-token'),
    onToken: (listener) => {
      state.listener = listener
      return () => {
        state.released += 1
      }
    },
    register: (token, appId) => {
      registered.push([token, appId])
      return Promise.resolve()
    },
    ...overrides,
  }
  return { deps, registered, state }
}

async function settle(): Promise<void> {
  for (let round = 0; round < 6; round += 1) await Promise.resolve()
}

describe('startPush', () => {
  it('registers the current token with the application id once the permission is granted', async () => {
    const { deps, registered } = rig()
    startPush(deps)
    await settle()
    expect(registered).toEqual([['first-token', 'com.scherffhq.mobile']])
  })

  it('registers a refreshed token', async () => {
    const { deps, registered, state } = rig()
    startPush(deps)
    await settle()
    state.listener?.('second-token')
    expect(registered.map((entry) => entry[0])).toEqual(['first-token', 'second-token'])
  })

  it('does nothing when the permission is refused', async () => {
    const { deps, registered, state } = rig({ permitted: () => Promise.resolve(false) })
    startPush(deps)
    await settle()
    expect(registered).toEqual([])
    expect(state.listener).toBeUndefined()
  })

  it('does nothing when there is no token', async () => {
    const { deps, registered } = rig({ token: () => Promise.resolve(null) })
    startPush(deps)
    await settle()
    expect(registered).toEqual([])
  })

  it('stops listening when stopped and survives a failing registration', async () => {
    const { deps, state } = rig({ register: () => Promise.reject(new Error('offline')) })
    const stop = startPush(deps)
    await settle()
    stop()
    expect(state.released).toBe(1)
  })

  it('does not register when stopped before the permission answer', async () => {
    const { deps, registered } = rig()
    startPush(deps)()
    await settle()
    expect(registered).toEqual([])
  })
})
