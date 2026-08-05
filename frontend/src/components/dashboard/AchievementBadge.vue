<template>
  <q-chip
    :color="achieved ? 'secondary' : 'grey-3'"
    :text-color="achieved ? 'white' : 'grey-7'"
    :icon="icon"
    class="achievement-badge"
  >
    {{ title }}
  </q-chip>
</template>

<script setup lang="ts">
defineProps<{
  title: string
  icon: string
  achieved: boolean
}>()
</script>

<style scoped lang="scss">
.achievement-badge {
  font-weight: 600;
}
</style>
