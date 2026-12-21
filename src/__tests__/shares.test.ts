import { createShares } from '../shares.native'

const CONTENT = { text: 'look', files: [{ uri: 'content://media/1', name: 'p.jpg', type: 'image/jpeg', size: 3 }] }

describe('incoming shares', () => {
  it('hands the shared content over and answers undefined when nothing was shared', async () => {
    const take = jest.fn().mockResolvedValueOnce(CONTENT).mockResolvedValue(null)
    const shares = createShares({ take }, { addEventListener: jest.fn() })
    expect(await shares.take()).toEqual(CONTENT)
    expect(await shares.take()).toBeUndefined()
  })

  it('looks again each time the app comes to the front until it is stopped', () => {
    const remove = jest.fn()
    const addEventListener = jest.fn().mockReturnValue({ remove })
    const listener = jest.fn()
    const stop = createShares({ take: jest.fn() }, { addEventListener }).watch(listener)
    const change = (addEventListener.mock.calls[0] as [string, (status: string) => void])[1]
    change('background')
    expect(listener).not.toHaveBeenCalled()
    change('active')
    expect(listener).toHaveBeenCalledTimes(1)
    stop()
    expect(remove).toHaveBeenCalled()
  })
})
