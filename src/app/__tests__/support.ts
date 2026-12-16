import { omitCredentials } from '../fetcher'
import type { Mirror } from '../../storage/mirror'

export const TOKEN = 'k'.repeat(43)

export function memoryMirror(): Mirror & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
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

export interface Harness {
  requests: { url: string; init: RequestInit }[]
  answer: { fn: (url: string) => Response | Error }
  hang: boolean
  fetch: typeof fetch
}

export function harness(): Harness {
  const requests: Harness['requests'] = []
  const made: Harness = {
    requests,
    answer: { fn: () => Response.json({}) },
    hang: false,
    fetch: omitCredentials((async (input: string, init: RequestInit) => {
      requests.push({ url: input, init })
      if (made.hang) return new Promise<Response>(() => undefined)
      const result = made.answer.fn(input)
      if (result instanceof Error) throw result
      return result
    }) as unknown as typeof fetch),
  }
  return made
}

export async function settle(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) await new Promise((resolve) => setImmediate(resolve))
}
