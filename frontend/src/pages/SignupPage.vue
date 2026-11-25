<template>
  <AuthCard subtitle="Create your account to start your challenge.">
    <q-form @submit.prevent="handleSignup">
      <q-input v-model="email" label="Email" type="email" dense autofocus />
      <q-input
        v-model="password"
        label="Password"
        type="password"
        dense
        class="q-mt-md"
        hint="At least 6 characters"
      />

      <q-btn type="submit" label="Sign up" color="primary" class="full-width q-mt-lg" :loading="loading" />
    </q-form>

    <div v-if="error" class="text-negative q-mt-md">{{ error }}</div>

    <div class="auth-switch q-mt-md">
      Already have an account?
      <router-link :to="{ name: 'login', query: redirectQuery(route.query) }">Log in</router-link>
    </div>
  </AuthCard>
</template>

<script setup lang="ts">
import { friendlyError } from '../utils/friendlyError'
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuth } from '../composables/useAuth'
import { redirectQuery } from '../utils/redirect'
import AuthCard from '../components/auth/AuthCard.vue'

const route = useRoute()
const email = ref('')
const password = ref('')
const error = ref('')
const loading = ref(false)

const { signUp } = useAuth()

async function handleSignup() {
  loading.value = true
  error.value = ''

  try {
    await signUp(email.value, password.value)
  } catch (err: any) {
    error.value = friendlyError(err, "We couldn't create your account. Please try again.")
  } finally {
    loading.value = false
  }
}
</script>

<style scoped lang="scss">
.auth-switch {
  text-align: center;
  font-size: 13px;
  color: $tf-text-secondary;

  a {
    color: $primary;
    font-weight: 600;
    text-decoration: none;
  }
}
</style>
