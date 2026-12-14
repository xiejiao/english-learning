<script setup lang="ts">
import DailyUnitCard from '../components/DailyUnitCard.vue'
import RewardSettingsCard from '../components/RewardSettingsCard.vue'
import { useFamilyStore } from '../../stores/family'

const family = useFamilyStore()
</script>

<template>
  <header class="page-heading">
    <h1>学习目标与计划</h1>
    <p v-if="family.managedStudent">{{ family.managedStudent.name }}</p>
  </header>
  <DailyUnitCard v-if="family.managedStudent" :key="'unit:' + family.managedStudent.id" :student-id="family.managedStudent.id" />
  <RewardSettingsCard :key="family.managedStudent?.id" :student-id="family.managedStudent?.id" />
</template>
