import type { Hint } from '~/scene/hints'

const SWAP_MS = 350
const SHOWN_SECONDS = 7

export const useHint = () => {
  const hint = shallowRef<Hint | null>(null)
  const isHintShown = shallowRef(false)
  let timer: ReturnType<typeof setTimeout> | undefined

  const hideHint = () => {
    clearTimeout(timer)
    isHintShown.value = false
  }

  const showHint = (next: Hint, seconds = SHOWN_SECONDS) => {
    hideHint()
    timer = setTimeout(() => {
      hint.value = next
      isHintShown.value = true
      if (Number.isFinite(seconds)) {
        timer = setTimeout(hideHint, seconds * 1000)
      }
    }, SWAP_MS)
  }

  onScopeDispose(hideHint)

  return { hint, isHintShown, showHint, hideHint }
}
