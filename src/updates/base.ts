import { hubUrl } from '../hub/address'
import type { Hub } from '../hub/address'

export function updateBase(hub: Hub | undefined): string | undefined {
  return hub === undefined ? undefined : hubUrl(hub).replace(/\/$/, '')
}
