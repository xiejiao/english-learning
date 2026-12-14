<script setup lang="ts">
defineProps<{ name: string; size?: number }>()

const paths: Record<string, string> = {
  book: 'M12 7v14M3 4h4a5 5 0 0 1 5 5 5 5 0 0 1 5-5h4v14h-4a5 5 0 0 0-5 3 5 5 0 0 0-5-3H3z',
  home: 'm3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zm6 11v-8h6v8',
  layers: 'm12 3 9 5-9 5-9-5zm-9 9 9 5 9-5M3 16l9 5 9-5',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-4m-7-8a3 3 0 1 1-6 0 3 3 0 0 1 6 0zm4-3a3 3 0 0 1 0 6',
  player: 'm8 5 12 7-12 7z',
  target: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zm-5 0a5 5 0 1 1-10 0 5 5 0 0 1 10 0zm-5 0h.01',
  flame: 'M12 22a7 7 0 0 0 7-7c0-4-4-8-7-12 0 4-2 6-4 8-1-1-1-2-1-3-1 2-2 4-2 7a7 7 0 0 0 7 7zm0 0a3 3 0 0 0 3-3c0-2-2-4-3-5-1 1-3 3-3 5a3 3 0 0 0 3 3z',
  spark: 'M12 2 9.5 9.5 2 12l7.5 2.5L12 22l2.5-7.5L22 12l-7.5-2.5z',
  flag: 'M5 21V4m0 1c5-4 9 3 14 0v10c-5 3-9-4-14 0',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM12 6v6l4 2',
  snowflake: 'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 3l3 3 3-3m-6 18 3-3 3 3M3 10l4-1-1-4m15 9-4 1 1 4M3 14l4 1-1 4m15-9-4-1 1-4',
  check: 'm5 12 4 4L19 6',
  close: 'm6 6 12 12M18 6 6 18',
  eye: 'M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  'eye-off': 'm3 3 18 18M10.5 6.1 12 6c6.4 0 10 6 10 6a15 15 0 0 1-3.1 3.5M6.1 7.7A16 16 0 0 0 2 12s3.6 6 10 6c1.6 0 3-.4 4.2-.9M10.1 10.1a2.7 2.7 0 0 0 3.8 3.8',
  plus: 'M12 5v14M5 12h14',
  audio: 'M3 9h4l5-4v14l-5-4H3zm13 0a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12',
  back: 'm12 19-7-7 7-7m-7 7h14',
  'chevron-left': 'm15 5-7 7 7 7',
  'chevron-right': 'm9 5 7 7-7 7',
  settings: 'M9.5 3h5l.5 2.8 1.9 1.1 2.7-.9 2.5 4.3-2.1 1.7 2.1 1.7-2.5 4.3-2.7-.9-1.9 1.1-.5 2.8h-5l-.5-2.8-1.9-1.1-2.7.9-2.5-4.3L4 12l-2.1-1.7L4.4 6l2.7.9L9 5.8zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
}
</script>

<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    :width="size ?? 20"
    :height="size ?? 20"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <path :d="paths[name]" />
  </svg>
</template>
