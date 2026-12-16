import { parseHub, hubName, hubUrl } from '../address'
import { parseDeepLink, parseLink, parsePastedLink } from '../links'

const CODE = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNO-_'
const OPTIONS = { allowPlainHttp: false }

function deep(hub: string, code: string = CODE): string {
  return `scherff://pair?hub=${encodeURIComponent(hub)}&code=${code}`
}

describe('hub address', () => {
  it('keeps the origin and the base path and ends the path with a slash', () => {
    expect(parseHub('https://hub.example.test', OPTIONS)).toEqual({ origin: 'https://hub.example.test', base: '/' })
    expect(parseHub('https://Hub.Example.test:8443/scherff', OPTIONS)).toEqual({ origin: 'https://hub.example.test:8443', base: '/scherff/' })
    expect(parseHub('https://hub.example.test:443/a/b/', OPTIONS)).toEqual({ origin: 'https://hub.example.test', base: '/a/b/' })
  })

  it('names the hub by host and base path', () => {
    const hub = parseHub('https://hub.example.test/scherff/', OPTIONS)
    expect(hub && hubName(hub)).toBe('hub.example.test/scherff')
    expect(hub && hubUrl(hub)).toBe('https://hub.example.test/scherff/')
    const root = parseHub('https://hub.example.test', OPTIONS)
    expect(root && hubName(root)).toBe('hub.example.test')
  })

  it.each([
    'http://hub.example.test/',
    'ftp://hub.example.test/',
    'https://user:pw@hub.example.test/',
    'https://hub.example.test/?a=1',
    'https://hub.example.test/#x',
    'https://hub.example.test/a/../b/',
    'https://hub.example.test//a/',
    'https://hub.example.test:0/',
    'https://hub.example.test:70000/',
    'https://hub .example.test/',
    'https://-hub.example.test/',
    'https://hub.example.test/a b/',
    'https:///x',
    'hub.example.test',
    '',
  ])('rejects %s', (text) => {
    expect(parseHub(text, OPTIONS)).toBeUndefined()
  })

  it('accepts plain http only when the build allows it', () => {
    expect(parseHub('http://10.0.2.2:8080/', OPTIONS)).toBeUndefined()
    expect(parseHub('http://10.0.2.2:8080/', { allowPlainHttp: true })).toEqual({ origin: 'http://10.0.2.2:8080', base: '/' })
  })
})

describe('deep link', () => {
  it('reads the hub and the code', () => {
    expect(parseDeepLink(deep('https://hub.example.test/scherff/'), OPTIONS)).toEqual({
      hub: { origin: 'https://hub.example.test', base: '/scherff/' },
      code: CODE,
    })
  })

  it.each([
    ['another scheme', `other://pair?hub=${encodeURIComponent('https://hub.example.test/')}&code=${CODE}`],
    ['another host', `scherff://login?hub=${encodeURIComponent('https://hub.example.test/')}&code=${CODE}`],
    ['short code', deep('https://hub.example.test/', CODE.slice(1))],
    ['long code', deep('https://hub.example.test/', `${CODE}a`)],
    ['bad code characters', deep('https://hub.example.test/', `${CODE.slice(1)}!`)],
    ['http hub', deep('http://hub.example.test/')],
    ['missing hub', `scherff://pair?code=${CODE}`],
    ['missing code', `scherff://pair?hub=${encodeURIComponent('https://hub.example.test/')}`],
    ['duplicate hub', `${deep('https://hub.example.test/')}&hub=${encodeURIComponent('https://evil.example.test/')}`],
    ['extra parameter', `${deep('https://hub.example.test/')}&next=1`],
    ['fragment', `${deep('https://hub.example.test/')}#x`],
    ['broken escape', `scherff://pair?hub=%E0%A4%A&code=${CODE}`],
    ['unencoded hub with query', `scherff://pair?hub=https://hub.example.test/?x=1&code=${CODE}`],
    ['user info', `scherff://user@pair?hub=${encodeURIComponent('https://hub.example.test/')}&code=${CODE}`],
    ['too long', deep(`https://hub.example.test/${'a/'.repeat(2000)}`)],
  ])('rejects %s', (_name, link) => {
    expect(parseDeepLink(link, OPTIONS)).toBeUndefined()
  })
})

describe('pasted link', () => {
  it('reads the https form with a base path and trims the text', () => {
    expect(parsePastedLink(`  https://hub.example.test/scherff/pair#c=${CODE}\n`, OPTIONS)).toEqual({
      hub: { origin: 'https://hub.example.test', base: '/scherff/' },
      code: CODE,
    })
    expect(parsePastedLink(`https://hub.example.test:8443/pair#c=${CODE}`, OPTIONS)?.hub).toEqual({ origin: 'https://hub.example.test:8443', base: '/' })
  })

  it.each([
    `http://hub.example.test/pair#c=${CODE}`,
    `https://hub.example.test/pair?c=${CODE}`,
    `https://hub.example.test/pair#c=${CODE}&x=1`,
    `https://hub.example.test/login#c=${CODE}`,
    `https://hub.example.test/pair#c=${CODE.slice(1)}`,
    `https://user@hub.example.test/pair#c=${CODE}`,
    `https://hub.example.test/a/../pair#c=${CODE}`,
    `see https://hub.example.test/pair#c=${CODE}`,
  ])('rejects %s', (text) => {
    expect(parsePastedLink(text, OPTIONS)).toBeUndefined()
  })

  it('also takes the app link form through parseLink', () => {
    expect(parseLink(deep('https://hub.example.test/'), OPTIONS)?.code).toBe(CODE)
    expect(parseLink(`https://hub.example.test/pair#c=${CODE}`, OPTIONS)?.code).toBe(CODE)
    expect(parseLink('hello', OPTIONS)).toBeUndefined()
  })
})
