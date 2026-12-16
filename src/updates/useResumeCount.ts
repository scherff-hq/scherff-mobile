import { useEffect, useState } from 'react'
import { AppState } from 'react-native'

export function useResumeCount(): number {
  const [count, setCount] = useState(0)
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setCount((value) => value + 1)
    })
    return () => {
      subscription.remove()
    }
  }, [])
  return count
}
