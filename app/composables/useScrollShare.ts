import type { Ref } from 'vue'
import { ScrollTrigger } from '~/lib/gsap'

type Options = {
  start?: string
  end?: string
}

export const useScrollShare = (
  target: Readonly<Ref<HTMLElement | null>>,
  onShare: (share: number) => void,
  { start = 'top bottom', end = 'bottom top' }: Options = {}
) => {
  let trigger: ScrollTrigger | null = null

  onMounted(() => {
    const report = (self: ScrollTrigger) => onShare(self.progress)
    trigger = ScrollTrigger.create({
      trigger: target.value,
      start,
      end,
      onUpdate: report,
      onRefresh: report,
    })
  })

  onBeforeUnmount(() => trigger?.kill())
}
