const QUIET_AFTER_SECONDS = 5

export const useStillness = () => {
  const isQuiet = shallowRef(false)
  let quietSeconds = 0

  const wake = (extraSeconds = 0) => {
    quietSeconds = -extraSeconds
    isQuiet.value = false
  }

  const rest = (deltaSeconds: number) => {
    quietSeconds += deltaSeconds
    if (quietSeconds > QUIET_AFTER_SECONDS) isQuiet.value = true
  }

  useEventListener(['pointermove', 'pointerdown'], () => wake())
  useEventListener('keydown', ({ code }) => {
    if (code === 'Tab') wake()
  })

  return { isQuiet, wake, rest }
}
