import type { AppStateStatus } from 'react-native'

import { watchResume } from '../watch'

function fakeState() {
  const handlers = new Set<(state: AppStateStatus) => void>()
  return {
    addEventListener: (_type: 'change', handler: (state: AppStateStatus) => void) => {
      handlers.add(handler)
      return {
        remove: () => {
          handlers.delete(handler)
        },
      }
    },
    emit: (state: AppStateStatus) => {
      for (const handler of handlers) handler(state)
    },
    count: () => handlers.size,
  }
}

describe('watchResume', () => {
  it('checks at once and again each time the app becomes active', async () => {
    const state = fakeState()
    const check = jest.fn(() => Promise.resolve())
    watchResume(check, state)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(check).toHaveBeenCalledTimes(1)
    state.emit('background')
    expect(check).toHaveBeenCalledTimes(1)
    state.emit('active')
    expect(check).toHaveBeenCalledTimes(2)
  })

  it('does not start a second check while one is still running', () => {
    const state = fakeState()
    const check = jest.fn(() => new Promise<void>(() => undefined))
    watchResume(check, state)
    state.emit('active')
    state.emit('active')
    expect(check).toHaveBeenCalledTimes(1)
  })

  it('survives a failing check and stops listening when stopped', async () => {
    const state = fakeState()
    const check = jest.fn(() => Promise.reject(new Error('offline')))
    const stop = watchResume(check, state)
    await new Promise((resolve) => setTimeout(resolve, 0))
    state.emit('active')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(check).toHaveBeenCalledTimes(2)
    stop()
    expect(state.count()).toBe(0)
  })
})
