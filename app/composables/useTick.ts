import { onTick, type Tick } from '~/lib/ticker'

export const useTick = (tick: Tick) => {
  let stop: (() => void) | null = null

  onMounted(() => {
    stop = onTick(tick)
  })

  onBeforeUnmount(() => stop?.())
}
