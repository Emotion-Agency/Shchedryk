import type { EventHookOn } from '@vueuse/core'
import type { InjectionKey } from 'vue'

export const SCENE_FRAME: InjectionKey<EventHookOn<number>> =
  Symbol('scene frame')
