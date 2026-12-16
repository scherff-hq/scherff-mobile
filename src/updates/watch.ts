import type { AppStateStatus } from 'react-native'

interface StateSource {
  addEventListener(type: 'change', handler: (state: AppStateStatus) => void): { remove: () => void }
}

export function watchResume(check: () => Promise<void>, source: StateSource): () => void {
  let running = false
  const run = (): void => {
    if (running) return
    running = true
    void check()
      .catch(() => undefined)
      .finally(() => {
        running = false
      })
  }
  run()
  const subscription = source.addEventListener('change', (state) => {
    if (state === 'active') run()
  })
  return () => {
    subscription.remove()
  }
}
