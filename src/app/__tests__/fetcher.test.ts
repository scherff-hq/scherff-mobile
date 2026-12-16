import { omitCredentials } from '../fetcher'

describe('omitCredentials', () => {
  it('forces credentials off whatever the caller asks for', async () => {
    const base = jest.fn(() => Promise.resolve(new Response('{}')))
    await omitCredentials(base)('https://hub.example.test/api/boot', { credentials: 'include', method: 'GET' })
    expect(base).toHaveBeenCalledWith('https://hub.example.test/api/boot', { credentials: 'omit', method: 'GET' })
    await omitCredentials(base)('https://hub.example.test/api/boot')
    expect(base).toHaveBeenLastCalledWith('https://hub.example.test/api/boot', { credentials: 'omit' })
  })
})
