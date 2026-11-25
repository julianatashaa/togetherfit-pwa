<template>
  <q-dialog :model-value="modelValue" position="bottom" @update:model-value="emit('update:modelValue', $event)">
    <q-card class="ios-guide" role="dialog" aria-labelledby="ios-guide-title">
      <div class="ios-guide__grab" aria-hidden="true" />
      <h2 id="ios-guide-title" class="ios-guide__title">Add TogetherFit to your Home Screen</h2>
      <p class="ios-guide__muted">It opens full-screen like an app. Three quick steps in Safari:</p>

      <ol class="ios-guide__steps">
        <li>
          <span class="ios-guide__num" aria-hidden="true">1</span>
          <span>Tap the <strong>Share</strong> button
            <span class="ios-guide__chip"><q-icon name="sym_r_ios_share" size="18px" aria-hidden="true" /></span>
            in Safari's toolbar.</span>
        </li>
        <li>
          <span class="ios-guide__num" aria-hidden="true">2</span>
          <span>Scroll down and tap <strong>Add to Home Screen</strong>
            <span class="ios-guide__chip"><q-icon name="sym_r_add_box" size="18px" aria-hidden="true" /></span>.</span>
        </li>
        <li>
          <span class="ios-guide__num" aria-hidden="true">3</span>
          <span>Tap <strong>Add</strong>. Then open TogetherFit from your Home Screen.</span>
        </li>
      </ol>

      <q-btn label="Got it" no-caps color="primary" class="full-width" @click="emit('update:modelValue', false)" />
    </q-card>
  </q-dialog>
</template>

<script setup lang="ts">
defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>

<style scoped lang="scss">
.ios-guide {
  width: 100%;
  max-width: $tf-shell-max-width;
  border-radius: 24px 24px 0 0 !important;
  padding: 10px 20px calc(20px + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: 12px;

  &__grab {
    width: 44px;
    height: 5px;
    border-radius: 999px;
    background: $tf-line;
    margin: 0 auto 6px;
  }

  &__title {
    margin: 0;
    font-size: 20px;
    font-weight: 800;
  }

  &__muted {
    margin: 0;
    color: $tf-text-secondary;
  }

  &__steps {
    list-style: none;
    margin: 4px 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;

    li {
      display: flex;
      gap: 12px;
      align-items: flex-start;
      line-height: 1.5;
    }
  }

  &__num {
    flex-shrink: 0;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: $tf-coral-soft;
    color: $tf-coral-text;
    font-weight: 800;
    display: grid;
    place-items: center;
  }

  &__chip {
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 24px;
    border-radius: 8px;
    background: $tf-bg;
    border: 1px solid $tf-line;
    vertical-align: middle;
    color: #007aff; // Safari's toolbar blue, so it's recognisable
  }
}
</style>
