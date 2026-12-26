<template>
  <svg
    class="app-icon"
    viewBox="0 0 16 16"
    :width="size"
    :height="size"
    aria-hidden="true"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <path v-for="(d, index) in paths" :key="index" :d="d" />
    <circle
      v-for="(dot, index) in dots"
      :key="`dot-${index}`"
      :cx="dot[0]"
      :cy="dot[1]"
      :r="dot[2]"
      fill="currentColor"
      stroke="none"
    />
  </svg>
</template>

<script setup lang="ts">
const icons: Record<
  string,
  { paths: string[]; dots?: Array<[number, number, number]> }
> = {
  dashboard: {
    paths: [
      'M2.5 2.5h4.5v4.5H2.5z',
      'M9 2.5h4.5v7H9z',
      'M2.5 9h4.5v4.5H2.5z',
      'M9 11.5h4.5v2H9z',
    ],
  },
  recordings: {
    paths: ['M8 13.2A5.2 5.2 0 1 0 8 2.8a5.2 5.2 0 0 0 0 10.4z'],
    dots: [[8, 8, 1.25]],
  },
  import: {
    paths: ['M8 2.5v7', 'M5.5 5 8 2.5 10.5 5', 'M3 13.5h10'],
  },
  monitor: {
    paths: ['M2.5 8h2l1.5-3.5L8.5 12 10 8h3.5'],
  },
  airplays: {
    paths: ['M3 4.5h10', 'M3 8h10', 'M3 11.5h7'],
  },
  reports: {
    paths: ['M4 2.5h6.5L13 5v8.5H4z', 'M10.5 2.5V5H13', 'M6 8h5', 'M6 10.5h5'],
  },
  thresholds: {
    paths: ['M3 4h10', 'M3 8h10', 'M3 12h10'],
    dots: [
      [6, 4, 1.2],
      [10, 8, 1.2],
      [7, 12, 1.2],
    ],
  },
  evaluations: {
    paths: ['M3 13V8', 'M8 13V3', 'M13 13V6'],
  },
  search: {
    paths: ['M7.2 12.2A5 5 0 1 0 7.2 2.2a5 5 0 0 0 0 10z', 'M11 11l2.6 2.6'],
  },
  menu: {
    paths: ['M2.5 4h11', 'M2.5 8h11', 'M2.5 12h11'],
  },
  collapse: {
    paths: ['M9.5 3.5 5 8l4.5 4.5'],
  },
  expand: {
    paths: ['M6.5 3.5 11 8l-4.5 4.5'],
  },
  close: {
    paths: ['M4 4l8 8', 'M12 4l-8 8'],
  },
  logout: {
    paths: ['M6.5 3.5H3.5v9h3', 'M7 8h6', 'M11 5.5 13.5 8 11 10.5'],
  },
  user: {
    paths: [
      'M8 8.2A2.4 2.4 0 1 0 8 3.4a2.4 2.4 0 0 0 0 4.8z',
      'M3.4 13.2c.6-2.2 2.3-3.3 4.6-3.3s4 1.1 4.6 3.3',
    ],
  },
  building: {
    paths: ['M3 13.5V4.5h6v9', 'M9 7.5h4v6', 'M5 7h2', 'M5 9.5h2', 'M11 10h1'],
  },
  clock: {
    paths: [
      'M8 13.2A5.2 5.2 0 1 0 8 2.8a5.2 5.2 0 0 0 0 10.4z',
      'M8 5.2V8l2 1.4',
    ],
  },
  plus: {
    paths: ['M8 3.5v9', 'M3.5 8h9'],
  },
  play: {
    paths: ['M5 3.8v8.4L12.2 8z'],
  },
  stop: {
    paths: ['M4.5 4.5h7v7h-7z'],
  },
  download: {
    paths: ['M8 2.8v7.2', 'M5.4 7.6 8 10.2 10.6 7.6', 'M3 13.2h10'],
  },
  warning: {
    paths: ['M8 2.8 13.4 13H2.6z', 'M8 6.4v3.1'],
    dots: [[8, 11.2, 0.7]],
  },
  check: {
    paths: ['M3.4 8.2 6.4 11.2 12.6 4.8'],
  },
  file: {
    paths: ['M4.2 2.5h5.2L12 5.2v8.3H4.2z', 'M9.4 2.5V5.2H12'],
  },
  mic: {
    paths: [
      'M8 9.4A2.2 2.2 0 0 0 10.2 7.2V4.6A2.2 2.2 0 0 0 8 2.4 2.2 2.2 0 0 0 5.8 4.6v2.6A2.2 2.2 0 0 0 8 9.4z',
      'M4.4 7.4a3.6 3.6 0 0 0 7.2 0',
      'M8 11v2.4',
    ],
  },
  chevron: {
    paths: ['M6 3.8 10.2 8 6 12.2'],
  },
  live: {
    paths: [],
    dots: [[8, 8, 2.4]],
  },
  'theme-light': {
    paths: [
      'M8 11.2A3.2 3.2 0 1 0 8 4.8a3.2 3.2 0 0 0 0 6.4z',
      'M8 1.8v1.3',
      'M8 12.9v1.3',
      'M1.8 8h1.3',
      'M12.9 8h1.3',
      'M3.5 3.5l.9.9',
      'M11.6 11.6l.9.9',
      'M12.5 3.5l-.9.9',
      'M4.4 11.6l-.9.9',
    ],
  },
  'theme-dark': {
    paths: ['M9.6 2.8A5.2 5.2 0 1 0 13.2 10 4.1 4.1 0 0 1 9.6 2.8z'],
  },
  'theme-system': {
    paths: [
      'M3 3.5h10v7.2H3z',
      'M6.2 13.2h3.6',
      'M8 10.7v2.5',
    ],
  },
}

const props = withDefaults(
  defineProps<{
    name: string
    size?: number
  }>(),
  { size: 16 },
)

const paths = computed(() => icons[props.name]?.paths ?? [])
const dots = computed(() => icons[props.name]?.dots ?? [])
</script>
