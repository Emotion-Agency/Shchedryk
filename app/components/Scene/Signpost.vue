<script setup lang="ts">
import type { Sign } from '~/scene/show'
import { placeSign } from '~/scene/signpost'
import { VOICES } from '~/scene/voices'

const STEP_METRES = 5

const root = useTemplateRef('root')
const arrow = useTemplateRef('arrow')
const { width, height } = useWindowSize()

const isShown = shallowRef(false)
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
}

defineExpose({ draw })
</script>

<template>
  <div
    ref="root"
    class="scene-signpost"
    :class="{ 'is-shown': isShown }"
    aria-hidden="true"
  >
    <div class="scene-signpost__sign">
      <p class="scene-signpost__label">
        {{ name }}
        <span class="scene-signpost__distance">{{ metres }} m</span>
      </p>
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
}

.scene-signpost__sign {
  position: absolute;
  bottom: 0;
  left: 0;
  display: grid;
  justify-items: center;
  translate: -50% 0;
  white-space: nowrap;
}

.scene-signpost__label {
  display: flex;
  gap: rem(8);
  font-size: rem(17);
  font-weight: 500;
  line-height: 1.4;
}

.scene-signpost__distance {
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.scene-signpost__arrow {
  width: rem(20);
  height: rem(20);
  fill: none;
  stroke: currentcolor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
  will-change: transform;
}
</style>
