<script setup lang="ts">
import { ref, watch } from 'vue'
import AppIcon from '../../shared/components/AppIcon.vue'

const props = defineProps<{ open: boolean; title: string; anchor?: HTMLElement; busy?: boolean }>()
const emit = defineEmits<{ dismiss: [] }>()
const dialog = ref<HTMLDialogElement>()
const heading = ref<HTMLHeadingElement>()
const body = ref<HTMLDivElement>()
let backdropStarted: boolean = false

function focusDialog() {
  if (body.value) body.value.scrollTop = 0
  const input = body.value?.querySelector<HTMLInputElement>('[data-dialog-initial-focus]:enabled:not([readonly])')
  if (input) input.focus()
  else heading.value?.focus({ preventScroll: true })
}

watch([dialog, () => props.open, () => props.anchor], ([element, open, anchor], _, onCleanup) => {
  if (!element) return
  if (!open || !anchor) {
    if (element.open) element.close()
    return
  }
  const viewport = window.visualViewport
  function place() {
    if (!anchor || !element) return
    const rect = anchor.getBoundingClientRect()
    const viewportTop = viewport?.offsetTop ?? 0
    const viewportHeight = viewport?.height ?? window.innerHeight
    const bottom = viewportTop + viewportHeight - 9
    const width = Math.min(610, rect.width - 16)
    element.style.left = `${rect.left + (rect.width - width) / 2}px`
    element.style.width = `${width}px`
    element.style.setProperty('--game-dialog-height', `${Math.max(0, viewportHeight - 18)}px`)
    // Follow the scene while keeping the expanded bubble inside the visible viewport.
    const top = Math.max(viewportTop + 9, Math.min(rect.top + 9, bottom - element.offsetHeight))
    element.style.top = `${top}px`
  }
  anchor.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  place()
  if (!element.open) element.showModal()
  place()
  focusDialog()
  const observer = new ResizeObserver(place)
  observer.observe(anchor)
  observer.observe(element)
  window.addEventListener('scroll', place)
  window.addEventListener('resize', place)
  viewport?.addEventListener('scroll', place)
  viewport?.addEventListener('resize', place)
  onCleanup(() => {
    observer.disconnect()
    window.removeEventListener('scroll', place)
    window.removeEventListener('resize', place)
    viewport?.removeEventListener('scroll', place)
    viewport?.removeEventListener('resize', place)
  })
}, { flush: 'post' })

watch(() => props.title, () => {
  if (dialog.value?.open) focusDialog()
}, { flush: 'post' })

function dismiss() {
  if (!props.busy) emit('dismiss')
}

function onDialogPointerDown(event: PointerEvent) {
  backdropStarted = event.target === dialog.value
}

function onBackdropClick() {
  if (backdropStarted) dismiss()
  backdropStarted = false
}
</script>

<template>
  <dialog ref="dialog" class="game-dialog" :aria-label="title" @cancel.prevent="dismiss"
    @pointerdown="onDialogPointerDown" @click.self="onBackdropClick" @wheel.self.prevent>
    <section class="game-dialog-frame">
      <header class="game-dialog-header">
        <span class="game-dialog-portrait" aria-hidden="true">
          <slot name="portrait"><AppIcon name="book" :size="23" /></slot>
        </span>
        <h3 ref="heading" tabindex="-1">{{ title }}</h3>
        <button class="game-dialog-close" type="button" aria-label="关闭" title="关闭" :disabled="busy" @click="dismiss">
          <AppIcon name="close" :size="21" />
        </button>
      </header>
      <div ref="body" class="game-dialog-body"><slot /></div>
    </section>
  </dialog>
</template>
