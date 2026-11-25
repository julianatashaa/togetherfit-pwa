<template>
  <div v-if="!install.online" class="offline-banner" role="status">
    <q-icon name="sym_r_wifi_off" size="18px" aria-hidden="true" />
    <span>You're offline. You can look around, but changes can't be saved until you reconnect.</span>
  </div>
</template>

<script setup lang="ts">
import { useInstallStore } from '../../stores/install'

const install = useInstallStore()
</script>

<style scoped lang="scss">
.offline-banner {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: calc(8px + env(safe-area-inset-top)) 16px 8px;
  background: $tf-text-primary;
  color: #fff;
  font-size: 13px;
  font-weight: 700;
  text-align: center;
}
</style>
