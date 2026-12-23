<script setup lang="ts">
import type { Sign } from '~/scene/show'
import { placeSign } from '~/scene/signpost'
import { VOICES } from '~/scene/voices'

const NEAR_METRES = 12
const STEP_METRES = 5

const root = useTemplateRef('root')
const arrow = useTemplateRef('arrow')
const { width, height } = useWindowSize()

const isShown = shallowRef(false)
const isNear = shallowRef(false)
const name = shallowRef('')
const metres = shallowRef(0)

const draw = (sign: Sign | null) => {
  isShown.value = Boolean(sign)
  if (!sign || !root.value || !arrow.value) return

  const { x, y, turn } = placeSign(sign.point, width.value, height.value)
  root.value.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
  arrow.value.style.transform = `rotate(${turn.toFixed(3)}rad)`

  name.value = VOICES[sign.voice]?.name ?? ''
  metres.value = Math.round(sign.metres / STEP_METRES) * STEP_METRES
  isNear.value = sign.metres < NEAR_METRES
}

defineExpose({ draw })
</script>

<template>
  <div
    ref="root"
    class="scene-signpost"
    :class="{ 'is-shown': isShown, 'is-near': isNear }"
    aria-hidden="true"
  >
    <div class="scene-signpost__sign">
      <span class="scene-signpost__name">{{ name }}</span>
      <span class="scene-signpost__distance">{{ metres }} m</span>
      <svg ref="arrow" class="scene-signpost__arrow" viewBox="0 0 20 20">
        <path d="M4 7l6 6 6-6" />
      </svg>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.scene-signpost {
  position: fixed;
  top: 0;
  left: 0;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.6s;
  will-change: transform;

  &.is-shown {
    opacity: 1;
  }

  &.is-shown.is-near {
    opacity: 0.35;
  }
}

.scene-signpost__sign {
  position: absolute;
  bottom: 0;
  left: 0;
  display: grid;
  justify-items: center;
  text-shadow:
    0 1px rem(3) var(--shade),
    0 0 rem(16) var(--shade);
  translate: -50% 0;
  white-space: nowrap;
}

.scene-signpost__name {
  color: var(--lamp);
  font-size: rem(17);
  font-weight: 500;
  line-height: 1.25;
}

.scene-signpost__distance {
  font-size: rem(14);
  line-height: 1.3;
}

.scene-signpost__arrow {
  width: rem(22);
  height: rem(22);
  fill: none;
  filter: drop-shadow(0 1px rem(3) var(--shade));
  stroke: var(--primary);
  stroke-width: 2.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
