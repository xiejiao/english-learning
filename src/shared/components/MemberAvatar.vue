<script setup lang="ts">
import type { FamilyMember } from '../../types/family'

defineProps<{ member: FamilyMember }>()
</script>

<template>
  <span class="avatar" :class="member.tone" aria-hidden="true">{{ Array.from(member.name)[0] }}</span>
</template>
