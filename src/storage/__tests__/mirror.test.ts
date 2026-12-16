import { loadDrafts, saveDraft, createCollapsed, createState } from '@scherff/client'
import { loadMirror } from '../mirror'
import type { KeyValueStore } from '../mirror'

function memory(initial: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getAllKeys: async () => [...data.keys()],
    getMany: async (keys) => Object.fromEntries(keys.map((key) => [key, data.get(key) ?? null])),
    setItem: async (key, value) => {
      data.set(key, value)
    },
    removeItem: async (key) => {
      data.delete(key)
    },
    removeMany: async (keys) => {
      for (const key of keys) data.delete(key)
    },
  }
}

async function flush(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve))
}

describe('mirror', () => {
  it('starts empty and still works when the store cannot be read', async () => {
    const store = memory()
    store.getAllKeys = () => Promise.reject(new Error('storage'))
    const mirror = await loadMirror(store, 'scherff.')
    expect(mirror.length).toBe(0)
    mirror.setItem('scherff.a', '1')
    expect(mirror.getItem('scherff.a')).toBe('1')
  })

  it('loads only the app keys and answers reads at once', async () => {
    const store = memory({ 'scherff.draft.one': 'hello', 'app.hub': 'https://hub.example.test/', other: 'x' })
    const mirror = await loadMirror(store, 'scherff.')
    expect(mirror.length).toBe(1)
    expect(mirror.getItem('scherff.draft.one')).toBe('hello')
    expect(mirror.getItem('app.hub')).toBeNull()
    expect(mirror.key(0)).toBe('scherff.draft.one')
  })

  it('writes through to the store and removes there too', async () => {
    const store = memory()
    const mirror = await loadMirror(store, 'scherff.')
    mirror.setItem('scherff.a', '1')
    expect(mirror.getItem('scherff.a')).toBe('1')
    await flush()
    expect(store.data.get('scherff.a')).toBe('1')
    mirror.removeItem('scherff.a')
    await flush()
    expect(store.data.has('scherff.a')).toBe(false)
  })

  it('refuses keys outside its prefix so the hub address never lands in it', async () => {
    const mirror = await loadMirror(memory(), 'scherff.')
    expect(() => {
      mirror.setItem('app.hub', 'x')
    }).toThrow()
  })

  it('keeps drafts and collapsed folders across a restart', async () => {
    const store = memory()
    const first = await loadMirror(store, 'scherff.')
    const state = createState()
    saveDraft(state, first, 'c1', 'half a thought')
    createCollapsed(first).toggle('all', 'folder-1')
    await flush()
    const second = await loadMirror(store, 'scherff.')
    const reloaded = createState()
    loadDrafts(reloaded, second)
    expect(reloaded.drafts.get('c1')).toBe('half a thought')
    expect(createCollapsed(second).has('all', 'folder-1')).toBe(true)
  })

  it('clears everything it holds', async () => {
    const store = memory({ 'scherff.a': '1', keep: '2' })
    const mirror = await loadMirror(store, 'scherff.')
    mirror.clear()
    await flush()
    expect(mirror.length).toBe(0)
    expect([...store.data.keys()]).toEqual(['keep'])
  })
})
