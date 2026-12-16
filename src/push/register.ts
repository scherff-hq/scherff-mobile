export interface PushDeps {
  appId: string
  permitted: () => Promise<boolean>
  token: () => Promise<string | null>
  onToken: (listener: (token: string) => void) => () => void
  register: (token: string, appId: string) => Promise<void>
}

export function startPush(deps: PushDeps): () => void {
  const run = { stopped: false }
  const stopped = (): boolean => run.stopped
  let release: (() => void) | undefined

  const send = (token: string): void => {
    deps.register(token, deps.appId).catch(() => undefined)
  }

  void deps
    .permitted()
    .then(async (allowed) => {
      if (!allowed || stopped()) return
      release = deps.onToken(send)
      const token = await deps.token()
      if (token !== null && !stopped()) send(token)
    })
    .catch(() => undefined)

  return () => {
    run.stopped = true
    release?.()
    release = undefined
  }
}
