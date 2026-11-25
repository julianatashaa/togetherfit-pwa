<template>
  <figure class="weight-chart">
    <!-- Readout: the selected point (tap / focus a point to change it) -->
    <div class="weight-chart__readout" aria-live="polite">
      <template v-if="selected">
        <span class="weight-chart__swatch" :class="`weight-chart__swatch--${selected.series.tone}`" aria-hidden="true" />
        <strong>{{ selected.series.name }}</strong>
        <span class="weight-chart__readout-kg">{{ selected.point.weightKg }} kg</span>
        <span class="weight-chart__muted">· {{ formatDay(selected.point.weighedAt) }} · {{ KIND_LABEL[selected.point.kind] }}</span>
      </template>
      <span v-else class="weight-chart__muted">Tap a point to see its date and weight.</span>
    </div>

    <svg
      class="weight-chart__svg"
      :viewBox="`0 0 ${W} ${H}`"
      role="group"
      :aria-label="summary"
    >
      <!-- grid + y labels -->
      <g aria-hidden="true">
        <g v-for="t in yTicks" :key="t.value">
          <line :x1="PAD.l" :x2="W - PAD.r" :y1="t.y" :y2="t.y" class="weight-chart__grid" />
          <text :x="PAD.l - 8" :y="t.y + 4" text-anchor="end" class="weight-chart__axis">{{ t.label }}</text>
        </g>
        <text v-for="t in xTicks" :key="t.label" :x="t.x" :y="H - 6" text-anchor="middle" class="weight-chart__axis">{{ t.label }}</text>
      </g>

      <!-- lines -->
      <polyline
        v-for="s in plotted"
        :key="`line-${s.id}`"
        :points="s.path"
        fill="none"
        :class="`weight-chart__line weight-chart__line--${s.tone}`"
        aria-hidden="true"
      />

      <!-- points: each is a focusable button with a generous hit area -->
      <g v-for="s in plotted" :key="`pts-${s.id}`">
        <g
          v-for="(pt, i) in s.points"
          :key="`${s.id}-${i}`"
          class="weight-chart__point"
          role="button"
          tabindex="0"
          :aria-label="`${s.name}, ${pt.point.weightKg} kilograms on ${formatDay(pt.point.weighedAt)}`"
          :aria-pressed="isSelected(s.id, i)"
          @click="select(s.id, i)"
          @keydown.enter.prevent="select(s.id, i)"
          @keydown.space.prevent="select(s.id, i)"
        >
          <circle :cx="pt.x" :cy="pt.y" r="22" class="weight-chart__hit" />
          <circle
            :cx="pt.x"
            :cy="pt.y"
            :r="isSelected(s.id, i) ? 7 : 5"
            :class="`weight-chart__dot weight-chart__dot--${s.tone}`"
          />
        </g>
      </g>
    </svg>

    <figcaption class="weight-chart__legend">
      <span v-for="s in series" :key="`legend-${s.id}`" class="weight-chart__legend-item">
        <span class="weight-chart__swatch" :class="`weight-chart__swatch--${s.tone}`" aria-hidden="true" />
        {{ s.name }}
      </span>
    </figcaption>
  </figure>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ChartSeries } from './chartTypes'

// Hand-made SVG line chart, no library. One line per partner; every
// weigh-in is a point you can tap (44 px hit area) or focus with the
// keyboard to read its date and weight above the chart.

const props = defineProps<{ series: ChartSeries[]; timezone: string }>()

const W = 360
const H = 220
const PAD = { l: 40, r: 16, t: 16, b: 28 }

const KIND_LABEL: Record<string, string> = {
  onboarding: 'starting weight',
  weekly: 'weekly check-in',
  round_start: 'round start',
  round_end: 'round check-in'
}

const all = computed(() => props.series.flatMap((s) => s.points))
const times = computed(() => all.value.map((p) => new Date(p.weighedAt).getTime()))
const weights = computed(() => all.value.map((p) => p.weightKg))

const xMin = computed(() => Math.min(...times.value))
const xMax = computed(() => Math.max(...times.value))
const yMin = computed(() => Math.floor(Math.min(...weights.value) - 1))
const yMax = computed(() => Math.ceil(Math.max(...weights.value) + 1))

const sx = (t: number) =>
  xMax.value === xMin.value ? (PAD.l + W - PAD.r) / 2 : PAD.l + ((t - xMin.value) / (xMax.value - xMin.value)) * (W - PAD.l - PAD.r)
const sy = (w: number) => PAD.t + ((yMax.value - w) / (yMax.value - yMin.value || 1)) * (H - PAD.t - PAD.b)

const plotted = computed(() =>
  props.series.map((s) => {
    const points = s.points.map((point) => ({ point, x: sx(new Date(point.weighedAt).getTime()), y: sy(point.weightKg) }))
    return { ...s, points, path: points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ') }
  })
)

const yTicks = computed(() => {
  const span = yMax.value - yMin.value
  const step = span <= 6 ? 1 : span <= 15 ? 2 : 5
  const ticks = []
  for (let v = Math.ceil(yMin.value / step) * step; v <= yMax.value; v += step) ticks.push({ value: v, y: sy(v), label: `${v}` })
  return ticks
})

const xTicks = computed(() => {
  if (!all.value.length) return []
  const fmt = (t: number) => new Intl.DateTimeFormat('en-MY', { timeZone: props.timezone, day: 'numeric', month: 'short' }).format(new Date(t))
  if (xMax.value === xMin.value) return [{ x: sx(xMin.value), label: fmt(xMin.value) }]
  return [0, 0.5, 1].map((f) => {
    const t = xMin.value + f * (xMax.value - xMin.value)
    return { x: sx(t), label: fmt(t) }
  })
})

const selectedKey = ref<{ id: string; i: number } | null>(null)

// Default: the most recent point of the first series (you).
watch(
  () => props.series,
  (series) => {
    const first = series.find((s) => s.points.length)
    selectedKey.value = first ? { id: first.id, i: first.points.length - 1 } : null
  },
  { immediate: true }
)

const selected = computed(() => {
  const key = selectedKey.value
  const s = key && props.series.find((x) => x.id === key.id)
  return s && key ? { series: s, point: s.points[key.i] } : null
})

const isSelected = (id: string, i: number) => selectedKey.value?.id === id && selectedKey.value.i === i
const select = (id: string, i: number) => (selectedKey.value = { id, i })

function formatDay(iso: string) {
  return new Intl.DateTimeFormat('en-MY', { timeZone: props.timezone, weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(iso))
}

const summary = computed(() =>
  props.series
    .map((s) => {
      const first = s.points[0]
      const last = s.points[s.points.length - 1]
      return first && last ? `${s.name}: ${first.weightKg} kg to ${last.weightKg} kg` : `${s.name}: no weigh-ins yet`
    })
    .join('. ')
)
</script>

<style scoped lang="scss">
.weight-chart {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;

  &__readout {
    min-height: 44px;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    background: $tf-bg;
    border-radius: 14px;
    padding: 8px 12px;
    font-size: 14px;
  }

  &__readout-kg {
    font-weight: 800;
    font-variant-numeric: tabular-nums;
  }

  &__muted {
    color: $tf-text-secondary;
  }

  &__svg {
    width: 100%;
    height: auto;
    overflow: visible;
  }

  &__grid {
    stroke: $tf-line;
    stroke-width: 1;
  }

  &__axis {
    font-size: 11px;
    font-weight: 700;
    fill: $tf-text-secondary;
  }

  &__line {
    stroke-width: 3;
    stroke-linejoin: round;
    stroke-linecap: round;

    &--coral {
      stroke: $primary;
    }

    &--mint {
      stroke: $secondary;
    }
  }

  &__hit {
    fill: transparent;
  }

  &__point {
    cursor: pointer;
    outline: none;

    &:focus-visible .weight-chart__dot {
      stroke: $tf-text-primary;
      stroke-width: 3;
    }
  }

  &__dot {
    stroke: #fff;
    stroke-width: 2;
    transition: r 0.15s ease;

    &--coral {
      fill: $primary;
    }

    &--mint {
      fill: $secondary;
    }
  }

  &__legend {
    display: flex;
    gap: 16px;
    justify-content: center;
    font-size: 13px;
    font-weight: 700;
  }

  &__legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  &__swatch {
    width: 12px;
    height: 12px;
    border-radius: 4px;

    &--coral {
      background: $primary;
    }

    &--mint {
      background: $secondary;
    }
  }
}
</style>
