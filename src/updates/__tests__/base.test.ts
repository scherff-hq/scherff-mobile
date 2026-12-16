import { updateBase } from '../base'

describe('updateBase', () => {
  it('has no address before a hub is paired', () => {
    expect(updateBase(undefined)).toBeUndefined()
  })

  it('builds the address from the paired hub origin and base path without a trailing slash', () => {
    expect(updateBase({ origin: 'https://hub.example.test', base: '/' })).toBe('https://hub.example.test')
    expect(updateBase({ origin: 'https://hub.example.test', base: '/scherff/' })).toBe('https://hub.example.test/scherff')
  })
})
