export const useAppState = () => {
  const isInEditor = useState('isInEditor', () => false)
  const isLoaded = useState('isLoaded', () => false)
  const isWaiting = useState('isWaiting', () => false)

  return { isInEditor, isLoaded, isWaiting }
}
