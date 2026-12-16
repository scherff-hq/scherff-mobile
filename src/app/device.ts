import { I18nManager, Platform } from 'react-native'
import { DEVICE_NAME_FALLBACK } from '../config'

const DEVICE_NAME_MAX = 60

export function deviceName(): string {
  const constants = Platform.constants as { Brand?: string; Model?: string }
  const name = [constants.Brand, constants.Model].filter((part) => part !== undefined && part !== '').join(' ')
  return name === '' ? DEVICE_NAME_FALLBACK : name.slice(0, DEVICE_NAME_MAX)
}

export function localeIdentifier(): string | undefined {
  return I18nManager.getConstants().localeIdentifier
}
