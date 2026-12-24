export const usePresence = (onReturn: () => void) => {
  const isAway = shallowRef(false)

  const leave = () => {
    isAway.value = true
  }

  const comeBack = () => {
    if (!isAway.value) return
    isAway.value = false
    onReturn()
  }

  useEventListener('blur', leave)
  useEventListener(['focus', 'pointerdown', 'keydown'], comeBack)
  watch(useDocumentVisibility(), visibility => {
    if (visibility === 'hidden') leave()
    else comeBack()
  })

  return { isAway }
}
