export function omitCredentials(base: typeof fetch): typeof fetch {
  return (input, init) => base(input, { ...init, credentials: 'omit' })
}
