import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { PushPermission } from '../PushPermission'
import type { PermissionDeps } from '../permission'

const metrics = { frame: { x: 0, y: 0, width: 360, height: 640 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }

async function mount(deps: PermissionDeps): Promise<void> {
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <PushPermission deps={deps} />
    </SafeAreaProvider>,
  )
  await act(async () => {
    await Promise.resolve()
  })
}

function build(over: Partial<PermissionDeps> = {}): PermissionDeps {
  return { allowed: () => Promise.resolve(true), openSettings: jest.fn(() => Promise.resolve()), ...over }
}

describe('PushPermission', () => {
  it('shows nothing when notifications are allowed', async () => {
    await mount(build())
    expect(screen.queryByTestId('push-permission')).toBeNull()
  })

  it('tells that notifications are denied and opens the system notification settings', async () => {
    const deps = build({ allowed: () => Promise.resolve(false) })
    await mount(deps)
    expect(screen.getByText(/notifications are turned off|bildirim izni kapalı/i)).toBeTruthy()
    fireEvent.press(screen.getByTestId('push-permission-open'))
    expect(deps.openSettings).toHaveBeenCalledTimes(1)
  })
})
