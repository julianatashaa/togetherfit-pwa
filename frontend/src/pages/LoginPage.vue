<template>
  <AuthCard subtitle="Welcome back! Log in to keep going together.">
    <q-form @submit.prevent="handleLogin">
      <q-input v-model="email" label="Email" type="email" dense autofocus />
      <q-input v-model="password" label="Password" type="password" dense class="q-mt-md" />

      <q-btn type="submit" label="Log in" color="primary" class="full-width q-mt-lg" :loading="loading" />
    </q-form>

    <div v-if="error" class="text-negative q-mt-md">{{ error }}</div>

    <div class="auth-switch q-mt-md">
      Don't have an account?
      <router-link :to="{ name: 'signup', query: redirectQuery(route.query) }">Sign up</router-link>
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

const { signIn } = useAuth()

async function handleLogin() {
  loading.value = true
  error.value = ''

  try {
    await signIn(email.value, password.value)
  } catch (err: any) {
    error.value = friendlyError(err, "We couldn't log you in. Please try again.")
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
