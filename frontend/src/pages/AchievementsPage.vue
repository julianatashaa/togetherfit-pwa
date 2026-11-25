<template>
  <div class="achievements-page">
    <div v-if="loading && !loaded" class="achievements-page__grid" role="status" aria-label="Loading achievements">
      <q-skeleton v-for="n in 4" :key="n" height="150px" class="achievements-page__skeleton" />
    </div>

    <section v-else-if="error && !loaded" class="tf-card achievements-page__empty" role="alert">
      <q-icon name="sym_r_cloud_off" color="negative" size="36px" aria-hidden="true" />
      <p>{{ error }}</p>
      <q-btn label="Try again" icon="sym_r_refresh" no-caps color="primary" @click="load" />
    </section>

    <template v-else>
      <p class="achievements-page__summary">
        <strong>{{ unlockedCount }} of {{ achievements.length }}</strong> unlocked
      </p>
      <div class="achievements-page__grid">
        <AchievementTile v-for="a in achievements" :key="a.code" :achievement="a" :timezone="timezone" />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useAuthStore } from '../stores/auth'
import { getAchievementsWithStatus, type AchievementStatus } from '../services/achievementService'
import { friendlyError } from '../utils/friendlyError'
import { DEFAULT_TIMEZONE } from '../utils/time'
import AchievementTile from '../components/achievements/AchievementTile.vue'

const authStore = useAuthStore()
const achievements = ref<AchievementStatus[]>([])
const loading = ref(false)
const loaded = ref(false)
const error = ref('')
const timezone = DEFAULT_TIMEZONE

const unlockedCount = computed(() => achievements.value.filter((a) => a.achieved).length)

async function load() {
  if (!authStore.user) return
  loading.value = true
  error.value = ''
  try {
    achievements.value = await getAchievementsWithStatus(authStore.user.id)
    loaded.value = true
  } catch (err) {
    error.value = friendlyError(err, "We couldn't load your achievements. Please try again.")
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<style scoped lang="scss">
.achievements-page {
  padding-top: 4px;

  &__summary {
    margin: 0 4px 12px;
    color: $tf-text-secondary;
  }

  &__grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }

  &__skeleton {
    border-radius: 18px;
  }

  &__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 8px;
    padding: 28px 20px;
  }
}
</style>
