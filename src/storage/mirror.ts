export interface KeyValueStore {
  getAllKeys(): Promise<string[]>
  getMany(keys: string[]): Promise<Record<string, string | null>>
  setItem(key: string, value: string): Promise<void>
  removeItem(key: string): Promise<void>
  removeMany(keys: string[]): Promise<void>
}

export interface Mirror {
  readonly length: number
  key(index: number): string | null
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
  clear(): void
}

async function stored(store: KeyValueStore, prefix: string): Promise<[string, string][]> {
  try {
    const keys = (await store.getAllKeys()).filter((key) => key.startsWith(prefix))
    const values = await store.getMany(keys)
    return keys.flatMap((key): [string, string][] => (typeof values[key] === 'string' ? [[key, values[key]]] : []))
  } catch {
    return []
  }
}

export async function loadMirror(store: KeyValueStore, prefix: string): Promise<Mirror> {
  const cache = new Map(await stored(store, prefix))
  const settle = (job: Promise<void>): void => {
    job.catch(() => undefined)
  }
  const owned = (key: string): string => {
    if (!key.startsWith(prefix)) throw new Error('key outside the mirror')
    return key
  }
  return {
    get length() {
      return cache.size
    },
    key: (index) => [...cache.keys()][index] ?? null,
    getItem: (key) => cache.get(key) ?? null,
    setItem(key, value) {
      cache.set(owned(key), value)
      settle(store.setItem(key, value))
    },
    removeItem(key) {
      cache.delete(owned(key))
      settle(store.removeItem(key))
    },
    clear() {
      const gone = [...cache.keys()]
      cache.clear()
      settle(store.removeMany(gone))
    },
  }
}
