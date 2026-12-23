import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2
const DURATION = 1 / GOLDEN_RATIO

if (import.meta.client) {
  gsap.registerPlugin(ScrollTrigger)
  gsap.config({ autoSleep: 60, nullTargetWarn: false })
  gsap.defaults({ duration: DURATION, ease: 'power2.out' })
  gsap.ticker.lagSmoothing(0)
}

export { ScrollTrigger, DURATION, gsap }
