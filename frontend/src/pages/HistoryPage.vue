<template>
  <div class="history-page">
    <section class="tf-card history-page__empty">
      <span class="history-page__icon" aria-hidden="true"><q-icon name="sym_r_monitoring" size="32px" /></span>
      <h2 class="history-page__title">Your story together</h2>
      <p class="history-page__text">
        Your weight chart for both of you and every past round, with results and penalties, will live here.
        It's coming in the next update.
      </p>
      <q-btn no-caps label="Go to this round" icon="sym_r_flag" color="primary" :to="{ name: 'round' }" />
    </section>
  </div>
</template>

<script setup lang="ts"></script>

<style scoped lang="scss">
.history-page {
  padding-top: 4px;

  &__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 10px;
    padding: 32px 20px;
  }

  &__icon {
    width: 64px;
    height: 64px;
    border-radius: 20px;
    background: $tf-coral-soft;
    color: $primary;
    display: grid;
    place-items: center;
  }

  &__title {
    margin: 4px 0 0;
    font-size: 20px;
    font-weight: 800;
  }

  &__text {
    margin: 0 0 6px;
    color: $tf-text-secondary;
    line-height: 1.5;
  }
}
</style>
